# Kaos World — Aşama 3B

Masaüstü tarayıcı için Türkçe, birinci şahıs keşif ve parkur oyunu. Kızılvadi’de her yeni oyunda rastgele bir sokakta silahsız başlarsın. Evleri keşfet ve sandıkları E tuşunu basılı tutarak ara. Sarı işaretli merdivenlerden çatılara çıkabilirsin. Ölümden sonra hayatta kalma raporundan yeniden başlayabilirsin. Zombiler görüş alanının dışında doğar. Takip sırasında merdivenleri ve çatı geçişlerini kullanabilirler. Gezginler, Koşucular ve Tükürenler gece daha tehlikelidir. Demirhane'de ve riskli çatılarda nadiren Biçici'yle karşılaşabilirsin. Karakollarda lacivert üniformalı polis zombileri bulunur. Güvenli çatılar seni saldırılardan korur.

## Çalıştırma

Node.js 22.12 veya daha yeni bir sürüm önerilir. Kurulu bağımlılıklarla proje klasöründen çalıştır.

```powershell
npm run dev
```

Bu bilgisayarda npm PATH üzerinde yoksa aynı klasördeki yerel başlatıcıyı kullan.

```powershell
.\npm.cmd run dev
```

Terminalde yazan yerel HTTP adresini Chrome veya Edge'de aç ve **OYNA** düğmesine bas. WebGL 2 ve fare kilidi gerekir. Dosyayı doğrudan açmak yerine HTTP sunucusunu kullan.

Başka bir bilgisayarda standart Node.js ve npm ile önce `npm ci` çalıştır. `npm run build` statik sürümü `dist/` içine oluşturur. `npm run preview` ile sınayabilirsin. Vite özgün `assets/` dizinini geliştirme sırasında olduğu konumdan sunar ve derleme sırasında alt klasör yapısını koruyarak kopyalar. Üç eksik paslı çöp kutusu dokusu çalışma anında sağlam varyantın karşılıklarına yönlendirilir ve ikinci kutu sahneden çıkarılır.

## Zaman ve çatı rotaları

Saat 16.30’da başlar. Bir oyun günü 20 dakika sürer. Sağ üst köşede gün sayısı, saat ve günün evresi görünür. Oyun durduğunda, harita ve envanter açıkken veya ölüm ekranında saat ilerlemez. Esc menüsünde gün doğumu, gündüz, gün batımı ve gece seçenekleri var. Geçiş oyuna dönünce başlar. Elle zaman değiştirmek gün sayısını artırmaz.

Kızılvadi’de güvenli bölgenin bulunduğu binanın doğu cephesinde sarı izli ahşap kirişler var. Her kasabada ana caddenin kuzeyindeki ÇARŞI tabelası iki cepheyi birbirine bağlar.

- Kirişe bakıp Space ile zıpla. Tutun uyarısında Space tuşuna yeniden bas.
- A ve D ile yanlara ilerle. Duvara veya yukarıya bakarken Space ile bir üst kirişe ya da çatıya çık.
- Karşıya bakıp Space ile fırla. Hedefe yaklaşırken Space tuşunu basılı tut veya tekrar bas. S, C veya Ctrl ile bırak.
- Asılıyken menü açarsan kirişi bırakırsın. Oyuna dönünce düşüşe hazır ol.

## Tuşlar

- WASD ve fare ile hareket et ve bak. Shift ile koş.
- Space ile zıpla. Havada tırmanma uyarısı çıkınca tuşu bırakıp ikinci kez bas. Alçak engelleri koşarken Space ile aş.
- C veya Ctrl ile eğil. Koşarken kaymak, sert inişin hemen öncesinde yuvarlanmak için aynı tuşu kullan.
- E ile kapıyı aç veya kapat. Merdivene E ile tutun ve W veya S ile çık veya in. E ile bırak. Çatı kapağından çıkınca ileri hareket etmek için W'yi bırakıp yeniden bas.
- T el fenerini, M haritayı, N gündüz ve geceyi değiştirir. Esc duraklatır.
- Tab veya I ile envanteri aç. Bir eşyaya tıklayarak ayrıntılarını gör. Silahı 1–4 arasındaki yuvaya ata, çıkar, tamir et, parçala veya bırak. İlk boş yuvaya otomatik atama yapılır. Tekerlek veya 1–4 ile boş bir yuvaya geçtiğinde yumruklarını kullanırsın.
- E ile al, E’yi 0,8 saniye basılı tutarak ara. Masadaki görünür eşyayı tek basışla alabilirsin. Karakol bürolarındaki çekmecelerde anahtar bulabilir veya silah odasını 3,5 saniyede gürültüyle zorlayabilirsin. Sarı oklarla işaretli çatı rotalarının sonunda korunan ikmal sandıkları var.
- H ile sargı kullan. Envanterde iki bez ve bir tıbbi alkolle sargı, bir sargı ve bir toksik örnekle güçlendirilmiş sargı üret. İki hurda metal dayanıklılığı 40 puan artırır. Sıfır dayanıklılıkta silahın hasarı %40 düşer.
- Sol tıklayarak üçlü yumruk serisi yap. Güçlü vuruş için sol tuşu basılı tut. Duraklatma menüsünde Kan & Uzuv Kopması ayarını değiştirebilirsin.
- Sol tıklayarak saldır. Her yakın dövüş silahı dört hareket arasında sırayla geçer. Sağ fare düğmesini basılı tutarak yakın dövüşte savunma yap veya tabancayla nişan al. Nişan alırken görüş yakınlaşır. R ile tabancayı doldur.
- Yerdeki hedefe 2,8 metreden yakında bakıp F'yi 1,2 saniye basılı tut. Başka yöne bakmak, uzaklaşmak veya tuşu bırakmak aramayı iptal eder.
- Pusulada K kuzeyi, D doğuyu, G güneyi, B batıyı gösterir.

