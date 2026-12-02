'use strict';

const { getGame, getDefaultConfig, buildTournamentPlaylist } = require('./games');
const { AVATARS, QUICK_REACTIONS } = require('./content');
const journeyEngine = require('./journeyEngine');
const seasonEngine = require('./seasonEngine');

function ensureJourney(room) {
  if (!room.journey) {
    room.journey = journeyEngine.initJourney();
  }
  return room.journey;
}

function ensureSeasons(room) {
  if (!room.seasons) {
    room.seasons = seasonEngine.initSeasons();
  }
  return room.seasons;
}

function makeToken() {
  return (
    Math.random().toString(36).slice(2) +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2)
  ).slice(0, 24);
}

function sanitizeName(name, fallback) {
  const clean = String(name || '').trim().slice(0, 18);
  return clean || fallback;
}

function sanitizeAvatar(avatar, fallback) {
  return AVATARS.includes(avatar) ? avatar : fallback;
}

function createRoom({ code, hostName, hostAvatar }) {
  const token = makeToken();
  const now = Date.now();
  const room = {
    code: String(code || 'LOCAL').toUpperCase(),
    version: 1,
    createdAt: now,
    updatedAt: now,
    players: {
      p1: {
        id: 'p1',
        name: sanitizeName(hostName, '1. Oyuncu'),
        avatar: sanitizeAvatar(hostAvatar, '🦊'),
        token,
        online: true,
        lastSeen: now
      },
      p2: null
    },
    stats: {
      gamesPlayed: 0,
      wins: { p1: 0, p2: 0, draw: 0 },
      points: { p1: 0, p2: 0, coop: 0 },
      playedIds: []
    },
    game: null,
    activeBossStage: null,
    journey: journeyEngine.initJourney(),
    seasons: seasonEngine.initSeasons(),
    tournament: null, // { active, index, playlist: [{gameId, config}], results: [], finished }
    chat: [],
    lastReaction: null,
    processedActionIds: []
  };
  return { room, playerId: 'p1', token };
}

function joinRoom(room, { name, avatar, token }) {
  const now = Date.now();

  // Mevcut token ile geri bağlanma
  if (token) {
    if (room.players.p1 && room.players.p1.token === token) {
      room.players.p1.online = true;
      room.players.p1.lastSeen = now;
      room.updatedAt = now;
      return { ok: true, playerId: 'p1', token };
    }
    if (room.players.p2 && room.players.p2.token === token) {
      room.players.p2.online = true;
      room.players.p2.lastSeen = now;
      room.updatedAt = now;
      return { ok: true, playerId: 'p2', token };
    }
  }

  if (room.players.p2) {
    return { ok: false, error: 'Bu oda dolu (2 oyuncu zaten bağlı).' };
  }

  const newToken = makeToken();
  const defaultAvatar = room.players.p1.avatar === '🐱' ? '🐰' : '🐱';
  room.players.p2 = {
    id: 'p2',
    name: sanitizeName(name, '2. Oyuncu'),
    avatar: sanitizeAvatar(avatar, defaultAvatar),
    token: newToken,
    online: true,
    lastSeen: now
  };
  room.version += 1;
  room.updatedAt = now;
  return { ok: true, playerId: 'p2', token: newToken };
}

function computeBadges(stats) {
  const badges = [];
  if (stats.gamesPlayed >= 1) badges.push({ icon: '✨', title: 'İlk Oyun' });
  if (stats.points.coop >= 60) badges.push({ icon: '💞', title: 'Aynı Frekans' });
  if (stats.playedIds.length >= 4) badges.push({ icon: '🎲', title: 'Kaşif İkili' });
  if (stats.gamesPlayed >= 5) badges.push({ icon: '🌙', title: 'Gece Maratonu' });
  if (stats.wins.p1 >= 3 || stats.wins.p2 >= 3) badges.push({ icon: '🏆', title: 'Sıkı Rekabet' });
  return badges;
}

