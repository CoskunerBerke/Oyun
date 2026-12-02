'use strict';

/**
 * 4 Sezon × 4 Bölüm Aşamalı Sezon Yarışı Motoru
 * - Her sezonun 4 bölümü vardır; iki oyuncu mevcut sezondaki 4 bölümü ayrı ayrı kendi zamanında oynar.
 * - KİLİT KURALI: Bir oyuncu 4/4 yapsa bile, sevgilisi de o sezonun 4 bölümünü bitirmeden
 *   bir sonraki sezona GEÇİLEMEZ!
 * - İkisi de 4/4 yapınca sezonun galibi açıklanır ve sonraki sezon açılır.
 * - 4. Bölüm (İkili Uyum) iki oyuncu da tamamladığında otomatik karşılıklı puanlanır!
 * - 4 sezon (16 bölüm) bitince Büyük Şampiyon açıklanır; istenirse yeni tohumla yeni 4 sezon başlatılır.
 */

const { buildCampaignData } = require('./seasonData');
const { evaluateGuess } = require('./games/wordDuel');
const { trUpper, isValidTurkishLetters } = require('./turkish');

function toBase64Utf8(str) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function initSeasons(seed) {
  const campaignSeed = Number(seed) || Math.floor(100000 + Math.random() * 899999);
  const seasons = {};
  for (let s = 1; s <= 4; s++) {
    seasons[s] = {
      p1: {}, // episodeId (1..4) -> result object
      p2: {}
    };
  }
  return {
    campaignNumber: 1,
    seed: campaignSeed,
    unlockedSeason: 1, // 1..4 (ikisi de 4/4 yapınca artar)
    duelBonus: { p1: 0, p2: 0 }, // Canlı Düello modundan kazanılan ekstra puanlar
    seasons
  };
}

function getCompletedCount(seasonObj, pid) {
  if (!seasonObj || !seasonObj[pid]) return 0;
  return Object.keys(seasonObj[pid]).length;
}

function scoreTrivia(epDef, answers) {
  if (!Array.isArray(answers) || answers.length !== epDef.questions.length) return null;
  let correct = 0;
  const clean = [];
  for (let i = 0; i < epDef.questions.length; i++) {
    const pick = Number(answers[i]);
    if (!Number.isInteger(pick) || pick < 0 || pick > 3) return null;
    clean.push(pick);
    if (pick === epDef.questions[i].ans) correct += 1;
  }
  return {
    score: correct * 20,
    detail: `${correct}/${epDef.questions.length} doğru`,
    answers: clean,
    completedAt: Date.now()
  };
}

function scoreWord(epDef, guesses) {
  if (!Array.isArray(guesses) || guesses.length === 0 || guesses.length > 6) return null;
  const target = epDef.targetWord;
  const clean = [];
  let solvedAt = null;

  for (let i = 0; i < guesses.length; i++) {
    const w = trUpper(String(guesses[i] || '').trim());
    if (Array.from(w).length !== 5 || !isValidTurkishLetters(w)) return null;
    clean.push({ word: w, eval: evaluateGuess(w, target) });
    if (w === target && solvedAt === null) {
      solvedAt = i + 1;
      break;
    }
  }

  // Çözemediyse en az 6 deneme yapmış olmalı
  if (solvedAt === null && clean.length < 6) return null;

  const scoreTable = { 1: 100, 2: 90, 3: 80, 4: 70, 5: 60, 6: 50 };
  const score = solvedAt ? scoreTable[solvedAt] : 15;
  return {
    score,
    detail: solvedAt ? `${solvedAt}. denemede bildi` : `Bilemedi (${target})`,
    solvedAt,
    guesses: clean,
    completedAt: Date.now()
  };
}

function scoreMemory(epDef, moves) {
  const m = Number(moves);
  if (!Number.isInteger(m) || m < epDef.pairs || m > 200) return null;
  // Mükemmel hamle sayısı = pairs; her ekstra hamle 4 puan düşürür, taban 25 puan
  const extra = Math.max(0, m - epDef.pairs);
  const score = Math.max(25, Math.min(100, 100 - extra * 4));
  return {
    score,
    detail: `${m} hamlede tamamladı`,
    moves: m,
    completedAt: Date.now()
  };
}

function validateMatchSubmission(epDef, entries) {
  if (!Array.isArray(entries) || entries.length !== epDef.questions.length) return null;
  const clean = [];
  for (let i = 0; i < epDef.questions.length; i++) {
    const e = entries[i];
    if (!e) return null;
    const pick = Number(e.pick);
    const guess = Number(e.guess);
    if (!Number.isInteger(pick) || pick < 0 || pick > 3) return null;
    if (!Number.isInteger(guess) || guess < 0 || guess > 3) return null;
    clean.push({ pick, guess });
  }
  return clean;
}