## Modeller ve hareket

`node tests/models.mjs` tüm yeni dosyaları GLTFLoader ile açar. Kaynak model görünümlerini `.test-output/models.jpg`, iskelet hiyerarşisini ve ölçüleri `.test-output/models.json` içinde saklar. Aşağıdaki değerler özgün dosyalara aittir. Zombilerin önü oyun içinde +Z eksenine, el silahlarının namluları −Z eksenine bakar.

| Dosya | Üçgen | Doku kenarı | Kemik | Gömülü hareket | Kullanım |
| --- | ---: | --- | ---: | --- | --- |
| zombı_normalvekosan.glb | 25.525 | 1024 | 0 | Yok | Gezgin, Koşucu ve polis |
| kopmuş uzuvlu zombi 3d modeli.glb | 26.797 | 1024 | 0 | Yok | Kopan kol ve bacaklar |
| hurda sokak aracı 3d模型.glb | 8.309 | 1024 | 0 | Yok | Sokaklardaki araçlar |
| uzun namlulu tabanca 3d model.glb | 8.722 | 1024 | 0 | Yok | Tabanca |
| pompalı tüfek 3d model.glb | 8.844 | 1024 | 0 | Yok | Pompalı |
| paslı kanlı pala 3d model.glb | 7.721 | 1024 | 0 | Yok | Pala |
| post-apocalyptic spiked mace 3d model.glb | 9.553 | 1024 | 0 | Yok | Gürz |
| zombie_monster_walk.glb | 22.044 | 1024 | 59 | GltfAnimation 0, 2,97 sn | Tüküren |
| zombie_monster_slasher_necromorph.glb | 6.278 | 1024 | 34 | anim, 4,03 sn | Biçici |
| armchair.glb | 24.274 | 1024 | 0 | Yok | Berjer |
| cupboard.glb | 1.403 | 1024 | 0 | Yok | Gardırop |
| medieval_chest.glb | 7.622 | 1024 | 0 | Yok | Kilitli yüzü −Z yönünden çevrilen sandık |
| sink_with_faucet.glb | 32.776 | Gömülü renkler | 0 | Yok | Lavabo |
| television_11.glb | 1.918 | 1024 | 0 | Yok | Tüplü televizyon |
| toska_armchair__sofa.glb | 30.152 | 1024 | 0 | Yok | Ayrı yerleştirilen kanepe ve koltuk |

`src/ai/skins.js` iskeletsiz sokak modeline çalışma anında eklem ağırlıkları atar. Tüküren ve Biçici modellerinin gömülü kliplerindeki eklem dönüşlerini ortak iskelete aktarır. Konumu, vuruş zamanını, tepkileri ve çöküşü mevcut hareket sistemi yönetir. `node tests/infected.mjs` taban yüksekliğini, uzayan üçgenleri ve animasyon bağlarını denetler.

## Doğrulama

`npm test` fizik, yerleşim, saldırı, isabet ve arama senaryolarını çalıştırır. `npm run test:browser` geliştirme sunucusunu, derleme sonrasında `npm run test:production` statik çıktıyı geçici bir HTTP sunucusunda Chrome ile sınar. Edge için PowerShell'de `$env:BROWSER_CHANNEL="msedge"` ayarlanabilir. Ekran görüntüleri `.test-output/` içine yazılır.

3B için `node tests/atmosphere.mjs` saat, menü, iç mekân ve tutunma görüntülerini denetler. `node tests/profile.mjs` 1280 × 720 Chrome oturumunda kasaba, arazi, oda ve yoğun gece sahnelerinde fareyi döndürerek kare sürelerini, çizim çağrılarını ve üçgenleri kaydeder. Sonuçlar `.test-output/profile-current.json` içindedir.

## Sonraki aşamalar

- `src/core/config.js` kasabaları, karakolları, güvenli alanları, oda ve saklama noktalarını dışa aktarır. Üretilen kayıtlar `region()` sonrasında hazırdır.
- `src/core/state.js` içindeki olay sistemi ses ve etkileşim olaylarını taşır. Silahlar ve vuruşlar `src/combat/`, zombi davranışları ve hasar modeli `src/ai/` altında çalışır. Arama sonuçları `src/inventory/index.js` içindeki 20 yuvalı çantaya aktarılır. Taşan eşyalar dünyada kalır. Sonuçlar ayrıca `loot` olayıyla yayımlanır. Bulunan mermiler yedeklere eklenir.
- `src/world/terrain.js` çizim ve fizik için ortak yükseklik ızgarasını kullanır. Statik engeller `Space` ızgarasına, hareketli kapılar ayrı listeye eklenir. Kalas ve eğimli rampalar için yüzey yüksekliği yürüyüş konumuna göre hesaplanır.
- Her tur bağımsızdır. Yeniden başlatma çantayı, silahları, kapıları, ganimetleri ve istatistikleri sıfırlar.
.
