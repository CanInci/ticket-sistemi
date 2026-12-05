# Ticket Sistemi - Kurumsal IT Destek ve İş Takip Sistemi

Troy IT / Operasyon ekipleri için talep (ticket) ve iş takip sistemi. BİLP2135 Web ve İnternet Programcılığı II dönem projesi — Can İnci.

| | |
|---|---|
| **Canlı site** | https://talep-masasi.onrender.com |
| **GitHub** | https://github.com/CanInci/ticket-sistemi |
| **Müşteri** | Eren Bey (Troy) — brief ve onay: [docs/musteri-briefi.md](docs/musteri-briefi.md) |
| **Teknoloji** | Node.js + Express, EJS, PostgreSQL (Neon), Render |

> Render ücretsiz planında site bir süre kullanılmazsa uyur; ilk açılış 30-60 sn sürebilir.

### Yönerge şartları nerede karşılanıyor?

| Şart | Projede |
|---|---|
| Dinamik backend | Express sunucusu (`app.js`, `routes/`), EJS şablonları (`views/`) |
| Veritabanı | PostgreSQL (Neon) — şema: [database/schema.sql](database/schema.sql), açılışta otomatik kurulum: `lib/bootstrap.js` |
| CRUD | Talepler: oluştur (`POST /tickets`), listele (`GET /`), güncelle (`POST /tickets/:id`, durum/sorumlu), sil (`POST /tickets/:id/delete`). Ayrıca dokümanlar, zimmet, kullanıcılar |
| Form + doğrulama | Talep formu: sunucuda `validate()` (zorunlu alanlar, uzunluk, kategori/alt kategori, AnyDesk kodu, dosya türü/boyutu) + tarayıcıda anlık uyarı |
| Responsive | Mobil menü, kart görünümüne dönen tablolar (`public/style.css`), PWA olarak telefona eklenebilir |
| Canlı yayın | Render (kod) + Neon (veritabanı) |
| Gizli bilgiler | `.env` repoda yok; şablon: [.env.example](.env.example) |
| KVKK | Aydınlatma metni (`/kvkk`), ilk girişte bilgilendirme, "Kişisel verilerimi indir", saklama süresi dolan taleplerin otomatik anonimleştirilmesi, ayrılan çalışanın anonimleştirilmesi (`routes/kvkk.js`) |
| Ek değer | Giriş + roller (çalışan / birim yöneticisi / IT / admin), REST API, IT paneli ve grafikler, SLA, canlı mesajlaşma, bildirimler, dokümanlar, zimmet, olay yönetimi, planlı bakım, TR/EN arayüz |

### Yapay zekâ kullanımı

Geliştirmede Claude (Anthropic) kullanıldı: özelliklerin kodlanması, hata ayıklama, test senaryoları ve dokümantasyon. Brief'teki ihtiyaçlar, kapsam, tasarım tercihleri (Troy teması, Türkçe arayüz, kişisel hesaplar, zimmet) ve hangi özelliklerin ekleneceği kararları tarafımdan verildi; üretilen kod çalıştırılıp test edildikten sonra projeye alındı.

## 🎯 Özellikler

### 1. Temel Modüller
- ✅ **Talep Yönetimi**: Oluşturma, düzenleme, durum takibi
- ✅ **Kullanıcı Rolleri**: Admin, IT Destek, Yönetici, Standart Kullanıcı
- ✅ **Bildirim Sistemi**: Gerçek zamanlı bildirimler
- ✅ **Oturum Yönetimi**: Güvenli kimlik doğrulama

### 2. Kategori ve Form Yönetimi
- ✅ **Hiyerarşik Kategoriler**: Ana kategori + alt kategoriler
- ✅ **Dinamik Form Alanları**: Kategoriye özel ek alanlar
- ✅ **Kategori Bazlı Yönlendirme**: Otomatik uzman ataması

### 3. Dosya Yönetimi
- ✅ **Çoklu Dosya Yükleme**: Her talebe 5'e kadar dosya (15 MB/dosya), sesli mesaj ve ekran kaydı
- ✅ **Desteklenen Formatlar**: Resim, PDF, Office, CSV, ZIP
- ✅ **Kalıcı Depolama**: Dosyalar veritabanında saklanır (Render diski geçici olduğu için)
- ✅ **Önizleme**: Dosya türüne göre ikon ve boyut gösterimi

