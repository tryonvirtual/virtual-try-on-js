import { afterEach, describe, expect, it, vi } from 'vitest';
import { TryOn } from '../src/client';
import { replaceImages, upsertByExternalId, waitUntilReady } from '../src/sync';

type Handler = (method: string, path: string, body: unknown) => { status?: number; body: unknown };

function fakeApi(handler: Handler) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace('https://api.integration.tryonvirtual.com/v1', '');
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method: init?.method ?? 'GET', path, body });
    const res = handler(init?.method ?? 'GET', path, body);
    return new Response(JSON.stringify(res.body), { status: res.status ?? 200 });
  });
  const tryon = new TryOn({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch });
  return { tryon, calls };
}

const product = (over: Record<string, unknown> = {}) => ({
  id: 'p-1', external_id: 'SKU-1', title: 'Aviator', category: 'eyewear', swap_ready: false, images: [], ...over,
});
const image = (id: string) => ({ id, url: `https://cdn.test/${id}.jpg`, position: 0, is_primary: false, created_at: '' });

afterEach(() => vi.useRealTimers());

describe('upsertByExternalId', () => {
  it('creates the product, with its images, when the external_id is new', async () => {
    const { tryon, calls } = fakeApi((method) =>
      method === 'GET'
        ? { body: { products: [], total: 0, page: 1, limit: 20 } }
        : { status: 201, body: { product: product(), images_failed: [] } },
    );
    const input = { external_id: 'SKU-1', title: 'Aviator', category: 'eyewear' as const, images: ['https://x.test/a.jpg'] };
    const res = await upsertByExternalId(tryon, input);
    expect(res).toMatchObject({ created: true, product: { id: 'p-1' }, imagesFailed: [] });
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/products?external_id=SKU-1' });
    expect(calls[1]).toMatchObject({ method: 'POST', path: '/products', body: input });
  });

  it('updates title, category and sub_type of an existing product and sends no images', async () => {
    const { tryon, calls } = fakeApi((method) =>
      method === 'GET'
        ? { body: { products: [product()], total: 1, page: 1, limit: 20 } }
        : { body: { product: product({ title: 'Aviator II' }) } },
    );
    const res = await upsertByExternalId(tryon, {
      external_id: 'SKU-1', title: 'Aviator II', category: 'jewelry', sub_type: 'earring', images: ['https://x.test/new.jpg'],
    });
    expect(res).toMatchObject({ created: false, product: { title: 'Aviator II' }, imagesFailed: [] });
    expect(calls[1]).toMatchObject({
      method: 'PATCH', path: '/products/p-1', body: { title: 'Aviator II', category: 'jewelry', sub_type: 'earring' },
    });
    expect(calls).toHaveLength(2);
  });

  it('refuses input without an external_id', async () => {
    const { tryon } = fakeApi(() => ({ body: {} }));
    await expect(
      upsertByExternalId(tryon, { title: 'A', category: 'bag' } as unknown as Parameters<typeof upsertByExternalId>[1]),
    ).rejects.toMatchObject({ code: 'validation_error' });
  });
});