function recordGameCompletion(room, gameState) {
  if (!gameState || !gameState.finished || !gameState.result) return;
  const r = gameState.result;
  room.stats.gamesPlayed += 1;
  if (r.winner === 'p1') room.stats.wins.p1 += 1;
  else if (r.winner === 'p2') room.stats.wins.p2 += 1;
  else if (r.winner === 'draw') room.stats.wins.draw += 1;

  if (r.points) {
    room.stats.points.p1 += Number(r.points.p1) || 0;
    room.stats.points.p2 += Number(r.points.p2) || 0;
    room.stats.points.coop += Number(r.points.coop) || 0;
  }
  if (!room.stats.playedIds.includes(gameState.gameId)) {
    room.stats.playedIds.push(gameState.gameId);
  }

  // Canlı Düello galibiyeti ortak skor tablosuna +25 puan ekler
  if (r.winner === 'p1' || r.winner === 'p2') {
    seasonEngine.awardDuelBonus(ensureSeasons(room), r.winner, 25);
  } else if (r.winner === 'coop' || r.winner === 'draw') {
    seasonEngine.awardDuelBonus(ensureSeasons(room), 'p1', 15);
    seasonEngine.awardDuelBonus(ensureSeasons(room), 'p2', 15);
  }

  const j = ensureJourney(room);
  if (
    room.activeBossStage !== null &&
    room.activeBossStage !== undefined &&
    j.stage &&
    j.stage.index === room.activeBossStage &&
    j.stage.type === 'bossDuel'
  ) {
    journeyEngine.completeBossStage(j, r.summary);
    room.activeBossStage = null;
  } else {
    // Serbest oyunlar da ortak yolculuğa +20 XP kazandırır!
    journeyEngine.awardFreePlayXp(j, 20);
  }

  if (room.tournament && room.tournament.active && !room.tournament.finished) {
    const mod = getGame(gameState.gameId);
    room.tournament.results.push({
      gameId: gameState.gameId,
      name: mod ? mod.meta.name : gameState.gameId,
      winner: r.winner,
      summary: r.summary,
      points: r.points || { p1: 0, p2: 0, coop: 0 }
    });
    if (room.tournament.index + 1 >= room.tournament.playlist.length) {
      room.tournament.finished = true;
    }
  }
}

function applyAction(room, playerId, action) {
  if (!room || !action || !action.type) {
    return { ok: false, error: 'Geçersiz aksiyon.' };
  }
  if (!room.players[playerId]) {
    return { ok: false, error: 'Oyuncu odada bulunamadı.' };
  }

  // Zayıf internette tekrar giden aynı isteği (retry) güvenle yoksay (idempotency)
  if (action.actionId) {
    if (room.processedActionIds.includes(action.actionId)) {
      return { ok: true, duplicate: true, room };
    }
  }

  const now = Date.now();
  room.players[playerId].lastSeen = now;
  const payload = action.payload || {};

  if (action.type === 'UPDATE_PROFILE') {
    room.players[playerId].name = sanitizeName(payload.name, room.players[playerId].name);
    if (payload.avatar) {
      room.players[playerId].avatar = sanitizeAvatar(payload.avatar, room.players[playerId].avatar);
    }
  } else if (action.type === 'CHAT') {
    const text = String(payload.text || '').trim().slice(0, 160);
    if (!text) return { ok: false, error: 'Boş mesaj gönderilemez.' };
    room.chat.push({
      id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
      from: playerId,
      text,
      ts: now
    });
    if (room.chat.length > 35) room.chat = room.chat.slice(-35);
  } else if (action.type === 'REACT') {
    const emoji = QUICK_REACTIONS.includes(payload.emoji) ? payload.emoji : '❤️';
    room.lastReaction = {
      id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
      from: playerId,
      emoji,
      ts: now
    };
  } else if (action.type === 'START_GAME') {
    if (!room.players.p2) {
      return { ok: false, error: 'Oyunu başlatmak için 2. oyuncunun katılması gerekiyor.' };
    }
    const mod = getGame(payload.gameId);
    if (!mod) return { ok: false, error: 'Oyun modu bulunamadı.' };
    const cfg = { ...getDefaultConfig(payload.gameId), ...(payload.config || {}) };
    room.tournament = null;
    room.activeBossStage = null;
    ensureJourney(room).inStage = false;
    room.game = mod.init(cfg);
  } else if (action.type === 'JOURNEY_OPEN') {
    const j = ensureJourney(room);
    room.tournament = null;
    if (j.stage && j.stage.type === 'bossDuel' && j.stage.phase === 'active' && payload.startBoss) {
      if (!room.players.p2) {
        return { ok: false, error: 'Bölüm Finali masa oyunu için sevgilinin de odaya katılması gerekiyor.' };
      }
      const mod = getGame(j.stage.gameId);
      if (!mod) return { ok: false, error: 'Final oyunu bulunamadı.' };
      const cfg = { ...getDefaultConfig(j.stage.gameId), ...(j.stage.gameConfig || {}) };
      room.activeBossStage = j.stage.index;
      j.inStage = false;
      room.game = mod.init(cfg);
    } else {
      room.game = null;
      room.activeBossStage = null;
      j.inStage = true;
    }
  } else if (action.type === 'JOURNEY_CLOSE') {
    ensureJourney(room).inStage = false;
    room.game = null;
    room.activeBossStage = null;
  } else if (action.type === 'SEASON_SUBMIT') {
    const res = seasonEngine.submitEpisode(ensureSeasons(room), playerId, payload);
    if (!res.ok) return { ok: false, error: res.error };
    room.seasons = res.seasons;
  } else if (action.type === 'SEASON_NEW_CAMPAIGN') {
    room.seasons = seasonEngine.startNewCampaign(ensureSeasons(room));
  } else if (action.type === 'JOURNEY_ACTION') {
    const j = ensureJourney(room);
    const res = journeyEngine.applyJourneyAction(j, playerId, payload);
    if (!res.ok) return { ok: false, error: res.error };
    room.journey = res.journey;
    room.game = null;
  } else if (action.type === 'START_TOURNAMENT') {
    if (!room.players.p2) {
      return { ok: false, error: 'Turnuva için 2. oyuncunun katılması gerekiyor.' };
    }
    const playlist = buildTournamentPlaylist(payload.length || 3, payload.vibe || 'mix');
    const first = playlist[0];
    const mod = getGame(first.gameId);
    room.activeBossStage = null;
    ensureJourney(room).inStage = false;
    room.tournament = {
      active: true,
      vibe: payload.vibe || 'mix',
      index: 0,
      playlist,
      results: [],
      finished: false
    };
    room.game = mod.init(first.config);
  } else if (action.type === 'NEXT_TOURNAMENT_GAME') {
    if (!room.tournament || !room.tournament.active) {
      return { ok: false, error: 'Aktif turnuva yok.' };
    }
    if (!room.game || !room.game.finished) {
      return { ok: false, error: 'Önce mevcut oyun bitsin.' };
    }
    if (room.tournament.index + 1 >= room.tournament.playlist.length) {
      room.tournament.finished = true;
      room.game = null;
    } else {
      room.tournament.index += 1;
      const next = room.tournament.playlist[room.tournament.index];
      const mod = getGame(next.gameId);
      room.game = mod.init(next.config);
    }
  } else if (action.type === 'REMATCH') {
    if (!room.game) return { ok: false, error: 'Tekrarlanacak oyun yok.' };
    const mod = getGame(room.game.gameId);
    room.game = mod.init(room.game.config);
  } else if (action.type === 'BACK_TO_LOBBY') {
    room.game = null;
    room.tournament = null;
    room.activeBossStage = null;
    ensureJourney(room).inStage = false;
  } else if (action.type === 'GAME_ACTION') {
    if (!room.game) return { ok: false, error: 'Aktif bir oyun yok.' };
    const mod = getGame(room.game.gameId);
    if (!mod) return { ok: false, error: 'Oyun motoru bulunamadı.' };
    const wasFinished = Boolean(room.game.finished);
    const res = mod.reduce(room.game, playerId, payload);
    if (!res.ok) return { ok: false, error: res.error };
    room.game = res.state;
    if (!wasFinished && room.game.finished) {
      recordGameCompletion(room, room.game);
    }
  } else {
    return { ok: false, error: 'Bilinmeyen oda aksiyonu.' };
  }

  if (action.actionId) {
    room.processedActionIds.push(action.actionId);
    if (room.processedActionIds.length > 60) {
      room.processedActionIds = room.processedActionIds.slice(-60);
    }
  }

  room.version += 1;
  room.updatedAt = now;
  return { ok: true, duplicate: false, room };
}

