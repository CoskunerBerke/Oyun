'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const roomEngine = require('../src/shared/roomEngine');
const { buildCampaignData } = require('../src/shared/seasonData');

test('4 Sezon x 4 Bölüm: bağımsız oynama, 4/4 sezon kilidi, karşılıklı Bölüm 4 puanlama ve Büyük Final', () => {
  const { room } = roomEngine.createRoom({ code: 'SEZ1', hostName: 'Berke', hostAvatar: '🦊' });
  const campaign = buildCampaignData(room.seasons.seed);
  assert.equal(campaign.length, 4);

  const s1 = campaign[0];
  // Oyuncu 1, Sezon 1'in 4 bölümünü sevgilisi henüz katılmadan bile tek başına bitirebilir!
  // Bölüm 1: Trivia (5 doğru = 100 puan)
  let r = roomEngine.applyAction(room, 'p1', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 1, answers: s1.episodes[0].questions.map((q) => q.ans) }
  });
  assert.equal(r.ok, true);

  // Bölüm 2: 5 Harfli Kelime (2. denemede bildi = 90 puan)
  r = roomEngine.applyAction(room, 'p1', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 2, guesses: ['SEVGİ', s1.episodes[1].targetWord] }
  });
  assert.equal(r.ok, true);

  // Bölüm 3: Hafıza (6 çifti 8 hamlede = 92 puan)
  r = roomEngine.applyAction(room, 'p1', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 3, moves: 8 }
  });
  assert.equal(r.ok, true);

  // Bölüm 4: İkili Uyum (cevapları kilitler, p2 gelene kadar bekler)
  r = roomEngine.applyAction(room, 'p1', {
    type: 'SEASON_SUBMIT',
    payload: {
      seasonId: 1,
      episodeId: 4,
      entries: [
        { pick: 0, guess: 1 },
        { pick: 1, guess: 1 },
        { pick: 2, guess: 2 }
      ]
    }
  });
  assert.equal(r.ok, true);

  // KRİTİK KİLİT TESTİ: p1 4/4 bitirdi ama p2 henüz bitirmedi -> Sezon 2 KİLİTLİ OLMALI!
  assert.equal(room.seasons.unlockedSeason, 1);
  const blockedS2 = roomEngine.applyAction(room, 'p1', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 2, episodeId: 1, answers: [0, 0, 0, 0, 0] }
  });
  assert.equal(blockedS2.ok, false);

  // Oyuncu 2 katılır: henüz bitirmediği bölümlerde p1'in puanını görememeli (spoiler yok!)
  assert.equal(roomEngine.joinRoom(room, { name: 'Şeyma', avatar: '🐰' }).ok, true);
  const p2ViewBefore = roomEngine.getPublicView(room, 'p2').seasons.seasons[0];
  assert.equal(p2ViewBefore.otherDoneCount, 4);
  assert.equal(p2ViewBefore.episodes[0].otherScore, null);

  // p2, Bölüm 1, 2, 3'ü tamamlar -> hâlâ 3/4 olduğu için Sezon 2 HÂLÂ KİLİTLİ!
  roomEngine.applyAction(room, 'p2', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 1, answers: [0, 0, 0, 0, 0] }
  });
  roomEngine.applyAction(room, 'p2', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 2, guesses: [s1.episodes[1].targetWord] }
  });
  roomEngine.applyAction(room, 'p2', {
    type: 'SEASON_SUBMIT',
    payload: { seasonId: 1, episodeId: 3, moves: 6 }
  });
  assert.equal(room.seasons.unlockedSeason, 1);

  // p2, Bölüm 4'ü tamamlar -> Karşılıklı puanlama yapılır VE Sezon 2 AÇILIR!
  roomEngine.applyAction(room, 'p2', {
    type: 'SEASON_SUBMIT',
    payload: {
      seasonId: 1,
      episodeId: 4,
      entries: [
        { pick: 1, guess: 0 }, // p1 p2'yi bildi (+30), p2 p1'i bildi (+30)
        { pick: 1, guess: 1 }, // ikisi de bildi + aynı (+10)
        { pick: 2, guess: 2 }  // ikisi de bildi + aynı (+10)
      ]
    }
  });
  assert.equal(room.seasons.unlockedSeason, 2);

  const p1ViewAfter = roomEngine.getPublicView(room, 'p1').seasons;
  const s1View = p1ViewAfter.seasons[0];
  assert.equal(s1View.bothFinished, true);
  assert.equal(s1View.episodes[3].myScore, 100);
  assert.equal(s1View.episodes[3].otherScore, 100);
  assert.equal(s1View.episodes[3].reveal.length, 3);
  assert.equal(p1ViewAfter.seasons[1].unlocked, true);
  assert.equal(p1ViewAfter.seasons[2].unlocked, false);

  // Kalan Sezon 2, 3, 4'ü de hızlıca bitirip Büyük Final'i doğrula
  for (let sid = 2; sid <= 4; sid++) {
    const sDef = campaign[sid - 1];
    for (const pid of ['p1', 'p2']) {
      roomEngine.applyAction(room, pid, {
        type: 'SEASON_SUBMIT',
        payload: { seasonId: sid, episodeId: 1, answers: sDef.episodes[0].questions.map((q) => q.ans) }
      });
      roomEngine.applyAction(room, pid, {
        type: 'SEASON_SUBMIT',
        payload: { seasonId: sid, episodeId: 2, guesses: [sDef.episodes[1].targetWord] }
      });
      roomEngine.applyAction(room, pid, {
        type: 'SEASON_SUBMIT',
        payload: { seasonId: sid, episodeId: 3, moves: sDef.episodes[2].pairs }
      });
      roomEngine.applyAction(room, pid, {
        type: 'SEASON_SUBMIT',
        payload: {
          seasonId: sid,
          episodeId: 4,
          entries: [
            { pick: 0, guess: 0 },
            { pick: 1, guess: 1 },
            { pick: 2, guess: 2 }
          ]
        }
      });
    }
  }

  const finalView = roomEngine.getPublicView(room, 'p1').seasons;
  assert.equal(finalView.allCompleted, true);
  assert.ok(['p1', 'p2', 'draw'].includes(finalView.grandWinner));

  // Yeni 4 sezon başlatma testi
  roomEngine.applyAction(room, 'p1', { type: 'SEASON_NEW_CAMPAIGN' });
  const resetView = roomEngine.getPublicView(room, 'p1').seasons;
  assert.equal(resetView.campaignNumber, 2);
  assert.equal(resetView.unlockedSeason, 1);
  assert.equal(resetView.allCompleted, false);
});
