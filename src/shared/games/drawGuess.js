'use strict';

const { WORD_DECKS } = require('../content');
const { shuffleArray, trFuzzyMatch } = require('../turkish');

const meta = {
  id: 'drawGuess',
  name: 'Çiz & Tahmin Et',
  category: 'yaratici',
  badgeType: 'coop',
  tagline: 'Ultra hafif vektör çizimle kelimeyi anlat',
  desc: 'Video ya da resim göndermeden, sadece minik çizgi koordinatlarıyla (~150 bayt!) çiz ve tahmin et. Zayıf internette bile yağ gibi akar.',
  avgTime: '4-6 dk',
  howToPlay: {
    goal: 'Biri parmağıyla veya fareyle gizli kelimeyi çizerken diğerinin çizimden kelimeyi bilmesi.',
    steps: [
      'Çizen oyuncu ekranın üstünde kendi gizli kelimesini görür; 6 renk ve 3 fırça kalınlığıyla beyaz tuvale çizer.',
      'Parmağını her kaldırdığında çizgin anında sevgilinin ekranında belirir (sadece birkaç bayt internet harcar!).',
      'Tahmin eden oyuncu çizimi izleyerek alttaki kutudan istediği kadar tahmin yazabilir.',
      'Zorlanırsa çizen oyuncu "Harf Aç" ile bir harf ipucu açabilir; kelime bilinince roller değişir!'
    ]
  },
  options: [
    {
      key: 'deck',
      label: 'Deste',
      choices: [
        { value: 'all', label: 'Karışık' },
        { value: 'gunluk', label: 'Günlük' },
        { value: 'cift', label: 'Aşk & Çift' },
        { value: 'yemek', label: 'Yemek' },
        { value: 'kultur', label: 'Kültür & Hayvan' }
      ],
      default: 'all'
    },
    {
      key: 'rounds',
      label: 'Tur',
      choices: [
        { value: 4, label: '4 Çizim' },
        { value: 6, label: '6 Çizim' },
        { value: 8, label: '8 Çizim' }
      ],
      default: 4
    }
  ]
};

const PALETTE = ['#231F20', '#D95D47', '#2A7B76', '#D99B26', '#4A6FA5', '#FAF6F0'];

function init(config = {}) {
  const deckKey = config.deck || 'all';
  const totalRounds = Number(config.rounds) || 4;
  let pool = [];
  if (deckKey === 'all') {
    pool = [].concat(...Object.values(WORD_DECKS));
  } else {
    pool = WORD_DECKS[deckKey] || WORD_DECKS.gunluk;
  }
  const drawable = pool.filter((item) => item.drawable !== false);
  const cards = shuffleArray(drawable.length ? drawable : pool).slice(0, totalRounds);

  return {
    gameId: meta.id,
    config: { deck: deckKey, rounds: cards.length },
    cards,
    roundIndex: 0,
    drawer: 'p1',
    phase: 'draw', // 'draw' | 'roundEnd'
    strokes: [], // { c: colorIdx, w: width, p: [x0, y0, x1, y1, ...] }
    revealedIdx: [], // açılmış harf indeksleri
    guesses: [],
    roundOutcome: null, // 'solved' | 'skipped'
    coopScore: 0,
    solvedCount: 0,
    history: [],
    finished: false,
    result: null
  };
}

function sanitizeStroke(raw) {
  if (!raw || !Array.isArray(raw.p) || raw.p.length < 2) return null;
  const c = Math.max(0, Math.min(PALETTE.length - 1, Number(raw.c) || 0));
  const w = [2, 5, 10].includes(Number(raw.w)) ? Number(raw.w) : 4;
  const pts = [];
  const limit = Math.min(raw.p.length, 240); // en fazla 120 nokta
  for (let i = 0; i + 1 < limit; i += 2) {
    const x = Math.max(0, Math.min(320, Math.round(Number(raw.p[i]) || 0)));
    const y = Math.max(0, Math.min(220, Math.round(Number(raw.p[i + 1]) || 0)));
    pts.push(x, y);
  }
  return pts.length >= 2 ? { c, w, p: pts } : null;
}

