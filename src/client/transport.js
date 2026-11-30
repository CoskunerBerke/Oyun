'use strict';

/**
 * Birleşik Bağlantı & Senkronizasyon Katmanı
 * 3 Modu tek temiz arayüzle yönetir:
 * 1) online : SSE + otomatik 304 akıllı polling yedeği + çevrimdışı hamle kuyruğu + canlı KB sayacı
 * 2) local  : Tek cihazda 2 kişi (Aynı Ekranda / Hemen Dene)
 * 3) link   : 0 KB canlı bağlantı — sıkıştırılmış Sıralı Kod / WhatsApp Link Modu
 */

const roomEngine = require('../shared/roomEngine');

const SESSION_KEY = 'ikimiz_online_session_v1';
const QUEUE_KEY = 'ikimiz_offline_queue_v1';

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function encodeShareCode(roomObj, nextPlayerId) {
  const payload = JSON.stringify({
    v: 1,
    next: nextPlayerId,
    room: roomEngine.stripForShare(roomObj)
  });
  const rawBytes = new TextEncoder().encode(payload);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return 'Z1.' + toBase64Url(new Uint8Array(buf));
    } catch (_) {}
  }
  return 'U1.' + toBase64Url(rawBytes);
}

async function decodeShareCode(rawInput) {
  let code = String(rawInput || '').trim();
  const hashMatch = code.match(/kod=([A-Za-z0-9._-]+)/);
  if (hashMatch) code = hashMatch[1];

  const isZip = code.startsWith('Z1.');
  const isRaw = code.startsWith('U1.');
  if (!isZip && !isRaw) throw new Error('Geçersiz oyun kodu.');
  const bytes = fromBase64Url(code.slice(3));

  let text = '';
  if (isZip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Bu tarayıcı sıkıştırılmış kodu açamıyor.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    text = await new Response(ds.readable).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }

  const parsed = JSON.parse(text);
  if (!parsed || !parsed.room || !parsed.room.players) {
    throw new Error('Kod içeriği bozuk.');
  }
  return parsed;
}

