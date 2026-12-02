'use strict';

/**
 * İkimizin Yolculuğu — 5 Bölüm, 25 Özenli Aşama (+ Sonsuz Mod Havuzu)
 * Her aşama strictly sıralı (bir oyuncu yapar, diğeri bekler -> sıra geçer -> puan & yıldız kazanılır).
 */

const JOURNEY_RANKS = [
  { level: 1, minXp: 0, icon: '🌱', title: 'Yeni Başlayan İkili' },
  { level: 2, minXp: 120, icon: '☕', title: 'Kahve Arkadaşları' },
  { level: 3, minXp: 280, icon: '🌙', title: 'Gece Kuşları' },
  { level: 4, minXp: 480, icon: '🧭', title: 'Yol Arkadaşları' },
  { level: 5, minXp: 720, icon: '💞', title: 'Aynı Frekans' },
  { level: 6, minXp: 1000, icon: '🔥', title: 'Süper İkili' },
  { level: 7, minXp: 1350, icon: '✨', title: 'Ruh İkizleri' },
  { level: 8, minXp: 1750, icon: '👑', title: 'Efsane Çift' }
];

const JOURNEY_CHAPTERS = [
  {
    id: 1,
    title: 'Bölüm 1: Isınma & İlk Adımlar',
    subtitle: 'Tatlı kararlar, ilk çizim ve ortak hikâyenin başlangıcı',
    trophy: '🌱',
    trophyName: 'İlk Kıvılcım Kupası'
  },
  {
    id: 2,
    title: 'Bölüm 2: Hayal & Keşif',
    subtitle: 'Birbirinizi şaşırtın, gizli kelimeler kurun',
    trophy: '🧭',
    trophyName: 'Kaşif Çift Kupası'
  },
  {
    id: 3,
    title: 'Bölüm 3: Usta İkili',
    subtitle: 'Daha yaratıcı çizimler, strateji ve derin tahminler',
    trophy: '🔥',
    trophyName: 'Usta Uyum Kupası'
  },
  {
    id: 4,
    title: 'Bölüm 4: Derin Sohbet & Zekâ',
    subtitle: 'Gerçekten ne kadar aynı kafadasınız?',
    trophy: '✨',
    trophyName: 'Aynı Frekans Kupası'
  },
  {
    id: 5,
    title: 'Bölüm 5: Efsane Final',
    subtitle: 'Büyük final görevleri ve Süper 9×9 düellosu',
    trophy: '👑',
    trophyName: 'Efsane Çift Kupası'
  }
];

