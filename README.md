# Ticket Sistemi — Troy IT ve Operasyon Destek Sistemi

Troy IT / Operasyon ekipleri için talep (ticket) ve iş takip sistemi. BİLP2135 Web ve İnternet Programcılığı II dönem projesi — Can İnci.

| | |
|---|---|
| **Canlı site** | https://talep-masasi.onrender.com |
| **GitHub** | https://github.com/CanInci/ticket-sistemi |
| **Müşteri** | Eren Bey (Troy) — brief ve onay: [docs/musteri-briefi.md](docs/musteri-briefi.md) |
| **Teknoloji** | Node.js + Express, EJS, PostgreSQL (Neon), Render |

> Render ücretsiz planında site bir süre kullanılmazsa uyur; ilk açılış 30-60 sn sürebilir.

## Yönerge şartları nerede karşılanıyor?

| Şart | Projede |
|---|---|
| Dinamik backend | Express sunucusu (`app.js`, `routes/`), EJS şablonları (`views/`) |
| Veritabanı | PostgreSQL (Neon) — şema: [database/schema.sql](database/schema.sql), açılışta otomatik kurulum: `lib/bootstrap.js` |
| CRUD | Talepler: oluştur (`POST /tickets`), listele (`GET /`), güncelle (`POST /tickets/:id`, durum/sorumlu), sil (`POST /tickets/:id/delete`). Ayrıca dokümanlar, zimmet, kullanıcılar |
| Form + doğrulama | Talep formu: sunucuda `validate()` (zorunlu alanlar, uzunluk, kategori/alt kategori, AnyDesk kodu, dosya türü/boyutu) + tarayıcıda anlık uyarı |
| Responsive | Mobil menü, kart görünümüne dönen tablolar (`public/style.css`), PWA olarak telefona eklenebilir |
| Canlı yayın | Render (kod) + Neon (veritabanı) |
| Gizli bilgiler | `.env` repoda yok; şablon: [.env.example](.env.example) |
| KVKK | Aydınlatma metni, verilerimi indir, saklama süresi ve anonimleştirme (`routes/kvkk.js`) |
| Ek değer | Giriş + roller, REST API, IT paneli ve grafikler, SLA, canlı mesajlaşma, bildirimler, dokümanlar, zimmet, olay yönetimi, planlı bakım, TR/EN arayüz |

## Yapay zekâ kullanımı

Geliştirmede Claude (Anthropic) kullanıldı: özelliklerin kodlanması, hata ayıklama, test senaryoları ve dokümantasyon. Brief'teki ihtiyaçlar, kapsam, tasarım tercihleri (Troy teması, Türkçe arayüz, kişisel hesaplar, zimmet) ve hangi özelliklerin ekleneceği kararları tarafımdan verildi; üretilen kod çalıştırılıp test edildikten sonra projeye alındı.

## Proje yapısı

```
ticket-sistemi/
├── server.js              # Başlangıç: veritabanını hazırlar, sunucuyu açar
├── app.js                 # Express uygulaması: oturum, roller, talep CRUD'u, form doğrulama
├── routes/
│   ├── api.js             # JSON API (kategoriler, kullanıcılar, zimmet, raporlar…)
│   ├── kb.js              # Dokümanlar
│   ├── search.js          # Gelişmiş arama, toplu işlem, CSV
│   ├── service.js         # Profil, memnuniyet anketi, otomatik kapanma, günlük özet, talep birleştirme,
│   │                      #   duyurular, zimmet geçmişi/tutanak, mağaza raporu, e-postadan talep
│   ├── operations.js      # QR etiket, bildirimler (PWA), şablonlar, otomatik atama, pano, nöbet,
│   │                      #   uzman performansı, lisans/garanti, onay akışı, Microsoft girişi, 2FA, yedek
│   ├── remote-incidents.js# AnyDesk, uzaktan oturum, memnuniyet analizi, planlı bakım, olay yönetimi
│   └── kvkk.js            # KVKK
├── lib/
│   ├── db.js, db-extended.js, bootstrap.js   # Bağlantı, tablolar, geçişler, örnek veriler
│   ├── auth.js            # Parola özeti (scrypt) ve imzalı oturum çerezi (HMAC)
│   ├── sla.js, sla-monitor.js                # SLA hedefleri ve dakikalık kontrol
│   ├── i18n.js            # Türkçe / İngilizce çeviriler
│   └── …                  # audit, webhooks, push, totp, markdown, people, categories, assets…
├── middleware/upload.js   # Dosya yükleme (multer): tür ve boyut kontrolü
├── views/                 # EJS sayfaları (form.ejs, detail.ejs, index.ejs…) ve partials/
├── public/                # CSS, tarayıcı JS'i, logo, PWA dosyaları
├── database/              # schema.sql (tam şema) ve örnek içerik
├── docs/                  # Müşteri brief'i ve onay kanıtı
├── scripts/reset-password.js
└── test/smoke.js          # Uçtan uca test
```

## Kurulum (yerelde)

```bash
git clone https://github.com/CanInci/ticket-sistemi.git
cd ticket-sistemi
npm install
cp .env.example .env      # DATABASE_URL, SESSION_SECRET, IT_PASSWORD, USER_PASSWORD doldurun
npm start                 # http://localhost:3000
```

Tablolar, geçişler ve örnek veriler ilk açılışta otomatik oluşur; ayrı bir kurulum komutu yoktur.

## Render'a yayınlama

