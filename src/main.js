import { pathToFileURL } from 'node:url';
import { Actor, log } from 'apify';
import { parseStoreUrl, safeFetch } from './ssrf.js';
import { extractStorefrontIntel, normalizeShopifyProduct } from './shopify.js';

async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

export async function scrapeSingleStore(rawStoreUrl, options = {}, onProductBatch = null) {
    const parsed = parseStoreUrl(rawStoreUrl);
    if (!parsed) {
        return {
            input: rawStoreUrl,
            status: 'invalid_url',
            error: 'Invalid or non-public store URL',
            productsExtracted: 0,
        };
    }

    const { origin, domain, collectionHandle } = parsed;
    const maxProducts = Math.min(Math.max(Number(options.maxProductsPerStore) || 25, 1), 5000);
    const includeStoreIntel = options.includeStoreIntel !== false;
    const onlyInStock = Boolean(options.onlyInStock);
    const onlyOnSale = Boolean(options.onlyOnSale);

    // 1. Fetch /meta.json (fast store identity & currency)
    let storeMeta = {
        origin,
        domain,
        name: domain,
        currency: null,
        city: null,
        province: null,
        country: null,
        collectionHandle,
    };

    try {
        const metaRes = await safeFetch(`${origin}/meta.json`, {
            timeoutMs: 8000,
            maxRetries: 1,
            maxBytes: 256 * 1024,
            accept: 'application/json',
        });
        if (metaRes.ok && metaRes.body) {
            const meta = JSON.parse(metaRes.body);
            storeMeta = {
                ...storeMeta,
                name: meta.name || domain,
                currency: meta.currency || null,
                city: meta.city || null,
                province: meta.province || null,
                country: meta.country || null,
            };
        }
    } catch {
        // /meta.json optional
    }

    // 2. Optional Storefront Intelligence (homepage apps + public contact emails)
    let storeIntel = { storeShopifyApps: [], storeAppNames: [], storeEmails: [], storeSocials: {} };
    if (includeStoreIntel) {
        try {
            const homeRes = await safeFetch(origin, {
                timeoutMs: 10000,
                maxRetries: 1,
                maxBytes: 2 * 1024 * 1024,
                accept: 'text/html,*/*;q=0.8',
            });
            if (homeRes.ok && homeRes.body) {
                storeIntel = extractStorefrontIntel(homeRes.body, homeRes.finalUrl || origin);
            }
        } catch {
            // non-fatal
        }
    }

    // 3. Paginate /products.json (or /collections/{handle}/products.json)
    const basePath = collectionHandle
        ? `${origin}/collections/${encodeURIComponent(collectionHandle)}/products.json`
        : `${origin}/products.json`;

    let page = 1;
    let totalExtracted = 0;
    let inStockCount = 0;
    let onSaleCount = 0;
    let priceSum = 0;
    let priceCount = 0;
    let lastError = null;
    const maxPages = Math.ceil(maxProducts / 250) + 5;

    while (totalExtracted < maxProducts && page <= maxPages) {
        const limit = Math.min(250, Math.max(50, maxProducts - totalExtracted));
        const url = `${basePath}?limit=${limit}&page=${page}`;
        let res;
        try {
            res = await safeFetch(url, {
                timeoutMs: 12000,
                maxRetries: 2,
                maxBytes: 5 * 1024 * 1024,
                accept: 'application/json',
            });
        } catch (err) {
            lastError = String(err?.message || err);
            break;
        }

        if (!res.ok) {
            lastError = `HTTP ${res.status} on ${url}`;
            break;
        }

        let payload;
        try {
            payload = JSON.parse(res.body);
        } catch {
            lastError = 'Target endpoint did not return valid Shopify JSON (not a public Shopify storefront)';
            break;
        }

        const rawProducts = Array.isArray(payload?.products) ? payload.products : [];
        if (rawProducts.length === 0) break;

        const batch = [];
        for (const rawProd of rawProducts) {
            if (totalExtracted + batch.length >= maxProducts) break;
            const norm = normalizeShopifyProduct(rawProd, storeMeta, storeIntel, options);
            if (onlyInStock && !norm.inStock) continue;
            if (onlyOnSale && !norm.isOnSale) continue;

            batch.push(norm);
            if (norm.inStock) inStockCount += 1;
            if (norm.isOnSale) onSaleCount += 1;
            if (norm.priceMin !== null) {
                priceSum += norm.priceMin;
                priceCount += 1;
            }
        }

        if (batch.length > 0 && typeof onProductBatch === 'function') {
            const keepGoing = await onProductBatch(batch);
            totalExtracted += batch.length;
            if (keepGoing === false) break;
        } else {
            totalExtracted += batch.length;
        }

        if (rawProducts.length < limit) break;
        page += 1;
        await sleep(500 + Math.floor(Math.random() * 350));
    }

    return {
        input: rawStoreUrl,
        storeDomain: storeMeta.domain,
        storeName: storeMeta.name,
        currency: storeMeta.currency,
        storeCountry: storeMeta.country,
        collectionHandle,
        status: totalExtracted > 0 ? 'ok' : (lastError ? 'failed' : 'empty'),
        error: totalExtracted > 0 ? null : lastError,
        productsExtracted: totalExtracted,
        inStockPct: totalExtracted > 0 ? Math.round((inStockCount / totalExtracted) * 100) : 0,
        onSalePct: totalExtracted > 0 ? Math.round((onSaleCount / totalExtracted) * 100) : 0,
        avgMinPrice: priceCount > 0 ? Math.round((priceSum / priceCount) * 100) / 100 : null,
        storeEmails: storeIntel.storeEmails,
        storeSocials: storeIntel.storeSocials,
        storeAppNames: storeIntel.storeAppNames,
    };
}

