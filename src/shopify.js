import * as cheerio from 'cheerio';

const SHOPIFY_APP_SIGNATURES = [
    { name: 'Klaviyo', category: 'Email & SMS Marketing', regex: /static\.klaviyo\.com|klaviyo\.js/i },
    { name: 'Recharge', category: 'Subscriptions', regex: /rechargeapps\.com|rechargecdn\.com/i },
    { name: 'Yotpo', category: 'Reviews & Loyalty', regex: /staticw2\.yotpo\.com|yotpo\.com/i },
    { name: 'Judge.me', category: 'Reviews', regex: /cdn\.judge\.me|judgeme/i },
    { name: 'Loox', category: 'Reviews', regex: /loox\.io/i },
    { name: 'Okendo', category: 'Reviews', regex: /cdn-static\.okendo\.io/i },
    { name: 'Stamped.io', category: 'Reviews & Loyalty', regex: /cdn1\.stamped\.io/i },
    { name: 'Gorgias', category: 'Customer Support', regex: /config\.gorgias\.chat|gorgias\.io/i },
    { name: 'Zendesk', category: 'Customer Support', regex: /static\.zdassets\.com/i },
    { name: 'Attentive', category: 'SMS Marketing', regex: /cdn\.attn\.tv/i },
    { name: 'Postscript', category: 'SMS Marketing', regex: /sdk\.postscript\.io/i },
    { name: 'Omnisend', category: 'Email & SMS Marketing', regex: /omnisnippet1\.com/i },
    { name: 'Smile.io', category: 'Loyalty', regex: /js\.smile\.io/i },
    { name: 'Triple Whale', category: 'Attribution', regex: /api\.config-security\.com|triplewhale/i },
    { name: 'Shop Pay', category: 'Payments', regex: /shop-pay|shopify-payment-button|shop_pay/i },
    { name: 'Klarna', category: 'BNPL Payments', regex: /x\.klarnacdn\.net|klarna/i },
    { name: 'Afterpay', category: 'BNPL Payments', regex: /afterpay\.com|static\.afterpay\.com/i },
    { name: 'Meta Pixel', category: 'Advertising', regex: /connect\.facebook\.net\/[^"']*fbevents\.js/i },
    { name: 'TikTok Pixel', category: 'Advertising', regex: /analytics\.tiktok\.com/i },
    { name: 'Google Analytics 4', category: 'Analytics', regex: /googletagmanager\.com\/gtag\/js|G-[A-Z0-9]{8,}/i },
    { name: 'Google Tag Manager', category: 'Analytics', regex: /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{5,}/i },
    { name: 'Hotjar', category: 'Analytics', regex: /static\.hotjar\.com/i },
    { name: 'Privy', category: 'Popups & Conversion', regex: /widget\.privy\.com/i },
    { name: 'Rebuy', category: 'Upsell & Personalization', regex: /cdn\.rebuyengine\.com/i },
    { name: 'Nosto', category: 'Personalization', regex: /connect\.nosto\.com/i },
];

const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,253}\.[a-zA-Z]{2,12}\b/g;
const ASSET_EXT = /\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?)$/i;
const IGNORED_DOMAINS = new Set(['example.com', 'shopify.com', 'sentry.io', 'wixpress.com', 'w3.org', 'schema.org']);

export function stripHtml(html) {
    if (!html || typeof html !== 'string') return '';
    const $ = cheerio.load(html);
    return $.text().replace(/\s+/g, ' ').trim();
}

