'use strict';

const { getGame } = require('../../shared/games');
const { escHtml, playerLabel, playerName, describePresence } = require('./helpers');

const TR_KB_ROWS = [
  ['E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Ğ', 'Ü'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ş', 'İ'],
  ['ENTER', 'Z', 'C', 'V', 'B', 'N', 'M', 'Ö', 'Ç', 'BACK']
];

function renderGameFinishedBanner(state) {
  const g = state.game;
  if (!g || !g.finished || !g.result) return '';
  const r = g.result;
  let headline = 'Oyun Tamamlandı!';
  if (r.winner === 'coop') headline = 'Harika Takım Çalışması! ✨';
  else if (r.winner === 'draw') headline = 'Dostça Beraberlik! 🤝';
  else if (r.winner === state.me) headline = 'Tebrikler, Kazandın! 🏆';
  else headline = `${playerName(state, r.winner)} Kazandı! 🎉`;

  const inTourney = state.tournament && state.tournament.active;
  const hasMoreTourney =
    inTourney && state.tournament.index + 1 < state.tournament.playlist.length;
  const bossDone =
    state.journey &&
    state.journey.stage &&
    state.journey.stage.type === 'bossDuel' &&
    state.journey.stage.phase === 'done';

  return `
    <div class="card stack" style="border:2px solid var(--coop);margin-bottom:14px;">
      <div class="section-title" style="margin:0;">${bossDone ? 'Bölüm Finali Tamamlandı!' : 'Oyun Sonucu'}</div>
      <div class="h2">${escHtml(headline)}</div>
      <div class="muted">${escHtml(r.summary)} ${
        bossDone ? '• 🏆 +100 XP & Yeni Bölüm Açıldı!' : '• Ortak Yolculuğa +20 XP eklendi!'
      }</div>
      <div class="row" style="margin-top:4px;">
        ${
          bossDone
            ? `<button type="button" class="btn btn-primary" data-action="journey-advance">🏆 Ödülü Al & Yeni Bölüme Geç →</button>`
            : inTourney
            ? `<button type="button" class="btn btn-primary" data-action="next-tourney">${
                hasMoreTourney ? 'Sıradaki Turnuva Oyunu →' : 'Turnuva Özetini Gör 🏆'
              }</button>`
            : `<button type="button" class="btn btn-primary" data-action="rematch">Tekrar Oyna</button>`
        }
        <button type="button" class="btn btn-outline" data-action="back-to-lobby">Harita & Oyunlar</button>
      </div>
    </div>
  `;
}

function isWaitingOnOther(state) {
  const g = state.game;
  if (!g || g.finished) return false;
  if (g.turn && g.turn !== state.me) return true;
  if (g.gameId === 'syncMind' && g.phase === 'answer' && g.myAnswer !== null && !g.otherAnswered) return true;
  if (g.gameId === 'knowMe' && g.phase === 'pick' && g.myChoice !== null && !g.otherReady) return true;
  if (g.gameId === 'wouldYouRather' && g.phase === 'pick' && g.myPick !== null && !g.otherReady) return true;
  if (g.gameId === 'battleship' && g.phase === 'setup' && g.myFleet && !g.enemyReady) return true;
  if (g.gameId === 'wordDuel' && g.config.mode === 'race' && g.myBoard && g.myBoard.status !== 'playing') return true;
  if (g.gameId === 'wordDuel' && g.config.mode === 'custom' && g.phase === 'setWord' && g.myRole !== 'setter') return true;
  if (g.gameId === 'wordDuel' && g.config.mode === 'custom' && g.phase === 'play' && g.myRole !== 'guesser') return true;
  return false;
}

function renderGameShell(state, mode, ui) {
  const g = state.game;
  const mod = getGame(g.gameId);
  const title = mod ? mod.meta.name : g.gameId;
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';

  const tourneyPill =
    state.tournament && state.tournament.active
      ? `<span class="badge-chip">🎲 Turnuva ${state.tournament.index + 1}/${state.tournament.playlist.length}</span>`
      : '';

  const localBanner =
    mode === 'local'
      ? `<span class="badge-chip">Aktif: ${escHtml(playerLabel(state, state.me))}</span>`
      : '';

  let presencePill = '';
  if (mode === 'online' && state.players[otherPid]) {
    const pInfo = describePresence(state.partnerPresence, state.players[otherPid].online);
    presencePill = `
      <span class="presence-pill" data-presence-game>
        <span class="presence-dot ${pInfo.cls}"></span>
        <span>${escHtml(playerName(state, otherPid))}: <span data-presence-text>${escHtml(pInfo.text)}</span></span>
      </span>`;
  }

  const howTo = mod && mod.meta && mod.meta.howToPlay;
  const rulesBtn = howTo
    ? `<button type="button" class="btn btn-soft btn-sm" data-action="toggle-rules">${
        ui.rulesOpen ? 'Kuralları Gizle' : '? Nasıl Oynanır'
      }</button>`
    : '';

  const rulesCard =
    howTo && ui.rulesOpen && !g.finished
      ? `
      <div class="rules-box">
        <div class="row-between" style="margin-bottom:6px;">
          <div class="section-title" style="margin:0;">📖 ${escHtml(title)} — Nasıl Oynanır?</div>
          <button type="button" class="btn btn-outline btn-sm" data-action="dismiss-rules">Anladım, Gizle</button>
        </div>
        <div class="rules-goal">🎯 Amaç: ${escHtml(howTo.goal)}</div>
        <ol class="rules-steps">
          ${howTo.steps.map((s) => `<li>${escHtml(s)}</li>`).join('')}
        </ol>
      </div>`
      : '';

  let handoffBanner = '';
  if (!g.finished && isWaitingOnOther(state)) {
    if (mode === 'local') {
      handoffBanner = `
        <div class="card row-between" style="background:var(--coop-soft);border-color:var(--coop);padding:12px 14px;">
          <span class="small"><strong>Hamlen tamam!</strong> Şimdi sıra ${escHtml(playerName(state, otherPid))}’de.</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="toggle-local-player">${escHtml(playerName(state, otherPid))}’e Geç →</button>
        </div>`;
    } else if (mode === 'link') {
      handoffBanner = `
        <div class="card row-between" style="background:var(--coop-soft);border-color:var(--coop);padding:12px 14px;">
          <span class="small"><strong>Hamlen kaydedildi!</strong> Sırayı ${escHtml(playerName(state, otherPid))}’e yolla.</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-share-modal">Sırayı Kodla Gönder →</button>
        </div>`;
    }
  }

  let body = '';
  switch (g.gameId) {
    case 'syncMind':
      body = renderSyncMind(state, g, ui);
      break;
    case 'knowMe':
      body = renderKnowMe(state, g);
      break;
    case 'wouldYouRather':
      body = renderWouldYouRather(state, g, ui);
      break;
    case 'secretWord':
      body = renderSecretWord(state, g, ui);
      break;
    case 'wordDuel':
      body = renderWordDuel(state, g, ui);
      break;
    case 'drawGuess':
      body = renderDrawGuess(state, g, ui);
      break;
    case 'connectFour':
      body = renderConnectFour(state, g);
      break;
    case 'superXox':
      body = renderSuperXox(state, g);
      break;
    case 'battleship':
      body = renderBattleship(state, g, ui);
      break;
    case 'dotsBoxes':
      body = renderDotsBoxes(state, g);
      break;
    default:
      body = '<div class="card">Bilinmeyen oyun.</div>';
  }

  return `
    <div class="stack">
      <div class="game-header">
        <div>
          <div class="h2" style="margin:0;">${escHtml(title)}</div>
        </div>
        <div class="row" style="gap:6px;">
          ${presencePill}
          ${tourneyPill}
          ${localBanner}
          ${rulesBtn}
        </div>
      </div>
      ${rulesCard}
      ${renderGameFinishedBanner(state)}
      ${handoffBanner}
      ${body}
    </div>
  `;
}

// 1. AYNI KAFADA MIYIZ?
function renderSyncMind(state, g, ui) {
  const roundLabel = `Tur ${g.roundIndex + 1} / ${g.totalRounds}`;
  const headerBar = `
    <div class="turn-banner coop">
      <span>${roundLabel} • Seri: ${g.streak} 🔥</span>
      <span>Uyum: ${g.coopScore} puan</span>
    </div>
  `;

  if (g.finished) {
    const rows = g.history
      .map(
        (h, i) => `
        <div style="padding:10px 0;border-bottom:1px solid var(--border);">
          <div class="small muted">${i + 1}. ${escHtml(h.q)}</div>
          <div class="row-between small" style="margin-top:4px;">
            <span>${escHtml(playerName(state, 'p1'))}: <strong>${escHtml(h.p1)}</strong></span>
            <span>${escHtml(playerName(state, 'p2'))}: <strong>${escHtml(h.p2)}</strong></span>
            <span>${h.matchLevel === 'exact' ? '✨ +20' : h.matchLevel === 'close' ? '👍 +10' : '😄 0'}</span>
          </div>
        </div>`
      )
      .join('');
    return `<div class="card">${headerBar}<div class="h3">Tur Geçmişi</div>${rows}</div>`;
  }

  const p = g.prompt;
  if (g.phase === 'answer') {
    const answered = g.myAnswer !== null;
    let controls = '';
    if (g.config.style === 'options') {
      const letters = ['A', 'B', 'C', 'D'];
      controls = `
        <div class="choice-list">
          ${p.opts
            .map((opt, idx) => {
              const isMine = g.myAnswer === opt;
              return `
                <button type="button" class="choice-btn ${isMine ? 'selected' : ''}" data-action="sync-answer-opt" data-idx="${idx}" ${
                answered ? 'disabled' : ''
              }>
                  <span class="choice-letter">${letters[idx]}</span>
                  <span>${escHtml(opt)}</span>
                </button>`;
            })
            .join('')}
        </div>`;
    } else {
      controls = answered
        ? `<div class="card" style="background:var(--p1-soft);border-color:var(--p1);">
             <div class="small muted">Senin cevabın kilitlendi:</div>
             <div class="h3" style="margin-top:4px;">${escHtml(g.myAnswer)}</div>
           </div>`
        : `<form class="stack" data-form="sync-free-form">
             <input class="input" type="text" maxlength="60" placeholder="Aklına ilk geleni yaz..." value="${escHtml(
               ui.drafts.syncFree || ''
             )}" data-draft="syncFree" data-keep-focus="syncFree" />
             <button type="submit" class="btn btn-primary btn-block">Cevabı Kilitle</button>
           </form>`;
    }

    return `
      <div class="card stack">
        ${headerBar}
        <div class="h2" style="font-family:var(--font-serif);font-size:1.35rem;">${escHtml(p.q)}</div>
        ${controls}
        <div class="small muted" style="text-align:center;">
          ${
            answered
              ? g.otherAnswered
                ? 'İkiniz de hazırsınız...'
                : 'Sevgilinin cevabı bekleniyor...'
              : g.otherAnswered
              ? 'Sevgilin cevabını seçti, sıra sende!'
              : 'İkiniz de gizlice seçin, aynı anda açılacak.'
          }
        </div>
      </div>
    `;
  }

  if (g.phase === 'judge') {
    const myVote = g.judgeVotes[state.me];
    return `
      <div class="card stack">
        ${headerBar}
        <div class="h3">${escHtml(p.q)}</div>
        <div class="reveal-compare">
          <div class="reveal-box p1">
            <div class="small muted">${escHtml(playerLabel(state, 'p1'))}</div>
            <div class="h3" style="margin-top:4px;">${escHtml(g.answers.p1)}</div>
          </div>
          <div class="reveal-box p2">
            <div class="small muted">${escHtml(playerLabel(state, 'p2'))}</div>
            <div class="h3" style="margin-top:4px;">${escHtml(g.answers.p2)}</div>
          </div>
        </div>
        <div class="small muted" style="text-align:center;">İkiniz de oylayın: Cevaplarınız ne kadar uyuştu?</div>
        <div class="row" style="justify-content:center;">
          <button type="button" class="btn ${myVote === 'exact' ? 'btn-primary' : 'btn-outline'} btn-sm" data-action="sync-judge" data-vote="exact">Aynı Kafadayız (+20)</button>
          <button type="button" class="btn ${myVote === 'close' ? 'btn-secondary' : 'btn-outline'} btn-sm" data-action="sync-judge" data-vote="close">Yaklaştık (+10)</button>
          <button type="button" class="btn ${myVote === 'diff' ? 'btn-soft' : 'btn-outline'} btn-sm" data-action="sync-judge" data-vote="diff">Alakası Yok 😄</button>
        </div>
      </div>
    `;
  }

  // Reveal
  const last = g.history[g.history.length - 1];
  const verdict =
    last && last.matchLevel === 'exact'
      ? '✨ TAM TELEPATİ! (+20 puan)'
      : last && last.matchLevel === 'close'
      ? '👍 ÇOK YAKLAŞTINIZ! (+10 puan)'
      : '😄 Farklı telden, güzel sohbet konusu!';

  return `
    <div class="card stack">
      ${headerBar}
      <div class="h3">${escHtml(p.q)}</div>
      <div class="reveal-compare">
        <div class="reveal-box p1">
          <div class="small muted">${escHtml(playerLabel(state, 'p1'))}</div>
          <div class="h3" style="margin-top:4px;">${escHtml(g.answers.p1)}</div>
        </div>
        <div class="reveal-box p2">
          <div class="small muted">${escHtml(playerLabel(state, 'p2'))}</div>
          <div class="h3" style="margin-top:4px;">${escHtml(g.answers.p2)}</div>
        </div>
      </div>
      <div style="text-align:center;font-weight:800;font-size:1.05rem;">${verdict}</div>
      <button type="button" class="btn btn-primary btn-block" data-action="game-next">
        ${g.roundIndex + 1 >= g.totalRounds ? 'Final Sonucunu Gör' : 'Sıradaki Soru →'}
      </button>
    </div>
  `;
}

// 2. BENİ NE KADAR TANIYORSUN?
function renderKnowMe(state, g) {
  const subjectLabel = playerLabel(state, g.subject);
  const guesserLabel = playerLabel(state, g.guesser);
  const scoreBar = `
    <div class="turn-banner ${g.myRole === 'subject' ? 'my-turn' : 'p2-turn'}">
      <span>Tur ${g.roundIndex + 1}/${g.totalRounds}</span>
      <span>${escHtml(playerName(state, 'p1'))}: ${g.scores.p1} • ${escHtml(playerName(state, 'p2'))}: ${g.scores.p2}</span>
    </div>
  `;

  if (g.finished) {
    const rows = g.history
      .map(
        (h, i) => `
        <div style="padding:8px 0;border-bottom:1px solid var(--border);" class="small">
          <div class="muted">${i + 1}. (${escHtml(playerName(state, h.subject))}) ${escHtml(h.q)}</div>
          <div style="margin-top:3px;">Gerçek: <strong>${escHtml(h.subjectText)}</strong> • Tahmin: <strong>${escHtml(
          h.guesserText
        )}</strong> ${h.correct ? '✅' : '❌'}</div>
        </div>`
      )
      .join('');
    return `<div class="card">${scoreBar}<div class="h3">Soru Özeti</div>${rows}</div>`;
  }

  const q = g.question;
  const letters = ['A', 'B', 'C', 'D'];
  const rolePrompt =
    g.myRole === 'subject'
      ? `Bu soru SENİN hakkında! Kendin için doğru cevabı gizlice seç.`
      : `Sence ${playerName(state, g.subject)} hangisini seçer? Tahmin et!`;

  if (g.phase === 'pick') {
    const picked = g.myChoice !== null;
    return `
      <div class="card stack">
        ${scoreBar}
        <div class="small muted" style="font-weight:700;">${escHtml(rolePrompt)}</div>
        <div class="h2" style="font-family:var(--font-serif);font-size:1.3rem;">${escHtml(q.q)}</div>
        <div class="choice-list">
          ${q.opts
            .map(
              (opt, idx) => `
              <button type="button" class="choice-btn ${g.myChoice === idx ? 'selected' : ''}" data-action="knowme-pick" data-idx="${idx}" ${
                picked ? 'disabled' : ''
              }>
                <span class="choice-letter">${letters[idx]}</span>
                <span>${escHtml(opt)}</span>
              </button>`
            )
            .join('')}
        </div>
        <div class="small muted" style="text-align:center;">
          ${
            picked
              ? 'Seçimin kilitlendi, diğer oyuncunun seçimi bekleniyor...'
              : g.otherReady
              ? 'Diğer oyuncu seçti, sıra sende!'
              : 'İkiniz de gizlice işaretleyin.'
          }
        </div>
      </div>
    `;
  }

  const hit = g.subjectChoice === g.guesserChoice;
  return `
    <div class="card stack">
      ${scoreBar}
      <div class="h3">${escHtml(q.q)}</div>
      <div class="reveal-compare">
        <div class="reveal-box p1">
          <div class="small muted">${escHtml(subjectLabel)} (Gerçek Cevap)</div>
          <div class="h3" style="margin-top:4px;">${escHtml(q.opts[g.subjectChoice])}</div>
        </div>
        <div class="reveal-box p2">
          <div class="small muted">${escHtml(guesserLabel)} (Tahmini)</div>
          <div class="h3" style="margin-top:4px;">${escHtml(q.opts[g.guesserChoice])}</div>
        </div>
      </div>
      <div style="text-align:center;font-weight:800;font-size:1.05rem;">
        ${hit ? '🎯 TAM İSABET! Çok iyi tanıyorsun!' : '🤭 Az farkla kaçtı! Şimdi konuşma zamanı.'}
      </div>
      <button type="button" class="btn btn-primary btn-block" data-action="game-next">
        ${g.roundIndex + 1 >= g.totalRounds ? 'Sonucu Gör' : 'Rol Değiştir & Devam Et →'}
      </button>
    </div>
  `;
}

// 3. HANGİSİNİ SEÇERSİN?
function renderWouldYouRather(state, g, ui) {
  const bar = `
    <div class="turn-banner coop">
      <span>İkilem ${g.roundIndex + 1}/${g.totalRounds}</span>
      <span>Ortak Karar: ${g.sameCount}</span>
    </div>
  `;

  if (g.finished) {
    const rows = g.history
      .map(
        (h, i) => `
        <div style="padding:8px 0;border-bottom:1px solid var(--border);" class="small">
          <div><strong>${i + 1}.</strong> A: ${escHtml(h.a)} <em>vs</em> B: ${escHtml(h.b)}</div>
          <div class="muted" style="margin-top:3px;">${escHtml(playerName(state, 'p1'))}: ${h.p1.toUpperCase()} • ${escHtml(
          playerName(state, 'p2')
        )}: ${h.p2.toUpperCase()} ${h.same ? '💞 Aynı!' : ''}</div>
        </div>`
      )
      .join('');
    return `<div class="card">${bar}<div class="h3">Tüm İkilemler</div>${rows}</div>`;
  }

  const d = g.dilemma;
  if (g.phase === 'pick') {
    const submitted = g.myPick !== null;
    const isDouble = g.config.mode === 'double';
    const draftPick = submitted ? g.myPick : ui.wyrDraft.pick;
    const draftGuess = submitted ? g.myGuess : ui.wyrDraft.guess;

    return `
      <div class="card stack">
        ${bar}
        <div class="small muted" style="font-weight:700;">1. Sen hangisini seçersin?</div>
        <div class="choice-list">
          <button type="button" class="choice-btn ${draftPick === 'a' ? 'selected' : ''}" data-action="wyr-pick" data-val="a" ${
      submitted ? 'disabled' : ''
    }>
            <span class="choice-letter">A</span>
            <span>${escHtml(d.a)}</span>
          </button>
          <button type="button" class="choice-btn ${draftPick === 'b' ? 'selected' : ''}" data-action="wyr-pick" data-val="b" ${
      submitted ? 'disabled' : ''
    }>
            <span class="choice-letter">B</span>
            <span>${escHtml(d.b)}</span>
          </button>
        </div>

        ${
          isDouble
            ? `
          <div class="divider" style="margin:6px 0;"></div>
          <div class="small muted" style="font-weight:700;">2. Sence sevgilin hangisini seçer?</div>
          <div class="row">
            <button type="button" class="btn ${draftGuess === 'a' ? 'btn-secondary' : 'btn-outline'}" style="flex:1;" data-action="wyr-guess" data-val="a" ${
              submitted ? 'disabled' : ''
            }>A’yı seçer</button>
            <button type="button" class="btn ${draftGuess === 'b' ? 'btn-secondary' : 'btn-outline'}" style="flex:1;" data-action="wyr-guess" data-val="b" ${
              submitted ? 'disabled' : ''
            }>B’yi seçer</button>
          </div>
          ${
            !submitted
              ? `<button type="button" class="btn btn-primary btn-block" data-action="wyr-submit" ${
                  draftPick && draftGuess ? '' : 'disabled'
                }>Seçimimi Kilitle</button>`
              : ''
          }
        `
            : ''
        }

        <div class="small muted" style="text-align:center;">
          ${
            submitted
              ? 'Kilitlendi! Sevgilinin seçimi bekleniyor...'
              : g.otherReady
              ? 'Sevgilin seçimini yaptı, sıra sende!'
              : 'İkiniz de gizlice seçince aynı anda açılır.'
          }
        </div>
      </div>
    `;
  }

  const same = g.picks.p1 === g.picks.p2;
  const p1Text = g.picks.p1 === 'a' ? d.a : d.b;
  const p2Text = g.picks.p2 === 'a' ? d.a : d.b;
  const last = g.history[g.history.length - 1];

  return `
    <div class="card stack">
      ${bar}
      <div style="text-align:center;font-weight:800;font-size:1.05rem;">
        ${same ? '💞 AYNI ŞEYİ SEÇTİNİZ!' : '⚖️ İki Farklı Görüş!'}
      </div>
      <div class="reveal-compare">
        <div class="reveal-box p1">
          <div class="small muted">${escHtml(playerLabel(state, 'p1'))} (${g.picks.p1.toUpperCase()})</div>
          <div style="font-weight:700;margin-top:4px;">${escHtml(p1Text)}</div>
          ${
            g.config.mode === 'double' && last
              ? `<div class="small muted" style="margin-top:6px;">Tahmini: ${last.p1Hit ? '🎯 Bildi' : '😅 Bilemedi'}</div>`
              : ''
          }
        </div>
        <div class="reveal-box p2">
          <div class="small muted">${escHtml(playerLabel(state, 'p2'))} (${g.picks.p2.toUpperCase()})</div>
          <div style="font-weight:700;margin-top:4px;">${escHtml(p2Text)}</div>
          ${
            g.config.mode === 'double' && last
              ? `<div class="small muted" style="margin-top:6px;">Tahmini: ${last.p2Hit ? '🎯 Bildi' : '😅 Bilemedi'}</div>`
              : ''
          }
        </div>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-action="game-next">
        ${g.roundIndex + 1 >= g.totalRounds ? 'Sonucu Gör' : 'Sıradaki İkilem →'}
      </button>
    </div>
  `;
}

// 4. GİZLİ KELİME (TABU / İPUCU)
function renderSecretWord(state, g, ui) {
  const bar = `
    <div class="turn-banner ${g.myRole === 'giver' ? 'my-turn' : 'p2-turn'}">
      <span>Kelime ${g.roundIndex + 1}/${g.totalRounds} • ${g.myRole === 'giver' ? 'Anlatıcı Sensin' : 'Tahminci Sensin'}</span>
      <span>Puan: ${g.coopScore}</span>
    </div>
  `;

  if (g.finished) {
    return `<div class="card">${bar}<div class="muted">Toplam ${g.solvedCount} kelime bildiniz!</div></div>`;
  }

  const cluesHtml = g.clues.length
    ? g.clues.map((c, i) => `<div class="clue-bubble"><strong>İpucu ${i + 1}:</strong> ${escHtml(c)}</div>`).join('')
    : '<div class="muted small">Henüz ipucu yazılmadı.</div>';

  const guessesHtml = g.guesses.length
    ? g.guesses
        .map(
          (gs) =>
            `<div class="clue-bubble ${gs.hit ? 'hit' : ''}">${gs.hit ? '🎉 ' : '❌ '}${escHtml(gs.text)}</div>`
        )
        .join('')
    : '<div class="muted small">Henüz tahmin yok.</div>';

  if (g.phase === 'roundEnd') {
    const msg =
      g.roundOutcome === 'solved'
        ? '🎉 Harika! Kelimeyi yakaladınız!'
        : g.roundOutcome === 'outOfTries'
        ? '😅 Tahmin hakkı doldu.'
        : '⏭️ Bu kelime pas geçildi.';
    return `
      <div class="card stack">
        ${bar}
        <div style="text-align:center;">
          <div class="small muted">Gizli Kelime</div>
          <div class="h1" style="margin:4px 0;">${escHtml(g.word)}</div>
          <div style="font-weight:700;">${msg}</div>
        </div>
        <button type="button" class="btn btn-primary btn-block" data-action="game-next">
          ${g.roundIndex + 1 >= g.totalRounds ? 'Final Sonucu' : 'Rol Değiş & Sıradaki Kelime →'}
        </button>
      </div>
    `;
  }

  const topSecretCard =
    g.myRole === 'giver'
      ? `
      <div class="card" style="background:var(--p1-soft);border-color:var(--p1);text-align:center;">
        <div class="small muted">Anlatacağın Gizli Kelime</div>
        <div class="h1" style="margin:4px 0;">${escHtml(g.word)}</div>
        ${
          g.taboo.length
            ? `<div class="small muted">Bu kelimeleri kullanmadan anlat:</div>
               <div class="taboo-list" style="justify-content:center;">
                 ${g.taboo.map((t) => `<span class="taboo-word">${escHtml(t)}</span>`).join('')}
               </div>`
            : '<div class="small muted">Rahat mod: kelimenin kendisini söylemeden istediğin ipucunu yaz!</div>'
        }
      </div>`
      : `
      <div class="card" style="background:var(--p2-soft);border-color:var(--p2);text-align:center;">
        <div class="small muted">Gizli Kelime (${g.wordLength} karakter)</div>
        <div class="word-mask" style="margin:8px 0;">${escHtml(g.wordMask)}</div>
        <div class="small muted">Kalan tahmin hakkı: <strong>${g.maxGuesses - g.guesses.length} / ${g.maxGuesses}</strong></div>
      </div>`;

  const actionForm =
    g.myRole === 'giver'
      ? `
      <form class="row" data-form="sw-clue-form" style="flex-wrap:nowrap;">
        <input class="input" style="flex:1;" type="text" maxlength="70" placeholder="Kısa bir ipucu yaz..." value="${escHtml(
          ui.drafts.swClue || ''
        )}" data-draft="swClue" data-keep-focus="swClue" />
        <button type="submit" class="btn btn-primary btn-sm">Gönder</button>
      </form>`
      : `
      <form class="row" data-form="sw-guess-form" style="flex-wrap:nowrap;">
        <input class="input" style="flex:1;" type="text" maxlength="50" placeholder="Tahminini yaz..." value="${escHtml(
          ui.drafts.swGuess || ''
        )}" data-draft="swGuess" data-keep-focus="swGuess" />
        <button type="submit" class="btn btn-secondary btn-sm">Tahmin Et</button>
      </form>`;

  return `
    <div class="card stack">
      ${bar}
      ${topSecretCard}
      ${actionForm}
      <div class="mode-grid two-col">
        <div>
          <div class="section-title">İpuçları (${g.clues.length}/6)</div>
          <div class="clue-feed">${cluesHtml}</div>
        </div>
        <div>
          <div class="section-title">Tahminler (${g.guesses.length}/${g.maxGuesses})</div>
          <div class="clue-feed">${guessesHtml}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <button type="button" class="btn btn-soft btn-sm" data-action="sw-pass">Bu Kelimeyi Pas Geç</button>
      </div>
    </div>
  `;
}

// 5. KELİME DÜELLOSU (5 HARFLİ TÜRKÇE)
function renderWordGrid(guesses, maxTries, activeDraft) {
  const rows = [];
  for (let r = 0; r < maxTries; r++) {
    const item = guesses[r];
    const isCurrent = !item && r === guesses.length;
    const letters = item
      ? Array.from(item.word)
      : isCurrent
      ? Array.from(activeDraft || '')
      : [];

    let tiles = '';
    for (let c = 0; c < 5; c++) {
      const ch = letters[c] || '';
      let cls = '';
      if (item) cls = item.eval[c];
      else if (ch) cls = 'filled';
      tiles += `<div class="wd-tile ${cls}">${escHtml(ch)}</div>`;
    }
    rows.push(`<div class="wd-row">${tiles}</div>`);
  }
  return `<div class="wd-grid">${rows.join('')}</div>`;
}

function renderTurkishKeyboard(guesses) {
  const rank = { absent: 1, present: 2, correct: 3 };
  const keyStates = {};
  for (const row of guesses || []) {
    const chars = Array.from(row.word);
    chars.forEach((ch, idx) => {
      const ev = row.eval[idx];
      if (!keyStates[ch] || rank[ev] > rank[keyStates[ch]]) {
        keyStates[ch] = ev;
      }
    });
  }

  return `
    <div class="tr-keyboard">
      ${TR_KB_ROWS.map(
        (row) => `
        <div class="tr-kb-row">
          ${row
            .map((k) => {
              if (k === 'ENTER') {
                return `<button type="button" class="tr-key wide" data-action="wd-key" data-key="ENTER" aria-label="Gönder">ONAY</button>`;
              }
              if (k === 'BACK') {
                return `<button type="button" class="tr-key wide" data-action="wd-key" data-key="BACK">⌫</button>`;
              }
              const st = keyStates[k] || '';
              return `<button type="button" class="tr-key ${st}" data-action="wd-key" data-key="${k}">${k}</button>`;
            })
            .join('')}
        </div>`
      ).join('')}
    </div>
  `;
}

function renderWordDuel(state, g, ui) {
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';

  if (g.config.mode === 'race') {
    const myBoard = g.myBoard;
    const canType = !g.finished && myBoard.status === 'playing';
    const otherRowsHtml = Array.from({ length: g.maxTries }, (_, r) => {
      const row = g.otherProgress.rows[r];
      return `<div class="wd-mini-row">${Array.from({ length: 5 }, (_, c) => {
        const ev = row ? row.eval[c] : '';
        return `<div class="wd-mini-cell ${ev}"></div>`;
      }).join('')}</div>`;
    }).join('');

    return `
      <div class="card stack">
        <div class="turn-banner coop">
          <span>Aynı 5 Harfli Kelime Yarışı</span>
          <span>${myBoard.status === 'won' ? '🎉 Bildin!' : myBoard.status === 'lost' ? `Kelime: ${g.target}` : `Deneme ${myBoard.guesses.length}/6`}</span>
        </div>
        <div class="wd-layout">
          <div class="row" style="justify-content:center;align-items:flex-start;gap:18px;width:100%;">
            ${renderWordGrid(myBoard.guesses, g.maxTries, canType ? ui.wordDraft : '')}
            <div style="text-align:center;">
              <div class="small muted" style="margin-bottom:6px;">${escHtml(playerLabel(state, otherPid))}</div>
              <div class="wd-mini-grid">${otherRowsHtml}</div>
              <div class="small muted" style="margin-top:6px;">
                ${
                  g.otherProgress.status === 'won'
                    ? '✅ Çözdü!'
                    : g.otherProgress.status === 'lost'
                    ? '❌ Bitirdi'
                    : 'Düşünüyor...'
                }
              </div>
            </div>
          </div>
          ${canType ? renderTurkishKeyboard(myBoard.guesses) : ''}
          ${
            !canType && !g.finished
              ? `<div class="muted small">Kelime: <strong>${escHtml(g.target)}</strong> — ${escHtml(
                  playerName(state, otherPid)
                )} bitirince sonuç açıklanacak.</div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  // Custom: Sen Seç, O Bulsun
  if (g.phase === 'setWord') {
    if (g.myRole === 'setter') {
      return `
        <div class="card stack">
          <div class="turn-banner my-turn">
            <span>Tur ${g.round}/2 • Gizli Kelimeyi Sen Seç</span>
            <span>5 Harfli Türkçe</span>
          </div>
          <p class="muted small" style="margin:0;">Sevgilinin 6 denemede bulması için 5 harfli bir Türkçe kelime belirle (istersen kendi aranızdaki özel bir kelime de olabilir!).</p>
          <form class="stack" data-form="wd-set-form">
            <input class="input code-input" type="text" maxlength="5" placeholder="SEVGİ" value="${escHtml(
              ui.drafts.wdCustomWord || ''
            )}" data-draft="wdCustomWord" data-keep-focus="wdCustomWord" />
            <input class="input" type="text" maxlength="40" placeholder="İsteğe bağlı küçük bir ipucu..." value="${escHtml(
              ui.drafts.wdCustomHint || ''
            )}" data-draft="wdCustomHint" data-keep-focus="wdCustomHint" />
            <div class="row">
              <button type="submit" class="btn btn-primary" style="flex:1;">Kelimeyi Kilitle</button>
              <button type="button" class="btn btn-outline" data-action="wd-set-random">Rastgele Seç</button>
            </div>
          </form>
        </div>
      `;
    }
    return `
      <div class="card stack" style="text-align:center;padding:30px 18px;">
        <div style="font-size:2rem;">🔤</div>
        <div class="h2">${escHtml(playerLabel(state, g.setter))} senin için 5 harfli gizli bir kelime seçiyor...</div>
        <div class="muted small">Seçtiği anda tahta otomatik açılacak.</div>
      </div>
    `;
  }

  const canGuess = g.phase === 'play' && g.myRole === 'guesser' && !g.finished;
  return `
    <div class="card stack">
      <div class="turn-banner ${canGuess ? 'my-turn' : 'p2-turn'}">
        <span>Tur ${g.round}/2 • ${g.myRole === 'guesser' ? 'Tahmin Sırası Sende' : 'Canlı İzliyorsun'}</span>
        <span>${g.target ? `Kelime: ${g.target}` : '5 Harfli Gizli Kelime'}</span>
      </div>
      ${g.hint ? `<div class="clue-bubble">💡 <strong>İpucu:</strong> ${escHtml(g.hint)}</div>` : ''}
      <div class="wd-layout">
        ${renderWordGrid(g.guesses, g.maxTries, canGuess ? ui.wordDraft : '')}
        ${canGuess ? renderTurkishKeyboard(g.guesses) : ''}
      </div>
      ${
        g.phase === 'roundEnd' && !g.finished
          ? `<button type="button" class="btn btn-primary btn-block" data-action="game-next">
               ${g.round === 1 ? 'Roller Değişsin (2. Tur) →' : 'Sonucu Gör'}
             </button>`
          : ''
      }
    </div>
  `;
}

// 6. ÇİZ & TAHMİN ET (ULTRA HAFİF VEKTÖR TUVAL)
function renderDrawGuess(state, g, ui) {
  const isDrawer = g.myRole === 'drawer';
  const bar = `
    <div class="turn-banner ${isDrawer ? 'my-turn' : 'p2-turn'}">
      <span>Çizim ${g.roundIndex + 1}/${g.totalRounds} • ${isDrawer ? 'Çizen Sensin 🎨' : 'Tahmin Eden Sensin'}</span>
      <span>Puan: ${g.coopScore}</span>
    </div>
  `;

  if (g.finished) {
    return `<div class="card">${bar}<div class="muted">${g.solvedCount}/${g.totalRounds} çizimi birlikte bildiniz!</div></div>`;
  }

  const wordCount = (g.maskedWord || '').trim().split(/\s+/).filter(Boolean).length;
  const wordHintMeta = wordCount > 1 ? ` (${wordCount} kelime)` : '';
  const promptStrip = isDrawer
    ? `<div style="text-align:center;margin-bottom:8px;">
         <div class="small muted">Çizeceğin Kelime</div>
         <div class="h2" style="color:var(--p1);margin:0;">${escHtml(g.word)}</div>
       </div>`
    : `<div style="text-align:center;margin-bottom:8px;">
         <div class="small muted">${g.phase === 'roundEnd' ? 'Doğru Kelime' : `Çizileni Tahmin Et${wordHintMeta}`}</div>
         <div class="word-mask">${escHtml(g.phase === 'roundEnd' ? g.word : g.maskedWord)}</div>
       </div>`;

  const drawerTools =
    isDrawer && g.phase === 'draw'
      ? `
      <div class="draw-tools">
        <div class="row" style="gap:6px;">
          ${g.palette
            .map(
              (col, idx) =>
                `<button type="button" class="swatch ${ui.drawColor === idx ? 'active' : ''}" style="background:${col};" data-action="draw-color" data-idx="${idx}" aria-label="Renk ${idx}"></button>`
            )
            .join('')}
        </div>
        <div class="row" style="gap:6px;">
          ${[
            [2, 'İnce'],
            [5, 'Orta'],
            [10, 'Kalın']
          ]
            .map(
              ([w, lbl]) =>
                `<button type="button" class="btn btn-sm ${ui.drawWidth === w ? 'btn-primary' : 'btn-soft'}" data-action="draw-width" data-w="${w}">${lbl}</button>`
            )
            .join('')}
        </div>
        <div class="row" style="gap:6px;">
          <button type="button" class="btn btn-soft btn-sm" data-action="draw-undo">Geri Al</button>
          <button type="button" class="btn btn-soft btn-sm" data-action="draw-clear">Temizle</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="draw-hint">Harf Aç</button>
          <button type="button" class="btn btn-soft btn-sm" data-action="draw-pass">Pas</button>
        </div>
      </div>`
      : '';

  const guesserForm =
    !isDrawer && g.phase === 'draw'
      ? `
      <form class="row" data-form="draw-guess-form" style="flex-wrap:nowrap;margin-top:10px;">
        <input class="input" style="flex:1;" type="text" maxlength="50" placeholder="Ne çiziyor? Tahminini yaz..." value="${escHtml(
          ui.drafts.drawGuess || ''
        )}" data-draft="drawGuess" data-keep-focus="drawGuess" />
        <button type="submit" class="btn btn-secondary btn-sm">Tahmin Et</button>
        <button type="button" class="btn btn-soft btn-sm" data-action="draw-pass">Pas</button>
      </form>`
      : '';

  const guessFeed = g.guesses.length
    ? `<div class="clue-feed" style="margin-top:10px;">
         ${g.guesses
           .slice(-6)
           .map(
             (gs) =>
               `<div class="clue-bubble ${gs.hit ? 'hit' : ''}">${gs.hit ? '🎉 ' : ''}${escHtml(gs.text)}</div>`
           )
           .join('')}
       </div>`
    : '';

  const roundEndAction =
    g.phase === 'roundEnd'
      ? `<div class="stack" style="margin-top:12px;">
           <div style="text-align:center;font-weight:800;">
             ${g.roundOutcome === 'solved' ? '🎨 Süper çizim, tam isabet!' : `Kelime: ${escHtml(g.word)}`}
           </div>
           <button type="button" class="btn btn-primary btn-block" data-action="game-next">
             ${g.roundIndex + 1 >= g.totalRounds ? 'Final Sonucu' : 'Roller Değişsin & Devam Et →'}
           </button>
         </div>`
      : '';

  return `
    <div class="card">
      ${bar}
      ${promptStrip}
      <div class="draw-stage">
        <canvas id="draw-canvas" class="draw-canvas ${isDrawer && g.phase === 'draw' ? '' : 'readonly'}" width="320" height="220"></canvas>
        ${drawerTools}
        ${guesserForm}
        ${guessFeed}
        ${roundEndAction}
      </div>
    </div>
  `;
}

// 7. DÖRTLÜ SIRA (CONNECT 4)
function renderConnectFour(state, g) {
  const myTurn = !g.finished && g.turn === state.me;
  const winSet = new Set((g.winCells || []).map(([r, c]) => `${r},${c}`));

  let cellsHtml = '';
  for (let r = 0; r < g.config.rows; r++) {
    for (let c = 0; c < g.config.cols; c++) {
      const val = g.board[r][c];
      const isLast = g.lastMove && g.lastMove.r === r && g.lastMove.c === c;
      const isWin = winSet.has(`${r},${c}`);
      const cls =
        val === 'p1'
          ? 'p1'
          : val === 'p2'
          ? 'p2'
          : val === 'X'
          ? 'blocked'
          : '';
      cellsHtml += `
        <button type="button"
          class="c4-cell ${cls} ${isLast ? 'last' : ''} ${isWin ? 'win' : ''} ${myTurn ? 'clickable' : ''}"
          data-action="c4-drop"
          data-col="${c}"
          ${!myTurn ? 'disabled' : ''}
          aria-label="Sütun ${c + 1}">
          ${val === 'X' ? '▪' : ''}
        </button>`;
    }
  }

  return `
    <div class="card stack">
      <div class="turn-banner ${myTurn ? 'my-turn' : 'p2-turn'}">
        <span>${
          g.finished
            ? 'Oyun Bitti'
            : myTurn
            ? 'Sıra Sende — Bir sütuna dokun!'
            : `Sıra ${playerName(state, g.turn)}’de...`
        }</span>
        <span>🔴 ${escHtml(playerName(state, 'p1'))} • 🟡 ${escHtml(playerName(state, 'p2'))}</span>
      </div>
      <div class="c4-wrap">
        <div class="c4-board" style="grid-template-columns:repeat(${g.config.cols}, 1fr);">
          ${cellsHtml}
        </div>
      </div>
    </div>
  `;
}

// 8. SÜPER XOX (3x3, 5x5, ULTIMATE 9x9)
function renderSuperXox(state, g) {
  const myTurn = !g.finished && g.turn === state.me;
  const sym = (p) => (p === 'p1' ? 'X' : p === 'p2' ? 'O' : '');

  if (g.config.variant === 'ultimate') {
    const macroWinSet = new Set(g.winLine || []);
    const boardsHtml = g.boards
      .map((mini, bIdx) => {
        const winner = g.macro[bIdx];
        const isTarget = !g.finished && winner === null && (g.activeBoard === null || g.activeBoard === bIdx);
        const miniCls = [
          'uxox-mini',
          isTarget && myTurn ? 'active-target' : '',
          winner === 'p1' ? 'won-p1' : winner === 'p2' ? 'won-p2' : winner === 'D' ? 'won-draw' : '',
          macroWinSet.has(bIdx) ? 'win' : ''
        ].join(' ');

        const cellsHtml = mini
          .map((val, cIdx) => {
            const isLast = g.lastMove && g.lastMove.board === bIdx && g.lastMove.cell === cIdx;
            const disabled = !myTurn || !isTarget || val !== null;
            return `<button type="button" class="uxox-mini-cell ${val || ''} ${isLast ? 'last' : ''}" data-action="uxox-mark" data-board="${bIdx}" data-cell="${cIdx}" ${
              disabled ? 'disabled' : ''
            }>${sym(val)}</button>`;
          })
          .join('');

        const overlay =
          winner === 'p1' || winner === 'p2'
            ? `<div class="uxox-overlay ${winner}">${sym(winner)}</div>`
            : '';

        return `<div class="${miniCls}">${cellsHtml}${overlay}</div>`;
      })
      .join('');

    const hint = g.finished
      ? 'Süper XOX tamamlandı!'
      : g.activeBoard === null
      ? 'Serbest hamle: İstediğin açık küçük tahtaya oynayabilirsin!'
      : 'Vurgulanan (sarı çerçeveli) küçük tahtada oynamalısın.';

    return `
      <div class="card stack">
        <div class="turn-banner ${myTurn ? 'my-turn' : 'p2-turn'}">
          <span>${
            g.finished
              ? 'Oyun Bitti'
              : myTurn
              ? `Sıra Sende (${sym(state.me)})`
              : `Sıra ${playerName(state, g.turn)}’de (${sym(g.turn)})`
          }</span>
          <span>Süper 9×9</span>
        </div>
        <div class="small muted" style="text-align:center;">${hint}</div>
        <div class="uxox-macro">${boardsHtml}</div>
      </div>
    `;
  }

  const winSet = new Set(g.winLine || []);
  const size = g.config.size;
  const cellsHtml = g.cells
    .map((val, idx) => {
      const disabled = !myTurn || val !== null;
      return `<button type="button" class="xox-cell ${val || ''} ${winSet.has(idx) ? 'win' : ''}" data-action="xox-mark" data-cell="${idx}" ${
        disabled ? 'disabled' : ''
      }>${sym(val)}</button>`;
    })
    .join('');

  return `
    <div class="card stack">
      <div class="turn-banner ${myTurn ? 'my-turn' : 'p2-turn'}">
        <span>${
          g.finished
            ? 'Oyun Bitti'
            : myTurn
            ? `Sıra Sende (${sym(state.me)})`
            : `Sıra ${playerName(state, g.turn)}’de (${sym(g.turn)})`
        }</span>
        <span>${size === 5 ? '5×5 (4’lü Kazanır)' : 'Klasik 3×3'}</span>
      </div>
      <div class="xox-grid size-${size}">${cellsHtml}</div>
    </div>
  `;
}

// 9. AMİRAL BATTI
function renderBattleship(state, g, ui) {
  const size = g.config.size;

  if (g.phase === 'setup') {
    const locked = Boolean(g.myFleet);
    const fleet = locked ? g.myFleet : ui.bsDraftFleet || [];
    const shipMap = {};
    fleet.forEach((ship, sIdx) => {
      ship.cells.forEach(([r, c]) => {
        shipMap[`${r},${c}`] = sIdx;
      });
    });

    let gridCells = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const hasShip = shipMap[`${r},${c}`] !== undefined;
        gridCells += `<button type="button" class="bs-cell ${hasShip ? 'ship' : ''}" data-action="bs-place" data-r="${r}" data-c="${c}" ${
          locked ? 'disabled' : ''
        }>${hasShip ? '🚢' : ''}</button>`;
      }
    }

    const shipButtons = !locked
      ? g.config.specs
          .map(
            (sp, idx) =>
              `<button type="button" class="btn btn-sm ${
                ui.bsSelectedShip === idx ? 'btn-secondary' : 'btn-soft'
              }" data-action="bs-select-ship" data-idx="${idx}">${escHtml(sp.name)} (${sp.len})</button>`
          )
          .join('')
      : '';

    return `
      <div class="card stack">
        <div class="turn-banner coop">
          <span>Filonu Yerleştir (${size}×${size})</span>
          <span>${g.enemyReady ? 'Rakip hazır!' : 'Rakip diziyor...'}</span>
        </div>
        ${
          !locked
            ? `<div class="small muted">Hazır rastgele dizilimi hemen onaylayabilir ya da aşağıdan bir gemi seçip tahtaya dokunarak yerini değiştirebilirsin.</div>
               <div class="row" style="gap:6px;">${shipButtons}</div>
               <div class="row" style="gap:6px;">
                 <button type="button" class="btn btn-outline btn-sm" data-action="bs-rotate">Yön: ${
                   ui.bsHoriz ? 'Yatay →' : 'Dikey ↓'
                 }</button>
                 <button type="button" class="btn btn-outline btn-sm" data-action="bs-randomize">🎲 Rastgele Diz</button>
               </div>`
            : `<div class="muted small" style="text-align:center;">Filon kilitlendi! Diğer oyuncunun hazır olması bekleniyor...</div>`
        }
        <div class="bs-grid" style="grid-template-columns:repeat(${size}, 1fr);">${gridCells}</div>
        ${
          !locked
            ? `<button type="button" class="btn btn-primary btn-block" data-action="bs-confirm">Filoyu Onayla & Savaşa Başla</button>`
            : ''
        }
      </div>
    `;
  }

  // Savaş Aşaması
  const myTurn = !g.finished && g.turn === state.me;
  const sunkEnemySet = new Set();
  (g.visibleEnemyShips || []).forEach((sh) => sh.cells.forEach(([r, c]) => sunkEnemySet.add(`${r},${c}`)));

  let enemyCells = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const key = `${r},${c}`;
      const shot = g.myShots[key];
      const isSunk = sunkEnemySet.has(key);
      let cls = '';
      let icon = '';
      if (isSunk) {
        cls = 'sunk';
        icon = '✕';
      } else if (shot === 'hit') {
        cls = 'hit';
        icon = '💥';
      } else if (shot === 'miss') {
        cls = 'miss';
        icon = '•';
      } else if (myTurn) {
        cls = 'targetable';
      }
      enemyCells += `<button type="button" class="bs-cell ${cls}" data-action="bs-fire" data-r="${r}" data-c="${c}" ${
        !myTurn || shot ? 'disabled' : ''
      }>${icon}</button>`;
    }
  }

  const myShipSet = new Set();
  (g.myFleet || []).forEach((sh) => sh.cells.forEach(([r, c]) => myShipSet.add(`${r},${c}`)));

  let myCells = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const key = `${r},${c}`;
      const shot = g.enemyShots[key];
      const hasShip = myShipSet.has(key);
      let cls = hasShip ? 'ship' : '';
      let icon = hasShip ? '▪' : '';
      if (shot === 'hit') {
        cls = 'hit';
        icon = '💥';
      } else if (shot === 'miss') {
        cls = 'miss';
        icon = '•';
      }
      myCells += `<div class="bs-cell ${cls}">${icon}</div>`;
    }
  }

  const lastInfo = g.lastShot
    ? `${playerName(state, g.lastShot.by)}: ${
        g.lastShot.sunkShip
          ? `⚓ ${g.lastShot.sunkShip} BATTI!`
          : g.lastShot.hit
          ? '💥 Tam isabet!'
          : '🌊 Suya düştü.'
      }`
    : 'Savaş başladı! İlk atışı yap.';

  return `
    <div class="card stack">
      <div class="turn-banner ${myTurn ? 'my-turn' : 'p2-turn'}">
        <span>${g.finished ? 'Deniz Savaşı Bitti' : myTurn ? 'Atış Sırası Sende 🎯' : `${playerName(state, g.turn)} nişan alıyor...`}</span>
        <span>Kalan düşman gemisi: ${g.enemyShipsRemaining}/${g.enemyShipsTotal}</span>
      </div>
      <div class="small muted" style="text-align:center;font-weight:600;">${escHtml(lastInfo)}</div>
      <div class="bs-boards dual">
        <div>
          <div class="section-title" style="text-align:center;">Düşman Suları (Ateş Et)</div>
          <div class="bs-grid" style="grid-template-columns:repeat(${size}, 1fr);">${enemyCells}</div>
        </div>
        <div>
          <div class="section-title" style="text-align:center;">Senin Filon</div>
          <div class="bs-grid" style="grid-template-columns:repeat(${size}, 1fr);">${myCells}</div>
        </div>
      </div>
    </div>
  `;
}

