# Add virtual try-on to a store with TryOn Virtual

These instructions are for a coding agent asked to add virtual try-on to an online store
(the working on this repo instructions are at the end). Follow the steps in order. Each step
links to the full documentation at https://docs.tryonvirtual.com; read the linked page when
you need more than this file gives.

TryOn Virtual lets shoppers see a product on themselves before they buy: **AI photo try-on**
(the shopper uploads a photo and gets an image of themselves with the product) for every
category, and **real-time AR** through the camera for eyewear, watches, earrings, necklaces
and bracelets. Shopper photos are deleted within 24 hours; live AR camera frames never leave
the shopper's device.

This file is for adding try-on to a store. To manage a store that already uses TryOn Virtual from
an AI assistant, connect the remote MCP server at `https://mcp.tryonvirtual.com`:
https://docs.tryonvirtual.com/ai-assistants/

## 1. Pick the path for the store's platform

Check what the store runs on before writing any code:

| Platform | What to do |
|---|---|
| **Shopify** | Don't use the API. Tell the user to install the [TryOn Virtual Shopify app](https://apps.shopify.com/virtualtryon); products sync on their own. Stop here. Guide: https://docs.tryonvirtual.com/shopify/install/ |
| **WooCommerce** | Two options. The free WordPress plugin gives AI photo try-on with no code: https://docs.tryonvirtual.com/woocommerce/install/. For real-time AR, or if the user wants code-level control, continue with this file. |
| **Anything else** (custom, headless, Next.js, BigCommerce, Wix, Magento...) | Continue with this file. Platform notes: https://docs.tryonvirtual.com/developers/custom-storefront/ |

## 2. Steps only the user can do

Ask the user for these and wait. You can't do them yourself:

