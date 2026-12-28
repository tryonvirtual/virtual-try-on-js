# Examples

Both examples run on the server: the TryOn API key is a secret.

| Example | What it shows |
|---|---|
| [`sync-catalog.mjs`](sync-catalog.mjs) | Sync products by your own id, wait for image processing, switch AI photo try-on on, print the storefront snippet. `TRYON_API_KEY=tryon_sk_... TRYON_SHOP_SLUG=your-shop node examples/sync-catalog.mjs` |
| [`nextjs/app/products/[handle]/`](nextjs/app/products/%5Bhandle%5D/) | A Next.js product page: the server checks readiness (every 5 minutes, and no button if TryOn is unreachable); a client component loads the script per product, so it keeps working across client-side navigation. |

Find your API key in the [panel](https://panel.tryonvirtual.com) under **Settings → API Keys**, and your shop slug under **Settings → Shop**.
