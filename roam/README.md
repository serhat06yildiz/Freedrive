# Free roam denemesi

`yeni/` klasörünün 26 Aralık 2026 sabahki kopyası (416aba0) üzerine kurulu ayrı deneme sürümü: https://serhat06yildiz.github.io/Freedrive/roam/
`yeni/` ve kök klasördeki oyuna dokunmaz; yalnızca `models/` klasörünü ortak kullanır. Aynı adreste durduğu için ayarlar ve cüzdan ortaktır.

Oyuncu yalnız başlangıç seçer. Rota yoktur; dünya, arabanın çevresinde harita kareleri (z14, 1,2–2 km) olarak kurulur ve arkada silinir.

| Dosya | İş |
|---|---|
| `roam.js` | `Roam`: rota nesnesinin (`Route`) yerine geçer. Hangi karelerin gerektiğini seçer (araba + gidiş yönü), indirir, küçük dilimlerle kurar, siler. Yükseklik ve örtü karoları da burada |
| `roads.js` | Bir karenin yolları: `layRoads` çizgileri 8 m aralıklı noktalara çevirir (yalnız kendi karesine bağlı), `level` yükseklikleri hesaplar. Yerleşmiş komşu karenin yolları sabit kalır, bu yüzden sınırda basamak olmaz |
| `roamcity.js` | `City`'nin kare kare büyüyüp küçülen hali: binalar, sokak bağlantıları, sokak araçları için veriler |
| `roamtrip.js` | Menüdeki başlangıç seçimi ve kaldığın yerden devam (`fd-roam`) |

`yeni/` dosyalarında değişen yerler `roam` sözcüğüyle bulunur: `canyon.js` (duvarlar, başlangıç, trafik), `route.js` (tünel üstü zemin, eksik veriyle kurulan zeminin yenilenmesi), `city.js` (tünel çizimi), `game.js`, `index.html`. `mvt.js` içinde `walkTile` karoyu parça parça okur.

Bir karenin hali (`T.s`): 0 bekliyor, 1 iniyor, 2 indi, 3 yollar okundu, 4 yerinde. Bir kare ancak sekiz komşusu okununca kurulur.
Settings > Show frame rate açıkken sol üstte yüklü kare sayısı ve inen veri görünür.

## Henüz yok
- Navigasyon düğmesi (2. aşama)
- Şehir dışında trafik, otopilot, gişe, benzinlik, hız kamerası, ışıklar; çok şeritli yolların rota modundaki kalitesi (3. aşama)
- Uydudan bina yükseklikleri ve eksik binalar (`openmap.js`): burada yalnız harita karosundaki veri kullanılır

Yayına göndermeden önce: `cd roam && node ../src/stamp.mjs`
