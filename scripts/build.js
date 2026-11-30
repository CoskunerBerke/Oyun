'use strict';

/**
 * Sıfır bağımlılıklı ultra hafif paketleyici (Bundler)
 * src/shared/* ve src/client/* CommonJS modüllerini tek bir tarayıcı dosyasına (public/app.js)
 * birleştirir. Böylece zayıf internette tek HTTP isteğiyle ve gzip ile ~35-45 KB olarak yüklenir.
 * Ayrıca sıfır-sunucu kullanım için dist/index.html tek dosyalık statik sürüm üretir.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { generateIcons } = require('./makeIcons');

const ROOT = path.join(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');

function walkJs(dir, list = []) {
  if (!fs.existsSync(dir)) return list;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkJs(full, list);
    } else if (entry.name.endsWith('.js')) {
      list.push(full);
    }
  }
  return list;
}

function toModuleId(absPath) {
  return path.relative(SRC_DIR, absPath).replace(/\\/g, '/').replace(/\.js$/, '');
}

function buildBundle() {
  const sharedFiles = walkJs(path.join(SRC_DIR, 'shared'));
  const clientFiles = walkJs(path.join(SRC_DIR, 'client'));
  const allFiles = [...sharedFiles, ...clientFiles].sort();

  const modulesCode = allFiles
    .map((filePath) => {
      const id = toModuleId(filePath);
      const source = fs.readFileSync(filePath, 'utf8');
      return `  ${JSON.stringify(id)}: function(require, module, exports) {\n${source}\n  }`;
    })
    .join(',\n');

  const bundle = `(function() {
'use strict';
const __modules = {
${modulesCode}
};
const __cache = {};
function __resolve(fromId, req) {
  if (!req.startsWith('.')) return req.replace(/\\.js$/, '');
  const parts = fromId.split('/');
  parts.pop();
  for (const seg of req.replace(/\\.js$/, '').split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  const candidate = parts.join('/');
  if (__modules[candidate]) return candidate;
  if (__modules[candidate + '/index']) return candidate + '/index';
  return candidate;
}
function __require(fromId, req) {
  const id = __resolve(fromId, req);
  if (__cache[id]) return __cache[id].exports;
  const fn = __modules[id];
  if (!fn) throw new Error('Modül bulunamadı: ' + id + ' (isteyen: ' + fromId + ')');
  const mod = { exports: {} };
  __cache[id] = mod;
  fn((childReq) => __require(id, childReq), mod, mod.exports);
  return mod.exports;
}
__require('client/main', './main');
})();
`;

  if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  generateIcons(PUBLIC_DIR);
  const appJsPath = path.join(PUBLIC_DIR, 'app.js');
  fs.writeFileSync(appJsPath, bundle, 'utf8');

  const cssSrc = path.join(SRC_DIR, 'styles', 'main.css');
  let cssText = '';
  if (fs.existsSync(cssSrc)) {
    cssText = fs.readFileSync(cssSrc, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'styles.css'), cssText, 'utf8');
  }

  // Tek dosyalık statik sürüm (GitHub Pages / çevrimdışı / Sıralı Kod Modu için)
  const indexHtmlPath = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    if (!fs.existsSync(DIST_DIR)) fs.mkdirSync(DIST_DIR, { recursive: true });
    let html = fs.readFileSync(indexHtmlPath, 'utf8');
    html = html
      .replace('<link rel="stylesheet" href="/styles.css" />', `<style>\n${cssText}\n</style>`)
      .replace('<script src="/app.js" defer></script>', `<script>\n${bundle}\n</script>`);
    fs.writeFileSync(path.join(DIST_DIR, 'index.html'), html, 'utf8');
  }

  const jsBytes = Buffer.byteLength(bundle, 'utf8');
  const jsGz = zlib.gzipSync(bundle, { level: 9 }).length;
  const cssBytes = Buffer.byteLength(cssText, 'utf8');
  const cssGz = zlib.gzipSync(cssText, { level: 9 }).length;
  console.log(
    `Build tamam: public/app.js (${(jsBytes / 1024).toFixed(1)} KB, gzip ${(jsGz / 1024).toFixed(1)} KB) | styles.css (${(cssBytes / 1024).toFixed(1)} KB, gzip ${(cssGz / 1024).toFixed(1)} KB)`
  );
}

if (require.main === module) {
  buildBundle();
}

module.exports = { buildBundle };
