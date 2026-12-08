// Mechanical extractor: legacy onder.html -> fileup1 sources (verbatim, no redesign).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const legacy = readFileSync('C:\\Users\\USER\\Desktop\\onder.html', 'utf8');

const styleMatch = legacy.match(/<style>([\s\S]*?)<\/style>/);
if (!styleMatch) throw new Error('no <style> found');
const cssAll = styleMatch[1];
const cssRe = /\/\* (css\/[^\s*]+\.css) \*\/\n?/g;
const cssMarks = [...cssAll.matchAll(cssRe)];
console.log('css blocks:', cssMarks.length);
for (let i = 0; i < cssMarks.length; i++) {
  const name = cssMarks[i][1];
  const start = cssMarks[i].index + cssMarks[i][0].length;
  const end = i + 1 < cssMarks.length ? cssMarks[i + 1].index : cssAll.length;
  const body = cssAll.slice(start, end);
  const out = join(root, 'src', 'styles', name.replace('css/', ''));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, '/* ' + name + ' */\n' + body.trimEnd() + '\n');
}
const urlRefs = [...cssAll.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]);
console.log('css url() refs:', JSON.stringify([...new Set(urlRefs)]));

// body markup reference (between <body> and the final inline <script>)
const bodyMatch = legacy.match(/<body>([\s\S]*?)<script>[\s\S]*?<\/script>\s*<\/body>/);
if (!bodyMatch) throw new Error('no body match');
writeFileSync(join(root, 'tools', 'body-reference.html'), bodyMatch[1].trim() + '\n');
console.log('body bytes:', bodyMatch[1].length);

// raw js blocks reference (skip vendor lib: replaced by npm xlsx)
const scripts = [...legacy.matchAll(/<script>([\s\S]*?)<\/script>/g)];
console.log('inline scripts:', scripts.length);
const big = scripts.map((s) => s[1]).sort((a, b) => b.length - a.length)[0];
const jsRe = /^\/\/ ((?:js|assets)\/[^\s]+\.js)$/gm;
const jsMarks = [...big.matchAll(jsRe)];
console.log('js blocks:', jsMarks.length);
for (let i = 0; i < jsMarks.length; i++) {
  const name = jsMarks[i][1];
  if (name === 'assets/vendor/xlsx.full.min.js') continue; // npm xlsx instead
  const startLine = jsMarks[i].index + jsMarks[i][0].length;
  const end = i + 1 < jsMarks.length ? jsMarks[i + 1].index : big.length;
  const body = big.slice(startLine, end).replace(/^\n/, '').replace(/\n$/, '');
  const out = join(root, 'tools', 'raw-js', name);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, '// ' + name + ' (legacy reference, do not import)\n' + body.trimEnd() + '\n');
}

// data-uri images -> src/assets (dedupe by content)
const uriRe = /data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)/g;
const seen = new Map();
let n = 0;
for (const m of legacy.matchAll(uriRe)) {
  const key = m[2].slice(0, 64) + ':' + m[2].length;
  if (seen.has(key)) continue;
  seen.set(key, ++n);
  const buf = Buffer.from(m[2], 'base64');
  const ext = m[1] === 'image/svg+xml' ? 'svg' : 'png';
  const out = join(root, 'src', 'assets', 'legacy-image-' + n + '.' + ext);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buf);
  console.log('asset', n, m[1], buf.length, 'bytes');
}
console.log('done.');
