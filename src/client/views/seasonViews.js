'use strict';

const { escHtml, playerName, playerLabel } = require('./helpers');

const TR_KB_ROWS = [
  ['E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Ğ', 'Ü'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ş', 'İ'],
  ['ENTER', 'Z', 'C', 'V', 'B', 'N', 'M', 'Ö', 'Ç', 'BACK']
];

function renderProgressDots(done, total = 4, cls = 'p1') {
  let html = '';
  for (let i = 0; i < total; i++) {
    html += `<span class="seg-dot ${i < done ? `filled ${cls}` : ''}"></span>`;
  }
  return `<div class="seg-bar">${html}</div>`;
}

function renderSeasonsHub(state, mode, ui) {
  const sv = state.seasons;
  if (!sv) return '';
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const partnerName = state.players[otherPid] ? playerName(state, otherPid) : 'Sevgilin';

  const selectedId = Math.min(sv.unlockedSeason, Math.max(1, ui.selectedSeasonId || sv.unlockedSeason));
  const activeSeason = sv.seasons.find((s) => s.id === selectedId) || sv.seasons[0];

  // 4 Sezonluk Üst Seçici (S1 • S2 🔒 • S3 🔒 • S4 🔒)
  const pillsHtml = sv.seasons
    .map((s) => {
      const isSelected = s.id === activeSeason.id;
      const badge = s.bothFinished ? '✓' : s.unlocked ? '' : '🔒';
      return `
        <button type="button"
          class="season-pill ${isSelected ? 'active' : ''} ${s.bothFinished ? 'done' : ''} ${!s.unlocked ? 'locked' : ''}"
          data-action="select-season"
          data-season-id="${s.id}">
          <span>S${s.id}</span>
          ${badge ? `<span>${badge}</span>` : ''}
        </button>`;
    })
    .join('');

  // Büyük Final (Tüm 4 Sezon / 16 Bölüm Bitti!)
  const grandChampionCard = sv.allCompleted
    ? `
    <div class="card champion-card stack">
      <div style="font-size:2.2rem;">👑</div>
      <div class="section-title" style="margin:0;">4 SEZON TAMAMLANDI!</div>
      <div class="h2" style="margin:0;">${
        sv.grandWinner === 'draw'
          ? 'Dostça Beraberlik! 🤝'
          : sv.grandWinner === state.me
          ? 'Büyük Şampiyon Sensin! 🏆'
          : `Büyük Şampiyon: ${escHtml(playerName(state, sv.grandWinner))} 🏆`
      }</div>
      <div class="muted small">
        Genel Toplam: <strong>${escHtml(playerName(state, 'p1'))} ${sv.totals.p1}</strong> — <strong>${sv.totals.p2} ${escHtml(playerName(state, 'p2'))}</strong>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-action="season-new-campaign">Yeni 4 Sezon Başlat 🔄</button>
    </div>`
    : '';

  // Mevcut Sezondaki 4 Bölüm Kartı
  const episodesHtml = activeSeason.episodes
    .map((ep) => {
      let rightSide = '';
      if (!ep.myDone) {
        rightSide = `<span class="ep-play-chip">Oyna →</span>`;
      } else if (ep.bothDone) {
        const myWin = ep.myScore > ep.otherScore;
        const otherWin = ep.otherScore > ep.myScore;
        rightSide = `
          <div class="ep-score-col">
            <div class="ep-score-vs">
              <strong style="color:${myWin ? 'var(--ok)' : 'var(--text)'};">${ep.myScore}</strong>
              <span class="muted">vs</span>
              <strong style="color:${otherWin ? 'var(--p2)' : 'var(--text)'};">${ep.otherScore}</strong>
            </div>
            <div class="small muted">${myWin ? 'Sen aldın 🏆' : otherWin ? `${escHtml(partnerName)}` : 'Berabere'}</div>
          </div>`;
      } else {
        rightSide = `
          <div class="ep-score-col">
            <div class="ep-score-vs" style="color:var(--ok);"><strong>${
              ep.pendingCross ? 'Hazır ✅' : `${ep.myScore}p ✅`
            }</strong></div>
            <div class="small muted">${escHtml(partnerName)} bekleniyor</div>
          </div>`;
      }

      const clickable = !ep.myDone || (ep.type === 'match' && ep.bothDone);
      return `
        <button type="button"
          class="ep-card ${ep.myDone ? 'done' : 'open'}"
          ${clickable ? `data-action="open-episode" data-season-id="${activeSeason.id}" data-ep-id="${ep.id}"` : 'disabled'}>
          <div class="ep-icon">${ep.icon}</div>
          <div class="ep-body">
            <div class="small muted" style="font-weight:700;">Bölüm ${ep.id}</div>
            <div class="ep-title">${escHtml(ep.shortTitle)}</div>
            <div class="small muted">${escHtml(ep.myDone && ep.myDetail ? ep.myDetail : ep.desc)}</div>
          </div>
          ${rightSide}
        </button>`;
    })
    .join('');

  // Alt Durum & Kilit Mesajı
  let footerCard = '';
  if (activeSeason.bothFinished) {
    const winText =
      activeSeason.winner === 'draw'
        ? 'Sezon berabere bitti! 🤝'
        : activeSeason.winner === state.me
        ? `${activeSeason.title} Kazananı: Sensin! 🏆`
        : `${activeSeason.title} Kazananı: ${playerName(state, activeSeason.winner)} 🏆`;
    const nextUnlocked = activeSeason.id < 4 && sv.unlockedSeason > activeSeason.id;

    footerCard = `
      <div class="card season-done-card stack">
        <div class="row-between">
          <div>
            <div class="h3" style="margin:0;">${escHtml(winText)}</div>
            <div class="small muted">
              ${escHtml(playerName(state, 'p1'))}: <strong>${activeSeason.scores.p1}</strong> • ${escHtml(playerName(state, 'p2'))}: <strong>${activeSeason.scores.p2}</strong>
            </div>
          </div>
          ${
            nextUnlocked
              ? `<button type="button" class="btn btn-primary btn-sm" data-action="select-season" data-season-id="${
                  activeSeason.id + 1
                }">Sezon ${activeSeason.id + 1}’e Geç →</button>`
              : ''
          }
        </div>
      </div>`;
  } else if (activeSeason.myDoneCount === 4 && activeSeason.otherDoneCount < 4) {
    const rem = 4 - activeSeason.otherDoneCount;
    footerCard = `
      <div class="card season-lock-card stack">
        <div class="h3" style="margin:0;">🔒 ${activeSeason.title}’i bitirdin! (4/4)</div>
        <p class="small muted" style="margin:0;">
          ${
            activeSeason.id < 4
              ? `<strong>Sezon ${activeSeason.id + 1}</strong>’in açılması için <strong>${escHtml(partnerName)}</strong>’nin kalan <strong>${rem} bölümü</strong> bitirmesi gerekiyor.`
              : `Büyük final sonucunun açıklanması için <strong>${escHtml(partnerName)}</strong>’nin kalan <strong>${rem} bölümü</strong> bitirmesi gerekiyor.`
          }
        </p>
        <div class="row" style="gap:8px;">
          ${
            mode === 'online'
              ? `<button type="button" class="btn btn-whatsapp btn-sm" data-action="whatsapp-nudge">WhatsApp’tan Hatırlat</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-action="toggle-local-player">${escHtml(partnerName)}’e Geç →</button>`
          }
        </div>
      </div>`;
  } else if (activeSeason.id < 4 && !sv.seasons[activeSeason.id].unlocked) {
    footerCard = `
      <div class="small muted" style="text-align:center;padding:4px 0;">
        🔒 İkiniz de bu sezondaki 4 bölümü bitirince <strong>Sezon ${activeSeason.id + 1}</strong> otomatik açılır.
      </div>`;
  }

  return `
    <div class="stack">
      ${grandChampionCard}

      <div class="season-pills-row">${pillsHtml}</div>

      <div class="card stack" style="padding:14px;">
        <div class="row-between">
          <div>
            <div class="h2" style="margin:0;">${escHtml(activeSeason.title)}</div>
            <div class="small muted">${escHtml(activeSeason.subtitle)}</div>
          </div>
          <span class="badge-chip">${activeSeason.bothFinished ? 'Tamamlandı ✓' : `Sezon ${activeSeason.id}/4`}</span>
        </div>

        <div class="dual-progress">
          <div class="prog-col">
            <div class="row-between small">
              <strong>Sen</strong>
              <span class="muted">${activeSeason.myDoneCount}/4</span>
            </div>
            ${renderProgressDots(activeSeason.myDoneCount, 4, state.me)}
          </div>
          <div class="prog-col">
            <div class="row-between small">
              <strong>${escHtml(partnerName)}</strong>
              <span class="muted">${activeSeason.otherDoneCount}/4</span>
            </div>
            ${renderProgressDots(activeSeason.otherDoneCount, 4, otherPid)}
          </div>
        </div>
      </div>

      <div class="stack" style="gap:10px;">
        ${episodesHtml}
      </div>

      ${footerCard}
    </div>
  `;
}

// BÖLÜM OYNAMA EKRANI (Trivia, 5 Harfli Kelime, Hafıza, İkili Uyum)
function renderEpisodeRunner(state, ui) {
  const play = ui.epPlay;
  if (!play) return '';
  const sv = state.seasons;
  const season = sv && sv.seasons.find((s) => s.id === play.seasonId);
  const ep = season && season.episodes.find((e) => e.id === play.episodeId);
  if (!ep) return '';

  // Eğer 4. Bölüm (İkili Uyum) ikisi tarafından da bitirilmişse karşılaştırma ekranını göster
  if (ep.type === 'match' && ep.bothDone && ep.reveal) {
    return renderMatchRevealView(state, season, ep);
  }

  let content = '';
  if (play.finishedSummary) {
    content = `
      <div class="card stack" style="text-align:center;border:2px solid var(--coop);">
        <div style="font-size:2.4rem;">🎉</div>
        <div class="h2" style="margin:0;">Bölüm ${ep.id} Tamamlandı!</div>
        <div style="font-size:1.5rem;font-weight:900;color:var(--p1);">${escHtml(play.finishedSummary.headline)}</div>
        <div class="muted small">${escHtml(play.finishedSummary.detail)}</div>
        <button type="button" class="btn btn-primary btn-block" data-action="close-episode">Sezon ${season.id}’e Dön</button>
      </div>`;
  } else if (ep.type === 'trivia') {
    content = renderTriviaPlay(ep, play);
  } else if (ep.type === 'word') {
    content = renderWordPlay(ep, play);
  } else if (ep.type === 'memory') {
    content = renderMemoryPlay(ep, play);
  } else if (ep.type === 'match') {
    content = renderMatchPlay(ep, play);
  }

  return `
    <div class="stack">
      <div class="row-between">
        <div>
          <div class="small muted" style="font-weight:700;">${escHtml(season.title)} • Bölüm ${ep.id}/4</div>
          <div class="h2" style="margin:0;">${ep.icon} ${escHtml(ep.title)}</div>
        </div>
        <button type="button" class="btn btn-soft btn-sm" data-action="close-episode">Çık</button>
      </div>
      ${content}
    </div>
  `;
}

function renderTriviaPlay(ep, play) {
  const qIdx = play.qIdx || 0;
  const q = ep.questions[qIdx];
  const letters = ['A', 'B', 'C', 'D'];
  const picked = play.lastPick;

  return `
    <div class="card stack">
      <div class="row-between small muted">
        <span>Soru <strong>${qIdx + 1}/${ep.questions.length}</strong></span>
        <span>Her doğru +20 puan</span>
      </div>
      <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${Math.round(((qIdx + 1) / ep.questions.length) * 100)}%;"></div></div>
      <div class="h2" style="font-family:var(--font-serif);font-size:1.25rem;">${escHtml(q.q)}</div>
      <div class="choice-list">
        ${q.opts
          .map(
            (opt, idx) => `
            <button type="button" class="choice-btn ${picked === idx ? 'selected' : ''}" data-action="ep-trivia-pick" data-idx="${idx}" ${
              play.submitting ? 'disabled' : ''
            }>
              <span class="choice-letter">${letters[idx]}</span>
              <span>${escHtml(opt)}</span>
            </button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderWordPlay(ep, play) {
  const guesses = play.guesses || [];
  const draft = play.draft || '';
  const rows = [];
  for (let r = 0; r < 6; r++) {
    const item = guesses[r];
    const isCur = !item && r === guesses.length;
    const chars = item ? Array.from(item.word) : isCur ? Array.from(draft) : [];
    let tiles = '';
    for (let c = 0; c < 5; c++) {
      const ch = chars[c] || '';
      const cls = item ? item.eval[c] : ch ? 'filled' : '';
      tiles += `<div class="wd-tile ${cls}">${escHtml(ch)}</div>`;
    }
    rows.push(`<div class="wd-row">${tiles}</div>`);
  }

  const rank = { absent: 1, present: 2, correct: 3 };
  const keyStates = {};
  for (const row of guesses) {
    Array.from(row.word).forEach((ch, idx) => {
      const ev = row.eval[idx];
      if (!keyStates[ch] || rank[ev] > rank[keyStates[ch]]) keyStates[ch] = ev;
    });
  }

  const kbHtml = TR_KB_ROWS.map(
    (row) => `
    <div class="tr-kb-row">
      ${row
        .map((k) => {
          if (k === 'ENTER') return `<button type="button" class="tr-key wide" data-action="ep-word-key" data-key="ENTER">ONAY</button>`;
          if (k === 'BACK') return `<button type="button" class="tr-key wide" data-action="ep-word-key" data-key="BACK">⌫</button>`;
          return `<button type="button" class="tr-key ${keyStates[k] || ''}" data-action="ep-word-key" data-key="${k}">${k}</button>`;
        })
        .join('')}
    </div>`
  ).join('');

  return `
    <div class="card stack">
      <div class="small muted" style="text-align:center;">
        5 harfli TDK kelimesini bul! 🟩 Doğru yer • 🟨 Yanlış yer • ⬜ Yok
      </div>
      <div class="wd-layout">
        <div class="wd-grid">${rows.join('')}</div>
        <div class="tr-keyboard">${kbHtml}</div>
      </div>
    </div>
  `;
}

function renderMemoryPlay(ep, play) {
  const deck = ep.deck || [];
  const matched = new Set(play.matched || []);
  const flipped = new Set(play.flipped || []);
  const cols = 4;

  const cardsHtml = deck
    .map((emoji, idx) => {
      const isMatched = matched.has(idx);
      const isOpen = isMatched || flipped.has(idx);
      return `
        <button type="button"
          class="mem-card ${isOpen ? 'open' : ''} ${isMatched ? 'matched' : ''}"
          data-action="ep-mem-flip"
          data-idx="${idx}"
          ${isOpen || play.lockFlip ? 'disabled' : ''}>
          ${isOpen ? emoji : '?'}
        </button>`;
    })
    .join('');

  return `
    <div class="card stack">
      <div class="row-between small">
        <span>Eşleşen: <strong>${matched.size / 2}/${ep.pairs}</strong></span>
        <span>Hamle: <strong>${play.moves || 0}</strong></span>
      </div>
      <div class="mem-grid" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr));">
        ${cardsHtml}
      </div>
    </div>
  `;
}

function renderMatchPlay(ep, play) {
  const qIdx = play.qIdx || 0;
  const q = ep.questions[qIdx];
  const letters = ['A', 'B', 'C', 'D'];
  const myPick = play.curPick;
  const myGuess = play.curGuess;

  return `
    <div class="card stack">
      <div class="row-between small muted">
        <span>Soru <strong>${qIdx + 1}/${ep.questions.length}</strong></span>
        <span>İkiniz bitirince karşılıklı puanlanır</span>
      </div>
      <div class="h2" style="font-family:var(--font-serif);font-size:1.22rem;">${escHtml(q.q)}</div>

      <div class="small muted" style="font-weight:700;">1. Senin cevabın:</div>
      <div class="choice-list">
        ${q.opts
          .map(
            (opt, idx) => `
            <button type="button" class="choice-btn ${myPick === idx ? 'selected' : ''}" data-action="ep-match-pick" data-idx="${idx}">
              <span class="choice-letter">${letters[idx]}</span>
              <span>${escHtml(opt)}</span>
            </button>`
          )
          .join('')}
      </div>

      <div class="small muted" style="font-weight:700;margin-top:4px;">2. Sence sevgilin hangisini seçer?</div>
      <div class="row" style="gap:6px;">
        ${letters
          .map(
            (lt, idx) => `
            <button type="button" class="btn ${myGuess === idx ? 'btn-secondary' : 'btn-outline'}" style="flex:1;" data-action="ep-match-guess" data-idx="${idx}">${lt}</button>`
          )
          .join('')}
      </div>

      <button type="button" class="btn btn-primary btn-block" data-action="ep-match-next" ${
        myPick === null || myGuess === null || play.submitting ? 'disabled' : ''
      }>${qIdx + 1 >= ep.questions.length ? 'Cevaplarımı Gönder' : 'Sonraki Soru →'}</button>
    </div>
  `;
}

function renderMatchRevealView(state, season, ep) {
  const rows = ep.reveal
    .map(
      (r, idx) => `
      <div class="card" style="padding:12px;background:var(--surface-2);">
        <div class="small muted" style="margin-bottom:6px;"><strong>${idx + 1}.</strong> ${escHtml(r.q)}</div>
        <div class="reveal-compare" style="margin:0;">
          <div class="reveal-box p1" style="padding:10px;">
            <div class="small muted">${escHtml(playerLabel(state, 'p1'))}</div>
            <div style="font-weight:700;font-size:0.9rem;">${escHtml(r.p1Pick)}</div>
            <div class="small muted" style="margin-top:4px;">Tahmini: ${r.p1Hit ? '🎯 Bildi (+30)' : '😅 Kaçırdı'}</div>
          </div>
          <div class="reveal-box p2" style="padding:10px;">
            <div class="small muted">${escHtml(playerLabel(state, 'p2'))}</div>
            <div style="font-weight:700;font-size:0.9rem;">${escHtml(r.p2Pick)}</div>
            <div class="small muted" style="margin-top:4px;">Tahmini: ${r.p2Hit ? '🎯 Bildi (+30)' : '😅 Kaçırdı'}</div>
          </div>
        </div>
      </div>`
    )
    .join('');

  return `
    <div class="stack">
      <div class="row-between">
        <div>
          <div class="small muted">${escHtml(season.title)} • Bölüm 4 Sonucu</div>
          <div class="h2" style="margin:0;">💞 İkili Uyum Açılışı</div>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-action="close-episode">← Sezona Dön</button>
      </div>
      <div class="card row-between" style="border:1.5px solid var(--coop);">
        <span>Sen: <strong>${ep.myScore} puan</strong></span>
        <span>${escHtml(playerName(state, state.me === 'p1' ? 'p2' : 'p1'))}: <strong>${ep.otherScore} puan</strong></span>
      </div>
      <div class="stack">${rows}</div>
    </div>
  `;
}

module.exports = { renderSeasonsHub, renderEpisodeRunner };
