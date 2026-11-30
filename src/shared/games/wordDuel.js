'use strict';

const { FIVE_LETTER_WORDS } = require('../content');
const { trUpper, isValidTurkishLetters, shuffleArray } = require('../turkish');

const meta = {
  id: 'wordDuel',
  name: 'Kelime Düellosu',
  category: 'kelime',
  badgeType: 'vs',
  tagline: '5 harfli Türkçe kelime avı (Sen Seç veya Yarış)',
  desc: 'İster kendi seçtiğin 5 harfli gizli kelimeyi sevgiline çözdür, ister aynı gizli kelimeyi daha az denemede bulmak için yarış!',
  avgTime: '3-5 dk',
  howToPlay: {
    goal: '5 harfli gizli Türkçe kelimeyi en fazla 6 denemede rakipten daha az hamlede bulmak.',
    steps: [
      'Ekrandaki Türkçe klavyeyle 5 harfli bir kelime yazıp "ONAY" tuşuna bas.',
      'YEŞİL kutu: Harf kelimede var ve yeri tam doğru. SARI kutu: Harf kelimede var ama yeri farklı. GRİ kutu: Harf kelimede yok.',
      'Aynı Kelime Yarışı’nda ikiniz aynı gizli kelimeyi çözersiniz; yandaki küçük renk ızgarasından sevgilinin kaçıncı satırda olduğunu canlı görürsün.',
      '"Sen Seç, O Bulsun" modunda 1. turda biriniz kendi seçtiği 5 harfli kelimeyi (istersen özel bir ipucuyla) kurar, 2. turda roller değişir!'
    ]
  },
  options: [
    {
      key: 'mode',
      label: 'Mod',
      choices: [
        { value: 'race', label: 'Aynı Kelime Yarışı' },
        { value: 'custom', label: 'Sen Seç, O Bulsun' }
      ],
      default: 'race'
    }
  ]
};