const STAGE_TYPE_INFO = {
  coupleVote: {
    label: 'Gizli Karar',
    icon: '💞',
    howTo: [
      'Adım 1: Sırası gelen oyuncu kendi tercihini ve kısa sebebini gizlice yazıp kilitler.',
      'Adım 2: Sıra diğer oyuncuya geçer; ilk seçimi görmeden kendi tercihini yapar.',
      'Sonuç: İkinizin cevabı aynı anda açılır! Aynı seçim +60 XP (3 ⭐), farklı seçim +35 XP (2 ⭐) kazandırır.'
    ]
  },
  secretChallenge: {
    label: 'Beni Bil',
    icon: '🎯',
    howTo: [
      'Adım 1: Sırası gelen oyuncu kendisiyle ilgili doğru cevabı gizlice seçer (isteğe bağlı minik ipucu bırakabilir).',
      'Adım 2: Sıra diğer oyuncuya geçer ve onun hangi cevabı seçtiğini tahmin eder.',
      'Sonuç: Doğru tahmin +60 XP (3 ⭐), kaçırırsa +30 XP (1 ⭐) ve eğlenceli sohbet!'
    ]
  },
  miniDraw: {
    label: 'Sıralı Çizim',
    icon: '🎨',
    howTo: [
      'Adım 1: Sırası gelen oyuncu gizli kelimeyi tuvale rahatça çizer ve bitince "Çizimi Gönder" butonuna basar.',
      'Adım 2: Sıra diğer oyuncuya geçer; çizimi görüp 3 hak içinde kelimeyi bulmaya çalışır (1 harf ipucu açabilir).',
      'Sonuç: Bilirse +65 XP (3 ⭐), pas/hak biterse +25 XP (1 ⭐) ve çizim anılara eklenir!'
    ]
  },
  secretWordStep: {
    label: 'Gizli 5 Harf',
    icon: '🔤',
    howTo: [
      'Adım 1: Sırası gelen oyuncu 5 harfli Türkçe bir kelime belirler (veya "Hazır TDK Kelime" seçer) ve 1 cümlelik ipucu yazar.',
      'Adım 2: Sıra diğer oyuncuya geçer; 6 denemede kelimeyi Türkçe klavyeyle çözmeye çalışır.',
      'Sonuç: 1–3 deneme +70 XP (3 ⭐), 4–6 deneme +50 XP (2 ⭐), bilemezse +25 XP (1 ⭐)!'
    ]
  },
  relayStory: {
    label: 'Ortak Hikâye',
    icon: '📖',
    howTo: [
      'Ekranda ikiniz için eğlenceli bir hikâye başlangıcı çıkar.',
      'Sırayla 1–2 cümle ekleyerek hikâyeyi birbirinize paslarsınız (toplam 4 adım).',
      'Sonuç: 4. adımda ortak hikâyeniz tamamlanır, +65 XP (3 ⭐) kazanır ve Ortak Anı Defteri’ne kaydedilir!'
    ]
  },
  bossDuel: {
    label: 'Bölüm Finali',
    icon: '🏆',
    howTo: [
      'Her bölümün 5. aşaması özel bir Bölüm Finali masa oyunudur!',
      'Oyunu tamamladığınızda hem büyük +100 XP ve Bölüm Kupası kazanırsınız hem de bir sonraki bölümün kilidi açılır!'
    ]
  }
};

