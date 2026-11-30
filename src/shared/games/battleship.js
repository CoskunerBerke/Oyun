'use strict';

const meta = {
  id: 'battleship',
  name: 'Amiral Battı',
  category: 'masa',
  badgeType: 'vs',
  tagline: 'Filonu gizle, rakibin gemilerini batır',
  desc: 'Tek tıkla rastgele diz ya da gemilerini kendin yerleştir. Hızlı 6×6 veya klasik 8×8 deniz savaşı!',
  avgTime: '4-6 dk',
  howToPlay: {
    goal: 'Sevgilinin gizli deniz filosundaki tüm gemileri ondan önce vurup batırmak.',
    steps: [
      '1. Aşama (Dizilim): Gemilerin otomatik hazır gelir. İstersen "Rastgele Diz" de, istersen yukarıdan bir gemi seçip "Yön" ile çevirerek tahtaya dokunup kendin yerleştir. Hazır olunca "Filoyu Onayla"ya bas.',
      '2. Aşama (Savaş): İkiniz de onaylayınca savaş başlar. "Düşman Suları" tahtasında tahmin ettiğin bir kareye dokunarak ateş et.',
      '💥 Patlama = gemi vurdun (İsabet = Ek Atış açıksa bir kez daha ateş edersin!). • Nokta = suya düştü, sıra rakibe geçer.',
      'Bir geminin tüm kareleri vurulunca o gemi tamamen batar ve koyu renkle görünür. Tüm düşman gemilerini batıran kazanır!'
    ]
  },
  options: [
    {
      key: 'size',
      label: 'Deniz Boyutu',
      choices: [
        { value: 6, label: 'Hızlı 6×6 (4 Gemi)' },
        { value: 8, label: 'Klasik 8×8 (5 Gemi)' }
      ],
      default: 6
    },
    {
      key: 'bonusTurn',
      label: 'İsabet Kuralı',
      choices: [
        { value: true, label: 'İsabet = Ek Atış' },
        { value: false, label: 'Sırayla Tek Atış' }
      ],
      default: true
    }
  ]
};

function getShipSpecs(size) {
  if (size === 8) {
    return [
      { id: 's1', name: 'Amiral', len: 4 },
      { id: 's2', name: 'Kruvazör', len: 3 },
      { id: 's3', name: 'Denizaltı', len: 3 },
      { id: 's4', name: 'Muhrip', len: 2 },
      { id: 's5', name: 'Hücumbot', len: 2 }
    ];
  }
  return [
    { id: 's1', name: 'Kruvazör', len: 4 },
    { id: 's2', name: 'Denizaltı', len: 3 },
    { id: 's3', name: 'Muhrip', len: 2 },
    { id: 's4', name: 'Hücumbot', len: 2 }
  ];
}

function generateRandomFleet(size) {
  const specs = getShipSpecs(size);
  const occupied = new Set();
  const fleet = [];

  for (const spec of specs) {
    let placed = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const horiz = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horiz ? size : size - spec.len + 1));
      const c = Math.floor(Math.random() * (horiz ? size - spec.len + 1 : size));
      const cells = [];
      let clash = false;
      for (let i = 0; i < spec.len; i++) {
        const nr = horiz ? r : r + i;
        const nc = horiz ? c + i : c;
        const key = `${nr},${nc}`;
        if (occupied.has(key)) {
          clash = true;
          break;
        }
        cells.push([nr, nc]);
      }
      if (!clash) {
        cells.forEach(([nr, nc]) => occupied.add(`${nr},${nc}`));
        fleet.push({ id: spec.id, name: spec.name, len: spec.len, cells });
        placed = true;
        break;
      }
    }
    if (!placed) return generateRandomFleet(size);
  }
  return fleet;
}

function validateFleet(fleet, size) {
  const specs = getShipSpecs(size);
  if (!Array.isArray(fleet) || fleet.length !== specs.length) return null;
  const occupied = new Set();
  const clean = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const ship = fleet[i];
    if (!ship || !Array.isArray(ship.cells) || ship.cells.length !== spec.len) return null;

    const cells = ship.cells.map((pair) => [Number(pair[0]), Number(pair[1])]);
    for (const [r, c] of cells) {
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= size || c < 0 || c >= size) {
        return null;
      }
      const key = `${r},${c}`;
      if (occupied.has(key)) return null;
      occupied.add(key);
    }

    // Düz çizgi ve bitişik kontrolü
    const sameRow = cells.every(([r]) => r === cells[0][0]);
    const sameCol = cells.every(([, c]) => c === cells[0][1]);
    if (!sameRow && !sameCol) return null;
    const coords = (sameRow ? cells.map(([, c]) => c) : cells.map(([r]) => r)).sort((a, b) => a - b);
    for (let k = 1; k < coords.length; k++) {
      if (coords[k] !== coords[k - 1] + 1) return null;
    }

    clean.push({ id: spec.id, name: spec.name, len: spec.len, cells });
  }
  return clean;
}

