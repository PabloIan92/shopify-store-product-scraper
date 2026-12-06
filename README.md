# Shopify Store & Product Intelligence Scraper

Fast, browserless Shopify scraper that extracts public product catalogs, collections, normalized variant pricing, discount percentages, stock availability, store metadata, public business contact emails, and 25+ installed Shopify apps — directly from public storefront JSON endpoints.

Built for e-commerce price monitoring, competitor research, brand discovery, Shopify agency lead generation, and n8n/Make catalog automation.

## What this Actor extracts

- **Full Store Catalog or Specific Collections:** Supports store root URLs (`https://www.allbirds.com`) and collection URLs (`https://www.allbirds.com/collections/mens-runners`) via fast paginated JSON endpoints (`/products.json`, `/collections/{handle}/products.json`, `/meta.json`).
- **Normalized Pricing & Discount Analytics:** Automatically computes `priceMin`, `priceMax`, `compareAtPriceMin`, `compareAtPriceMax`, `maxDiscountPct`, `isOnSale`, `inStock`, `availableVariantsCount`, `totalVariantsCount`, deduplicated `skus`, clean stripped `descriptionText`, `images`, and full per-variant breakdowns.
- **Built-in Storefront Intelligence:** Detects 25+ installed Shopify apps and pixels (`Klaviyo`, `Recharge`, `Yotpo`, `Judge.me`, `Loox`, `Okendo`, `Stamped.io`, `Gorgias`, `Attentive`, `Postscript`, `Omnisend`, `Smile.io`, `Triple Whale`, `Shop Pay`, `Klarna`, `Afterpay`, `Rebuy`, `Meta Pixel`, `TikTok Pixel`, `GA4`, `GTM`), publicly listed business emails, social profiles, currency, and store location.
- **Smart Filters:** Filter directly to `onlyInStock: true` or `onlyOnSale: true` so you only pay for products that match your criteria.
- **Run-Level `SUMMARY` KPI Report:** Saves per-store KPIs (`productsExtracted`, `inStockPct`, `onSalePct`, `avgMinPrice`, `storeEmails`, `storeAppNames`) in the Key-Value Store under `SUMMARY`.

## Why choose this Actor?

- **Zero headless browser overhead:** Direct JSON + Cheerio extraction runs in seconds with minimal Apify compute usage.
- **Product + Agency Lead Intel in one run:** Get both structured SKU pricing AND the store's installed app stack + public contact email.
- **Fair Pay-Per-Event pricing:** `$0.001` per product extracted (`$1` per 1,000 products) + `$0.00005` Actor start. **Zero charge** on failed or non-Shopify URLs.

## Input example

```json
{
  "storeUrls": [
    "https://www.allbirds.com",
    "https://www.brooklinen.com"
  ],
  "maxProductsPerStore": 25,
  "includeVariants": true,
  "includeStoreIntel": true,
  "onlyInStock": false,
  "onlyOnSale": false,
  "maxConcurrency": 4
}
```

## Output example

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

## Transparent Pay-Per-Event Pricing

| Event | Price | Notes |
| --- | --- | --- |
| `product-extracted` | `$0.001` (`$1 / 1,000 products`) | Charged per extracted Shopify product |
| `apify-actor-start` | `$0.00005` | One-time run initialization |

## Automations (n8n, Make, Zapier & API)

```bash
curl -X POST "https://api.apify.com/v2/acts/pabloian92~shopify-store-product-scraper/run-sync-get-dataset-items?token=YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"storeUrls": ["https://www.allbirds.com"], "maxProductsPerStore": 25, "onlyInStock": true}'
```

## Public Data & Compliance

This Actor accesses only publicly available Shopify storefront endpoints (`/products.json`, `/meta.json`, and public HTML). It does not bypass authentication, paywalls, or CAPTCHAs, and enforces SSRF protections against non-public IP ranges.