### 4. İç Notlar ve Hazır Yanıtlar
- ✅ **İç Notlar**: Sadece IT ekibinin görebildiği notlar
- ✅ **Hazır Yanıt Şablonları**: Sık sorulan sorular için şablonlar
- ✅ **Shortcut Desteği**: Hızlı erişim için kısayollar
- ✅ **Kullanım İstatistikleri**: En çok kullanılan şablonlar

### 5. Dokümanlar (Bilgi Bankası)
- ✅ **Self-Servis Portal**: Kullanıcılar kendi çözümlerini bulabilir
- ✅ **Makale Yönetimi**: Yayınlama, taslak, kategorizasyon
- ✅ **Arama Motoru**: Türkçe full-text search
- ✅ **Oy Sistemi**: Faydalı/faydasız değerlendirme
- ✅ **İlgili Makale Önerileri**: Talep başlığına göre otomatik öneriler

### 6. SLA (Service Level Agreement) Takibi
- ✅ **Öncelik Bazlı SLA**: Acil, Yüksek, Normal, Düşük
- ✅ **İlk Yanıt Süresi**: İlk yanıt hedefi takibi
- ✅ **Çözüm Süresi**: Toplam çözüm süresi hedefi
- ✅ **Çalışma Saatleri**: Sadece mesai saatlerini sayma
- ✅ **Otomatik Uyarılar**: SLA dolmak üzereyken bildirim
- ✅ **İhlal Kayıtları**: SLA ihlal geçmişi

### 7. Varlık Yönetimi (Asset Management)
- ✅ **Envanter Takibi**: Bilgisayar, yazıcı, POS, ağ ekipmanları
- ✅ **Kullanıcı Atama**: Zimmet yönetimi
- ✅ **Garanti Takibi**: Yakında dolacak garantiler için uyarı
- ✅ **Talep İlişkilendirme**: Varlık ile talep geçmişi
- ✅ **Seri No ve Asset Tag**: Benzersiz tanımlama

### 8. Zaman Takibi (Time Tracking)
- ✅ **Talep Bazlı Zaman Kaydı**: Her talebe harcanan süre
- ✅ **Kullanıcı Bazlı Raporlar**: Agent performans ölçümü
- ✅ **Faturalandırılabilir/Faturalandırılamaz**: İki ayrı süre türü
- ✅ **Timesheet**: Günlük, haftalık zaman çizelgeleri
- ✅ **Kategori Dağılımı**: Hangi alanlara ne kadar zaman harcanıyor

### 9. Audit Log (Denetim Kaydı)
- ✅ **Tüm İşlem Geçmişi**: Her değişiklik kayıt altında
- ✅ **Kullanıcı Takibi**: Kim, ne, ne zaman
- ✅ **IP ve User Agent**: Güvenlik için detaylı log
- ✅ **Eski/Yeni Değer**: Değişiklik öncesi ve sonrası

### 10. Raporlama ve Analitik
- ✅ **Dashboard**: Özet istatistikler ve grafikler
- ✅ **Kategori Raporu**: Kategori bazlı dağılım
- ✅ **Agent Performansı**: Çözüm süreleri, SLA uyumu
- ✅ **Trend Analizi**: Günlük/haftalık/aylık trendler
- ✅ **Departman/Lokasyon**: Birim bazlı yoğunluk
- ✅ **SLA Uyum Raporu**: Hedef karşılama oranı
- ✅ **Memnuniyet Anketi**: Kullanıcı geri bildirimleri
- ✅ **CSV Export**: Raporları Excel'e aktarma

### 11. E-posta Entegrasyonu
- ✅ **Otomatik E-posta**: Durum değişikliklerinde bildirim
- ✅ **Yeni Talep Bildirimi**: IT ekibine instant alert
- ✅ **Atama Bildirimi**: Sorumluya e-posta
- ✅ **Yorum Bildirimi**: Yeni yorum eklendiğinde
- ✅ **SLA Uyarıları**: Süre dolmak üzereyken
- ✅ **Memnuniyet Anketi**: Talep çözüldüğünde anket

