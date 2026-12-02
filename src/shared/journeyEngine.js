'use strict';

/**
 * İkimizin Yolculuğu — Sıralı & Aşamalı Süreç Motoru
 * Bir oyuncu adımını yapıp puan kazanır ve sırayı geçirir; diğeri o sırada bekler.
 * Gizli bilgiler (seçim, kelime, çizim kelimesi) karşı tarafa zamanından önce ASLA sızmaz.
 */

const {
  JOURNEY_CHAPTERS,
  JOURNEY_STAGES,
  STAGE_TYPE_INFO,
  getRankForXp,
  getStageDefinition
} = require('./journeyData');
const { FIVE_LETTER_WORDS } = require('./content');
const { PALETTE } = require('./games/drawGuess');
const { evaluateGuess } = require('./games/wordDuel');
const { trUpper, isValidTurkishLetters, trFuzzyMatch, shuffleArray } = require('./turkish');

function createStageState(stageIndex, starterPid) {
  const def = getStageDefinition(stageIndex);
  const secondPid = starterPid === 'p1' ? 'p2' : 'p1';

  const base = {
    index: stageIndex,
    chapter: def.chapter,
    type: def.type,
    title: def.title,
    starter: starterPid,
    second: secondPid,
    turn: starterPid, // Şu an sıra kimde?
    step: 1,
    totalSteps: def.type === 'relayStory' ? 4 : 2,
    phase: 'active', // 'active' | 'done'
    earnedXp: 0,
    earnedStars: 0,
    summary: '',
    completedAt: null
  };

  if (def.type === 'coupleVote') {
    return {
      ...base,
      prompt: def.prompt,
      opts: def.opts,
      entries: { p1: null, p2: null } // { idx, note }
    };
  }

  if (def.type === 'secretChallenge') {
    return {
      ...base,
      prompt: def.prompt,
      opts: def.opts,
      subjectChoice: null,
      subjectHint: '',
      guesserChoice: null
    };
  }

  if (def.type === 'miniDraw') {
    return {
      ...base,
      word: def.word,
      strokes: [],
      revealedIdx: [],
      guesses: [],
      maxGuesses: 3,
      outcome: null
    };
  }

  if (def.type === 'secretWordStep') {
    return {
      ...base,
      suggestedHint: def.suggestedHint || '',
      target: null,
      hint: '',
      guesses: [],
      maxTries: 6,
      outcome: null
    };
  }

  if (def.type === 'relayStory') {
    return {
      ...base,
      starterText: def.starter,
      lines: [] // { from, text }
    };
  }

  // bossDuel -> roomEngine üzerinden gerçek masa oyunu başlatır
  return {
    ...base,
    gameId: def.gameId,
    gameConfig: def.gameConfig,
    desc: def.desc
  };
}

function initJourney() {
  return {
    xp: 0,
    stars: 0,
    streak: 0,
    currentStageIndex: 0,
    inStage: false, // true = şu an aktif aşama ekranı açık; false = Yolculuk Haritası
    stage: createStageState(0, 'p1'),
    completed: [], // [{ index, chapter, type, title, xp, stars, summary, memory, ts }]
    trophies: [] // [{ chapterId, icon, name }]
  };
}

function sanitizeStroke(raw) {
  if (!raw || !Array.isArray(raw.p) || raw.p.length < 2) return null;
  const c = Math.max(0, Math.min(PALETTE.length - 1, Number(raw.c) || 0));
  const w = [2, 5, 10].includes(Number(raw.w)) ? Number(raw.w) : 5;
  const pts = [];
  const limit = Math.min(raw.p.length, 240);
  for (let i = 0; i + 1 < limit; i += 2) {
    const x = Math.max(0, Math.min(320, Math.round(Number(raw.p[i]) || 0)));
    const y = Math.max(0, Math.min(220, Math.round(Number(raw.p[i + 1]) || 0)));
    pts.push(x, y);
  }
  return pts.length >= 2 ? { c, w, p: pts } : null;
}

function buildMask(word, revealedIdx) {
  const set = new Set(revealedIdx || []);
  return Array.from(word)
    .map((ch, idx) => (ch === ' ' ? ' ' : set.has(idx) ? ch : '_'))
    .join('');
}

