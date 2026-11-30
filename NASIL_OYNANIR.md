# İkimiz — iPhone, iPad, Tablet ve Uzaktan Oynama Rehberi

**İkimiz**, kız arkadaşının App Store’dan veya Play Store’dan hiçbir şey indirmesine gerek kalmadan doğrudan telefonundan (veya tabletinden) gerçek uygulama gibi açıp oynayabileceği, **zayıf internet dostu** 10 modlu çift oyun platformudur.

---

## Desteklenen Tüm Cihazlar
- **Tüm iPhone Serileri (iOS Safari):** iPhone 11, 12, 13, 14, 15, 16 (SE, Mini, Plus, Pro, Pro Max). Çentik (Notch), Dynamic Island ve alt Home çubuğu güvenli alanlarına tam uyumludur.
- **iPad & iPadOS:** iPad Mini, iPad Air, iPad Pro (dikey ve yatay ekran + parmak ve Apple Pencil ile çizim desteği).
- **Android Telefonlar & Tabletler:** Samsung, Xiaomi, Lenovo vb. tüm telefon ve tabletlerde tek tıkla ana ekrana kurulum (PWA) destekler.
- **Bilgisayar:** Windows / Mac tarayıcılar.

---

## Kız Arkadaşının Telefonunda Gerçek Uygulama Gibi Nasıl Açılır?

Hiçbir dosya veya mağaza uygulaması kurmasına gerek yok — sadece linke tıklaması yeterli!  
Üstelik **1 kez Ana Ekrana eklerse**, uygulama telefona önbelleklenir (Service Worker), her açılışta neredeyse **0 KB** veri harcar ve tam ekran iPhone uygulaması gibi açılır:

### iPhone (11–16) ve iPad’de Ana Ekrana Ekleme
1. WhatsApp’tan gönderdiğin oyun linkini **Safari** ile açsın.
2. Ekranın en altındaki **Paylaş** simgesine (**⬆️ kare içinden yukarı ok**) dokunsun.
3. Aşağı kaydırıp **“Ana Ekrana Ekle”** seçeneğine dokunsun ve **Ekle** desin.
4. Artık iPhone ana ekranında kalpli **İkimiz** ikonu olacak — her akşam oradan tam ekran açıp oynayabilirsiniz!

### Android Telefon ve Tablette Ekleme
1. Linki Chrome ile açınca üstte beliren **“Yükle”** butonuna dokunsun (veya sağ üst `⋮` menü → **Ana ekrana ekle / Uygulamayı yükle**).

---

## Uzaktan Nasıl Oynayacaksınız? (3 Kolay Yöntem)

### Yöntem 1: Şu An 30 Saniyede Hemen Oyna (Hesap Gerekmez)
Bilgisayarın açıkken hemen oynamanın en hızlı yolu:
1. Bu klasördeki **`BASLAT_UZAKTAN.bat`** dosyasına çift tıkla (veya terminalde `npm run share` yaz).
2. 5–10 saniye içinde ekranda `https://....trycloudflare.com` şeklinde güvenli bir link çıkacak.
3. Sen de bu linki telefonundan veya bilgisayarından aç → **“Oda Kur & Link Al”** butonuna bas.
4. Odadaki yeşil **“WhatsApp’tan Gönder”** butonuna basıp davet linkini kız arkadaşına yolla.
5. Kız arkadaşın iPhone/iPad/Android’den linke dokunsun, adını yazıp **“Odaya Katıl”** desin — ikiniz anında aynı masadasınız!  
*(Not: Oyun süresince bilgisayarındaki siyah pencere açık kalmalıdır.)*

### Yöntem 2: Vercel ile Kalıcı 7/24 Ücretsiz Link (En Rahat — Bilgisayar Kapalıyken Bile!)
Bilgisayarını açmaya gerek kalmadan canınız ne zaman isterse telefonlarınızdan girip oynamak için (1 kez, 3 dakika):
1. Bu klasörü ücretsiz bir **GitHub** deposuna yükle.
2. [Vercel.com](https://vercel.com) hesabına gir → **Add New > Project** → GitHub deponu seç → **Deploy** butonuna bas (projedeki `vercel.json` tüm ayarları otomatik yapar!).
3. **Çok Önemli (İki farklı telefondan canlı oda için — ücretsiz, 2 tık):**
   - Deploy bittikten sonra Vercel projenin üst menüsünden **Storage** sekmesine gir.
   - **Create Database → Upstash Redis** (veya Marketplace’ten **Upstash for Redis** ücretsiz planı) seçip bu projeye bağla (**Connect Project**).
   - Bağladıktan sonra **Deployments** sekmesinden son dağıtıma **Redeploy** de.
4. Artık `https://senin-proje.vercel.app` linki 7/24 açık, ultra hızlı ve tamamen ücretsiz! İkiniz de telefonlarınızın **Ana Ekranına** ekleyin.

*(Alternatif: İstersen hazır `render.yaml` ile Render.com üzerinden de tek tıkla yayınlayabilirsin.)*

### Yöntem 3: İnterneti Çok Kötüyse / 1 Çubuk Çekiyorsa (Sıralı Kod Modu — 0 KB Canlı Bağlantı)
Canlı bağlantı bile kopuyorsa:
1. Uygulamada **“Sıralı Kod (WhatsApp Dostu)”** modunu açın.
2. Sırası gelen hamlesini yapıp **“Sırayı Kodla Gönder” → “WhatsApp’tan Yolla”** der.
3. Karşı taraf linke dokununca hamleyi görüp kendi hamlesini geri yollar — canlı internet gerekmez!

---

## iPhone / Zayıf İnternet İçin Özel Koruma Özellikleri
- **Kilit Ekranı / WhatsApp Koruması:** Kız arkadaşın oyun sırasında WhatsApp’a geçip mesaj yazsa veya iPhone ekranını kilitleyip geri açsa bile uygulama otomatik yeniden eşitlenir, oyun asla donmaz veya sıfırlanmaz.
- **Yakınlaştırma (Auto-Zoom) Yok:** Tüm metin kutuları iOS Safari’nin zorla ekranı büyütmesini önleyecek şekilde ayarlandı.
- **Parmakla Çizimde Kayma Yok:** *Çiz & Tahmin Et* tuvalinde parmakla veya Apple Pencil ile çizerken sayfa kaymaz veya yanlışlıkla yenilenmez.
- **Çok Düşük Veri:** Tüm uygulama ~63 KB’dır ve telefonda saklanır; bir akşam boyunca saatlerce oynasanız bile tek bir fotoğraftan az internet harcar.
