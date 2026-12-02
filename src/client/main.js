'use strict';

const { getDefaultConfig } = require('../shared/games');
const { generateRandomFleet } = require('../shared/games/battleship');
const { evaluateGuess } = require('../shared/games/wordDuel');
const { trUpper, isValidTurkishLetters } = require('../shared/turkish');
const { createTransport } = require('./transport');
const sound = require('./sound');
const { renderWelcome, renderLobby } = require('./views/lobby');
const { renderGameShell } = require('./views/gameViews');
const { renderEpisodeRunner } = require('./views/seasonViews');
const {
  renderTopbar,
  renderBottomDock,
  renderChatModal,
  renderChatMessagesHtml,
  renderNetModal,
  renderShareCodeModal,
  renderPrivacyCurtain
} = require('./views/overlays');
const { escHtml, playerLabel, describePresence } = require('./views/helpers');

const root = document.getElementById('app');
root.innerHTML = '<div id="app-main"></div><div id="app-chat"></div>';
const mainLayer = document.getElementById('app-main');
const chatLayer = document.getElementById('app-chat');
let chatMounted = false;
let pointerDownOnBackdrop = false;

let snapshot = {
  mode: 'none',
  state: null,
  net: { status: 'idle', bytesSent: 0, bytesReceived: 0, queuedCount: 0, lastSyncAt: null },
  session: null,
  activePlayerId: 'p1'
};

const ui = {
  theme: 'light',
  profileName: '',
  profileAvatar: '🦊',
  categoryFilter: 'all',
  selectedGameId: null,
  gameConfig: {},
  tourneyVibe: 'mix',
  tourneyLen: 3,
  chatOpen: false,
  unreadChat: 0,
  lastSeenChatCount: 0,
  lastSeenReactionId: null,
  floatingReaction: null,
  netModalOpen: false,
  shareModalOpen: false,
  generatedShareUrl: '',
  generatedShareRaw: '',
  curtainForPlayer: null,
  toastText: '',
  drafts: {},
  // Oyun içi yerel taslaklar (canlı güncellemede silinmez!)
  wordDraft: '',
  wyrDraft: { pick: null, guess: null },
  drawColor: 0,
  drawWidth: 5,
  bsDraftFleet: null,
  bsDraftSize: null,
  bsSelectedShip: 0,
  bsHoriz: true,
  lastRoundKey: '',
  lastGameOpenKey: '',
  rulesOpen: true,
  // Sezon Yarışı & Sade 2 Mod yerel UI durumu
  lobbyTab: 'seasons', // 'seasons' | 'duel'
  selectedSeasonId: null,
  epPlay: null, // aktif sezon bölümü oyun durumu
  // Mobil / iOS / Tablet PWA durumu
  canInstallPwa: false,
  isIosBrowser: false,
  installDismissed: false
};

let deferredInstallPrompt = null;

// iPhone 11-16 & iPad (iPadOS dahil) algılama + standalone PWA kontrolü
(function detectPlatform() {
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  ui.isIosBrowser = isIos && !isStandalone;
  try {
    ui.installDismissed = localStorage.getItem('ikimiz_install_dismissed') === '1';
  } catch (_) {}
})();

// Android telefon / tablet için tek tıkla "Yükle" desteği
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  deferredInstallPrompt = ev;
  ui.canInstallPwa = true;
  render();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  ui.canInstallPwa = false;
  showToast('İkimiz ana ekranına eklendi! ❤️');
});

// iOS Safari ses motorunu ilk dokunuşta aç
window.addEventListener('pointerdown', () => sound.unlockAudio(), { once: true, passive: true });

// Çevrimdışı önbellek (Service Worker) kaydı
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

let toastTimer = null;
let reactionTimer = null;
let drawingActive = false;
let activePointerId = null;
let pendingRender = false;
let currentDrawPoints = [];
let optimisticStrokes = [];
let optimisticRoundKey = '';

try {
  ui.theme = localStorage.getItem('ikimiz_theme') === 'dark' ? 'dark' : 'light';
  ui.profileName = localStorage.getItem('ikimiz_name') || '';
  ui.profileAvatar = localStorage.getItem('ikimiz_avatar') || '🦊';
} catch (_) {}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', ui.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', ui.theme === 'dark' ? '#171514' : '#FAF6F0');
}
applyTheme();

function showToast(msg, ms = 2600) {
  ui.toastText = msg;
  render();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toastText = '';
    render();
  }, ms);
}

function saveProfilePrefs() {
  try {
    localStorage.setItem('ikimiz_name', ui.profileName);
    localStorage.setItem('ikimiz_avatar', ui.profileAvatar);
  } catch (_) {}
}

function copyText(text, successMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(successMsg))
      .catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(successMsg);
  } catch (_) {
    showToast('Metni elle kopyalayabilirsin.');
  }
  document.body.removeChild(ta);
}

function updatePresenceDom(pp) {
  const st = snapshot.state;
  if (!st || snapshot.mode !== 'online') return;
  const otherPid = st.me === 'p1' ? 'p2' : 'p1';
  const partner = st.players[otherPid];
  if (!partner) return;
  const info = describePresence(pp, partner.online);

  const containers = root.querySelectorAll(
    '[data-presence-lobby], [data-presence-game], [data-presence-chat]'
  );
  containers.forEach((box) => {
    const dot = box.querySelector('.presence-dot');
    const txt = box.querySelector('[data-presence-text]');
    if (dot) dot.className = `presence-dot ${info.cls}`;
    if (txt) txt.textContent = info.text;
  });
}

function syncChatLayer() {
  const { mode, state } = snapshot;
  if (!ui.chatOpen || !state) {
    if (chatMounted) {
      chatLayer.innerHTML = '';
      chatMounted = false;
    }
    return;
  }

  if (!chatMounted) {
    chatLayer.innerHTML = renderChatModal(state, mode, ui);
    chatMounted = true;
    const scroll = document.getElementById('chat-scroll');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
    return;
  }

  // Sohbet zaten açıksa SADECE mesaj listesini güncelle — input ve mobil klavye asla kapanmasın!
  const scroll = document.getElementById('chat-scroll');
  if (scroll) {
    const nearBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 90;
    scroll.innerHTML = renderChatMessagesHtml(state);
    if (nearBottom) scroll.scrollTop = scroll.scrollHeight;
  }
  updatePresenceDom(state.partnerPresence);
}

