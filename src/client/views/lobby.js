'use strict';

const { GAME_LIST, CATEGORIES, getGame } = require('../../shared/games');
const { AVATARS } = require('../../shared/content');
const { escHtml, badgeLabel, describePresence } = require('./helpers');
const { renderJourneyMap } = require('./journeyViews');

function renderWelcome(ui, savedSession, prefillJoinCode) {
  const nameVal = escHtml(ui.profileName);
  const joinVal = escHtml(ui.drafts.joinCode != null ? ui.drafts.joinCode : prefillJoinCode || '');
  const linkVal = escHtml(ui.drafts.importCode || '');
  const p2NameVal = escHtml(ui.drafts.p2Name || 'Sevgilim');

  const avatarsHtml = AVATARS.map(
    (av) =>
      `<button type="button" class="avatar-chip ${ui.profileAvatar === av ? 'selected' : ''}" data-action="pick-avatar" data-avatar="${av}" aria-label="Avatar ${av}">${av}</button>`
  ).join('');

  const resumeBanner = savedSession
    ? `
    <div class="card" style="border-left:4px solid var(--ok);">
      <div class="row-between">
        <div>
          <div class="h3">Önceki odana geri dön</div>
          <div class="muted small">Oda kodu: <strong>${escHtml(savedSession.code)}</strong></div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="resume-session">Bağlan</button>
      </div>
    </div>`
    : '';

  const installBanner =
    !ui.installDismissed && (ui.canInstallPwa || ui.isIosBrowser)
      ? `
      <div class="install-banner">
        <div style="flex:1;">
          <div class="h3" style="font-size:0.94rem;">📱 ${
            ui.isIosBrowser ? 'iPhone / iPad Ana Ekranına Ekle' : 'Uygulama Gibi Yükle'
          }</div>
          <div class="small muted">
            ${
              ui.isIosBrowser
                ? 'Safari’de alttaki <strong>Paylaş (⬆️)</strong> → <strong>“Ana Ekrana Ekle”</strong> ile tam ekran uygulama gibi açılır ve çok az internet harcar.'
                : 'Tek dokunuşla telefon veya tablet ana ekranına ekle — anında, çok düşük veriyle açılır.'
            }
          </div>
        </div>
        <div class="row" style="gap:6px;flex-shrink:0;">
          ${
            ui.canInstallPwa
              ? `<button type="button" class="btn btn-primary btn-sm" data-action="install-pwa">Yükle</button>`
              : ''
          }
          <button type="button" class="icon-btn" data-action="dismiss-install" aria-label="Gizle">✕</button>
        </div>
      </div>`
      : '';

  return `
    <div class="stack">
      <div class="hero-intro">
        <h1 class="h1">Uzakta olsanız da<br/>aynı yolculukta olun.</h1>
        <p class="muted" style="margin:0;">
          Sırayla birinizin yapıp diğerinin devam ettiği 25+ aşamalı ortak yolculuk, anı defteri, puanlar ve 10 serbest oyun modu.
          iPhone, iPad, tablet ve bilgisayar uyumlu — zayıf internette bile sorunsuz akar.
        </p>
      </div>

      ${installBanner}
      ${resumeBanner}

      <div class="card stack">
        <div class="section-title">Profilin</div>
        <div>
          <label class="small muted" style="display:block;margin-bottom:6px;">Takma ad veya isim</label>
          <input class="input" type="text" maxlength="18" placeholder="Takma ad veya isim yazın" value="${nameVal}" data-draft="profileName" data-keep-focus="profileName" />
        </div>
        <div>
          <label class="small muted" style="display:block;margin-bottom:6px;">Simgen</label>
          <div class="avatar-grid">${avatarsHtml}</div>
        </div>
      </div>

      <div class="mode-grid two-col">
        <div class="card stack">
          <div>
            <div class="section-title">01 • Canlı Online Oda</div>
            <div class="h2">Yeni Oda Kur</div>
            <p class="muted small" style="margin:0;">4 haneli kod veya tek tık davet linki oluştur. İnternet koparsa hamleler kuyrukta bekler, kaybolmaz.</p>
          </div>
          <button type="button" class="btn btn-primary btn-block" data-action="create-online">Oda Kur & Link Al</button>
        </div>

        <div class="card stack">
          <div>
            <div class="section-title">02 • Odaya Katıl</div>
            <div class="h2">Kod ile Bağlan</div>
            <p class="muted small" style="margin:0;">Sevgilinin gönderdiği 4 haneli oda kodunu yaz ve hemen aynı odaya gir.</p>
          </div>
          <input class="input code-input" type="text" maxlength="8" placeholder="A7K9" value="${joinVal}" data-draft="joinCode" data-keep-focus="joinCode" />
          <button type="button" class="btn btn-secondary btn-block" data-action="join-online">Odaya Katıl</button>
        </div>
      </div>

      <div class="mode-grid two-col">
        <div class="card stack">
          <div>
            <div class="section-title">03 • 1 Çubuk İnternet Modu</div>
            <div class="h2">Sıralı Kod (WhatsApp Dostu)</div>
            <p class="muted small" style="margin:0;">Canlı bağlantı bile tutmuyorsa: hamleni yap, minik kodu WhatsApp’tan yolla. Sunucu gerekmeden oynanır.</p>
          </div>
          <button type="button" class="btn btn-outline btn-block" data-action="start-link-new">Kod Modunda Yeni Oyun</button>
          <div class="row" style="gap:6px;">
            <input class="input" style="flex:1;" type="text" placeholder="Gelen oyun kodunu/linkini yapıştır..." value="${linkVal}" data-draft="importCode" data-keep-focus="importCode" />
            <button type="button" class="btn btn-soft btn-sm" data-action="import-link-code">Aç</button>
          </div>
        </div>

        <div class="card stack">
          <div>
            <div class="section-title">04 • Aynı Cihaz / Deneme</div>
            <div class="h2">Hemen Şimdi Dene</div>
            <p class="muted small" style="margin:0;">Tüm 10 oyunu tek ekranda sırayla oyna veya sevgiline atmadan önce kendi başına dene.</p>
          </div>
          <input class="input" type="text" maxlength="18" placeholder="2. oyuncu adı" value="${p2NameVal}" data-draft="p2Name" data-keep-focus="p2Name" />
          <button type="button" class="btn btn-outline btn-block" data-action="start-local">Aynı Ekranda Başlat</button>
        </div>
      </div>

      <div class="low-net-banner">
        <div style="font-size:1.25rem;line-height:1;">📶</div>
        <div>
          <strong>Zayıf internet için optimize edildi:</strong> Ağır video, resim veya dış font yok.
          Her hamle ortalama ~100 bayt. Bağlantı kopsa bile otomatik kaldığınız yerden devam edersiniz.
        </div>
      </div>
    </div>
  `;
}

