# Kaos World hareket incelemesi

İki ajan birlikte saldırıların temas anlarını, iskelet sınırlarını ve kamera tepkilerini belirledi. Oyun tarafı hasar, etkileşim, silah ve kamera durumlarını yönetiyor. Animasyon tarafı bu durumlara bağlı gövde, eklem, kavrama ve ağırlık aktarımı hareketlerini üretiyor.

Puanlar 10 üzerinden öznel tasarım değerlendirmesi. İlk incelemeden sonraki değişim okla gösterildi. **K** tarayıcıdan seçilmiş kare, **S** zaman adımlı sınama, **T** kod ve zamanlama incelemesi. Her olası açı ve kombinasyon görüntülenmedi. T ile işaretlenen satırlar için görsel puan tahminidir.

## Zombiler

| Durum | İlk → son | İnceleme | Gözlem ve uygulanan ayar |
|---|---:|---|---|
| Gezgin, polis, bekleme | 7 → 8,7 | K/S | İki kol aynı hizada duruyordu. Omuz farkı 1,5–3,9 cm, sırt eğimi 13°, dirsek en az 25,8°. |
| Yavaş devriye | 6,8 → 8,6 | S/T | Çok küçük hızda döngü uzuyordu. Adım uzunluğu hızla değişiyor, 0,33 m/sn için tipik döngü 1,45 sn. Sürüklenen ayak dönüşün ilk %31'inde yere yakın. |
| Duyma ve fark etme | 6,5 → 8,8 | K/S | İlk 110 ms baş dönüyor. 0,18, 0,43 ve 0,74 sn örneklerinde baş, göğüs ve kollar sırayla devreye giriyor. Koşucu ve Biçici 0,61 sn, diğerleri 0,76 sn. |
| Gezgin ve polis kovalamaca | 6,9 → 8,7 | K/S | Dik omuzlar yerine 22° gövde eğimi, aksayan tarafta kalça düşüşü, üç çevrimde bir sendeleme. Boyun gecikmesi yaklaşık 63 ms. |
| Soluk sivil ve Biçici | 6,2 → 8,6 | K/S | Dirsek açılıp yatay kalıyordu. Üst kolun yana uzanma bileşeni 0,79 ile sınırlı. Ayrı baş seğirmesi ve yüksek diz hareketi eklendi. |
| Koşucu sprint ve viraj | 7,4 → 8,6 | K/S | Kalça ve omuz ters yönlü. Tam sprintte gövde 40,5°, adımda kısa havalanma, dönüşte hafif yatış var. |
| Tüküren, yürüyüş ve yan adım | 7 → 8,6 | K/S | Kubbeli başlı kırmızı pençeli zombi ağır adım atıyor. Kalça salınımı 9,7°, gövde aşağıda. Geri ve yan adım gerçek yer değiştirmeden hesaplanıyor. |
| Sağ ve sol savurma | 6,1 → 8,7 | K/S | Düz kol yerine 80° kurulum, 45° alt sınır. Temas 0,48 sn, devam ve toparlanma 0,56 sn. |
| Tepeden darbe | 6,8 → 8,6 | K/S | Fazla düz dirsek düzeltildi. Kollar 74° bükülerek kalkıyor. 0,60 sn temas, ardından 0,22 sn ağırlık çökmesi ve 0,40 sn doğrulma. |
| Isırık | 7 → 8,6 | K/S | Kollar göğse çekiliyor, kalça 8,6 cm alçalıyor. 0,48 sn'de baş ve eller uzanıyor, çene kapanıyor. |
| Mutant pençesi | 5,9 → 8,7 | K/S | 0,68 sn temastan 165 ms önce pençe kalça hizasında. Temas ve 220 ms sonrası karelerde çapraz yükseliş ve omuz devamı görülüyor. 0,68 sn toparlanma. |
| Çift pençe | 7 → 8,6 | K/S | 0,22 ve 0,46 sn temasları arasında göğüs karşı tarafa dönüyor. Sonraki adım toparlanmayı bekliyor. |
| Koşucu ve Biçici atılışı | 7,3 → 8,5 | S/T | 0,30 sn hazırlık, havada diz kıvırma, isabetsiz inişte ağırlığı iki adımla toplama. |
| Tükürme ve kısa püskürtme | 7,6 → 8,7 | K/S | 0,85 sn hazırlıkta kese büyüyor, çıkışta daralıyor. İki öksürük hareketi ve 0,45 sn yakın saldırıda dirsek sınırı korundu. |
| Baş, karın ve kol tepkileri | 7,1 → 8,7 | K/S | Baş ve göğüs ayrı yaylarla tepki veriyor. Gövdeye ağır darbede 150 ms karesinde boyun geri gidiyor, dizler tam çökmeden düzeliyor. |
| Uzuv kaybı, tek kol, aksama | 7,2 → 8,6 | K/S | Kalan kol tarafında 6,5° karşı ağırlık. Yaralı bacak gerçek hasar tarafına geçiyor, kalça 8,9 cm'ye kadar düşüyor. |
| Sürünme, tek kolla çekme | 6,6 → 8,5 | K/S | Pençelerin sokağa gömülmesi düzeltildi. Destek noktaları görünür modele göre yüklemede örnekleniyor. |
| Merdiven, atlayış, iniş | 7,8 → 8,5 | S/T | Yüksekliğe bağlı çapraz adım, hareketsiz hazırlık, 25° dirsek sınırı ve inişte diz yüklenmesi. |
| Ölüm ve son poz | 5,9 → 8,6 | K/S | 0,25 sn'de diz, 0,48 sn'de omuz ve pençe, 0,73 sn'de baş kontrol edildi. İlk sürümde 0,48 sn'deki bir Biçici pençesi zeminin yaklaşık 45 cm altına iniyordu. Temas düzeltmesi artık ilk bükülmeden başlıyor. |
| Baş kaybı, yana düşme | 7,4 → 8,5 | K/S | Başsız sendeleme 0,65–0,81 sn. Darbe yönü göğüs dönüşünü belirliyor. Düşüşün son bölümünde kol gecikmesi ve küçük sekme var. |