const transport = createTransport((next) => {
  const prevState = snapshot.state;
  snapshot = next;

  const st = snapshot.state;
  if (st) {
    // Okunmamış sohbet sayacı
    const chatCount = (st.chat || []).length;
    if (ui.chatOpen) {
      ui.lastSeenChatCount = chatCount;
      ui.unreadChat = 0;
    } else if (chatCount > ui.lastSeenChatCount) {
      const latest = st.chat[chatCount - 1];
      if (latest && latest.from !== st.me) {
        ui.unreadChat += chatCount - ui.lastSeenChatCount;
        sound.playNotify();
      }
      ui.lastSeenChatCount = chatCount;
    }

    // Uçuşan tepki
    if (st.lastReaction && st.lastReaction.id !== ui.lastSeenReactionId) {
      ui.lastSeenReactionId = st.lastReaction.id;
      if (prevState) {
        ui.floatingReaction = {
          emoji: st.lastReaction.emoji,
          from: playerLabel(st, st.lastReaction.from)
        };
        sound.playTap();
        if (reactionTimer) clearTimeout(reactionTimer);
        reactionTimer = setTimeout(() => {
          ui.floatingReaction = null;
          render();
        }, 2500);
      }
    }

    // Yeni bir oyun başladığında her iki oyuncuya da "Nasıl Oynanır?" rehberini açık göster
    const g = st.game;
    const gameOpenKey = g ? `${g.gameId}:${st.tournament ? st.tournament.index : 0}` : '';
    if (gameOpenKey !== ui.lastGameOpenKey) {
      ui.lastGameOpenKey = gameOpenKey;
      if (g) ui.rulesOpen = true;
    }

    // Tur veya oyun değiştiyse geçici taslakları sıfırla
    const roundKey = g
      ? `${g.gameId}:${g.roundIndex || g.round || 0}:${g.phase || ''}:${st.me}`
      : 'lobby';
    if (roundKey !== ui.lastRoundKey) {
      ui.lastRoundKey = roundKey;
      ui.wyrDraft = { pick: null, guess: null };
      ui.wordDraft = '';
      if (g && g.gameId === 'battleship' && g.phase === 'setup' && !g.myFleet) {
        if (!ui.bsDraftFleet || ui.bsDraftSize !== g.config.size) {
          ui.bsDraftFleet = generateRandomFleet(g.config.size);
          ui.bsDraftSize = g.config.size;
          ui.bsSelectedShip = 0;
        }
      } else if (!g || g.gameId !== 'battleship') {
        ui.bsDraftFleet = null;
        ui.bsDraftSize = null;
      }
    }

    // Yeni bir sezon açıldıysa kutlama sesi ve otomatik o sezona geçiş
    const sv = st.seasons;
    if (sv) {
      const prevUnlocked =
        prevState && prevState.seasons ? prevState.seasons.unlockedSeason : sv.unlockedSeason;
      if (!ui.selectedSeasonId || sv.unlockedSeason > prevUnlocked) {
        ui.selectedSeasonId = sv.unlockedSeason;
        if (prevState && sv.unlockedSeason > prevUnlocked) {
          sound.playMatch();
          showToast(`🎉 Sezon ${sv.unlockedSeason} kilidi açıldı!`, 3200);
        }
      }
    }

    // Oyun yeni bittiyse kutlama sesi
    if (g && g.finished && (!prevState || !prevState.game || !prevState.game.finished)) {
      sound.playMatch();
    }
  } else {
    ui.chatOpen = false;
    ui.unreadChat = 0;
    ui.lastSeenChatCount = 0;
    ui.selectedGameId = null;
    ui.lastGameOpenKey = '';
    ui.epPlay = null;
    ui.selectedSeasonId = null;
  }

  if (drawingActive) {
    pendingRender = true;
  } else {
    render();
  }
}, (partnerPresence) => {
  // Sadece aktiflik değiştiğinde tüm sayfayı yeniden çizme — sadece göstergeyi güncelle!
  updatePresenceDom(partnerPresence);
});

// URL'den otomatik oda kodu (?oda=XXXX) veya Sıralı Kod (#kod=...) oku
const urlParams = new URLSearchParams(window.location.search);
const prefillJoinCode = (urlParams.get('oda') || '').toUpperCase().slice(0, 8);

async function checkInitialHashCode() {
  const hash = window.location.hash || '';
  if (hash.includes('kod=')) {
    try {
      await transport.importLinkCode(hash);
      showToast('Oyun durumu yüklendi! Sıra sende.');
      history.replaceState(null, '', window.location.pathname);
    } catch (err) {
      showToast(err.message || 'Oyun kodu açılamadı.');
    }
  }
}

function render() {
  // Aktif odak ve imleci koru (yalnızca mainLayer içindekiler — sohbet zaten bağımsız katmanda!)
  let focusedKey = null;
  let selStart = null;
  let selEnd = null;
  const active = document.activeElement;
  if (active && mainLayer.contains(active) && active.dataset && active.dataset.keepFocus) {
    focusedKey = active.dataset.keepFocus;
    try {
      selStart = active.selectionStart;
      selEnd = active.selectionEnd;
    } catch (_) {}
  }

  const { mode, state, net } = snapshot;
  const savedSession = mode === 'none' ? transport.loadSavedSession() : null;

  let mainContent = '';
  if (!state) {
    mainContent = renderWelcome(ui, savedSession, prefillJoinCode);
  } else if (state.game) {
    mainContent = renderGameShell(state, mode, ui);
  } else if (ui.epPlay) {
    mainContent = renderEpisodeRunner(state, ui);
  } else {
    mainContent = renderLobby(state, mode, ui);
  }

  const floatingHtml = ui.floatingReaction
    ? `<div class="floating-reaction"><span>${ui.floatingReaction.emoji}</span><span class="small">${escHtml(
        ui.floatingReaction.from
      )}</span></div>`
    : '';

  const toastHtml = ui.toastText ? `<div class="toast">${escHtml(ui.toastText)}</div>` : '';

  mainLayer.innerHTML = `
    <div class="app-shell">
      ${renderTopbar({
        mode,
        state,
        net,
        theme: ui.theme,
        muted: sound.isMuted(),
        epOpen: Boolean(ui.epPlay)
      })}
      <main class="main-container">
        ${mainContent}
      </main>
      ${renderBottomDock({ mode, state, unreadChat: ui.unreadChat })}
    </div>
    ${renderNetModal({ mode, state, net, ui })}
    ${renderShareCodeModal(state, ui)}
    ${renderPrivacyCurtain(state, ui)}
    ${floatingHtml}
    ${toastHtml}
  `;

  // Bağımsız sohbet katmanını güncelle (açıksa input ve klavyeye hiç dokunmaz!)
  syncChatLayer();

  // Odak geri yükle
  if (focusedKey) {
    const el = mainLayer.querySelector(`[data-keep-focus="${focusedKey}"]`);
    if (el) {
      el.focus();
      if (selStart != null && el.setSelectionRange) {
        try {
          el.setSelectionRange(selStart, selEnd);
        } catch (_) {}
      }
    }
  }

  // Çiz & Tahmin Et tuvalini bağla
  if (state && state.game && state.game.gameId === 'drawGuess') {
    const g = state.game;
    setupCanvasEngine(
      'draw-canvas',
      g.strokes || [],
      g.palette,
      g.myRole === 'drawer' && g.phase === 'draw' && !g.finished,
      `dg:${g.roundIndex}:${g.phase}`,
      (stroke) => transport.sendAction('GAME_ACTION', { type: 'STROKE', stroke })
    );
  }
}