function finishStage(journey, { bonusXp, stars, summary, memory }) {
  const st = journey.stage;
  st.phase = 'done';
  st.earnedXp += bonusXp;
  st.earnedStars = stars;
  st.summary = summary;
  st.completedAt = Date.now();

  journey.xp += bonusXp;
  journey.stars += stars;
  journey.streak += 1;

  journey.completed.push({
    index: st.index,
    chapter: st.chapter,
    type: st.type,
    title: st.title,
    xp: st.earnedXp,
    stars,
    summary,
    memory: memory || null,
    ts: st.completedAt
  });
  if (journey.completed.length > 60) {
    journey.completed = journey.completed.slice(-60);
  }

  // Bölüm sonu (5, 10, 15, 20, 25...) kupası
  if ((st.index + 1) % 5 === 0) {
    const ch = JOURNEY_CHAPTERS.find((c) => c.id === st.chapter);
    const trophy = ch
      ? { chapterId: ch.id, icon: ch.trophy, name: ch.trophyName }
      : { chapterId: st.chapter, icon: '🏆', name: `Bölüm ${st.chapter} Kupası` };
    if (!journey.trophies.some((t) => t.chapterId === trophy.chapterId)) {
      journey.trophies.push(trophy);
    }
  }
}

function advanceToNextStage(journey) {
  const nextIndex = journey.currentStageIndex + 1;
  // Her aşamada başlama sırası değişsin (p1 -> p2 -> p1...)
  const nextStarter = nextIndex % 2 === 0 ? 'p1' : 'p2';
  journey.currentStageIndex = nextIndex;
  journey.stage = createStageState(nextIndex, nextStarter);
}

