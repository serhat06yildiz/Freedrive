# Driveatlas

Eski adı Freedrive. Oyunun kendisi `yeni/` klasöründedir (notları: `yeni/README.md`); kök klasördeki oyun eski sürümdür, `roam/` yalnızca oraya yönlendirir.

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

`yeni/` klasörü oyunun kendisidir: https://serhat06yildiz.github.io/Freedrive/yeni/
Kök klasördeki oyuna dokunmaz; yalnızca `models/` klasörünü ortak kullanır; simgesi, yazı tipi (`fonts/`, Overpass, SIL OFL) ve bildirimi kendindedir.

- `atmos.js` hava, akan zaman, lambalar; `farland.js` ufuktaki gerçek dağlar, uzak kasaba ışıkları, ot; `scenery.js` elektrik hatları, rüzgâr gülleri, radarlar
- `wonders.js` sürüler, tekneler, balonlar, yamaç paraşütü, uçak
- `brand.js` oyunun adı ve logonun çizimi (afiş ve fotoğraflar için); `country.js` rotanın geçtiği ülkeler ve sınırların yeri (Overture Maps)
- `tuner.js` radyo: rotanın o anda geçtiği ülkenin en çok açılan 10 istasyonu (radio-browser.info), telefonda çalan müzik, internetsiz `radio.js`
- `route.js` içinde `_underpasses` şehir içi alt geçitler (yol alçalır, üstü düz kalır), `_seamsAt` köprülü kavşaklar: ana yol tam genişlikte sürer, rampa dış şeritten ayrılır ya da katılır
- `route-data.js` içinde `keepToMain`: rota ana yoldan yan yola çıkıp aynı yola geri dönüyorsa düz devam edecek biçimde yeniden sorulur
- `peel.js` ayrım ve katılımlar: ana yolun şeritleri sürer, kol kenarda ek şerit olarak başlar, arada taralı alan ve ayrım ucu
- `sideroads.js` içinde `raise`: şehirde köprüye çıkan yol toprak dolgu yerine istinat duvarlarıyla yükselir
- `houses.js` binaların türü, kat sayısı ve görünüşü (kat sayısı: önce haritadaki değer, sonra aynı sitenin ikiz blokları, sonra uydu yüzey modeli `fetchSurface` + çevredeki bilinen binalar, en son binanın şekli); `city.js` şehir ve kasabaların gerçek sokakları, binaları, rotaya dönüş yolu, sokak araçları (veri `route-data.js` içindeki `fetchCity` ile rota kurulurken iner); `pickmap.js` haritadan yer seçme
- `views.js` deniz, göl ve vadi tarafındaki manzara cepleri; `walk.js` arabadan inip yürüme; `album.js` telefonda saklanan fotoğraflar
- `journey.js` para, görevler, yakıt, ceza, rozetler, seyahat defteri, sesli yol tarifi, otopilot; `radio.js` telefonda üretilen müzik
- `cockpit.js` araç içi: her arabaya kendi görünüşü (`LOOK`), iğneli ya da dijital kadran, orta ekran, dikiz ve yan aynalar (`rearView` game.js'te, yalnız en yüksek görüntü ayarında)
- Gerçek modelli arabalar: `cars.js` içinde `glb: true` olanlar. Dosyalar `models/real/<ad>.glb` (ayrıntılı), `_mid.glb` (yol), `_cabin.glb` (iç mekân, arabaya binince iner), `_license.txt` (kaynak ve lisans, silinmemeli). `cockpit.js` `REAL` göz yeri, direksiyon eğimi, cam ve ekran yerleri; `_real` kabini kurar, kabin inmezse `_make` eski usul kabini yapar. Kaynak modeli bu dosyalara çeviren betikler: `src/bake86.mjs.txt`, `src/bake_lib.mjs.txt`, `src/tex86.py.txt` (Touge 86); `src/bake_core.mjs.txt`, `src/bakecars.mjs.txt` (Supra, R34, E36, RX-7, Civic, Impreza), `src/bake_civic_cabin.mjs.txt` (Civic kabini; parçaları oyunun kendi malzeme adlarını taşır, `cabin: true`). Yedi arabanın hepsinde gerçek gövde ve kabin var (2 Ocak 2027): `src/bake_cabkit.mjs.txt` ortak araçlar, `src/bake_cabin_e36.mjs.txt`, `_supra`, `_rx7`, `_r34`, `_impreza`. Önce kabin pişirilir ve `models/real`a konur, sonra gövde: camdan görünen iç, kendi kabininden alınır (`within` gövdeden taşanı atar). `SIZE` + `refit` jant ve lastiği gerçek ölçüsüne getirir, `round` köşeli lastiği yuvarlar, `bare` kabindeki ikinci dış aynayı atar. R34'ünki gerçek bir arabanın taramasından: `src/r34_scan_*.py.txt` taramayı düz kesitlere açar, boşlukları ince bir deri gibi gerer, fotoğraftaki ışığı siler, parçaları `bake_cabin_r34`e verir. Kaynak ve lisans `<ad>_cabin_license.txt`; R34, E36 ve Impreza (ve RX-7'nin iç aynası) CC BY-NC, yani oyun paralı olamaz. Göstergeler `clusters.js` içinde, arabaların gerçek panellerinin fotoğraflarına bakılarak çizildi (AE86'nın dijitali `cockpit.js` `_retro`); hız kadranları 180'de bitmesin diye uzun ölçekli. `REAL` içinde `pods` küçük yuvarlak saatler, `pull` el freninin tutulduğu yer. `_hollow`: içerideyken gövdenin kendi modelindeki iç parçalar gizlenir. Dışarıdan camdan bakınca her arabanın kendi koltukları görünür. `ROADCARS`: bu arabaların eski gövdeleri, yalnız trafikte kullanılır. Yalnız lisansı açık modeller konur; başka oyunlardan sökülmüş modeller oyun ücretsiz olsa da konmaz
- `glass.js` cam: `Drops` canlı damlalar (ağırlık, rüzgâr, arabanın ivmesi, tutunma; birleşir, iz bırakır), `wipers` kolların yeri ve boyu (sürücününki tavana kadar siler), sert frende tavandaki su öne iner. Ölçüler g cinsinden
- Telefon kuralı: gölgelendiricide `highp` yazılmayan tam sayı telefonda 16 bit kalır (PC'de 32). `RawShaderMaterial` ve son aşama (OutputPass) için `precision highp int` satırı şart; eksik olunca 1 Ocak 2027'de bütün ekran siyah kaldı. Her yayından önce `src/test_phone16.py.txt` telefonu bu yönden taklit eder ve kırpılan gölgelendiricileri sayar: liste boş olmalı
- `trafficcars.js` hafif trafik araçları: `MODERN` listesi (ad, sınıf, ölçü), `MIX` yoldaki sıklık, `COMMON`/`OWN` renkler; yakında tekerlekler ayrı ve döner, park edenlerin lambası sönük. `vehicles.js` ağır araçlar: kabin ve otobüs modelden, dorse ve kasa kodla
- Trafik modellerini üreten betikler: `src/car3_modern.py.txt` (otomobil, ticari), `src/car3_heavy.py.txt` (kabin, otobüs), `src/car3_mbuild.py.txt`, `src/car3_hbuild.py.txt`, uzak halleri `src/car3_mfar.mjs.txt`. Tasarımlar ve adlar oyuna özeldir, gerçek bir model taklit edilmez
- `route.js` `_viaducts`: şehir içi köprülerde ana yol rampayla yükselir, yan yol ve göbek yerde kalır; `peel.js` `part`/`partedAt` rampanın ana yoldan ayrıldığı yükseklik farkı
- `signs.js` işletme adları: `tradeOf` haritadaki türü bizim türlere çevirir, `place` işletmeyi binanın yola bakan duvarına yerleştirir, `Sheet` 200 m'lik karenin bütün tabelalarını tek resme çizer. Adlar `route-data.js` `cityTile` içinde `biz` listesine gelir; şehir dışında `fetchRoadside` yol üstündeki lokanta ve otellerin karolarını ekler. Bina çizilmemişse `city.js` `_stall` küçük bir yapı koyar, yol kenarına `_pole` tabela diker
- `bake.js` toprak, çim, kaya, asfalt ve bulutun yakın resimleri: oyun açılırken ekran kartında bir kez çizilir, indirilmez (kırmızı-yeşil eğim, mavi parlaklık). Telefon grafik belleğini boşaltırsa `rebake` yeniden çizer
- `ground.js` zemin malzemesi (`groundMaterial`: toprak, çim, tarla sıraları, dik yerde kaya), asfalt (`roadSurface`), kilit taşı (`paving`), dökme beton (`poured`); `setRegion` toprak ve kaya rengini bölgeye göre verir. Bölge: `route.js` `clim` (iklim ve yavaş değişen dört sayı)
- `flora.js` bütün bitkiler: tek yaprak resmi, `KIND`/`BUSH` türler, `MIX` hangi iklimde ne büyür, `Flora` yakındakileri tam, uzaktakileri iki çapraz resim olarak çizer
- `facade.js` bütün bina yüzleri tek malzeme: sekiz cephe türü; doku koordinatı = açıklık + 256 x tür, kat + 64 x bina numarası
- `station.js` benzinlikler: altı renk takımı, üç çatı biçimi (adından seçilir)
- `openmap.js` harita karolarının bilmediği açık veri, telefon tarafından doğrudan büyük dosyaların parçaları okunarak: Overture (`buildings`, `base` PMTiles: eksik binalar, bina türü, ışık, geçit, sur) ve GlobalBuildingAtlas (parquet: uydudan yükseklik tahmini, CC BY-NC: oyun ücretsiz kalmalı). Süre sınırı 16 sn; gelmezse şehir eskisi gibi kurulur. `fetchSurface` her zaman yanında iner: iki yöntem birlikte tartılır. İşlenmiş hali cihazda saklanır
- `ads.js` reklam yüzeyleri (tır, kamyon, otobüs, rotada üst geçit), afişler tek resimde ve tek malzemede: yeni reklam `POSTERS` listesine girer. `Meter` görülmeyi sayar (en az 1 sn, yüzeyin yarısı ekranda, ekranın %1,5'i); sayı yalnızca cihazda (`fd-ads`). `brand.js` oyunun adı (logo ve başlık `index.html` içinde)
- `houses.js` `risen`: uydu metresinden kata çeviren eğri; katı haritada yazan 1635 binayla (18 ilçe) ayarlandı. `read` bunu biçimle, eski yöntemin sonucuyla (`q.other`, 0,35) ve haritada katı yazan benzer komşularla birleştirir; komşular ne kadar çok ve birbirine yakınsa o kadar ağır basar. 18 ilçede 3834 binayla ölçüldü: ortalama hata 1,5 kat, ±1 kat içinde %73 (eski yöntem 2,0 kat, %61)
- `crossings.js` ışıklar kavşak kavşak toplanır, `stopOwn`/`stopStreet` trafiğe ve otopilota nerede duracağını söyler; çizgiler, geçitler, direkler
- `landmarks.js` sur, burç, saat kulesi, müze, gar: `claim` haritadaki işareti binaya bağlar, `landmark` çizer
- `parquet.js` hazır paket (hyparquet ve fzstd, `LICENSES.txt`)
- `look.js` hazır gürültü resmi (`NT`), donanımla süzülen gölge (`shadowTarget`), ıslak ve karlı zemin; `quick.js` duran nesnelerin konumunu yeniden hesaplamaz
- Damga: `cd yeni && node ../src/stamp.mjs`
