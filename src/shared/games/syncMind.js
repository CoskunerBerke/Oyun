'use strict';

const { SYNC_MIND_PROMPTS } = require('../content');
const { shuffleArray, trFuzzyMatch } = require('../turkish');

const meta = {
  id: 'syncMind',
  name: 'Aynı Kafada mıyız?',
  category: 'cift',
  badgeType: 'coop',
  tagline: 'Aynı cevabı gizlice seçip telepati yakalayın',
  desc: 'İkiniz de gizlice cevabınızı verin, aynı anda açılsın. Seçenekli ya da serbest yazma moduyla uyumunuzu ölçün.',
  avgTime: '3-5 dk',
  howToPlay: {
    goal: 'Birbirinizden habersiz aynı cevabı verip en yüksek Telepati Uyum puanını yakalamak.',
    steps: [
      'Ekranda ikiniz için ortak bir soru çıkar.',
      'Seçenekli modda 4 şıktan birine dokunun; Serbest Yazma modunda aklınıza ilk geleni yazıp "Cevabı Kilitle" deyin.',
      'Diğer oyuncu cevabını kilitleyene kadar seçimler gizli kalır, ikiniz de hazır olunca aynı anda açılır.',
      'Aynı cevabı verdiyseniz +20 puan ve seri kazanırsınız! Serbest modda cevaplarınız yakınsa birlikte "Yaklaştık (+10)" oylayabilirsiniz.'
    ]
  },
  options: [
    {
      key: 'style',
      label: 'Oynanış',
      choices: [
        { value: 'options', label: 'Seçenekli' },
        { value: 'free', label: 'Serbest Yazma' }
      ],
      default: 'options'
    },
    {
      key: 'category',
      label: 'Konu',
      choices: [
        { value: 'all', label: 'Karışık' },
        { value: 'romantik', label: 'Romantik' },
        { value: 'eglenceli', label: 'Eğlenceli' },
        { value: 'gunluk', label: 'Günlük' },
        { value: 'derin', label: 'Derin' }
      ],
      default: 'all'
    },
    {
      key: 'rounds',
      label: 'Tur',
      choices: [
        { value: 5, label: '5 Tur' },
        { value: 8, label: '8 Tur' },
        { value: 12, label: '12 Tur' }
      ],
      default: 5
    }
  ]
};

function init(config = {}) {
  const style = config.style === 'free' ? 'free' : 'options';
  const category = config.category || 'all';
  const totalRounds = Number(config.rounds) || 5;

  const pool =
    category === 'all'
      ? SYNC_MIND_PROMPTS
      : SYNC_MIND_PROMPTS.filter((p) => p.cat === category);

  const deck = shuffleArray(pool.length ? pool : SYNC_MIND_PROMPTS).slice(0, totalRounds);

  return {
    gameId: meta.id,
    config: { style, category, rounds: deck.length },
    deck,
    roundIndex: 0,
    phase: 'answer', // 'answer' | 'judge' (free mode) | 'reveal'
    answers: { p1: null, p2: null },
    judgeVotes: { p1: null, p2: null }, // 'exact' | 'close' | 'diff'
    history: [],
    coopScore: 0,
    streak: 0,
    bestStreak: 0,
    finished: false,
    result: null
  };
}

function finalizeRound(state, matchLevel) {
  const prompt = state.deck[state.roundIndex];
  const points = matchLevel === 'exact' ? 20 : matchLevel === 'close' ? 10 : 0;
  state.coopScore += points;
  if (matchLevel === 'exact' || matchLevel === 'close') {
    state.streak += 1;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
  } else {
    state.streak = 0;
  }

  state.history.push({
    q: prompt.q,
    p1: state.answers.p1,
    p2: state.answers.p2,
    matchLevel,
    points
  });
  state.phase = 'reveal';
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));
  const prompt = s.deck[s.roundIndex];

  if (action.type === 'ANSWER') {
    if (s.phase !== 'answer') return { ok: false, error: 'Şu an cevap aşamasında değil.' };
    if (s.answers[playerId] !== null) return { ok: false, error: 'Cevabını zaten gönderdin.' };

    if (s.config.style === 'options') {
      const idx = Number(action.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= prompt.opts.length) {
        return { ok: false, error: 'Geçersiz seçenek.' };
      }
      s.answers[playerId] = prompt.opts[idx];
    } else {
      const text = String(action.text || '').trim().slice(0, 60);
      if (!text) return { ok: false, error: 'Boş cevap gönderilemez.' };
      s.answers[playerId] = text;
    }

    if (s.answers.p1 !== null && s.answers.p2 !== null) {
      if (s.config.style === 'options') {
        finalizeRound(s, s.answers.p1 === s.answers.p2 ? 'exact' : 'diff');
      } else if (trFuzzyMatch(s.answers.p1, s.answers.p2)) {
        finalizeRound(s, 'exact');
      } else {
        s.phase = 'judge';
      }
    }
    return { ok: true, state: s };
  }

  if (action.type === 'JUDGE') {
    if (s.phase !== 'judge') return { ok: false, error: 'Değerlendirme aşamasında değil.' };
    const vote = action.vote;
    if (!['exact', 'close', 'diff'].includes(vote)) return { ok: false, error: 'Geçersiz oy.' };
    s.judgeVotes[playerId] = vote;
    // Tek oyuncunun oyu bile yeterli veya ikisi de oylayınca ortalama al (zayıf internette akıcı olsun: iki oy ya da doğrudan onay)
    const v1 = s.judgeVotes.p1;
    const v2 = s.judgeVotes.p2;
    if (v1 && v2) {
      const rank = { exact: 2, close: 1, diff: 0 };
      const avg = (rank[v1] + rank[v2]) / 2;
      const finalLevel = avg >= 1.5 ? 'exact' : avg >= 0.5 ? 'close' : 'diff';
      finalizeRound(s, finalLevel);
    }
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'reveal') return { ok: false, error: 'Önce bu tur tamamlansın.' };
    if (s.roundIndex + 1 >= s.deck.length) {
      s.finished = true;
      const maxScore = s.deck.length * 20;
      const pct = maxScore > 0 ? Math.round((s.coopScore / maxScore) * 100) : 0;
      s.result = {
        winner: 'coop',
        summary: `Telepati uyumu %${pct} • ${s.coopScore}/${maxScore} puan (En iyi seri: ${s.bestStreak})`,
        points: { p1: 0, p2: 0, coop: s.coopScore }
      };
    } else {
      s.roundIndex += 1;
      s.phase = 'answer';
      s.answers = { p1: null, p2: null };
      s.judgeVotes = { p1: null, p2: null };
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const other = playerId === 'p1' ? 'p2' : 'p1';
  const prompt = state.deck[state.roundIndex] || null;
  const hiddenPhase = state.phase === 'answer';

  return {
    gameId: state.gameId,
    config: state.config,
    roundIndex: state.roundIndex,
    totalRounds: state.deck.length,
    phase: state.phase,
    prompt,
    myAnswer: state.answers[playerId],
    otherAnswered: state.answers[other] !== null,
    answers: hiddenPhase
      ? { [playerId]: state.answers[playerId], [other]: null }
      : state.answers,
    judgeVotes: state.judgeVotes,
    history: state.history,
    coopScore: state.coopScore,
    streak: state.streak,
    bestStreak: state.bestStreak,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView };
