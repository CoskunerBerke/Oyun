'use strict';

/**
 * Saf Node.js (sıfır bağımlılık) PNG ikon üretici.
 * iOS (iPhone 11-16, iPad) Ana Ekrana Ekle simgeleri için gerçek PNG dosyaları üretir:
 * - public/apple-touch-icon.png (180x180)
 * - public/icon-192.png (192x192)
 * - public/icon-512.png (512x512)
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 tablosu (PNG chunk doğrulama için)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRGBA(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  // Sıcak terracotta zemin (#D95D47) + yumuşak köşe geçişi + krem kalp (#FAF6F0) + ince teal ışıltı noktası
  const bgR = 217, bgG = 93, bgB = 71;
  const fgR = 250, fgG = 246, fgB = 240;
  const accentR = 42, accentG = 123, accentB = 118;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalize [-1.35, 1.35] kalp denklemi için
      const nx = ((x + 0.5) / size - 0.5) * 2.75;
      const ny = (0.52 - (y + 0.5) / size) * 2.75;

      // Klasik pürüzsüz kalp örtük fonksiyonu: (x^2 + y^2 - 1)^3 - x^2 * y^3 <= 0
      const a = nx * nx + ny * ny - 0.68;
      const heartVal = a * a * a - nx * nx * ny * ny * ny * 1.15;

      // Hafif sıcak derinlik gradyanı
      const grad = (y / size) * 18;
      let r = Math.max(0, Math.round(bgR - grad * 0.8));
      let g = Math.max(0, Math.round(bgG - grad * 0.5));
      let b = Math.max(0, Math.round(bgB - grad * 0.35));

      // İnce alt köşe teal aksan dairesi (oyun taşı motifi)
      const dx = (x + 0.5) / size - 0.78;
      const dy = (y + 0.5) / size - 0.78;
      const dotDist = Math.sqrt(dx * dx + dy * dy);
      if (dotDist < 0.09) {
        const blend = Math.max(0, Math.min(1, (0.09 - dotDist) * 60));
        r = Math.round(r * (1 - blend) + accentR * blend);
        g = Math.round(g * (1 - blend) + accentG * blend);
        b = Math.round(b * (1 - blend) + accentB * blend);
      }

      // Anti-aliased kalp dolgusu
      if (heartVal < 0.04) {
        const blend = Math.max(0, Math.min(1, (0.04 - heartVal) / 0.06));
        r = Math.round(r * (1 - blend) + fgR * blend);
        g = Math.round(g * (1 - blend) + fgG * blend);
        b = Math.round(b * (1 - blend) + fgB * blend);
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  return encodePngRGBA(size, size, rgba);
}

function generateIcons(publicDir) {
  const specs = [
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512]
  ];
  for (const [name, size] of specs) {
    const outPath = path.join(publicDir, name);
    if (!fs.existsSync(outPath)) {
      fs.writeFileSync(outPath, renderIconPng(size));
    }
  }
}

module.exports = { generateIcons, renderIconPng };
