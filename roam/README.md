# Free roam denemesi

`yeni/` klasörünün 26 Aralık 2026 sabahki kopyası (416aba0) üzerine kurulu ayrı deneme sürümü: https://serhat06yildiz.github.io/Freedrive/roam/
`yeni/` ve kök klasördeki oyuna dokunmaz; yalnızca `models/` klasörünü ortak kullanır. Aynı adreste durduğu için ayarlar ve cüzdan ortaktır.

Oyuncu yalnız başlangıç seçer. Rota yoktur; dünya, arabanın çevresinde harita kareleri (z14, 1,2–2 km) olarak kurulur ve arkada silinir.

| Dosya | İş |
|---|---|
| `roam.js` | `Roam`: rota nesnesinin (`Route`) yerine geçer. Hangi karelerin gerektiğini seçer (araba + gidiş yönü), indirir, küçük dilimlerle kurar, siler. Yükseklik ve örtü karoları da burada |
| `roads.js` | Bir karenin yolları: `layRoads` çizgileri 8 m aralıklı noktalara çevirir (yalnız kendi karesine bağlı), `level` yükseklikleri hesaplar. Yerleşmiş komşu karenin yolları sabit kalır, bu yüzden sınırda basamak olmaz |
| `roamcity.js` | `City`'nin kare kare büyüyüp küçülen hali: binalar, sokak bağlantıları, sokak araçları için veriler |
| `roamopen.js` | Karo dışındaki açık veri, kare kare: haritaya çizilmemiş binalar ve yükseklikler (Overture, GlobalBuildingAtlas; `openmap.js`), ana yolların şerit sayısı ve hız sınırı (Overpass, z12 karosu başına bir soru). Kare bunları sınırlı süre bekler, gelmezse onlarsız kurulur; servis üç kez yanıt vermezse bir dakika sorulmaz |
| `openwork.js` | Aynı verinin arka planda (worker) indirilip açılması, oyun takılmasın diye. `geo.js` ortak hesapları tutar |
| `guide.js` | Yön tabelalarının aklı: ana yolların nereye gittiği. Yol ağını haritanın üç ölçeğinden kurar (z12: ayrımın çevresi, z9: 60 km'ye kadar, z7: uzak şehirler), her yerleşim için en kısa yolu geriye doğru hesaplar ve her ayrımda hangi kolun nereye gittiğini seçer. Çizimden haberi yoktur |
| `guidesigns.js` | Tabelaların yeri (yol kenarında ayaklı, şehirde ve geniş yolda konsol direkli) ve resmi. Yalnız yakındakiler çizilir |
| `roamtrip.js` | Menüdeki başlangıç seçimi ve kaldığın yerden devam (`fd-roam`) |

`yeni/` dosyalarında değişen yerler `roam` sözcüğüyle bulunur: `canyon.js` (duvarlar, başlangıç, trafik), `route.js` (tünel üstü zemin, eksik veriyle kurulan zeminin yenilenmesi), `city.js` (tünel çizimi), `game.js`, `index.html`. `mvt.js` içinde `walkTile` karoyu parça parça okur.

Bir karenin hali (`T.s`): 0 bekliyor, 1 iniyor, 2 indi, 3 yollar okundu, 4 yerinde. Bir kare ancak sekiz komşusu okununca kurulur.
Settings > Show frame rate açıkken sol üstte yüklü kare sayısı ve inen veri görünür.

## Yön tabelaları
- Yalnız en az iki ana yolun (otoyol, devlet yolu, il yolu ve benzeri) ayrıldığı yerlerde durur; en alt sınıf yol ancak bir köye ya da kasabaya götürüyorsa sayılır.
- Bir tabelada her yön için yakındaki yer ve uzaktaki büyük yer yazar. Bir yer yalnız en kısa yolunun geçtiği yönde anılır.
- Renkler ülkeye göredir (`LOOK`): Türkiye'de otoyolda yeşil, öteki yollarda mavi; otoyola giden satır mavi tabelada yeşil zeminlidir. Mil kullanan ülkelerde uzaklık mildir.
- Döner kavşaklar haritada işaretli değildir, biçiminden tanınır (`rounds`).
- Hesap küçük dilimlerle yapılır; başlangıçtan sonra ilk tabelalar birkaç saniye geç gelir.

## Şeritler ve binalar
- Genişlik `roads.js` içindeki `widen` ile belli olur: haritada sayılmışsa o, değilse iki gidiş yönünün arasına sığan kadar. `nl` tek yönlü yolun, `nb` çift yönlü yolun şerit sayısıdır.
- Yola değen bina silinmez, gerektiği kadar kırpılır (`_apart`). Otoparka ya da kapıya giden servis yolları binaya dokunmaz: Arcadium bu yüzden kayboluyordu.

## Henüz yok
- Navigasyon düğmesi (2. aşama)
- Şehir dışında trafik, otopilot, gişe, benzinlik, hız kamerası, ışıklar; çok şeritli yolların rota modundaki kalitesi (3. aşama)
- Trafik ışıkları ve yaya geçitleri (`openmap.js`, details)

Yayına göndermeden önce: `cd roam && node ../src/stamp.mjs`