1. Veritabanı: [Neon](https://neon.tech)'da proje açıp bağlantı adresini (`postgresql://…?sslmode=require`) kopyalayın.
2. Render → **New → Web Service** → bu repo. Build: `npm install`, Start: `npm start`.
3. **Environment** sekmesine en az `DATABASE_URL`, `SESSION_SECRET`, `IT_PASSWORD`, `USER_PASSWORD` girin (tam liste: `.env.example`). Sunum için `SHOW_DEMO_ACCOUNTS=true`.
4. Her `git push` sonrası Render otomatik yeniden yayınlar. Hata olursa Render → **Logs**.

## Hesaplar ve roller

Hesaplar kişiseldir; zimmetler de kişiye yapılır. Parolalar ortam değişkenlerinden gelir, kodda yer almaz.

| Kullanıcı adı | Rol | Parola |
|---|---|---|
| `can.inci` | Sistem Yöneticisi | `IT_PASSWORD` |
| `ayse.demir`, `mehmet.kaya`, `zeynep.aydin` | Destek Uzmanı (IT) | `IT_PASSWORD` |
| `burak.sahin` | Birim Yöneticisi | `USER_PASSWORD` |
| `elif.arslan`, `murat.celik`, `selin.yildiz`, `deniz.koc` | Standart Kullanıcı | `USER_PASSWORD` |

- **Standart kullanıcı** talep açar, yalnızca kendi taleplerini görür. **Birim yöneticisi** departmanının taleplerini görür ve satın alma taleplerini onaylar. **IT** tüm talepleri yönetir. **Yönetici** ek olarak Yönetim paneline erişir.
- Tek bir hesabın parolası: `npm run reset-password -- kullanici.adi YeniParola123`

## Özellikler

**Talepler:** kategori/alt kategori, öncelik, dosya ekleri (15 MB, veritabanında saklanır), canlı mesajlaşma ve iç notlar, durum/sorumlu/ekip, SLA hedefleri ve uyarıları, kontrol listesi, zaman takibi, talep bağlama/birleştirme, şablonlar, onay akışı, memnuniyet anketi ve otomatik kapanma, işlem geçmişi.

**IT ekibi:** panel ve grafikler, kanban panosu, gelişmiş arama ve toplu işlem, CSV/Excel, hazır yanıtlar, otomatik atama, nöbet, uzman performansı, mağaza raporu, memnuniyet analizi, olay (bilinen sorun) yönetimi, planlı bakım görevleri.

**Zimmet:** kişiye zimmet, devir geçmişi ve yazdırılabilir tutanak, QR etiket (okutunca cihaz seçili talep formu), garanti ve lisans takibi.

**Uzaktan destek:** AnyDesk kodu (formda, profilde, cihazda), tek tıkla bağlanma, "Uzaktan bağlandım" oturum kaydı → zaman takibi, sesli mesaj ve ekran kaydı.

**Kullanıcı:** profil ve parola, 2FA (Authenticator), Microsoft 365 ile giriş, telefon bildirimleri (PWA), Türkçe/İngilizce arayüz, karanlık tema, dokümanlar.

**Yönetim:** kategoriler, hazır yanıtlar, SLA, Teams/Slack/webhook bildirimleri, duyurular, şablonlar, atama kuralları, nöbet, planlı bakım, yedek, KVKK, kullanıcılar ve roller, işlem geçmişi.

### İsteğe bağlı ayarlar

| Özellik | Ortam değişkeni |
|---|---|
| Bildirim bağlantıları, QR adresi | `APP_URL` |
| Telefon bildirimleri | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`npx web-push generate-vapid-keys`) |
| Microsoft 365 girişi | `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT_ID`, `MS_AUTO_CREATE` — Azure yönlendirme adresi: `https://<site>/auth/microsoft/callback` |
| E-postadan talep | `INBOUND_EMAIL_TOKEN` — gelen e-posta `POST /inbound/email?token=…` adresine iletilir; konuda `[TM-0012]` varsa mevcut talebe eklenir |
| Otomatik kapanma süresi | `AUTO_CLOSE_DAYS` (varsayılan 3) |
| Örnek veriler | `LOAD_SAMPLE_DATA=false` ile kapatılır |

## KVKK

- **Aydınlatma metni:** `/kvkk` (giriş gerektirmez). Veri sorumlusu, saklama süreleri ve başvuru e-postası Yönetim → 🔒 KVKK'dan değiştirilir. Metin bir şablondur; kullanılmadan önce hukuk biriminin onayından geçirilmelidir.
- **Bilgilendirme bandı:** İlk girişte gösterilir, "Okudum, anladım" ile kaydedilir.
- **Kişisel verilerimi indir:** Profilim sayfasından, tek JSON dosyası (KVKK md. 11). Parola ve 2FA anahtarı dahil edilmez.
- **Saklama süresi:** Kapanan talepler varsayılan 24 ay sonra anonimleştirilir (ad, açıklama, mesajlar, ekler silinir; kategori, öncelik, tarih ve puan kalır). IP kayıtları ve bildirimler 12 ay. Her gün otomatik çalışır.
- **Ayrılan çalışan:** Hesap pasif yapılıp zimmetler iade alındıktan sonra anonimleştirilir; talepleri "Eski çalışan #no" adıyla kalır.

## Test

```bash
TEST_DATABASE_URL=postgresql://... npm test   # boş bir test veritabanı kullanın
```

## Lisans

MIT
