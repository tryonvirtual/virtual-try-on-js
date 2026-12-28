// Server component (Next.js App Router): the API key stays on the server. This example
// uses your store's product handle as the external_id you set when syncing to TryOn.
//
// Env: TRYON_API_KEY=tryon_sk_...  TRYON_SHOP_SLUG=your-shop
import { TryOn, isRenderable } from '@tryonvirtual/sdk';
import { TryOnButton } from './TryOnButton';

// Re-check try-on readiness every 5 minutes instead of on every page view: the API
// allows 120 requests per minute per key.
export const revalidate = 300;

/** Whether to show the button. Any failure means "no button": the page must never depend on TryOn. */
async function tryOnReady(handle: string): Promise<boolean> {
  try {
    // Created here, not at module scope, so `next build` works without the key.
    // No retries and a short timeout: a page request must not wait on the API.
    const tryon = new TryOn({ apiKey: process.env.TRYON_API_KEY!, maxRetries: 0, timeoutMs: 3000 });
    const { products } = await tryon.products.list({ external_id: handle });
    return products[0] ? isRenderable(products[0]) : false;
  } catch {
    return false;
  }
}

export default async function ProductPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const showTryOn = await tryOnReady(handle);

  return (
    <main>
      {/* ...your product page... */}
      {showTryOn && <TryOnButton shopSlug={process.env.TRYON_SHOP_SLUG!} productId={handle} />}
    </main>
  );
}
