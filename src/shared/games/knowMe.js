'use strict';

const { KNOW_ME_QUESTIONS } = require('../content');
const { shuffleArray } = require('../turkish');

const meta = {
  id: 'knowMe',
  name: 'Beni Ne Kadar Tanıyorsun?',
  category: 'cift',
  badgeType: 'mix',
  tagline: 'Sırayla birbirinizin gerçek cevabını tahmin edin',
  desc: 'Her tur biriniz kendi cevabını gizlice işaretler, diğeriniz onu ne kadar tanıdığını kanıtlar.',
  avgTime: '4-6 dk',
  howToPlay: {
    goal: 'Sevgilinin soruya vereceği gerçek cevabı doğru tahmin ederek en çok isabeti yakalamak.',
    steps: [
      'Her tur soru birinizin hakkında olur (üstteki şeritte kimin hakkında olduğu yazar).',
      'Soru SENİN hakkındaysa kendin için doğru olan şıkkı gizlice işaretle.',
      'Soru SEVGİLİN hakkındaysa, onun hangi şıkkı seçeceğini tahmin edip işaretle.',
      'İkiniz de seçince cevaplar aynı anda açılır; tahmin doğruysa tahminci 1 puan alır ve sonraki tur roller değişir!'
    ]
  },
  options: [
    {
      key: 'category',
      label: 'Deste',
      choices: [
        { value: 'all', label: 'Karışık' },
        { value: 'tatli', label: 'Tatlı' },
        { value: 'eglenceli', label: 'Eğlenceli' },
        { value: 'derin', label: 'Derin' }
      ],
      default: 'all'
    },
    {
      key: 'rounds',
      label: 'Tur',
      choices: [
        { value: 6, label: '6 Tur (3+3)' },
        { value: 10, label: '10 Tur (5+5)' }
      ],
      default: 6
    }
  ]
};

function init(config = {}) {
  const category = config.category || 'all';
  const totalRounds = Number(config.rounds) || 6;
  const pool =
    category === 'all'
      ? KNOW_ME_QUESTIONS
      : KNOW_ME_QUESTIONS.filter((q) => q.cat === category);

  const deck = shuffleArray(pool.length ? pool : KNOW_ME_QUESTIONS).slice(0, totalRounds);

  return {
    gameId: meta.id,
    config: { category, rounds: deck.length },
    deck,
    roundIndex: 0,
    subject: 'p1', // Bu tur kimin hakkında?
    phase: 'pick', // 'pick' | 'reveal'
    subjectChoice: null,
    guesserChoice: null,
    scores: { p1: 0, p2: 0 },
    history: [],
    finished: false,
    result: null
  };
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));
  const q = s.deck[s.roundIndex];
  const guesser = s.subject === 'p1' ? 'p2' : 'p1';

  if (action.type === 'PICK') {
    if (s.phase !== 'pick') return { ok: false, error: 'Seçim aşamasında değil.' };
    const idx = Number(action.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= q.opts.length) {
      return { ok: false, error: 'Geçersiz seçenek.' };
    }

    if (playerId === s.subject) {
      if (s.subjectChoice !== null) return { ok: false, error: 'Cevabını zaten seçtin.' };
      s.subjectChoice = idx;
    } else if (playerId === guesser) {
      if (s.guesserChoice !== null) return { ok: false, error: 'Tahminini zaten seçtin.' };
      s.guesserChoice = idx;
    }

    if (s.subjectChoice !== null && s.guesserChoice !== null) {
      const correct = s.subjectChoice === s.guesserChoice;
      if (correct) {
        s.scores[guesser] += 1;
      }
      s.history.push({
        subject: s.subject,
        guesser,
        q: q.q,
        subjectText: q.opts[s.subjectChoice],
        guesserText: q.opts[s.guesserChoice],
        correct
      });
      s.phase = 'reveal';
    }
    return { ok: true, state: s };
  }

  if (action.type === 'NEXT') {
    if (s.phase !== 'reveal') return { ok: false, error: 'Önce bu tur tamamlansın.' };
    if (s.roundIndex + 1 >= s.deck.length) {
      s.finished = true;
      const totalHits = s.scores.p1 + s.scores.p2;
      let winner = 'draw';
      if (s.scores.p1 > s.scores.p2) winner = 'p1';
      else if (s.scores.p2 > s.scores.p1) winner = 'p2';
      s.result = {
        winner,
        summary: `Toplam ${totalHits}/${s.deck.length} isabetli tahmin!`,
        points: { p1: s.scores.p1 * 10, p2: s.scores.p2 * 10, coop: totalHits * 10 }
      };
    } else {
      s.roundIndex += 1;
      s.subject = s.subject === 'p1' ? 'p2' : 'p1';
      s.phase = 'pick';
      s.subjectChoice = null;
      s.guesserChoice = null;
    }
    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const isSubject = playerId === state.subject;
  const guesser = state.subject === 'p1' ? 'p2' : 'p1';
  const hidden = state.phase === 'pick';

  return {
    gameId: state.gameId,
    config: state.config,
    roundIndex: state.roundIndex,
    totalRounds: state.deck.length,
    subject: state.subject,
    guesser,
    myRole: isSubject ? 'subject' : 'guesser',
    phase: state.phase,
    question: state.deck[state.roundIndex] || null,
    myChoice: isSubject ? state.subjectChoice : state.guesserChoice,
    otherReady: isSubject ? state.guesserChoice !== null : state.subjectChoice !== null,
    subjectChoice: hidden ? null : state.subjectChoice,
    guesserChoice: hidden ? null : state.guesserChoice,
    scores: state.scores,
    history: state.history,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView };
