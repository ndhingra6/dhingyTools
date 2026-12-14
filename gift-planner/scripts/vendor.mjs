// Copies the browser files into public/ so it stays a complete static site
// with no build step and no CDN:
//  - the official Anthropic SDK, bundled into one ES module. Only the
//    optional "Live search" feature loads it, and only when used.
//  - the Fraunces heading font (SIL Open Font License).
//
//   npm install && npm run vendor
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...p) => path.join(root, 'public', 'vendor', ...p);
const sdkDir = path.join(root, 'node_modules', '@anthropic-ai', 'sdk');
const { version } = JSON.parse(readFileSync(path.join(sdkDir, 'package.json'), 'utf8'));

mkdirSync(out(), { recursive: true });
await build({
  stdin: { contents: "export { default } from '@anthropic-ai/sdk';", resolveDir: root, loader: 'js' },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  banner: { js: `/* @anthropic-ai/sdk ${version} (Apache-2.0, see anthropic-sdk.LICENSE). Built by scripts/vendor.mjs. */` },
  outfile: out('anthropic-sdk.js'),
});
cpSync(path.join(sdkDir, 'LICENSE'), out('anthropic-sdk.LICENSE'));
console.log(`Bundled @anthropic-ai/sdk ${version} into public/vendor/anthropic-sdk.js`);

const fontDir = path.join(root, 'node_modules', '@fontsource-variable', 'fraunces');
mkdirSync(out('fonts'), { recursive: true });
for (const style of ['normal', 'italic']) {
  cpSync(path.join(fontDir, 'files', `fraunces-latin-wght-${style}.woff2`), out('fonts', `fraunces-${style}.woff2`));
}
cpSync(path.join(fontDir, 'LICENSE'), out('fonts', 'fraunces.LICENSE'));
console.log('Copied the Fraunces font into public/vendor/fonts/');
