'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createVercelHandler } = require('../api/handler');
const { createRedisStore } = require('../src/shared/roomStore');

function listenServer(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

// Gerçek Upstash Redis REST protokolünü simüle eden test sunucusu
function createMockUpstashServer() {
  const kv = new Map();
  const server = http.createServer((req, res) => {
    assert.equal(req.headers.authorization, 'Bearer test-secret-token');
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const cmd = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const op = String(cmd[0]).toUpperCase();
      let result = null;

      if (op === 'GET') {
        result = kv.has(cmd[1]) ? kv.get(cmd[1]) : null;
      } else if (op === 'EXISTS') {
        result = kv.has(cmd[1]) ? 1 : 0;
      } else if (op === 'DEL') {
        result = kv.delete(cmd[1]) ? 1 : 0;
      } else if (op === 'SET') {
        const key = cmd[1];
        const val = cmd[2];
        const hasNX = cmd.includes('NX');
        if (hasNX && kv.has(key)) {
          result = null;
        } else {
          kv.set(key, val);
          result = 'OK';
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result }));
    });
  });
  return { server, kv };
}

test('Vercel serverless handler + Upstash Redis REST (farklı örnekler arası paylaşım, 304 ve eşzamanlı hamle kilidi)', async (t) => {
  const mockRedis = createMockUpstashServer();
  const redisUrl = await listenServer(mockRedis.server);
  t.after(() => new Promise((r) => mockRedis.server.close(r)));

  // İki tamamen ayrı serverless Lambda örneğini simüle et (ortak RAM yok, sadece Redis!)
  const storeA = createRedisStore({ url: redisUrl, token: 'test-secret-token' });
  const storeB = createRedisStore({ url: redisUrl, token: 'test-secret-token' });
  const handlerA = createVercelHandler(storeA);
  const handlerB = createVercelHandler(storeB);

  const serverA = http.createServer((req, res) => handlerA(req, res));
  const serverB = http.createServer((req, res) => handlerB(req, res));
  const urlA = await listenServer(serverA);
  const urlB = await listenServer(serverB);
  t.after(() => Promise.all([
    new Promise((r) => serverA.close(r)),
    new Promise((r) => serverB.close(r))
  ]));

  // 1. Health check (Vercel rewrite formatı: /api/handler?__path=health)
  const health = await fetch(`${urlA}/api/handler?__path=health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.serverless, true);
  assert.equal(health.storage, 'redis');

  // 2. Oyuncu 1, Lambda A üzerinde oda açar
  const created = await fetch(`${urlA}/api/handler?__path=rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Berke', avatar: '🦊' })
  }).then((r) => r.json());
  assert.equal(created.playerId, 'p1');
  assert.equal(created.transport, 'poll');
  assert.equal(created.storage, 'redis');

  // 3. Oyuncu 2, TAMAMEN FARKLI Lambda B üzerinden aynı odaya katılır!
  const joined = await fetch(`${urlB}/api/handler?__path=rooms/${created.code}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ece', avatar: '🐱' })
  }).then((r) => r.json());
  assert.equal(joined.playerId, 'p2');
  assert.equal(joined.state.players.p1.name, 'Berke');
  assert.equal(joined.state.players.p2.name, 'Ece');

  // 4. Aynı Kafada mıyız başlatılır (Lambda A)
  const started = await fetch(`${urlA}/api/handler?__path=rooms/${created.code}/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      playerId: 'p1',
      token: created.token,
      actionId: 'v-start-1',
      type: 'START_GAME',
      payload: { gameId: 'syncMind', config: { style: 'options', rounds: 2 } }
    })
  }).then((r) => r.json());
  assert.equal(started.ok, true);

  // 5. Değişmeyen sürümde 304 Not Modified (0 bayt gövde!)
  const v = started.state.version;
  const poll304 = await fetch(
    `${urlB}/api/handler?__path=rooms/${created.code}/state&pid=p2&token=${joined.token}&since=${v}`
  );
  assert.equal(poll304.status, 304);

  // 6. Eşzamanlı hamle (p1 Lambda A'dan, p2 Lambda B'den AYNI ANDA cevap gönderir -> kilit veri kaybını önlemeli!)
  const [res1, res2] = await Promise.all([
    fetch(`${urlA}/api/handler?__path=rooms/${created.code}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: 'p1',
        token: created.token,
        actionId: 'v-ans-p1',
        type: 'GAME_ACTION',
        payload: { type: 'ANSWER', index: 0 }
      })
    }).then((r) => r.json()),
    fetch(`${urlB}/api/handler?__path=rooms/${created.code}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: 'p2',
        token: joined.token,
        actionId: 'v-ans-p2',
        type: 'GAME_ACTION',
        payload: { type: 'ANSWER', index: 0 }
      })
    }).then((r) => r.json())
  ]);

  assert.equal(res1.ok, true);
  assert.equal(res2.ok, true);

  // Son durum her iki cevabı da içerip reveal aşamasına geçmiş ve +20 puan vermiş olmalı!
  const finalState = await fetch(
    `${urlA}/api/handler?__path=rooms/${created.code}/state&pid=p1&token=${created.token}&since=-1`
  ).then((r) => r.json());
  assert.equal(finalState.game.phase, 'reveal');
  assert.equal(finalState.game.coopScore, 20);

  // 7. Canlı aktiflik / yazıyor / arka planda algılama (Redis üzerinden farklı örnekler arası!)
  const presResp = await fetch(`${urlB}/api/handler?__path=rooms/${created.code}/presence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId: 'p2', token: joined.token, act: 't' })
  });
  assert.equal(presResp.status, 204);

  // p1 aynı sürümde sorgular -> sadece presence değiştiği için 70 baytlık presenceOnly delta gelmeli!
  const delta = await fetch(
    `${urlA}/api/handler?__path=rooms/${created.code}/state&pid=p1&token=${created.token}&since=${finalState.version}&ps=init`
  ).then((r) => r.json());
  assert.equal(delta.presenceOnly, true);
  assert.equal(delta.partnerPresence.state, 'typing');

  // Aynı sig ile tekrar sorulursa 304 Not Modified (0 bayt!) dönmeli
  const samePres304 = await fetch(
    `${urlA}/api/handler?__path=rooms/${created.code}/state&pid=p1&token=${created.token}&since=${finalState.version}&ps=${encodeURIComponent(delta.partnerPresence.sig)}`
  );
  assert.equal(samePres304.status, 304);

  // p2 ekranı kilitler / başka uygulamaya geçer ('h') -> p1 'away' görmeli
  await fetch(`${urlB}/api/handler?__path=rooms/${created.code}/presence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerId: 'p2', token: joined.token, act: 'h' })
  });
  const awayDelta = await fetch(
    `${urlA}/api/handler?__path=rooms/${created.code}/state&pid=p1&token=${created.token}&since=${finalState.version}&ps=${encodeURIComponent(delta.partnerPresence.sig)}`
  ).then((r) => r.json());
  assert.equal(awayDelta.presenceOnly, true);
  assert.equal(awayDelta.partnerPresence.state, 'away');
});