## Bölge karşılaşmaları ve sinematik

| Durum | İlk → son | İnceleme | Gözlem ve ayar |
|---|---:|---|---|
| Kaos Lordu girişi, bekleme ve takip | 7 → 8,7 | K/S | İnişten sonra kök ve göğüs çöküyor. Adım başına omuz yükü gidilen mesafeye bağlı. Boyun yön değişimini gecikmeli izliyor. |
| Kaos Lordu geniş kesiş | 7 → 8,6 | K/S | 0,54 sn temas. Gövde burulması omurga ve göğüs arasında %42 / %58 bölündü. Sol ve sağ omuzdaki farklı ağırlıklarla bıçaklar çapraz kapanıyor. |
| Yer darbesi ve atılma | 7 → 8,6 | K/S | 0,95 sn yer darbesinden önce geriye yaylanma, 0,86 sn atılmadan önce ileri yüklenme. İlk turda darbe sırasında bıçaklar havadaydı. Omuzlara bağlanan yönlendirme darbeden 120 ms önce başlayıp 150 ms içinde tamamlanıyor. |
| Veba Çağıran giriş ve takip | 7,3 → 8,6 | K/S | Yükseliş sonuna göğüs yavaşlaması, yürüyüşe farklı omuz temposu eklendi. |
| Veba Çağıran yakın darbe, zehir alanı ve tükürme | 7,3 → 8,6 | K/S | 0,64 / 1,13 / 0,86 sn temaslarına ayrı göğüs yüklenmesi ve baş salınımı uygulandı. |
| İki düşmanda darbe, öfke ve ölüm | 7 → 8,6 | S/T | Kafa ve pompalı isabetinde daha güçlü boyun savrulması. Diz çökmesi 0,14 sn'de başlıyor, göğüs dönüyor, son aşamada çözülme veya çöküş var. |
| Bayılma, kaldırma, taşıma ve uyanış | 7,7 → 8,7 | K/S | 1,21 sn'den itibaren kamera ağırlığı, kaldırmada baş gecikmesi ve yürüyüşte gevşek bilek salınımı. 1,64 / 3,42 / 4,47 / 5,55 sn karelerinde yük iki taşıyıcı üzerinde. 9,82 ve 11,13 sn'de arena ve uyanış incelendi. |

## Birinci şahıs ve etkileşimler

