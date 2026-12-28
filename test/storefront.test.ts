import { describe, expect, it } from 'vitest';
import { embedSnippet, isRenderable } from '../src/storefront';

const base = { tryon_status: 'active', model_type: 'swap', swap_ready: true, active_asset_id: null } as const;

describe('isRenderable, swap products', () => {
  it('is true when active and swap_ready', () => {
    expect(isRenderable(base)).toBe(true);
  });
  it('is false while images are still processing', () => {
    expect(isRenderable({ ...base, swap_ready: false })).toBe(false);
  });
  it('is false when try-on is off', () => {
    expect(isRenderable({ ...base, tryon_status: 'inactive' })).toBe(false);
  });
  it('is false with an active 3D asset but no finished images', () => {
    expect(isRenderable({ ...base, swap_ready: false, active_asset_id: 'a-1' })).toBe(false);
  });
});

describe('isRenderable, real-time AR products', () => {
  const ar = { ...base, model_type: 'realtime', swap_ready: false } as const;
  it('is true when active with an active 3D asset, whatever swap_ready says', () => {
    expect(isRenderable({ ...ar, active_asset_id: 'a-1' })).toBe(true);
  });
  it('is false without an active 3D asset', () => {
    expect(isRenderable({ ...ar, active_asset_id: null })).toBe(false);
  });
});

describe('embedSnippet', () => {
  it('writes the documented button and bootstrap script', () => {
    expect(embedSnippet({ shopSlug: 'my-shop', productId: '9c1e2f3a-4b5c-4d6e-8f7a-1234567890ab' })).toBe(
      '<button type="button" data-tryon-product-id="9c1e2f3a-4b5c-4d6e-8f7a-1234567890ab">Try On</button>\n' +
        '<script async src="https://widget.tryonvirtual.com/api/v1/tryon/scripts/embed/bootstrap.js?shop_slug=my-shop&amp;productId=9c1e2f3a-4b5c-4d6e-8f7a-1234567890ab"></script>',
    );
  });

  it('escapes ids for the attribute and for the URL', () => {
    const html = embedSnippet({ shopSlug: 'a b', productId: 'SKU "1"&<x>' });
    expect(html).toContain('data-tryon-product-id="SKU &quot;1&quot;&amp;&lt;x&gt;"');
    expect(html).toContain('?shop_slug=a%20b&amp;productId=SKU%20%221%22%26%3Cx%3E"');
  });

  it('escapes a custom label', () => {
    expect(embedSnippet({ shopSlug: 's', productId: 'p', label: 'See it <on> you' })).toContain(
      '>See it &lt;on&gt; you</button>',
    );
  });

  it('accepts a numeric product id, as a database id often is', () => {
    expect(embedSnippet({ shopSlug: 's', productId: 1234 as unknown as string })).toContain(
      'data-tryon-product-id="1234"',
    );
  });

  it.each([
    ['shopSlug', { shopSlug: '', productId: 'p' }],
    ['shopSlug', { shopSlug: undefined, productId: 'p' }],
    ['productId', { shopSlug: 's', productId: '' }],
  ])('refuses a missing %s', (_name, input) => {
    expect(() => embedSnippet(input as unknown as Parameters<typeof embedSnippet>[0])).toThrow(
      expect.objectContaining({ code: 'validation_error' }),
    );
  });
});
