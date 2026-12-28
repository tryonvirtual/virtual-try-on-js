// Sync products from your store to TryOn, switch AI photo try-on on, and print the
// storefront snippet for each product that is ready.
//
//   TRYON_API_KEY=tryon_sk_... TRYON_SHOP_SLUG=your-shop node examples/sync-catalog.mjs
//
// Run it on your server or in CI, never in the browser: the API key is a secret.
import { TryOn, embedSnippet, isRenderable, upsertByExternalId, waitUntilReady } from '@tryonvirtual/sdk';

const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY });
const shopSlug = process.env.TRYON_SHOP_SLUG;

// Replace with products from your own catalog. external_id is your own id (SKU,
// database id or handle); you can use it in the storefront snippet instead of ours.
const catalog = [
  {
    external_id: 'aviator-sunglasses',
    title: 'Aviator Sunglasses',
    category: 'eyewear',
    images: ['https://yourstore.com/images/aviator.jpg'],
  },
  {
    external_id: 'gold-hoop-earrings',
    title: 'Gold Hoop Earrings',
    category: 'jewelry',
    sub_type: 'earring',
    images: ['https://yourstore.com/images/gold-hoops.jpg'],
  },
];

for (const item of catalog) {
  const { product, created, imagesFailed } = await upsertByExternalId(tryon, item);
  console.log(`${created ? 'created' : 'updated'} ${item.external_id} → ${product.id}`);
  for (const f of imagesFailed) console.warn(`  image failed (${f.code}): ${f.url} — ${f.message}`);

  let ready = product;
  if (product.model_type !== 'realtime' && !product.swap_ready) {
    try {
      ready = await waitUntilReady(tryon, product.id);
    } catch (e) {
      console.warn(`  not ready: ${e.message}`);
      continue;
    }
  }

  // Switch try-on on without overriding a mode already chosen in the panel
  // (changing mode on an enabled product switches it off).
  if (ready.tryon_status !== 'active') {
    ready = await tryon.products.update(
      ready.id,
      ready.model_type ? { tryon_enabled: true } : { mode: 'swap', tryon_enabled: true },
    );
  }

  if (isRenderable(ready)) {
    console.log(embedSnippet({ shopSlug, productId: item.external_id }));
  }
}
