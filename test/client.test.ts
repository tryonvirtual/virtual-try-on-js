import { describe, expect, it, vi } from 'vitest';
import { TryOn } from '../src/client';

const product = { id: 'p-1', external_id: 'SKU-1', title: 'Aviator', swap_ready: false, images: [] };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function setup(body: unknown, status = 200) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => json(body, status));
  const tryon = new TryOn({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch });
  const call = () => {
    const [url, init] = fetch.mock.calls[0]!;
    return { url: url.replace('https://api.integration.tryonvirtual.com/v1', ''), method: init?.method, body: init?.body };
  };
  return { tryon, call };
}

describe('products', () => {
  it('list sends the filters as query parameters', async () => {
    const page = { products: [product], total: 1, page: 1, limit: 20 };
    const { tryon, call } = setup(page);
    await expect(tryon.products.list({ external_id: 'SKU 1', tryon_status: 'active' })).resolves.toEqual(page);
    expect(call()).toMatchObject({ method: 'GET', url: '/products?external_id=SKU+1&tryon_status=active' });
  });

  it('get unwraps the product and encodes the id', async () => {
    const { tryon, call } = setup({ product });
    await expect(tryon.products.get('a/b')).resolves.toEqual(product);
    expect(call()).toMatchObject({ method: 'GET', url: '/products/a%2Fb' });
  });

  it('create posts the input and maps images_failed to imagesFailed', async () => {
    const failed = [{ url: 'https://x.test/a.jpg', code: 'unreachable_url', message: 'Timed out' }];
    const { tryon, call } = setup({ product, images_failed: failed }, 201);
    const input = { title: 'Aviator', category: 'eyewear' as const, images: ['https://x.test/a.jpg'] };
    await expect(tryon.products.create(input)).resolves.toEqual({ product, imagesFailed: failed });
    expect(call()).toMatchObject({ method: 'POST', url: '/products', body: JSON.stringify(input) });
  });

  it('create returns an empty imagesFailed when the API omits it', async () => {
    const { tryon } = setup({ product }, 201);
    await expect(tryon.products.create({ title: 'A', category: 'bag' })).resolves.toEqual({ product, imagesFailed: [] });
  });

  it('update patches and unwraps the product', async () => {
    const { tryon, call } = setup({ product });
    await expect(tryon.products.update('p-1', { mode: 'swap', tryon_enabled: true })).resolves.toEqual(product);
    expect(call()).toMatchObject({ method: 'PATCH', url: '/products/p-1', body: '{"mode":"swap","tryon_enabled":true}' });
  });

  it('delete resolves to undefined', async () => {
    const { tryon, call } = setup({ deleted: true });
    await expect(tryon.products.delete('p-1')).resolves.toBeUndefined();
    expect(call()).toMatchObject({ method: 'DELETE', url: '/products/p-1' });
  });
});

describe('images', () => {
  const image = { id: 'i-1', url: 'https://cdn.test/i.jpg', position: 0, is_primary: true, created_at: '2026-12-29T00:00:00Z' };

  it('add posts the URL and unwraps the image', async () => {
    const { tryon, call } = setup({ image }, 201);
    await expect(tryon.images.add('p-1', 'https://x.test/a.jpg')).resolves.toEqual(image);
    expect(call()).toMatchObject({ method: 'POST', url: '/products/p-1/images', body: '{"url":"https://x.test/a.jpg"}' });
  });

  it('upload sends the file in the multipart image field', async () => {
    const { tryon, call } = setup({ image }, 201);
    await expect(tryon.images.upload('p-1', new Blob(['png'], { type: 'image/png' }), 'a.png')).resolves.toEqual(image);
    const { method, url, body } = call();
    expect({ method, url }).toEqual({ method: 'POST', url: '/products/p-1/images' });
    expect(body).toBeInstanceOf(FormData);
    expect(((body as FormData).get('image') as File).name).toBe('a.png');
  });

  it('delete resolves to undefined', async () => {
    const { tryon, call } = setup({ deleted: true });
    await expect(tryon.images.delete('p-1', 'i-1')).resolves.toBeUndefined();
    expect(call()).toMatchObject({ method: 'DELETE', url: '/products/p-1/images/i-1' });
  });
});

describe('usage', () => {
  it('get returns the usage summary', async () => {
    const usage = { month: '2026-12', plan: { name: 'Essentials' } };
    const { tryon, call } = setup(usage);
    await expect(tryon.usage.get()).resolves.toEqual(usage);
    expect(call()).toMatchObject({ method: 'GET', url: '/usage' });
  });
});
