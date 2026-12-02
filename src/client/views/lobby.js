'use strict';

const { getGame } = require('../../shared/games');
const { escHtml, describePresence, playerName } = require('./helpers');
const { renderSeasonsHub } = require('./seasonViews');

// Sade 6 simge — mobilde tek satırda tertemiz durur
const CLEAN_AVATARS = ['🦊', '🐰', '🐱', '🐻', '🌙', '⭐'];

// Canlı Düello modundaki en sevilen 4 interaktif oyun
const DUEL_GAMES = [
  { id: 'connectFour', icon: '🔴', name: 'Dörtlü Sıra', desc: 'Pulları bırak, ilk 4’lü kuran +25 puan alır.' },
  { id: 'superXox', icon: '❌', name: 'Süper XOX', desc: '3×3, 5×5 veya efsane 9×9 strateji kapışması.' },
  { id: 'battleship', icon: '🚢', name: 'Amiral Battı', desc: 'Gemilerini gizle, rakip filoyu batır.' },
  { id: 'drawGuess', icon: '🎨', name: 'Çiz & Tahmin Et', desc: 'Parmağınla çiz, sevgilin canlı tahmin etsin!' }
];

function renderWelcome(ui, savedSession, prefillJoinCode) {
  const nameVal = escHtml(ui.profileName);
  const joinVal = escHtml(ui.drafts.joinCode != null ? ui.drafts.joinCode : prefillJoinCode || '');

  const avatarsHtml = CLEAN_AVATARS.map(
    (av) =>
      `<button type="button" class="avatar-chip ${ui.profileAvatar === av ? 'selected' : ''}" data-action="pick-avatar" data-avatar="${av}" aria-label="Avatar ${av}">${av}</button>`
  ).join('');

  const resumeBanner = savedSession
    ? `
    <button type="button" class="resume-bar" data-action="resume-session">
      <span>Odana devam et: <strong>${escHtml(savedSession.code)}</strong></span>
      <span>Bağlan →</span>
    </button>`
    : '';

  const installTip =
    !ui.installDismissed && (ui.canInstallPwa || ui.isIosBrowser)
      ? `
      <div class="mini-install-tip">
        <span class="small muted">${
          ui.isIosBrowser
            ? '📱 iPhone: Paylaş (⬆️) → Ana Ekrana Ekle'
            : '📱 Uygulama gibi ana ekrana ekle'
        }</span>
        <div class="row" style="gap:6px;">
          ${ui.canInstallPwa ? `<button type="button" class="btn btn-primary btn-sm" data-action="install-pwa">Yükle</button>` : ''}
          <button type="button" class="small muted" style="padding:4px 6px;" data-action="dismiss-install">✕</button>
        </div>
      </div>`
      : '';

  return `
    <div class="welcome-wrap stack">
      <div class="welcome-header">
        <div class="welcome-logo">♥</div>
        <h1 class="welcome-title">İkimiz</h1>
        <p class="muted small" style="margin:4px 0 0;">4 Sezonluk puan yarışı & canlı düello</p>
      </div>

      ${resumeBanner}

      <div class="card stack" style="padding:18px;">
        <div>
          <label class="small muted" style="display:block;margin-bottom:6px;font-weight:600;">Adın</label>
          <input class="input" type="text" maxlength="18" placeholder="Takma ad veya isim yazın" value="${nameVal}" data-draft="profileName" data-keep-focus="profileName" />
        </div>

        <div class="avatar-row-6">${avatarsHtml}</div>

        <button type="button" class="btn btn-primary btn-block" data-action="create-online">
          Yeni Oda Kur
        </button>

        <div class="or-line"><span>veya sevgilinin kodunu yaz</span></div>

        <div class="join-inline">
          <input class="input code-input" type="text" maxlength="8" placeholder="KOD" value="${joinVal}" data-draft="joinCode" data-keep-focus="joinCode" />
          <button type="button" class="btn btn-secondary" data-action="join-online">Katıl</button>
        </div>
      </div>

      ${installTip}
    </div>
  `;
}