### 12. Webhook Entegrasyonları
- ✅ **Microsoft Teams**: Webhook ile bildirim gönderme
- ✅ **Slack**: Kanal bazlı bildirimler
- ✅ **Özel Webhook**: Generic JSON payload
- ✅ **Olay Bazlı Tetikleme**: Ticket oluşturma, durum değişimi vb.
- ✅ **Test Modu**: Entegrasyon testi

### 13. Gelişmiş Arama ve Filtreleme
- ✅ **Full-Text Search**: Türkçe desteği ile içerik araması
- ✅ **Çoklu Filtre**: Durum, öncelik, kategori, tarih, SLA
- ✅ **Kayıtlı Aramalar**: Sık kullanılan filtreleri kaydetme
- ✅ **Hızlı Filtreler**: "Benim açık taleplerim", "Acil", "Atanmamış"
- ✅ **Benzer Talep Bulma**: İlgili talepleri gösterme

### 14. Toplu İşlemler
- ✅ **Toplu Durum Değiştirme**: Çoklu talebin durumunu güncelleme
- ✅ **Toplu Atama**: Birden fazla talebi tek seferde atama
- ✅ **Toplu Öncelik**: Öncelik toplu güncelleme
- ✅ **Toplu Etiketleme**: Tag ekleme/çıkarma
- ✅ **Toplu Export**: Seçili talepleri CSV'ye aktarma
- ✅ **Toplu Silme/Geri Yükleme**: Soft delete

### 15. Çok Lokasyonlu Yapı
- ✅ **Lokasyon Yönetimi**: Mağaza, ofis, depo takibi
- ✅ **Departman Yönetimi**: Birim bazlı SLA politikaları
- ✅ **Lokasyon Bazlı Raporlar**: Şube performans analizi

## 📦 Kurulum

### Gereksinimler
- Node.js 20+
- PostgreSQL 14+
- 100 MB disk alanı (upload klasörü için daha fazla)

### Adımlar

1. **Projeyi klonlayın**
```bash
git clone <repo-url>
cd ticket-sistemi
```

2. **Bağımlılıkları yükleyin**
```bash
npm install
```

3. **Çevre değişkenlerini ayarlayın**
```bash
cp .env.example .env
```

`.env` dosyasını düzenleyin:
```env
DATABASE_URL=postgresql://user:pass@localhost:5432/talepmasasi
SESSION_SECRET=random-secret-key-here
PORT=3000

# Opsiyonel
UPLOAD_DIR=./uploads
MAX_FILE_SIZE=10485760
APP_URL=http://localhost:3000

# Demo hesaplar (sunum için)
SHOW_DEMO_ACCOUNTS=true
IT_PASSWORD=demo123
USER_PASSWORD=demo123
```

4. **Veritabanını başlatın**
```bash
npm run init-extended
```

5. **Uygulamayı başlatın**
```bash
npm start
```

Uygulama `http://localhost:3000` adresinde çalışacak.

## 🔐 Demo Hesaplar

Sunum ve test için hazır hesaplar:

| Kullanıcı | Şifre | Rol | Açıklama |
|-----------|-------|-----|----------|
| `it` | demo123 | IT Destek | Tüm yetkilere sahip |
| `depo` | demo123 | Kullanıcı | Depo birimi |
| `muhasebe` | demo123 | Kullanıcı | Muhasebe birimi |
| `ik` | demo123 | Kullanıcı | İK birimi |

## 🏗️ Proje Yapısı