| Durum | İlk → son | İnceleme | Gözlem ve ayar |
|---|---:|---|---|
| Boşta, nefes, bakış ve savunma | 7,3 → 8,7 | K/T | Silah ağırlığına göre 3–5 mm nefes, sönümlü bakış takibi. Nişanda hareket azalıyor. Koruma sırasında bilekler çene hizasında. |
| Yürüme ve koşma | 7 → 8,6 | K/T | El gecikmesi, sekiz biçiminde kamera devri ve hızlanmada alçalan taşıma. Hareketin etkisi nişan almada sönüyor. |
| Çömelme, kayma, yuvarlanma | 7,6 → 8,5 | S/T | Kamera hareketine bilek eğimi ve silahı gövdeye çekme eşlik ediyor. |
| Zıplama, iniş, uçuş | 7,1 → 8,6 | S/T | İniş sıkışması yayla sönüyor. Uçuşta dikey hız bileği yukarı fırlatmıyor. |
| Ahşaba tutunma ve yan geçiş | 7,9 → 8,6 | K/S | Eğimli tahtada el teması korundu. Başlangıçta 0,19 sn yerleşme, yan hareket sırasında ellerin tutunma sırası korunuyor. |
| Merdiven, engel aşma ve yukarı çekme | 7,5 → 8,5 | S/T | Yüksekliğe bağlı el hareketi, çıkışta sol elin yukarı uzanması, silahı geri alma geçişi. |
| Sol direkt, sağ çapraz ve sol kroşe | 6,9 → 8,6 | K/T | Temas 0,13 / 0,17 / 0,26 sn, isabet durağı 25 / 30 / 40 ms. Diğer el 8,6 cm yükseliyor ve içe dönüyor. |
| Basılı ağır sağ ve boşa vuruş | 7,4 → 8,5 | T | 0,31 sn yüklenme ve 0,115 sn uzanma. Boş vuruşta el ileri taşarken isabette kısalıyor. |
| Pala çapraz, ters kesiş ve saplama | 6,9 → 8,6 | K/T | 0,34 / 0,38 / 0,55 sn hareket. İleri saplamada kabza 12 cm daha uzanıyor. Projede ayrı bir bıçak tanımı yok. |
| Kazma çapraz, ters ve tepeden | 7 → 8,6 | K/T | 0,365 / 0,405 / 0,575 sn. Destek eli uzun sapı izliyor. Son darbede yukarıdan aşağı eksen kullanılıyor. |
| Gürz çapraz, ters ve tepeden | 7 → 8,5 | K/T | 0,38 / 0,42 / 0,59 sn. Geniş savurma, %38 / %42 / %47 temasları, 48 ms ağır darbe durağı. |
| Tabanca taşıma, nişan, atış ve şarjör | 7,7 → 8,5 | K/T | Nişanda hareket baskılanıyor. Şarjör ve sürgü, 1,46 sn yeniden doldurma boyunca ayrı zamanlanıyor. |
| Yay taşıma, germe, tam nişan | 7,3 → 8,5 | K/S | İlk karede sağ el kamerayı kaplıyor ve parmaklar açıktı. Sağ bilek uzaklaştırıldı, kavrama sıkılaştırıldı. Germe 1,5 sn, tam gerilimde 1,5 mm titreşim. |
| Yay bırakma, ok takma ve uçuş | 7,4 → 8,6 | K/S | Yay kirişi titreşimi, 0,46 sn geri dönüş ve ok takma. Ok isabeti ve 150'den 149'a envanter değişimi incelendi. |
| Pompalı taşıma, koşma ve nişan | 7,4 → 8,8 | K/S | İlk nişan görüntüsünde namlu 46 piksel soldaydı. İkinci ölçümde 1088 piksel genişlikte arpacık yatayda merkezin yaklaşık bir piksel yanında. |
| Pompalı atış, kovan ve kurma | 7,1 → 8,6 | K/S | Kundak 0,19–0,36 sn arası 12,8 cm çekiliyor. 0,345 sn'de kovan çıkışı, 0,43–0,57 sn ileri itme. |
| Fişek doldurma | 7 → 8,5 | K/S | Her fişek 0,56 sn. Destek eli gövde altına gidiyor, fişek yükleme sırasında görünür. |
| Silah indirme, değiştirme, kaldırma | 6,8 → 8,6 | T | İndirme 0,17 sn, kaldırma 0,24 sn. Geçiş ortasında model değişimi. |
| Sargı, arama ve ceset inceleme | 7,7 → 8,5 | T | 0,85 sn el birleşmesi, eşya ararken silah alçalması, cesette hafif görüş eğimi. |
| Kapı, dolap ve ödül sandığı | 7 → 8,7 | K/S | Kapı yaklaşık 0,36 sn'de 90° açılıyor. Ray hedefi kaybolunca istem kalkıyor. El uzanması 0,32 sn, ödül kapağı 0,65 sn ve 0,4 sn'den itibaren ödül yükselişi. |

