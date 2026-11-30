'use strict';

const meta = {
  id: 'superXox',
  name: 'Süper XOX',
  category: 'masa',
  badgeType: 'vs',
  tagline: 'Klasik 3×3, geniş 5×5 veya efsane 9×9 Süper XOX',
  desc: 'Süper XOX modunda oynadığın kare, sevgilinin hangi küçük tahtada oynayacağını belirler! Basit kural, derin zevk.',
  avgTime: '2-6 dk',
  howToPlay: {
    goal: 'Klasik 3×3’te 3’lü, Geniş 5×5’te 4’lü, Süper 9×9’da ise büyük tahtada 3 küçük kutuyu yan yana kazanmak.',
    steps: [
      '1. Oyuncu X, 2. Oyuncu O ile sırayla birer boş kareye dokunur.',
      'Süper 9×9 modunda 9 tane küçük 3×3 tahta vardır. Küçük bir tahtada 3’lü yapan o büyük bölgeyi tamamen kazanır.',
      'Önemli kural: Küçük tahtanın HANGİ köşesine/ortasına oynarsan (örneğin sağ üst), sevgilin bir sonraki hamleyi büyük tahtanın o yönündeki (sarı çerçeveli) küçük tahtasında yapmak zorundadır!',
      'Eğer yönlendirilen küçük tahta zaten kapanmışsa, sıradaki oyuncu istediği açık küçük tahtaya serbestçe oynayabilir.'
    ]
  },
  options: [
    {
      key: 'variant',
      label: 'Mod',
      choices: [
        { value: 'ultimate', label: 'Süper 9×9 (Ultimate)' },
        { value: 'wide5', label: 'Geniş 5×5 (4’lü)' },
        { value: 'classic3', label: 'Klasik 3×3' }
      ],
      default: 'ultimate'
    }
  ]
};

const LINES_3 = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

function checkLine3(arr) {
  for (const line of LINES_3) {
    const [a, b, c] = line;
    if (arr[a] && arr[a] !== 'D' && arr[a] === arr[b] && arr[a] === arr[c]) {
      return { winner: arr[a], line };
    }
  }
  return null;
}

function checkWide5Win(cells, idx, player) {
  const size = 5;
  const r = Math.floor(idx / size);
  const c = idx % size;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (const [dr, dc] of dirs) {
    const line = [idx];
    for (let s = 1; s < 4; s++) {
      const nr = r + dr * s;
      const nc = c + dc * s;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && cells[nr * size + nc] === player) {
        line.push(nr * size + nc);
      } else break;
    }
    for (let s = 1; s < 4; s++) {
      const nr = r - dr * s;
      const nc = c - dc * s;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && cells[nr * size + nc] === player) {
        line.push(nr * size + nc);
      } else break;
    }
    if (line.length >= 4) return line;
  }
  return null;
}