```
ticket-sistemi/
├── app.js                  # Ana uygulama (route tanımları)
├── server.js               # HTTP sunucu
├── auth.js                 # Kimlik doğrulama
├── db.js                   # Temel veritabanı (eski)
├── db-extended.js          # Genişletilmiş veritabanı
├── lib/                    # İş mantığı modülleri
│   ├── advanced-search.js  # Gelişmiş arama ve toplu işlemler
│   ├── assets.js           # Varlık yönetimi
│   ├── audit.js            # Denetim kaydı
│   ├── canned-responses.js # Hazır yanıtlar
│   ├── categories.js       # Kategori yönetimi
│   ├── email.js            # E-posta şablonları
│   ├── file-upload.js      # Dosya yükleme
│   ├── knowledge-base.js   # Bilgi bankası
│   ├── reports.js          # Raporlama
│   ├── sla.js              # SLA takibi
│   ├── time-tracking.js    # Zaman takibi
│   └── webhooks.js         # Webhook entegrasyonları
├── middleware/
│   └── upload.js           # Multer dosya yükleme
├── routes/
│   └── api.js              # API endpoint'leri
├── views/                  # EJS şablonları
│   ├── dashboard.ejs       # Ana dashboard
│   ├── form.ejs            # Talep formu
│   ├── detail.ejs          # Talep detayı
│   ├── login.ejs           # Giriş ekranı
│   └── partials/           # Ortak bileşenler
├── database/               # SQL şemaları
│   └── schema.sql          # Tam veritabanı şeması (40 tablo)
├── scripts/
│   └── init-extended.js    # Veritabanı başlatma
└── uploads/                # Yüklenen dosyalar
```

## 🔧 API Kullanımı

### Kategoriler
```javascript
GET  /api/categories                  // Kategori ağacı
GET  /api/categories/:id/fields       // Kategori özel alanları
POST /api/categories                  // Yeni kategori (IT only)
```

### Dosya Yükleme
```javascript
POST   /api/tickets/:id/attachments   // Dosya yükle (multipart/form-data)
GET    /api/tickets/:id/attachments   // Talep dosyalarını listele
DELETE /api/attachments/:id           // Dosya sil
```

### Hazır Yanıtlar
```javascript
GET    /api/canned-responses          // Tümünü listele
GET    /api/canned-responses/search?q=  // Ara
POST   /api/canned-responses          // Yeni şablon
PUT    /api/canned-responses/:id      // Güncelle
DELETE /api/canned-responses/:id      // Sil
```

### Dokümanlar
```javascript
GET  /api/kb/articles                 // Makaleleri listele
GET  /api/kb/articles/search?q=       // Makale ara
GET  /api/kb/articles/:slug           // Makale detayı
POST /api/kb/articles                 // Yeni makale (IT only)
POST /api/kb/articles/:id/vote        // Faydalı/faydasız oy
```

### Varlık Yönetimi
```javascript
GET  /api/assets                      // Varlık listesi
GET  /api/assets/search?q=            // Varlık ara
GET  /api/assets/:id                  // Varlık detayı
POST /api/assets                      // Yeni varlık
PUT  /api/assets/:id                  // Güncelle
```

### Zaman Takibi
```javascript
GET  /api/tickets/:id/time            // Zaman kayıtları
POST /api/tickets/:id/time            // Zaman kaydı ekle
```

### Raporlar
```javascript
GET /api/reports/dashboard?start_date=&end_date=  // Dashboard verileri
GET /api/reports/trend?group_by=day               // Trend analizi
```

### Gelişmiş Arama
```javascript
POST /api/search                      // Gelişmiş arama
     Body: { query: "...", filters: {...} }
```

### Toplu İşlemler
```javascript
POST /api/tickets/bulk/status         // Toplu durum değişikliği
     Body: { ticket_ids: [1,2,3], status: "Çözüldü" }

POST /api/tickets/bulk/assign         // Toplu atama
     Body: { ticket_ids: [1,2,3], assignee_id: 1 }
```

### Entegrasyonlar
```javascript
GET  /api/integrations                // Entegrasyon listesi
POST /api/integrations                // Yeni entegrasyon
POST /api/integrations/:id/test       // Test et
```

## 🎨 Özelleştirme

### Yeni Kategori Ekleme
```sql
INSERT INTO categories (name, description, icon, sort_order)
VALUES ('Yeni Kategori', 'Açıklama', '🔧', 10);
```

### SLA Politikası Tanımlama
```sql
INSERT INTO sla_policies (name, priority, first_response_minutes, resolution_minutes)
VALUES ('Kritik Destek', 'Acil', 10, 60);
```

