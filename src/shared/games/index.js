'use strict';

const syncMind = require('./syncMind');
const knowMe = require('./knowMe');
const wouldYouRather = require('./wouldYouRather');
const secretWord = require('./secretWord');
const wordDuel = require('./wordDuel');
const drawGuess = require('./drawGuess');
const connectFour = require('./connectFour');
const superXox = require('./superXox');
const battleship = require('./battleship');
const dotsBoxes = require('./dotsBoxes');
const { shuffleArray } = require('../turkish');

const GAME_LIST = [
  syncMind,
  knowMe,
  wouldYouRather,
  secretWord,
  wordDuel,
  drawGuess,
  connectFour,
  superXox,
  battleship,
  dotsBoxes
];

const GAMES_BY_ID = {};
for (const mod of GAME_LIST) {
  GAMES_BY_ID[mod.meta.id] = mod;
}

const CATEGORIES = [
  { id: 'all', label: 'Tümü (10)' },
  { id: 'cift', label: 'Çift & Sohbet' },
  { id: 'masa', label: 'Masa & Strateji' },
  { id: 'kelime', label: 'Kelime' },
  { id: 'yaratici', label: 'Çizim' }
];

function getGame(id) {
  return GAMES_BY_ID[id] || null;
}

function getDefaultConfig(id) {
  const mod = getGame(id);
  if (!mod) return {};
  const cfg = {};
  for (const opt of mod.meta.options || []) {
    cfg[opt.key] = opt.default;
  }
  return cfg;
}

function buildTournamentPlaylist(length = 3, vibe = 'mix') {
  const count = Math.max(2, Math.min(7, Number(length) || 3));
  let pool;
  if (vibe === 'cozy') {
    pool = [
      { gameId: 'syncMind', config: { style: 'options', category: 'all', rounds: 5 } },
      { gameId: 'knowMe', config: { category: 'all', rounds: 6 } },
      { gameId: 'wouldYouRather', config: { mode: 'double', category: 'all', rounds: 6 } },
      { gameId: 'drawGuess', config: { deck: 'all', rounds: 4 } },
      { gameId: 'secretWord', config: { mode: 'chill', deck: 'cift', rounds: 6 } }
    ];
  } else if (vibe === 'vs') {
    pool = [
      { gameId: 'connectFour', config: { variant: 'classic' } },
      { gameId: 'superXox', config: { variant: 'ultimate' } },
      { gameId: 'dotsBoxes', config: { size: 4 } },
      { gameId: 'battleship', config: { size: 6, bonusTurn: true } },
      { gameId: 'wordDuel', config: { mode: 'race' } }
    ];
  } else {
    // Dengeli Karışık Gece: sohbet + masa + çizim + kelime karışımı
    pool = [
      { gameId: 'syncMind', config: { style: 'options', category: 'all', rounds: 5 } },
      { gameId: 'connectFour', config: { variant: 'mini' } },
      { gameId: 'drawGuess', config: { deck: 'all', rounds: 4 } },
      { gameId: 'wouldYouRather', config: { mode: 'double', category: 'all', rounds: 6 } },
      { gameId: 'dotsBoxes', config: { size: 4 } },
      { gameId: 'knowMe', config: { category: 'all', rounds: 6 } },
      { gameId: 'superXox', config: { variant: 'wide5' } },
      { gameId: 'wordDuel', config: { mode: 'race' } },
      { gameId: 'secretWord', config: { mode: 'taboo', deck: 'all', rounds: 6 } },
      { gameId: 'battleship', config: { size: 6, bonusTurn: true } }
    ];
  }
  return shuffleArray(pool).slice(0, count);
}

module.exports = {
  GAME_LIST,
  GAMES_BY_ID,
  CATEGORIES,
  getGame,
  getDefaultConfig,
  buildTournamentPlaylist
};