function crossScoreMatchEpisode(seasonObj) {
  const r1 = seasonObj.p1[4];
  const r2 = seasonObj.p2[4];
  if (!r1 || !r2) return;

  let p1Hits = 0;
  let p2Hits = 0;
  let sameCount = 0;
  for (let i = 0; i < r1.entries.length; i++) {
    if (r1.entries[i].guess === r2.entries[i].pick) p1Hits += 1;
    if (r2.entries[i].guess === r1.entries[i].pick) p2Hits += 1;
    if (r1.entries[i].pick === r2.entries[i].pick) sameCount += 1;
  }

  // Her doğru sevgili tahmini +30 puan, ortak tercih +10 bonus (max 100)
  r1.score = Math.min(100, p1Hits * 30 + sameCount * 10 + (p1Hits === 0 && sameCount === 0 ? 10 : 0));
  r2.score = Math.min(100, p2Hits * 30 + sameCount * 10 + (p2Hits === 0 && sameCount === 0 ? 10 : 0));
  r1.detail = `${p1Hits}/3 tahmin + ${sameCount} ortak`;
  r2.detail = `${p2Hits}/3 tahmin + ${sameCount} ortak`;
  r1.pendingCross = false;
  r2.pendingCross = false;
}

function submitEpisode(seasonsState, playerId, payload) {
  const s = JSON.parse(JSON.stringify(seasonsState));
  const seasonId = Number(payload.seasonId);
  const episodeId = Number(payload.episodeId);

  if (!Number.isInteger(seasonId) || seasonId < 1 || seasonId > 4) {
    return { ok: false, error: 'Geçersiz sezon.' };
  }
  if (seasonId > s.unlockedSeason) {
    return {
      ok: false,
      error: `Sezon ${seasonId} kilitli! Önce ikinizin de Sezon ${seasonId - 1}’deki 4 bölümü bitirmesi gerekiyor.`
    };
  }
  if (!Number.isInteger(episodeId) || episodeId < 1 || episodeId > 4) {
    return { ok: false, error: 'Geçersiz bölüm.' };
  }

  const seasonObj = s.seasons[seasonId];
  if (seasonObj[playerId][episodeId]) {
    return { ok: false, error: 'Bu bölümü zaten tamamladın.' };
  }

  const campaign = buildCampaignData(s.seed);
  const seasonDef = campaign[seasonId - 1];
  const epDef = seasonDef.episodes[episodeId - 1];

  let record = null;
  if (epDef.type === 'trivia') {
    record = scoreTrivia(epDef, payload.answers);
  } else if (epDef.type === 'word') {
    record = scoreWord(epDef, payload.guesses);
  } else if (epDef.type === 'memory') {
    record = scoreMemory(epDef, payload.moves);
  } else if (epDef.type === 'match') {
    const clean = validateMatchSubmission(epDef, payload.entries);
    if (clean) {
      record = {
        score: 0,
        detail: 'Sevgilinin cevabı bekleniyor',
        entries: clean,
        pendingCross: true,
        completedAt: Date.now()
      };
    }
  }

  if (!record) {
    return { ok: false, error: 'Bölüm sonucu doğrulanamadı.' };
  }

  seasonObj[playerId][episodeId] = record;

  // 4. Bölüm (İkili Uyum): ikisi de bitirdiyse karşılıklı puanla!
  if (epDef.type === 'match' && seasonObj.p1[4] && seasonObj.p2[4]) {
    crossScoreMatchEpisode(seasonObj);
  }

  // KİLİT KONTROLÜ: İki oyuncu da bu sezondaki 4/4 bölümü tamamladıysa sonraki sezonu aç!
  const p1Done = getCompletedCount(seasonObj, 'p1');
  const p2Done = getCompletedCount(seasonObj, 'p2');
  if (p1Done === 4 && p2Done === 4 && s.unlockedSeason === seasonId && seasonId < 4) {
    s.unlockedSeason = seasonId + 1;
  }

  return { ok: true, seasons: s };
}

function startNewCampaign(seasonsState) {
  const prevNum = (seasonsState && seasonsState.campaignNumber) || 1;
  const fresh = initSeasons();
  fresh.campaignNumber = prevNum + 1;
  return fresh;
}

function awardDuelBonus(seasonsState, winnerPid, amount = 25) {
  if (!seasonsState || (winnerPid !== 'p1' && winnerPid !== 'p2')) return;
  seasonsState.duelBonus[winnerPid] = (seasonsState.duelBonus[winnerPid] || 0) + amount;
}

