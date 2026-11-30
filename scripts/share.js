'use strict';

/**
 * Tek komutla (npm run share veya BASLAT_UZAKTAN.bat) oyun sunucusunu açar
 * ve kız arkadaşına WhatsApp'tan atabileceğin ücretsiz, hesapsız HTTPS linki üretir.
 */

const { spawn } = require('child_process');
const { createAppServer } = require('./localServer');
const { buildBundle } = require('./build');

buildBundle();

const PORT = Number(process.env.PORT || 3000);
const { server } = createAppServer();

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n==============================================================');
  console.log('  İKİMİZ — Uzaktan Oyun Sunucusu Başlatıldı');
  console.log('==============================================================');
  console.log(`  Senin bilgisayarın / yerel adres: http://localhost:${PORT}`);
  console.log('  Ücretsiz güvenli HTTPS linki hazırlanıyor (5-10 sn)...\n');

  const isWin = process.platform === 'win32';
  const npxCmd = isWin ? 'npx.cmd' : 'npx';
  const tunnel = spawn(
    npxCmd,
    ['--yes', 'cloudflared', 'tunnel', '--url', `http://localhost:${PORT}`],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let printedUrl = false;
  const handleOutput = (chunk) => {
    const text = chunk.toString('utf8');
    const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (match && !printedUrl) {
      printedUrl = true;
      const publicUrl = match[0];
      console.log('==============================================================');
      console.log('  HAZIR! KIZ ARKADAŞINA GÖNDERECEĞİN TELEFON LİNKİ:');
      console.log('');
      console.log(`    ${publicUrl}`);
      console.log('');
      console.log('  Nasıl oynarsınız?');
      console.log('  1. Bu linki sen de aç -> "Oda Kur & Link Al"a bas.');
      console.log('  2. Çıkan "WhatsApp\'tan Gönder" butonuyla davet linkini yolla.');
      console.log('  3. O iPhone/iPad/Android\'de linke dokunup "Odaya Katıl" desin!');
      console.log('  Not: Oyun bitene kadar bu siyah pencereyi kapatma.');
      console.log('==============================================================\n');
    }
  };

  tunnel.stdout.on('data', handleOutput);
  tunnel.stderr.on('data', handleOutput);

  tunnel.on('error', () => {
    console.log('  Tünel başlatılamadı. Kalıcı ücretsiz link için NASIL_OYNANIR.md içindeki Render.com adımlarını kullanabilirsin.');
  });

  tunnel.on('close', (code) => {
    if (!printedUrl) {
      console.log(`\n  Tünel kapandı (kod: ${code}). Yerel sunucu çalışmaya devam ediyor: http://localhost:${PORT}`);
      console.log('  Alternatif: Render.com ile ücretsiz kalıcı link açabilirsin (NASIL_OYNANIR.md).\n');
    }
  });

  const cleanup = () => {
    try {
      tunnel.kill();
    } catch (_) {}
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
});