function renderLobby(state, mode, ui) {
  const p1 = state.players.p1;
  const p2 = state.players.p2;
  const waitingForPartner = !p2;

  const filterHtml = CATEGORIES.map(
    (c) =>
      `<button type="button" class="filter-tab ${ui.categoryFilter === c.id ? 'active' : ''}" data-action="filter-cat" data-cat="${c.id}">${escHtml(
        c.label
      )}</button>`
  ).join('');

  const filteredGames =
    ui.categoryFilter === 'all'
      ? GAME_LIST
      : GAME_LIST.filter((g) => g.meta.category === ui.categoryFilter);

  const gamesHtml = filteredGames
    .map((g, idx) => {
      const num = String(GAME_LIST.indexOf(g) + 1).padStart(2, '0');
      const m = g.meta;
      return `
        <button type="button" class="game-item" data-action="open-game-setup" data-game-id="${m.id}" ${
        waitingForPartner ? 'disabled' : ''
      }>
          <div class="row-between" style="width:100%;">
            <span class="game-num">${num} • ${escHtml(m.avgTime)}</span>
            <span class="game-type-label ${m.badgeType}">${badgeLabel(m.badgeType)}</span>
          </div>
          <div class="h3" style="margin-top:2px;">${escHtml(m.name)}</div>
          <div class="muted small">${escHtml(m.tagline)}</div>
        </button>
      `;
    })
    .join('');

  const badgesHtml =
    state.stats.badges && state.stats.badges.length
      ? `<div class="badge-row" style="margin-top:10px;">${state.stats.badges
          .map((b) => `<span class="badge-chip">${b.icon} ${escHtml(b.title)}</span>`)
          .join('')}</div>`
      : '';

  const inviteBlock =
    mode === 'online'
      ? `
      <div class="room-code-box">
        <div>
          <div class="small muted">Oda Kodu</div>
          <div class="room-code-value">${escHtml(state.code)}</div>
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="btn btn-whatsapp btn-sm" data-action="whatsapp-invite">WhatsApp’tan Gönder</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="share-invite">Linki Paylaş</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="copy-code">Kodu Kopyala</button>
        </div>
      </div>`
      : mode === 'link'
      ? `
      <div class="room-code-box">
        <div>
          <div class="small muted">Sıralı Kod Modu (0 KB Canlı Bağlantı)</div>
          <div class="h3" style="margin:0;">Oyun seç, hamleni yap, kodu paylaş</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-share-modal">Durum Kodunu Paylaş</button>
      </div>`
      : `
      <div class="room-code-box">
        <div>
          <div class="small muted">Aynı Cihaz Modu</div>
          <div class="h3" style="margin:0;">Şu an aktif: ${escHtml(
            state.players[state.me].avatar + ' ' + state.players[state.me].name
          )}</div>
        </div>
        <button type="button" class="btn btn-soft btn-sm" data-action="toggle-local-player">Oyuncu Değiştir</button>
      </div>`;

  const tournamentSummary =
    state.tournament && state.tournament.finished
      ? renderTournamentFinishedCard(state)
      : '';

  const setupModal = ui.selectedGameId ? renderGameSetupModal(ui, waitingForPartner) : '';

  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const partnerPresInfo =
    mode === 'online' && state.players[otherPid]
      ? describePresence(state.partnerPresence, state.players[otherPid].online)
      : null;

  const renderPlayerStatus = (pid, player) => {
    if (mode !== 'online') return `${pid === 'p1' ? '1.' : '2.'} Oyuncu • ${state.stats.wins[pid]} galibiyet`;
    if (pid === state.me) {
      return `<span class="presence-dot active" style="display:inline-block;margin-right:4px;vertical-align:middle;"></span>Aktif (Sen) • ${state.stats.wins[pid]} galibiyet`;
    }
    const info = partnerPresInfo || describePresence(null, player.online);
    return `<span data-presence-lobby><span class="presence-dot ${info.cls}" style="display:inline-block;margin-right:4px;vertical-align:middle;"></span><span data-presence-text>${escHtml(
      info.text
    )}</span></span> • ${state.stats.wins[pid]} galibiyet`;
  };

  const isJourneyTab = ui.lobbyTab !== 'free';
  const stageTurnTag =
    state.journey && state.journey.stage
      ? state.journey.stage.phase === 'done'
        ? ' ✨'
        : state.journey.stage.isMyTurn
        ? ' • Sıra Sende'
        : ''
      : '';

  const lobbyTabsHtml = `
    <div class="lobby-tabs">
      <button type="button" class="lobby-tab ${isJourneyTab ? 'active' : ''}" data-action="set-lobby-tab" data-tab="journey">
        🗺️ Aşamalı Yolculuk${stageTurnTag}
      </button>
      <button type="button" class="lobby-tab ${!isJourneyTab ? 'active' : ''}" data-action="set-lobby-tab" data-tab="free">
        🎲 Serbest Oyunlar (10)
      </button>
    </div>
  `;

  const freeGamesBody = `
      ${tournamentSummary}

      <div class="card tournament-card">
        <div class="row-between">
          <div style="flex:1;min-width:220px;">
            <div class="section-title" style="margin-bottom:4px;">Kararsız mısınız?</div>
            <div class="h2">Karışık Gece Turnuvası</div>
            <p class="muted small" style="margin:0;">Otomatik seçilen 3, 5 veya 7 farklı oyun arka arkaya gelsin, sonunda gecenin özeti çıksın. Her oyun ortak yolculuğa +20 XP ekler!</p>
          </div>
          <div class="row" style="gap:6px;">
            <select class="select" style="width:auto;min-height:40px;" data-action="set-tourney-vibe">
              <option value="mix" ${ui.tourneyVibe === 'mix' ? 'selected' : ''}>Karışık Modlar</option>
              <option value="cozy" ${ui.tourneyVibe === 'cozy' ? 'selected' : ''}>Sohbet & Çizim</option>
              <option value="vs" ${ui.tourneyVibe === 'vs' ? 'selected' : ''}>Masa & Rekabet</option>
            </select>
            <select class="select" style="width:auto;min-height:40px;" data-action="set-tourney-len">
              <option value="3" ${ui.tourneyLen === 3 ? 'selected' : ''}>3 Oyun</option>
              <option value="5" ${ui.tourneyLen === 5 ? 'selected' : ''}>5 Oyun</option>
              <option value="7" ${ui.tourneyLen === 7 ? 'selected' : ''}>7 Oyun</option>
            </select>
            <button type="button" class="btn btn-primary btn-sm" data-action="start-tournament" ${
              waitingForPartner ? 'disabled' : ''
            }>Turnuva Başlat</button>
          </div>
        </div>
      </div>

      <div>
        <div class="row-between" style="margin-bottom:10px;">
          <div class="section-title" style="margin:0;">Oyun Seç — Toplam 10 Oyun Modu (Hepsinin kuralları içinde)</div>
          ${waitingForPartner ? '<span class="small muted">2. oyuncu gelince açılır</span>' : ''}
        </div>
        <div class="filter-bar" style="margin-bottom:12px;">${filterHtml}</div>
        <div class="games-grid">${gamesHtml}</div>
      </div>
  `;

  return `
    <div class="stack">
      <div class="card stack">
        ${inviteBlock}

        <div class="players-strip">
          <div class="player-card p1">
            <div class="player-avatar">${p1.avatar}</div>
            <div class="player-meta">
              <div class="player-name">${escHtml(p1.name)} ${state.me === 'p1' ? '(Sen)' : ''}</div>
              <div class="small muted">${renderPlayerStatus('p1', p1)}</div>
            </div>
          </div>

          ${
            p2
              ? `<div class="player-card p2">
                  <div class="player-avatar">${p2.avatar}</div>
                  <div class="player-meta">
                    <div class="player-name">${escHtml(p2.name)} ${state.me === 'p2' ? '(Sen)' : ''}</div>
                    <div class="small muted">${renderPlayerStatus('p2', p2)}</div>
                  </div>
                </div>`
              : `<div class="player-card p2 waiting">
                  <div class="player-avatar">💌</div>
                  <div class="player-meta">
                    <div class="player-name">Sevgilin bekleniyor...</div>
                    <div class="small muted">İlk aşamayı şimdiden başlatabilirsin!</div>
                  </div>
                </div>`
          }
        </div>

        ${
          state.stats.gamesPlayed > 0
            ? `<div class="row-between small muted" style="padding-top:4px;border-top:1px solid var(--border);">
                <span>Oynanan: <strong>${state.stats.gamesPlayed}</strong> oyun</span>
                <span>Birlikte Uyum Puanı: <strong>${state.stats.points.coop}</strong></span>
                <span>Skor: <strong>${state.stats.points.p1} - ${state.stats.points.p2}</strong></span>
              </div>${badgesHtml}`
            : ''
        }
      </div>

      ${lobbyTabsHtml}

      ${isJourneyTab ? renderJourneyMap(state, mode, ui) : freeGamesBody}
    </div>
    ${setupModal}
  `;
}

