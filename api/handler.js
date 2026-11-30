'use strict';

/**
 * Vercel Serverless API Handler (/api/handler)
 * vercel.json içindeki rewrite ile tüm /api/* isteklerini karşılar.
 * - Upstash Redis / Vercel KV bağlıysa tüm serverless örnekleri arasında %100 ortak oda durumu sağlar.
 * - Değişmeyen durumlarda 304 Not Modified (0 bayt gövde) döndürür.
 * - Eşzamanlı hamlelerde withRoomLock ile veri ezilmesini engeller.
 */

const crypto = require('crypto');
const zlib = require('zlib');
const { URL } = require('url');

const roomEngine = require('../src/shared/roomEngine');
const { createRoomStore, computePartnerPresence } = require('../src/shared/roomStore');

const MAX_BODY_BYTES = 64 * 1024;

let defaultStore = null;
function getDefaultStore() {
  if (!defaultStore) {
    defaultStore = createRoomStore({ persist: false });
  }
  return defaultStore;
}

async function generateUniqueCode(store) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(chars.length)];
    }
    const exists = await store.hasRoom(code);
    if (!exists) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
}

function sendJson(req, res, statusCode, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  const acceptEncoding = String((req.headers && req.headers['accept-encoding']) || '');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };

  if (body.length > 256 && acceptEncoding.includes('gzip')) {
    const gz = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = gz.length;
    res.writeHead(statusCode, headers);
    res.end(gz);
  } else {
    headers['Content-Length'] = body.length;
    res.writeHead(statusCode, headers);
    res.end(body);
  }
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    try {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    } catch (_) {
      return Promise.reject(new Error('INVALID_JSON'));
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function authenticatePlayer(room, pid, token) {
  if (!room || !pid || !token) return false;
  const player = room.players && room.players[pid];
  return Boolean(player && player.token === token);
}

function extractApiPath(req) {
  const host = (req.headers && req.headers.host) || 'localhost';
  const parsedUrl = new URL(req.url || '/', `http://${host}`);
  const fromQuery = parsedUrl.searchParams.get('__path');
  let pathname = fromQuery ? `/api/${fromQuery.replace(/^\/+/, '')}` : parsedUrl.pathname;
  pathname = pathname.replace(/\/+$/, '') || '/';
  return { pathname, searchParams: parsedUrl.searchParams };
}

function createVercelHandler(customStore) {
  return async function handler(req, res) {
    const store = customStore || getDefaultStore();
    const { pathname, searchParams } = extractApiPath(req);
    const method = (req.method || 'GET').toUpperCase();

    try {
      // Sağlık & depolama durumu kontrolü
      if (pathname === '/api/health' && method === 'GET') {
        sendJson(req, res, 200, {
          ok: true,
          serverless: true,
          storage: store.type,
          ts: Date.now()
        });
        return;
      }

      // Yeni oda oluştur
      if (pathname === '/api/rooms' && method === 'POST') {
        const body = await readJsonBody(req);
        const code = await generateUniqueCode(store);
        const { room, playerId, token } = roomEngine.createRoom({
          code,
          hostName: body.name,
          hostAvatar: body.avatar
        });
        await store.setRoom(room);
        await store.setPresence(code, playerId, 'a');
        sendJson(req, res, 201, {
          code,
          playerId,
          token,
          transport: 'poll',
          storage: store.type,
          state: {
            ...roomEngine.getPublicView(room, playerId),
            partnerPresence: null
          }
        });
        return;
      }

      // Oda rotaları: /api/rooms/:code/:sub
      const match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,8})(?:\/([a-z]+))?$/);
      if (match) {
        const code = match[1].toUpperCase();
        const sub = match[2] || '';

        // Odaya katıl (atomik kilitli)
        if (sub === 'join' && method === 'POST') {
          const body = await readJsonBody(req);
          const outcome = await store.withRoomLock(code, (room) => {
            if (!room) return { status: 404, error: 'Bu kodla aktif bir oda bulunamadı.' };
            const result = roomEngine.joinRoom(room, {
              name: body.name,
              avatar: body.avatar,
              token: body.token
            });
            if (!result.ok) return { status: 409, error: result.error };
            return { status: 200, save: true, room, result };
          });

          if (outcome.status !== 200) {
            sendJson(req, res, outcome.status, { error: outcome.error });
            return;
          }
          const myPid = outcome.result.playerId;
          const otherPid = myPid === 'p1' ? 'p2' : 'p1';
          await store.setPresence(code, myPid, 'a');
          const otherRec = outcome.room.players[otherPid]
            ? await store.getPresence(code, otherPid)
            : null;
          const partnerPresence = outcome.room.players[otherPid]
            ? computePartnerPresence(otherRec, outcome.room.players[otherPid].lastSeen)
            : null;

          sendJson(req, res, 200, {
            code: outcome.room.code,
            playerId: myPid,
            token: outcome.result.token,
            transport: 'poll',
            storage: store.type,
            state: {
              ...roomEngine.getPublicView(outcome.room, myPid),
              partnerPresence
            }
          });
          return;
        }

        // Hızlı aktiflik / ekran kilidi bildirimi (keepalive beacon için ~40 bayt)
        if (sub === 'presence' && method === 'POST') {
          const body = await readJsonBody(req);
          const { playerId, token, act } = body;
          const room = await store.getRoom(code);
          if (!room || !authenticatePlayer(room, playerId, token)) {
            sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
            return;
          }
          await store.setPresence(code, playerId, act || 'a');
          res.writeHead(204, { 'Cache-Control': 'no-store' });
          res.end();
          return;
        }

        // Durum + canlı aktiflik sorgula (değişmediyse 304 — 0 bayt gövde!)
        if (sub === 'state' && method === 'GET') {
          const pid = searchParams.get('pid');
          const token = searchParams.get('token');
          const since = Number(searchParams.get('since') || -1);
          const act = searchParams.get('act');
          const pw = searchParams.get('pw'); // '1' ise presence yaz
          const ps = searchParams.get('ps') || '';

          const room = await store.getRoom(code);
          if (!room) {
            sendJson(req, res, 404, { error: 'Bu kodla aktif bir oda bulunamadı.' });
            return;
          }
          if (!authenticatePlayer(room, pid, token)) {
            sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
            return;
          }

          if (act && (pw === '1' || act === 'h' || act === 't' || act === 'd')) {
            await store.setPresence(code, pid, act);
          }

          const otherPid = pid === 'p1' ? 'p2' : 'p1';
          const otherPlayer = room.players[otherPid];
          let partnerPresence = null;
          if (otherPlayer) {
            const otherRec = await store.getPresence(code, otherPid);
            partnerPresence = computePartnerPresence(otherRec, otherPlayer.lastSeen);
          }

          if (since === room.version) {
            if (!partnerPresence || !ps || ps === partnerPresence.sig) {
              res.writeHead(304, { 'Cache-Control': 'no-store' });
              res.end();
              return;
            }
            // Sadece partner aktiflik durumu değiştiyse ~70 baytlık minik delta yolla!
            sendJson(req, res, 200, { presenceOnly: true, partnerPresence });
            return;
          }
          sendJson(req, res, 200, {
            ...roomEngine.getPublicView(room, pid),
            partnerPresence
          });
          return;
        }

        // Hamle / sohbet / oyun başlatma (atomik kilitli)
        if (sub === 'action' && method === 'POST') {
          const body = await readJsonBody(req);
          const { playerId, token, actionId, type, payload } = body;

          const outcome = await store.withRoomLock(code, (room) => {
            if (!room) return { status: 404, error: 'Oda bulunamadı.' };
            if (!authenticatePlayer(room, playerId, token)) {
              return { status: 401, error: 'Oturum doğrulanamadı.' };
            }
            const resAction = roomEngine.applyAction(room, playerId, {
              actionId,
              type,
              payload
            });
            if (!resAction.ok) {
              return {
                status: 400,
                error: resAction.error,
                state: roomEngine.getPublicView(room, playerId)
              };
            }
            return {
              status: 200,
              save: !resAction.duplicate,
              duplicate: Boolean(resAction.duplicate),
              room
            };
          });

          if (outcome.status !== 200) {
            sendJson(req, res, outcome.status, {
              error: outcome.error,
              ...(outcome.state ? { state: outcome.state } : {})
            });
            return;
          }

          await store.setPresence(code, playerId, 'a');
          const otherPid = playerId === 'p1' ? 'p2' : 'p1';
          const otherPlayer = outcome.room.players[otherPid];
          const partnerPresence = otherPlayer
            ? computePartnerPresence(await store.getPresence(code, otherPid), otherPlayer.lastSeen)
            : null;

          sendJson(req, res, 200, {
            ok: true,
            duplicate: outcome.duplicate,
            state: {
              ...roomEngine.getPublicView(outcome.room, playerId),
              partnerPresence
            }
          });
          return;
        }

        // Serverless ortamda SSE yerine istemciye hafif polling sinyali
        if (sub === 'stream' && method === 'GET') {
          sendJson(req, res, 426, {
            error: 'Serverless ortamda akıllı 304 eşitleme kullanılır.',
            transport: 'poll'
          });
          return;
        }
      }

      sendJson(req, res, 404, { error: 'API uç noktası bulunamadı.' });
    } catch (err) {
      const msg =
        err && err.message === 'BODY_TOO_LARGE'
          ? 'İstek çok büyük.'
          : err && err.message === 'INVALID_JSON'
          ? 'Geçersiz JSON verisi.'
          : 'Sunucu geçici bir hata ile karşılaştı.';
      sendJson(req, res, err && err.message === 'INVALID_JSON' ? 400 : 500, { error: msg });
    }
  };
}

const exportedHandler = createVercelHandler();
exportedHandler.createVercelHandler = createVercelHandler;

module.exports = exportedHandler;
