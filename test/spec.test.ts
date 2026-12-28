import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
// @ts-expect-error plain ESM script without types
import { filterSpec } from '../scripts/spec.mjs';

const CATEGORIES = ['eyewear', 'watch', 'shoes', 'jewelry', 'clothes', 'bag', 'luggage', 'beauty'];
const PUBLIC_PATHS = [
  '/products',
  '/products/{product_id}',
  '/products/{product_id}/images',
  '/products/{product_id}/images/{image_id}',
  '/usage',
];

describe('filterSpec', () => {
  it('removes the /connect paths and keeps the public ones', () => {
    const doc = {
      tags: [{ name: 'Products' }, { name: 'Connect' }],
      paths: {
        ...Object.fromEntries(PUBLIC_PATHS.map((p) => [p, { get: { tags: ['Products'] } }])),
        '/connect/token': { post: { tags: ['Connect'] } },
        '/connect/revoke': { post: { tags: ['Connect'] } },
      },
    };
    const out = filterSpec(doc);
    expect(Object.keys(out.paths).sort()).toEqual([...PUBLIC_PATHS].sort());
    expect(out.tags.map((t: { name: string }) => t.name)).toEqual(['Products']);
  });
});

describe('committed public spec', () => {
  const spec = parse(readFileSync(new URL('../spec/openapi.public.yaml', import.meta.url), 'utf8'));

  it('has no /connect path', () => {
    expect(Object.keys(spec.paths).filter((p) => p.startsWith('/connect'))).toEqual([]);
  });

  it('lists the eight categories', () => {
    expect(spec.components.schemas.Category.enum).toEqual(CATEGORIES);
  });
});