function getPublicView(room, playerId) {
  let gameView = null;
  if (room.game) {
    const mod = getGame(room.game.gameId);
    gameView = mod ? mod.getPublicView(room.game, playerId) : room.game;
  }

  const sanitizePlayer = (p) =>
    p
      ? {
          id: p.id,
          name: p.name,
          avatar: p.avatar,
          online: Boolean(p.online),
          lastSeen: p.lastSeen
        }
      : null;

  return {
    code: room.code,
    version: room.version,
    updatedAt: room.updatedAt,
    me: playerId,
    players: {
      p1: sanitizePlayer(room.players.p1),
      p2: sanitizePlayer(room.players.p2)
    },
    stats: {
      ...room.stats,
      badges: computeBadges(room.stats)
    },
    activeBossStage: room.activeBossStage !== undefined ? room.activeBossStage : null,
    seasons: seasonEngine.getPublicSeasonsView(ensureSeasons(room), playerId),
    journey: journeyEngine.getPublicJourneyView(ensureJourney(room), playerId),
    tournament: room.tournament,
    game: gameView,
    chat: room.chat,
    lastReaction: room.lastReaction
  };
}

// Sıralı Kod / WhatsApp Link Modu için temiz snapshot serileştirme
function stripForShare(room) {
  const copy = JSON.parse(JSON.stringify(room));
  if (copy.players.p1) delete copy.players.p1.token;
  if (copy.players.p2) delete copy.players.p2.token;
  copy.processedActionIds = [];
  return copy;
}

module.exports = {
  createRoom,
  joinRoom,
  applyAction,
  getPublicView,
  stripForShare,
  computeBadges
};
