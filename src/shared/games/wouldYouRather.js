'use strict';

const { DILEMMAS } = require('../content');
const { shuffleArray } = require('../turkish');

const meta = {
  id: 'wouldYouRather',
  name: 'Hangisini Seçersin?',
  category: 'cift',
  badgeType: 'coop',
  tagline: 'İkilemler, kahkahalar ve çifte tahmin',
  desc: 'Tatlı ve absürt ikilemlerden kendi seçimini yap; Çifte Tahmin modunda sevgilinin ne seçeceğini de tahmin et.',
  avgTime: '3-5 dk',
  howToPlay: {
    goal: 'İkilemler arasında tercih yapıp hem ortak kararları hem de birbirinizin seçimini bilmek.',
    steps: [
      'Ekranda A ve B olmak üzere iki eğlenceli/zor seçenek görünür.',
      'Önce kendi tercihini (A veya B) seç.',
      'Çifte Tahmin modundaysan alttan "Sence sevgilin hangisini seçer?" kısmını da işaretleyip "Seçimimi Kilitle" butonuna bas.',
      'İkiniz de kilitlediğinde seçimler aynı anda açılır; aynı şıkkı seçmek +15 uyum puanı, sevgilinin seçimini bilmek +10 tahmin puanı verir.'
    ]
  },
  options: [
    {
      key: 'mode',
      label: 'Mod',
      choices: [
        { value: 'double', label: 'Çifte Tahmin' },
        { value: 'classic', label: 'Klasik İkilem' }
      ],
      default: 'double'
    },
    {
      key: 'category',
      label: 'Konu',
      choices: [
        { value: 'all', label: 'Karışık' },
        { value: 'romantik', label: 'Romantik' },
        { value: 'absurt', label: 'Absürt' },
        { value: 'yasam', label: 'Yaşam' }
      ],
      default: 'all'
    },
    {
      key: 'rounds',
      label: 'Tur',
      choices: [
        { value: 6, label: '6 Tur' },
        { value: 10, label: '10 Tur' }
      ],
      default: 6
    }
  ]
};

function init(config = {}) {
  const mode = config.mode === 'classic' ? 'classic' : 'double';
  const category = config.category || 'all';
  const totalRounds = Number(config.rounds) || 6;
  const pool =
    category === 'all' ? DILEMMAS : DILEMMAS.filter((d) => d.cat === category);

  const deck = shuffleArray(pool.length ? pool : DILEMMAS).slice(0, totalRounds);

  return {
    gameId: meta.id,
    config: { mode, category, rounds: deck.length },
    deck,
    roundIndex: 0,
    phase: 'pick', // 'pick' | 'reveal'
    picks: { p1: null, p2: null }, // 'a' | 'b'
    guesses: { p1: null, p2: null }, // diğerinin seçimi için tahmin
    sameCount: 0,
    predictScore: { p1: 0, p2: 0 },
    history: [],
    finished: false,
    result: null
  };
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));

  if (action.type === 'SUBMIT') {
    if (s.phase !== 'pick') return { ok: false, error: 'Seçim aşamasında değil.' };
    if (s.picks[playerId] !== null) return { ok: false, error: 'Seçimini zaten yaptın.' };
    const pick = action.pick;
    if (pick !== 'a' && pick !== 'b') return { ok: false, error: 'Geçersiz seçim.' };

    s.picks[playerId] = pick;
    if (s.config.mode === 'double') {
      const guess = action.guess;
      if (guess !== 'a' && guess !== 'b') {
        return { ok: false, error: 'Diğerinin seçimini de tahmin etmelisin.' };
      }
      s.guesses[playerId] = guess;
    }

    if (s.picks.p1 && s.picks.p2) {
      const same = s.picks.p1 === s.picks.p2;
      if (same) s.sameCount += 1;
      const p1Hit = s.config.mode === 'double' && s.guesses.p1 === s.picks.p2;
      const p2Hit = s.config.mode === 'double' && s.guesses.p2 === s.picks.p1;
      if (p1Hit) s.predictScore.p1 += 1;
      if (p2Hit) s.predictScore.p2 += 1;

      const d = s.deck[s.roundIndex];
      s.history.push({
        a: d.a,
        b: d.b,
        p1: s.picks.p1,
        p2: s.picks.p2,
        p1Hit,
        p2Hit,
        same
      });
      s.phase = 'reveal';
    }
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'reveal') return { ok: false, error: 'Önce bu tur bitsin.' };
    if (s.roundIndex + 1 >= s.deck.length) {
      s.finished = true;
      const coopPts = s.sameCount * 15 + (s.predictScore.p1 + s.predictScore.p2) * 10;
      let winner = 'coop';
      if (s.config.mode === 'double' && s.predictScore.p1 !== s.predictScore.p2) {
        winner = s.predictScore.p1 > s.predictScore.p2 ? 'p1' : 'p2';
      }
      s.result = {
        winner,
        summary: `${s.sameCount}/${s.deck.length} ortak karar` +
          (s.config.mode === 'double'
            ? ` • Tahminler: ${s.predictScore.p1} - ${s.predictScore.p2}`
            : ''),
        points: {
          p1: s.predictScore.p1 * 10,
          p2: s.predictScore.p2 * 10,
          coop: coopPts
        }
      };
    } else {
      s.roundIndex += 1;
      s.phase = 'pick';
      s.picks = { p1: null, p2: null };
      s.guesses = { p1: null, p2: null };
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const other = playerId === 'p1' ? 'p2' : 'p1';
  const hidden = state.phase === 'pick';
  return {
    gameId: state.gameId,
    config: state.config,
    roundIndex: state.roundIndex,
    totalRounds: state.deck.length,
    phase: state.phase,
    dilemma: state.deck[state.roundIndex] || null,
    myPick: state.picks[playerId],
    myGuess: state.guesses[playerId],
    otherReady: state.picks[other] !== null,
    picks: hidden ? null : state.picks,
    guesses: hidden ? null : state.guesses,
    sameCount: state.sameCount,
    predictScore: state.predictScore,
    history: state.history,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView };
