# Driveatlas

Oyunun kendisi: https://serhat06yildiz.github.io/Freedrive/yeni/
Dört yer var: gerçek rota, free roam, Nordschleife ve serbest sürüş (sonsuz yol); hepsi tek başına, ilk ikisi arkadaşlarla da oynanır. `models/` klasörü kök klasördeki eski sürümle ortaktır.
Free roam ve online 28 Aralık 2026'ya kadar ayrı bir deneme klasöründeydi (`roam/`); o adres şimdi buraya yönlendirir ve davet bağlantısındaki odayı korur.

## Sürüş fiziği

İki modun ayrı modeli var (`physics.js`): `step()` realistik moddur, `stepDrift()` drift.

- **Realistic:** yol aracı. Direksiyonu, kaymayı ya da duruşu toplayan gizli yardım yoktur; çekiş kontrolü yalnız gazı kısar.
- **Drift:** oyunun ilk drift modelinin iskeleti (iki aks ve kaymayı taşıyan bir denetleyici), 2 Ocak 2027'de serbest bırakılmış hâliyle. O güne kadar arka lastikte 1,42 kat fazla tutuş vardı (realistikten çok), zayıf araba hiç kopmuyordu; gaz bırakılınca da 1 saniyede sertçe toplanıyordu. Şimdi tutuş yol lastiği kadar, `LOOSE` arkanın ne kadar serbest olduğunu anlatır: gaz ve tam direksiyon bir saniyede koparır, el freni hemen; ters direksiyon arkayı öbür yana geçirir; her şey bırakılınca iki saniyede toplanır. Araçların bu moda ait sayıları `cars.js` içinde `phys.dr`. Ölçüm: `src/phys_slide.mjs.txt` (kopma süresi, düğmelerle 25 ve 40 derecede kalma, toparlama, şerit değiştirirken kopmama)

Realistik ayarın verileri (`cars.js`, `phys.ch`): ön/arka ağırlık payı, dingil, lastik genişliği, diferansiyel, tork dağılımı yayımlanmış ölçülerden. Ağırlık merkezi yüksekliği, dönme ataleti, yalpa payı ve lastik eğrisi tahmindir; araçların testlerde anlatılan huyuna göre ayarlandı.

| Oyundaki araç | Ön/arka ağırlık | Dingil | Not |
|---|---|---|---|
| Midnight R34 | 55/45 | 2,665 m | 2,6 çift turbo altı silindir, 330 hp, 1540 kg, altı ileri (3,827…0,793; 3,545); arka ağırlıklı dört çeker |
| Raven GT | 53/47 | 2,55 m | Torsen, geniş arka lastik; bol gazda arka kopar |
| Buzzsaw R2 | 49/51 | 2,43 m | Torsen, düşük ağırlık merkezi; sınırda gaz kesince arka çıkar |
| Outlaw GTS | 50/50 | 2,70 m | %25 kilitli diferansiyel, dengeli |
| Jolt Type K | 61/39 | 2,62 m | önden çekiş, kilitsiz diferansiyel |
| Hailstorm R4 | 58/42 | 2,54 m | 35/65 tork dağılımı |

Genel tutuş düzeyi modern spor lastiğe göredir, dönem testlerinin yaklaşık %14 üstünde. Tezgâh denemeleri: `src/phys_*.mjs.txt`.

## Araç sesi

Ses kaydı ya da döngü yoktur; `synth.js` motoru her ses örneğinde yeniden hesaplar. `Motor`: her silindirin kendi basıncı ve hacmi, supaplar bu basınçla borulardaki dalgalar arasında birer açıklık. Her yanış biraz farklıdır, güçlü darbe borunun içinde dikleşir, sıcak gazda dalga hızlanır. Ölçüler `cars.js` içinde `sound.eng`: ateşleme sırası, hacim, eksantrik açıları, manifold, egzoz ve emme boyları.

Gerçek kayıtlarla karşılaştırma (sabit devir). "Hışırtı": 2–9 kHz arasında, notaların arasında kalan gürültü yatağının bütün sese göre düzeyi.

| | İlk hesaplanan ses | Şimdiki | Gerçek kayıtlar |
|---|---|---|---|
| Hışırtı, gazda 2500–6800 devir | -11 … -25 dB | -13 … -26 dB | -15 … -29 dB |
| Çıkışta tepe değer / doğrusal bölgenin üstünde kalan süre, tam gaz | 0,94 / %6'ya kadar | 0,65 / %0 | |

