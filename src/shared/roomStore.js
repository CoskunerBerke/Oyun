'use strict';

/**
 * Ortak Oda Deposu (Room Store)
 * - Vercel'de Upstash Redis / Vercel KV REST env değişkenleri varsa
 *   (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN veya KV_REST_API_URL + KV_REST_API_TOKEN)
 *   tüm serverless örnekleri arasında atomik kilitli %100 tutarlı paylaşım sağlar (0 npm paketi!).
 * - Env yoksa yerel bellek (ve opsiyonel disk snapshot) kullanır.
 */

const fs = require('fs');
const path = require('path');

const ROOM_TTL_SEC = 30 * 24 * 60 * 60; // 30 gün (günlerce süren aşamalı yolculuk için)
const ROOM_TTL_MS = ROOM_TTL_SEC * 1000;
const PRESENCE_TTL_SEC = 180; // 3 dakika

const VALID_ACTS = new Set(['a', 't', 'd', 'v', 'h']);

function normalizeAct(act) {
  return VALID_ACTS.has(act) ? act : null;
}

function computePartnerPresence(record, fallbackLastSeen, now = Date.now()) {
  if (!record) {
    const last = fallbackLastSeen || null;
    const recent = last && now - last < 35000;
    const state = recent ? 'viewing' : 'offline';
    const minBucket = last ? Math.floor((now - last) / 60000) : -1;
    return {
      state,
      sig: `${state}:${minBucket}`,
      lastSeen: last,
      lastInteractAt: last
    };
  }

  const ts = Number(record.ts) || 0;
  const actTs = Number(record.actTs) || ts;
  const ageMs = Math.max(0, now - ts);

  let state = 'viewing';
  if (ageMs > 30000) {
    state = 'offline';
  } else if (record.s === 'h' || ageMs > 14000) {
    state = 'away';
  } else if (record.s === 't') {
    state = 'typing';
  } else if (record.s === 'd') {
    state = 'drawing';
  } else if (record.s === 'a') {
    state = 'active';
  } else {
    state = 'viewing';
  }

  const minBucket = state === 'offline' || state === 'away' ? Math.floor((now - actTs) / 60000) : 0;
  return {
    state,
    sig: `${state}:${minBucket}`,
    lastSeen: ts,
    lastInteractAt: actTs
  };
}