function applyJourneyAction(journey, playerId, action) {
  if (!journey || !journey.stage) return { ok: false, error: 'Yolculuk bulunamadı.' };
  const j = JSON.parse(JSON.stringify(journey));
  const st = j.stage;

  // Aşama tamamlandıktan sonra sıradaki aşamaya geç
  if (action.type === 'ADVANCE_STAGE') {
    if (st.phase !== 'done') return { ok: false, error: 'Önce mevcut aşama tamamlansın.' };
    advanceToNextStage(j);
    j.inStage = action.openNext !== false;
    return { ok: true, journey: j };
  }

  if (st.phase !== 'active') {
    return { ok: false, error: 'Bu aşama zaten tamamlandı.' };
  }

  // SIKI SIRALI KURAL: Sadece sırası gelen oyuncu hamle yapabilir!
  if (playerId !== st.turn) {
    return { ok: false, error: 'Şu an sıra sevgilinde — onun hamlesi bekleniyor.' };
  }

  const other = playerId === 'p1' ? 'p2' : 'p1';

  // 1) GİZLİ KARAR (coupleVote)
  if (st.type === 'coupleVote' && action.type === 'VOTE') {
    const idx = Number(action.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= st.opts.length) {
      return { ok: false, error: 'Geçersiz seçenek.' };
    }
    const note = String(action.note || '').trim().slice(0, 90);
    st.entries[playerId] = { idx, note };

    if (st.step === 1) {
      j.xp += 15;
      st.earnedXp += 15;
      st.step = 2;
      st.turn = other;
      return { ok: true, journey: j };
    }

    const e1 = st.entries[st.starter];
    const e2 = st.entries[st.second];
    const same = e1.idx === e2.idx;
    finishStage(j, {
      bonusXp: same ? 45 : 20, // +15 adım 1 ile toplam 60 veya 35 XP
      stars: same ? 3 : 2,
      summary: same
        ? `Aynı tercihi yaptınız: "${st.opts[e1.idx]}" 💞`
        : `İki farklı tercih! "${st.opts[e1.idx]}" vs "${st.opts[e2.idx]}"`,
      memory: {
        kind: 'vote',
        prompt: st.prompt,
        p1Text: st.opts[st.entries.p1.idx],
        p1Note: st.entries.p1.note,
        p2Text: st.opts[st.entries.p2.idx],
        p2Note: st.entries.p2.note
      }
    });
    return { ok: true, journey: j };
  }

  // 2) BENİ BİL (secretChallenge)
  if (st.type === 'secretChallenge' && action.type === 'PICK') {
    const idx = Number(action.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= st.opts.length) {
      return { ok: false, error: 'Geçersiz seçenek.' };
    }
    if (st.step === 1) {
      st.subjectChoice = idx;
      st.subjectHint = String(action.hint || '').trim().slice(0, 70);
      j.xp += 15;
      st.earnedXp += 15;
      st.step = 2;
      st.turn = other;
      return { ok: true, journey: j };
    }

    st.guesserChoice = idx;
    const hit = st.guesserChoice === st.subjectChoice;
    finishStage(j, {
      bonusXp: hit ? 45 : 15,
      stars: hit ? 3 : 1,
      summary: hit
        ? `Tam isabet! "${st.opts[st.subjectChoice]}" cevabını bildin 🎯`
        : `Doğru cevap "${st.opts[st.subjectChoice]}" idi — güzel sohbet konusu!`,
      memory: {
        kind: 'challenge',
        prompt: st.prompt,
        answer: st.opts[st.subjectChoice],
        guess: st.opts[st.guesserChoice],
        hit
      }
    });
    return { ok: true, journey: j };
  }

  // 3) SIRALI ÇİZİM (miniDraw)
  if (st.type === 'miniDraw') {
    if (st.step === 1) {
      if (action.type === 'DRAW_STROKE') {
        if (st.strokes.length >= 65) return { ok: false, error: 'Çizgi sınırına ulaşıldı.' };
        const clean = sanitizeStroke(action.stroke);
        if (!clean) return { ok: false, error: 'Geçersiz çizgi.' };
        st.strokes.push(clean);
        return { ok: true, journey: j };
      }
      if (action.type === 'DRAW_UNDO') {
        if (st.strokes.length) st.strokes.pop();
        return { ok: true, journey: j };
      }
      if (action.type === 'DRAW_CLEAR') {
        st.strokes = [];
        return { ok: true, journey: j };
      }
      if (action.type === 'DRAW_SUBMIT') {
        if (st.strokes.length === 0) {
          return { ok: false, error: 'Göndermeden önce en az bir çizgi çizmelisin.' };
        }
        j.xp += 15;
        st.earnedXp += 15;
        st.step = 2;
        st.turn = other;
        return { ok: true, journey: j };
      }
      return { ok: false, error: 'Önce çizimini tamamlayıp gönder.' };
    }

    // Adım 2: Tahminci
    if (action.type === 'DRAW_HINT') {
      if (st.revealedIdx.length >= 2) return { ok: false, error: 'En fazla 2 harf ipucu açılabilir.' };
      const chars = Array.from(st.word);
      const hidden = [];
      chars.forEach((ch, i) => {
        if (ch !== ' ' && !st.revealedIdx.includes(i)) hidden.push(i);
      });
      if (hidden.length <= 1) return { ok: false, error: 'Daha fazla harf açılamaz.' };
      st.revealedIdx.push(hidden[Math.floor(Math.random() * hidden.length)]);
      return { ok: true, journey: j };
    }
    if (action.type === 'DRAW_GUESS') {
      const text = String(action.text || '').trim().slice(0, 50);
      if (!text) return { ok: false, error: 'Tahmin yazmalısın.' };
      const hit = trFuzzyMatch(text, st.word);
      st.guesses.push({ text, hit });
      if (hit) {
        st.outcome = 'solved';
        const stars = st.revealedIdx.length === 0 ? 3 : 2;
        finishStage(j, {
          bonusXp: stars === 3 ? 50 : 35,
          stars,
          summary: `Harika çizim, tam isabet! Kelime: "${st.word}" 🎨`,
          memory: { kind: 'draw', word: st.word, solved: true }
        });
      } else if (st.guesses.length >= st.maxGuesses) {
        st.outcome = 'outOfTries';
        finishStage(j, {
          bonusXp: 10,
          stars: 1,
          summary: `Tahmin hakkı doldu! Çizilen kelime: "${st.word}"`,
          memory: { kind: 'draw', word: st.word, solved: false }
        });
      }
      return { ok: true, journey: j };
    }
    if (action.type === 'DRAW_PASS') {
      st.outcome = 'skipped';
      finishStage(j, {
        bonusXp: 10,
        stars: 1,
        summary: `Pas geçildi. Çizilen kelime: "${st.word}"`,
        memory: { kind: 'draw', word: st.word, solved: false }
      });
      return { ok: true, journey: j };
    }
  }

  // 4) GİZLİ 5 HARF (secretWordStep)
  if (st.type === 'secretWordStep') {
    if (st.step === 1 && action.type === 'WORD_SET') {
      const word = action.random
        ? shuffleArray(FIVE_LETTER_WORDS)[0] || 'SEVGİ'
        : trUpper(String(action.word || '').trim());
      if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
        return { ok: false, error: 'Tam 5 harfli Türkçe bir kelime yazmalısın.' };
      }
      st.target = word;
      st.hint = String(action.hint || '').trim().slice(0, 60);
      j.xp += 15;
      st.earnedXp += 15;
      st.step = 2;
      st.turn = other;
      return { ok: true, journey: j };
    }

    if (st.step === 2 && action.type === 'WORD_GUESS') {
      const word = trUpper(String(action.word || '').trim());
      if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
        return { ok: false, error: 'Tam 5 Türkçe harf yazmalısın.' };
      }
      const ev = evaluateGuess(word, st.target);
      st.guesses.push({ word, eval: ev });

      if (word === st.target) {
        st.outcome = 'solved';
        const tries = st.guesses.length;
        const stars = tries <= 3 ? 3 : 2;
        finishStage(j, {
          bonusXp: tries <= 3 ? 55 : 35,
          stars,
          summary: `${tries}. denemede şifreyi kırdın! Kelime: ${st.target} 🔤`,
          memory: { kind: 'word', word: st.target, tries }
        });
      } else if (st.guesses.length >= st.maxTries) {
        st.outcome = 'failed';
        finishStage(j, {
          bonusXp: 10,
          stars: 1,
          summary: `6 deneme doldu — gizli kelime: ${st.target}`,
          memory: { kind: 'word', word: st.target, tries: null }
        });
      }
      return { ok: true, journey: j };
    }
  }

  // 5) ORTAK HİKÂYE (relayStory — 4 sıralı adım!)
  if (st.type === 'relayStory' && action.type === 'STORY_LINE') {
    const text = String(action.text || '').trim().slice(0, 180);
    if (text.length < 4) return { ok: false, error: 'Hikâyeyi devam ettirmek için en az birkaç kelime yaz.' };
    st.lines.push({ from: playerId, text });
    j.xp += 10;
    st.earnedXp += 10;

    if (st.lines.length >= st.totalSteps) {
      finishStage(j, {
        bonusXp: 25, // 4*10 + 25 = 65 XP!
        stars: 3,
        summary: '4 adımda harika bir ortak hikâye yazdınız! Anı Defteri’ne eklendi 📖',
        memory: {
          kind: 'story',
          title: st.title,
          starter: st.starterText,
          lines: st.lines
        }
      });
    } else {
      st.step = st.lines.length + 1;
      st.turn = other;
    }
    return { ok: true, journey: j };
  }

  return { ok: false, error: 'Bu aşama için geçersiz hamle.' };
}