Tizin doğruluğu yalnız düzeyiyle ölçülmez: teyp hışırtısı düz akar, motorunki her darbeyle kabarıp söner. 2 kHz üstü bu yüzden egzoz darbesinin zarfıyla açılan, iki kulakta ayrı gürültüdür (`rs`); düzeyi günümüz kaydı olan Ferrari V8 ile denk (2k -13, 4k -19, 8k -30 dB).

Kıyas kayıtları: BMW M88 altı silindir (Outlaw için), atmosferik dört silindir (Jolt), Impreza 2002 (Hailstorm), Ferrari V8 ve arkadan alınmış yedi devirlik bir dizi. Döner pistonlu ve turbo altı silindirli motor için serbest kayıt bulunamadı; Buzzsaw, Raven ve Midnight ölçülerden hesaplanır.

Çıkış (`startAudio`): hafif sıkıştırma ve 0,7'ye kadar düz eğri; motor bu düzeyin altında kalır. "Sound through" ayarı telefon hoparlöründe 95 Hz altını keser ve o notaların üst seslerini biraz ekler (`p.small`).

`sound.cabin` olan araç (şimdilik yalnız Jolt Type K) kokpit kamerasında içeriden duyulur: emme sesi öndeki bölmeden, egzoz arkadan, kabin rezonanslarıyla. Kıyas için kullanılan kayıtlar depoda değildir. Tezgâh: `src/snd_*.txt`.

## Nordschleife
Menüdeki dördüncü yer. Harita servislerine ihtiyaç duymaz; verisi `ring/` klasöründe durur (3,4 MB, ilk açılışta iner ve cihazda saklanır).

| Dosya | İş |
|---|---|
| `ring.js` | `Ring`: rota nesnesinin yerine geçen kapalı pist. Çizgi, yüzey (`top`), zemin (`ground`), bariyerler, harita dönüşümü; tur sonunda metre sayacını başa alır (`wrap`). Hava fotoğrafı renkleri, ağaçlar ve binalar da buradan okunur |
| `ringroad.js` | 100 m'lik parçalar: asfalt (`trackSurface`, ground.js: beyaz çizgiler ve Karussell betonu), kerb, çim bandı, çift bariyer, tel örgü, levhalar, üst geçitler, yol yazıları, seyirciler |
| `ringland.js` | Çevre: arazi, orman, binalar (`RouteLand` üzerine kurulu) |
| `ringlap.js` | Tur zamanı (köprüden direğe ve tam tur, araba başına en iyi; `fd-ring`), süspansiyon ve zıplama (`Ride`), tur haritası |
| `ring/*.bin` | `track` yüzey (metre başına 17 nokta), `land` arazi 5 m + ağaçlar, `photo` zemin renkleri 2 m, `houses` binalar |

- Kaynak: Rheinland-Pfalz açık verisi (DGM1, lazer noktaları, DOP20 hava fotoğrafı, LoD2 binalar; dl-de/by-2-0) ve OpenStreetMap; hazır işlenmiş hali Nordschleife-Unity projesinden alındı. Asfalt kenarı, kerbler ve bariyerler hava fotoğrafından bulundu.
- Paketi yeniden üreten betikler: `src/ring_*.py.txt`. Dosyalar değişince `ring.js` içindeki `VER` de değişmeli.
- s birimi istasyondur (0,9986 m); tur 20800 istasyon, 208 parça.
- Tutunma: `Ride.load` (yaya binen yük) ile çarpılır; tepe üstünde azalır, çukurda artar. Yalnız burada geçerlidir, öteki modlarda sürüş aynıdır.
- Resmî logo ve marka görselleri bilerek kullanılmadı.
- Online odası yok.

## Free roam
Oyuncu yalnız başlangıç seçer. Rota yoktur; dünya, arabanın çevresinde harita kareleri (z14, 1,2–2 km) olarak kurulur ve arkada silinir.

