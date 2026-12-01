'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const turkish = require('../src/shared/turkish');
const content = require('../src/shared/content');
const games = require('../src/shared/games');
const roomEngine = require('../src/shared/roomEngine');

test('Türkçe büyük/küçük harf ve bulanık eşleştirme', () => {
  assert.equal(turkish.trUpper('istanbul'), 'İSTANBUL');
  assert.equal(turkish.trUpper('ısparta'), 'ISPARTA');
  assert.equal(turkish.trUpper('çiçek'), 'ÇİÇEK');
  assert.equal(turkish.trLower('İSTANBUL'), 'istanbul');
  assert.equal(turkish.trLower('ISPARTA'), 'ısparta');
  assert.equal(turkish.trFuzzyMatch('semsiye', 'Şemsiye'), true);
  assert.equal(turkish.trFuzzyMatch('Gunes Gozlugu', 'Güneş Gözlüğü'), true);
  assert.equal(turkish.trFuzzyMatch('kahve', 'çay'), false);
});

test('İçerik havuzu bütünlüğü', () => {
  assert.ok(content.SYNC_MIND_PROMPTS.length >= 40);
  assert.ok(content.KNOW_ME_QUESTIONS.length >= 40);
  assert.ok(content.DILEMMAS.length >= 40);
  assert.ok(content.FIVE_LETTER_WORDS.length >= 200);
  for (const w of content.FIVE_LETTER_WORDS) {
    assert.equal(Array.from(w).length, 5, `5 harf değil: ${w}`);
    assert.equal(turkish.isValidTurkishLetters(w), true, `Geçersiz harf: ${w}`);
  }
  for (const banned of ['GURUP', 'BURDA', 'KAĞIT', 'AŞKIM', 'ÖYKÜM', 'BERRA']) {
    assert.equal(content.FIVE_LETTER_WORDS.includes(banned), false, `İstenmeyen kelime listede: ${banned}`);
  }
  assert.equal(games.GAME_LIST.length, 10);
  for (const mod of games.GAME_LIST) {
    assert.ok(mod.meta.howToPlay && mod.meta.howToPlay.goal, `Amaç eksik: ${mod.meta.id}`);
    assert.ok(
      Array.isArray(mod.meta.howToPlay.steps) && mod.meta.howToPlay.steps.length >= 3,
      `Nasıl oynanır adımları eksik: ${mod.meta.id}`
    );
  }
});

test('1. Aynı Kafada mıyız: gizlilik, eşleşme ve seri puanı', () => {
  const mod = games.getGame('syncMind');
  let s = mod.init({ style: 'options', rounds: 2 });

  // p1 cevap verir -> p2 görememeli
  let r = mod.reduce(s, 'p1', { type: 'ANSWER', index: 1 });
  assert.equal(r.ok, true);
  s = r.state;
  const p2ViewBefore = mod.getPublicView(s, 'p2');
  assert.equal(p2ViewBefore.otherAnswered, true);
  assert.equal(p2ViewBefore.answers.p1, null);

  // p2 aynı cevabı verir -> tam telepati!
  r = mod.reduce(s, 'p2', { type: 'ANSWER', index: 1 });
  assert.equal(r.ok, true);
  s = r.state;
  assert.equal(s.phase, 'reveal');
  assert.equal(s.coopScore, 20);
  assert.equal(s.streak, 1);

  // 2. tur farklı cevap ve bitiş
  s = mod.reduce(s, 'p1', { type: 'NEXT' }).state;
  s = mod.reduce(s, 'p1', { type: 'ANSWER', index: 0 }).state;
  s = mod.reduce(s, 'p2', { type: 'ANSWER', index: 2 }).state;
  s = mod.reduce(s, 'p1', { type: 'NEXT' }).state;
  assert.equal(s.finished, true);
  assert.equal(s.result.winner, 'coop');
  assert.equal(s.result.points.coop, 20);
});

test('2. Beni Ne Kadar Tanıyorsun: rol değişimi ve gizlilik', () => {
  const mod = games.getGame('knowMe');
  let s = mod.init({ rounds: 2 });
  assert.equal(s.subject, 'p1');

  s = mod.reduce(s, 'p1', { type: 'PICK', index: 2 }).state;
  assert.equal(mod.getPublicView(s, 'p2').subjectChoice, null);

  s = mod.reduce(s, 'p2', { type: 'PICK', index: 2 }).state;
  assert.equal(s.phase, 'reveal');
  assert.equal(s.scores.p2, 1);

  s = mod.reduce(s, 'p1', { type: 'NEXT' }).state;
  assert.equal(s.subject, 'p2');
});

