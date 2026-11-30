'use strict';

const { WORD_DECKS } = require('../content');
const { shuffleArray, trFuzzyMatch, trFoldAscii } = require('../turkish');

const meta = {
  id: 'secretWord',
  name: 'Gizli Kelime',
  category: 'kelime',
  badgeType: 'coop',
  tagline: 'Yasaklı kelimelere yakalanmadan ipucu ver, tahmin et',
  desc: 'Sırayla anlatıcı olun! Süresiz ve rahat: kısa ipuçları yaz, sevgilin az denemede gizli kelimeyi yakalasın.',
  avgTime: '4-6 dk',
  howToPlay: {
    goal: 'Takım olarak en az ipucu ve tahminle gizli kelimeleri bulmak (süre baskısı yok!).',
    steps: [
      'Her tur biriniz Anlatıcı, diğeriniz Tahminci olur ve her kelimede roller değişir.',
      'Anlatıcı gizli kelimeyi ve (Tabu modundaysa) kullanması yasak 3 kelimeyi görür; alttaki kutudan en fazla 6 kısa ipucu yazar.',
      'Tahminci gelen ipuçlarını okuyup toplam 5 hakkı içinde kelimeyi yazarak bulmaya çalışır (Türkçe karakterleri eksik yazsa bile kabul edilir).',
      'Kelime bilinirse ikiniz birlikte puan kazanırsınız; çok zor gelirse "Pas Geç" diyebilirsiniz.'
    ]
  },
  options: [
    {
      key: 'mode',
      label: 'Zorluk',
      choices: [
        { value: 'taboo', label: 'Tabu (3 Yasak Kelime)' },
        { value: 'chill', label: 'Rahat İpucu' }
      ],
      default: 'taboo'
    },
    {
      key: 'deck',
      label: 'Deste',
      choices: [
        { value: 'all', label: 'Karışık' },
        { value: 'cift', label: 'Aşk & Çift' },
        { value: 'gunluk', label: 'Günlük' },
        { value: 'yemek', label: 'Yemek' },
        { value: 'kultur', label: 'Kültür & Gezi' }
      ],
      default: 'all'
    },
    {
      key: 'rounds',
      label: 'Tur',
      choices: [
        { value: 6, label: '6 Kelime' },
        { value: 10, label: '10 Kelime' }
      ],
      default: 6
    }
  ]
};

function init(config = {}) {
  const mode = config.mode === 'chill' ? 'chill' : 'taboo';
  const deckKey = config.deck || 'all';
  const totalRounds = Number(config.rounds) || 6;

  let pool = [];
  if (deckKey === 'all') {
    pool = [].concat(...Object.values(WORD_DECKS));
  } else {
    pool = WORD_DECKS[deckKey] || WORD_DECKS.gunluk;
  }

  const cards = shuffleArray(pool).slice(0, totalRounds);

  return {
    gameId: meta.id,
    config: { mode, deck: deckKey, rounds: cards.length },
    cards,
    roundIndex: 0,
    giver: 'p1',
    phase: 'play', // 'play' | 'roundEnd'
    clues: [],
    guesses: [],
    maxGuesses: 5,
    roundOutcome: null, // 'solved' | 'skipped' | 'outOfTries'
    coopScore: 0,
    solvedCount: 0,
    history: [],
    finished: false,
    result: null
  };
}