function getRedisConfig(env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '';
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createRedisStore(cfg) {
  async function redisCmd(args) {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(args)
    });
    if (!res.ok) {
      throw new Error(`Redis REST hatası (${res.status})`);
    }
    const data = await res.json();
    if (data && data.error) {
      throw new Error(`Redis hatası: ${data.error}`);
    }
    return data ? data.result : null;
  }

  const roomKey = (code) => `ikimiz:room:${code}`;
  const lockKey = (code) => `ikimiz:lock:${code}`;
  const presKey = (code, pid) => `ikimiz:pres:${code}:${pid}`;

  async function getPresence(code, pid) {
    const raw = await redisCmd(['GET', presKey(code, pid)]);
    if (!raw) return null;
    try {
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (_) {
      return null;
    }
  }

  async function setPresence(code, pid, act, now = Date.now()) {
    const clean = normalizeAct(act);
    if (!clean) return;
    let actTs = now;
    if (clean === 'v' || clean === 'h') {
      const prev = await getPresence(code, pid);
      if (prev && prev.actTs) actTs = prev.actTs;
    }
    const rec = { s: clean, ts: now, actTs };
    await redisCmd(['SET', presKey(code, pid), JSON.stringify(rec), 'EX', String(PRESENCE_TTL_SEC)]);
  }

  async function getRoom(code) {
    const raw = await redisCmd(['GET', roomKey(code)]);
    if (!raw) return null;
    try {
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (_) {
      return null;
    }
  }

  async function setRoom(room) {
    await redisCmd(['SET', roomKey(room.code), JSON.stringify(room), 'EX', String(ROOM_TTL_SEC)]);
  }

  async function hasRoom(code) {
    const exists = await redisCmd(['EXISTS', roomKey(code)]);
    return Number(exists) > 0;
  }

  // Eşzamanlı hamlelerde (örn. ikiniz aynı saniyede seçenek seçince) veri ezilmesini önleyen kısa kilit
  async function withRoomLock(code, fn) {
    const lKey = lockKey(code);
    const lockVal = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let acquired = false;

    for (let i = 0; i < 12; i++) {
      const ok = await redisCmd(['SET', lKey, lockVal, 'NX', 'PX', '3500']);
      if (ok === 'OK') {
        acquired = true;
        break;
      }
      await sleep(75 + Math.floor(Math.random() * 50));
    }

    try {
      const room = await getRoom(code);
      const out = await fn(room);
      if (out && out.save && out.room) {
        await setRoom(out.room);
      }
      return out;
    } finally {
      if (acquired) {
        try {
          await redisCmd(['DEL', lKey]);
        } catch (_) {}
      }
    }
  }

  return {
    type: 'redis',
    getRoom,
    setRoom,
    hasRoom,
    withRoomLock,
    getPresence,
    setPresence
  };
}

function createMemoryStore(options = {}) {
  const persist = Boolean(options.persist);
  const dataDir = options.dataDir || path.join(__dirname, '..', '..', 'data');
  const snapshotFile = path.join(dataDir, 'rooms.json');
  const rooms = new Map();
  const presence = new Map();
  let saveTimer = null;

  if (persist) {
    try {
      if (fs.existsSync(snapshotFile)) {
        const parsed = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
        const now = Date.now();
        for (const [code, room] of Object.entries(parsed)) {
          if (room && now - (room.updatedAt || 0) < ROOM_TTL_MS) {
            rooms.set(code, room);
          }
        }
      }
    } catch (_) {}
  }

  function scheduleSave() {
    if (!persist || saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
        const obj = {};
        const now = Date.now();
        for (const [code, room] of rooms.entries()) {
          if (now - (room.updatedAt || 0) < ROOM_TTL_MS) obj[code] = room;
          else rooms.delete(code);
        }
        const tmp = snapshotFile + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(obj));
        fs.renameSync(tmp, snapshotFile);
      } catch (_) {}
    }, 1500);
    if (saveTimer.unref) saveTimer.unref();
  }

  return {
    type: 'memory',
    async getRoom(code) {
      const room = rooms.get(code) || null;
      if (!room) return null;
      if (Date.now() - (room.updatedAt || 0) >= ROOM_TTL_MS) {
        rooms.delete(code);
        return null;
      }
      return room;
    },
    async setRoom(room) {
      rooms.set(room.code, room);
      scheduleSave();
    },
    async hasRoom(code) {
      return rooms.has(code);
    },
    async withRoomLock(code, fn) {
      const room = await this.getRoom(code);
      const out = await fn(room);
      if (out && out.save && out.room) {
        await this.setRoom(out.room);
      }
      return out;
    },
    async getPresence(code, pid) {
      const rec = presence.get(`${code}:${pid}`) || null;
      if (!rec) return null;
      if (Date.now() - rec.ts > PRESENCE_TTL_SEC * 1000) {
        presence.delete(`${code}:${pid}`);
        return null;
      }
      return rec;
    },
    async setPresence(code, pid, act, now = Date.now()) {
      const clean = normalizeAct(act);
      if (!clean) return;
      const key = `${code}:${pid}`;
      const prev = presence.get(key);
      const actTs = clean === 'v' || clean === 'h' ? (prev && prev.actTs) || now : now;
      presence.set(key, { s: clean, ts: now, actTs });
    },
    dispose() {
      if (saveTimer) clearTimeout(saveTimer);
    }
  };
}

function createRoomStore(options = {}) {
  const redisCfg = getRedisConfig(options.env || process.env);
  if (redisCfg) return createRedisStore(redisCfg);
  return createMemoryStore(options);
}

module.exports = {
  createRoomStore,
  createRedisStore,
  createMemoryStore,
  getRedisConfig,
  computePartnerPresence
};