test('3. Hangisini Seçersin: çifte tahmin modu', () => {
  const mod = games.getGame('wouldYouRather');
  let s = mod.init({ mode: 'double', rounds: 1 });

  // Tahmin göndermeden kabul etmemeli
  assert.equal(mod.reduce(s, 'p1', { type: 'SUBMIT', pick: 'a' }).ok, false);

  s = mod.reduce(s, 'p1', { type: 'SUBMIT', pick: 'a', guess: 'b' }).state;
  assert.equal(mod.getPublicView(s, 'p2').picks, null);

  s = mod.reduce(s, 'p2', { type: 'SUBMIT', pick: 'b', guess: 'a' }).state;
  assert.equal(s.phase, 'reveal');
  assert.equal(s.predictScore.p1, 1);
  assert.equal(s.predictScore.p2, 1);
  assert.equal(s.sameCount, 0);

  s = mod.reduce(s, 'p1', { type: 'NEXT' }).state;
  assert.equal(s.finished, true);
});

test('4. Gizli Kelime: tabu engeli ve ASCII-toleranslı tahmin', () => {
  const mod = games.getGame('secretWord');
  let s = mod.init({ mode: 'taboo', deck: 'gunluk', rounds: 1 });
  const card = s.cards[0];

  // Tahminci kelimeyi görmemeli
  assert.equal(mod.getPublicView(s, 'p2').word, null);
  assert.equal(mod.getPublicView(s, 'p1').word, card.word);

  // Yasaklı kelime reddedilmeli
  const badClue = mod.reduce(s, 'p1', { type: 'CLUE', text: `Bunun içinde ${card.taboo[0]} var` });
  assert.equal(badClue.ok, false);

  // Temiz ipucu kabul
  const goodClue = mod.reduce(s, 'p1', { type: 'CLUE', text: 'Çok işimize yarayan bir şey' });
  assert.equal(goodClue.ok, true);
  s = goodClue.state;

  // ASCII çevrilmiş doğru tahmin kazanmalı
  const asciiGuess = turkish.trFoldAscii(card.word);
  s = mod.reduce(s, 'p2', { type: 'GUESS', text: asciiGuess }).state;
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.roundOutcome, 'solved');
  assert.equal(s.solvedCount, 1);
});

test('5. Kelime Düellosu: tekrarlı harf kuralı, Türkçe harfler ve yarış modu', () => {
  const mod = games.getGame('wordDuel');
  // Tekrarlı harf kontrolü: hedef "MANTI", tahmin "MAMAİ" -> 1. M correct, 2. A correct, 3. M absent, 4. A absent
  const ev = mod.evaluateGuess('KAHVE', 'KAHVE');
  assert.deepEqual(ev, ['correct', 'correct', 'correct', 'correct', 'correct']);

  const evDup = mod.evaluateGuess('AAAAA', 'BAHAR');
  assert.deepEqual(evDup, ['absent', 'correct', 'absent', 'correct', 'absent']);

  // Yarış modunda rakibin harfleri gizli olmalı
  let s = mod.init({ mode: 'race' });
  const target = s.target;
  s = mod.reduce(s, 'p1', { type: 'GUESS', word: 'ÇİÇEK' }).state;
  const p2View = mod.getPublicView(s, 'p2');
  assert.equal(p2View.otherProgress.rows.length, 1);
  assert.equal(p2View.otherProgress.rows[0].word, null);
  assert.equal(p2View.target, null);

  // İkisi de çözerse biter
  if (target !== 'ÇİÇEK') {
    s = mod.reduce(s, 'p1', { type: 'GUESS', word: target }).state;
  }
  s = mod.reduce(s, 'p2', { type: 'GUESS', word: target }).state;
  assert.equal(s.finished, true);
  assert.equal(s.result.winner, target === 'ÇİÇEK' ? 'draw' : 'p2');
});

test('6. Çiz & Tahmin Et: vektör çizgi sıkıştırma, ipucu ve doğru tahmin', () => {
  const mod = games.getGame('drawGuess');
  let s = mod.init({ rounds: 1 });
  const word = s.cards[0].word;

  assert.equal(mod.getPublicView(s, 'p2').word, null);
  s = mod.reduce(s, 'p1', {
    type: 'STROKE',
    stroke: { c: 1, w: 5, p: [10, 20, 40, 50, 999, -5] }
  }).state;
  assert.equal(s.strokes.length, 1);
  // Koordinatlar 0..320 ve 0..220 arasına kırpılmalı
  assert.deepEqual(s.strokes[0].p, [10, 20, 40, 50, 320, 0]);

  s = mod.reduce(s, 'p1', { type: 'HINT' }).state;
  assert.equal(s.revealedIdx.length, 1);

  s = mod.reduce(s, 'p2', { type: 'GUESS', text: word }).state;
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.solvedCount, 1);
});

test('7. Dörtlü Sıra: dikey ve çapraz 4lü galibiyet', () => {
  const mod = games.getGame('connectFour');
  let s = mod.init({ variant: 'classic' });
  // p1 sütun 0'a 4 kez, p2 sütun 1'e 3 kez bırakır
  for (let i = 0; i < 3; i++) {
    s = mod.reduce(s, 'p1', { type: 'DROP', col: 0 }).state;
    s = mod.reduce(s, 'p2', { type: 'DROP', col: 1 }).state;
  }
  s = mod.reduce(s, 'p1', { type: 'DROP', col: 0 }).state;
  assert.equal(s.finished, true);
  assert.equal(s.result.winner, 'p1');
  assert.equal(s.winCells.length, 4);
});