function buildMaskedWord(word, revealedIdx) {
  const set = new Set(revealedIdx);
  return Array.from(word)
    .map((ch, idx) => {
      if (ch === ' ') return ' ';
      return set.has(idx) ? ch : '_';
    })
    .join('');
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));
  const card = s.cards[s.roundIndex];
  const guesser = s.drawer === 'p1' ? 'p2' : 'p1';

  if (action.type === 'STROKE') {
    if (s.phase !== 'draw') return { ok: false, error: 'Çizim aşamasında değil.' };
    if (playerId !== s.drawer) return { ok: false, error: 'Çizim sırası diğer oyuncuda.' };
    if (s.strokes.length >= 70) return { ok: false, error: 'Çizgi sınırına ulaşıldı.' };
    const clean = sanitizeStroke(action.stroke);
    if (!clean) return { ok: false, error: 'Geçersiz çizgi.' };
    s.strokes.push(clean);
    return { ok: true, state: s };
  }

  if (action.type === 'UNDO') {
    if (s.phase !== 'draw' || playerId !== s.drawer) return { ok: false, error: 'Geri alınamaz.' };
    if (s.strokes.length > 0) s.strokes.pop();
    return { ok: true, state: s };
  }

  if (action.type === 'CLEAR') {
    if (s.phase !== 'draw' || playerId !== s.drawer) return { ok: false, error: 'Temizlenemez.' };
    s.strokes = [];
    return { ok: true, state: s };
  }

  if (action.type === 'HINT') {
    if (s.phase !== 'draw' || playerId !== s.drawer) return { ok: false, error: 'İpucu sadece çizen verebilir.' };
    const chars = Array.from(card.word);
    const hidden = [];
    chars.forEach((ch, idx) => {
      if (ch !== ' ' && !s.revealedIdx.includes(idx)) hidden.push(idx);
    });
    if (hidden.length <= 1) return { ok: false, error: 'Daha fazla harf açılamaz.' };
    const pick = hidden[Math.floor(Math.random() * hidden.length)];
    s.revealedIdx.push(pick);
    return { ok: true, state: s };
  }

  if (action.type === 'GUESS') {
    if (s.phase !== 'draw') return { ok: false, error: 'Şu an tahmin yapılamaz.' };
    if (playerId !== guesser) return { ok: false, error: 'Kendi çizimine tahmin yazamazsın.' };
    const text = String(action.text || '').trim().slice(0, 50);
    if (!text) return { ok: false, error: 'Tahmin yazmalısın.' };

    const hit = trFuzzyMatch(text, card.word);
    s.guesses.push({ text, hit });
    if (s.guesses.length > 18) s.guesses = s.guesses.slice(-18);

    if (hit) {
      const pts = Math.max(10, 25 - s.revealedIdx.length * 4);
      s.coopScore += pts;
      s.solvedCount += 1;
      s.roundOutcome = 'solved';
      s.phase = 'roundEnd';
      s.history.push({ word: card.word, outcome: 'solved', pts });
    }
    return { ok: true, state: s };
  }

  if (action.type === 'PASS') {
    if (s.phase !== 'draw') return { ok: false, error: 'Şu an pas geçilemez.' };
    s.roundOutcome = 'skipped';
    s.phase = 'roundEnd';
    s.history.push({ word: card.word, outcome: 'skipped', pts: 0 });
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'roundEnd') return { ok: false, error: 'Önce bu tur bitsin.' };
    if (s.roundIndex + 1 >= s.cards.length) {
      s.finished = true;
      s.result = {
        winner: 'coop',
        summary: `${s.solvedCount}/${s.cards.length} çizim bilindi • ${s.coopScore} ortak puan`,
        points: { p1: 0, p2: 0, coop: s.coopScore }
      };
    } else {
      s.roundIndex += 1;
      s.drawer = s.drawer === 'p1' ? 'p2' : 'p1';
      s.phase = 'draw';
      s.strokes = [];
      s.revealedIdx = [];
      s.guesses = [];
      s.roundOutcome = null;
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const card = state.cards[state.roundIndex];
  const isDrawer = playerId === state.drawer;
  const showWord = isDrawer || state.phase === 'roundEnd';
  return {
    gameId: state.gameId,
    config: state.config,
    palette: PALETTE,
    roundIndex: state.roundIndex,
    totalRounds: state.cards.length,
    drawer: state.drawer,
    guesser: state.drawer === 'p1' ? 'p2' : 'p1',
    myRole: isDrawer ? 'drawer' : 'guesser',
    phase: state.phase,
    word: showWord ? card.word : null,
    maskedWord: buildMaskedWord(card.word, state.revealedIdx),
    strokes: state.strokes,
    guesses: state.guesses,
    roundOutcome: state.roundOutcome,
    coopScore: state.coopScore,
    solvedCount: state.solvedCount,
    history: state.history,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView, PALETTE };
