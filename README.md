# Freedrive

Tarayıcıda çalışan 3B sürüş ve drift oyunu (Three.js, saf JavaScript modülleri, derleme adımı yok).

- `index.html` oyun. Modlar: Serbest sürüş (sonsuz, prosedürel yol) ve Liman pisti
- `rota.html` gerçek rota denemesi: yolu, yüksekliği ve çevreyi canlı servislerden çeker
- `models/` araç modelleri, `src/` bunları üreten betikler

Dosyalar bir web sunucusundan açılmalı (GitHub Pages yeterli); çift tıklayarak açılmaz.

## Rota verisi

Depoda harita verisi yok; oyuncu bir rota seçince tarayıcı şu servislerden ister:

| Ne | Nereden |
|---|---|
| Yolun şekli | OSRM açık sunucusu (OpenStreetMap verisi, © OpenStreetMap katkıcıları, ODbL) |
| Yükseklik ve arazi | AWS Terrain Tiles (Mapzen), yedek: Open-Meteo |
| Tünel, köprü, orman, deniz, yerleşim | OpenFreeMap (© OpenMapTiles, OpenStreetMap verisi), yedek: Overpass |

Servisler ücretsiz ve ticari olmayan kullanım içindir: rota başına az sayıda istek atılır.

## Rota modu
Oyuncu iki yer yazar, aradaki gerçek yol tarayıcıda kendiliğinden kurulur. Depoda harita verisi yoktur; hiçbir rota elle hazırlanmaz.

| Dosya | İş |
|---|---|
| `route-data.js`, `mvt.js` | Yer arama, yolun çizgisi, yükseklik ve harita karolarını indirir, cihazda saklar |
| `route.js` | Çizgiden sürülebilir yol, eğim, köprü, tünel, kasaba; çevredeki arazi, deniz, ağaç ve evler |
| `routeside.js` | Bariyer, banket, köprü, tünel, tabela |
| `sideroads.js` | Çevredeki öbür yollar: yonca rampaları, üst ve alt geçitler, üzerlerindeki araçlar (görüntü) |
| `routemap.js` | Küçük harita ve tüm rota haritası, gişe / tesis / benzinlik simgeleri |
| `trip.js` | Menüdeki rota seçimi ve kaldığın yerden devam |
| `rota.html` | Veri servislerini deneme sayfası |

Veri: © OpenStreetMap katkıcıları, OpenMapTiles, OpenFreeMap. Yol: OSRM. Yükseklik: Mapzen Terrain Tiles (AWS). Gişe, tesis, benzinlik: Overpass, yedek OpenFreeMap z14. Yer arama: Open-Meteo / GeoNames, yedek Photon.
Logodaki yazı Exo 2 (SIL OFL) harflerinden çizildi.

## Yayına göndermeden önce
`node src/stamp.mjs` çalıştır: dosya adreslerine sürüm ekler, telefon eski ve yeni dosyaları karıştırmaz.

## /yeni/ sürümü

`yeni/` klasörü oyunun ayrı duran deneme sürümüdür: https://serhat06yildiz.github.io/Freedrive/yeni/
Kök klasördeki oyuna dokunmaz; yalnızca `models/` klasörünü ve simgeleri ortak kullanır.

- `atmos.js` hava, akan zaman, lambalar; `farland.js` ufuktaki gerçek dağlar, uzak kasaba ışıkları, ot; `scenery.js` elektrik hatları, rüzgâr gülleri, radarlar
- `wonders.js` sürüler, tekneler, balonlar, yamaç paraşütü, uçak
- `tuner.js` radyo: ülkenin en çok açılan 10 istasyonu (radio-browser.info), telefonda çalan müzik, internetsiz `radio.js`
- `route.js` içinde `_underpasses` şehir içi alt geçitler (yol alçalır, üstü düz kalır), `_seamsAt` köprülü kavşaklar: ana yol tam genişlikte sürer, rampa dış şeritten ayrılır ya da katılır
- `route-data.js` içinde `keepToMain`: rota ana yoldan yan yola çıkıp aynı yola geri dönüyorsa düz devam edecek biçimde yeniden sorulur
- `peel.js` ayrım ve katılımlar: ana yolun şeritleri sürer, kol kenarda ek şerit olarak başlar, arada taralı alan ve ayrım ucu
- `sideroads.js` içinde `raise`: şehirde köprüye çıkan yol toprak dolgu yerine istinat duvarlarıyla yükselir
- `houses.js` binaların türü, kat sayısı ve görünüşü (kat sayısı: önce haritadaki değer, sonra aynı sitenin ikiz blokları, sonra uydu yüzey modeli `fetchSurface` + çevredeki bilinen binalar, en son binanın şekli); `city.js` şehir ve kasabaların gerçek sokakları, binaları, rotaya dönüş yolu, sokak araçları (veri `route-data.js` içindeki `fetchCity` ile rota kurulurken iner); `pickmap.js` haritadan yer seçme
- `views.js` deniz, göl ve vadi tarafındaki manzara cepleri; `walk.js` arabadan inip yürüme; `album.js` telefonda saklanan fotoğraflar
- `journey.js` para, görevler, yakıt, ceza, rozetler, seyahat defteri, sesli yol tarifi, otopilot; `radio.js` telefonda üretilen müzik
- Damga: `cd yeni && node ../src/stamp.mjs`
