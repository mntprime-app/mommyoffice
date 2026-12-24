// DEV/TEST ONLY. Run: npm run test:checkout
// Bundles tests/checkout/harness.jsx against the real CheckoutView with esbuild,
// runs it in jsdom and fails (exit 1) if form -> qr -> success crashes.
// Not imported by the app; nothing here reaches the production bundle.
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const harnessFile = process.argv[3] || 'tests/checkout/harness.jsx';
const harness = readFileSync(join(root, harnessFile), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'mo-checkout-test-'));
const entry = join(tmp, 'entry.jsx');
const target = (process.argv[2] || 'src/components/ui/CheckoutView.tsx').replace(/\\/g, '/');
writeFileSync(entry, harness.replace('__TARGET__', resolve(root, target).replace(/\\/g, '/')));
const out = join(tmp, 'out.cjs');

await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out,
  jsx: 'automatic', logLevel: 'error',
  nodePaths: [join(root, 'node_modules')],
  alias: {
    '@/lib/supabase/client': resolve(root, 'tests/checkout/mocks/supabase.js'),
    'next/link': resolve(root, 'tests/checkout/mocks/link.js'),
    '@': resolve(root, 'src'),
    react: resolve(root, 'node_modules/react'),
    'react-dom': resolve(root, 'node_modules/react-dom'),
  },
});

const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.local/mn/checkout/test-course' });
for (const [k, v] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, localStorage: dom.window.localStorage })) {
  Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
}
const mod = createRequire(import.meta.url)(out);
const r = await mod.run();
console.log(JSON.stringify(r));
const ok = typeof r.ok === 'boolean' ? r.ok : (r.reachedQR && r.showsSuccess && !r.thrown && r.hookErrors.length === 0);
console.log(ok ? `PASS: ${harnessFile}` : `FAIL: ${harnessFile} crashed or did not reach success`);
process.exit(ok ? 0 : 1);
