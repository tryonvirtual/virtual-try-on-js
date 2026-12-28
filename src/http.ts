import { TryOnError } from './errors';

export const DEFAULT_BASE_URL = 'https://api.integration.tryonvirtual.com/v1';
const MAX_RETRY_WAIT_SECONDS = 60;
const DEFAULT_TIMEOUT_MS = 30_000;

export interface ClientOptions {
  /** Your secret key (`tryon_sk_...`), from the panel: Settings → API Keys. Server-side only. */
  apiKey: string;
  baseUrl?: string;
  /** Retries after a 429, honouring Retry-After. Default 2. */
  maxRetries?: number;
  /** Abort a request that takes longer than this. Default 30 000 ms. */
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** The key is a secret: the client refuses to run in a browser unless this is set. */
  dangerouslyAllowBrowser?: boolean;
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  query?: Record<string, string | number | undefined>;
  json?: unknown;
  form?: FormData;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Http {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(opts: ClientOptions) {
    if (!opts?.apiKey) {
      throw new TryOnError('missing_api_key', 'Pass your TryOn API key: new TryOn({ apiKey: process.env.TRYON_API_KEY }).');
    }
    const g = globalThis as Record<string, unknown>;
    if (typeof g.window !== 'undefined' && typeof g.document !== 'undefined' && !opts.dangerouslyAllowBrowser) {
      throw new TryOnError(
        'browser_not_allowed',
        'The TryOn API key is a secret: use this client on your server, never in browser code.',
      );
    }
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.maxRetries = opts.maxRetries ?? 2;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = opts.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async request<T>(method: Method, path: string, init: RequestOptions = {}): Promise<T> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(init.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}`, Accept: 'application/json' };
    let body: BodyInit | undefined;
    if (init.form) {
      body = init.form;
    } else if (init.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.json);
    }

    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let res: Response;
      let parsed: unknown;
      try {
        res = await this.fetchFn(url.toString(), { method, headers, body, signal: controller.signal });
        if (res.ok) return (await res.json()) as T;
        parsed = await res.json().catch(() => undefined);
      } catch (e) {
        if (controller.signal.aborted) {
          throw new TryOnError('timeout', `TryOn API did not answer within ${this.timeoutMs} ms`);
        }
        throw e;
      } finally {
        clearTimeout(timer);
      }

      const envelope = (parsed as { error?: { code?: string; message?: string } } | undefined)?.error;

      if (res.status === 429) {
        const header = Number(res.headers.get('Retry-After'));
        const retryAfter = Number.isFinite(header) && header > 0 ? header : attempt + 1;
        if (attempt < this.maxRetries) {
          await sleep(Math.min(retryAfter, MAX_RETRY_WAIT_SECONDS) * 1000);
          continue;
        }
        throw new TryOnError('rate_limited', envelope?.message ?? 'Rate limit exceeded', 429, retryAfter);
      }
      if (envelope?.code) throw new TryOnError(envelope.code, envelope.message ?? envelope.code, res.status);
      throw new TryOnError('http_error', `TryOn API returned HTTP ${res.status}`, res.status);
    }
  }
}
