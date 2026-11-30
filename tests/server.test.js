'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createAppServer } = require('../scripts/localServer');

function listenEphemeral(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

test('HTTP + SSE + 304 düşük veri senkronizasyon ve gizlilik testleri', async (t) => {
  const { server } = createAppServer({ persist: false });
  const baseUrl = await listenEphemeral(server);
  t.after(() => new Promise((r) => server.close(r)));

  // 1. Sağlık ve statik bundle kontrolü
  const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);

  const appJsRes = await fetch(`${baseUrl}/app.js`);
  assert.equal(appJsRes.status, 200);
  const etag = appJsRes.headers.get('etag');
  assert.ok(etag);
  const appJs304 = await fetch(`${baseUrl}/app.js`, {
    headers: { 'If-None-Match': etag }
  });
  assert.equal(appJs304.status, 304);

  // 1b. iOS / iPad / Android PWA (manifest, Service Worker, PNG ikonlar, meta etiketler)
  const indexHtml = await fetch(`${baseUrl}/`).then((r) => r.text());
  assert.ok(indexHtml.includes('viewport-fit=cover'));
  assert.ok(indexHtml.includes('apple-mobile-web-app-capable'));
  assert.ok(indexHtml.includes('apple-touch-icon.png'));
  assert.ok(indexHtml.includes('manifest.webmanifest'));

  const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert.equal(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.short_name, 'İkimiz');

  const swRes = await fetch(`${baseUrl}/sw.js`);
  assert.equal(swRes.status, 200);
  assert.equal(swRes.headers.get('cache-control'), 'no-cache');

  for (const iconPath of ['/apple-touch-icon.png', '/icon-192.png', '/icon-512.png']) {
    const iconRes = await fetch(`${baseUrl}${iconPath}`);
    assert.equal(iconRes.status, 200, `İkon bulunamadı: ${iconPath}`);
    assert.equal(iconRes.headers.get('content-type'), 'image/png');
    const bytes = new Uint8Array(await iconRes.arrayBuffer());
    // PNG magic bytes: 89 50 4E 47
    assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
  }

  // 2. Oda kur ve katıl
  const created = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Berke', avatar: '🦊' })
  }).then((r) => r.json());
  assert.equal(created.playerId, 'p1');
  assert.ok(created.code.length >= 4);

  const joined = await fetch(`${baseUrl}/api/rooms/${created.code}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ece', avatar: '🐱' })
  }).then((r) => r.json());
  assert.equal(joined.playerId, 'p2');

  // 3. oyuncu reddedilmeli
  const third = await fetch(`${baseUrl}/api/rooms/${created.code}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Misafir' })
  });
  assert.equal(third.status, 409);

  // 3. Değişmeyen durumda 304 Not Modified (0 bayt gövde!)
  const vNow = joined.state.version;
  const pollSame = await fetch(
    `${baseUrl}/api/rooms/${created.code}/state?pid=p1&token=${created.token}&since=${vNow}`
  );
  assert.equal(pollSame.status, 304);

  // 4. Canlı SSE akışı üzerinden anlık güncelleme doğrulama
  const ssePromise = new Promise((resolve, reject) => {
    const req = http.get(
      `${baseUrl}/api/rooms/${created.code}/stream?pid=p2&token=${joined.token}&since=${vNow}`,
      (res) => {
        let buf = '';
        res.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          if (buf.includes('"gameId":"battleship"')) {
            req.destroy();
            resolve(buf);
          }
        });
      }
    );
    req.on('error', (err) => {
      if (err.code !== 'ECONNRESET') reject(err);
    });
    setTimeout(() => {
      req.destroy();
      reject(new Error('SSE zaman aşımı'));
    }, 4000);
  });

  // p1 Amiral Battı başlatır -> p2 SSE üzerinden anında almalı
  await fetch(`${baseUrl}/api/rooms/${created.code}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      playerId: 'p1',
      token: created.token,
      actionId: 'start-bs-1',
      type: 'START_GAME',
      payload: { gameId: 'battleship', config: { size: 6 } }
    })
  });

  const sseChunk = await ssePromise;
  assert.ok(sseChunk.includes('"gameId":"battleship"'));

  // 5. Gizlilik kontrolü: p2 filosunu dizince p1'in HTTP yanıtında p2 filosu sızmamalı
  await fetch(`${baseUrl}/api/rooms/${created.code}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      playerId: 'p2',
      token: joined.token,
      actionId: 'p2-fleet',
      type: 'GAME_ACTION',
      payload: { type: 'SET_FLEET', random: true }
    })
  });

  const p1State = await fetch(
    `${baseUrl}/api/rooms/${created.code}/state?pid=p1&token=${created.token}&since=-1`
  ).then((r) => r.json());
  assert.equal(p1State.game.enemyReady, true);
  assert.equal(p1State.game.visibleEnemyShips.length, 0);
  assert.equal(p1State.game.myFleet, null);
});