// Çizim Tuvali (Ultra hafif vektör çizgi motoru)
function drawStrokesOnCtx(ctx, strokes, palette) {
  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, 320, 220);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const st of strokes) {
    if (!st.p || st.p.length < 2) continue;
    ctx.strokeStyle = palette[st.c] || '#231F20';
    ctx.lineWidth = st.w || 4;
    ctx.beginPath();
    ctx.moveTo(st.p[0], st.p[1]);
    if (st.p.length === 2) {
      ctx.lineTo(st.p[0] + 0.5, st.p[1] + 0.5);
    } else {
      for (let i = 2; i + 1 < st.p.length; i += 2) {
        ctx.lineTo(st.p[i], st.p[i + 1]);
      }
    }
    ctx.stroke();
  }
}

function setupCanvasEngine(canvasId, serverStrokes, palette, canDraw, rk, sendStrokeFn) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (rk !== optimisticRoundKey) {
    optimisticRoundKey = rk;
    optimisticStrokes = [];
  }
  // Sunucu optimistic çizgileri zaten içeriyorsa temizle
  if (optimisticStrokes.length && serverStrokes.length >= optimisticStrokes[0].expectedCount) {
    optimisticStrokes = optimisticStrokes.filter((o) => serverStrokes.length < o.expectedCount);
  }
  const allStrokes = [...serverStrokes, ...optimisticStrokes.map((o) => o.stroke)];
  drawStrokesOnCtx(ctx, allStrokes, palette);

  if (!canDraw) return;

  // iPhone / iPad Safari'de çizim yaparken sayfa kaymasını / yenilemesini / çoklu parmak yakınlaştırmayı engelle
  const stopTouchScroll = (ev) => {
    if (ev.cancelable) ev.preventDefault();
  };
  canvas.addEventListener('touchstart', stopTouchScroll, { passive: false });
  canvas.addEventListener('touchmove', stopTouchScroll, { passive: false });

  function getRawVirtualCoords(ev) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const rx = ((ev.clientX - rect.left) / rect.width) * 320;
    const ry = ((ev.clientY - rect.top) / rect.height) * 220;
    return [rx, ry];
  }

  function clampCoords(rx, ry) {
    return [
      Math.max(0, Math.min(320, Math.round(rx))),
      Math.max(0, Math.min(220, Math.round(ry)))
    ];
  }

  const finishStroke = async (ev, canceled = false) => {
    if (!drawingActive) return;
    if (ev && ev.pointerId !== undefined && activePointerId !== null && ev.pointerId !== activePointerId) {
      return;
    }
    const releasedId = activePointerId;
    drawingActive = false;
    activePointerId = null;
    transport.setDrawing(false);

    if (releasedId !== null) {
      try {
        if (canvas.hasPointerCapture && canvas.hasPointerCapture(releasedId)) {
          canvas.releasePointerCapture(releasedId);
        }
      } catch (_) {}
    }

    // iOS avuç içi reddi veya kazara kenar dokunuşu hemen iptal edildiyse çizgiyi çöpe at
    if (canceled && currentDrawPoints.length <= 6) {
      currentDrawPoints = [];
      drawStrokesOnCtx(ctx, [...serverStrokes, ...optimisticStrokes.map((o) => o.stroke)], palette);
      if (pendingRender) {
        pendingRender = false;
        render();
      }
      return;
    }

    if (currentDrawPoints.length < 2) {
      currentDrawPoints = [];
      return;
    }

    const stroke = {
      c: ui.drawColor,
      w: ui.drawWidth,
      p: currentDrawPoints.slice()
    };
    currentDrawPoints = [];

    const expectedCount = serverStrokes.length + optimisticStrokes.length + 1;
    optimisticStrokes.push({ stroke, expectedCount });

    try {
      await sendStrokeFn(stroke);
    } catch (err) {
      optimisticStrokes = optimisticStrokes.filter((o) => o.stroke !== stroke);
      showToast(err.message);
    }
    if (pendingRender && !drawingActive) {
      pendingRender = false;
      render();
    }
  };

  canvas.onpointerdown = (ev) => {
    // İkinci parmak, avuç içi veya sağ tıkı kesinlikle yoksay!
    if (!ev.isPrimary || drawingActive || activePointerId !== null) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;

    const raw = getRawVirtualCoords(ev);
    if (!raw) return;
    const [rx, ry] = raw;
    // Tuval sınırlarının dışından başlayan dokunuşları yoksay
    if (rx < 0 || rx > 320 || ry < 0 || ry > 220) return;

    ev.preventDefault();
    activePointerId = ev.pointerId;
    drawingActive = true;
    transport.setDrawing(true);
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch (_) {}

    const [x, y] = clampCoords(rx, ry);
    currentDrawPoints = [x, y];
    ctx.strokeStyle = palette[ui.drawColor] || '#231F20';
    ctx.lineWidth = ui.drawWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.5, y + 0.5);
    ctx.stroke();
  };

  canvas.onpointermove = (ev) => {
    // Yalnızca aktif ilk parmağın hareketlerini çiz (diğer parmaklar/avuç içi köşeye çizgi çekemesin!)
    if (!drawingActive || ev.pointerId !== activePointerId) return;
    ev.preventDefault();

    const raw = getRawVirtualCoords(ev);
    if (!raw) return;
    const [rx, ry] = raw;

    // Parmak tuvalin dışına çıktıysa köşeye uzun çizgi çekmek yerine çizgiyi temizce bitir
    if (rx < -12 || rx > 332 || ry < -12 || ry > 232) {
      finishStroke(ev, false);
      return;
    }

    const [x, y] = clampCoords(rx, ry);
    const lx = currentDrawPoints[currentDrawPoints.length - 2];
    const ly = currentDrawPoints[currentDrawPoints.length - 1];
    const distSq = (x - lx) * (x - lx) + (y - ly) * (y - ly);

    // Düşük veri optimizasyonu: <4px titreşimleri kaydetme
    if (distSq < 16 || currentDrawPoints.length >= 230) return;

    // iOS Safari dokunmatik avuç içi / kenar zıplaması koruması (tek adımda 95px+ anormal sıçramayı çizme!)
    if (ev.pointerType === 'touch' && distSq > 95 * 95) {
      finishStroke(ev, false);
      return;
    }

    currentDrawPoints.push(x, y);
    ctx.strokeStyle = palette[ui.drawColor] || '#231F20';
    ctx.lineWidth = ui.drawWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  canvas.onpointerup = (ev) => finishStroke(ev, false);
  canvas.onpointercancel = (ev) => finishStroke(ev, true);
}

