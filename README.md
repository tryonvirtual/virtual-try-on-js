# Virtual try-on for any online store

[![npm](https://img.shields.io/npm/v/@tryonvirtual/sdk)](https://www.npmjs.com/package/@tryonvirtual/sdk)
[![CI](https://github.com/tryonvirtual/virtual-try-on-js/actions/workflows/ci.yml/badge.svg)](https://github.com/tryonvirtual/virtual-try-on-js/actions/workflows/ci.yml)

The TypeScript client for [TryOn Virtual](https://tryonvirtual.com), and a step-by-step guide your
coding agent can follow to add virtual try-on to a store.

Shoppers see your products on themselves before they buy: **AI photo try-on** for clothing,
shoes, bags, jewelry, beauty and every other category, and **real-time AR** through the camera
for eyewear, watches, earrings, necklaces and bracelets. More than 800 stores use TryOn Virtual.

> **Using an AI coding agent?** Point it at [AGENTS.md](AGENTS.md): it walks the agent from an
> empty store to a working try-on button. On Shopify, install the
> [Shopify app](https://apps.shopify.com/virtualtryon) instead; no code needed.

## Install

```bash
npm install @tryonvirtual/sdk
```

Node 18+, Bun, Deno or any runtime with `fetch`. No dependencies.

## Quickstart

You need a TryOn account ([start free](https://tryonvirtual.com/virtual-try-on-api?utm_source=github&utm_medium=referral&utm_campaign=integration-kit)),
an API key (panel → Settings → API Keys) and your shop slug (Settings → Shop).

```ts
import { TryOn, upsertByExternalId, waitUntilReady, isRenderable, embedSnippet } from '@tryonvirtual/sdk';

const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY! });

// 1. Sync a product by your own id
const { product } = await upsertByExternalId(tryon, {
  external_id: 'aviator-sunglasses',
  title: 'Aviator Sunglasses',
  category: 'eyewear',
  images: ['https://yourstore.com/images/aviator.jpg'],
});

// 2. Wait for image processing, then switch try-on on (keeping a mode already chosen in the panel)
const ready = await waitUntilReady(tryon, product.id);
const live = await tryon.products.update(
  ready.id,
  ready.model_type ? { tryon_enabled: true } : { mode: 'swap', tryon_enabled: true },
);

// 3. Server-rendered page: add the button and script (client-routed apps: see AGENTS.md §6)
const html = isRenderable(live)
  ? embedSnippet({ shopSlug: process.env.TRYON_SHOP_SLUG!, productId: 'aviator-sunglasses' })
  : '';
```

The full walkthrough is in the [Quickstart](https://docs.tryonvirtual.com/developers/quickstart/),
and [`examples/`](examples) has a catalog sync script and a Next.js product page.

## API

`new TryOn({ apiKey, baseUrl?, maxRetries?, timeoutMs?, fetch? })` (defaults: 2 retries after a `429`, 30 s timeout)

| Method | |
|---|---|
| `products.list({ external_id?, category?, tryon_status?, page?, limit? })` | Paginated list |
| `products.get(id)` | One product |
| `products.create(input)` | Returns `{ product, imagesFailed }` |
| `products.update(id, input)` | Title, category, `sub_type`, `mode`, `tryon_enabled`... |
| `products.delete(id)` | Deletes the product and its images |
| `images.add(productId, url)` / `images.upload(productId, blob, filename?)` | Add an image |
| `images.delete(productId, imageId)` | Remove an image |
| `usage.get()` | This month's usage and plan |

Helpers:

| Helper | |
|---|---|
| `upsertByExternalId(tryon, input)` | Create or update by your own id; leaves existing images alone |
| `replaceImages(tryon, productId, urls)` | Swap a product's photos when they change |
| `waitUntilReady(tryon, id, { timeoutMs?, intervalMs? })` | Wait until the images are processed |
| `isRenderable(product)` | Whether the storefront should show the button |
| `embedSnippet({ shopSlug, productId, label? })` | The button and script HTML for one product page |

Errors are thrown as `TryOnError` with `code` and `status` (`unauthorized`, `not_found`,
`validation_error`, `rate_limited`...). A `429` is retried after `Retry-After`.

Every type is generated from the [OpenAPI spec](https://api.integration.tryonvirtual.com/openapi.yaml).
The [API reference](https://docs.tryonvirtual.com/api/) documents each endpoint.

## Keep the key on the server

The API key (`tryon_sk_...`) is a secret. Use this client on your server, in a script or in CI,
never in browser code: it refuses to start in a browser. The storefront itself needs no key,
only the snippet from `embedSnippet`.

## Links

[Website](https://tryonvirtual.com) · [Docs](https://docs.tryonvirtual.com) ·
[Pricing](https://tryonvirtual.com/pricing) · [WooCommerce plugin](https://github.com/tryonvirtual/tryon-virtual-try-on) ·
[Shopify app](https://apps.shopify.com/virtualtryon)

MIT License · © DIMENSO L.L.C-FZ