function completeBossStage(journey, gameSummary) {
  if (!journey || !journey.stage || journey.stage.type !== 'bossDuel' || journey.stage.phase === 'done') {
    return;
  }
  finishStage(journey, {
    bonusXp: 100,
    stars: 3,
    summary: `Bölüm Finali tamamlandı! ${gameSummary || ''}`.trim(),
    memory: { kind: 'boss', title: journey.stage.title, summary: gameSummary || '' }
  });
  journey.inStage = true;
}

function awardFreePlayXp(journey, amount = 20) {
  if (!journey) return;
  journey.xp += amount;
}

function getPublicStageView(st, playerId) {
  if (!st) return null;
  const info = STAGE_TYPE_INFO[st.type] || { label: st.type, icon: '✨', howTo: [] };
  const base = {
    index: st.index,
    chapter: st.chapter,
    type: st.type,
    typeLabel: info.label,
    typeIcon: info.icon,
    howTo: info.howTo,
    title: st.title,
    starter: st.starter,
    second: st.second,
    turn: st.turn,
    isMyTurn: st.phase === 'active' && st.turn === playerId,
    step: st.step,
    totalSteps: st.totalSteps,
    phase: st.phase,
    earnedXp: st.earnedXp,
    earnedStars: st.earnedStars,
    summary: st.summary
  };

  if (st.type === 'coupleVote') {
    const reveal = st.phase === 'done';
    return {
      ...base,
      prompt: st.prompt,
      opts: st.opts,
      entries: reveal
        ? st.entries
        : {
            [playerId]: st.entries[playerId],
            [playerId === 'p1' ? 'p2' : 'p1']: null
          }
    };
  }

  if (st.type === 'secretChallenge') {
    const reveal = st.phase === 'done';
    const isStarter = playerId === st.starter;
    return {
      ...base,
      prompt: st.prompt,
      opts: st.opts,
      subjectHint: st.step >= 2 || isStarter ? st.subjectHint : '',
      subjectChoice: reveal || isStarter ? st.subjectChoice : null,
      guesserChoice: reveal ? st.guesserChoice : null
    };
  }

  if (st.type === 'miniDraw') {
    const isDrawer = playerId === st.starter;
    const revealWord = isDrawer || st.phase === 'done';
    return {
      ...base,
      palette: PALETTE,
      word: revealWord ? st.word : null,
      maskedWord: buildMask(st.word, st.revealedIdx),
      // Adım 1 bitmeden çizenin yarım çizimini bekleyen görmez; gönderince tam sanat eseri açılır!
      strokes: isDrawer || st.step >= 2 || st.phase === 'done' ? st.strokes : [],
      guesses: st.guesses,
      maxGuesses: st.maxGuesses,
      hintsLeft: Math.max(0, 2 - (st.revealedIdx || []).length),
      outcome: st.outcome
    };
  }

  if (st.type === 'secretWordStep') {
    const isSetter = playerId === st.starter;
    const revealTarget = isSetter || st.phase === 'done';
    return {
      ...base,
      suggestedHint: st.suggestedHint,
      hint: st.hint,
      target: revealTarget ? st.target : null,
      guesses: st.guesses,
      maxTries: st.maxTries,
      outcome: st.outcome
    };
  }

  if (st.type === 'relayStory') {
    return {
      ...base,
      starterText: st.starterText,
      lines: st.lines
    };
  }

  return {
    ...base,
    gameId: st.gameId,
    gameConfig: st.gameConfig,
    desc: st.desc
  };
}