// 10. NOKTALAR VE KUTULAR (DOTS & BOXES)
function renderDotsBoxes(state, g) {
  const size = g.config.size;
  const myTurn = !g.finished && g.turn === state.me;
  const pad = 26;
  const step = 64;
  const dim = pad * 2 + size * step;

  const p1Initial = (playerName(state, 'p1')[0] || '1').toUpperCase();
  const p2Initial = (playerName(state, 'p2')[0] || '2').toUpperCase();

  let svg = '';

  // Kutular
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const owner = g.boxes[r][c];
      if (!owner) continue;
      const x = pad + c * step + 5;
      const y = pad + r * step + 5;
      const fill = owner === 'p1' ? 'var(--p1-soft)' : 'var(--p2-soft)';
      const txtCol = owner === 'p1' ? 'var(--p1)' : 'var(--p2)';
      svg += `<rect x="${x}" y="${y}" width="${step - 10}" height="${step - 10}" rx="8" fill="${fill}" />`;
      svg += `<text x="${pad + c * step + step / 2}" y="${pad + r * step + step / 2 + 8}" text-anchor="middle" font-size="22" font-weight="800" fill="${txtCol}">${escHtml(
        owner === 'p1' ? p1Initial : p2Initial
      )}</text>`;
    }
  }

  // Yatay çizgiler
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c < size; c++) {
      const owner = g.h[r][c];
      const x1 = pad + c * step;
      const y1 = pad + r * step;
      const x2 = x1 + step;
      const isLast = g.lastEdge && g.lastEdge.dir === 'h' && g.lastEdge.r === r && g.lastEdge.c === c;
      const stroke = owner === 'p1' ? 'var(--p1)' : owner === 'p2' ? 'var(--p2)' : 'var(--border-strong)';
      const sw = owner ? (isLast ? 8 : 6) : 3;
      const dash = owner ? '' : 'stroke-dasharray="4 6"';
      svg += `
        <g class="${!owner && myTurn ? 'db-edge-hit' : ''}" ${
        !owner && myTurn ? `data-action="db-edge" data-dir="h" data-r="${r}" data-c="${c}"` : ''
      }>
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y1}" stroke="transparent" stroke-width="26" />
          <line class="db-edge-line ${owner ? '' : 'empty'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y1}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" ${dash} />
        </g>`;
    }
  }

  // Dikey çizgiler
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size; c++) {
      const owner = g.v[r][c];
      const x1 = pad + c * step;
      const y1 = pad + r * step;
      const y2 = y1 + step;
      const isLast = g.lastEdge && g.lastEdge.dir === 'v' && g.lastEdge.r === r && g.lastEdge.c === c;
      const stroke = owner === 'p1' ? 'var(--p1)' : owner === 'p2' ? 'var(--p2)' : 'var(--border-strong)';
      const sw = owner ? (isLast ? 8 : 6) : 3;
      const dash = owner ? '' : 'stroke-dasharray="4 6"';
      svg += `
        <g class="${!owner && myTurn ? 'db-edge-hit' : ''}" ${
        !owner && myTurn ? `data-action="db-edge" data-dir="v" data-r="${r}" data-c="${c}"` : ''
      }>
          <line x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="transparent" stroke-width="26" />
          <line class="db-edge-line ${owner ? '' : 'empty'}" x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" ${dash} />
        </g>`;
    }
  }

  // Noktalar
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c <= size; c++) {
      svg += `<circle cx="${pad + c * step}" cy="${pad + r * step}" r="6" fill="var(--text)" />`;
    }
  }

  return `
    <div class="card stack">
      <div class="turn-banner ${myTurn ? 'my-turn' : 'p2-turn'}">
        <span>${g.finished ? 'Tüm Kutular Tamam!' : myTurn ? 'Sıra Sende — Bir çizgiye dokun' : `Sıra ${playerName(state, g.turn)}’de...`}</span>
        <span>${escHtml(playerName(state, 'p1'))}: ${g.scores.p1} • ${escHtml(playerName(state, 'p2'))}: ${g.scores.p2}</span>
      </div>
      <div class="db-wrap">
        <svg class="db-svg" viewBox="0 0 ${dim} ${dim}" role="img" aria-label="Noktalar ve Kutular tahtası">
          ${svg}
        </svg>
      </div>
    </div>
  `;
}

module.exports = { renderGameShell };