export function parsePrice(val) {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export function extractStorefrontIntel(html, storeOrigin) {
    const apps = [];
    const seenApps = new Set();
    for (const sig of SHOPIFY_APP_SIGNATURES) {
        if (!seenApps.has(sig.name) && sig.regex.test(html || '')) {
            seenApps.add(sig.name);
            apps.push({ name: sig.name, category: sig.category });
        }
    }

    const $ = cheerio.load(html || '');
    const emails = new Set();
    $('a[href^="mailto:"]').each((_, el) => {
        const raw = decodeURIComponent(($(el).attr('href') || '').slice(7).split('?')[0]).trim().toLowerCase();
        const domain = raw.split('@')[1];
        if (raw.includes('@') && domain && !IGNORED_DOMAINS.has(domain) && !ASSET_EXT.test(raw)) {
            emails.add(raw);
        }
    });

    const $clone = cheerio.load(html || '');
    $clone('script, style, noscript, svg').remove();
    const spacedHtml = ($clone('body').html() || '').replace(/<[^>]+>/g, ' ');
    const visibleText = cheerio.load(`<div>${spacedHtml}</div>`).text() || '';
    for (const m of visibleText.matchAll(EMAIL_REGEX)) {
        const raw = m[0].toLowerCase();
        const domain = raw.split('@')[1];
        if (domain && !IGNORED_DOMAINS.has(domain) && !ASSET_EXT.test(raw)) {
            emails.add(raw);
        }
    }

    const socials = {};
    const socialMap = [
        ['instagram', /^https?:\/\/([a-z0-9-]+\.)?instagram\.com\/[a-zA-Z0-9._]{1,35}\/?$/i],
        ['tiktok', /^https?:\/\/([a-z0-9-]+\.)?tiktok\.com\/@[a-zA-Z0-9._-]+/i],
        ['facebook', /^https?:\/\/([a-z0-9-]+\.)?facebook\.com\/[a-zA-Z0-9._-]{2,60}\/?$/i],
        ['twitter', /^https?:\/\/([a-z0-9-]+\.)?(twitter\.com|x\.com)\/[a-zA-Z0-9_]{1,30}\/?$/i],
        ['youtube', /^https?:\/\/([a-z0-9-]+\.)?youtube\.com\/(@[a-zA-Z0-9._-]+|channel\/[^/?#]+|c\/[^/?#]+)/i],
        ['linkedin', /^https?:\/\/([a-z0-9-]+\.)?linkedin\.com\/company\/[^/?#]+/i],
    ];
    $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        if (!href) return;
        try {
            const abs = new URL(href, storeOrigin).href.split('?')[0].split('#')[0];
            for (const [netName, rx] of socialMap) {
                if (!socials[netName] && rx.test(abs)) socials[netName] = abs;
            }
        } catch {
            // ignore
        }
    });

    return {
        storeShopifyApps: apps,
        storeAppNames: apps.map((a) => a.name),
        storeEmails: Array.from(emails).slice(0, 10),
        storeSocials: socials,
    };
}

export function normalizeShopifyProduct(rawProduct, storeMeta, storeIntel, options = {}) {
    const variantsRaw = Array.isArray(rawProduct.variants) ? rawProduct.variants : [];
    const prices = [];
    const comparePrices = [];
    const skus = [];
    let availableVariantsCount = 0;
    let maxDiscountPct = 0;

    const normalizedVariants = variantsRaw.map((v) => {
        const price = parsePrice(v.price);
        const compareAtPrice = parsePrice(v.compare_at_price);
        const available = Boolean(v.available);
        if (price !== null) prices.push(price);
        if (compareAtPrice !== null && compareAtPrice > 0) comparePrices.push(compareAtPrice);
        if (available) availableVariantsCount += 1;
        if (v.sku && String(v.sku).trim()) skus.push(String(v.sku).trim());

        let discountPct = 0;
        if (price !== null && compareAtPrice !== null && compareAtPrice > price && compareAtPrice > 0) {
            discountPct = Math.round(((compareAtPrice - price) / compareAtPrice) * 1000) / 10;
            if (discountPct > maxDiscountPct) maxDiscountPct = discountPct;
        }

        return {
            id: v.id,
            title: v.title || null,
            sku: v.sku || null,
            price,
            compareAtPrice,
            discountPct,
            available,
            option1: v.option1 || null,
            option2: v.option2 || null,
            option3: v.option3 || null,
            grams: typeof v.grams === 'number' ? v.grams : null,
            requiresShipping: Boolean(v.requires_shipping),
        };
    });

    const priceMin = prices.length ? Math.min(...prices) : null;
    const priceMax = prices.length ? Math.max(...prices) : null;
    const compareAtPriceMin = comparePrices.length ? Math.min(...comparePrices) : null;
    const compareAtPriceMax = comparePrices.length ? Math.max(...comparePrices) : null;
    const isOnSale = maxDiscountPct > 0;
    const inStock = availableVariantsCount > 0;

    const images = Array.isArray(rawProduct.images)
        ? rawProduct.images.map((img) => img.src).filter(Boolean)
        : [];
    const tags = Array.isArray(rawProduct.tags)
        ? rawProduct.tags
        : typeof rawProduct.tags === 'string' && rawProduct.tags.trim()
            ? rawProduct.tags.split(',').map((t) => t.trim()).filter(Boolean)
            : [];

    const item = {
        productId: rawProduct.id,
        handle: rawProduct.handle,
        title: rawProduct.title,
        productUrl: `${storeMeta.origin}/products/${rawProduct.handle}`,
        vendor: rawProduct.vendor || null,
        productType: rawProduct.product_type || null,
        tags,
        priceMin,
        priceMax,
        compareAtPriceMin,
        compareAtPriceMax,
        maxDiscountPct,
        isOnSale,
        inStock,
        availableVariantsCount,
        totalVariantsCount: variantsRaw.length,
        skus: Array.from(new Set(skus)),
        primaryImage: images[0] || null,
        imageCount: images.length,
        images: images.slice(0, 8),
        descriptionText: stripHtml(rawProduct.body_html).slice(0, 1000),
        publishedAt: rawProduct.published_at || null,
        createdAt: rawProduct.created_at || null,
        updatedAt: rawProduct.updated_at || null,
        storeDomain: storeMeta.domain,
        storeName: storeMeta.name || storeMeta.domain,
        currency: storeMeta.currency || null,
        storeCity: storeMeta.city || null,
        storeCountry: storeMeta.country || null,
        collectionHandle: storeMeta.collectionHandle || null,
        storeEmails: storeIntel?.storeEmails || [],
        storeAppNames: storeIntel?.storeAppNames || [],
        scrapedAt: new Date().toISOString(),
    };

    if (options.includeVariants !== false) {
        item.variants = normalizedVariants;
    }

    return item;
}
