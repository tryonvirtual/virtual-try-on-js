// Server component (Next.js App Router): runs on the server, so the API key never
// reaches the browser. This example uses your store's product handle as the
// external_id you set when syncing products to TryOn.
//
// Env: TRYON_API_KEY=tryon_sk_...  TRYON_SHOP_SLUG=your-shop
import { TryOn, embedSnippet, isRenderable } from '@tryonvirtual/sdk';

const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY! });

// Re-check try-on readiness every 5 minutes instead of on every page view: the API
// allows 120 requests per minute per key.
export const revalidate = 300;

export default async function ProductPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const { products } = await tryon.products.list({ external_id: handle });
  const tryonProduct = products[0];
  const tryonHtml =
    tryonProduct && isRenderable(tryonProduct)
      ? embedSnippet({ shopSlug: process.env.TRYON_SHOP_SLUG!, productId: handle })
      : null;

  return (
    <main>
      {/* ...your product page... */}
      {tryonHtml && <div dangerouslySetInnerHTML={{ __html: tryonHtml }} />}
    </main>
  );
}
