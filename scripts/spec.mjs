#!/usr/bin/env node
// Keeps spec/openapi.public.yaml (and the types generated from it) in step
// with the live TryOn public API spec.
//
//   node scripts/spec.mjs update   fetch the live spec, filter it, write it, regenerate types
//   node scripts/spec.mjs check    exit 1 when the filtered live spec differs from the committed one
//
// The /connect/* paths are left out: only the WooCommerce plugin uses them.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';

export const LIVE_SPEC_URL = 'https://api.integration.tryonvirtual.com/openapi.yaml';
const SPEC_PATH = fileURLToPath(new URL('../spec/openapi.public.yaml', import.meta.url));
const TYPES_PATH = fileURLToPath(new URL('../src/generated/schema.ts', import.meta.url));

const isPrivatePath = (path) => path === '/connect' || path.startsWith('/connect/');

/** Returns a copy of the spec without the plugin-only paths and the tags only they used. */
export function filterSpec(doc) {
  const out = structuredClone(doc);
  out.paths = Object.fromEntries(Object.entries(out.paths ?? {}).filter(([p]) => !isPrivatePath(p)));
  if (Array.isArray(out.tags)) {
    const used = new Set();
    for (const item of Object.values(out.paths)) {
      for (const op of Object.values(item ?? {})) {
        if (op && typeof op === 'object' && Array.isArray(op.tags)) op.tags.forEach((t) => used.add(t));
      }
    }
    out.tags = out.tags.filter((t) => used.has(t.name));
  }
  return out;
}

async function fetchFilteredLive() {
  const res = await fetch(LIVE_SPEC_URL, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`GET ${LIVE_SPEC_URL} → HTTP ${res.status}`);
  return stringify(filterSpec(parse(await res.text())), { lineWidth: 0 });
}

async function main(mode) {
  const live = await fetchFilteredLive();
  if (mode === 'update') {
    writeFileSync(SPEC_PATH, live);
    execFileSync('npx', ['openapi-typescript', SPEC_PATH, '-o', TYPES_PATH], { stdio: 'inherit' });
    console.log('spec updated');
  } else if (mode === 'check') {
    const committed = readFileSync(SPEC_PATH, 'utf8');
    if (committed === live) {
      console.log('spec is current');
    } else {
      const a = committed.split('\n');
      const b = live.split('\n');
      const changed = b.filter((line, i) => line !== a[i]).length;
      console.error(`The live API spec changed (${changed} lines differ). Run \`npm run spec:update\`, review the types, and update the client.`);
      process.exit(1);
    }
  } else {
    console.error('usage: node scripts/spec.mjs update|check');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
