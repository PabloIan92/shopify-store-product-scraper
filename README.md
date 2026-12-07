# Shopify Store & Product Intelligence Scraper

Extract complete public Shopify product catalogs, variant pricing, discount percentages, stock status, public business contact emails, and **25 installed Shopify apps/pixels** in under 60 seconds without headless browser overhead. Built directly on fast public storefront JSON endpoints at **$0.001 per product** ($1 per 1,000 products).

Built for **e-commerce operators, price monitoring engineers, competitor research teams, Shopify agencies, and n8n/Make automation developers**.

[Run on Apify Store](https://apify.com/pabloian92/shopify-store-product-scraper) | [GitHub Source](https://github.com/PabloIan92/shopify-store-product-scraper)

## Quickstart (Copy-Paste in <60 Seconds)

Run synchronously via the Apify REST API (or click **Try for free** on the [Apify Actor page](https://apify.com/pabloian92/shopify-store-product-scraper)):

```bash
curl -X POST "https://api.apify.com/v2/acts/pabloian92~shopify-store-product-scraper/run-sync-get-dataset-items?token=YOUR_APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "storeUrls": ["https://www.allbirds.com", "https://www.brooklinen.com"],
    "maxProductsPerStore": 25,
    "includeVariants": true,
    "includeStoreIntel": true,
    "onlyInStock": true,
    "onlyOnSale": false
  }'
```

Or invoke directly via Apify CLI:

```bash
apify call pabloian92/shopify-store-product-scraper --input='{"storeUrls":["https://www.allbirds.com"],"maxProductsPerStore":25,"onlyInStock":true}'
```

## What This Actor Extracts

- **Full Store Catalogs & Targeted Collections:** Supports store root URLs (`https://www.allbirds.com`) and collection URLs (`https://www.allbirds.com/collections/mens-runners`) via paginated storefront JSON endpoints (`/products.json`, `/collections/{handle}/products.json`, `/meta.json`).
- **Normalized Pricing, Discounts & Variants:** Computes `priceMin`, `priceMax`, `compareAtPriceMin`, `compareAtPriceMax`, `maxDiscountPct`, `isOnSale`, `inStock`, `availableVariantsCount`, `totalVariantsCount`, deduplicated `skus`, stripped `descriptionText`, `images`, and full per-variant arrays.
- **25 Shopify App & Pixel Fingerprints + Public Contacts:** Detects installed storefront apps and pixels (`Klaviyo`, `Recharge`, `Yotpo`, `Judge.me`, `Loox`, `Okendo`, `Stamped.io`, `Gorgias`, `Attentive`, `Postscript`, `Omnisend`, `Smile.io`, `Triple Whale`, `Shop Pay`, `Klarna`, `Afterpay`, `Rebuy`, `Meta Pixel`, `TikTok Pixel`, `GA4`, `GTM`, and more), plus publicly listed store emails, social links, currency, and store country.
- **Cost-Saving Pre-Filters:** Set `onlyInStock: true` or `onlyOnSale: true` so you only pay for products matching your filter criteria.
- **Verified core:** Covered by **5 automated unit tests** (`npm test`) validating price normalization, discount math, HTML stripping, app fingerprinting, and SSRF guards, plus a run-level `SUMMARY` KPI report in the Key-Value Store.

## Sample JSON Output

```json
{
  "productId": 7289451020368,
  "handle": "mens-tree-runner",
  "title": "Men's Tree Runner",
  "productUrl": "https://www.allbirds.com/products/mens-tree-runner",
  "vendor": "Allbirds",
  "productType": "Shoes",
  "tags": ["mens", "shoes", "tree-runner"],
  "priceMin": 78,
  "priceMax": 98,
  "compareAtPriceMin": 98,
  "compareAtPriceMax": 98,
  "maxDiscountPct": 20.4,
  "isOnSale": true,
  "inStock": true,
  "availableVariantsCount": 8,
  "totalVariantsCount": 10,
  "skus": ["TR-M-9", "TR-M-10"],
  "primaryImage": "https://cdn.shopify.com/s/files/1/example.jpg",
  "imageCount": 5,
  "descriptionText": "Light and breezy eucalyptus fiber sneaker built for everyday wear.",
  "storeDomain": "allbirds.com",
  "storeName": "Allbirds",
  "currency": "USD",
  "storeCountry": "US",
  "storeEmails": ["help@allbirds.com"],
  "storeAppNames": ["Attentive", "Triple Whale", "Google Analytics 4", "Google Tag Manager"],
  "variants": [
    {
      "id": 41234567890,
      "title": "US 9",
      "sku": "TR-M-9",
      "price": 78,
      "compareAtPrice": 98,
      "discountPct": 20.4,
      "available": true
    }
  ],
  "scrapedAt": "2026-12-06T13:00:00.000Z"
}
```

## Transparent Pay-Per-Event Pricing & ROI

| Event | Price (USD) | Effective Rate | When Charged |
| :--- | :---: | :---: | :--- |
| `product-extracted` | **$0.001** | $1.00 per 1,000 products | Once per Shopify product successfully extracted |
| `apify-actor-start` | **$0.00005** | One-time per run | Actor run initialization |

- **Manual vs. Automated ROI:** Tracking 1,000 competitor SKUs and agency prospect app stacks manually takes hours of spreadsheet work, and browser-based scrapers burn 5-10x more compute credits. This browserless Actor extracts 1,000 normalized products + store app intel in seconds for **$1.00**.
- **Apify Free Tier:** Apify's free tier ($5/month platform credit) covers up to **4,950+ extracted Shopify products per month**.
- **Zero-charge guarantee on failures:** Non-Shopify domains, unreachable stores, and SSRF-blocked hosts cost **$0**.

## Security, Zero-Credentials & Privacy

- **Zero-credentials & read-only:** Reads only publicly available Shopify storefront endpoints (`/products.json`, `/meta.json`, and public HTML). Requires no Shopify Admin API keys, logins, or OAuth tokens.
- **Strict SSRF protection:** Validates DNS resolution against loopback addresses, RFC1918 private networks, CGNAT ranges, link-local addresses, and cloud metadata endpoints.
- **Stateless & no data stored externally:** Never bypasses password-protected stores, paywalls, or CAPTCHAs. Output is saved exclusively to your own Apify Dataset and Key-Value Store.

## FAQ & Limitations

### What if a Shopify store uses a headless frontend (Hydrogen/Next.js) or disables `/products.json`?
This Actor targets standard public Shopify storefronts that expose `/products.json` and `/collections/{handle}/products.json`. Password-protected stores or custom headless storefronts that disable public JSON feeds will not return catalog items and will incur **$0** in `product-extracted` charges.

### Does this Actor handle rate limits on large multi-store runs?
Yes. You can tune `maxConcurrency` (default `4`) and `maxProductsPerStore` to stay polite against storefront rate limits while collecting thousands of SKUs per run.

### Can I export clean CSV or trigger this from n8n, Make, or Zapier?
Yes. Every dataset item uses a flat, consistent schema with normalized numbers (`priceMin`, `maxDiscountPct`, `inStock`), ready for direct CSV/Excel download from Apify or webhook/API ingestion in n8n, Make, and Zapier.