// Amiral Battı manuel gemi yerleştirme
function tryPlaceDraftShip(r, c) {
  const g = snapshot.state && snapshot.state.game;
  if (!g || !ui.bsDraftFleet) return;
  const size = g.config.size;
  const idx = ui.bsSelectedShip;
  const spec = g.config.specs[idx];
  if (!spec) return;

  const cells = [];
  for (let i = 0; i < spec.len; i++) {
    const nr = ui.bsHoriz ? r : r + i;
    const nc = ui.bsHoriz ? c + i : c;
    if (nr < 0 || nr >= size || nc < 0 || nc >= size) {
      showToast('Gemi tahtadan taşıyor — yönü değiştir veya başka kare seç.');
      return;
    }
    cells.push([nr, nc]);
  }

  // Diğer gemilerle çakışma kontrolü
  const others = new Set();
  ui.bsDraftFleet.forEach((sh, sIdx) => {
    if (sIdx === idx) return;
    sh.cells.forEach(([sr, sc]) => others.add(`${sr},${sc}`));
  });
  for (const [nr, nc] of cells) {
    if (others.has(`${nr},${nc}`)) {
      showToast('Başka bir gemiyle çakışıyor.');
      return;
    }
  }

  ui.bsDraftFleet[idx] = { id: spec.id, name: spec.name, len: spec.len, cells };
  sound.playTap();
  render();
}

// Kelime Düellosu tuş işleme
async function handleWordKey(key) {
  const st = snapshot.state;
  const g = st && st.game;
  if (!g || g.gameId !== 'wordDuel' || g.finished) return;
  const canType =
    (g.config.mode === 'race' && g.myBoard && g.myBoard.status === 'playing') ||
    (g.config.mode === 'custom' && g.phase === 'play' && g.myRole === 'guesser');
  if (!canType) return;

  if (key === 'BACK') {
    const arr = Array.from(ui.wordDraft);
    arr.pop();
    ui.wordDraft = arr.join('');
    render();
    return;
  }

  if (key === 'ENTER') {
    if (Array.from(ui.wordDraft).length !== 5) {
      showToast('5 harf tamamlamalısın.');
      return;
    }
    try {
      sound.playTap();
      const word = ui.wordDraft;
      ui.wordDraft = '';
      await transport.sendAction('GAME_ACTION', { type: 'GUESS', word });
    } catch (err) {
      showToast(err.message);
    }
    return;
  }

  const up = trUpper(key);
  if (Array.from(up).length === 1 && isValidTurkishLetters(up)) {
    if (Array.from(ui.wordDraft).length < 5) {
      ui.wordDraft += up;
      sound.playTap();
      render();
    }
  }
}

function decodeWordToken(b64) {
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function getActiveSeasonEp() {
  const play = ui.epPlay;
  const sv = snapshot.state && snapshot.state.seasons;
  if (!play || !sv) return null;
  const season = sv.seasons.find((s) => s.id === play.seasonId);
  const ep = season && season.episodes.find((e) => e.id === play.episodeId);
  return ep ? { season, ep, play } : null;
}

async function finishEpisodeSubmit(payload, buildSummary) {
  if (!ui.epPlay) return;
  ui.epPlay.submitting = true;
  render();
  try {
    const res = await transport.sendAction('SEASON_SUBMIT', payload);
    const updatedSv = res.state && res.state.seasons;
    const sObj = updatedSv && updatedSv.seasons.find((s) => s.id === payload.seasonId);
    const eObj = sObj && sObj.episodes.find((e) => e.id === payload.episodeId);
    if (ui.epPlay) {
      ui.epPlay.submitting = false;
      ui.epPlay.finishedSummary = buildSummary(eObj);
    }
    sound.playMatch();
    render();
  } catch (err) {
    if (ui.epPlay) ui.epPlay.submitting = false;
    showToast(err.message || 'Bölüm kaydedilemedi.');
    render();
  }
}

async function handleSeasonWordKey(key) {
  const ctx = getActiveSeasonEp();
  if (!ctx || ctx.ep.type !== 'word' || ctx.play.finishedSummary || ctx.play.submitting) return;
  const { ep, play } = ctx;

  if (key === 'BACK') {
    const arr = Array.from(play.draft || '');
    arr.pop();
    play.draft = arr.join('');
    render();
    return;
  }

  if (key === 'ENTER') {
    const word = trUpper(play.draft || '');
    if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
      showToast('5 Türkçe harf tamamlamalısın.');
      return;
    }
    const target = decodeWordToken(ep.wordToken);
    const ev = evaluateGuess(word, target);
    play.guesses.push({ word, eval: ev });
    play.draft = '';
    sound.playTap();

    const won = word === target;
    const done = won || play.guesses.length >= 6;
    render();

    if (done) {
      await finishEpisodeSubmit(
        {
          seasonId: play.seasonId,
          episodeId: play.episodeId,
          guesses: play.guesses.map((g) => g.word)
        },
        (eObj) => ({
          headline: `${eObj ? eObj.myScore : 0} / 100 Puan`,
          detail: won
            ? `Süper! "${target}" kelimesini ${play.guesses.length}. denemede buldun!`
            : `Doğru kelime: ${target} (15 teselli puanı eklendi)`
        })
      );
    }
    return;
  }

  const up = trUpper(key);
  if (Array.from(up).length === 1 && isValidTurkishLetters(up)) {
    if (Array.from(play.draft || '').length < 5) {
      play.draft = (play.draft || '') + up;
      sound.playTap();
      render();
    }
  }
}

// Aynı Cihaz modunda otomatik gizlilik perdesi ile oyuncu değiştir
function maybeLocalSwitchPrompt(nextPid) {
  if (snapshot.mode !== 'local') return;
  const st = snapshot.state;
  if (st && st.journey && st.journey.inStage && st.journey.stage && st.journey.stage.phase === 'active') {
    ui.curtainForPlayer = nextPid;
    transport.switchLocalPlayer(nextPid);
    return;
  }
  if (!st || !st.game || st.game.finished) {
    transport.switchLocalPlayer(nextPid);
    return;
  }
  const hiddenGames = ['syncMind', 'knowMe', 'wouldYouRather', 'secretWord', 'wordDuel', 'drawGuess', 'battleship'];
  if (hiddenGames.includes(st.game.gameId)) {
    ui.curtainForPlayer = nextPid;
  }
  transport.switchLocalPlayer(nextPid);
}