// 25 özenle tasarlanmış sıralı aşama
const JOURNEY_STAGES = [
  // BÖLÜM 1 (Aşama 1 - 5)
  {
    index: 0,
    chapter: 1,
    type: 'coupleVote',
    title: 'İlk Buluşma Işınlanması',
    prompt: 'Şu an tek tuşla yan yana ışınlanabilsek ilk nereye gidelim?',
    opts: ['Sessiz bir deniz kıyısı', 'Sıcak bir kahve dükkânı', 'Manzaralı bir dağ evi', 'Gece uzun bir araba turu']
  },
  {
    index: 1,
    chapter: 1,
    type: 'secretChallenge',
    title: 'Pazar Sabahı Sırrı',
    prompt: 'Alarm çalmayan boş bir Pazar sabahında beni en çok ne mutlu eder?',
    opts: ['Öğlene kadar deliksiz uyumak', 'Sıcak kahvaltı ve demli çay', 'Müzik açıp kahveyle keyif', 'Hemen dışarı yürüyüşe çıkmak']
  },
  {
    index: 2,
    chapter: 1,
    type: 'miniDraw',
    title: 'İlk Eskiz Sınavı',
    word: 'Güneş Gözlüğü'
  },
  {
    index: 3,
    chapter: 1,
    type: 'relayStory',
    title: 'Gizemli Tren Bileti',
    starter: 'Bir sabah ikinizin telefonuna aynı anda gizemli bir mesaj geldi: "Saat 20:00’de 4. peronda sizi bekleyen özel bir tren var..."'
  },
  {
    index: 4,
    chapter: 1,
    type: 'bossDuel',
    title: 'Bölüm 1 Finali: Dörtlü Sıra',
    gameId: 'connectFour',
    gameConfig: { variant: 'mini' },
    desc: 'Hızlı 6×5 Dörtlü Sıra maçını tamamlayın ve Bölüm 2’nin kilidini açın!'
  },

  // BÖLÜM 2 (Aşama 6 - 10)
  {
    index: 5,
    chapter: 2,
    type: 'secretWordStep',
    title: 'İlk Gizli Şifre',
    suggestedHint: 'İstersen aranızdaki özel bir 5 harfli kelimeyi seç!'
  },
  {
    index: 6,
    chapter: 2,
    type: 'coupleVote',
    title: 'Ortak Evimizin Olmazsa Olmazı',
    prompt: 'Birlikte yaşayacağımız evde ilk neye özen gösterelim?',
    opts: ['Geniş, ışıklı bir balkon', 'Rahat bir film & oyun köşesi', 'Büyük, keyifli bir mutfak', 'Kocaman kitaplık ve kahve barı']
  },
  {
    index: 7,
    chapter: 2,
    type: 'miniDraw',
    title: 'Tatlı Çizim Molası',
    word: 'Dondurma'
  },
  {
    index: 8,
    chapter: 2,
    type: 'secretChallenge',
    title: 'Moral Düzeltme Kodu',
    prompt: 'Zor ve yorucu bir günün sonunda moralimi en hızlı ne yerine getirir?',
    opts: ['Uzun uzun dinlenip anlaşılmak', 'Beni kahkahaya boğacak bir espri', 'Sevdiğim yemeği/tatlıyı yemek', 'Birlikte sakin bir film/oyun açmak']
  },
  {
    index: 9,
    chapter: 2,
    type: 'bossDuel',
    title: 'Bölüm 2 Finali: Noktalar ve Kutular',
    gameId: 'dotsBoxes',
    gameConfig: { size: 4 },
    desc: '4×4 Noktalar ve Kutular finalini tamamlayın ve Bölüm 3’ü açın!'
  },

  // BÖLÜM 3 (Aşama 11 - 15)
  {
    index: 10,
    chapter: 3,
    type: 'relayStory',
    title: 'Kayıp Ada Karavanı',
    starter: 'Karavanın lastiği tam gün batımında Ege’nin haritada görünmeyen küçük bir koyunda patladı. Tam o sırada ağaçların arasından...'
  },
  {
    index: 11,
    chapter: 3,
    type: 'secretChallenge',
    title: 'Tatil Rolüm Ne?',
    prompt: 'İkimiz yurt dışı tatiline çıkarken ekipte benim gizli rolüm hangisi olur?',
    opts: ['Saat saat rota yapan planlayıcı', 'Akışına bırakalım diyen rahat taraf', 'En iyi yemek yerlerini bulan gurme', 'Fotoğraf ve müzik sorumlusu']
  },
  {
    index: 12,
    chapter: 3,
    type: 'miniDraw',
    title: 'Gezi Çizimi',
    word: 'Kapadokya'
  },
  {
    index: 13,
    chapter: 3,
    type: 'coupleVote',
    title: 'Büyük İkramiye Kararı',
    prompt: 'Bugün ikimize büyük ikramiye çıksa ilk ortak hamlemiz ne olur?',
    opts: ['Hemen dünya turu bileti almak', 'Hayalimizdeki sahil evini almak', 'Kendi tatlı kafemizi açmak', 'Önce dev bir kutlama yemeği yemek']
  },
  {
    index: 14,
    chapter: 3,
    type: 'bossDuel',
    title: 'Bölüm 3 Finali: Geniş 5×5 XOX',
    gameId: 'superXox',
    gameConfig: { variant: 'wide5' },
    desc: '5×5 tahtada 4’lü sıra kurma maçını tamamlayın ve Bölüm 4’e geçin!'
  },

  // BÖLÜM 4 (Aşama 16 - 20)
  {
    index: 15,
    chapter: 4,
    type: 'secretWordStep',
    title: 'Usta Kelime Şifresi',
    suggestedHint: 'Sevgilini biraz terletecek 5 harfli TDK bir kelime kur!'
  },
  {
    index: 16,
    chapter: 4,
    type: 'coupleVote',
    title: 'Zaman Makinesi Tercihi',
    prompt: 'Tek kullanımlık bir zaman makinemiz olsa nereye basalım?',
    opts: ['İlk tanıştığımız güne dönmek', 'Bir sonraki buluşmamıza ışınlanmak', '10 yıl sonrasından 1 günü görmek', '90’larda birlikte bir yaz akşamına gitmek']
  },
  {
    index: 17,
    chapter: 4,
    type: 'miniDraw',
    title: 'Sanatçı İkili',
    word: 'Deniz Feneri'
  },
  {
    index: 18,
    chapter: 4,
    type: 'secretChallenge',
    title: 'Uzak Mesafe İlacı',
    prompt: 'Ayrı şehirlerdeyken beni en çok hangisi mutlu edip gülümsetir?',
    opts: ['Gün içinden anlık küçük bir fotoğraf', 'Beklenmedik içten bir mesaj', 'Akşam uzun sesli/görüntülü sohbet', 'Birlikte oyun oynayıp gülmek']
  },
  {
    index: 19,
    chapter: 4,
    type: 'bossDuel',
    title: 'Bölüm 4 Finali: Amiral Battı',
    gameId: 'battleship',
    gameConfig: { size: 6, bonusTurn: true },
    desc: '6×6 Amiral Battı deniz savaşını tamamlayın ve Efsane Final Bölümü’nü açın!'
  },

  // BÖLÜM 5 (Aşama 21 - 25)
  {
    index: 20,
    chapter: 5,
    type: 'relayStory',
    title: '10 Yıl Sonraki Sabah',
    starter: 'Takvimler tam 10 yıl sonrasını gösteriyor. İkinizin de çok sevdiği o evin mutfağından taze kahve kokusu gelirken kapı çaldı...'
  },
  {
    index: 21,
    chapter: 5,
    type: 'secretChallenge',
    title: 'En Sevdiğim İltifat',
    prompt: 'Senden duyduğumda içimi en çok ısıtan iltifat hangisi?',
    opts: ['Zekâm ve fikirlerimle ilgili', 'Gülüşüm ve enerjimle ilgili', 'Emeklerim ve çabamla ilgili', 'Sadece "iyi ki varsın" demen']
  },
  {
    index: 22,
    chapter: 5,
    type: 'miniDraw',
    title: 'Final Çizimi',
    word: 'Dönme Dolap'
  },
  {
    index: 23,
    chapter: 5,
    type: 'coupleVote',
    title: 'İlişkimizin Altın Kuralı',
    prompt: 'Gelecekte geriye dönüp baktığımızda en çok neyle gurur duyalım?',
    opts: ['Birbirimizi her şartta desteklememizle', 'En zor günde bile beraber gülebilmemizle', 'Hayallerimizi birlikte gerçekleştirmemizle', 'Birbirimize hep dürüst ve sıcak kalmamızla']
  },
  {
    index: 24,
    chapter: 5,
    type: 'bossDuel',
    title: 'Büyük Final: Süper 9×9 XOX',
    gameId: 'superXox',
    gameConfig: { variant: 'ultimate' },
    desc: 'Efsane 9×9 Süper XOX finalini tamamlayın ve Efsane Çift Kupası’nı kazanın!'
  }
];

