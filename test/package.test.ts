import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const ci = parse(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'));

describe('package.json', () => {
  it('gives CommonJS consumers the .d.cts types and ESM consumers the .d.ts', () => {
    expect(pkg.exports['.'].import).toEqual({ types: './dist/index.d.ts', default: './dist/index.js' });
    expect(pkg.exports['.'].require).toEqual({ types: './dist/index.d.cts', default: './dist/index.cjs' });
  });

  it('typechecks, tests and builds before every publish', () => {
    expect(pkg.scripts.prepublishOnly).toBe('npm run typecheck && npm test && npm run build');
  });
});

describe('CI', () => {
  it('runs the toolchain on Node versions it supports', () => {
    expect(ci.jobs.test.strategy.matrix.node).toEqual([20, 22, 24]);
  });

  it('checks the built package still loads on Node 18', () => {
    const steps = JSON.stringify(ci.jobs['node-18'].steps);
    expect(steps).toContain('"node-version":18');
    expect(steps).toContain("require('./dist/index.cjs')");
    expect(steps).toContain("import('./dist/index.js')");
  });
});

describe('npm search keywords', () => {
  it('covers the words developers search for', () => {
    for (const k of ['virtual-try-on', 'sdk', 'api-client', 'typescript', 'nextjs', 'headless-commerce', 'ai-try-on']) {
      expect(pkg.keywords).toContain(k);
    }
  });
});

describe('context7.json', () => {
  const read = () => JSON.parse(readFileSync(new URL('../context7.json', import.meta.url), 'utf8'));

  it('stays inside the limits Context7 enforces (one bad rule drops them all)', () => {
    const c = read();
    expect(c.$schema).toBe('https://context7.com/schema/context7.json');
    expect(c.projectTitle.length).toBeLessThanOrEqual(100);
    expect(c.description.length).toBeLessThanOrEqual(500);
    expect(c.rules.length).toBeGreaterThan(0);
    expect(c.rules.length).toBeLessThanOrEqual(50);
    for (const r of c.rules) expect(r.length).toBeLessThanOrEqual(255);
  });

  it('indexes the guides, not the tests, spec or generated types', () => {
    expect(read().excludeFolders).toEqual(expect.arrayContaining(['test', 'spec', 'scripts', 'src/generated']));
  });
});
