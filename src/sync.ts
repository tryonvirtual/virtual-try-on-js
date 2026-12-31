import type { TryOn } from './client';
import { TryOnError } from './errors';
import type { CreateProductInput, ImageFailure, Product, UpdateProductInput } from './types';

const MAX_IMAGES = 10;
/** Errors that are about the image URL itself; anything else (auth, server, rate limit, network) is thrown. */
const IMAGE_ERROR_CODES = new Set(['invalid_url', 'unreachable_url', 'timed_out', 'not_an_image', 'too_large', 'validation_error']);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type UpsertInput = CreateProductInput & { external_id: string };

/**
 * Creates the product if your `external_id` is new, otherwise updates its title,
 * category, sub_type and handle. It never touches the images of an existing product:
 * the API can't tell a photo it already has from a new one, so adding them again would
 * duplicate them. Use `replaceImages` when a product's photos change.
 */
export async function upsertByExternalId(
  client: TryOn,
  input: UpsertInput,
): Promise<{ product: Product; created: boolean; imagesFailed: ImageFailure[] }> {
  if (!input?.external_id) {
    throw new TryOnError('validation_error', 'upsertByExternalId needs an external_id (your own product id).');
  }
  const { products } = await client.products.list({ external_id: input.external_id });
  const existing = products[0];
  if (!existing) {
    const { product, imagesFailed } = await client.products.create(input);
    return { product, created: true, imagesFailed };
  }
  const changes: UpdateProductInput = {};
  if (input.title !== undefined) changes.title = input.title;
  if (input.category !== undefined) changes.category = input.category;
  if (input.sub_type !== undefined) changes.sub_type = input.sub_type;
  if (input.handle !== undefined) changes.handle = input.handle;
  const product = await client.products.update(existing.id, changes);
  return { product, created: false, imagesFailed: [] };
}

/**
 * Polls the product until its images are processed for AI photo try-on (`swap_ready`),
 * usually under a minute. Throws `TryOnError` with code `not_ready` on timeout.
 */
export async function waitUntilReady(
  client: TryOn,
  id: string,
  { timeoutMs = 180_000, intervalMs = 3_000 }: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<Product> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const product = await client.products.get(id);
    if (product.swap_ready) return product;
    if (Date.now() + intervalMs > deadline) {
      const seconds = Math.round(timeoutMs / 1000);
      const message =
        product.images.length === 0
          ? `Product ${id} has no images, so it can't become ready. Every image URL failed: check imagesFailed from create and add one that works.`
          : `Image processing for product ${id} has not finished after ${seconds}s. If it stays this way, an image likely failed: check imagesFailed from create.`;
      throw new TryOnError('not_ready', message);
    }
    await sleep(intervalMs);
  }
}

/**
 * Replaces a product's images with these URLs (at most 10). The API re-processes a
 * product with all its current images each time one is added, and deleting one doesn't
 * re-process, so the order matters:
 *   1. add new images until one succeeds (the product is never left without images);
 *   2. delete the old images;
 *   3. add the remaining URLs; if none came after step 2, delete the first new image and
 *      add its URL again, so the last processing run sees only the new images.
 * If no new image can be added, the old images stay. Per-URL failures are returned in
 * `imagesFailed`; any other error (auth, server, rate limit, network, timeout) is thrown.
 */
export async function replaceImages(
  client: TryOn,
  productId: string,
  urls: string[],
): Promise<{ product: Product; imagesFailed: ImageFailure[] }> {
  if (urls.length > MAX_IMAGES) {
    throw new TryOnError('validation_error', `A product holds at most ${MAX_IMAGES} images; got ${urls.length}.`);
  }
  const before = await client.products.get(productId);
  const imagesFailed: ImageFailure[] = [];

  const add = async (url: string) => {
    try {
      return await client.images.add(productId, url);
    } catch (e) {
      if (!(e instanceof TryOnError) || !IMAGE_ERROR_CODES.has(e.code)) throw e;
      imagesFailed.push({ url, code: e.code, message: e.message });
      return undefined;
    }
  };

  let first: { url: string; id: string } | undefined;
  let next = 0;
  while (!first && next < urls.length) {
    const url = urls[next++]!;
    const img = await add(url);
    if (img) first = { url, id: img.id };
  }

  if (first) {
    for (const old of before.images) await client.images.delete(productId, old.id);
    let addedAfter = 0;
    for (; next < urls.length; next++) if (await add(urls[next]!)) addedAfter++;
    if (addedAfter === 0) {
      await client.images.delete(productId, first.id);
      await add(first.url);
    }
  }
  return { product: await client.products.get(productId), imagesFailed };
}
