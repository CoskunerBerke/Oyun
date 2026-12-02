'use strict';

/**
 * 4 Sezon × 4 Bölüm = 16 Bölümlük Sezon Yarışı İçeriği
 * Her sezon 4 farklı oyun türünden oluşur:
 *   1) trivia  : 5 hızlı kültür/mantık sorusu (max 100 puan)
 *   2) word    : 5 harfli TDK kelime avı (max 100 puan)
 *   3) memory  : Dokunmatik emoji hafıza eşleştirme (max 100 puan)
 *   4) match   : İnteraktif 3 soruluk "Kendin seç + Sevgilini tahmin et" (max 100 puan)
 */

const { FIVE_LETTER_WORDS } = require('./content');

// Deterministik PRNG (iki oyuncu aynı bölümde birebir aynı kart dizilimini ve kelimeleri alsın!)
function createSeededRng(seed) {
  let s = (Number(seed) || 12345) >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(arr, seed) {
  const rng = createSeededRng(seed);
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 4 Sezonluk Bilgi & Kültür Soru Havuzu (her sezonda 5 soru + tekrar oynama için ekstra havuz)
const TRIVIA_POOLS = {
  1: [
    { q: 'Türkiye’nin yüzölçümü bakımından en büyük ili hangisidir?', opts: ['Ankara', 'Konya', 'Sivas', 'Erzurum'], ans: 1 },
    { q: 'Güneş sistemindeki en büyük gezegen hangisidir?', opts: ['Satürn', 'Mars', 'Jüpiter', 'Neptün'], ans: 2 },
    { q: 'İstiklal Marşı’nın bestecisi kimdir?', opts: ['Osman Zeki Üngör', 'Cemal Reşit Rey', 'Mehmet Akif Ersoy', 'Adnan Saygun'], ans: 0 },
    { q: 'Bir satranç tahtasında toplam kaç kare vardır?', opts: ['48', '56', '64', '72'], ans: 2 },
    { q: 'İnsan vücudundaki en büyük organ hangisidir?', opts: ['Karaciğer', 'Akciğer', 'Deri', 'Beyin'], ans: 2 },
    { q: 'Kahve bitkisinin anavatanı hangi kıtadır?', opts: ['Güney Amerika', 'Afrika', 'Asya', 'Avrupa'], ans: 1 },
    { q: 'Deniz seviyesinde saf su kaç derecede kaynar?', opts: ['90 °C', '95 °C', '100 °C', '110 °C'], ans: 2 }
  ],
  2: [
    { q: '“Hababam Sınıfı” romanının yazarı kimdir?', opts: ['Aziz Nesin', 'Rıfat Ilgaz', 'Orhan Kemal', 'Reşat Nuri Güntekin'], ans: 1 },
    { q: 'Mona Lisa tablosu hangi müzede sergilenmektedir?', opts: ['Prado Müzesi', 'British Museum', 'Louvre Müzesi', 'Uffizi Galerisi'], ans: 2 },
    { q: 'Standart bir piyanoda toplam kaç tuş bulunur?', opts: ['72', '80', '88', '96'], ans: 2 },
    { q: '“Yüzüklerin Efendisi” serisinin yazarı kimdir?', opts: ['J.R.R. Tolkien', 'J.K. Rowling', 'George R.R. Martin', 'C.S. Lewis'], ans: 0 },
    { q: 'Hangi enstrüman telli bir çalgı DEĞİLDİR?', opts: ['Keman', 'Bağlama', 'Klarnet', 'Çello'], ans: 2 },
    { q: '“Küçük Prens” kitabının yazarı hangi ülkedendir?', opts: ['İngiltere', 'Fransa', 'İtalya', 'Almanya'], ans: 1 },
    { q: 'Sinema tarihinde en çok Oscar kazanan film türlerinden “Titanic” hangi yıl vizyona girdi?', opts: ['1994', '1997', '2000', '2002'], ans: 1 }
  ],
  3: [
    { q: 'Eyfel Kulesi hangi şehirde bulunur?', opts: ['Roma', 'Londra', 'Paris', 'Brüksel'], ans: 2 },
    { q: 'Peri Bacaları ile ünlü Kapadokya ağırlıklı olarak hangi ilimizdedir?', opts: ['Kayseri', 'Nevşehir', 'Niğde', 'Aksaray'], ans: 1 },
    { q: 'Dünyanın en uzun nehri olarak bilinen akarsu hangisidir?', opts: ['Nil / Amazon', 'Tuna', 'Fırat', 'Missisipi'], ans: 0 },
    { q: 'Japonya’nın başkenti hangisidir?', opts: ['Kyoto', 'Osaka', 'Tokyo', 'Seul'], ans: 2 },
    { q: 'Venedik şehri en çok neyiyle ünlüdür?', opts: ['Çölleriyle', 'Kanalları ve gondollarıyla', 'Gökdelenleriyle', 'Buzullarıyla'], ans: 1 },
    { q: 'Pamukkale Travertenleri hangi ilimizde yer alır?', opts: ['Muğla', 'Aydın', 'Denizli', 'Antalya'], ans: 2 },
    { q: 'Hangi kıtada kalıcı insan yerleşimi yoktur?', opts: ['Avustralya', 'Antarktika', 'Güney Amerika', 'Afrika'], ans: 1 }
  ],
  4: [
    { q: 'Işık bir saniyede yaklaşık kaç kilometre yol alır?', opts: ['30.000 km', '150.000 km', '300.000 km', '1.000.000 km'], ans: 2 },
    { q: 'Bir üçgenin iç açılarının toplamı kaç derecedir?', opts: ['90°', '180°', '270°', '360°'], ans: 1 },
    { q: 'Element tablosunda “O” sembolü hangi elementi gösterir?', opts: ['Altın', 'Oksijen', 'Osmiyum', 'Gümüş'], ans: 1 },
    { q: 'Bir yılda 31 gün çeken toplam kaç ay vardır?', opts: ['5', '6', '7', '8'], ans: 2 },
    { q: 'DNA’nın ikili sarmal yapısı hangi bilim dalının temel konusudur?', opts: ['Jeoloji', 'Genetik / Biyoloji', 'Astronomi', 'Arkeoloji'], ans: 1 },
    { q: 'Ses boşlukta (uzayda) neden yayılmaz?', opts: ['Çok soğuk olduğu için', 'Maddesel ortam olmadığı için', 'Işık engellediği için', 'Yerçekimi fazla olduğu için'], ans: 1 },
    { q: '12 × 12 işleminin sonucu kaçtır?', opts: ['124', '132', '144', '156'], ans: 2 }
  ]
};

// 4 Sezonluk İnteraktif "Kendin Seç + Sevgilini Tahmin Et" Soruları (her sezonda 3 soru)
const MATCH_POOLS = {
  1: [
    { q: 'Şu an yan yana olsak ilk ne yapalım?', opts: ['Kahve alıp yürüyüş', 'Evde film & atıştırmalık', 'Güzel bir yerde yemek', 'Gece araba turu'] },
    { q: 'Pazar sabahı kahvaltısının yıldızı hangisi?', opts: ['Menemen', 'Sıcak simit & çay', 'Pankek & reçel', 'Tost & kahve'] },
    { q: 'İkimizin en sevdiği mevsim hangisi?', opts: ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'] }
  ],
  2: [
    { q: 'Birlikte tatile çıksak hangisini seçersin?', opts: ['Ege koylarında deniz', 'Avrupa şehir turu', 'Karadeniz yaylaları', 'Sessiz dağ evi'] },
    { q: 'Film gecesinde hangi türü açalım?', opts: ['Romantik komedi', 'Gerilim & gizem', 'Bilim kurgu', 'Aksiyon & macera'] },
    { q: 'Gece 01:00’de acıksak ortak sipariş?', opts: ['Pizza', 'Dürüm / çiğ köfte', 'Tost / sandviç', 'Tatlı / waffle'] }
  ],
  3: [
    { q: 'Birlikte bir evcil hayvan alsak?', opts: ['Uykucu bir kedi', 'Enerjik bir köpek', 'Tatlı bir kuş', 'Tavşan'] },
    { q: 'Büyük ikramiye çıksa ilk ne alalım?', opts: ['Dünya turu bileti', 'Hayalimizdeki ev', 'Süper bir araba', 'Kendi kafemizi açarız'] },
    { q: 'En huzurlu arka plan sesi hangisi?', opts: ['Yağmur sesi', 'Deniz dalgası', 'Şömine çıtırtısı', 'Sakin akustik müzik'] }
  ],
  4: [
    { q: 'Uzak mesafede en çok ne iyi gelir?', opts: ['Görüntülü sohbet', 'Gün içi minik fotolar', 'Birlikte oyun oynamak', 'Buluşma günü saymak'] },
    { q: 'Birbirimize en çok yakışan sürpriz?', opts: ['El yazısı bir not', 'Sevdiğin yemeği yapmak', 'Habersiz çıkıp gelmek', 'Anlamlı küçük hediye'] },
    { q: '5 yıl sonra kendimizi nerede görelim?', opts: ['Sıcak kendi yuvamızda', 'Yeni bir ülkede', 'Bol bol gezerken', 'Kendi işimizi kurmuş'] }
  ]
};

const MEMORY_EMOJI_POOL = [
  '🦊', '🐱', '☕', '🌙', '🌻', '🍓', '🎧', '✈️', '🍕', '🎨', '⛵', '🧸', '🎸', '🌈'
];

const SEASON_META = [
  { id: 1, title: 'Sezon 1', subtitle: 'Başlangıç & Isınma', triviaTheme: 'Genel Kültür', memoryPairs: 6 },
  { id: 2, title: 'Sezon 2', subtitle: 'Sinema, Müzik & Keşif', triviaTheme: 'Sanat & Kültür', memoryPairs: 8 },
  { id: 3, title: 'Sezon 3', subtitle: 'Dünya Turu & Zekâ', triviaTheme: 'Dünya & Gezi', memoryPairs: 8 },
  { id: 4, title: 'Sezon 4', subtitle: 'Büyük Final', triviaTheme: 'Bilim & Mantık', memoryPairs: 10 }
];

// Bir kampanya (4 sezon × 4 bölüm) için deterministik olarak tüm içeriği üret
function buildCampaignData(campaignSeed) {
  const seed = Number(campaignSeed) || 1001;
  const shuffledWords = seededShuffle(FIVE_LETTER_WORDS, seed + 77);

  return SEASON_META.map((sMeta, sIdx) => {
    const sSeed = seed + (sIdx + 1) * 997;
    const triviaQs = seededShuffle(TRIVIA_POOLS[sMeta.id], sSeed + 11).slice(0, 5);
    const targetWord = shuffledWords[sIdx] || 'SEVGİ';
    const chosenEmojis = seededShuffle(MEMORY_EMOJI_POOL, sSeed + 23).slice(0, sMeta.memoryPairs);
    const memoryDeck = seededShuffle([...chosenEmojis, ...chosenEmojis], sSeed + 37);
    const matchQs = MATCH_POOLS[sMeta.id];

    return {
      id: sMeta.id,
      title: sMeta.title,
      subtitle: sMeta.subtitle,
      episodes: [
        {
          id: 1,
          type: 'trivia',
          icon: '🧠',
          title: sMeta.triviaTheme,
          shortTitle: 'Bilgi Yarışı',
          desc: '5 hızlı soru — her doğru +20 puan!',
          maxScore: 100,
          questions: triviaQs
        },
        {
          id: 2,
          type: 'word',
          icon: '🔤',
          title: '5 Harfli Kelime Avı',
          shortTitle: 'Kelime Avı',
          desc: 'İkinize aynı TDK kelimesi gelir. Az denemede bul, yüksek puan al!',
          maxScore: 100,
          targetWord
        },
        {
          id: 3,
          type: 'memory',
          icon: '🃏',
          title: `Hafıza (${sMeta.memoryPairs} Çift)`,
          shortTitle: 'Hafıza',
          desc: 'Aynı kart diziliminde tüm çiftleri en az hamlede eşleştir!',
          maxScore: 100,
          pairs: sMeta.memoryPairs,
          deck: memoryDeck
        },
        {
          id: 4,
          type: 'match',
          icon: '💞',
          title: 'İkili Uyum Finali',
          shortTitle: 'İkili Uyum',
          desc: '3 soruda hem kendi cevabını seç hem sevgilini tahmin et!',
          maxScore: 100,
          questions: matchQs
        }
      ]
    };
  });
}

module.exports = {
  SEASON_META,
  buildCampaignData,
  seededShuffle
};