function getPublicSeasonsView(seasonsState, playerId) {
  const other = playerId === 'p1' ? 'p2' : 'p1';
  const campaign = buildCampaignData(seasonsState.seed);

  let totalP1 = seasonsState.duelBonus.p1 || 0;
  let totalP2 = seasonsState.duelBonus.p2 || 0;
  let seasonWins = { p1: 0, p2: 0, draw: 0 };

  const seasonsView = campaign.map((sDef) => {
    const sObj = seasonsState.seasons[sDef.id];
    const unlocked = sDef.id <= seasonsState.unlockedSeason;
    const p1Done = getCompletedCount(sObj, 'p1');
    const p2Done = getCompletedCount(sObj, 'p2');
    const bothFinishedSeason = p1Done === 4 && p2Done === 4;

    let sScoreP1 = 0;
    let sScoreP2 = 0;

    const episodes = sDef.episodes.map((ep) => {
      const myRes = sObj[playerId][ep.id] || null;
      const otherRes = sObj[other][ep.id] || null;
      const bothDone = Boolean(myRes && otherRes);

      if (sObj.p1[ep.id] && !sObj.p1[ep.id].pendingCross) sScoreP1 += sObj.p1[ep.id].score;
      if (sObj.p2[ep.id] && !sObj.p2[ep.id].pendingCross) sScoreP2 += sObj.p2[ep.id].score;

      // Gizlilik: Kendi bölümümü bitirmeden karşı tarafın cevaplarını / puanını görmeyeyim (spoiler yok!)
      const publicEp = {
        id: ep.id,
        type: ep.type,
        icon: ep.icon,
        title: ep.title,
        shortTitle: ep.shortTitle,
        desc: ep.desc,
        maxScore: ep.maxScore,
        myDone: Boolean(myRes),
        otherDone: Boolean(otherRes),
        bothDone,
        myScore: myRes ? (myRes.pendingCross ? null : myRes.score) : null,
        myDetail: myRes ? myRes.detail : null,
        otherScore: bothDone && !otherRes.pendingCross ? otherRes.score : null,
        otherDetail: bothDone ? otherRes.detail : null,
        pendingCross: Boolean(myRes && myRes.pendingCross)
      };

      // Oynama verileri (sadece kilit açık sezonda gönder, kelime avında hedef kelimeyi gizli tut!)
      if (unlocked) {
        if (ep.type === 'trivia') {
          publicEp.questions = ep.questions.map((q) => ({
            q: q.q,
            opts: q.opts,
            ...(myRes ? { ans: q.ans } : {})
          }));
        } else if (ep.type === 'word') {
          publicEp.targetWord = myRes ? ep.targetWord : null;
          // İstemci 5 harfli kelimeyi anlık renkli değerlendirmek için hash değil, küçük sunucu kontrolü veya
          // düşük veri için tek hamle kontrolü yerine doğrudan yerel oynama:
          // Not: Kelimeyi düz metin göndermek yerine hafif ters-base64 obfuscation ile istemcide 0 gecikme oynanır!
          publicEp.wordToken = toBase64Utf8(ep.targetWord);
        } else if (ep.type === 'memory') {
          publicEp.pairs = ep.pairs;
          publicEp.deck = ep.deck;
        } else if (ep.type === 'match') {
          publicEp.questions = ep.questions;
          if (bothDone) {
            publicEp.reveal = ep.questions.map((q, idx) => ({
              q: q.q,
              p1Pick: q.opts[sObj.p1[4].entries[idx].pick],
              p2Pick: q.opts[sObj.p2[4].entries[idx].pick],
              p1Hit: sObj.p1[4].entries[idx].guess === sObj.p2[4].entries[idx].pick,
              p2Hit: sObj.p2[4].entries[idx].guess === sObj.p1[4].entries[idx].pick
            }));
          }
        }
      }

      return publicEp;
    });

    totalP1 += sScoreP1;
    totalP2 += sScoreP2;

    let winner = null;
    if (bothFinishedSeason) {
      winner = sScoreP1 > sScoreP2 ? 'p1' : sScoreP2 > sScoreP1 ? 'p2' : 'draw';
      seasonWins[winner] += 1;
    }

    return {
      id: sDef.id,
      title: sDef.title,
      subtitle: sDef.subtitle,
      unlocked,
      p1Done,
      p2Done,
      myDoneCount: playerId === 'p1' ? p1Done : p2Done,
      otherDoneCount: other === 'p1' ? p1Done : p2Done,
      bothFinished: bothFinishedSeason,
      scores: { p1: sScoreP1, p2: sScoreP2 },
      winner,
      episodes
    };
  });

  const allCompleted = seasonsView.every((s) => s.bothFinished);
  const grandWinner = allCompleted
    ? totalP1 > totalP2
      ? 'p1'
      : totalP2 > totalP1
      ? 'p2'
      : 'draw'
    : null;

  return {
    campaignNumber: seasonsState.campaignNumber || 1,
    unlockedSeason: seasonsState.unlockedSeason,
    duelBonus: seasonsState.duelBonus,
    totals: { p1: totalP1, p2: totalP2 },
    seasonWins,
    allCompleted,
    grandWinner,
    seasons: seasonsView
  };
}

module.exports = {
  initSeasons,
  submitEpisode,
  startNewCampaign,
  awardDuelBonus,
  getPublicSeasonsView
};