### Webhook Entegrasyonu
```javascript
// Teams webhook örneği
POST /api/integrations
{
  "name": "teams-critical",
  "type": "teams",
  "config": {
    "webhook_url": "https://outlook.office.com/webhook/..."
  },
  "events": ["ticket_created", "sla_breach"],
  "is_active": true
}
```

## 📊 Veritabanı Şeması

Toplam **25+ tablo**:
- `tickets`, `comments`, `users`, `agents`
- `categories`, `category_fields`
- `attachments`
- `canned_responses`
- `kb_articles`, `kb_ticket_relations`
- `sla_policies`, `sla_breaches`
- `assets`, `asset_tickets`
- `time_entries`
- `audit_logs`
- `integrations`, `email_tickets`
- `saved_reports`, `satisfaction_surveys`
- `workflow_rules`
- `locations`, `departments`
- `notifications`

## 🚀 Performans

- **Postgres Full-Text Search**: Türkçe dil desteği ile hızlı arama
- **Index Optimizasyonu**: Kritik alanlarda index'ler
- **JSONB Kullanımı**: Özel alanlar için esnek yapı
- **Connection Pooling**: pg Pool kullanımı

## 🔒 Güvenlik

- ✅ Şifre hashleme (scrypt)
- ✅ SQL injection koruması (parameterized queries)
- ✅ Session yönetimi (express-session)
- ✅ Dosya upload güvenliği (mime type kontrolü, boyut sınırı)
- ✅ Rol bazlı yetkilendirme (RBAC)
- ✅ Audit logging (tüm işlemler kayıt altında)

## 📝 Lisans

MIT License - Eğitim ve ticari kullanım için serbesttir.

## 👥 Katkıda Bulunanlar

BİLP2135 Web Programlama II - Dönem Projesi

## 🐛 Bilinen Sorunlar ve İyileştirmeler

- [ ] E-posta gönderimi (nodemailer entegrasyonu)
- [ ] Gerçek zamanlı bildirimler (WebSocket/SSE)
- [ ] Çoklu dil desteği (i18n)
- [ ] Dark mode
- [ ] Mobil uygulama API'leri
- [ ] Excel export (yerine CSV var)
- [ ] Otomatik backup sistemi

## 📞 Destek

Sorularınız için issue açabilir veya pull request gönderebilirsiniz.

---

## Güncelleme (Aralık 2026): eksik özellikler tamamlandı

**Kurulum değişikliği:** Uygulama her açılışta veritabanını otomatik hazırlıyor: temel ve genişletilmiş şema, geçişler, örnek veriler. Render'da `npm run init-extended` çalıştırmanız **gerekmez**.

**Roller (RBAC)**

Hesaplar kişiseldir; departman, mağaza ve unvan kişinin bilgisidir, zimmetler de kişiye yapılır.

| Kullanıcı adı | Kişi | Rol | Parola |
|---|---|---|---|
| `can.inci` | Can İnci | Sistem Yöneticisi | `IT_PASSWORD` |
| `ayse.demir`, `mehmet.kaya`, `zeynep.aydin` | IT ekibi | Destek Uzmanı | `IT_PASSWORD` |
| `burak.sahin` | Mağaza Operasyon Müdürü | Birim Yöneticisi | `USER_PASSWORD` |
| `elif.arslan` (Kanyon), `murat.celik` (Depo), `selin.yildiz` (Muhasebe), `deniz.koc` (İK) | Çalışanlar | Standart Kullanıcı | `USER_PASSWORD` |

Eski birim hesapları (`it`, `depo`, `muhasebe`, `ik`, `magaza`, `yonetici`, `admin`) ilk açılışta bu kişilere dönüştürülür; talepleri, mesajları ve zimmetleri korunur. Yeni kişiler Yönetim → Kullanıcılar'dan eklenir.

**Yeni ortam değişkenleri (opsiyonel)**