function renderLobby(state, mode, ui) {
  const p1 = state.players.p1;
  const p2 = state.players.p2;
  const waitingForPartner = !p2;
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const sv = state.seasons;
  const scoreP1 = sv ? sv.totals.p1 : 0;
  const scoreP2 = sv ? sv.totals.p2 : 0;

  const pres =
    mode === 'online' && state.players[otherPid]
      ? describePresence(state.partnerPresence, state.players[otherPid].online)
      : null;

  // Üst Skor Kartı (Tek sade bar — mobilde çok temiz!)
  const scoreCard = `
    <div class="card scoreboard-card">
      <div class="sb-grid">
        <div class="sb-player left">
          <div class="sb-avatar">${p1.avatar}</div>
          <div class="sb-name">${escHtml(p1.name)}</div>
          <div class="sb-pts p1">${scoreP1}</div>
        </div>

        <div class="sb-center">
          <button type="button" class="code-chip" data-action="copy-code" title="Kodu kopyala">
            ${escHtml(state.code)} 📋
          </button>
          <div class="small muted" style="font-size:0.72rem;margin-top:4px;">PUAN</div>
        </div>

        <div class="sb-player right">
          <div class="sb-avatar">${p2 ? p2.avatar : '💌'}</div>
          <div class="sb-name">${p2 ? escHtml(p2.name) : 'Bekleniyor'}</div>
          <div class="sb-pts p2">${p2 ? scoreP2 : '—'}</div>
        </div>
      </div>

      ${
        waitingForPartner
          ? `<div class="sb-invite-row">
               <button type="button" class="btn btn-whatsapp btn-sm" style="flex:1;" data-action="whatsapp-invite">WhatsApp’tan Davet Et</button>
               <button type="button" class="btn btn-outline btn-sm" data-action="share-invite">Linki Kopyala</button>
             </div>`
          : pres
          ? `<div class="sb-pres-row" data-presence-lobby>
               <span class="presence-dot ${pres.cls}"></span>
               <span class="small muted">${escHtml(playerName(state, otherPid))}: <strong data-presence-text>${escHtml(pres.text)}</strong></span>
             </div>`
          : ''
      }
    </div>
  `;

  // Sadece 2 Net Mod Sekmesi
  const isSeasonsTab = ui.lobbyTab !== 'duel';
  const tabsHtml = `
    <div class="lobby-tabs">
      <button type="button" class="lobby-tab ${isSeasonsTab ? 'active' : ''}" data-action="set-lobby-tab" data-tab="seasons">
        🏆 Sezonlar
      </button>
      <button type="button" class="lobby-tab ${!isSeasonsTab ? 'active' : ''}" data-action="set-lobby-tab" data-tab="duel">
        ⚡ Canlı Düello
      </button>
    </div>
  `;

  const duelBody = `
    <div class="stack">
      <div class="small muted" style="text-align:center;">
        İkiniz aynı anda online iken canlı oynayın — her galibiyet skora <strong>+25 puan</strong> ekler!
      </div>
      <div class="duel-grid">
        ${DUEL_GAMES.map(
          (dg) => `
          <button type="button" class="duel-card" data-action="open-game-setup" data-game-id="${dg.id}" ${
            waitingForPartner ? 'disabled' : ''
          }>
            <div class="duel-icon">${dg.icon}</div>
            <div class="duel-body">
              <div class="h3" style="margin:0;">${escHtml(dg.name)}</div>
              <div class="small muted">${escHtml(dg.desc)}</div>
            </div>
            <span class="ep-play-chip">${waitingForPartner ? '🔒' : 'Aç'}</span>
          </button>`
        ).join('')}
      </div>
    </div>
  `;

  const setupModal = ui.selectedGameId ? renderGameSetupModal(ui, waitingForPartner) : '';

  return `
    <div class="stack">
      ${scoreCard}
      ${tabsHtml}
      ${isSeasonsTab ? renderSeasonsHub(state, mode, ui) : duelBody}
    </div>
    ${setupModal}
  `;
}

function renderGameSetupModal(ui, waitingForPartner) {
  const mod = getGame(ui.selectedGameId);
  if (!mod) return '';
  const m = mod.meta;
  const cfg = ui.gameConfig || {};

  const optionsHtml = (m.options || [])
    .map((opt) => {
      const current = cfg[opt.key] !== undefined ? cfg[opt.key] : opt.default;
      const btns = opt.choices
        .map((ch) => {
          const isSel = String(current) === String(ch.value);
          return `<button type="button" class="btn btn-sm ${
            isSel ? 'btn-primary' : 'btn-soft'
          }" data-action="set-game-opt" data-key="${opt.key}" data-val="${escHtml(ch.value)}">${escHtml(
            ch.label
          )}</button>`;
        })
        .join('');
      return `
        <div>
          <div class="small muted" style="margin-bottom:6px;font-weight:700;">${escHtml(opt.label)}</div>
          <div class="row" style="gap:6px;">${btns}</div>
        </div>`;
    })
    .join('');

  const howToHtml = m.howToPlay
    ? `
      <div class="rules-box">
        <div class="rules-goal">🎯 ${escHtml(m.howToPlay.goal)}</div>
        <ol class="rules-steps">
          ${m.howToPlay.steps.map((s) => `<li>${escHtml(s)}</li>`).join('')}
        </ol>
      </div>`
    : '';

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card stack">
        <div class="row-between">
          <h2 class="h2" style="margin:0;">${escHtml(m.name)}</h2>
          <button type="button" class="icon-btn" data-action="close-game-setup" aria-label="Kapat">✕</button>
        </div>
        ${howToHtml}
        ${optionsHtml ? `<div class="stack">${optionsHtml}</div>` : ''}
        <button type="button" class="btn btn-primary btn-block" data-action="confirm-start-game" ${
          waitingForPartner ? 'disabled' : ''
        }>Düelloyu Başlat</button>
      </div>
    </div>
  `;
}

module.exports = { renderWelcome, renderLobby };