function init(config = {}) {
  const size = Number(config.size) === 8 ? 8 : 6;
  const bonusTurn = config.bonusTurn !== false;

  return {
    gameId: meta.id,
    config: { size, bonusTurn, specs: getShipSpecs(size) },
    phase: 'setup', // 'setup' | 'battle'
    fleets: { p1: null, p2: null },
    shots: { p1: {}, p2: {} }, // p1'in p2'ye attığı atışlar: "r,c" -> 'hit' | 'miss'
    turn: 'p1',
    lastShot: null,
    finished: false,
    result: null
  };
}

function isShipSunk(ship, shotsMap) {
  return ship.cells.every(([r, c]) => shotsMap[`${r},${c}`] === 'hit');
}

function reduce(state, playerId, action) {
  if (state.finished) return { ok: false, error: 'Oyun zaten bitti.' };
  const s = JSON.parse(JSON.stringify(state));

  if (action.type === 'SET_FLEET') {
    if (s.phase !== 'setup') return { ok: false, error: 'Dizilim aşaması tamamlandı.' };
    let fleet;
    if (action.random) {
      fleet = generateRandomFleet(s.config.size);
    } else {
      fleet = validateFleet(action.fleet, s.config.size);
      if (!fleet) return { ok: false, error: 'Gemiler tahta içinde ve üst üste binmeden yerleştirilmeli.' };
    }
    s.fleets[playerId] = fleet;

    if (s.fleets.p1 && s.fleets.p2) {
      s.phase = 'battle';
      s.turn = 'p1';
    }
    return { ok: true, state: s };
  }

  if (action.type === 'FIRE') {
    if (s.phase !== 'battle') return { ok: false, error: 'Önce iki taraf da filosunu yerleştirsin.' };
    if (playerId !== s.turn) return { ok: false, error: 'Atış sırası diğer oyuncuda.' };

    const r = Number(action.r);
    const c = Number(action.c);
    const size = s.config.size;
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= size || c < 0 || c >= size) {
      return { ok: false, error: 'Geçersiz koordinat.' };
    }

    const key = `${r},${c}`;
    if (s.shots[playerId][key]) return { ok: false, error: 'Bu kareye zaten ateş ettin.' };

    const enemy = playerId === 'p1' ? 'p2' : 'p1';
    const enemyFleet = s.fleets[enemy];
    let hitShip = null;
    for (const ship of enemyFleet) {
      if (ship.cells.some(([sr, sc]) => sr === r && sc === c)) {
        hitShip = ship;
        break;
      }
    }

    const hit = Boolean(hitShip);
    s.shots[playerId][key] = hit ? 'hit' : 'miss';
    const sunkNow = hit && isShipSunk(hitShip, s.shots[playerId]);

    s.lastShot = {
      by: playerId,
      r,
      c,
      hit,
      sunkShip: sunkNow ? hitShip.name : null
    };

    const allSunk = enemyFleet.every((ship) => isShipSunk(ship, s.shots[playerId]));
    if (allSunk) {
      s.finished = true;
      const shotCount = Object.keys(s.shots[playerId]).length;
      s.result = {
        winner: playerId,
        summary: `Tüm düşman filosu ${shotCount} atışta batırıldı!`,
        points: {
          p1: playerId === 'p1' ? 30 : 5,
          p2: playerId === 'p2' ? 30 : 5,
          coop: 0
        }
      };
    } else if (!(hit && s.config.bonusTurn)) {
      s.turn = enemy;
    }

    return { ok: true, state: s };
  }

  return { ok: false, error: 'Bilinmeyen hamle.' };
}

function getPublicView(state, playerId) {
  const enemy = playerId === 'p1' ? 'p2' : 'p1';
  const enemyFleet = state.fleets[enemy] || [];
  const myShots = state.shots[playerId] || {};

  // Sadece batırılmış düşman gemileri (veya oyun bittiyse tamamı) gösterilir!
  const visibleEnemyShips = state.finished
    ? enemyFleet
    : enemyFleet.filter((ship) => isShipSunk(ship, myShots));

  return {
    gameId: state.gameId,
    config: state.config,
    phase: state.phase,
    turn: state.turn,
    myFleet: state.fleets[playerId],
    enemyReady: Boolean(state.fleets[enemy]),
    myShots,
    enemyShots: state.shots[enemy] || {},
    visibleEnemyShips,
    enemyShipsTotal: state.config.specs.length,
    enemyShipsRemaining: enemyFleet.length
      ? enemyFleet.filter((ship) => !isShipSunk(ship, myShots)).length
      : state.config.specs.length,
    lastShot: state.lastShot,
    finished: state.finished,
    result: state.result
  };
}

module.exports = { meta, init, reduce, getPublicView, generateRandomFleet, getShipSpecs };