function createTransport(onUpdate, onPresenceUpdate) {
  let mode = 'none'; // 'none' | 'online' | 'local' | 'link'
  let state = null; // Public view
  let localRoom = null; // local & link modları için gerçek oda nesnesi
  let activePlayerId = 'p1';

  // Online oturum bilgileri
  let session = null; // { code, playerId, token }
  let eventSource = null;
  let pollTimer = null;
  let ssePresTimer = null;
  let reconnectTimer = null;
  let flushing = false;
  let pollOnly = false; // Vercel serverless ortamında SSE yerine akıllı 304 eşitleme

  // Gerçek zamanlı yerel kullanıcı hareketi / aktiflik takibi
  let lastInteractAt = Date.now();
  let typingUntil = 0;
  let drawingNow = false;
  let lastSentAct = '';
  let lastSentPresAt = 0;
  let lastPartnerPresSig = 'init';

  function getCurrentAct() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return 'h';
    if (drawingNow) return 'd';
    const now = Date.now();
    if (now < typingUntil) return 't';
    if (now - lastInteractAt < 8500) return 'a';
    return 'v';
  }

  function sendPresenceBeacon(act) {
    if (mode !== 'online' || !session) return;
    try {
      const body = JSON.stringify({
        playerId: session.playerId,
        token: session.token,
        act
      });
      net.bytesSent += body.length;
      lastSentAct = act;
      lastSentPresAt = Date.now();
      fetch(`/api/rooms/${encodeURIComponent(session.code)}/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  function noteInteraction() {
    const now = Date.now();
    const wasIdle = now - lastInteractAt >= 8500;
    lastInteractAt = now;
    // SSE modunda uykudan aktifliğe geçince hemen bildir
    if (!pollOnly && mode === 'online' && session && (wasIdle || now - lastSentPresAt > 8000)) {
      sendPresenceBeacon(getCurrentAct());
    }
  }

  function setTyping() {
    const now = Date.now();
    const wasTyping = now < typingUntil;
    typingUntil = now + 4500;
    lastInteractAt = now;
    if (mode === 'online' && session && (!wasTyping || now - lastSentPresAt > 3500)) {
      if (!pollOnly) sendPresenceBeacon('t');
    }
  }

  function setDrawing(active) {
    drawingNow = Boolean(active);
    lastInteractAt = Date.now();
    if (mode === 'online' && session) {
      sendPresenceBeacon(drawingNow ? 'd' : 'a');
    }
  }

  if (typeof window !== 'undefined') {
    let lastMoveTrack = 0;
    window.addEventListener('pointerdown', noteInteraction, { passive: true });
    window.addEventListener('touchstart', noteInteraction, { passive: true });
    window.addEventListener('keydown', noteInteraction, { passive: true });
    window.addEventListener(
      'pointermove',
      () => {
        const now = Date.now();
        if (now - lastMoveTrack > 1800) {
          lastMoveTrack = now;
          noteInteraction();
        }
      },
      { passive: true }
    );
  }

  // Bağlantı kalitesi ve veri sayacı
  const net = {
    status: 'idle', // 'idle' | 'sse' | 'poll' | 'reconnecting' | 'offline' | 'local' | 'link'
    pollOnly: false,
    storage: 'local',
    bytesSent: 0,
    bytesReceived: 0,
    queuedCount: 0,
    lastSyncAt: null,
    lastError: null
  };

  let offlineQueue = [];

  function emit() {
    onUpdate({
      mode,
      state,
      net: { ...net, queuedCount: offlineQueue.length },
      session,
      activePlayerId
    });
  }

  function saveSession() {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function loadSavedSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function saveQueue() {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch (_) {}
  }

  function stopConnections() {
    if (eventSource) {
      try {
        eventSource.close();
      } catch (_) {}
      eventSource = null;
    }
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (ssePresTimer) {
      clearInterval(ssePresTimer);
      ssePresTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  async function apiFetch(url, options = {}) {
    if (options.body) {
      net.bytesSent += new Blob([options.body]).size;
    }
    const resp = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    if (resp.status === 304) {
      net.lastSyncAt = Date.now();
      return { status: 304, data: null };
    }
    const text = await resp.text();
    net.bytesReceived += new Blob([text]).size;
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {}
    net.lastSyncAt = Date.now();
    return { status: resp.status, ok: resp.ok, data };
  }

  function startPollingFallback() {
    if (pollTimer || mode !== 'online' || !session) return;
    net.status = navigator.onLine === false ? 'offline' : 'poll';
    emit();

    const scheduleNext = () => {
      if (mode !== 'online' || !session) {
        pollTimer = null;
        return;
      }
      // Ekran arka plandaysa pili ve interneti koru (görünür olunca anında eşitlenir)
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const inGame = Boolean(state && state.game && !state.game.finished);
      const delay = hidden ? 12000 : pollOnly ? (inGame ? 1800 : 3000) : 3200;
      pollTimer = setTimeout(async () => {
        pollTimer = null;
        if (mode !== 'online' || !session) return;
        if (!hidden) {
          await syncNow().catch(() => {});
          if (offlineQueue.length > 0) await flushQueue();
        }
        scheduleNext();
      }, delay);
    };
    scheduleNext();

    // Sadece SSE destekleyen sunucularda (Render / yerel) 18 sn sonra tekrar SSE dene
    if (!pollOnly && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (mode === 'online' && session && navigator.onLine !== false) {
          connectStream();
        }
      }, 18000);
    }
  }

  function connectStream() {
    if (mode !== 'online' || !session) return;
    if (pollOnly) {
      startPollingFallback();
      return;
    }
    if (eventSource) {
      try {
        eventSource.close();
      } catch (_) {}
      eventSource = null;
    }

    if (typeof EventSource === 'undefined') {
      startPollingFallback();
      return;
    }

    const since = state ? state.version : -1;
    const url = `/api/rooms/${encodeURIComponent(session.code)}/stream?pid=${encodeURIComponent(
      session.playerId
    )}&token=${encodeURIComponent(session.token)}&since=${since}`;

    const es = new EventSource(url);
    eventSource = es;

    es.onopen = () => {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      net.status = 'sse';
      net.lastError = null;
      net.lastSyncAt = Date.now();
      emit();
      flushQueue();
      sendPresenceBeacon(getCurrentAct());
      if (!ssePresTimer) {
        ssePresTimer = setInterval(() => {
          if (mode === 'online' && session && !pollOnly) {
            const act = getCurrentAct();
            if (act !== lastSentAct || Date.now() - lastSentPresAt > 9000) {
              sendPresenceBeacon(act);
            }
          }
        }, 4000);
      }
    };

    es.addEventListener('state', (ev) => {
      try {
        net.bytesReceived += ev.data.length;
        const nextState = JSON.parse(ev.data);
        if (!state || nextState.version >= state.version) {
          state = nextState;
          if (state.partnerPresence && state.partnerPresence.sig) {
            lastPartnerPresSig = state.partnerPresence.sig;
          }
          net.lastSyncAt = Date.now();
          emit();
        }
      } catch (_) {}
    });

    es.addEventListener('presence', (ev) => {
      try {
        net.bytesReceived += ev.data.length;
        const pp = JSON.parse(ev.data);
        if (state && pp) {
          state.partnerPresence = pp;
          if (pp.sig) lastPartnerPresSig = pp.sig;
          if (onPresenceUpdate) onPresenceUpdate(pp);
        }
      } catch (_) {}
    });

    es.onerror = () => {
      try {
        es.close();
      } catch (_) {}
      if (eventSource === es) eventSource = null;
      if (mode === 'online') {
        startPollingFallback();
      }
    };
  }

  async function syncNow() {
    if (mode !== 'online' || !session) return;
    try {
      const since = state ? state.version : -1;
      const act = getCurrentAct();
      const now = Date.now();
      const shouldWritePres = act !== lastSentAct || now - lastSentPresAt > 6500;
      const psParam = encodeURIComponent(lastPartnerPresSig || 'init');
      const url = `/api/rooms/${encodeURIComponent(session.code)}/state?pid=${encodeURIComponent(
        session.playerId
      )}&token=${encodeURIComponent(session.token)}&since=${since}&act=${act}&pw=${
        shouldWritePres ? '1' : '0'
      }&ps=${psParam}`;

      if (shouldWritePres) {
        lastSentAct = act;
        lastSentPresAt = now;
      }

      const res = await apiFetch(url, { method: 'GET' });
      if (res.status === 304) {
        // Değişiklik yoksa gereksiz tam render YAPMA (sohbet/klavye odağı bozulmasın!)
        if (net.status === 'offline' || net.status === 'reconnecting') {
          net.status = 'poll';
          emit();
        }
        return;
      }
      if (res.ok && res.data) {
        if (res.data.presenceOnly) {
          if (state && res.data.partnerPresence) {
            state.partnerPresence = res.data.partnerPresence;
            if (res.data.partnerPresence.sig) {
              lastPartnerPresSig = res.data.partnerPresence.sig;
            }
            if (onPresenceUpdate) onPresenceUpdate(res.data.partnerPresence);
          }
          return;
        }
        state = res.data;
        if (state.partnerPresence && state.partnerPresence.sig) {
          lastPartnerPresSig = state.partnerPresence.sig;
        }
        net.lastError = null;
        if (net.status === 'offline' || net.status === 'reconnecting') {
          net.status = 'poll';
        }
        emit();
      }
    } catch (_) {
      const nextStatus = navigator.onLine === false ? 'offline' : 'reconnecting';
      if (net.status !== nextStatus) {
        net.status = nextStatus;
        emit();
      }
    }
  }

  async function flushQueue() {
    if (flushing || mode !== 'online' || !session || offlineQueue.length === 0) return;
    flushing = true;
    try {
      while (offlineQueue.length > 0 && mode === 'online') {
        const item = offlineQueue[0];
        const res = await apiFetch(`/api/rooms/${encodeURIComponent(session.code)}/action`, {
          method: 'POST',
          body: JSON.stringify({
            playerId: session.playerId,
            token: session.token,
            actionId: item.actionId,
            type: item.type,
            payload: item.payload
          })
        });
        if (res.ok && res.data && res.data.state) {
          state = res.data.state;
          offlineQueue.shift();
          saveQueue();
          emit();
        } else if (res.status >= 400 && res.status < 500) {
          // Geçersiz hamleyi kuyruktan düş
          offlineQueue.shift();
          saveQueue();
          if (res.data && res.data.state) state = res.data.state;
          emit();
        } else {
          break;
        }
      }
    } catch (_) {
      // Hâlâ çevrimdışı, sonra tekrar denenecek
    } finally {
      flushing = false;
    }
  }

  if (typeof window !== 'undefined') {
    const resumeConnection = () => {
      if (mode === 'online' && session && navigator.onLine !== false) {
        syncNow().then(() => flushQueue());
        connectStream();
      }
    };

    window.addEventListener('online', resumeConnection);
    window.addEventListener('offline', () => {
      if (mode === 'online') {
        net.status = 'offline';
        emit();
      }
    });
    // iPhone / iPad Safari: ekran kilitlenince/arka plana gidince 'h' bildir, dönünce anında tazele
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        lastInteractAt = Date.now();
        resumeConnection();
      } else if (mode === 'online' && session) {
        sendPresenceBeacon('h');
      }
    });
    window.addEventListener('pagehide', () => {
      if (mode === 'online' && session) sendPresenceBeacon('h');
    });
    window.addEventListener('pageshow', (ev) => {
      if (ev.persisted) resumeConnection();
    });
  }

  async function createOnlineRoom({ name, avatar }) {
    stopConnections();
    const res = await apiFetch('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ name, avatar })
    });
    if (!res.ok) throw new Error((res.data && res.data.error) || 'Oda kurulamadı.');

    mode = 'online';
    pollOnly = res.data.transport === 'poll';
    net.pollOnly = pollOnly;
    net.storage = res.data.storage || 'server';
    session = { code: res.data.code, playerId: res.data.playerId, token: res.data.token };
    activePlayerId = res.data.playerId;
    state = res.data.state;
    offlineQueue = [];
    saveSession();
    saveQueue();
    emit();
    connectStream();
    return state;
  }

  async function joinOnlineRoom({ code, name, avatar, token }) {
    stopConnections();
    const cleanCode = String(code || '').trim().toUpperCase();
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
      method: 'POST',
      body: JSON.stringify({ name, avatar, token })
    });
    if (!res.ok) throw new Error((res.data && res.data.error) || 'Odaya katılınamadı.');

    mode = 'online';
    pollOnly = res.data.transport === 'poll';
    net.pollOnly = pollOnly;
    net.storage = res.data.storage || 'server';
    session = { code: res.data.code, playerId: res.data.playerId, token: res.data.token };
    activePlayerId = res.data.playerId;
    state = res.data.state;
    offlineQueue = [];
    saveSession();
    saveQueue();
    emit();
    connectStream();
    return state;
  }

  async function resumeSavedSession() {
    const saved = loadSavedSession();
    if (!saved || !saved.code || !saved.token) return false;
    try {
      await joinOnlineRoom({ code: saved.code, token: saved.token });
      return true;
    } catch (_) {
      return false;
    }
  }

  function startLocalMode({ p1Name, p1Avatar, p2Name, p2Avatar, asLinkMode = false }) {
    stopConnections();
    session = null;
    saveSession();
    const created = roomEngine.createRoom({
      code: asLinkMode ? 'KOD' : 'YEREL',
      hostName: p1Name || 'Sen',
      hostAvatar: p1Avatar || '🦊'
    });
    roomEngine.joinRoom(created.room, {
      name: p2Name || 'Sevgilin',
      avatar: p2Avatar || '🐱'
    });
    localRoom = created.room;
    activePlayerId = 'p1';
    mode = asLinkMode ? 'link' : 'local';
    net.status = mode;
    state = roomEngine.getPublicView(localRoom, activePlayerId);
    emit();
    return state;
  }

  async function importLinkCode(codeStr) {
    stopConnections();
    session = null;
    saveSession();
    const parsed = await decodeShareCode(codeStr);
    localRoom = parsed.room;
    activePlayerId = parsed.next === 'p2' ? 'p2' : 'p1';
    mode = 'link';
    net.status = 'link';
    state = roomEngine.getPublicView(localRoom, activePlayerId);
    emit();
    return { state, activePlayerId };
  }

  async function exportLinkCode(forPlayerId) {
    if (!localRoom) throw new Error('Aktif yerel/kod odası yok.');
    const nextPid = forPlayerId || (activePlayerId === 'p1' ? 'p2' : 'p1');
    return encodeShareCode(localRoom, nextPid);
  }

  function switchLocalPlayer(pid) {
    if ((mode !== 'local' && mode !== 'link') || !localRoom) return;
    activePlayerId = pid;
    state = roomEngine.getPublicView(localRoom, activePlayerId);
    emit();
  }

  async function sendAction(type, payload = {}) {
    if (mode === 'local' || mode === 'link') {
      const res = roomEngine.applyAction(localRoom, activePlayerId, {
        type,
        payload
      });
      if (!res.ok) throw new Error(res.error);
      state = roomEngine.getPublicView(localRoom, activePlayerId);
      emit();
      return { ok: true, state };
    }

    if (mode !== 'online' || !session) {
      throw new Error('Aktif oda bağlantısı yok.');
    }

    const actionId = `${session.playerId}-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    try {
      const res = await apiFetch(`/api/rooms/${encodeURIComponent(session.code)}/action`, {
        method: 'POST',
        body: JSON.stringify({
          playerId: session.playerId,
          token: session.token,
          actionId,
          type,
          payload
        })
      });
      if (!res.ok) {
        if (res.data && res.data.state) {
          state = res.data.state;
          emit();
        }
        throw new Error((res.data && res.data.error) || 'Hamle gönderilemedi.');
      }
      state = res.data.state;
      emit();
      return { ok: true, state };
    } catch (err) {
      // Ağ hatasıysa kuyruğa al (zayıf internet koruması!)
      if (err instanceof TypeError || navigator.onLine === false) {
        offlineQueue.push({ actionId, type, payload });
        saveQueue();
        net.status = 'offline';
        emit();
        return { ok: true, queued: true };
      }
      throw err;
    }
  }

  function leaveRoom() {
    stopConnections();
    mode = 'none';
    state = null;
    localRoom = null;
    session = null;
    offlineQueue = [];
    net.status = 'idle';
    saveSession();
    saveQueue();
    emit();
  }

  function getFullLocalRoom() {
    return localRoom;
  }

  return {
    createOnlineRoom,
    joinOnlineRoom,
    resumeSavedSession,
    loadSavedSession,
    startLocalMode,
    importLinkCode,
    exportLinkCode,
    switchLocalPlayer,
    sendAction,
    syncNow,
    leaveRoom,
    getFullLocalRoom,
    setTyping,
    setDrawing
  };
}

module.exports = { createTransport, encodeShareCode, decodeShareCode };