describe('waitUntilReady', () => {
  it('polls until swap_ready and returns the product', async () => {
    vi.useFakeTimers();
    let polls = 0;
    const { tryon } = fakeApi(() => ({ body: { product: product({ swap_ready: ++polls >= 3, images: [image('i-1')] }) } }));
    const p = waitUntilReady(tryon, 'p-1', { intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(2000);
    await expect(p).resolves.toMatchObject({ swap_ready: true });
    expect(polls).toBe(3);
  });

  it('times out saying the product has no images', async () => {
    vi.useFakeTimers();
    const { tryon } = fakeApi(() => ({ body: { product: product({ images: [] }) } }));
    const p = waitUntilReady(tryon, 'p-1', { timeoutMs: 5000, intervalMs: 1000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(6000);
    const err = await p;
    expect(err).toMatchObject({ code: 'not_ready' });
    expect(err.message).toMatch(/no images/);
  });

  it('times out saying processing has not finished when there are images', async () => {
    vi.useFakeTimers();
    const { tryon } = fakeApi(() => ({ body: { product: product({ images: [image('i-1')] }) } }));
    const p = waitUntilReady(tryon, 'p-1', { timeoutMs: 5000, intervalMs: 1000 }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(6000);
    const err = await p;
    expect(err).toMatchObject({ code: 'not_ready' });
    expect(err.message).toMatch(/not finished/);
  });
});

describe('replaceImages', () => {
  it('refuses more than 10 URLs', async () => {
    const { tryon } = fakeApi(() => ({ body: {} }));
    const urls = Array.from({ length: 11 }, (_, i) => `https://x.test/${i}.jpg`);
    await expect(replaceImages(tryon, 'p-1', urls)).rejects.toMatchObject({ code: 'validation_error' });
  });

  // The API re-processes a product with all its current images on every add, and a delete
  // doesn't re-process: the last add must come after the old images are gone.
  const lastProcessingSeesOnlyNewImages = (order: string[]) => {
    const firstAdd = order.indexOf('POST /products/p-1/images');
    const firstDelete = order.findIndex((c) => c.startsWith('DELETE'));
    const lastDelete = order.map((c) => c.startsWith('DELETE')).lastIndexOf(true);
    const lastAdd = order.lastIndexOf('POST /products/p-1/images');
    expect(firstAdd).toBeLessThan(firstDelete);
    expect(lastAdd).toBeGreaterThan(lastDelete);
  };

  it('adds a new image before deleting the old ones, and adds the rest after', async () => {
    let added = 0;
    const { tryon, calls } = fakeApi((method) => {
      if (method === 'POST') return { status: 201, body: { image: image(`new-${++added}`) } };
      if (method === 'DELETE') return { body: { deleted: true } };
      return { body: { product: product({ images: [image('old-1'), image('old-2')] }) } };
    });
    await replaceImages(tryon, 'p-1', ['https://x.test/a.jpg', 'https://x.test/b.jpg']);
    const order = calls.map((c) => `${c.method} ${c.path}`);
    lastProcessingSeesOnlyNewImages(order);
    expect(order.filter((c) => c.startsWith('DELETE'))).toEqual([
      'DELETE /products/p-1/images/old-1',
      'DELETE /products/p-1/images/old-2',
    ]);
    expect(calls.filter((c) => c.method === 'POST').map((c) => (c.body as { url: string }).url)).toEqual([
      'https://x.test/a.jpg',
      'https://x.test/b.jpg',
    ]);
  });

  it('with one new image, re-adds it after deleting the old ones', async () => {
    let added = 0;
    const { tryon, calls } = fakeApi((method) => {
      if (method === 'POST') return { status: 201, body: { image: image(`new-${++added}`) } };
      if (method === 'DELETE') return { body: { deleted: true } };
      return { body: { product: product({ images: [image('old-1')] }) } };
    });
    const res = await replaceImages(tryon, 'p-1', ['https://x.test/a.jpg']);
    const order = calls.map((c) => `${c.method} ${c.path}`);
    lastProcessingSeesOnlyNewImages(order);
    expect(order.filter((c) => c.startsWith('DELETE'))).toEqual([
      'DELETE /products/p-1/images/old-1',
      'DELETE /products/p-1/images/new-1',
    ]);
    expect(res.imagesFailed).toEqual([]);
  });

  it('reports a failed URL and still swaps when another add succeeded', async () => {
    const { tryon, calls } = fakeApi((method, _path, body) => {
      if (method === 'POST') {
        return (body as { url: string }).url.endsWith('bad.jpg')
          ? { status: 400, body: { error: { code: 'unreachable_url', message: 'Timed out' } } }
          : { status: 201, body: { image: image('new-1') } };
      }
      if (method === 'DELETE') return { body: { deleted: true } };
      return { body: { product: product({ images: [image('old-1')] }) } };
    });
    const res = await replaceImages(tryon, 'p-1', ['https://x.test/bad.jpg', 'https://x.test/good.jpg']);
    expect(res.imagesFailed).toEqual([{ url: 'https://x.test/bad.jpg', code: 'unreachable_url', message: 'Timed out' }]);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('keeps the old images when every add fails', async () => {
    const { tryon, calls } = fakeApi((method) => {
      if (method === 'POST') return { status: 400, body: { error: { code: 'not_an_image', message: 'Not an image' } } };
      return { body: { product: product({ images: [image('old-1')] }) } };
    });
    const res = await replaceImages(tryon, 'p-1', ['https://x.test/a.txt']);
    expect(res.imagesFailed).toHaveLength(1);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('rethrows a server error on the first add and keeps the old images', async () => {
    const { tryon, calls } = fakeApi((method) => {
      if (method === 'POST') return { status: 502, body: 'Bad gateway' };
      return { body: { product: product({ images: [image('old-1')] }) } };
    });
    await expect(replaceImages(tryon, 'p-1', ['https://x.test/a.jpg'])).rejects.toMatchObject({ code: 'http_error' });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('rethrows a server error after the old images are gone instead of calling it an image failure', async () => {
    let posts = 0;
    const { tryon } = fakeApi((method) => {
      if (method === 'POST') {
        return ++posts === 1 ? { status: 201, body: { image: image('new-1') } } : { status: 502, body: 'Bad gateway' };
      }
      if (method === 'DELETE') return { body: { deleted: true } };
      return { body: { product: product({ images: [image('old-1')] }) } };
    });
    await expect(replaceImages(tryon, 'p-1', ['https://x.test/a.jpg', 'https://x.test/b.jpg'])).rejects.toMatchObject({
      code: 'http_error',
    });
  });
});
