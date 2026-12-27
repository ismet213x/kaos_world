# Kaos World 3B test raporu

## Kamera ve kare süreleri

Chrome, Intel Iris Xe, Direct3D 11, 1280 × 720. Her konumda 24 ısınma karesinden sonra 144 kare ölçüldü. Her karede yatayda 31 piksellik dört fare olayı gönderildi. Toplam dönüş her iki sürümde de aynıydı. Zamanlar milisaniye cinsinden. Çizim sayıları dünya, gölge ve birinci şahıs görünümlerini kapsıyor.

| Konum | Ortalama | %95 | %99 | En uzun | Ortalama çizim | Ortalama üçgen |
|---|---:|---:|---:|---:|---:|---:|
| Kızılvadi, önce | 20,30 | 27,8 | 28,0 | 34,7 | 900 | 1.786.393 |
| Kızılvadi, 3B | 12,10 | 20,8 | 21,0 | 21,0 | 469 | 629.763 |
| Açık arazi, önce | 14,66 | 20,9 | 21,0 | 21,1 | 274 | 448.286 |
| Açık arazi, 3B | 8,82 | 14,0 | 20,8 | 20,9 | 235 | 198.713 |
| Apartman, önce | 21,22 | 27,9 | 28,1 | 34,7 | 906 | 1.764.661 |
| Apartman, 3B | 14,18 | 20,9 | 20,9 | 21,0 | 487 | 661.031 |
| Yoğun gece, 3B | 13,89 | 20,9 | 21,0 | 21,2 | 477 | 1.023.754 |

Gece testinin sonunda 47 aktif zombi, 40 ceset, 50 parça ve 108 yüzey izi vardı. Dört ölçümde de dönüş sırasında yeni gölgelendirici programı derlenmedi. Ölçümler bu bilgisayardaki birer tarayıcı koşusunu gösterir. Anlık yük ve sahnedeki zombi sayıları değişebilir. 60, 90, 120, 144, 165 ve 240 Hz giriş simülasyonlarında aynı toplam fare hareketi aynı açıyı verdi. Bu bilgisayarda kesintisiz 240 FPS doğrulanmadı.

## Kontroller

- `npm test` ile 73 test geçti. 56 binanın ve 3 karakolun dış cephelerinden çatıya çıkış, açık kapılarla oda bağlantıları, merdiven sahanlıkları ve kapıların açılma yayları sınandı. Üç kasabada tabeladan karşı kirişe ve çatı kenarına sıçrama denendi.
- `npm run build` tamamlandı. Özgün 92 dosya ile `dist/assets` altındaki karşılıkları bayt düzeyinde eşleşti.
- Chrome’da geliştirme ve üretim sürümlerinin testleri geçti. Test sırasında tarayıcı uyarısı, yakalanmamış hata ya da başarısız varlık isteği kaydedilmedi. Üretim testi oyuncuya açık arayüzü kullanıyor. Konum ve zombi düzeni kuran ek testler geliştirme sürümünde çalışıyor.
- Görsel kontrol için gün doğumu, gün batımı, gece, ev, yatak odası, mutfak, market, atölye, karakol ve tutunma görüntüleri alındı. Geçiş taraması her katta oyuncu boyutunda bir gövdenin belirlenen noktalara erişimini sınar. Tüm bakış açılarındaki görsel kusurları dışlamaz.

Ayrıntılar için [önceki ölçüm](.test-output/profile-before.json), [3B ölçümü](.test-output/profile-after.json), [test günlüğü](.test-output/qa.log) ve [çalıştırma kılavuzu](README.md) kullanılabilir.