function evaluateGuess(guess, target) {
  const g = Array.from(trUpper(guess));
  const t = Array.from(trUpper(target));
  const res = new Array(5).fill('absent');
  const remaining = {};

  for (let i = 0; i < 5; i++) {
    if (g[i] === t[i]) {
      res[i] = 'correct';
    } else {
      remaining[t[i]] = (remaining[t[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'correct') continue;
    if (remaining[g[i]] > 0) {
      res[i] = 'present';
      remaining[g[i]] -= 1;
    }
  }
  return res;
}

function init(config = {}) {
  const mode = config.mode === 'custom' ? 'custom' : 'race';
  const picked = shuffleArray(FIVE_LETTER_WORDS)[0] || 'SEVGİ';

  if (mode === 'race') {
    return {
      gameId: meta.id,
      config: { mode },
      phase: 'play',
      target: picked,
      maxTries: 6,
      boards: {
        p1: { guesses: [], status: 'playing' }, // status: 'playing' | 'won' | 'lost'
        p2: { guesses: [], status: 'playing' }
      },
      finished: false,
      result: null
    };
  }

  // Custom: p1 kelime belirler, p2 çözer -> sonra roller değişir (2 tur)
  return {
    gameId: meta.id,
    config: { mode },
    phase: 'setWord', // 'setWord' | 'play' | 'roundEnd'
    round: 1,
    setter: 'p1',
    guesser: 'p2',
    target: null,
    hint: '',
    maxTries: 6,
    guesses: [],
    roundScores: { p1: null, p2: null }, // kaç denemede bildi (null = bilemedi)
    history: [],
    finished: false,
    result: null
  };
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));

  // MOD 1: AYNI KELİME YARIŞI
  if (s.config.mode === 'race') {
    if (action.type !== 'GUESS') return { ok: false, error: 'Geçersiz hamle.' };
    const board = s.boards[playerId];
    if (board.status !== 'playing') return { ok: false, error: 'Sen bu kelimeyi tamamladın.' };

    const word = trUpper(String(action.word || '').trim());
    if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
      return { ok: false, error: 'Tam 5 Türkçe harf yazmalısın.' };
    }

    const evalRow = evaluateGuess(word, s.target);
    board.guesses.push({ word, eval: evalRow });

    if (word === s.target) {
      board.status = 'won';
    } else if (board.guesses.length >= s.maxTries) {
      board.status = 'lost';
    }

    if (s.boards.p1.status !== 'playing' && s.boards.p2.status !== 'playing') {
      s.finished = true;
      const p1Won = s.boards.p1.status === 'won';
      const p2Won = s.boards.p2.status === 'won';
      const p1Tries = s.boards.p1.guesses.length;
      const p2Tries = s.boards.p2.guesses.length;

      let winner = 'draw';
      if (p1Won && !p2Won) winner = 'p1';
      else if (p2Won && !p1Won) winner = 'p2';
      else if (p1Won && p2Won) {
        if (p1Tries < p2Tries) winner = 'p1';
        else if (p2Tries < p1Tries) winner = 'p2';
      }

      s.result = {
        winner,
        summary: `Kelime: ${s.target} • Denemeler: ${p1Won ? p1Tries : 'X'}/6 vs ${p2Won ? p2Tries : 'X'}/6`,
        points: {
          p1: p1Won ? (7 - p1Tries) * 5 : 0,
          p2: p2Won ? (7 - p2Tries) * 5 : 0,
          coop: p1Won && p2Won ? 20 : 0
        }
      };
    }
    return { ok: true, state: s };
  }

  // MOD 2: SEN SEÇ, O BULSUN
  if (action.type === 'SET_WORD') {
    if (s.phase !== 'setWord') return { ok: false, error: 'Kelime belirleme aşamasında değil.' };
    if (playerId !== s.setter) return { ok: false, error: 'Kelimeyi diğer oyuncu seçiyor.' };

    let word = '';
    if (action.random) {
      word = shuffleArray(FIVE_LETTER_WORDS)[0] || 'SEVGİ';
    } else {
      word = trUpper(String(action.word || '').trim());
    }

    if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
      return { ok: false, error: 'Tam 5 harfli Türkçe bir kelime yazmalısın.' };
    }
    s.target = word;
    s.hint = String(action.hint || '').trim().slice(0, 40);
    s.guesses = [];
    s.phase = 'play';
    return { ok: true, state: s };
  }

  if (action.type === 'GUESS') {
    if (s.phase !== 'play') return { ok: false, error: 'Şu an tahmin yapılamaz.' };
    if (playerId !== s.guesser) return { ok: false, error: 'Tahmin sırası sende değil.' };

    const word = trUpper(String(action.word || '').trim());
    if (Array.from(word).length !== 5 || !isValidTurkishLetters(word)) {
      return { ok: false, error: 'Tam 5 Türkçe harf yazmalısın.' };
    }

    const evalRow = evaluateGuess(word, s.target);
    s.guesses.push({ word, eval: evalRow });

    const won = word === s.target;
    const lost = !won && s.guesses.length >= s.maxTries;
    if (won || lost) {
      s.roundScores[s.guesser] = won ? s.guesses.length : null;
      s.history.push({
        setter: s.setter,
        guesser: s.guesser,
        target: s.target,
        tries: won ? s.guesses.length : null
      });
      s.phase = 'roundEnd';
    }
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'roundEnd') return { ok: false, error: 'Önce bu tur bitsin.' };
    if (s.round === 1) {
      s.round = 2;
      s.setter = 'p2';
      s.guesser = 'p1';
      s.target = null;
      s.hint = '';
      s.guesses = [];
      s.phase = 'setWord';
    } else {
      s.finished = true;
      const t1 = s.roundScores.p1;
      const t2 = s.roundScores.p2;
      let winner = 'draw';
      if (t1 !== null && t2 === null) winner = 'p1';
      else if (t2 !== null && t1 === null) winner = 'p2';
      else if (t1 !== null && t2 !== null) {
        if (t1 < t2) winner = 'p1';
        else if (t2 < t1) winner = 'p2';
      }
      s.result = {
        winner,
        summary: `İki tur tamamlandı! Denemeler: ${t1 ? t1 + '/6' : 'Bilemedi'} vs ${t2 ? t2 + '/6' : 'Bilemedi'}`,
        points: {
          p1: t1 ? (7 - t1) * 5 : 0,
          p2: t2 ? (7 - t2) * 5 : 0,
          coop: t1 && t2 ? 20 : 0
        }
      };
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const other = playerId === 'p1' ? 'p2' : 'p1';

  if (state.config.mode === 'race') {
    const myBoard = state.boards[playerId];
    const otherBoard = state.boards[other];
    const revealTarget = state.finished || myBoard.status !== 'playing';

    return {
      gameId: state.gameId,
      config: state.config,
      phase: state.phase,
      maxTries: state.maxTries,
      myBoard,
      // Diğer oyuncunun harfleri oyun bitene kadar gizli, sadece renk ızgarası görünür!
      otherProgress: {
        status: otherBoard.status,
        rows: otherBoard.guesses.map((g) => ({
          word: state.finished ? g.word : null,
          eval: g.eval
        }))
      },
      target: revealTarget ? state.target : null,
      finished: state.finished,
      result: state.result
    };
  }

  const isSetter = playerId === state.setter;
  return {
    gameId: state.gameId,
    config: state.config,
    phase: state.phase,
    round: state.round,
    setter: state.setter,
    guesser: state.guesser,
    myRole: isSetter ? 'setter' : 'guesser',
    hint: state.hint,
    maxTries: state.maxTries,
    guesses: state.guesses,
    target: isSetter || state.phase === 'roundEnd' || state.finished ? state.target : null,
    roundScores: state.roundScores,
    history: state.history,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView, evaluateGuess };
