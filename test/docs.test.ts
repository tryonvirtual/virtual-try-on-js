import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const SIGNUP =
  'https://tryonvirtual.com/virtual-try-on-api?utm_source=github&utm_medium=referral&utm_campaign=integration-kit';
const QUICKSTART = 'https://docs.tryonvirtual.com/developers/quickstart/';

describe('AGENTS.md', () => {
  it('exists', () => {
    expect(existsSync(new URL('../AGENTS.md', import.meta.url))).toBe(true);
  });

  it('lists exactly the categories the API accepts', () => {
    const spec = parse(read('spec/openapi.public.yaml'));
    const line = read('AGENTS.md')
      .split('\n')
      .find((l) => l.includes('Valid `category` values'));
    expect(line, 'a line with "Valid `category` values"').toBeDefined();
    const listed = [...line!.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).filter((v) => v !== 'category');
    expect(listed).toEqual(spec.components.schemas.Category.enum);
  });
});

describe.each(['AGENTS.md', 'README.md'])('%s', (file) => {
  it('links the tagged signup page and the quickstart', () => {
    const text = read(file);
    expect(text).toContain(SIGNUP);
    expect(text).toContain(QUICKSTART);
  });

  it('shows only placeholder API keys', () => {
    expect(read(file)).not.toMatch(/tryon_sk_(?!your_key)[A-Za-z0-9]/);
  });
});

describe('integration guidance', () => {
  const agents = read('AGENTS.md');
  const page = read('examples/nextjs/app/products/[handle]/page.tsx');
  const button = read('examples/nextjs/app/products/[handle]/TryOnButton.tsx');
  const sync = read('examples/sync-catalog.mjs');

  it('AGENTS.md tells client-routed apps not to inject the snippet as HTML', () => {
    expect(agents).toContain('https://docs.tryonvirtual.com/developers/custom-storefront/#3-handle-client-side-routing');
    expect(agents).toMatch(/never inject it with `innerHTML` or `dangerouslySetInnerHTML`/);
  });

  it('AGENTS.md keeps product pages up when the API fails', () => {
    expect(agents).toMatch(/If the API call fails, render the page without the button/);
  });

  it('AGENTS.md waits for image processing only for photo try-on', () => {
    expect(agents).toContain("product.model_type !== 'realtime'");
  });

  it('README quickstart does not override a mode already set', () => {
    expect(read('README.md')).toContain("ready.model_type ? { tryon_enabled: true } : { mode: 'swap', tryon_enabled: true }");
  });

  it('the Next.js example loads the script per product on the client and survives API failures', () => {
    expect(page).not.toContain('dangerouslySetInnerHTML');
    expect(page).toContain('maxRetries: 0');
    expect(page).toMatch(/catch/);
    expect(button).toContain("'use client'");
    expect(button).toContain('window.openTryOn');
    expect(button).toContain('delete window.openTryOn');
  });

  it('the sync example only enables products it created or that never had a mode, one failure at a time', () => {
    expect(sync).toMatch(/created \|\| !ready\.model_type/);
    expect(sync).toMatch(/catch \(e\) \{\n\s+console\.warn\(`\$\{item\.external_id\}: \$\{e\.message\}`\)/);
    expect(sync).toContain('product.images.length === 0');
  });
});
