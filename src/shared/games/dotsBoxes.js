'use strict';

const meta = {
  id: 'dotsBoxes',
  name: 'Noktalar ve Kutular',
  category: 'masa',
  badgeType: 'vs',
  tagline: 'Çizgi çek, kareyi kapat, ekstra hamle kazan',
  desc: 'Okul defterlerinin vazgeçilmezi! Her çizgi ~40 bayt veri harcar. Bir kutuyu tamamlayan hem puan hem yeni hamle kazanır.',
  avgTime: '3-5 dk',
  howToPlay: {
    goal: 'Tüm noktalar birleştiğinde tahtada kendi harfinle en fazla kareyi (kutuyu) kapatmış olmak.',
    steps: [
      'Sıra sendeyken iki nokta arasındaki kesikli çizgilerden birine dokunarak o kenarı çiz.',
      'Bir karenin 4. ve son kenarını kapatan oyuncu o kutuyu kazanır (kutu kendi rengi ve baş harfiyle boyanır).',
      'Önemli kural: Kutu kapattığında sıra SENDE KALIR ve bir çizgi daha çekme hakkı kazanırsın! Zincirleme kutu toplayabilirsin.',
      'İpucu: Bir kutunun 3. kenarını çizmek rakibine o kutuyu hediye eder — dikkatli hamle yap!'
    ]
  },
  options: [
    {
      key: 'size',
      label: 'Izgara',
      choices: [
        { value: 4, label: 'Hızlı 4×4 (16 Kutu)' },
        { value: 5, label: 'Klasik 5×5 (25 Kutu)' },
        { value: 6, label: 'Büyük 6×6 (36 Kutu)' }
      ],
      default: 4
    }
  ]
};

function init(config = {}) {
  const size = [4, 5, 6].includes(Number(config.size)) ? Number(config.size) : 4;
  return {
    gameId: meta.id,
    config: { size },
    // h: (size+1) x size yatay kenarlar
    h: Array.from({ length: size + 1 }, () => Array(size).fill(null)),
    // v: size x (size+1) dikey kenarlar
    v: Array.from({ length: size }, () => Array(size + 1).fill(null)),
    // boxes: size x size
    boxes: Array.from({ length: size }, () => Array(size).fill(null)),
    scores: { p1: 0, p2: 0 },
    turn: 'p1',
    lastEdge: null,
    finished: false,
    result: null
  };
}

function isBoxClosed(h, v, r, c) {
  return Boolean(h[r][c] && h[r + 1][c] && v[r][c] && v[r][c + 1]);
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  if (action.type !== 'EDGE') return { ok: false, error: 'Geçersiz hamle.' };
  if (playerId !== state.turn) return { ok: false, error: 'Sıra diğer oyuncuda.' };

  const s = JSON.parse(JSON.stringify(state));
  const { dir } = action;
  const r = Number(action.r);
  const c = Number(action.c);
  const size = s.config.size;

  if (dir === 'h') {
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > size || c < 0 || c >= size) {
      return { ok: false, error: 'Geçersiz kenar.' };
    }
    if (s.h[r][c] !== null) return { ok: false, error: 'Bu çizgi zaten çekildi.' };
    s.h[r][c] = playerId;
  } else if (dir === 'v') {
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= size || c < 0 || c > size) {
      return { ok: false, error: 'Geçersiz kenar.' };
    }
    if (s.v[r][c] !== null) return { ok: false, error: 'Bu çizgi zaten çekildi.' };
    s.v[r][c] = playerId;
  } else {
    return { ok: false, error: 'Geçersiz yön.' };
  }

  s.lastEdge = { dir, r, c };

  // Kapanan kutuları kontrol et
  let claimed = 0;
  for (let br = 0; br < size; br++) {
    for (let bc = 0; bc < size; bc++) {
      if (s.boxes[br][bc] === null && isBoxClosed(s.h, s.v, br, bc)) {
        s.boxes[br][bc] = playerId;
        s.scores[playerId] += 1;
        claimed += 1;
      }
    }
  }

  const totalBoxes = size * size;
  if (s.scores.p1 + s.scores.p2 >= totalBoxes) {
    s.finished = true;
    const winner = s.scores.p1 > s.scores.p2 ? 'p1' : s.scores.p2 > s.scores.p1 ? 'p2' : 'draw';
    s.result = {
      winner,
      summary: `Kutu skoru: ${s.scores.p1} - ${s.scores.p2}`,
      points: {
        p1: winner === 'p1' ? 25 : winner === 'draw' ? 12 : 5,
        p2: winner === 'p2' ? 25 : winner === 'draw' ? 12 : 5,
        coop: 0
      }
    };
  } else if (claimed === 0) {
    s.turn = playerId === 'p1' ? 'p2' : 'p1';
  }

  return { ok: true, state: s };
}

function getPublicView(state) {
  return state;
}

module.exports = { meta, init, reduce, getPublicView };