const ENDLESS_DRAW_WORDS = [
  'Kelebek', 'Vapur', 'Kamp Ateşi', 'Piyano', 'Kaktüs', 'Gökkuşağı', 'Roket',
  'Penguen', 'Kız Kulesi', 'Şemsiye', 'Pasta', 'Uçurtma', 'Panda', 'Teleskop'
];

const ENDLESS_STORIES = [
  'İkiniz birlikte küçük bir sahil kasabasında gizemli bir antika dükkânına girdiniz; rafların arkasında parlayan bir kutu vardı...',
  'Uçağınız yanlışlıkla dünyanın en güzel tropik adasına indi ve pilot anons yaptı...',
  'Yağmurlu bir gecede şehrin bütün ışıkları 10 dakikalığına kesildi, ikinizin önünde sadece bir fener vardı...'
];

function getRankForXp(xp) {
  let current = JOURNEY_RANKS[0];
  let next = JOURNEY_RANKS[1] || null;
  for (let i = 0; i < JOURNEY_RANKS.length; i++) {
    if (xp >= JOURNEY_RANKS[i].minXp) {
      current = JOURNEY_RANKS[i];
      next = JOURNEY_RANKS[i + 1] || null;
    }
  }
  const span = next ? next.minXp - current.minXp : 1;
  const progressPct = next
    ? Math.max(0, Math.min(100, Math.round(((xp - current.minXp) / span) * 100)))
    : 100;
  return { current, next, progressPct };
}

