'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { URL } = require('url');

const roomEngine = require('../src/shared/roomEngine');
const { computePartnerPresence } = require('../src/shared/roomStore');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DATA_DIR = path.join(__dirname, '..', 'data');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'rooms.json');
const MAX_BODY_BYTES = 64 * 1024;
const ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function generateRoomCode(existingRooms) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O, 1/I karışmasın
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(chars.length)];
    }
    if (!existingRooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
}

function createAppServer(options = {}) {
  const persist = options.persist !== false;
  const rooms = new Map();
  const presenceMap = new Map(); // `${code}:${pid}` -> { s, ts, actTs }
  const sseClients = new Map(); // roomCode -> Set<{ res, playerId }>
  const staticCache = new Map();
  let saveTimer = null;

  function setLocalPresence(code, pid, act) {
    if (!['a', 't', 'd', 'v', 'h'].includes(act)) return;
    const now = Date.now();
    const key = `${code}:${pid}`;
    const prev = presenceMap.get(key);
    const actTs = act === 'v' || act === 'h' ? (prev && prev.actTs) || now : now;
    presenceMap.set(key, { s: act, ts: now, actTs });
  }

  function getPartnerPresence(room, pid) {
    const otherPid = pid === 'p1' ? 'p2' : 'p1';
    const otherPlayer = room.players[otherPid];
    if (!otherPlayer) return null;
    return computePartnerPresence(presenceMap.get(`${room.code}:${otherPid}`), otherPlayer.lastSeen);
  }

  function broadcastPresence(room, changedPid) {
    const clients = sseClients.get(room.code);
    if (!clients || clients.size === 0) return;
    const targetPid = changedPid === 'p1' ? 'p2' : 'p1';
    const pp = getPartnerPresence(room, targetPid);
    if (!pp) return;
    const payload = `event: presence\ndata: ${JSON.stringify(pp)}\n\n`;
    for (const client of clients) {
      if (client.playerId !== targetPid) continue;
      try {
        client.res.write(payload);
      } catch (_) {
        clients.delete(client);
      }
    }
  }

  // Sunucu başlarken kayıtlı odaları yükle
  if (persist) {
    try {
      if (fs.existsSync(SNAPSHOT_FILE)) {
        const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        const now = Date.now();
        for (const [code, room] of Object.entries(parsed)) {
          if (room && now - (room.updatedAt || 0) < ROOM_TTL_MS) {
            rooms.set(code, room);
          }
        }
      }
    } catch (_) {
      // Bozuk snapshot varsa temiz başla
    }
  }

  function scheduleSave() {
    if (!persist) return;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const obj = {};
        const now = Date.now();
        for (const [code, room] of rooms.entries()) {
          if (now - (room.updatedAt || 0) < ROOM_TTL_MS) {
            obj[code] = room;
          } else {
            rooms.delete(code);
          }
        }
        const tmpFile = SNAPSHOT_FILE + '.tmp';
        fs.writeFileSync(tmpFile, JSON.stringify(obj));
        fs.renameSync(tmpFile, SNAPSHOT_FILE);
      } catch (_) {
        // Disk yazım hatasını yut, bellek çalışmaya devam etsin
      }
    }, 1500);
    if (saveTimer.unref) saveTimer.unref();
  }

  function getRoomClients(code) {
    let set = sseClients.get(code);
    if (!set) {
      set = new Set();
      sseClients.set(code, set);
    }
    return set;
  }

  function broadcastRoom(room) {
    const clients = sseClients.get(room.code);
    if (!clients || clients.size === 0) return;

    const viewsByPlayer = {};
    for (const client of clients) {
      try {
        if (!viewsByPlayer[client.playerId]) {
          viewsByPlayer[client.playerId] = JSON.stringify({
            ...roomEngine.getPublicView(room, client.playerId),
            partnerPresence: getPartnerPresence(room, client.playerId)
          });
        }
        const payload = `id: ${room.version}\nevent: state\ndata: ${viewsByPlayer[client.playerId]}\n\n`;
        client.res.write(payload);
      } catch (_) {
        clients.delete(client);
      }
    }
  }

  function sendJson(req, res, statusCode, data, extraHeaders = {}) {
    const body = Buffer.from(JSON.stringify(data), 'utf8');
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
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

  function serveStatic(req, res, pathname) {
    let relPath = pathname === '/' ? '/index.html' : pathname;
    // Güvenlik: path traversal engelle
    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(PUBLIC_DIR, safePath);
    if (!fullPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let targetFile = fullPath;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(PUBLIC_DIR, 'index.html');
    }

    if (!fs.existsSync(targetFile)) {
      res.writeHead(404);
      res.end('Build gerekli: npm run build');
      return;
    }

    const stat = fs.statSync(targetFile);
    const cacheKey = `${targetFile}:${stat.mtimeMs}:${stat.size}`;
    let entry = staticCache.get(cacheKey);
    if (!entry) {
      const raw = fs.readFileSync(targetFile);
      const gz = zlib.gzipSync(raw, { level: 9 });
      const etag = `"${crypto.createHash('md5').update(raw).digest('hex').slice(0, 12)}"`;
      const ext = path.extname(targetFile).toLowerCase();
      entry = {
        raw,
        gz,
        etag,
        contentType: MIME_TYPES[ext] || 'application/octet-stream'
      };
      staticCache.clear(); // basit bellek yönetimi
      staticCache.set(cacheKey, entry);
    }

    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, { ETag: entry.etag });
      res.end();
      return;
    }

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const noCacheFile =
      targetFile.endsWith('.html') ||
      targetFile.endsWith('sw.js') ||
      targetFile.endsWith('.webmanifest');
    const isBinary = targetFile.endsWith('.png') || targetFile.endsWith('.ico');
    const headers = {
      'Content-Type': entry.contentType,
      ETag: entry.etag,
      'Cache-Control': noCacheFile ? 'no-cache' : 'public, max-age=3600'
    };

    if (acceptEncoding.includes('gzip') && !isBinary && entry.raw.length > 256) {
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = entry.gz.length;
      res.writeHead(200, headers);
      res.end(entry.gz);
    } else {
      headers['Content-Length'] = entry.raw.length;
      res.writeHead(200, headers);
      res.end(entry.raw);
    }
  }

  function authenticatePlayer(room, pid, token) {
    if (!room || !pid || !token) return false;
    const player = room.players[pid];
    return Boolean(player && player.token === token);
  }

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Sağlık kontrolü (Render / Railway / ping ölçümü için ~30 byte)
    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(req, res, 200, { ok: true, rooms: rooms.size, ts: Date.now() });
      return;
    }

    // Yeni oda oluştur
    if (pathname === '/api/rooms' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const code = generateRoomCode(rooms);
        const { room, playerId, token } = roomEngine.createRoom({
          code,
          hostName: body.name,
          hostAvatar: body.avatar
        });
        rooms.set(code, room);
        scheduleSave();
        sendJson(req, res, 201, {
          code,
          playerId,
          token,
          state: roomEngine.getPublicView(room, playerId)
        });
      } catch (err) {
        sendJson(req, res, 400, { error: 'Geçersiz istek.' });
      }
      return;
    }

    // Oda rotaları: /api/rooms/:code/...
    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4,8})(?:\/([a-z]+))?$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const sub = roomMatch[2] || '';
      const room = rooms.get(code);

      if (!room) {
        sendJson(req, res, 404, { error: 'Bu kodla aktif bir oda bulunamadı.' });
        return;
      }

      // Odaya katıl veya mevcut token ile geri bağlan
      if (sub === 'join' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          const result = roomEngine.joinRoom(room, {
            name: body.name,
            avatar: body.avatar,
            token: body.token
          });
          if (!result.ok) {
            sendJson(req, res, 409, { error: result.error });
            return;
          }
          setLocalPresence(code, result.playerId, 'a');
          scheduleSave();
          broadcastRoom(room);
          sendJson(req, res, 200, {
            code: room.code,
            playerId: result.playerId,
            token: result.token,
            state: {
              ...roomEngine.getPublicView(room, result.playerId),
              partnerPresence: getPartnerPresence(room, result.playerId)
            }
          });
        } catch (_) {
          sendJson(req, res, 400, { error: 'Katılım bilgisi okunamadı.' });
        }
        return;
      }

      // Hızlı aktiflik / ekran kilidi bildirimi
      if (sub === 'presence' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          if (!authenticatePlayer(room, body.playerId, body.token)) {
            sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
            return;
          }
          setLocalPresence(code, body.playerId, body.act || 'a');
          broadcastPresence(room, body.playerId);
          res.writeHead(204, { 'Cache-Control': 'no-store' });
          res.end();
        } catch (_) {
          sendJson(req, res, 400, { error: 'Geçersiz istek.' });
        }
        return;
      }

      // Durum çekme (zayıf internet polling yedeği — değişmediyse 304, 0 byte gövde!)
      if (sub === 'state' && req.method === 'GET') {
        const pid = parsedUrl.searchParams.get('pid');
        const token = parsedUrl.searchParams.get('token');
        const since = Number(parsedUrl.searchParams.get('since') || -1);
        const act = parsedUrl.searchParams.get('act');
        const ps = parsedUrl.searchParams.get('ps') || '';

        if (!authenticatePlayer(room, pid, token)) {
          sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
          return;
        }

        room.players[pid].lastSeen = Date.now();
        if (act) {
          setLocalPresence(code, pid, act);
          broadcastPresence(room, pid);
        }
        const partnerPresence = getPartnerPresence(room, pid);
        if (since === room.version) {
          if (!partnerPresence || !ps || ps === partnerPresence.sig) {
            res.writeHead(304, { 'Cache-Control': 'no-store' });
            res.end();
            return;
          }
          sendJson(req, res, 200, { presenceOnly: true, partnerPresence });
          return;
        }
        sendJson(req, res, 200, {
          ...roomEngine.getPublicView(room, pid),
          partnerPresence
        });
        return;
      }

      // Canlı SSE akışı (HTTP üzerinden düşük veri canlı eşitleme)
      if (sub === 'stream' && req.method === 'GET') {
        const pid = parsedUrl.searchParams.get('pid');
        const token = parsedUrl.searchParams.get('token');
        const since = Number(parsedUrl.searchParams.get('since') || -1);

        if (!authenticatePlayer(room, pid, token)) {
          sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
          return;
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no'
        });

        room.players[pid].lastSeen = Date.now();
        room.players[pid].online = true;
        setLocalPresence(code, pid, 'a');

        const client = { res, playerId: pid };
        const clients = getRoomClients(code);
        clients.add(client);

        // Hemen güncel durumu gönder (eğer istemci gerideyse)
        if (since !== room.version) {
          const initial = JSON.stringify({
            ...roomEngine.getPublicView(room, pid),
            partnerPresence: getPartnerPresence(room, pid)
          });
          res.write(`id: ${room.version}\nevent: state\ndata: ${initial}\n\n`);
        } else {
          res.write(`:synced\n\n`);
        }

        // Diğer oyuncuya çevrimiçi bilgisini sessizce ilet
        broadcastRoom(room);

        req.on('close', () => {
          clients.delete(client);
          // Aynı oyuncunun başka açık sekmesi yoksa offline işaretle
          const stillConnected = Array.from(clients).some((c) => c.playerId === pid);
          if (!stillConnected && room.players[pid]) {
            room.players[pid].online = false;
            room.players[pid].lastSeen = Date.now();
            setLocalPresence(code, pid, 'h');
            broadcastPresence(room, pid);
            broadcastRoom(room);
          }
        });
        return;
      }

      // Aksiyon gönder (oyun hamlesi, oyun başlatma, sohbet, tepki)
      if (sub === 'action' && req.method === 'POST') {
        try {
          const body = await readJsonBody(req);
          const { playerId, token, actionId, type, payload } = body;
          if (!authenticatePlayer(room, playerId, token)) {
            sendJson(req, res, 401, { error: 'Oturum doğrulanamadı.' });
            return;
          }

          const resAction = roomEngine.applyAction(room, playerId, {
            actionId,
            type,
            payload
          });

          if (!resAction.ok) {
            sendJson(req, res, 400, {
              error: resAction.error,
              state: roomEngine.getPublicView(room, playerId)
            });
            return;
          }

          if (!resAction.duplicate) {
            scheduleSave();
            broadcastRoom(room);
          }

          sendJson(req, res, 200, {
            ok: true,
            duplicate: Boolean(resAction.duplicate),
            state: roomEngine.getPublicView(room, playerId)
          });
        } catch (err) {
          sendJson(req, res, 400, {
            error: err.message === 'BODY_TOO_LARGE' ? 'İstek çok büyük.' : 'Aksiyon işlenemedi.'
          });
        }
        return;
      }
    }

    // Statik dosyalar
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, pathname);
      return;
    }

    res.writeHead(404);
    res.end('Bulunamadı');
  });

  // SSE bağlantıları için hafif keepalive (20 sn'de bir ~8 byte)
  const heartbeat = setInterval(() => {
    for (const [code, clients] of sseClients.entries()) {
      for (const client of clients) {
        try {
          client.res.write(':hb\n\n');
        } catch (_) {
          clients.delete(client);
        }
      }
      if (clients.size === 0) sseClients.delete(code);
    }
  }, 20000);
  if (heartbeat.unref) heartbeat.unref();

  server.on('close', () => {
    clearInterval(heartbeat);
    if (saveTimer) clearTimeout(saveTimer);
    for (const clients of sseClients.values()) {
      for (const client of clients) {
        try {
          client.res.end();
        } catch (_) {}
      }
    }
    sseClients.clear();
  });

  return { server, rooms };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.HOST || '0.0.0.0';
  const { server } = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`\n  İkimiz Oyun Sunucusu hazır!`);
    console.log(`  Yerel adres: http://localhost:${PORT}`);
    console.log(`  Düşük veri modu aktif (Gzip + SSE + 304 yedek eşitleme)\n`);
  });
}

module.exports = { createAppServer };