function violatesTaboo(text, card, mode) {
  const folded = trFoldAscii(text);
  const wordFolded = trFoldAscii(card.word);
  if (wordFolded.length >= 3 && folded.includes(wordFolded)) {
    return card.word;
  }
  if (mode === 'taboo') {
    for (const banned of card.taboo) {
      const bf = trFoldAscii(banned);
      if (bf.length >= 3 && folded.includes(bf)) {
        return banned;
      }
    }
  }
  return null;
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));
  const card = s.cards[s.roundIndex];
  const guesser = s.giver === 'p1' ? 'p2' : 'p1';

  if (action.type === 'CLUE') {
    if (s.phase !== 'play') return { ok: false, error: 'Şu an ipucu verilemez.' };
    if (playerId !== s.giver) return { ok: false, error: 'Sadece anlatıcı ipucu verebilir.' };
    if (s.clues.length >= 6) return { ok: false, error: 'Bu turda en fazla 6 ipucu verilebilir.' };
    const text = String(action.text || '').trim().slice(0, 70);
    if (!text) return { ok: false, error: 'İpucu boş olamaz.' };

    const violation = violatesTaboo(text, card, s.config.mode);
    if (violation) {
      return { ok: false, error: `Yasak kelime içeriyor: "${violation}"` };
    }
    s.clues.push(text);
    return { ok: true, state: s };
  }

  if (action.type === 'GUESS') {
    if (s.phase !== 'play') return { ok: false, error: 'Şu an tahmin yapılamaz.' };
    if (playerId !== guesser) return { ok: false, error: 'Tahmin sırası sende değil.' };
    const text = String(action.text || '').trim().slice(0, 50);
    if (!text) return { ok: false, error: 'Tahmin yazmalısın.' };

    const hit = trFuzzyMatch(text, card.word);
    s.guesses.push({ text, hit });

    if (hit) {
      const pts = Math.max(10, 30 - (s.clues.length - 1) * 3 - (s.guesses.length - 1) * 2);
      s.coopScore += pts;
      s.solvedCount += 1;
      s.roundOutcome = 'solved';
      s.phase = 'roundEnd';
      s.history.push({ word: card.word, outcome: 'solved', pts, clues: s.clues.length });
    } else if (s.guesses.length >= s.maxGuesses) {
      s.roundOutcome = 'outOfTries';
      s.phase = 'roundEnd';
      s.history.push({ word: card.word, outcome: 'outOfTries', pts: 0, clues: s.clues.length });
    }
    return { ok: true, state: s };
  }

  if (action.type === 'PASS') {
    if (s.phase !== 'play') return { ok: false, error: 'Şu an pas geçilemez.' };
    s.roundOutcome = 'skipped';
    s.phase = 'roundEnd';
    s.history.push({ word: card.word, outcome: 'skipped', pts: 0, clues: s.clues.length });
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'roundEnd') return { ok: false, error: 'Önce bu kelime tamamlansın.' };
    if (s.roundIndex + 1 >= s.cards.length) {
      s.finished = true;
      s.result = {
        winner: 'coop',
        summary: `${s.solvedCount}/${s.cards.length} kelime bilindi • ${s.coopScore} ortak puan`,
        points: { p1: 0, p2: 0, coop: s.coopScore }
      };
    } else {
      s.roundIndex += 1;
      s.giver = s.giver === 'p1' ? 'p2' : 'p1';
      s.phase = 'play';
      s.clues = [];
      s.guesses = [];
      s.roundOutcome = null;
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const card = state.cards[state.roundIndex];
  const isGiver = playerId === state.giver;
  const showWord = isGiver || state.phase === 'roundEnd';

  return {
    gameId: state.gameId,
    config: state.config,
    roundIndex: state.roundIndex,
    totalRounds: state.cards.length,
    giver: state.giver,
    guesser: state.giver === 'p1' ? 'p2' : 'p1',
    myRole: isGiver ? 'giver' : 'guesser',
    phase: state.phase,
    word: showWord ? card.word : null,
    wordLength: card.word.length,
    wordMask: card.word
      .split('')
      .map((ch) => (ch === ' ' ? ' ' : '_'))
      .join(''),
    taboo: isGiver && state.config.mode === 'taboo' ? card.taboo : [],
    clues: state.clues,
    guesses: state.guesses,
    maxGuesses: state.maxGuesses,
    roundOutcome: state.roundOutcome,
    coopScore: state.coopScore,
    solvedCount: state.solvedCount,
    history: state.history,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView };
