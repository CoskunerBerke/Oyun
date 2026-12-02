'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const roomEngine = require('../src/shared/roomEngine');
const { JOURNEY_STAGES, getStageDefinition, getRankForXp } = require('../src/shared/journeyData');

test('Yolculuk verisi: 25 aşama + sonsuz aşama üretimi ve rütbe hesabı', () => {
  assert.equal(JOURNEY_STAGES.length, 25);
  const endless26 = getStageDefinition(25);
  assert.equal(endless26.chapter, 6);
  assert.equal(endless26.type, 'secretWordStep');
  const endlessBoss = getStageDefinition(29);
  assert.equal(endlessBoss.type, 'bossDuel');

  assert.equal(getRankForXp(0).current.level, 1);
  assert.equal(getRankForXp(150).current.level, 2);
  assert.equal(getRankForXp(2000).current.level, 8);
});

test('Aşamalı Yolculuk tam Bölüm 1 akışı (5 aşama + sıra kontrolü + gizlilik + Boss kupası + Bölüm 2 açılışı)', () => {
  const { room } = roomEngine.createRoom({ code: 'YOL1', hostName: 'Berke', hostAvatar: '🦊' });

  // p1 henüz sevgilisi katılmadan bile Aşama 1 Adım 1'i yapabilmeli!
  assert.equal(roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_OPEN' }).ok, true);
  assert.equal(room.journey.inStage, true);
  assert.equal(room.journey.stage.turn, 'p1');

  // AŞAMA 1 (coupleVote): p1 seçer -> +15 XP alır, sıra p2'ye geçer
  const s1p1 = roomEngine.applyAction(room, 'p1', {
    type: 'JOURNEY_ACTION',
    payload: { type: 'VOTE', index: 1, note: 'Kahve keyfi!' }
  });
  assert.equal(s1p1.ok, true);
  assert.equal(room.journey.xp, 15);
  assert.equal(room.journey.stage.turn, 'p2');

  // p1 sırası değilken tekrar hamle yapmaya çalışırsa reddedilmeli!
  assert.equal(
    roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'VOTE', index: 0 } }).ok,
    false
  );

  // p2 sonradan katılır -> p1'in gizli seçimini görmeden kendi seçimini yapar
  assert.equal(roomEngine.joinRoom(room, { name: 'Şeyma', avatar: '🐰' }).ok, true);
  const p2ViewStage1 = roomEngine.getPublicView(room, 'p2').journey.stage;
  assert.equal(p2ViewStage1.isMyTurn, true);
  assert.equal(p2ViewStage1.entries.p1, null);

  assert.equal(
    roomEngine.applyAction(room, 'p2', {
      type: 'JOURNEY_ACTION',
      payload: { type: 'VOTE', index: 1, note: 'Kesinlikle kahve!' }
    }).ok,
    true
  );
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.stage.earnedStars, 3);
  assert.equal(room.journey.xp, 60);

  // AŞAMA 2'ye geç (secretChallenge — başlama sırası p2'ye geçer!)
  assert.equal(
    roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'ADVANCE_STAGE' } }).ok,
    true
  );
  assert.equal(room.journey.currentStageIndex, 1);
  assert.equal(room.journey.stage.turn, 'p2');

  assert.equal(
    roomEngine.applyAction(room, 'p2', {
      type: 'JOURNEY_ACTION',
      payload: { type: 'PICK', index: 2, hint: 'Müzik!' }
    }).ok,
    true
  );
  // p1 tahmin etmeden cevabı görememeli ama ipucunu görmeli
  const p1ViewStage2 = roomEngine.getPublicView(room, 'p1').journey.stage;
  assert.equal(p1ViewStage2.subjectChoice, null);
  assert.equal(p1ViewStage2.subjectHint, 'Müzik!');
  assert.equal(
    roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'PICK', index: 2 } }).ok,
    true
  );
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.xp, 120); // Seviye 2'ye yükseldi!
  assert.equal(roomEngine.getPublicView(room, 'p1').journey.rank.current.level, 2);

  // AŞAMA 3 (miniDraw — p1 çizer, gönderir; p2 tahmin eder)
  roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'ADVANCE_STAGE' } });
  assert.equal(room.journey.stage.type, 'miniDraw');
  assert.equal(room.journey.stage.turn, 'p1');
  // Çizgisiz gönderim engellenmeli
  assert.equal(
    roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'DRAW_SUBMIT' } }).ok,
    false
  );
  roomEngine.applyAction(room, 'p1', {
    type: 'JOURNEY_ACTION',
    payload: { type: 'DRAW_STROKE', stroke: { c: 1, w: 5, p: [10, 10, 50, 50] } }
  });
  // Adım 1 bitmeden p2 hem kelimeyi hem yarım çizimi görmemeli
  const p2ViewDraw1 = roomEngine.getPublicView(room, 'p2').journey.stage;
  assert.equal(p2ViewDraw1.word, null);
  assert.equal(p2ViewDraw1.strokes.length, 0);

  roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'DRAW_SUBMIT' } });
  const p2ViewDraw2 = roomEngine.getPublicView(room, 'p2').journey.stage;
  assert.equal(p2ViewDraw2.strokes.length, 1);
  assert.equal(p2ViewDraw2.isMyTurn, true);

  roomEngine.applyAction(room, 'p2', {
    type: 'JOURNEY_ACTION',
    payload: { type: 'DRAW_GUESS', text: 'gunes gozlugu' }
  });
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.stage.earnedStars, 3);

  // AŞAMA 4 (relayStory — 4 sıralı cümle: p2 -> p1 -> p2 -> p1)
  roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'ADVANCE_STAGE' } });
  assert.equal(room.journey.stage.type, 'relayStory');
  const order = ['p2', 'p1', 'p2', 'p1'];
  order.forEach((pid, idx) => {
    const r = roomEngine.applyAction(room, pid, {
      type: 'JOURNEY_ACTION',
      payload: { type: 'STORY_LINE', text: `Hikaye devam cumlesi ${idx + 1}.` }
    });
    assert.equal(r.ok, true);
  });
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.completed.at(-1).memory.kind, 'story');

  // AŞAMA 5 (bossDuel — Bölüm 1 Finali: Dörtlü Sıra)
  roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'ADVANCE_STAGE' } });
  assert.equal(room.journey.stage.type, 'bossDuel');
  assert.equal(roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_OPEN', payload: { startBoss: true } }).ok, true);
  assert.equal(room.game.gameId, 'connectFour');

  // p1 dikey 4'lü ile maçı bitirir -> Boss aşaması otomatik tamamlanır, +100 XP & Bölüm 1 Kupası gelir!
  for (let i = 0; i < 3; i++) {
    roomEngine.applyAction(room, 'p1', { type: 'GAME_ACTION', payload: { type: 'DROP', col: 0 } });
    roomEngine.applyAction(room, 'p2', { type: 'GAME_ACTION', payload: { type: 'DROP', col: 1 } });
  }
  roomEngine.applyAction(room, 'p1', { type: 'GAME_ACTION', payload: { type: 'DROP', col: 0 } });
  assert.equal(room.game.finished, true);
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.trophies.length, 1);
  assert.equal(room.journey.trophies[0].chapterId, 1);

  // Bölüm 2 Aşama 6 (secretWordStep) açılır!
  roomEngine.applyAction(room, 'p1', { type: 'JOURNEY_ACTION', payload: { type: 'ADVANCE_STAGE' } });
  assert.equal(room.journey.stage.chapter, 2);
  assert.equal(room.journey.stage.type, 'secretWordStep');
  assert.equal(room.journey.stage.turn, 'p2');

  roomEngine.applyAction(room, 'p2', {
    type: 'JOURNEY_ACTION',
    payload: { type: 'WORD_SET', word: 'KAHVE', hint: 'Sabahları içeriz' }
  });
  assert.equal(roomEngine.getPublicView(room, 'p1').journey.stage.target, null);
  roomEngine.applyAction(room, 'p1', {
    type: 'JOURNEY_ACTION',
    payload: { type: 'WORD_GUESS', word: 'KAHVE' }
  });
  assert.equal(room.journey.stage.phase, 'done');
  assert.equal(room.journey.stage.earnedStars, 3);
});
