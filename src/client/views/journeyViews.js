'use strict';

const { escHtml, playerLabel, playerName, describePresence } = require('./helpers');

const TR_KB_ROWS = [
  ['E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Ğ', 'Ü'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ş', 'İ'],
  ['ENTER', 'Z', 'C', 'V', 'B', 'N', 'M', 'Ö', 'Ç', 'BACK']
];

function renderStars(count) {
  const n = Math.max(0, Math.min(3, Number(count) || 0));
  return '⭐'.repeat(n) + '☆'.repeat(3 - n);
}

function renderJourneyMap(state, mode, ui) {
  const j = state.journey;
  if (!j) return '';
  const st = j.stage;
  const rank = j.rank;
  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const partnerName = state.players[otherPid] ? playerName(state, otherPid) : 'Sevgilin';
  const partnerPresent = Boolean(state.players[otherPid]);

  const trophiesHtml = j.trophies.length
    ? `<div class="badge-row" style="margin-top:8px;">
         ${j.trophies.map((t) => `<span class="badge-chip">${t.icon} ${escHtml(t.name)}</span>`).join('')}
       </div>`
    : '';

  const nextRankHint = rank.next
    ? `Sonraki rütbe: ${rank.next.icon} ${rank.next.title} (${rank.next.minXp - j.xp} XP kaldı)`
    : 'En yüksek rütbeye ulaştınız! 👑';

  // KİMİN SIRASI HERO KARTI
  let turnHero = '';
  if (st.phase === 'done') {
    turnHero = `
      <div class="card journey-turn-card done">
        <div class="row-between">
          <div>
            <div class="section-title" style="margin-bottom:2px;">Aşama ${st.index + 1} Tamamlandı!</div>
            <div class="h2" style="margin:0;">${st.typeIcon} ${escHtml(st.title)}</div>
            <div class="small muted" style="margin-top:4px;">${escHtml(st.summary)} • <strong>+${st.earnedXp} XP</strong> ${renderStars(st.earnedStars)}</div>
          </div>
          <button type="button" class="btn btn-primary" data-action="journey-advance">Sıradaki Aşamayı Aç →</button>
        </div>
      </div>`;
  } else if (st.isMyTurn) {
    turnHero = `
      <div class="card journey-turn-card my-turn">
        <div class="row-between">
          <div style="flex:1;min-width:210px;">
            <div class="section-title" style="margin-bottom:2px;color:var(--p1-text);">🎯 SIRA SENDE • BÖLÜM ${st.chapter} / AŞAMA ${st.index + 1}</div>
            <div class="h2" style="margin:0;">${st.typeIcon} ${escHtml(st.title)}</div>
            <div class="small muted" style="margin-top:4px;">Adım ${st.step}/${st.totalSteps} (${escHtml(st.typeLabel)}) — Hamleni yap, anında puan kazan ve sırayı ${escHtml(partnerName)}’e geçir!</div>
          </div>
          <button type="button" class="btn btn-primary" data-action="journey-open">Aşamayı Oyna →</button>
        </div>
      </div>`;
  } else {
    const pres =
      mode === 'online' && partnerPresent
        ? describePresence(state.partnerPresence, state.players[otherPid].online)
        : null;

    turnHero = `
      <div class="card journey-turn-card waiting">
        <div class="row-between">
          <div style="flex:1;min-width:210px;">
            <div class="section-title" style="margin-bottom:2px;color:var(--p2-text);">⏳ ${escHtml(partnerName).toUpperCase()} BEKLENİYOR • AŞAMA ${st.index + 1}</div>
            <div class="h2" style="margin:0;">${st.typeIcon} ${escHtml(st.title)}</div>
            <div class="small muted" style="margin-top:4px;">
              Adım ${st.step}/${st.totalSteps} sırası ${escHtml(partnerName)}’de. O tamamlayınca ikiniz birden puan kazanacaksınız!
              ${
                pres
                  ? `<span style="margin-left:6px;" data-presence-lobby><span class="presence-dot ${pres.cls}" style="display:inline-block;margin-right:4px;vertical-align:middle;"></span><span data-presence-text>${escHtml(pres.text)}</span></span>`
                  : ''
              }
            </div>
          </div>
          <div class="row" style="gap:6px;">
            <button type="button" class="btn btn-outline btn-sm" data-action="journey-open">Aşamaya Bak</button>
            ${
              mode === 'online'
                ? `<button type="button" class="btn btn-whatsapp btn-sm" data-action="whatsapp-nudge">WhatsApp’tan Hatırlat</button>`
                : mode === 'local'
                ? `<button type="button" class="btn btn-secondary btn-sm" data-action="toggle-local-player">${escHtml(partnerName)}’e Geç →</button>`
                : `<button type="button" class="btn btn-primary btn-sm" data-action="open-share-modal">Sırayı Kodla Gönder</button>`
            }
          </div>
        </div>
      </div>`;
  }

  // BÖLÜM VE AŞAMA HARİTASI
  const chaptersHtml = j.chapters
    .map((ch) => {
      const nodesHtml = ch.stages
        .map((node) => {
          const isCur = node.status === 'current';
          const isDone = node.status === 'done';
          const isLocked = node.status === 'locked';
          const tag = isDone
            ? `<span class="small" style="color:var(--ok);font-weight:700;">${renderStars(node.stars)} +${node.xp} XP</span>`
            : isCur
            ? `<span class="stage-live-pill ${st.isMyTurn ? 'mine' : 'wait'}">${
                st.phase === 'done'
                  ? 'Tamamlandı ✨'
                  : st.isMyTurn
                  ? 'Sıra Sende'
                  : `${escHtml(partnerName)} Bekleniyor`
              }</span>`
            : `<span class="small muted">🔒 Kilitli</span>`;

          return `
            <button type="button" class="stage-node ${node.status}" ${
            isCur ? 'data-action="journey-open"' : 'disabled'
          }>
              <div class="stage-num-circle ${node.status}">
                ${isDone ? '✓' : isLocked ? '🔒' : node.number}
              </div>
              <div class="stage-node-body">
                <div class="row-between" style="gap:6px;">
                  <span class="small muted" style="font-weight:700;">Aşama ${node.number} • ${node.icon} ${escHtml(node.typeLabel)}</span>
                  ${tag}
                </div>
                <div class="stage-node-title">${escHtml(node.title)}</div>
              </div>
            </button>`;
        })
        .join('');

      return `
        <div class="card chapter-card ${ch.unlocked ? '' : 'locked'}">
          <div class="row-between" style="margin-bottom:10px;">
            <div>
              <div class="h3" style="margin:0;">${ch.trophy} ${escHtml(ch.title)}</div>
              <div class="small muted">${escHtml(ch.subtitle)}</div>
            </div>
            <span class="badge-chip">${
              ch.completed ? 'Tamamlandı ✅' : ch.unlocked ? 'Açık' : '🔒 Önceki bölümü bitir'
            }</span>
          </div>
          <div class="stage-trail">${nodesHtml}</div>
        </div>`;
    })
    .join('');

  return `
    <div class="stack">
      <div class="card journey-xp-card">
        <div class="row-between">
          <div>
            <div class="small muted" style="font-weight:700;">ORTAK SEVİYE & SÜREÇ</div>
            <div class="h2" style="margin:2px 0 0;">${rank.current.icon} Seviye ${rank.current.level}: ${escHtml(rank.current.title)}</div>
          </div>
          <div class="row" style="gap:6px;">
            <span class="badge-chip">⚡ <strong>${j.xp}</strong> XP</span>
            <span class="badge-chip">⭐ <strong>${j.stars}</strong></span>
            <button type="button" class="btn btn-outline btn-sm" data-action="open-memories">📖 Anılar (${j.memories.length})</button>
          </div>
        </div>
        <div class="xp-bar-track" style="margin-top:10px;">
          <div class="xp-bar-fill" style="width:${rank.progressPct}%;"></div>
        </div>
        <div class="row-between small muted" style="margin-top:6px;">
          <span>${escHtml(nextRankHint)}</span>
          <span>Tamamlanan: <strong>${j.currentStageIndex + (st.phase === 'done' ? 1 : 0)}</strong> aşama</span>
        </div>
        ${trophiesHtml}
      </div>

      ${turnHero}

      <div class="stack">${chaptersHtml}</div>
    </div>
    ${ui.memoryBookOpen ? renderMemoryBookModal(state, j) : ''}
  `;
}

function renderMemoryBookModal(state, j) {
  const items = j.memories.length
    ? j.memories
        .map((m) => {
          let detail = `<div class="small muted">${escHtml(m.summary)}</div>`;
          if (m.memory && m.memory.kind === 'story') {
            const storyText = [
              `<em>${escHtml(m.memory.starter)}</em>`,
              ...(m.memory.lines || []).map(
                (ln) => `<div><strong>${escHtml(playerName(state, ln.from))}:</strong> ${escHtml(ln.text)}</div>`
              )
            ].join('');
            detail = `<div class="story-quote small">${storyText}</div>`;
          } else if (m.memory && m.memory.kind === 'vote') {
            detail = `
              <div class="small muted" style="margin-bottom:4px;">${escHtml(m.memory.prompt)}</div>
              <div class="small">• <strong>${escHtml(playerName(state, 'p1'))}:</strong> ${escHtml(m.memory.p1Text)}${
              m.memory.p1Note ? ` <em>(“${escHtml(m.memory.p1Note)}”)</em>` : ''
            }</div>
              <div class="small">• <strong>${escHtml(playerName(state, 'p2'))}:</strong> ${escHtml(m.memory.p2Text)}${
              m.memory.p2Note ? ` <em>(“${escHtml(m.memory.p2Note)}”)</em>` : ''
            }</div>`;
          }
          return `
            <div class="card" style="padding:12px;background:var(--surface-2);">
              <div class="row-between small" style="margin-bottom:4px;">
                <strong>Aşama ${m.index + 1}: ${escHtml(m.title)}</strong>
                <span>${renderStars(m.stars)} +${m.xp} XP</span>
              </div>
              ${detail}
            </div>`;
        })
        .join('')
    : '<div class="muted small" style="text-align:center;padding:24px 0;">Henüz tamamlanan aşama yok. İlk aşamayı bitirince anılarınız burada birikecek!</div>';

  return `
    <div class="modal-backdrop" data-action="close-modal-bg">
      <div class="modal-card stack">
        <div class="row-between">
          <div>
            <div class="h3" style="margin:0;">📖 Ortak Anı Defteri</div>
            <div class="small muted">Tamamladığınız aşamalar, ortak hikâyeler ve cevaplar</div>
          </div>
          <button type="button" class="icon-btn" data-action="close-memories">✕</button>
        </div>
        <div class="stack" style="max-height:58dvh;overflow-y:auto;">${items}</div>
      </div>
    </div>
  `;
}

// AKTİF AŞAMA EKRANI
function renderJourneyStage(state, mode, ui) {
  const j = state.journey;
  const st = j && j.stage;
  if (!st) return '';

  const otherPid = state.me === 'p1' ? 'p2' : 'p1';
  const partnerName = state.players[otherPid] ? playerName(state, otherPid) : 'Sevgilin';

  let presencePill = '';
  if (mode === 'online' && state.players[otherPid]) {
    const pInfo = describePresence(state.partnerPresence, state.players[otherPid].online);
    presencePill = `
      <span class="presence-pill" data-presence-game>
        <span class="presence-dot ${pInfo.cls}"></span>
        <span>${escHtml(partnerName)}: <span data-presence-text>${escHtml(pInfo.text)}</span></span>
      </span>`;
  }

  const rulesBtn = `<button type="button" class="btn btn-soft btn-sm" data-action="toggle-rules">${
    ui.rulesOpen ? 'Kuralları Gizle' : '? Nasıl Oynanır'
  }</button>`;

  const rulesBox =
    ui.rulesOpen && st.phase !== 'done'
      ? `
      <div class="rules-box">
        <div class="row-between" style="margin-bottom:6px;">
          <div class="section-title" style="margin:0;">📖 ${st.typeIcon} ${escHtml(st.typeLabel)} — Nasıl Oynanır?</div>
          <button type="button" class="btn btn-outline btn-sm" data-action="dismiss-rules">Anladım, Gizle</button>
        </div>
        <ol class="rules-steps">
          ${(st.howTo || []).map((line) => `<li>${escHtml(line)}</li>`).join('')}
        </ol>
      </div>`
      : '';

  const stepBanner =
    st.phase === 'done'
      ? `<div class="turn-banner coop"><span>✨ Aşama ${st.index + 1} Tamamlandı!</span><span>${renderStars(st.earnedStars)} • +${st.earnedXp} XP</span></div>`
      : `<div class="turn-banner ${st.isMyTurn ? 'my-turn' : 'p2-turn'}">
           <span>${
             st.isMyTurn
               ? `🎯 Sıra Sende • Adım ${st.step}/${st.totalSteps}`
               : `⏳ Sıra ${escHtml(partnerName)}’de • Adım ${st.step}/${st.totalSteps}`
           }</span>
           <span>⚡ ${j.xp} XP</span>
         </div>`;

  let stageBody = '';
  if (st.phase === 'done') {
    stageBody = renderStageDoneBody(state, st);
  } else if (st.type === 'bossDuel') {
    stageBody = renderBossIntro(state, st);
  } else if (!st.isMyTurn) {
    stageBody = renderWaitingBody(state, mode, st, partnerName);
  } else {
    switch (st.type) {
      case 'coupleVote':
        stageBody = renderStageVote(state, st, ui);
        break;
      case 'secretChallenge':
        stageBody = renderStageChallenge(state, st, ui);
        break;
      case 'miniDraw':
        stageBody = renderStageDraw(state, st, ui);
        break;
      case 'secretWordStep':
        stageBody = renderStageWord(state, st, ui);
        break;
      case 'relayStory':
        stageBody = renderStageStory(state, st, ui);
        break;
    }
  }

  return `
    <div class="stack">
      <div class="game-header">
        <div>
          <div class="small muted" style="font-weight:700;">Bölüm ${st.chapter} • Aşama ${st.index + 1}</div>
          <div class="h2" style="margin:0;">${st.typeIcon} ${escHtml(st.title)}</div>
        </div>
        <div class="row" style="gap:6px;">
          ${presencePill}
          ${rulesBtn}
        </div>
      </div>
      ${rulesBox}
      ${stepBanner}
      ${stageBody}
    </div>
  `;
}

function renderStageDoneBody(state, st) {
  let details = '';
  if (st.type === 'coupleVote' && st.entries && st.entries.p1 && st.entries.p2) {
    details = `
      <div class="reveal-compare">
        <div class="reveal-box p1">
          <div class="small muted">${escHtml(playerLabel(state, 'p1'))}</div>
          <div class="h3" style="margin-top:4px;">${escHtml(st.opts[st.entries.p1.idx])}</div>
          ${st.entries.p1.note ? `<div class="small muted" style="margin-top:4px;">“${escHtml(st.entries.p1.note)}”</div>` : ''}
        </div>
        <div class="reveal-box p2">
          <div class="small muted">${escHtml(playerLabel(state, 'p2'))}</div>
          <div class="h3" style="margin-top:4px;">${escHtml(st.opts[st.entries.p2.idx])}</div>
          ${st.entries.p2.note ? `<div class="small muted" style="margin-top:4px;">“${escHtml(st.entries.p2.note)}”</div>` : ''}
        </div>
      </div>`;
  } else if (st.type === 'secretChallenge') {
    details = `
      <div class="reveal-compare">
        <div class="reveal-box p1">
          <div class="small muted">${escHtml(playerLabel(state, st.starter))} (Gerçek Cevap)</div>
          <div class="h3" style="margin-top:4px;">${escHtml(st.opts[st.subjectChoice])}</div>
        </div>
        <div class="reveal-box p2">
          <div class="small muted">${escHtml(playerLabel(state, st.second))} (Tahmini)</div>
          <div class="h3" style="margin-top:4px;">${escHtml(st.opts[st.guesserChoice])}</div>
        </div>
      </div>`;
  } else if (st.type === 'miniDraw') {
    details = `
      <div class="draw-stage">
        <canvas id="journey-canvas" class="draw-canvas readonly" width="320" height="220"></canvas>
      </div>
      <div style="text-align:center;font-weight:800;margin-top:6px;">Kelime: ${escHtml(st.word)}</div>`;
  } else if (st.type === 'secretWordStep') {
    details = `
      <div class="wd-layout">
        ${renderWordGridSmall(st.guesses, st.maxTries, '')}
        <div style="font-weight:800;">Gizli Kelime: ${escHtml(st.target)}</div>
      </div>`;
  } else if (st.type === 'relayStory') {
    details = `
      <div class="story-quote stack">
        <div class="muted"><em>${escHtml(st.starterText)}</em></div>
        ${st.lines
          .map(
            (ln) =>
              `<div><strong>${escHtml(playerLabel(state, ln.from))}:</strong> ${escHtml(ln.text)}</div>`
          )
          .join('')}
      </div>`;
  }

  return `
    <div class="card stack" style="border:2px solid var(--coop);">
      <div style="text-align:center;">
        <div style="font-size:2rem;">${renderStars(st.earnedStars)}</div>
        <div class="h2" style="margin:4px 0;">+${st.earnedXp} XP Kazandınız!</div>
        <div class="muted">${escHtml(st.summary)}</div>
      </div>
      ${details}
      <div class="row" style="margin-top:6px;">
        <button type="button" class="btn btn-primary" style="flex:1;" data-action="journey-advance">Sıradaki Aşamaya Geç →</button>
        <button type="button" class="btn btn-outline" data-action="journey-close">Haritaya Dön</button>
      </div>
    </div>
  `;
}

function renderWaitingBody(state, mode, st, partnerName) {
  let preview = '';
  if (st.type === 'relayStory') {
    preview = `
      <div class="story-quote stack" style="text-align:left;">
        <div class="muted small"><em>${escHtml(st.starterText)}</em></div>
        ${st.lines
          .map((ln) => `<div class="small"><strong>${escHtml(playerLabel(state, ln.from))}:</strong> ${escHtml(ln.text)}</div>`)
          .join('')}
      </div>`;
  } else if (st.type === 'miniDraw' && st.step === 2 && st.strokes.length) {
    preview = `
      <div class="draw-stage">
        <div class="small muted" style="margin-bottom:6px;">Gönderdiğin çizim (Kelime: <strong>${escHtml(st.word)}</strong>)</div>
        <canvas id="journey-canvas" class="draw-canvas readonly" width="320" height="220"></canvas>
      </div>
      ${
        st.guesses.length
          ? `<div class="clue-feed" style="margin-top:8px;">${st.guesses
              .map((g) => `<div class="clue-bubble">❌ ${escHtml(g.text)}</div>`)
              .join('')}</div>`
          : ''
      }`;
  } else if (st.type === 'secretWordStep' && st.step === 2) {
    preview = `
      <div class="wd-layout">
        <div class="small muted">Kurduğun gizli kelime: <strong>${escHtml(st.target)}</strong></div>
        ${renderWordGridSmall(st.guesses, st.maxTries, '')}
      </div>`;
  }

  const nudgeBtn =
    mode === 'online'
      ? `<button type="button" class="btn btn-whatsapp" data-action="whatsapp-nudge">WhatsApp’tan Haber Ver (Sıra Sende!)</button>`
      : mode === 'local'
      ? `<button type="button" class="btn btn-primary" data-action="toggle-local-player">Şimdi ${escHtml(partnerName)}’e Geç →</button>`
      : `<button type="button" class="btn btn-primary" data-action="open-share-modal">Sırayı Kodla Gönder →</button>`;

  return `
    <div class="card stack" style="text-align:center;">
      <div style="font-size:2.2rem;">⏳</div>
      <div class="h2" style="margin:0;">${st.step > 1 ? 'Senin adımın kaydedildi! (+15 XP)' : 'Şu an sıra sevgilinde'}</div>
      <p class="muted small" style="margin:0;">
        <strong>${escHtml(partnerName)}</strong> Adım ${st.step}/${st.totalSteps} hamlesini yaptığında ekranın otomatik güncellenecek ve birlikte puan kazanacaksınız.
        İstersen şimdi kapatıp sonra da bakabilirsin — ilerlemeniz 30 gün boyunca kaydedilir!
      </p>
      ${preview}
      <div class="row" style="justify-content:center;margin-top:4px;">
        ${nudgeBtn}
        <button type="button" class="btn btn-outline" data-action="journey-close">Haritaya Dön</button>
      </div>
    </div>
  `;
}

function renderStageVote(state, st, ui) {
  const letters = ['A', 'B', 'C', 'D'];
  const picked = ui.jVoteIdx;
  return `
    <div class="card stack">
      <div class="h2" style="font-family:var(--font-serif);font-size:1.3rem;">${escHtml(st.prompt)}</div>
      <div class="choice-list">
        ${st.opts
          .map(
            (opt, idx) => `
            <button type="button" class="choice-btn ${picked === idx ? 'selected' : ''}" data-action="j-vote-pick" data-idx="${idx}">
              <span class="choice-letter">${letters[idx]}</span>
              <span>${escHtml(opt)}</span>
            </button>`
          )
          .join('')}
      </div>
      <input class="input" type="text" maxlength="90" placeholder="İsteğe bağlı: Neden bunu seçtin? (açılınca görsün)" value="${escHtml(
        ui.drafts.jVoteNote || ''
      )}" data-draft="jVoteNote" data-keep-focus="jVoteNote" />
      <button type="button" class="btn btn-primary btn-block" data-action="j-vote-submit" ${
        picked === null ? 'disabled' : ''
      }>${st.step === 1 ? 'Gizlice Kilitle & Sırayı Geçir (+15 XP)' : 'Seçimimi Aç & Puanı Topla!'}</button>
    </div>
  `;
}

function renderStageChallenge(state, st, ui) {
  const letters = ['A', 'B', 'C', 'D'];
  const picked = ui.jChalIdx;
  const isStep1 = st.step === 1;
  return `
    <div class="card stack">
      <div class="small muted" style="font-weight:700;">
        ${
          isStep1
            ? 'Adım 1: Kendin için DOĞRU cevabı gizlice seç — sevgilin sonra tahmin edecek!'
            : `Adım 2: Sence ${escHtml(playerName(state, st.starter))} hangisini seçti? Tahmin et!`
        }
      </div>
      <div class="h2" style="font-family:var(--font-serif);font-size:1.3rem;">${escHtml(st.prompt)}</div>
      ${
        !isStep1 && st.subjectHint
          ? `<div class="clue-bubble">💡 <strong>${escHtml(playerName(state, st.starter))}’in İpucu:</strong> ${escHtml(st.subjectHint)}</div>`
          : ''
      }
      <div class="choice-list">
        ${st.opts
          .map(
            (opt, idx) => `
            <button type="button" class="choice-btn ${picked === idx ? 'selected' : ''}" data-action="j-chal-pick" data-idx="${idx}">
              <span class="choice-letter">${letters[idx]}</span>
              <span>${escHtml(opt)}</span>
            </button>`
          )
          .join('')}
      </div>
      ${
        isStep1
          ? `<input class="input" type="text" maxlength="70" placeholder="İsteğe bağlı küçük bir ipucu bırak..." value="${escHtml(
              ui.drafts.jChalHint || ''
            )}" data-draft="jChalHint" data-keep-focus="jChalHint" />`
          : ''
      }
      <button type="button" class="btn btn-primary btn-block" data-action="j-chal-submit" ${
        picked === null ? 'disabled' : ''
      }>${isStep1 ? 'Cevabı Kilitle & Sırayı Geçir (+15 XP)' : 'Tahminimi Gönder & Sonucu Gör!'}</button>
    </div>
  `;
}

function renderStageDraw(state, st, ui) {
  if (st.step === 1) {
    return `
      <div class="card stack">
        <div style="text-align:center;">
          <div class="small muted">Adım 1: Aşağıdaki kelimeyi rahatça çiz, bitince sevgiline gönder!</div>
          <div class="h2" style="color:var(--p1);margin:2px 0 0;">${escHtml(st.word)}</div>
        </div>
        <div class="draw-stage">
          <canvas id="journey-canvas" class="draw-canvas" width="320" height="220"></canvas>
          <div class="draw-tools">
            <div class="row" style="gap:6px;">
              ${st.palette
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
              <button type="button" class="btn btn-soft btn-sm" data-action="j-draw-undo">Geri Al</button>
              <button type="button" class="btn btn-soft btn-sm" data-action="j-draw-clear">Temizle</button>
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" data-action="j-draw-submit">
            Çizimi Gönder & Sırayı Geçir (+15 XP)
          </button>
        </div>
      </div>
    `;
  }

  // Adım 2: Tahminci
  const wordCount = (st.maskedWord || '').trim().split(/\s+/).filter(Boolean).length;
  const countMeta = wordCount > 1 ? ` (${wordCount} kelime)` : '';
  return `
    <div class="card stack">
      <div style="text-align:center;">
        <div class="small muted">Adım 2: ${escHtml(playerName(state, st.starter))} bunu çizdi! Tahmin et${countMeta} (Kalan hak: ${
    st.maxGuesses - st.guesses.length
  }/${st.maxGuesses})</div>
        <div class="word-mask" style="margin-top:4px;">${escHtml(st.maskedWord)}</div>
      </div>
      <div class="draw-stage">
        <canvas id="journey-canvas" class="draw-canvas readonly" width="320" height="220"></canvas>
        <form class="row" data-form="j-draw-guess-form" style="flex-wrap:nowrap;margin-top:10px;">
          <input class="input" style="flex:1;" type="text" maxlength="50" placeholder="Ne çizmiş? Tahminini yaz..." value="${escHtml(
            ui.drafts.jDrawGuess || ''
          )}" data-draft="jDrawGuess" data-keep-focus="jDrawGuess" />
          <button type="submit" class="btn btn-secondary btn-sm">Tahmin Et</button>
        </form>
        <div class="row" style="margin-top:8px;justify-content:space-between;">
          <button type="button" class="btn btn-outline btn-sm" data-action="j-draw-hint" ${
            st.hintsLeft <= 0 ? 'disabled' : ''
          }>💡 Harf Aç (${st.hintsLeft})</button>
          <button type="button" class="btn btn-soft btn-sm" data-action="j-draw-pass">Pas Geç</button>
        </div>
        ${
          st.guesses.length
            ? `<div class="clue-feed" style="margin-top:8px;">${st.guesses
                .map((g) => `<div class="clue-bubble">❌ ${escHtml(g.text)}</div>`)
                .join('')}</div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderWordGridSmall(guesses, maxTries, activeDraft) {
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
      const cls = item ? item.eval[c] : ch ? 'filled' : '';
      tiles += `<div class="wd-tile ${cls}">${escHtml(ch)}</div>`;
    }
    rows.push(`<div class="wd-row">${tiles}</div>`);
  }
  return `<div class="wd-grid">${rows.join('')}</div>`;
}

function renderJourneyKeyboard(guesses) {
  const rank = { absent: 1, present: 2, correct: 3 };
  const keyStates = {};
  for (const row of guesses || []) {
    Array.from(row.word).forEach((ch, idx) => {
      const ev = row.eval[idx];
      if (!keyStates[ch] || rank[ev] > rank[keyStates[ch]]) keyStates[ch] = ev;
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
                return `<button type="button" class="tr-key wide" data-action="j-wd-key" data-key="ENTER">ONAY</button>`;
              }
              if (k === 'BACK') {
                return `<button type="button" class="tr-key wide" data-action="j-wd-key" data-key="BACK">⌫</button>`;
              }
              return `<button type="button" class="tr-key ${keyStates[k] || ''}" data-action="j-wd-key" data-key="${k}">${k}</button>`;
            })
            .join('')}
        </div>`
      ).join('')}
    </div>`;
}

function renderStageWord(state, st, ui) {
  if (st.step === 1) {
    return `
      <div class="card stack">
        <div class="h3">Adım 1: Sevgilin için 5 harfli gizli bir Türkçe kelime kur!</div>
        <div class="small muted">${escHtml(st.suggestedHint || 'İstersen tek tıkla TDK havuzundan rastgele kelime seçebilirsin.')}</div>
        <form class="stack" data-form="j-word-set-form">
          <input class="input code-input" type="text" maxlength="5" placeholder="SEVGİ" value="${escHtml(
            ui.drafts.jWordSet || ''
          )}" data-draft="jWordSet" data-keep-focus="jWordSet" />
          <input class="input" type="text" maxlength="60" placeholder="İsteğe bağlı 1 cümle ipucu..." value="${escHtml(
            ui.drafts.jWordHint || ''
          )}" data-draft="jWordHint" data-keep-focus="jWordHint" />
          <div class="row">
            <button type="submit" class="btn btn-primary" style="flex:1;">Şifreyi Kilitle & Sırayı Geçir (+15 XP)</button>
            <button type="button" class="btn btn-outline" data-action="j-word-random">Hazır TDK Kelime</button>
          </div>
        </form>
      </div>
    `;
  }

  return `
    <div class="card stack">
      <div class="small muted" style="font-weight:700;">Adım 2: ${escHtml(playerName(state, st.starter))}’in kurduğu 5 harfli kelimeyi 6 denemede çöz!</div>
      ${st.hint ? `<div class="clue-bubble">💡 <strong>İpucu:</strong> ${escHtml(st.hint)}</div>` : ''}
      <div class="wd-layout">
        ${renderWordGridSmall(st.guesses, st.maxTries, ui.jWordDraft)}
        ${renderJourneyKeyboard(st.guesses)}
      </div>
    </div>
  `;
}

function renderStageStory(state, st, ui) {
  const prevLines = st.lines
    .map(
      (ln) =>
        `<div><strong>${escHtml(playerLabel(state, ln.from))}:</strong> ${escHtml(ln.text)}</div>`
    )
    .join('');

  return `
    <div class="card stack">
      <div class="small muted" style="font-weight:700;">Adım ${st.step}/${st.totalSteps}: Hikâyeyi 1–2 cümleyle devam ettir!</div>
      <div class="story-quote stack">
        <div class="muted"><em>${escHtml(st.starterText)}</em></div>
        ${prevLines}
      </div>
      <form class="stack" data-form="j-story-form">
        <textarea class="input" rows="3" maxlength="180" placeholder="Sonra ne oldu? 1-2 cümle yaz..." data-draft="jStoryLine" data-keep-focus="jStoryLine">${escHtml(
          ui.drafts.jStoryLine || ''
        )}</textarea>
        <button type="submit" class="btn btn-primary btn-block">
          ${st.step >= st.totalSteps ? 'Hikâyeyi Bitir & Anılara Kaydet (+35 XP)' : 'Cümlemi Ekle & Sırayı Geçir (+10 XP)'}
        </button>
      </form>
    </div>
  `;
}

function renderBossIntro(state, st) {
  const hasPartner = Boolean(state.players.p2);
  return `
    <div class="card stack" style="text-align:center;border:2px solid var(--coop);">
      <div style="font-size:2.6rem;">🏆</div>
      <div class="section-title" style="margin:0;">BÖLÜM ${st.chapter} FİNALİ</div>
      <div class="h1" style="margin:2px 0;">${escHtml(st.title)}</div>
      <p class="muted" style="margin:0;">${escHtml(st.desc)}</p>
      <div class="badge-row" style="justify-content:center;">
        <span class="badge-chip">⚡ +100 XP Ödülü</span>
        <span class="badge-chip">⭐⭐⭐ 3 Yıldız</span>
        <span class="badge-chip">🔓 Yeni Bölüm Kilidi</span>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-action="journey-start-boss" ${
        hasPartner ? '' : 'disabled'
      }>${hasPartner ? 'Bölüm Finalini Başlat 🏆' : 'Önce sevgilin odaya katılsın...'}</button>
    </div>
  `;
}

module.exports = { renderJourneyMap, renderJourneyStage };
