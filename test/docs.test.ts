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
