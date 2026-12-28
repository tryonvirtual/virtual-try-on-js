import { afterEach, describe, expect, it, vi } from 'vitest';
import { TryOnError } from '../src/errors';
import { Http } from '../src/http';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

function client(responses: Response[], extra: Record<string, unknown> = {}) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error('no more responses');
    return next;
  });
  const http = new Http({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch, ...extra });
  return { http, fetch };
}

const headersOf = (init: RequestInit | undefined) => new Headers(init?.headers);

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as Record<string, unknown>).window;
  delete (globalThis as Record<string, unknown>).document;
});

describe('Http requests', () => {
  it('sends the bearer key and a JSON body to the default base URL', async () => {
    const { http, fetch } = client([json({ ok: true })]);
    await http.request('POST', '/products', { json: { title: 'A' } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.integration.tryonvirtual.com/v1/products');
    expect(init?.method).toBe('POST');
    expect(headersOf(init).get('Authorization')).toBe('Bearer tryon_sk_test');
    expect(headersOf(init).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe('{"title":"A"}');
  });

  it('sends no Content-Type for a multipart form, so fetch sets the boundary', async () => {
    const { http, fetch } = client([json({ ok: true })]);
    const form = new FormData();
    form.append('image', new Blob(['x']), 'a.png');
    await http.request('POST', '/products/1/images', { form });
    const init = fetch.mock.calls[0]![1];
    expect(headersOf(init).get('Content-Type')).toBeNull();
    expect(init?.body).toBe(form);
  });

  it('drops undefined query values and encodes the rest', async () => {
    const { http, fetch } = client([json({ ok: true })]);
    await http.request('GET', '/products', { query: { external_id: 'SKU 1', page: 2, category: undefined } });
    expect(fetch.mock.calls[0]![0]).toBe('https://api.integration.tryonvirtual.com/v1/products?external_id=SKU+1&page=2');
  });

  it('uses a custom base URL without doubling the slash', async () => {
    const { http, fetch } = client([json({ ok: true })], { baseUrl: 'https://example.test/v1/' });
    await http.request('GET', '/usage');
    expect(fetch.mock.calls[0]![0]).toBe('https://example.test/v1/usage');
  });
});

describe('Http construction', () => {
  it.each([undefined, ''])('refuses a missing API key (%s)', (apiKey) => {
    expect(() => new Http({ apiKey: apiKey as string })).toThrow(
      expect.objectContaining({ code: 'missing_api_key' }),
    );
  });

  it('refuses to run in a browser', () => {
    (globalThis as Record<string, unknown>).window = {};
    (globalThis as Record<string, unknown>).document = {};
    expect(() => new Http({ apiKey: 'tryon_sk_test' })).toThrow(
      expect.objectContaining({ code: 'browser_not_allowed' }),
    );
  });

  it('runs in a browser when dangerouslyAllowBrowser is set', () => {
    (globalThis as Record<string, unknown>).window = {};
    (globalThis as Record<string, unknown>).document = {};
    expect(() => new Http({ apiKey: 'tryon_sk_test', dangerouslyAllowBrowser: true })).not.toThrow();
  });
});

describe('Http errors', () => {
  it('turns the error envelope into a TryOnError', async () => {
    const { http } = client([json({ error: { code: 'not_found', message: 'Product not found' } }, 404)]);
    const err = await http.request('GET', '/products/x').catch((e) => e);
    expect(err).toBeInstanceOf(TryOnError);
    expect(err).toMatchObject({ code: 'not_found', status: 404, message: 'Product not found' });
  });

  it('reports a non-JSON error body as http_error with its status', async () => {
    const { http } = client([new Response('<html>Bad gateway</html>', { status: 502 })]);
    const err = await http.request('GET', '/usage').catch((e) => e);
    expect(err).toBeInstanceOf(TryOnError);
    expect(err).toMatchObject({ code: 'http_error', status: 502 });
  });
});

describe('Http timeout', () => {
  const hangs = () =>
    vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        }),
    );

  it('aborts after timeoutMs with code timeout', async () => {
    vi.useFakeTimers();
    const fetch = hangs();
    const http = new Http({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch, timeoutMs: 5000 });
    const p = http.request('GET', '/usage').catch((e) => e);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toMatchObject({ code: 'timeout', status: 0 });
  });

  it('times out after 30 seconds by default', async () => {
    vi.useFakeTimers();
    const fetch = hangs();
    const http = new Http({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch });
    let settled = false;
    const p = http.request('GET', '/usage').catch((e) => ((settled = true), e));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toMatchObject({ code: 'timeout' });
  });
});

describe('Http rate limiting', () => {
  it('waits for Retry-After and retries a 429', async () => {
    vi.useFakeTimers();
    const { http, fetch } = client([
      json({ error: { code: 'rate_limited', message: 'Slow down' } }, 429, { 'Retry-After': '1' }),
      json({ ok: true }),
    ]);
    const p = http.request('GET', '/usage');
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up after maxRetries with rate_limited and the last Retry-After', async () => {
    vi.useFakeTimers();
    const limited = () => json({ error: { code: 'rate_limited', message: 'Slow down' } }, 429, { 'Retry-After': '2' });
    const { http, fetch } = client([limited(), limited(), limited()], { maxRetries: 2 });
    const p = http.request('GET', '/usage').catch((e) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    const err = await p;
    expect(err).toMatchObject({ code: 'rate_limited', status: 429, retryAfter: 2 });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('caps a huge Retry-After at 60 seconds', async () => {
    vi.useFakeTimers();
    const { http, fetch } = client([
      json({ error: { code: 'rate_limited', message: 'Slow down' } }, 429, { 'Retry-After': '3600' }),
      json({ ok: true }),
    ]);
    const p = http.request('GET', '/usage');
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(p).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry a network error', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const http = new Http({ apiKey: 'tryon_sk_test', fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(http.request('POST', '/products', { json: {} })).rejects.toThrow('fetch failed');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