// Gizli bilgisi olmayan masa oyunlarında Aynı Cihaz modunda sırayı otomatik geçir
function syncLocalPublicTurn() {
  if (snapshot.mode !== 'local') return;
  const st = snapshot.state;
  if (!st || !st.game || st.game.finished) return;
  if (st.game.turn && st.game.turn !== st.me) {
    transport.switchLocalPlayer(st.game.turn);
  }
}

async function openShareModalForNext() {
  try {
    const nextPid = snapshot.state.me === 'p1' ? 'p2' : 'p1';
    const raw = await transport.exportLinkCode(nextPid);
    const base = window.location.origin + window.location.pathname;
    ui.generatedShareRaw = raw;
    ui.generatedShareUrl = `${base}#kod=${raw}`;
    ui.shareModalOpen = true;
    render();
  } catch (err) {
    showToast(err.message);
  }
}

// GLOBAL OLAY YÖNETİCİLERİ
root.addEventListener('pointerdown', (ev) => {
  // Sadece doğrudan arka plana dokunulup bırakılırsa modal kapansın (yanlışlıkla sohbet kapanmasın!)
  pointerDownOnBackdrop = Boolean(
    ev.target && ev.target.dataset && ev.target.dataset.action === 'close-modal-bg'
  );
});

root.addEventListener('mousedown', (ev) => {
  // Masaüstünde Gönder butonuna basınca input odağının düşmesini engelle (iOS touch submit'i etkilemez)
  if (ev.target && ev.target.closest && ev.target.closest('[data-keep-chat]')) {
    ev.preventDefault();
  }
});

root.addEventListener('input', (ev) => {
  const el = ev.target;
  const draftKey = el.dataset && el.dataset.draft;
  if (!draftKey) return;
  if (draftKey === 'profileName') {
    ui.profileName = el.value;
    saveProfilePrefs();
  } else {
    ui.drafts[draftKey] = el.value;
    if (
      [
        'chatText',
        'swClue',
        'swGuess',
        'drawGuess',
        'syncFree',
        'jStoryLine',
        'jVoteNote',
        'jChalHint',
        'jDrawGuess',
        'jWordSet',
        'jWordHint'
      ].includes(draftKey)
    ) {
      transport.setTyping();
    }
  }
});

root.addEventListener('change', (ev) => {
  const el = ev.target;
  const act = el.dataset && el.dataset.action;
  if (act === 'set-tourney-vibe') {
    ui.tourneyVibe = el.value;
  } else if (act === 'set-tourney-len') {
    ui.tourneyLen = Number(el.value) || 3;
  }
});

root.addEventListener('submit', async (ev) => {
  const form = ev.target;
  const formId = form.dataset && form.dataset.form;
  if (!formId) return;
  ev.preventDefault();

  try {
    if (formId === 'chat-form') {
      const chatInput = document.getElementById('chat-input');
      const text = ((chatInput ? chatInput.value : ui.drafts.chatText) || '').trim();
      if (!text) return;
      ui.drafts.chatText = '';
      if (chatInput) {
        chatInput.value = '';
        chatInput.focus();
      }
      await transport.sendAction('CHAT', { text });
      sound.playTap();
      const scroll = document.getElementById('chat-scroll');
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    } else if (formId === 'sync-free-form') {
      const text = (ui.drafts.syncFree || '').trim();
      if (!text) return;
      ui.drafts.syncFree = '';
      await transport.sendAction('GAME_ACTION', { type: 'ANSWER', text });
      sound.playTap();
    } else if (formId === 'sw-clue-form') {
      const text = (ui.drafts.swClue || '').trim();
      if (!text) return;
      await transport.sendAction('GAME_ACTION', { type: 'CLUE', text });
      ui.drafts.swClue = '';
      sound.playTap();
    } else if (formId === 'sw-guess-form') {
      const text = (ui.drafts.swGuess || '').trim();
      if (!text) return;
      ui.drafts.swGuess = '';
      await transport.sendAction('GAME_ACTION', { type: 'GUESS', text });
      sound.playTap();
    } else if (formId === 'draw-guess-form') {
      const text = (ui.drafts.drawGuess || '').trim();
      if (!text) return;
      ui.drafts.drawGuess = '';
      await transport.sendAction('GAME_ACTION', { type: 'GUESS', text });
      sound.playTap();
    } else if (formId === 'wd-set-form') {
      const word = (ui.drafts.wdCustomWord || '').trim();
      const hint = (ui.drafts.wdCustomHint || '').trim();
      await transport.sendAction('GAME_ACTION', { type: 'SET_WORD', word, hint });
      ui.drafts.wdCustomWord = '';
      ui.drafts.wdCustomHint = '';
      sound.playTap();
    } else if (formId === 'j-draw-guess-form') {
      const text = (ui.drafts.jDrawGuess || '').trim();
      if (!text) return;
      ui.drafts.jDrawGuess = '';
      await transport.sendAction('JOURNEY_ACTION', { type: 'DRAW_GUESS', text });
      sound.playTap();
    } else if (formId === 'j-word-set-form') {
      const word = (ui.drafts.jWordSet || '').trim();
      const hint = (ui.drafts.jWordHint || '').trim();
      await transport.sendAction('JOURNEY_ACTION', { type: 'WORD_SET', word, hint });
      ui.drafts.jWordSet = '';
      ui.drafts.jWordHint = '';
      sound.playMatch();
      showToast('+15 XP kazandın! Sıra şimdi sevgilinde.');
    } else if (formId === 'j-story-form') {
      const text = (ui.drafts.jStoryLine || '').trim();
      if (!text) return;
      await transport.sendAction('JOURNEY_ACTION', { type: 'STORY_LINE', text });
      ui.drafts.jStoryLine = '';
      sound.playMatch();
      showToast('+10 XP kazandın! Sıra sevgiline geçti.');
    }
  } catch (err) {
    showToast(err.message);
  }
});

