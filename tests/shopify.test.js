import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, parseStoreUrl } from '../src/ssrf.js';
import { extractStorefrontIntel, normalizeShopifyProduct, stripHtml } from '../src/shopify.js';

test('SSRF blocks private and metadata IP ranges', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.10.2', '192.168.0.1', '::1', 'fe80::1']) {
        assert.equal(isPrivateIp(ip), true);
    }
    assert.equal(isPrivateIp('23.227.38.65'), false);
});

test('parseStoreUrl handles domains, full URLs, and collection handles cleanly', () => {
    assert.equal(parseStoreUrl('http://localhost:3000'), null);
    assert.equal(parseStoreUrl('ftp://shop.com'), null);
    const col = parseStoreUrl('https://ridge.com/collections/wallets?sort_by=best-selling');
    assert.equal(col.domain, 'ridge.com');
    assert.equal(col.collectionHandle, 'wallets');
    const root = parseStoreUrl('www.allbirds.com');
    assert.equal(root.origin, 'https://www.allbirds.com');
    assert.equal(root.collectionHandle, null);
});

test('normalizeShopifyProduct computes min/max price, discount percentage, availability, and SKUs', () => {
    const raw = {
        id: 987654,
        handle: 'tree-runner',
        title: 'Tree Runner',
        vendor: 'Allbirds',
        product_type: 'Shoes',
        tags: ['running', 'sustainable'],
        body_html: '<p>Breathable <strong>eucalyptus</strong> knit shoe.</p>',
        published_at: '2026-01-01T00:00:00Z',
        images: [{ src: 'https://cdn.shopify.com/img1.jpg' }],
        variants: [
            { id: 1, title: 'US 9', sku: 'TR-9', price: '78.00', compare_at_price: '98.00', available: true, grams: 450 },
            { id: 2, title: 'US 10', sku: 'TR-10', price: '88.00', compare_at_price: '98.00', available: false, grams: 460 },
        ],
    };
    const meta = { origin: 'https://www.allbirds.com', domain: 'allbirds.com', name: 'Allbirds', currency: 'USD', country: 'US' };
    const intel = { storeEmails: ['help@allbirds.com'], storeAppNames: ['Klaviyo', 'Yotpo'] };

    const out = normalizeShopifyProduct(raw, meta, intel, { includeVariants: true });
    assert.equal(out.priceMin, 78);
    assert.equal(out.priceMax, 88);
    assert.equal(out.compareAtPriceMax, 98);
    assert.equal(out.maxDiscountPct, 20.4);
    assert.equal(out.isOnSale, true);
    assert.equal(out.inStock, true);
    assert.equal(out.availableVariantsCount, 1);
    assert.equal(out.totalVariantsCount, 2);
    assert.deepEqual(out.skus, ['TR-9', 'TR-10']);
    assert.equal(out.descriptionText, 'Breathable eucalyptus knit shoe.');
    assert.equal(out.productUrl, 'https://www.allbirds.com/products/tree-runner');
});

test('extractStorefrontIntel detects Shopify apps, public emails, and socials', () => {
    const html = `
      <html><head>
        <script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
        <script src="https://cdn.judge.me/widget.js"></script>
        <script src="https://config.gorgias.chat/gorgias-chat-bundle.js"></script>
      </head><body>
        <a href="mailto:support@brandshop.com">Support</a>
        <a href="https://instagram.com/brandshop">IG</a>
      </body></html>`;
    const intel = extractStorefrontIntel(html, 'https://brandshop.com');
    assert.ok(intel.storeAppNames.includes('Klaviyo'));
    assert.ok(intel.storeAppNames.includes('Judge.me'));
    assert.ok(intel.storeAppNames.includes('Gorgias'));
    assert.deepEqual(intel.storeEmails, ['support@brandshop.com']);
    assert.equal(intel.storeSocials.instagram, 'https://instagram.com/brandshop');
});

test('stripHtml collapses whitespace and removes tags', () => {
    assert.equal(stripHtml('<div>Hello   <b>World</b>!</div>'), 'Hello World!');
});