- `APP_URL`: Teams/Slack bildirimlerindeki "Talebi görüntüle" bağlantısı için (örn. `https://talep-masasi.onrender.com`)
- `LOAD_SAMPLE_DATA=false`: örnek KB makaleleri, hazır yanıtlar ve varlıklar yüklenmesin
- `SHOW_DEMO_ACCOUNTS=true` veya `RESET_DEMO_PASSWORDS=true`: açılışta örnek hesapların parolası `IT_PASSWORD` / `USER_PASSWORD` ile eşitlenir
- Tek bir hesabın parolası: `npm run reset-password -- admin YeniParola123`

**Notlar**

- Ek dosyalar Neon veritabanında saklanır (Render'ın diski her deploy'da silindiği için). Dosya başına en fazla 15 MB, talep başına 5 dosya.
- SLA kontrolü dakikada bir çalışır. Render ücretsiz planda uygulama uyuduğunda, uyandığı ilk istekte kontrol yapılır.
- Test: `TEST_DATABASE_URL=postgresql://... npm test` (boş bir test veritabanı kullanın).

### Ek özellikler

- **Profilim** (sağ üstte isme tıklayın): e-posta, telefon, mağaza bilgisi ve parola değiştirme.
- **Memnuniyet anketi:** Talep çözülünce sahibi 1–5 yıldız verip onaylar (talep kapanır) ya da "Sorun devam ediyor" diyerek yeniden açar. `AUTO_CLOSE_DAYS` gün (varsayılan 3) yanıt gelmezse talep otomatik kapanır.
- **Günlük özet:** Hafta içi 08.30'da IT ekibine bildirim gider. Yönetim → Entegrasyonlar'da "Günlük özet" olayını seçen Teams/Slack kanallarına da gönderilir.
- **Talep bağlama / birleştirme:** Aynı sorun için açılmış talepler bir ana talebe bağlanır. Ana talep çözülünce bağlı talepler de çözülür.
- **Duyuru bandı:** Yönetim → Duyurular. Planlı bakım gibi duyurular sayfanın en üstünde, bitiş saatine kadar gösterilir.
- **Zimmet devir geçmişi ve tutanağı:** Zimmetli kişi değişince geçmişe yazılır. Her cihaz için yazdırılabilir zimmet tutanağı var (📄); tarayıcıdan PDF olarak kaydedilebilir.
- **Mağaza raporu:** Panelin altında aylık lokasyon tablosu, cihaz tipi ve sorun dağılımı, ayrıca "Aylık Excel" indirme bağlantısı.
- **E-postadan talep:** `INBOUND_EMAIL_TOKEN` tanımlayın. Gelen e-postayı `POST https://<site>/inbound/email?token=<token>` adresine JSON (`from`, `subject`, `text`) ya da Mailgun/SendGrid formatında iletin. Gönderen bir kullanıcının e-postasıyla eşleşirse talep o kişi adına açılır. Konuda `[TM-0012]` geçerse e-posta mevcut talebe yanıt olarak eklenir.

### 3. paket: iş akışı ve güvenlik