## Kontrollerin kapsamı

- İskelet sınırları 30 ve 120 Hz'de darbe varken de denendi. Sabit boss klibinde ek dönüşlerin her karede birikmediği ayrıca sınandı.
- Tarayıcıda gündüz, gece, yandan görünüm, koşu, darbe, sürünme, ölüm ve tahta tutuşu örneklendi. Gerçek ağ ve çarpışma hacmi ayrı ölçüldü. Engebeli yüzeylerde örneklemeye bağlı küçük kesişmeler hâlâ mümkün.
- İç mekân görüntülerinde tahta deseni, raf araları, sandık, yön değişince kapı isteminin kalkması ve kapıdan geçiş kontrol edildi. Pusula değerlendirme ve değişiklik kapsamı dışında tutuldu.
- Son tarayıcı turunda altı karakterin hareketsiz pozunda en düşük tepe noktası zeminden yaklaşık −1 ile +2 mm, sürünürken −1 ile +1 mm, son düşüş pozunda −19 ile −4 mm aralığındaydı. Görünür ağdaki en büyük kenar uzaması 96 mm çıktı. Sınama üst sınırı 140 mm.
- İlk silah karesi takımı sırasında oyun süresinin ilerlediği görüldü. Sonraki turda zaman 11.30'da sabitlenip her silahın üç ayrı temas anı örneklendi. İlk denemede yanan mermi yok uyarısı böylece atış görüntüsünden ayrıldı.
- İkinci turda pala ve gürz başı tam temasta elin arkasında kaldı (7,8). Üçüncü turda tutuşu yana kaydırıp ucu ters yönde yatırınca çapraz ve ters hareketler ayırt edildi. Pompalının ilk keskin yıldız parlaması (7,9) yerine son karede ortası parlak, kenarı dağılan bir alev görüldü (8,8).
- İki bölge düşmanı için ayrı bir turda 16 poz örneklendi. Saldırılar için hasardan 190 ms önceki ve 25 ms sonraki kareler karşılaştırıldı. Ölüm için 1,31 ve 1,525 sn örneklendi. Son yinelemede bıçaklar atılışta birbirine girmeden açıldı ve alan darbesinde aşağı yöneldi.

## Eklem ve zamanlama notları

| Katman | Hazırlık | Temas / aktarım | Dönüş |
|---|---|---|---|
| Gezgin gövde | Kalça yaklaşık 8° ters yönde, omuz 1,5–3,9 cm düşük | Omuzlar yaklaşık 13° karşı dönüş, dirsek 55–85° | Boyun yaklaşık 63 ms arkadan izler |
| Pençe | Göğüs dönüşü 50°, dirsek 80° | Dirsek 45° alt sınır, bilek savurmaya doğru döner | Omuz açısı 180 ms taşar, sönümlü dönüş |
| Diz çöküşü | Öndeki bacak çevrimin %4'ünde, diğeri %12,5'inde bükülmeye başlar | Göğüs yana 11° ve kendi ekseninde 23° döner | Kollar %33–91 arasında düşer, kalçada 3,4 cm'ye kadar sekme |
| Yumruk | Kısa direkte el 4,7 cm, ağır sağda 9,3 cm geriye | Direktte bilek yaklaşık 87°, kroşede 64° içe döner | Boş vuruşta 2,8 cm ileri taşıma, isabette 5,4 cm kısalma |
| Silah taşıma | Hızlanmada sönüm hızı 14/sn | Dönüşte ağır silahın atalet katsayısı 20/sn, hafif silahta yaklaşık 30/sn | Tam nişanda serbest salınım sıfırlanır |
| Baş düşman | Omurga ve göğüs yükü paylaşır | Baş isabetinde gövdeye 0,32 radyana kadar ek darbe | Darbe 8/sn hızında üstel söner, sabit klipte ek dönüş birikmez |

Temel geçişler iki uçta sıfır hızla başlayan ve biten kübik yumuşatma kullanıyor. Yumruk uzanmasında çıkışa doğru yavaşlayan kübik eğri, bakış takibinde kritik sönümlü yay kullanılıyor.