async function runPool(items, concurrency, worker) {
    const results = new Array(items.length);
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (true) {
            const current = idx;
            idx += 1;
            if (current >= items.length) break;
            results[current] = await worker(items[current], current);
        }
    });
    await Promise.all(workers);
    return results;
}

export async function runActor() {
    await Actor.init();
    const t0 = Date.now();
    const input = (await Actor.getInput()) || {};
    const rawStores = Array.isArray(input.storeUrls) && input.storeUrls.length > 0
        ? input.storeUrls
        : ['https://www.allbirds.com', 'https://www.brooklinen.com'];

    const uniqueStores = Array.from(new Set(rawStores.map((u) => String(u).trim()).filter(Boolean)));
    const concurrency = Math.min(Math.max(Number(input.maxConcurrency) || 4, 1), 10);
    const isPayPerEvent = process.env.APIFY_IS_AT_HOME === '1' || process.env.ACTOR_TEST_PAY_PER_EVENT === 'true';

    log.info(`Starting Shopify Store & Product Intelligence Scraper for ${uniqueStores.length} store(s)`);

    let totalProducts = 0;
    let totalCharged = 0;
    let budgetExhausted = false;

    const storeReports = await runPool(uniqueStores, concurrency, async (storeUrl) => {
        if (budgetExhausted) {
            return { input: storeUrl, status: 'skipped_budget_limit', productsExtracted: 0 };
        }
        return scrapeSingleStore(storeUrl, input, async (batch) => {
            if (budgetExhausted) return false;
            let itemsToPush = batch;
            if (isPayPerEvent) {
                try {
                    const charge = await Actor.charge({ eventName: 'product-extracted', count: batch.length });
                    const charged = charge.chargedCount || 0;
                    totalCharged += charged;
                    if (charged < batch.length) {
                        itemsToPush = batch.slice(0, charged);
                    }
                    if (charge.eventChargeLimitReached) {
                        budgetExhausted = true;
                        log.info('Pay-per-event budget limit reached; stopping cleanly.');
                    }
                } catch (err) {
                    log.warning(`Charge warning for ${storeUrl}: ${err?.message || err}`);
                }
            }
            if (itemsToPush.length > 0) {
                await Actor.pushData(itemsToPush);
                totalProducts += itemsToPush.length;
            }
            return !budgetExhausted;
        });
    });

    const summary = {
        storesRequested: uniqueStores.length,
        storesSucceeded: storeReports.filter((r) => r.status === 'ok').length,
        totalProductsExtracted: totalProducts,
        chargedEvents: totalCharged,
        durationMs: Date.now() - t0,
        completedAt: new Date().toISOString(),
        stores: storeReports,
    };

    await Actor.setValue('SUMMARY', summary);
    log.info('Shopify scrape complete', {
        storesSucceeded: summary.storesSucceeded,
        totalProductsExtracted: summary.totalProductsExtracted,
        chargedEvents: summary.chargedEvents,
        durationMs: summary.durationMs,
    });
    await Actor.exit();
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
    await runActor();
}