function getPublicJourneyView(journey, playerId) {
  if (!journey) return null;
  const rank = getRankForXp(journey.xp || 0);
  const completedMap = {};
  for (const item of journey.completed || []) {
    completedMap[item.index] = item;
  }

  // Haritada gösterilecek bölümler (5 ana bölüm + açıldıysa sonsuz bölüm)
  const currentChapter = journey.stage ? journey.stage.chapter : 1;
  const chapters = JOURNEY_CHAPTERS.map((ch) => {
    const startIdx = (ch.id - 1) * 5;
    const stages = [];
    for (let i = 0; i < 5; i++) {
      const sIdx = startIdx + i;
      const def = JOURNEY_STAGES[sIdx];
      const done = completedMap[sIdx] || null;
      const status = done
        ? 'done'
        : sIdx === journey.currentStageIndex
        ? 'current'
        : 'locked';
      const info = STAGE_TYPE_INFO[def.type] || { icon: '✨', label: '' };
      stages.push({
        index: sIdx,
        number: sIdx + 1,
        title: def.title,
        type: def.type,
        typeLabel: info.label,
        icon: info.icon,
        status,
        stars: done ? done.stars : 0,
        xp: done ? done.xp : 0
      });
    }
    return {
      ...ch,
      unlocked: ch.id <= currentChapter,
      completed: stages.every((s) => s.status === 'done'),
      stages
    };
  });

  if (currentChapter > 5) {
    const startIdx = (currentChapter - 1) * 5;
    const stages = [];
    for (let i = 0; i < 5; i++) {
      const sIdx = startIdx + i;
      const def = getStageDefinition(sIdx);
      const done = completedMap[sIdx] || null;
      const info = STAGE_TYPE_INFO[def.type] || { icon: '✨', label: '' };
      stages.push({
        index: sIdx,
        number: sIdx + 1,
        title: def.title,
        type: def.type,
        typeLabel: info.label,
        icon: info.icon,
        status: done ? 'done' : sIdx === journey.currentStageIndex ? 'current' : 'locked',
        stars: done ? done.stars : 0,
        xp: done ? done.xp : 0
      });
    }
    chapters.push({
      id: currentChapter,
      title: `Bölüm ${currentChapter}: Sonsuz Macera`,
      subtitle: 'Bitmeyen sürpriz görevler ve ödüller',
      trophy: '🌟',
      trophyName: `Bölüm ${currentChapter} Kupası`,
      unlocked: true,
      completed: false,
      stages
    });
  }

  return {
    xp: journey.xp,
    stars: journey.stars,
    streak: journey.streak,
    rank,
    currentStageIndex: journey.currentStageIndex,
    inStage: Boolean(journey.inStage),
    stage: getPublicStageView(journey.stage, playerId),
    chapters,
    trophies: journey.trophies || [],
    memories: (journey.completed || []).slice().reverse().slice(0, 25)
  };
}

module.exports = {
  initJourney,
  applyJourneyAction,
  completeBossStage,
  awardFreePlayXp,
  getPublicJourneyView
};