function getStageDefinition(stageIndex) {
  if (stageIndex < JOURNEY_STAGES.length) {
    return JOURNEY_STAGES[stageIndex];
  }
  // 25. aşamadan sonra sonsuz bonus aşamalar!
  const extra = stageIndex - JOURNEY_STAGES.length;
  const chapter = 6 + Math.floor(extra / 5);
  const pos = extra % 5;
  if (pos === 0) {
    return {
      index: stageIndex,
      chapter,
      type: 'secretWordStep',
      title: `Sonsuz Şifre #${extra + 1}`,
      suggestedHint: '5 harfli yeni bir gizli Türkçe kelime kur!'
    };
  }
  if (pos === 1) {
    return {
      index: stageIndex,
      chapter,
      type: 'miniDraw',
      title: `Sonsuz Çizim #${extra + 1}`,
      word: ENDLESS_DRAW_WORDS[extra % ENDLESS_DRAW_WORDS.length]
    };
  }
  if (pos === 2) {
    return {
      index: stageIndex,
      chapter,
      type: 'relayStory',
      title: `Sonsuz Hikâye #${extra + 1}`,
      starter: ENDLESS_STORIES[extra % ENDLESS_STORIES.length]
    };
  }
  if (pos === 3) {
    return {
      index: stageIndex,
      chapter,
      type: 'coupleVote',
      title: `Sürpriz Karar #${extra + 1}`,
      prompt: 'Bu hafta sonu birlikte tek bir çılgın plan yapabilsek hangisi?',
      opts: ['Sabah gün doğumunu izlemek', 'Telefonsuz tam gün piknik', 'Evde sıfırdan dünya mutfağı denemek', 'Rastgele bir tren/otobüse binip gezmek']
    };
  }
  const bossGames = [
    { gameId: 'connectFour', gameConfig: { variant: 'obstacles' }, label: 'Engelli Dörtlü Sıra' },
    { gameId: 'dotsBoxes', gameConfig: { size: 5 }, label: '5×5 Noktalar ve Kutular' },
    { gameId: 'battleship', gameConfig: { size: 8, bonusTurn: true }, label: '8×8 Amiral Battı' },
    { gameId: 'superXox', gameConfig: { variant: 'ultimate' }, label: 'Süper 9×9 XOX' }
  ];
  const pick = bossGames[Math.floor(extra / 5) % bossGames.length];
  return {
    index: stageIndex,
    chapter,
    type: 'bossDuel',
    title: `Bölüm ${chapter} Finali: ${pick.label}`,
    gameId: pick.gameId,
    gameConfig: pick.gameConfig,
    desc: `${pick.label} finalini tamamlayıp +100 XP kazanın!`
  };
}

module.exports = {
  JOURNEY_RANKS,
  JOURNEY_CHAPTERS,
  STAGE_TYPE_INFO,
  JOURNEY_STAGES,
  getRankForXp,
  getStageDefinition
};
