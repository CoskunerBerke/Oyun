'use strict';

const meta = {
  id: 'connectFour',
  name: 'Dörtlü Sıra',
  category: 'masa',
  badgeType: 'vs',
  tagline: 'Pullarını bırak, yatay/dikey/çapraz 4’lü kur',
  desc: 'Klasik strateji oyunu! İster standart 7×6 tahtada, ister hızlı 6×5’te, ister rastgele engelli tahtada oyna.',
  avgTime: '2-4 dk',
  howToPlay: {
    goal: 'Kendi rengindeki 4 pulu yatay, dikey veya çapraz olarak ilk yan yana getiren oyuncu kazanır.',
    steps: [
      'Sıra sendeyken tahtadaki herhangi bir sütuna dokun — pulun yerçekimiyle o sütunun en alt boş gözüne düşer.',
      '1. Oyuncu kırmızı (terracotta), 2. Oyuncu sarı pulla oynar; sırayla birer hamle yaparsınız.',
      'Hem kendi 4’lünü kurmaya çalış hem de sevgilinin 3’lü tehdidini engelleyerek önünü kes!',
      'Engelli Tahta modunda koyu taş bloklar sabit engeldir; pullar onların üstünde durabilir.'
    ]
  },
  options: [
    {
      key: 'variant',
      label: 'Tahta',
      choices: [
        { value: 'classic', label: 'Klasik 7×6' },
        { value: 'mini', label: 'Hızlı 6×5' },
        { value: 'obstacles', label: 'Engelli Tahta' }
      ],
      default: 'classic'
    }
  ]
};

function createBoard(rows, cols, withObstacles) {
  const board = Array.from({ length: rows }, () => Array(cols).fill(null));
  if (withObstacles) {
    // Simetrik 4 engel hücresi (en üst satır hariç, ortalarda)
    const pairs = [];
    const mid = Math.floor(cols / 2);
    for (let r = 2; r < rows; r++) {
      for (let c = 0; c < mid; c++) {
        pairs.push([r, c]);
      }
    }
    // Rastgele 2 simetrik çift seç (toplam 4 engel)
    for (let k = 0; k < 2 && pairs.length > 0; k++) {
      const idx = Math.floor(Math.random() * pairs.length);
      const [r, c] = pairs.splice(idx, 1)[0];
      board[r][c] = 'X';
      board[r][cols - 1 - c] = 'X';
    }
  }
  return board;
}

function init(config = {}) {
  const variant = ['classic', 'mini', 'obstacles'].includes(config.variant)
    ? config.variant
    : 'classic';
  const rows = variant === 'mini' ? 5 : 6;
  const cols = variant === 'mini' ? 6 : 7;

  return {
    gameId: meta.id,
    config: { variant, rows, cols },
    board: createBoard(rows, cols, variant === 'obstacles'),
    turn: 'p1',
    moves: 0,
    lastMove: null,
    winCells: [],
    finished: false,
    result: null
  };
}

function findWinLine(board, r, c, player) {
  const rows = board.length;
  const cols = board[0].length;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];

  for (const [dr, dc] of dirs) {
    const cells = [[r, c]];
    for (let step = 1; step < 4; step++) {
      const nr = r + dr * step;
      const nc = c + dc * step;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc] === player) {
        cells.push([nr, nc]);
      } else break;
    }
    for (let step = 1; step < 4; step++) {
      const nr = r - dr * step;
      const nc = c - dc * step;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc] === player) {
        cells.push([nr, nc]);
      } else break;
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

function hasAnyValidMove(board) {
  const rows = board.length;
  const cols = board[0].length;
  for (let c = 0; c < cols; c++) {
    for (let r = rows - 1; r >= 0; r--) {
      if (board[r][c] === null) return true;
    }
  }
  return false;
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  if (action.type !== 'DROP') return { ok: false, error: 'Geçersiz hamle.' };
  if (playerId !== state.turn) return { ok: false, error: 'Sıra diğer oyuncuda.' };

  const s = JSON.parse(JSON.stringify(state));
  const col = Number(action.col);
  if (!Number.isInteger(col) || col < 0 || col >= s.config.cols) {
    return { ok: false, error: 'Geçersiz sütun.' };
  }

  let targetRow = -1;
  for (let r = s.config.rows - 1; r >= 0; r--) {
    if (s.board[r][col] === null) {
      targetRow = r;
      break;
    }
  }
  if (targetRow === -1) return { ok: false, error: 'Bu sütun dolu.' };

  s.board[targetRow][col] = playerId;
  s.moves += 1;
  s.lastMove = { r: targetRow, c: col };

  const winCells = findWinLine(s.board, targetRow, col, playerId);
  if (winCells) {
    s.winCells = winCells;
    s.finished = true;
    s.result = {
      winner: playerId,
      summary: `${s.moves}. hamlede 4’lü sıra tamamlandı!`,
      points: {
        p1: playerId === 'p1' ? 25 : 5,
        p2: playerId === 'p2' ? 25 : 5,
        coop: 0
      }
    };
  } else if (!hasAnyValidMove(s.board)) {
    s.finished = true;
    s.result = {
      winner: 'draw',
      summary: 'Tahta doldu, dostça beraberlik!',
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