function init(config = {}) {
  const variant = ['ultimate', 'wide5', 'classic3'].includes(config.variant)
    ? config.variant
    : 'ultimate';

  if (variant === 'ultimate') {
    return {
      gameId: meta.id,
      config: { variant },
      boards: Array.from({ length: 9 }, () => Array(9).fill(null)),
      macro: Array(9).fill(null), // null | 'p1' | 'p2' | 'D'
      activeBoard: null, // null = herhangi açık tahta, 0..8 = zorunlu tahta
      turn: 'p1',
      moves: 0,
      lastMove: null,
      winLine: [],
      finished: false,
      result: null
    };
  }

  const size = variant === 'wide5' ? 5 : 3;
  return {
    gameId: meta.id,
    config: { variant, size },
    cells: Array(size * size).fill(null),
    turn: 'p1',
    moves: 0,
    lastMove: null,
    winLine: [],
    finished: false,
    result: null
  };
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  if (action.type !== 'MARK') return { ok: false, error: 'Geçersiz hamle.' };
  if (playerId !== state.turn) return { ok: false, error: 'Sıra diğer oyuncuda.' };

  const s = JSON.parse(JSON.stringify(state));

  if (s.config.variant === 'ultimate') {
    const bIdx = Number(action.board);
    const cIdx = Number(action.cell);
    if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx > 8 || !Number.isInteger(cIdx) || cIdx < 0 || cIdx > 8) {
      return { ok: false, error: 'Geçersiz kare.' };
    }
    if (s.activeBoard !== null && s.activeBoard !== bIdx) {
      return { ok: false, error: 'Vurgulanan küçük tahtada oynamalısın.' };
    }
    if (s.macro[bIdx] !== null) {
      return { ok: false, error: 'Bu küçük tahta zaten kapandı.' };
    }
    if (s.boards[bIdx][cIdx] !== null) {
      return { ok: false, error: 'Bu kare dolu.' };
    }

    s.boards[bIdx][cIdx] = playerId;
    s.moves += 1;
    s.lastMove = { board: bIdx, cell: cIdx };

    // Küçük tahta kazanıldı mı veya doldu mu?
    const miniWin = checkLine3(s.boards[bIdx]);
    if (miniWin) {
      s.macro[bIdx] = miniWin.winner;
    } else if (s.boards[bIdx].every((x) => x !== null)) {
      s.macro[bIdx] = 'D';
    }

    // Büyük tahta kazanıldı mı?
    const macroWin = checkLine3(s.macro);
    if (macroWin) {
      s.winLine = macroWin.line;
      s.finished = true;
      s.activeBoard = null;
      s.result = {
        winner: macroWin.winner,
        summary: `Süper XOX zaferi (${s.moves} hamle)!`,
        points: {
          p1: macroWin.winner === 'p1' ? 30 : 5,
          p2: macroWin.winner === 'p2' ? 30 : 5,
          coop: 0
        }
      };
      return { ok: true, state: s };
    }

    // Tüm küçük tahtalar kapandıysa en çok küçük tahta alan kazanır
    if (s.macro.every((m) => m !== null)) {
      const c1 = s.macro.filter((m) => m === 'p1').length;
      const c2 = s.macro.filter((m) => m === 'p2').length;
      const winner = c1 > c2 ? 'p1' : c2 > c1 ? 'p2' : 'draw';
      s.finished = true;
      s.activeBoard = null;
      s.result = {
        winner,
        summary: `Tahtalar doldu! Bölge skoru: ${c1} - ${c2}`,
        points: {
          p1: winner === 'p1' ? 25 : 10,
          p2: winner === 'p2' ? 25 : 10,
          coop: winner === 'draw' ? 10 : 0
        }
      };
      return { ok: true, state: s };
    }

    // Sonraki zorunlu tahta (eğer o tahta kapalıysa serbest seçim!)
    s.activeBoard = s.macro[cIdx] === null ? cIdx : null;
    s.turn = playerId === 'p1' ? 'p2' : 'p1';
    return { ok: true, state: s };
  }

  // Klasik 3x3 veya Geniş 5x5
  const idx = Number(action.cell);
  if (!Number.isInteger(idx) || idx < 0 || idx >= s.cells.length) {
    return { ok: false, error: 'Geçersiz kare.' };
  }
  if (s.cells[idx] !== null) return { ok: false, error: 'Bu kare dolu.' };

  s.cells[idx] = playerId;
  s.moves += 1;
  s.lastMove = { cell: idx };

  let winLine = null;
  if (s.config.variant === 'classic3') {
    const res = checkLine3(s.cells);
    if (res) winLine = res.line;
  } else {
    winLine = checkWide5Win(s.cells, idx, playerId);
  }

  if (winLine) {
    s.winLine = winLine;
    s.finished = true;
    s.result = {
      winner: playerId,
      summary: s.config.variant === 'wide5' ? '5×5 tahtada 4’lü sıra tamamlandı!' : '3’lü sıra tamamlandı!',
      points: {
        p1: playerId === 'p1' ? 20 : 5,
        p2: playerId === 'p2' ? 20 : 5,
        coop: 0
      }
    };
  } else if (s.cells.every((x) => x !== null)) {
    s.finished = true;
    s.result = {
      winner: 'draw',
      summary: 'Berabere bitti!',
      points: { p1: 10, p2: 10, coop: 10 }
    };
  } else {
    s.turn = playerId === 'p1' ? 'p2' : 'p1';
  }

  return { ok: true, state: s };
}

function getPublicView(state) {
  return state;
}

module.exports = { meta, init, reduce, getPublicView };