| Özellik | Nerede | Ayar |
|---|---|---|
| QR etiket ile talep | Zimmet → 🏷️ QR etiketleri (yazdır). Okutunca cihaz seçili talep formu açılır | `APP_URL` (QR'daki adres) |
| Telefona yüklenebilir uygulama (PWA) | Tarayıcı menüsü → "Ana ekrana ekle" | — |
| Anlık bildirim | Profilim → Telefon bildirimleri | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`), isteğe bağlı `VAPID_SUBJECT` |
| Talep şablonları + kontrol listesi | Yeni talep ekranının üstünde; Yönetim → Talep şablonları | — |
| Otomatik atama | Yönetim → Otomatik atama (kural / iş yükü / sırayla / kapalı) | — |
| Kanban panosu | Üst menü → Pano (IT) | — |
| Nöbet | Yönetim → Nöbet. Mesai dışı acil talepler nöbetçiye bildirilir | — |
| Uzman performansı | Panel → Uzman performansı | — |
| Garanti ve lisans takibi | Zimmet → 🔑 Lisanslar. 30 gün kala IT'ye uyarı | — |
| Onay akışı | "Satın Alma" kategorisi ve "Yeni cihaz talebi" şablonu birim yöneticisi onayına düşer | Kategoride `requires_approval` |
| Microsoft 365 ile giriş | Giriş ekranında "Microsoft hesabıyla giriş" | `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT_ID`, isteğe bağlı `MS_AUTO_CREATE=true`. Azure'da yönlendirme adresi: `https://<site>/auth/microsoft/callback` |
| İki adımlı doğrulama | Profilim → 2FA (Authenticator uygulaması) | — |
| Yedek | Yönetim → Yedek (her gece 03.00, son 7 yedek; elle indirme) | — |

### 4. paket: uzaktan destek, dil, kayıt ve olay yönetimi

- **AnyDesk kodu**: Talep formunda ve profilde AnyDesk kodu alanı (9-10 haneli sayı veya `ad@ad`). Kod profilde hatırlanır, zimmetli cihazda kayıtlıysa oradan da gelir. IT detayda tek tıkla kopyalar veya **🔗 Bağlan** ile AnyDesk'i açar.
- **"Uzaktan bağlandım" kaydı**: IT oturumu başlatır/bitirir; süre otomatik olarak zaman takibine yazılır, oturum geçmişi talepte görünür.
- **İngilizce arayüz**: Üst çubuktaki **EN / TR** düğmesi (giriş ekranında da var). Seçim kullanıcıya kaydedilir. Çeviriler `lib/i18n.js` içinde; yeni metin eklemek için Türkçe metni anahtar olarak ekleyin.
- **Sesli mesaj / ekran kaydı**: Talep formunda ve mesajlarda 🎤 (en fazla 2 dk) ve 🖥️ (masaüstü, en fazla 1 dk) kayıt; dosya sınırı 15 MB. Kayıtlar talepte oynatılır.
- **Memnuniyet analizi**: 1-2 puan verilirse "neden" sorulur, yöneticilere ve sorumluya bildirim gider. Panelde aylık ortalama, puan dağılımı, neden analizi ve düşük puanlı talepler.
- **Planlı bakım**: Yönetim → 🔁 Planlı bakım. Haftalık/aylık/3 aylık/yıllık görevler zamanı gelince kontrol listeli talep olarak açılır.
- **Olay / bilinen sorun**: IT bir talebi "Olay olarak işaretle" der; benzer talepler (son 24 saat ve yeniler) otomatik bağlanır, üst bantta duyuru çıkar, formda uyarı gösterilir. Olay çözülünce bağlı tüm talepler kapanır ve herkese bildirim gider. Liste: **Olaylar** menüsü.

### KVKK

- **Aydınlatma metni:** `/kvkk` (giriş gerektirmez; giriş ekranında ve alt bilgide link). Veri sorumlusu, saklama süreleri ve başvuru e-postası Yönetim → 🔒 KVKK'dan değiştirilir ve metne yansır. Metin bir şablondur; kullanılmadan önce hukuk biriminin onayından geçirilmelidir.
- **Bilgilendirme bandı:** Her kullanıcıya ilk girişte gösterilir, "Okudum, anladım" ile kaydedilir. Yönetimde kaç kişinin onayladığı görünür.
- **Kişisel verilerimi indir:** Profilim sayfasından; profil, talepler, mesajlar, ekler (liste), değerlendirmeler, zimmet, lisans ve bildirimler tek JSON dosyasında (KVKK md. 11). Parola ve 2FA anahtarı dahil edilmez.
- **Saklama süresi:** Kapanan talepler varsayılan 24 ay sonra anonimleştirilir (ad, açıklama, mesajlar, ekler, AnyDesk kodu silinir; kategori, öncelik, tarih ve puan istatistik için kalır). IP/tarayıcı kayıtları ve bildirimler varsayılan 12 ay. Her gün otomatik çalışır, Yönetim'den "Şimdi uygula" da denebilir.
- **Ayrılan çalışan:** Hesap pasif yapıldıktan ve zimmetleri iade alındıktan sonra Yönetim → KVKK'dan anonimleştirilir; talepleri "Eski çalışan #no" adıyla kalır, hesapla giriş yapılamaz. Geri alınamaz.
