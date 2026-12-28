# Examples

Both examples run on the server: the TryOn API key is a secret.

| Example | What it shows |
|---|---|
| [`sync-catalog.mjs`](sync-catalog.mjs) | Sync products by your own id, wait for image processing, switch AI photo try-on on, print the storefront snippet. `TRYON_API_KEY=tryon_sk_... TRYON_SHOP_SLUG=your-shop node examples/sync-catalog.mjs` |
| [`nextjs/app/products/[handle]/page.tsx`](nextjs/app/products/%5Bhandle%5D/page.tsx) | A Next.js product page that shows the try-on button only when the product is ready, re-checked every 5 minutes. |

Find your API key in the [panel](https://panel.tryonvirtual.com) under **Settings → API Keys**, and your shop slug under **Settings → Shop**.