| Dosya | İş |
|---|---|
| `roam.js` | `Roam`: rota nesnesinin (`Route`) yerine geçer. Hangi karelerin gerektiğini seçer (araba + gidiş yönü), indirir, küçük dilimlerle kurar, siler. Yükseklik ve örtü karoları da burada |
| `roads.js` | Bir karenin yolları: `layRoads` çizgileri 8 m aralıklı noktalara çevirir (yalnız kendi karesine bağlı), `level` yükseklikleri hesaplar (aşağıda). Yerleşmiş komşu karenin yolları sabit kalır, bu yüzden sınırda basamak olmaz |
| `roamcity.js` | `City`'nin kare kare büyüyüp küçülen hali: binalar, sokak bağlantıları, sokak araçları için veriler |
| `roamopen.js` | Karo dışındaki açık veri, kare kare: haritaya çizilmemiş binalar ve yükseklikler (Overture, GlobalBuildingAtlas; `openmap.js`), ana yolların şerit sayısı ve hız sınırı (Overpass, z12 karosu başına bir soru), ışıklar ve yaya geçitleri (Overture, z13 karosu). Kare bunları sınırlı süre bekler, gelmezse onlarsız kurulur; servis üç kez yanıt vermezse bir dakika sorulmaz |
| `openwork.js` | Aynı verinin arka planda (worker) indirilip açılması, oyun takılmasın diye. `geo.js` ortak hesapları tutar |
| `guide.js` | Yön tabelalarının aklı: ana yolların nereye gittiği. Yol ağını haritanın üç ölçeğinden kurar (z12: ayrımın çevresi, z9: 60 km'ye kadar, z7: uzak şehirler), her yerleşim için en kısa yolu geriye doğru hesaplar ve her ayrımda hangi kolun nereye gittiğini seçer. Çizimden haberi yoktur |
| `guidesigns.js` | Tabelaların yeri (yol kenarında ayaklı, şehirde ve geniş yolda konsol direkli) ve resmi. Yalnız yakındakiler çizilir |
| `roamsignals.js` | Trafik ışıkları, dur çizgileri ve yaya geçitleri, kare kare (`crossings.js` üzerine kurulu). Bir kavşak, çevresindeki yollar yerine oturunca kurulur |
| `roamtraffic.js` | Trafik (`Flow`): bütün sokaklarda akan araçlar. `canyon.traffic` listesinin yerine geçer |
| `roamtrip.js` | Menüdeki başlangıç seçimi ve kaldığın yerden devam (`fd-roam`) |

Ortak dosyalarda free roam'a ait yerler `roam` sözcüğüyle bulunur: `canyon.js` (duvarlar, başlangıç, trafik), `route.js` (tünel üstü zemin, eksik veriyle kurulan zeminin yenilenmesi), `city.js` (tünel çizimi), `game.js`, `index.html`. `mvt.js` içinde `walkTile` karoyu parça parça okur.

Bir karenin hali (`T.s`): 0 bekliyor, 1 iniyor, 2 indi, 3 yollar okundu, 4 yerinde. Bir kare ancak sekiz komşusu okununca kurulur.
Settings > Show frame rate açıkken sol üstte yüklü kare sayısı ve inen veri görünür.

### Sürerken harita ve yol tarifi

Üstteki iğne düğmesi, duraklatma sayfasındaki Map ya da PC'de N tuşu haritayı açar (`pickmap.js`, `openMap()`). Arama kutusu ve dokunulan yere kayma burada; iki seçenek var: "Guide me there" ve "Start from there" (odadayken ikincisi yok, çünkü dünya ortak).

Yol tarifi `wayto.js`: OSRM'den aracın baktığı yöne göre yol istenir, çizgi küçük haritada kalır, dünya değişmez. Çizgiden 40 m'den fazla ayrılınca ya da 90 m geri gidilince yeni yol istenir, en sık 7 saniyede bir. (`guide.js` başka şeydir: yön tabelalarının nereyi göstereceği.)

## PC ve tuşlar

Tuşlar `keys.js`: her işin en çok iki tuşu, Ayarlar'dan değişir, tarayıcıda saklanır (`fd-keys`). Başka işin tuşu seçilirse o iş tuşunu yitirir ve bu yazılır. Esc, Ctrl, Alt, F5, F11 ve F12 verilmez. Direksiyon hızı (`fd-quick`) yalnız PC'de, fizikte `steerK`.

Telefon düzeni mi PC düzeni mi olacağına asıl işaretçi karar verir (`isTouch`); dokunmatik ekranlı dizüstü PC sayılır. Sürüş tuşuna ya da fareye basınca PC, parmakla dokununca telefon düzeni gelir (`setTouch`).

## Siyah kare

İki nedeni vardı. Tuval yeniden boyutlanınca boşalır; kare hızını koruyan `gov` bunu çizimden sonra yapıyordu, her adım bir kare siyahtı. Şimdi `resize()` yalnız not eder, `fit()` çizimden hemen önce uygular. Öteki: sayı olmayan pikseller (NaN) parıltıyla bütün resme yayılabiliyordu; malzemeler ve son iki geçiş bunları bitlerine bakarak eler (`look.js`, `SOUND`). Son geçiş bu yüzden GLSL3. Deneme: `src/flicker.py.txt`.

## Yön tabelaları
- Yalnız en az iki ana yolun (otoyol, devlet yolu, il yolu ve benzeri) ayrıldığı yerlerde durur; en alt sınıf yol ancak bir köye ya da kasabaya götürüyorsa sayılır.
- Bir tabelada her yön için yakındaki yer ve uzaktaki büyük yer yazar. Bir yer yalnız en kısa yolunun geçtiği yönde anılır.
- Renkler ülkeye göredir (`LOOK`): Türkiye'de otoyolda yeşil, öteki yollarda mavi; otoyola giden satır mavi tabelada yeşil zeminlidir. Mil kullanan ülkelerde uzaklık mildir.
- Döner kavşaklar haritada işaretli değildir, biçiminden tanınır (`rounds`).
- Hesap küçük dilimlerle yapılır; başlangıçtan sonra ilk tabelalar birkaç saniye geç gelir.

## Şeritler ve binalar
- Genişlik `roads.js` içindeki `widen` ile belli olur: haritada sayılmışsa o, değilse iki gidiş yönünün arasına sığan kadar. `nl` tek yönlü yolun, `nb` çift yönlü yolun şerit sayısıdır.
- Yola değen bina silinmez, gerektiği kadar kırpılır (`_apart`). Otoparka ya da kapıya giden servis yolları binaya dokunmaz: Arcadium bu yüzden kayboluyordu.

## Yükseklikler ve köprüler
- `level` bir karenin ve komşularının bütün yollarını birlikte çözer. Her yol yaylı bir çıta gibidir: araziye yakın durmak ister, bükülmeyi sevmez, önemli yol daha serttir (`MASS`, `SPAN`). Birleşen yollar aynı yüksekliktedir, köprü ile altındaki yol arasında `CLEAR` metre kalır.
- Yer gerekince önce üstteki yol dolguyla yükselir, alttaki ana yol neredeyse yerinde kalır. Yan yollar ve yoncanın kolları bağlı oldukları yolla birlikte kalkar. Eskiden ana yol, dibinde birleşen kola bağlandığı için kalkamıyor, alttaki yol 7 m kazılıyordu (Ümitköy köprüsü).
- `settle` denklemi doğrudan çözer (seyrek çözüm), birkaç adımda; yalnız bazen çeken yaylar (köprü altı boşluğu, en büyük eğim) için yinelenir.

## Trafik
- Yoğunluk, yolun sınıfına göre km ve şerit başına araçtır (`DENS`). Ayarlardaki Traffic kaydırıcısı bunu 0 ile 3 katı arasında çarpar (`TRAF`, `fd-traffic`), öteki modlarda araç sayısını da değiştirir.
- Araç sayısı grafik ayarına göre sınırlıdır; sınır dolunca seyrekleşmez, doldurulan alan küçülür (en az 200 m).
- Yakındaki araçlar tam model, uzaktakiler tek çizimde basit modeldir.
- Sürücüler şeridini, sınırı ve mesafesini korur, kırmızıda durur, birleşirken ve dönerken yol verir, yavaş olanı sollar, yolda duran oyuncunun ya da park etmiş aracın çevresinden dolanır. Selektör elledir (`beam` game.js'te, tuş `#bf`, klavyede H): basılı kaldığı sürece uzunlar yanar, 50 m içinde sol şeritte önde giden yer bulunca sağa çekilir (`canyon.beam`). Kendiliğinden selektör yapılmaz.

## Online
Sunucu yok: her oda oyuncuların kendi telefonlarında yaşar. En çok 8 kişi (`MAX_PLAYERS`).
- `net.js`: açık odaların listesi, odaya giriş, davet bağlantısının odası, kim kurucu. Oyuncular birbirini herkese açık aktarıcılardan (Nostr) bulur, sonra doğrudan bağlanır (WebRTC, `trystero.js`). Bayat kalması önemsiz veriler (konumlar) için kayıpta takılmayan ikinci bir hat açılır.
- **Kurucu devri**: kurucu 0,4 saniyede bir herkese sıradakini söyler (puan: ekran açık mı, kare hızı, gecikme, Wi-Fi, pil). Çıkarken ya da telefonu cebe koyarken görevi hemen devreder; 1,4 saniye susarsa sıradaki kendiliğinden devralır. Geri dönen telefon aynı odaya normal oyuncu olarak girer.
- **Davet**: `#room=<8 harf>@enlem,boylam,yer`, rotada arkasında bir de varış: `@enlem,boylam,yer`. Ana ekrandan açılan oyunda bağlantı Online sayfasına yapıştırılır. Oda boşalmışsa bağlantıya ilk basan aynı odayı aynı yerde yeniden açar.
- `crew.js`: öteki oyuncular. Konum saniyede 20 kez gelir, hız ve ivmeyle şu ana taşınır; aradaki fark yumuşatılır. Herkes kendi arabasını kendisi sürer, o yüzden direksiyonda gecikme olmaz.
- **Ortak trafik** (`share.js`; yola göre ayrılan kısmı serbest dolaşımda `roamtraffic.js`, rotada `roadtraffic.js` ile `canyon.js` `_traffic`): her aracı tek telefon sürer: oyuncusu en yakın olan ya da araca az önce çarpan. Ötekiler onu yalnız ilerletir (`_ride`). Araç başına 21 bayt; yakındakiler saniyede 10, uzaktakiler 2,5-5 kez gider. Araç el değiştirirken sıra numarası artar, büyük olan geçerlidir. Sahibi giden araçları en yakındaki oyuncu devralır. Sürücüler bütün oyunculara yol verir, hepsini görür.
- **Rota odası**: yeni gelen, yolun çizgisini, sayılmış şeritleri ve durakları odadaki birinden alır (`recipe.js`, sıkıştırılmış; 600 km için yaklaşık 0,8 MB), haritayla araziyi kendisi indirir. Böylece yol iki telefonda aynı çıkar; sonunda noktalar karşılaştırılır (`offBy`), fark varsa oyuncuya söylenir. Rotada araç sayısı herkes için aynı kurala bağlıdır (`Row.want`), telefonun grafik ayarına göre değişmez. Yan sokaklardaki park etmiş ve gezen süs araçları her telefonda ayrıdır.
- **Aynı dünya**: serbest dolaşımda herkes odanın ilk başlangıç noktasını dünyanın sıfırı sayar (`Roam.open(start, …, at)`), böylece yollar, yükseklikler ve trafik ışığı saatleri birebir aynıdır. Trafik yoğunluğu, saat ve havayı kurucu belirler; herkesin kendi ayarı saklı kalır.
- `online.js`: menüdeki Online sayfası. Odadayken menü oyunu durdurmaz.
- Deneme için başka aktarıcı: `?relay=wss://…`

## iPhone
- Yakınlaştırma: Safari sayfa başındaki "yakınlaştırma yok" ayarını dinlemez. Oyundaki dokunuşlar bu yüzden sayfaya hiç ulaşmaz (game.js, "input" başı). Sayfa yine de büyürse resim aynı oranda küçültülür, yani ekranda bir şey değişmez. Yazı alanları 16 pikselden küçük olmamalı, yoksa Safari dokununca büyütür.
- Tam ekran: iPhone bunu yalnız videolara verir. Oyun, Ana Ekrana Ekle ile açılınca çubuksuz çalışır; düğme ve ilk açılıştaki kutu bunu anlatır. Ana ekrandaki oyunun ayarları Safari'dekinden ayrıdır.

## Çıkarılanlar
- Liman pisti (`track.js`, tur süresi, seyirciler): istek üzerine 28 Aralık 2026'da kaldırıldı.

## Henüz yok
- Online: bağlantı aktarıcısı (TURN). Bazı mobil ağlarda iki telefon birbirine doğrudan ulaşamıyor; o zaman "could not reach each other" yazıyor. Cloudflare hesabı açılınca `net.js` içindeki `cfg` ayarına `turnConfig` eklenecek
- Navigasyon düğmesi (2. aşama)
- Otopilot, gişe, benzinlik, hız kamerası; çok şeritli yolların rota modundaki kalitesi (3. aşama)

Yayına göndermeden önce: `cd yeni && node ../src/stamp.mjs`

## Binalar
- Bütün dünyalarda (sonsuz yol, rotalar, serbest sürüş, Nordschleife) evleri aynı kod çizer: `houses.js` `dress()` + `facade.js` (cephe) + `roofs.js` (çatı) + `shopfront.js` (vitrin). Sonsuz yolun kasaba ve şehirleri `urban.js`: `place()` binayı yola oturtur, `erect()` çizdirir, `hand()` ekrana verir, `rear()` arka sıradaki ev ve kuleler (`canyon.js` `_buildings` yerlerini söyler).
- **Renk**: köşe renkleri doğrusal (linear) değerdir, 0,9 kar beyazı demektir. Sıva `dull()` ile donuklaştırılır (renk ×0,72, parlaklık ×0,74); tuğla, kiremit ve tabela tonları da buna göre. Kiremit dokusunun ortalaması (.165 .057 .028); gri çatı isteyen tint bunu dengelemeli (`styles.js`).
- **Eskime** (`facade.js`): her evin yaşı var; yağmur izi, lekeler ve dipteki toz yaşa göre artar. Örnekleme duvar boyunca yapılır (`P.x` = duvar yönü), yoksa izler yatay çıkar.
- **Çevreye oturma**: `BOUNCE` (`look.js`, `game.js farLight`) güneşli yolun duvara geri attığı ışık; `golge` şeritleri saçak altı ve duvar dibi; sis formülündeki ikinci terim uzaktaki her şeye ince hava perdesi verir.
- **Gece**: pencerelerin yaklaşık üçte biri yanar, çoğu sıcak ve loş. Vitrinlerin bir kısmı karanlık, bir kısmında kepenk iner (`shopfront.js`, `h3`).
- Cami `houses.js` `mosque()`; saat kulesi ve ahır `urban.js`.

## Gece görüntüsü ve kokpit kamerası (`cine.js`)

Görünüm hedefi gece çekilmiş bir film: kabin siyaha yakın, göstergeler arkadan ışıklı, dışarısı akıyor, lambalar mercekte yatay çizgi bırakıyor. Kod ve çizimlerin tümü bu depoya aittir.

- **Baş** (`Head`): her yön için ayrı yay. Frende öne, gazda arkaya, virajda dışa; tümsekte düşey. Viraja ve kayarken yola bakar. Ayar: *Head movement* (`fd-head` 0 / 0.5 / 1).
- **Akan dünya** (`SMEAR`): derinlik okunmaz. Kabin ve kendi kaportamız resmin alfa kanalına 0 yazar (`CABIN` tanımı ya da kesme düzlemi olan malzeme), son geçiş bu pikselleri bulanıklaştırmaz. Uzaklık düz yol + iki yanda dik düzlem varsayımıyla hesaplanır. Yalnız *High*.
- **Cam** (`glass.js`): cam küçük bir resimdir (üst kısım ön cam, alt kısım iki yan cam) ve *üzerine* çizilir, her karede yeniden çizilmez. `P` duran damlalar, `D` akan damlalar ve sileceğin önündeki su, `S` kar + toz + "ne zamandır silinmedi". Silecek geçtiği dilimi bu resimlerden siler; son geçiş yalnız resme bakar. Küçük damlacıklar hep aynı döşemedendir (`beads`), her birinin belirme anı farklıdır. Yağmurlu kare önceki yönteme göre yaklaşık %20 ucuz.
- **Dikiz ve yan aynalar**: yan aynaları ve silecekleri kokpit kendi kurar; modelin gövdesi ön camın gerisinde tümüyle kesilir (`cut`, `cutTrim`). Kendi kaportamız alfaya 0.4 yazar: bulanıklaşmaz ama camdaki damla önünde kalır.
- **Eller** (`hands.js`, `hands.bin`): eldiven tek yüzey, 16 kemik; `src/hand.py.txt` üretir (uzaklık alanı → ağ → seyreltme). El direksiyonla birlikte döner, kol yetmeyince bırakıp geri tutar; sağ el vites koluna ve el frenine gider (direksiyon tipi *sport* olanlarda kulakçık var, vitese gitmez).
- **Güneş ve gün ışığı** (`cabSun`, `cabSky`): tavan, direk ve kapı eşiğiyle kesilen ışık; dışarının gölgesi haritadan tek okumayla gelir. **Siste far** (`BEAM`): her bakış doğrultusunda sekiz adım, yalnız gece kokpitte.
- **Mercek çizgisi** (`Streak`), **lamba yerleri** (`LampSpots`: birleşik ağlardan `lampHead` malzemesiyle geri okunur), **kabine giren lamba ve far ışığı** (`CABIN`, gölge haritası yok: ışının tavan hizasını nerede kestiğine bakılır), **kar taneleri** (`Flakes`).
- Ayar *Picture* (`fd-film`): Film / Clear. *Driver's hands* (`fd-hands`). Kokpitte resim üzerinde parmak kaydırmak başı çevirir.
