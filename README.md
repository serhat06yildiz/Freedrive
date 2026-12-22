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