root.addEventListener('click', async (ev) => {
  const target = ev.target.closest('[data-action]');
  if (!target) return;
  const act = target.dataset.action;

  // Modal arka planına gerçekten kasıtlı tıklanınca kapat
  if (act === 'close-modal-bg') {
    if (ev.target !== target || !pointerDownOnBackdrop) return;
    pointerDownOnBackdrop = false;
    ui.selectedGameId = null;
    ui.chatOpen = false;
    ui.netModalOpen = false;
    ui.shareModalOpen = false;
    ui.memoryBookOpen = false;
    render();
    return;
  }

  try {
    switch (act) {
      case 'toggle-theme':
        ui.theme = ui.theme === 'dark' ? 'light' : 'dark';
        try {
          localStorage.setItem('ikimiz_theme', ui.theme);
        } catch (_) {}
        applyTheme();
        render();
        break;

      case 'toggle-mute':
        sound.toggleMute();
        render();
        break;

      case 'pick-avatar':
        ui.profileAvatar = target.dataset.avatar;
        saveProfilePrefs();
        sound.playTap();
        render();
        break;

      case 'create-online':
        await transport.createOnlineRoom({
          name: ui.profileName || 'Ben',
          avatar: ui.profileAvatar
        });
        sound.playMatch();
        showToast('Oda kuruldu! Davet linkini sevgiline gönder.');
        break;

      case 'join-online': {
        const code = (ui.drafts.joinCode != null ? ui.drafts.joinCode : prefillJoinCode).trim();
        if (!code) {
          showToast('Lütfen oda kodunu yaz.');
          return;
        }
        await transport.joinOnlineRoom({
          code,
          name: ui.profileName || 'Sevgilim',
          avatar: ui.profileAvatar
        });
        sound.playMatch();
        break;
      }

      case 'resume-session': {
        const ok = await transport.resumeSavedSession();
        if (!ok) showToast('Önceki oda süresi dolmuş olabilir, yeni oda kurabilirsin.');
        else showToast('Odana tekrar bağlandın!');
        break;
      }

      case 'start-local':
        transport.startLocalMode({
          p1Name: ui.profileName || 'Sen',
          p1Avatar: ui.profileAvatar,
          p2Name: ui.drafts.p2Name || 'Sevgilim',
          p2Avatar: ui.profileAvatar === '🐱' ? '🐰' : '🐱',
          asLinkMode: false
        });
        sound.playMatch();
        break;

      case 'start-link-new':
        transport.startLocalMode({
          p1Name: ui.profileName || 'Sen',
          p1Avatar: ui.profileAvatar,
          p2Name: ui.drafts.p2Name || 'Sevgilim',
          p2Avatar: ui.profileAvatar === '🐱' ? '🐰' : '🐱',
          asLinkMode: true
        });
        sound.playMatch();
        showToast('Sıralı Kod modu hazır! Bir oyun başlatıp kodu gönder.');
        break;

      case 'import-link-code':
      case 'import-link-modal': {
        const raw = act === 'import-link-modal' ? ui.drafts.importCodeModal : ui.drafts.importCode;
        if (!raw || !raw.trim()) {
          showToast('Lütfen gelen oyun kodunu veya linkini yapıştır.');
          return;
        }
        await transport.importLinkCode(raw);
        ui.shareModalOpen = false;
        ui.drafts.importCode = '';
        ui.drafts.importCodeModal = '';
        sound.playMatch();
        showToast('Kod yüklendi! Sıra sende.');
        break;
      }

      case 'install-pwa':
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          try {
            await deferredInstallPrompt.userChoice;
          } catch (_) {}
          deferredInstallPrompt = null;
          ui.canInstallPwa = false;
          render();
        }
        break;

      case 'dismiss-install':
        ui.installDismissed = true;
        try {
          localStorage.setItem('ikimiz_install_dismissed', '1');
        } catch (_) {}
        render();
        break;

      case 'whatsapp-invite': {
        const url = `${window.location.origin}${window.location.pathname}?oda=${snapshot.state.code}`;
        const msg = `Hadi İkimiz oynayalım! ❤️\nOda Kodu: ${snapshot.state.code}\n${url}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
        break;
      }

      case 'share-invite':
      case 'copy-invite': {
        const url = `${window.location.origin}${window.location.pathname}?oda=${snapshot.state.code}`;
        if (act === 'share-invite' && navigator.share) {
          try {
            await navigator.share({
              title: 'İkimiz — Oyun Daveti',
              text: `Hadi İkimiz oynayalım! Oda Kodu: ${snapshot.state.code}`,
              url
            });
            break;
          } catch (_) {
            // Kullanıcı iptal ettiyse veya desteklenmediyse kopyalamaya düş
          }
        }
        copyText(url, 'Davet linki kopyalandı! WhatsApp’tan gönderebilirsin.');
        break;
      }

      case 'whatsapp-share-code': {
        const msg = `Sıra sende! ❤️ Linke dokun ve hamleni yap:\n${ui.generatedShareUrl}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
        break;
      }

      case 'copy-code':
        copyText(snapshot.state.code, `Oda kodu kopyalandı: ${snapshot.state.code}`);
        break;

      case 'leave-room':
        transport.leaveRoom();
        break;

      case 'back-to-lobby':
        await transport.sendAction('BACK_TO_LOBBY');
        break;

      case 'filter-cat':
        ui.categoryFilter = target.dataset.cat;
        render();
        break;

      case 'open-game-setup': {
        const gid = target.dataset.gameId;
        ui.selectedGameId = gid;
        ui.gameConfig = getDefaultConfig(gid);
        sound.playTap();
        render();
        break;
      }

      case 'close-game-setup':
        ui.selectedGameId = null;
        render();
        break;

      case 'set-game-opt': {
        const key = target.dataset.key;
        let val = target.dataset.val;
        if (val === 'true') val = true;
        else if (val === 'false') val = false;
        else if (/^\d+$/.test(val)) val = Number(val);
        ui.gameConfig[key] = val;
        sound.playTap();
        render();
        break;
      }

      case 'confirm-start-game': {
        const gid = ui.selectedGameId;
        const cfg = { ...ui.gameConfig };
        ui.selectedGameId = null;
        await transport.sendAction('START_GAME', { gameId: gid, config: cfg });
        sound.playMatch();
        break;
      }

      case 'start-tournament':
        await transport.sendAction('START_TOURNAMENT', {
          length: ui.tourneyLen,
          vibe: ui.tourneyVibe
        });
        sound.playMatch();
        break;

      case 'next-tourney':
        await transport.sendAction('NEXT_TOURNAMENT_GAME');
        sound.playTap();
        break;

      case 'rematch':
        await transport.sendAction('REMATCH');
        sound.playTap();
        break;

      case 'toggle-local-player': {
        const nextPid = snapshot.state.me === 'p1' ? 'p2' : 'p1';
        maybeLocalSwitchPrompt(nextPid);
        break;
      }

      case 'dismiss-curtain':
        ui.curtainForPlayer = null;
        render();
        break;

      case 'send-react':
        await transport.sendAction('REACT', { emoji: target.dataset.emoji });
        sound.playTap();
        break;

      case 'toggle-rules':
        ui.rulesOpen = !ui.rulesOpen;
        sound.playTap();
        render();
        break;

      case 'dismiss-rules':
        ui.rulesOpen = false;
        sound.playTap();
        render();
        break;

      case 'open-chat':
        ui.chatOpen = true;
        ui.unreadChat = 0;
        ui.lastSeenChatCount = (snapshot.state.chat || []).length;
        render();
        break;

      case 'close-chat':
        ui.chatOpen = false;
        render();
        break;

      case 'open-net-modal':
        ui.netModalOpen = true;
        render();
        break;

      case 'close-net-modal':
        ui.netModalOpen = false;
        render();
        break;

      case 'force-sync':
        await transport.syncNow();
        showToast('Durum eşitlendi!');
        break;

      case 'open-share-modal':
        await openShareModalForNext();
        break;

      case 'close-share-modal':
        ui.shareModalOpen = false;
        render();
        break;

      case 'copy-share-url':
        copyText(ui.generatedShareUrl, 'Oyun linki kopyalandı! WhatsApp’tan yolla.');
        break;

      case 'copy-share-raw':
        copyText(ui.generatedShareRaw, 'Oyun kodu kopyalandı!');
        break;

      // OYUN HAMLELERİ
      case 'game-next':
        await transport.sendAction('GAME_ACTION', { type: 'NEXT' });
        sound.playTap();
        break;

      case 'sync-answer-opt':
        await transport.sendAction('GAME_ACTION', {
          type: 'ANSWER',
          index: Number(target.dataset.idx)
        });
        sound.playTap();
        break;

      case 'sync-judge':
        await transport.sendAction('GAME_ACTION', {
          type: 'JUDGE',
          vote: target.dataset.vote
        });
        sound.playTap();
        break;

      case 'knowme-pick':
        await transport.sendAction('GAME_ACTION', {
          type: 'PICK',
          index: Number(target.dataset.idx)
        });
        sound.playTap();
        break;

      case 'wyr-pick': {
        const val = target.dataset.val;
        if (snapshot.state.game.config.mode === 'classic') {
          await transport.sendAction('GAME_ACTION', { type: 'SUBMIT', pick: val });
        } else {
          ui.wyrDraft.pick = val;
          render();
        }
        sound.playTap();
        break;
      }

      case 'wyr-guess':
        ui.wyrDraft.guess = target.dataset.val;
        sound.playTap();
        render();
        break;

      case 'wyr-submit':
        await transport.sendAction('GAME_ACTION', {
          type: 'SUBMIT',
          pick: ui.wyrDraft.pick,
          guess: ui.wyrDraft.guess
        });
        sound.playTap();
        break;

      case 'sw-pass':
        await transport.sendAction('GAME_ACTION', { type: 'PASS' });
        break;

      case 'wd-key':
        await handleWordKey(target.dataset.key);
        break;

      case 'wd-set-random':
        await transport.sendAction('GAME_ACTION', { type: 'SET_WORD', random: true });
        sound.playTap();
        break;

      case 'draw-color':
        ui.drawColor = Number(target.dataset.idx);
        render();
        break;

      case 'draw-width':
        ui.drawWidth = Number(target.dataset.w);
        render();
        break;

      case 'draw-undo':
        optimisticStrokes = [];
        await transport.sendAction('GAME_ACTION', { type: 'UNDO' });
        break;

      case 'draw-clear':
        optimisticStrokes = [];
        await transport.sendAction('GAME_ACTION', { type: 'CLEAR' });
        break;

      case 'draw-hint':
        await transport.sendAction('GAME_ACTION', { type: 'HINT' });
        sound.playTap();
        break;

      case 'draw-pass':
        await transport.sendAction('GAME_ACTION', { type: 'PASS' });
        break;

      case 'c4-drop':
        await transport.sendAction('GAME_ACTION', {
          type: 'DROP',
          col: Number(target.dataset.col)
        });
        sound.playTap();
        syncLocalPublicTurn();
        break;

      case 'xox-mark':
        await transport.sendAction('GAME_ACTION', {
          type: 'MARK',
          cell: Number(target.dataset.cell)
        });
        sound.playTap();
        syncLocalPublicTurn();
        break;

      case 'uxox-mark':
        await transport.sendAction('GAME_ACTION', {
          type: 'MARK',
          board: Number(target.dataset.board),
          cell: Number(target.dataset.cell)
        });
        sound.playTap();
        syncLocalPublicTurn();
        break;

      case 'bs-select-ship':
        ui.bsSelectedShip = Number(target.dataset.idx);
        render();
        break;

      case 'bs-rotate':
        ui.bsHoriz = !ui.bsHoriz;
        render();
        break;

      case 'bs-randomize':
        ui.bsDraftFleet = generateRandomFleet(snapshot.state.game.config.size);
        sound.playTap();
        render();
        break;

      case 'bs-place':
        tryPlaceDraftShip(Number(target.dataset.r), Number(target.dataset.c));
        break;

      case 'bs-confirm':
        await transport.sendAction('GAME_ACTION', {
          type: 'SET_FLEET',
          fleet: ui.bsDraftFleet
        });
        sound.playMatch();
        break;

      case 'bs-fire': {
        const res = await transport.sendAction('GAME_ACTION', {
          type: 'FIRE',
          r: Number(target.dataset.r),
          c: Number(target.dataset.c)
        });
        const ls = res.state && res.state.game && res.state.game.lastShot;
        if (ls && ls.hit) sound.playHit();
        else sound.playSplash();
        break;
      }

      case 'db-edge':
        await transport.sendAction('GAME_ACTION', {
          type: 'EDGE',
          dir: target.dataset.dir,
          r: Number(target.dataset.r),
          c: Number(target.dataset.c)
        });
        sound.playTap();
        syncLocalPublicTurn();
        break;

      // SEZON YARIŞI & 2 MOD AKSİYONLARI
      case 'set-lobby-tab':
        ui.lobbyTab = target.dataset.tab === 'duel' ? 'duel' : 'seasons';
        sound.playTap();
        render();
        break;

      case 'select-season': {
        const sId = Number(target.dataset.seasonId);
        const sv = snapshot.state && snapshot.state.seasons;
        if (!sv) break;
        if (sId > sv.unlockedSeason) {
          showToast(
            `🔒 Sezon ${sId} kilitli! Önce ikinizin de Sezon ${sId - 1}’deki 4 bölümü bitirmesi gerekiyor.`,
            3200
          );
          break;
        }
        ui.selectedSeasonId = sId;
        sound.playTap();
        render();
        break;
      }

      case 'open-episode': {
        const sId = Number(target.dataset.seasonId);
        const eId = Number(target.dataset.epId);
        const sv = snapshot.state && snapshot.state.seasons;
        const season = sv && sv.seasons.find((s) => s.id === sId);
        const ep = season && season.episodes.find((e) => e.id === eId);
        if (!ep) break;
        ui.epPlay = {
          seasonId: sId,
          episodeId: eId,
          qIdx: 0,
          answers: [],
          lastPick: null,
          guesses: [],
          draft: '',
          matched: [],
          flipped: [],
          moves: 0,
          lockFlip: false,
          entries: [],
          curPick: null,
          curGuess: null,
          submitting: false,
          finishedSummary: null
        };
        sound.playTap();
        render();
        break;
      }

      case 'close-episode':
        ui.epPlay = null;
        sound.playTap();
        render();
        break;

      case 'season-new-campaign':
        await transport.sendAction('SEASON_NEW_CAMPAIGN');
        ui.selectedSeasonId = 1;
        ui.epPlay = null;
        sound.playMatch();
        showToast('Yeni 4 Sezonluk turnuva başladı! 🎉');
        break;

      case 'whatsapp-nudge': {
        const st = snapshot.state;
        const sv = st && st.seasons;
        const sId = ui.selectedSeasonId || (sv ? sv.unlockedSeason : 1);
        const url = `${window.location.origin}${window.location.pathname}?oda=${st.code}`;
        const msg = `Ben Sezon ${sId}’i bitirdim! ❤️ Sezon ${Math.min(4, sId + 1)}’in açılması için senin bölümlerini bekliyorum:\n${url}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
        break;
      }

      case 'ep-trivia-pick': {
        const ctx = getActiveSeasonEp();
        if (!ctx || ctx.play.submitting || ctx.play.finishedSummary) break;
        const idx = Number(target.dataset.idx);
        ctx.play.answers.push(idx);
        ctx.play.lastPick = idx;
        sound.playTap();
        if (ctx.play.qIdx + 1 >= ctx.ep.questions.length) {
          await finishEpisodeSubmit(
            {
              seasonId: ctx.play.seasonId,
              episodeId: ctx.play.episodeId,
              answers: ctx.play.answers
            },
            (eObj) => ({
              headline: `${eObj ? eObj.myScore : 0} / 100 Puan`,
              detail: eObj ? eObj.myDetail : 'Tamamlandı!'
            })
          );
        } else {
          ctx.play.qIdx += 1;
          ctx.play.lastPick = null;
          render();
        }
        break;
      }

      case 'ep-word-key':
        await handleSeasonWordKey(target.dataset.key);
        break;

      case 'ep-mem-flip': {
        const ctx = getActiveSeasonEp();
        if (!ctx || ctx.play.lockFlip || ctx.play.submitting || ctx.play.finishedSummary) break;
        const idx = Number(target.dataset.idx);
        const { play, ep } = ctx;
        if (play.matched.includes(idx) || play.flipped.includes(idx)) break;
        play.flipped.push(idx);
        sound.playTap();
        render();

        if (play.flipped.length === 2) {
          play.moves += 1;
          const [a, b] = play.flipped;
          if (ep.deck[a] === ep.deck[b]) {
            play.matched.push(a, b);
            play.flipped = [];
            sound.playMatch();
            render();
            if (play.matched.length >= ep.deck.length) {
              await finishEpisodeSubmit(
                {
                  seasonId: play.seasonId,
                  episodeId: play.episodeId,
                  moves: play.moves
                },
                (eObj) => ({
                  headline: `${eObj ? eObj.myScore : 0} / 100 Puan`,
                  detail: `Tüm ${ep.pairs} çifti ${play.moves} hamlede eşleştirdin!`
                })
              );
            }
          } else {
            play.lockFlip = true;
            render();
            setTimeout(() => {
              if (ui.epPlay && ui.epPlay === play) {
                play.flipped = [];
                play.lockFlip = false;
                render();
              }
            }, 620);
          }
        }
        break;
      }

      case 'ep-match-pick':
        if (ui.epPlay) {
          ui.epPlay.curPick = Number(target.dataset.idx);
          sound.playTap();
          render();
        }
        break;

      case 'ep-match-guess':
        if (ui.epPlay) {
          ui.epPlay.curGuess = Number(target.dataset.idx);
          sound.playTap();
          render();
        }
        break;

      case 'ep-match-next': {
        const ctx = getActiveSeasonEp();
        if (!ctx || ctx.play.curPick === null || ctx.play.curGuess === null || ctx.play.submitting) break;
        ctx.play.entries.push({ pick: ctx.play.curPick, guess: ctx.play.curGuess });
        ctx.play.curPick = null;
        ctx.play.curGuess = null;
        sound.playTap();
        if (ctx.play.qIdx + 1 >= ctx.ep.questions.length) {
          await finishEpisodeSubmit(
            {
              seasonId: ctx.play.seasonId,
              episodeId: ctx.play.episodeId,
              entries: ctx.play.entries
            },
            (eObj) => ({
              headline:
                eObj && !eObj.pendingCross
                  ? `${eObj.myScore} / 100 Puan`
                  : 'Cevapların Kilitlendi ✅',
              detail:
                eObj && !eObj.pendingCross
                  ? `Karşılıklı puanlandı! (${eObj.myDetail})`
                  : 'Sevgilin de 4. bölümü bitirince karşılıklı puanlarınız ve cevaplarınız açılacak!'
            })
          );
        } else {
          ctx.play.qIdx += 1;
          render();
        }
        break;
      }
    }
  } catch (err) {
    showToast(err.message || 'Bir sorun oluştu.');
  }
});

// Fiziksel klavye desteği (Canlı Kelime Düellosu ve Sezon Kelime Avı için!)
window.addEventListener('keydown', (ev) => {
  const activeTag = document.activeElement && document.activeElement.tagName;
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
  const st = snapshot.state;
  const g = st && st.game;
  const inWordDuel = Boolean(g && g.gameId === 'wordDuel');
  const epCtx = getActiveSeasonEp();
  const inSeasonWord = Boolean(epCtx && epCtx.ep.type === 'word' && !epCtx.play.finishedSummary);
  if (!inWordDuel && !inSeasonWord) return;

  const dispatch = inWordDuel ? handleWordKey : handleSeasonWordKey;
  if (ev.key === 'Backspace') {
    ev.preventDefault();
    dispatch('BACK');
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    dispatch('ENTER');
  } else if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    dispatch(ev.key);
  }
});

// İlk açılış
render();
checkInitialHashCode();
