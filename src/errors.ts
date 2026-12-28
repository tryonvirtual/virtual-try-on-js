/** Every error this package throws on purpose. `code` matches the API's error codes where there is one. */
export class TryOnError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(code: string, message: string, status = 0, retryAfter?: number) {
    super(message);
    this.name = 'TryOnError';
    this.code = code;
    this.status = status;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}