1. **Create a TryOn account** (there is a free plan): [sign up](https://tryonvirtual.com/virtual-try-on-api?utm_source=github&utm_medium=referral&utm_campaign=integration-kit).
2. **Create an API key** in the panel: Settings → API Keys. The key starts with `tryon_sk_` and
   is shown once. ([Authentication](https://docs.tryonvirtual.com/developers/authentication/))
3. **Find the shop slug** in the panel: Settings → Shop.

Store the key as a server-side environment variable, `TRYON_API_KEY`, and the slug as
`TRYON_SHOP_SLUG`. **The key is a secret:** never put it in browser code, a client bundle, a
public env var (`NEXT_PUBLIC_*`, `VITE_*`) or the repository. Every API call in this file runs
on the server, in a script, or in CI.

## 3. Install the client

```bash
npm install tryonvirtual
```

```ts
import { TryOn } from 'tryonvirtual';
const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY! });
```

No Node? Use the REST API directly: base URL `https://api.integration.tryonvirtual.com/v1`,
header `Authorization: Bearer tryon_sk_...`. Full schema:
https://api.integration.tryonvirtual.com/openapi.yaml

## 4. Sync the store's products

For each product that should offer try-on, create or update it by the store's own id:

```ts
import { upsertByExternalId } from 'tryonvirtual';

const { product, imagesFailed } = await upsertByExternalId(tryon, {
  external_id: 'aviator-sunglasses', // the store's own id: SKU, database id or handle
  title: 'Aviator Sunglasses',
  category: 'eyewear',
  images: ['https://yourstore.com/images/aviator.jpg'], // public URLs, at most 10
});
```

- Valid `category` values: `eyewear`, `watch`, `shoes`, `jewelry`, `clothes`, `bag`, `luggage`, `beauty`.
  Pick the closest; it decides which AI model processes the product. `beauty` (hair pieces,
  press-on nails, lip products, hair colour, hair accessories) is AI photo try-on only.
- For `jewelry`, also set `sub_type`: `earring`, `necklace`, `ring` or `bracelet`. Left out, it is
  guessed from the title.
- Use the store's own id as `external_id`. The storefront can then use it directly, and the
  templates never need TryOn's ids. ([Using your own IDs](https://docs.tryonvirtual.com/developers/using-your-own-ids/))
- Images are downloaded by TryOn: public URLs, JPEG, PNG, WebP or GIF, 15 MB at most. A URL that
  fails is reported in `imagesFailed` with a code (`unreachable_url`, `timed_out`, `not_an_image`,
  `too_large`, `invalid_url`); tell the user about each one. ([Images](https://docs.tryonvirtual.com/developers/images/))
- `upsertByExternalId` never changes the images of an existing product. When a product's photos
  change, call `replaceImages(tryon, product.id, urls)`.

## 5. Wait for processing, then switch try-on on

Adding images starts processing in the background, usually done in under a minute. Only AI
photo try-on waits for it; a real-time AR product runs on its 3D model:

```ts
import { waitUntilReady } from 'tryonvirtual';

let ready = product;
if (product.model_type !== 'realtime' && !product.swap_ready) {
  ready = await waitUntilReady(tryon, product.id); // polls until swap_ready is true
}
if (ready.tryon_status !== 'active') {
  await tryon.products.update(
    ready.id,
    ready.model_type ? { tryon_enabled: true } : { mode: 'swap', tryon_enabled: true },
  );
}
```

- `mode: 'swap'` is AI photo try-on, the mode the API can set up from start to finish.
- Don't send `mode` for a product that already has one: changing the mode switches try-on off,
  and it may undo a real-time AR choice the user made in the panel.
- **Real-time AR** (`mode: 'realtime'`) needs a 3D model, set up by the user in the panel (AI-built
  from photos for eyewear and watches; jewelry needs a supplied GLB file). The API can't attach
  one. ([Product lifecycle](https://docs.tryonvirtual.com/developers/product-lifecycle/))

## 6. Put the button on the product page

Show it only when the product is ready, and use the store's own id as the product id:

```ts
import { embedSnippet, isRenderable } from 'tryonvirtual';

if (isRenderable(product)) {
  html += embedSnippet({ shopSlug: process.env.TRYON_SHOP_SLUG!, productId: 'aviator-sunglasses' });
}
```

`embedSnippet` returns the two snippets the page needs, the button and that product's script:

```html
<button type="button" data-tryon-product-id="PRODUCT_ID">Try On</button>
<script async src="https://widget.tryonvirtual.com/api/v1/tryon/scripts/embed/bootstrap.js?shop_slug=YOUR_SHOP_SLUG&productId=PRODUCT_ID"></script>
```

- `isRenderable` is true when try-on is on and the product is ready for its mode (AI photo
  try-on: images processed; real-time AR: a 3D model is active). Rendering the button before
  that opens an empty try-on.
- Do the check where the page is generated: at build time for a static site, at request time
  for server rendering (cache it: the API allows 120 requests a minute per key), or against a
  local copy of the product data.
- **If the API call fails, render the page without the button.** Try-on is an extra: a product
  page must never fail or wait because of it. At request time, create the client with
  `{ maxRetries: 0, timeoutMs: 3000 }` and catch errors.
- **Client-side routing** (Next.js, Remix, Nuxt, any single-page app): the script runs once per
  page load, binds buttons on `DOMContentLoaded`, and fixes `window.openTryOn` to its product,
  and a script added as HTML doesn't run after a client-side navigation. So for these apps,
  never inject it with `innerHTML` or `dangerouslySetInnerHTML`: add the `<script>` element from
  code in the product view, and on each product change remove the old one and
  `delete window.openTryOn` first; open try-on from your own button with `window.openTryOn()`. See
  https://docs.tryonvirtual.com/developers/custom-storefront/#3-handle-client-side-routing and
  the Next.js example in `examples/nextjs/`.
- **One product per page.** Every script defines the same `window.openTryOn`, so a second one
  replaces the first. On listing pages, link to the product page instead.
- Style the button freely, or open try-on from your own element with `window.openTryOn()`.
- Details: [Storefront integration](https://docs.tryonvirtual.com/developers/storefront-integration/).
  The panel's Install page also generates the snippet for each product.

## 7. Check that it works

1. Load a product page that should have try-on: the button is there.
2. Click it: the try-on opens for that product.
3. Load a product without try-on: no button.

If the button doesn't appear, check `isRenderable` for that product, then the browser console.
([Troubleshooting](https://docs.tryonvirtual.com/developers/troubleshooting/))

## 8. Limits and errors

- 120 requests per minute per key. The client waits for `Retry-After` and retries; on a big sync,
  go product by product rather than all at once.
- Errors have one shape, `{"error": {"code": "...", "message": "..."}}`; the client throws them
  as `TryOnError` with `code` and `status`. Codes: `unauthorized`, `not_found`,
  `validation_error`, `rate_limited`, `invalid_url`, `unreachable_url`, `timed_out`, `not_an_image`,
  `too_large`, `shopify_products_managed_in_shopify` (a Shopify store's products are created and deleted in Shopify). ([Errors and limits](https://docs.tryonvirtual.com/developers/errors-and-limits/))
- At most 10 active API keys per account.

## Links

- Quickstart: https://docs.tryonvirtual.com/developers/quickstart/
- API reference: https://docs.tryonvirtual.com/api/
- OpenAPI spec: https://api.integration.tryonvirtual.com/openapi.yaml
- Docs for agents: https://docs.tryonvirtual.com/llms.txt
- Help: the support chat in the panel (https://panel.tryonvirtual.com)

## Working on this repo

For changes to this package itself, not for store integrations:

- `npm test`, `npm run typecheck`, `npm run build`.
- No runtime dependencies: the client uses the global `fetch`.
- Types come from the live API spec: `npm run spec:update` regenerates `spec/openapi.public.yaml`
  and `src/generated/schema.ts` (never edit those by hand); `npm run spec:check` fails when the
  live spec has changed.
- The client must stay server-side: keep the browser check in `src/http.ts`.
