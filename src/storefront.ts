import { TryOnError } from './errors';
import type { Product } from './types';

const BOOTSTRAP_URL = 'https://widget.tryonvirtual.com/api/v1/tryon/scripts/embed/bootstrap.js';

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Whether the storefront should show the try-on button for this product.
 * Try-on must be on, and the product must be ready for its mode: AI photo try-on
 * (`swap`) needs `swap_ready`; real-time AR (`realtime`) needs an active 3D asset.
 */
export function isRenderable(
  product: Pick<Product, 'tryon_status' | 'model_type' | 'swap_ready' | 'active_asset_id'>,
): boolean {
  if (product.tryon_status !== 'active') return false;
  if (product.model_type === 'realtime') return product.active_asset_id != null;
  return product.swap_ready === true;
}

export interface EmbedSnippetOptions {
  /** Your shop slug, from the panel: Settings → Shop. */
  shopSlug: string;
  /** The TryOn product id, or your own `external_id` if you set one. A number is accepted. */
  productId: string | number;
  /** Button text. Default "Try On". */
  label?: string;
}

/**
 * The two snippets for one product page: the button and that product's bootstrap script.
 * One product per page: every bootstrap script defines the same `window.openTryOn`.
 */
export function embedSnippet({ shopSlug, productId: id, label = 'Try On' }: EmbedSnippetOptions): string {
  if (!shopSlug) throw new TryOnError('validation_error', 'embedSnippet needs your shopSlug (panel: Settings → Shop).');
  const productId = id === undefined || id === null ? '' : String(id);
  if (!productId) throw new TryOnError('validation_error', 'embedSnippet needs a productId.');
  const src = `${BOOTSTRAP_URL}?shop_slug=${encodeURIComponent(shopSlug)}&productId=${encodeURIComponent(productId)}`;
  return (
    `<button type="button" data-tryon-product-id="${escapeHtml(productId)}">${escapeHtml(String(label))}</button>\n` +
    `<script async src="${escapeHtml(src)}"></script>`
  );
}