function renderTournamentFinishedCard(state) {
  const t = state.tournament;
  const rows = t.results
    .map(
      (r, idx) => `
      <div class="row-between small" style="padding:8px 0;border-bottom:1px solid var(--border);">
        <span><strong>${idx + 1}. ${escHtml(r.name)}</strong></span>
        <span class="muted">${escHtml(r.summary)}</span>
      </div>`
    )
    .join('');

  return `
    <div class="card" style="border:2px solid var(--coop);">
      <div class="section-title">Karışık Gece Tamamlandı</div>
      <div class="h2">Gecenin Özeti 🎉</div>
      <div style="margin:10px 0;">${rows}</div>
      <button type="button" class="btn btn-outline btn-sm" data-action="back-to-lobby">Özeti Kapat</button>
    </div>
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
        </div>
      `;
    })
    .join('');

  const howToHtml = m.howToPlay
    ? `
      <div class="rules-box">
        <div class="section-title" style="margin-bottom:4px;">Nasıl Oynanır?</div>
        <div class="rules-goal">🎯 Amaç: ${escHtml(m.howToPlay.goal)}</div>
        <ol class="rules-steps">
          ${m.howToPlay.steps.map((s) => `<li>${escHtml(s)}</li>`).join('')}
        </ol>
      </div>`
    : '';

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card stack">
        <div class="row-between">
          <div>
            <span class="game-type-label ${m.badgeType}">${badgeLabel(m.badgeType)} • ${escHtml(m.avgTime)}</span>
            <h2 class="h2" style="margin-top:6px;">${escHtml(m.name)}</h2>
          </div>
          <button type="button" class="icon-btn" data-action="close-game-setup" aria-label="Kapat">✕</button>
        </div>
        <p class="muted" style="margin:0;">${escHtml(m.desc)}</p>
        ${howToHtml}
        ${optionsHtml ? `<div class="divider"></div><div class="stack">${optionsHtml}</div>` : ''}
        <div class="divider"></div>
        <div class="row" style="justify-content:flex-end;">
          <button type="button" class="btn btn-outline" data-action="close-game-setup">Vazgeç</button>
          <button type="button" class="btn btn-primary" data-action="confirm-start-game" ${
            waitingForPartner ? 'disabled' : ''
          }>Oyunu Başlat</button>
        </div>
      </div>
    </div>
  `;
}

module.exports = { renderWelcome, renderLobby };