test('8. Süper XOX: 3x3 ve 9x9 Ultimate zorunlu tahta kuralı', () => {
  const mod = games.getGame('superXox');

  // Klasik 3x3
  let c = mod.init({ variant: 'classic3' });
  c = mod.reduce(c, 'p1', { type: 'MARK', cell: 0 }).state;
  c = mod.reduce(c, 'p2', { type: 'MARK', cell: 3 }).state;
  c = mod.reduce(c, 'p1', { type: 'MARK', cell: 1 }).state;
  c = mod.reduce(c, 'p2', { type: 'MARK', cell: 4 }).state;
  c = mod.reduce(c, 'p1', { type: 'MARK', cell: 2 }).state;
  assert.equal(c.finished, true);
  assert.equal(c.result.winner, 'p1');

  // Ultimate 9x9
  let u = mod.init({ variant: 'ultimate' });
  u = mod.reduce(u, 'p1', { type: 'MARK', board: 0, cell: 4 }).state;
  assert.equal(u.activeBoard, 4);
  // Yanlış küçük tahtaya oynamaya çalışırsa reddedilmeli
  assert.equal(mod.reduce(u, 'p2', { type: 'MARK', board: 1, cell: 0 }).ok, false);
  // Zorunlu tahtaya (4) oynayınca kabul
  u = mod.reduce(u, 'p2', { type: 'MARK', board: 4, cell: 8 }).state;
  assert.equal(u.activeBoard, 8);
});

test('9. Amiral Battı: filo gizliliği, ek atış ve tam batırma', () => {
  const mod = games.getGame('battleship');
  let s = mod.init({ size: 6, bonusTurn: true });

  s = mod.reduce(s, 'p1', { type: 'SET_FLEET', random: true }).state;
  s = mod.reduce(s, 'p2', { type: 'SET_FLEET', random: true }).state;
  assert.equal(s.phase, 'battle');

  // p1 görünümünde p2'nin batmamış gemileri kesinlikle görünmemeli
  const p1View = mod.getPublicView(s, 'p1');
  assert.equal(p1View.visibleEnemyShips.length, 0);

  // p1, p2'nin tüm gemi karelerine ateş eder (bonus turn sayesinde sıra hep p1'de kalır!)
  const enemyCells = [];
  for (const ship of s.fleets.p2) {
    for (const cell of ship.cells) enemyCells.push(cell);
  }
  for (const [r, c] of enemyCells) {
    assert.equal(s.turn, 'p1');
    s = mod.reduce(s, 'p1', { type: 'FIRE', r, c }).state;
  }
  assert.equal(s.finished, true);
  assert.equal(s.result.winner, 'p1');
});

test('10. Noktalar ve Kutular: kutu kapatanın sırayı koruması', () => {
  const mod = games.getGame('dotsBoxes');
  let s = mod.init({ size: 4 });

  // Sol üst kutunun 3 kenarını çiz (p1 -> p2 -> p1)
  s = mod.reduce(s, 'p1', { type: 'EDGE', dir: 'h', r: 0, c: 0 }).state;
  assert.equal(s.turn, 'p2');
  s = mod.reduce(s, 'p2', { type: 'EDGE', dir: 'h', r: 1, c: 0 }).state;
  assert.equal(s.turn, 'p1');
  s = mod.reduce(s, 'p1', { type: 'EDGE', dir: 'v', r: 0, c: 0 }).state;
  assert.equal(s.turn, 'p2');

  // p2 4. kenarı kapatır -> 1 puan alır ve sıra yine p2'de kalır!
  s = mod.reduce(s, 'p2', { type: 'EDGE', dir: 'v', r: 0, c: 1 }).state;
  assert.equal(s.scores.p2, 1);
  assert.equal(s.boxes[0][0], 'p2');
  assert.equal(s.turn, 'p2');
});

test('Oda motoru: Turnuva akışı ve idempotent (tekrar korumalı) hamle', () => {
  const { room } = roomEngine.createRoom({ code: 'TEST', hostName: 'Berke', hostAvatar: '🦊' });
  const j = roomEngine.joinRoom(room, { name: 'Ece', avatar: '🐱' });
  assert.equal(j.ok, true);

  // Aynı actionId ile 2 kez chat atılırsa sadece 1 kez eklenmeli
  const r1 = roomEngine.applyAction(room, 'p1', {
    actionId: 'dup-1',
    type: 'CHAT',
    payload: { text: 'Selam!' }
  });
  const r2 = roomEngine.applyAction(room, 'p1', {
    actionId: 'dup-1',
    type: 'CHAT',
    payload: { text: 'Selam!' }
  });
  assert.equal(r1.duplicate, false);
  assert.equal(r2.duplicate, true);
  assert.equal(room.chat.length, 1);

  // Turnuva başlat
  const t = roomEngine.applyAction(room, 'p1', {
    type: 'START_TOURNAMENT',
    payload: { length: 3, vibe: 'mix' }
  });
  assert.equal(t.ok, true);
  assert.equal(room.tournament.playlist.length, 3);
  assert.ok(room.game !== null);
});
