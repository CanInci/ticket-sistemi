// Uygulama açılışında veritabanını hazırlar:
// temel şema + genişletilmiş şema + tek seferlik geçişler + örnek veriler.
// Tüm adımlar tekrar çalıştırılabilir (idempotent); her açılışta güvenle çalışır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { init } = require('./db');
const { initExtended, seedExtendedData } = require('./db-extended');
const { hashPassword, verifyPassword } = require('./auth');
const sla = require('./sla');
const { PEOPLE } = require('./people');

const q = (pool, sql, params) => pool.query(sql, params);
const tryq = async (pool, sql, params) => { try { await pool.query(sql, params); } catch (e) { /* zaten uygulanmış */ } };

// Bir kez çalışması gereken geçişler için işaret tablosu
async function once(pool, name, fn) {
  const done = await q(pool, 'SELECT 1 FROM app_migrations WHERE name = $1', [name]);
  if (done.rows.length) return;
  await fn();
  await q(pool, 'INSERT INTO app_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
}

async function schemaUpgrades(pool) {
  await q(pool, `CREATE TABLE IF NOT EXISTS app_migrations (
    name VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  // Dosyalar Render'ın geçici diski yerine veritabanında tutulur
  await tryq(pool, 'ALTER TABLE attachments ADD COLUMN IF NOT EXISTS data BYTEA');
  await tryq(pool, 'ALTER TABLE attachments ALTER COLUMN storage_path DROP NOT NULL');
  // Talebi çözen ekip (IT Destek, Mağaza Operasyon, İş Geliştirme, E-Ticaret)
  await tryq(pool, `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS team VARCHAR(50) NOT NULL DEFAULT 'IT Destek'`);
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS first_response_due TIMESTAMP');
  await tryq(pool, `ALTER TABLE tickets ALTER COLUMN priority SET DEFAULT 'Orta'`);
  // Uzman ↔ kullanıcı hesabı eşleşmesi ("Üzerime al" için)
  await tryq(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS title VARCHAR(80)');
  await tryq(pool, 'ALTER TABLE agents ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await q(pool, `CREATE TABLE IF NOT EXISTS saved_searches (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    params TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  await tryq(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(30)');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS parent_ticket_id INTEGER REFERENCES tickets(id) ON DELETE SET NULL');
  await tryq(pool, `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'web'`);
  await tryq(pool, 'ALTER TABLE attachments ALTER COLUMN uploaded_by DROP NOT NULL');
  await q(pool, `CREATE TABLE IF NOT EXISTS announcements (
    id SERIAL PRIMARY KEY,
    message VARCHAR(300) NOT NULL,
    level VARCHAR(10) NOT NULL DEFAULT 'info',
    starts_at TIMESTAMP NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMP,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  await q(pool, `CREATE TABLE IF NOT EXISTS asset_history (
    id SERIAL PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    from_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
    to_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
    changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    note VARCHAR(300),
    created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  await q(pool, `CREATE TABLE IF NOT EXISTS app_state (key VARCHAR(60) PRIMARY KEY, value TEXT)`);
  await tryq(pool, 'CREATE INDEX IF NOT EXISTS idx_tickets_parent ON tickets(parent_ticket_id)');
  // ---- Şablonlar, kontrol listesi, otomatik atama, nöbet, lisans, onay, 2FA, push, yedek ----
  await q(pool, `CREATE TABLE IF NOT EXISTS request_templates (
    id SERIAL PRIMARY KEY, name VARCHAR(80) NOT NULL UNIQUE, icon VARCHAR(8), description_hint VARCHAR(200),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, subcategory_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    priority VARCHAR(10) NOT NULL DEFAULT 'Orta', title VARCHAR(120) NOT NULL, body TEXT NOT NULL DEFAULT '',
    tasks TEXT[] NOT NULL DEFAULT '{}', requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE, sort_order INTEGER NOT NULL DEFAULT 0)`);
  await q(pool, `CREATE TABLE IF NOT EXISTS ticket_tasks (
    id SERIAL PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, text VARCHAR(200) NOT NULL,
    is_done BOOLEAN NOT NULL DEFAULT FALSE, done_by INTEGER REFERENCES users(id) ON DELETE SET NULL, done_at TIMESTAMP,
    sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  await tryq(pool, 'CREATE INDEX IF NOT EXISTS idx_ticket_tasks_ticket ON ticket_tasks(ticket_id)');
  await q(pool, `CREATE TABLE IF NOT EXISTS assignment_rules (
    category_id INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
    agent_id INTEGER REFERENCES agents(id) ON DELETE CASCADE)`);
  await q(pool, `CREATE TABLE IF NOT EXISTS oncall_schedule (
    id SERIAL PRIMARY KEY, week_start DATE NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE)`);
  await q(pool, `CREATE TABLE IF NOT EXISTS licenses (
    id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL, vendor VARCHAR(80), license_key VARCHAR(200), seats INTEGER,
    expires_at DATE, notes TEXT, created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  await q(pool, `CREATE TABLE IF NOT EXISTS license_assignments (
    id SERIAL PRIMARY KEY, license_id INTEGER NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, assigned_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (license_id, user_id))`);
  await tryq(pool, 'ALTER TABLE categories ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approval_status VARCHAR(10)');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approver_id INTEGER REFERENCES users(id) ON DELETE SET NULL');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS template_id INTEGER REFERENCES request_templates(id) ON DELETE SET NULL');
  await tryq(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(64)');
  await tryq(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE');
  await tryq(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS ms_oid VARCHAR(64)');
  await q(pool, `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, endpoint TEXT NOT NULL UNIQUE,
    p256dh VARCHAR(200) NOT NULL, auth VARCHAR(100) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  // ---- AnyDesk, uzaktan oturum, dil, memnuniyet nedeni, planlı bakım, olay yönetimi ----
  for (const t of ['users', 'assets', 'tickets']) await tryq(pool, `ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS remote_id VARCHAR(40)`);
  await tryq(pool, `ALTER TABLE users ADD COLUMN IF NOT EXISTS lang VARCHAR(2) NOT NULL DEFAULT 'tr'`);
  await tryq(pool, 'ALTER TABLE satisfaction_surveys ADD COLUMN IF NOT EXISTS reason VARCHAR(40)');
  await tryq(pool, 'ALTER TABLE tickets ADD COLUMN IF NOT EXISTS incident_id INTEGER');
  await q(pool, `CREATE TABLE IF NOT EXISTS remote_sessions (
    id SERIAL PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, remote_id VARCHAR(40),
    started_at TIMESTAMP NOT NULL DEFAULT NOW(), ended_at TIMESTAMP, minutes INTEGER)`);
  await q(pool, `CREATE TABLE IF NOT EXISTS recurring_tasks (
    id SERIAL PRIMARY KEY, title VARCHAR(120) NOT NULL, description TEXT NOT NULL DEFAULT '',
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, subcategory_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    priority VARCHAR(10) NOT NULL DEFAULT 'Düşük', agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    location VARCHAR(100), asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
    frequency VARCHAR(12) NOT NULL DEFAULT 'monthly', next_run DATE NOT NULL DEFAULT CURRENT_DATE,
    tasks TEXT[] NOT NULL DEFAULT '{}', is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_ticket_id INTEGER, last_run_at TIMESTAMP, created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
  // Ayın günü (aylık görevlerde 29-31 kaymasın diye sabitlenir)
  await q(pool, `ALTER TABLE recurring_tasks ADD COLUMN IF NOT EXISTS day_of_month SMALLINT`);
  await q(pool, `UPDATE recurring_tasks SET day_of_month = EXTRACT(DAY FROM next_run) WHERE day_of_month IS NULL`);
  await q(pool, `CREATE TABLE IF NOT EXISTS incidents (
    id SERIAL PRIMARY KEY, title VARCHAR(150) NOT NULL, description TEXT, location VARCHAR(100),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, keywords TEXT[] NOT NULL DEFAULT '{}',
    master_ticket_id INTEGER REFERENCES tickets(id) ON DELETE SET NULL, status VARCHAR(10) NOT NULL DEFAULT 'active',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMP, resolution TEXT)`);
  await q(pool, `CREATE TABLE IF NOT EXISTS backups (
    id SERIAL PRIMARY KEY, created_at TIMESTAMP NOT NULL DEFAULT NOW(), size_bytes INTEGER, data BYTEA NOT NULL, note VARCHAR(100))`);
  await tryq(pool, 'CREATE INDEX IF NOT EXISTS idx_sla_breaches_ticket ON sla_breaches(ticket_id, breach_type)');
  await tryq(pool, 'CREATE INDEX IF NOT EXISTS idx_attachments_comment ON attachments(comment_id)');
}

// Kişisel hesaplar: eski birim hesapları (it, depo, muhasebe, ik, magaza, yonetici, admin)
// aynı kayıt korunarak kişiye dönüştürülür; talepler, mesajlar ve zimmetler kişide kalır.
async function seedUsers(pool) {
  const gen = () => crypto.randomBytes(6).toString('base64url');
  const pwFor = p => (p.pw === 'it' ? process.env.IT_PASSWORD : process.env.USER_PASSWORD);
  const syncPw = process.env.SHOW_DEMO_ACCOUNTS === 'true' || process.env.RESET_DEMO_PASSWORDS === 'true';
  for (const p of PEOPLE) {
    let u = (await q(pool, 'SELECT * FROM users WHERE username = $1', [p.username])).rows[0];
    if (!u && p.legacy) {
      const old = (await q(pool, 'SELECT * FROM users WHERE username = $1', [p.legacy])).rows[0];
      if (old) {
        await q(pool, `UPDATE users SET username = $1, full_name = $2, role = $3, title = $4, department = $5, location = $6 WHERE id = $7`,
          [p.username, p.full_name, p.role, p.title, p.department, p.location, old.id]);
        // Eski birim adıyla açılmış talepler ve mesajlar kişinin adına geçer
        await q(pool, 'UPDATE tickets SET requester = $1, department = COALESCE(department, $2), location = COALESCE(location, $5) WHERE created_by = $3 AND requester = $4',
          [p.full_name, p.department, old.id, old.full_name, p.location]);
        await q(pool, 'UPDATE comments SET author = $1 WHERE user_id = $2', [p.full_name, old.id]);
        console.log(`  ${old.username} (${old.full_name}) → ${p.username} (${p.full_name})`);
        u = (await q(pool, 'SELECT * FROM users WHERE id = $1', [old.id])).rows[0];
      }
    }
    if (!u) {
      const pass = pwFor(p) || gen();
      u = (await q(pool, `INSERT INTO users (username, full_name, role, title, department, location, password_hash)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [p.username, p.full_name, p.role, p.title, p.department, p.location, hashPassword(pass)])).rows[0];
      if (!pwFor(p)) console.log(`  ${p.username} -> ${pass} (geçici parola)`);
    } else if (syncPw && pwFor(p) && !verifyPassword(pwFor(p), u.password_hash)) {
      // Demo modunda parola ortam değişkeniyle eşitlenir (giriş ekranındaki butonlar hep çalışsın)
      await q(pool, 'UPDATE users SET password_hash = $1, is_active = TRUE WHERE id = $2', [hashPassword(pwFor(p)), u.id]);
      console.log(`  ${p.username}: parola ortam değişkeniyle eşitlendi`);
    }
    if (!u.title) await q(pool, 'UPDATE users SET title = $1 WHERE id = $2', [p.title, u.id]);
    if (!u.email) await tryq(pool, 'UPDATE users SET email = $1 WHERE id = $2 AND NOT EXISTS (SELECT 1 FROM users WHERE LOWER(email) = $1)', [p.username + '@troy.com.tr', u.id]);
    // Destek uzmanları atama listesinde kendi adlarıyla görünür ve bildirim alır
    if (p.agent) await linkAgent(pool, u.id, p.agent);
  }
  if (!process.env.IT_PASSWORD || !process.env.USER_PASSWORD) {
    console.warn('⚠️  IT_PASSWORD / USER_PASSWORD tanımlı değil: yeni hesaplara geçici parola verildi (yukarıdaki satırlara bakın).');
  }
}

// Kullanıcıyı kendi adını taşıyan uzman kaydına bağlar. Eski sürümde "Üzerime al" ile
// birim adıyla (örn. "IT Destek") oluşmuş kayıt varsa talepleri kişiye taşınır ve pasifleşir.
async function linkAgent(pool, userId, name) {
  const mine = (await q(pool, 'SELECT id, name FROM agents WHERE user_id = $1', [userId])).rows;
  let target = mine.find(a => a.name === name);
  if (!target) {
    const byName = (await q(pool, 'SELECT id, name FROM agents WHERE name = $1', [name])).rows[0];
    target = byName || (await q(pool, 'INSERT INTO agents (name) VALUES ($1) RETURNING id, name', [name])).rows[0];
    await q(pool, 'UPDATE agents SET user_id = $1, is_active = TRUE WHERE id = $2', [userId, target.id]);
  }
  for (const old of mine.filter(a => a.id !== target.id)) {
    await q(pool, 'UPDATE tickets SET assignee_id = $1 WHERE assignee_id = $2', [target.id, old.id]);
    await q(pool, 'UPDATE agents SET user_id = NULL, is_active = FALSE WHERE id = $1', [old.id]);
  }
}

async function seedKB(pool) {
  const file = path.join(__dirname, '..', 'database', 'sample-kb-articles.sql');
  if (!fs.existsSync(file)) return;
  const author = await q(pool, `SELECT id FROM users WHERE role IN ('admin','it') ORDER BY id LIMIT 1`);
  if (!author.rows[0]) return;
  const before = Number((await q(pool, 'SELECT COUNT(*) AS n FROM kb_articles')).rows[0].n);
  const body = fs.readFileSync(file, 'utf8').split('-- Makale istatistiklerini')[0];
  // Eski sürümdeki boşluklu slug'ı düzelt (aynı makale iki kez eklenmesin)
  await tryq(pool, `UPDATE kb_articles SET slug = 'yazici-yazdirmiyor-cozum' WHERE slug = 'yazici-yazdir miyor-cozum'`);
  const blocks = body.split(/\n(?=-- \d+\.)/).filter(b => b.includes('INSERT INTO kb_articles'));
  for (const b of blocks) {
    const sql = b.replace(/,\s*\n\s*1(\s*--[^\n]*)?\s*\n\);\s*$/, `,\n  ${author.rows[0].id}\n) ON CONFLICT (slug) DO NOTHING;`);
    try { await q(pool, sql); } catch (e) { console.warn('KB örnek makalesi atlandı:', e.message); }
  }
  const map = {
    'outlook-eposta-imzasi-ekleme': 'Yazılım', 'pos-terminal-baglanti-hatasi': 'Donanım',
    'windows-sifre-sifirlama': 'Hesap/Yetki', 'tsoft-urun-aktarimi-csv': 'E-Ticaret',
    'yazici-yazdirmiyor-cozum': 'Donanım', 'vpn-kurulum-kullanim': 'Ağ/İnternet',
    'faturaturka-entegrasyon': 'Yazılım', 'internet-baglanti-sorunu': 'Ağ/İnternet',
    'excel-csv-format-hatalari': 'Yazılım', 'siber-guvenlik-ipuclari': 'Hesap/Yetki'
  };
  for (const [slug, cat] of Object.entries(map)) {
    await q(pool, `UPDATE kb_articles SET category_id = (SELECT id FROM categories WHERE name = $2 AND parent_id IS NULL LIMIT 1)
      WHERE slug = $1 AND category_id IS NULL`, [slug, cat]);
  }
  if (before === 0) {
    await q(pool, `UPDATE kb_articles SET view_count = floor(random() * 90 + 10)::int,
      helpful_count = floor(random() * 20 + 1)::int, not_helpful_count = floor(random() * 3)::int`);
  }
}

// Sonradan eklenen dokümanlar (her açılışta eksikse eklenir)
const EXTRA_DOCS = [
  { slug: 'anydesk-kurulum-ve-kod-paylasma', file: 'doc-anydesk.md', category: 'Yazılım',
    title: 'AnyDesk Nasıl Kurulur ve Kod Nasıl Paylaşılır?',
    excerpt: 'Uzaktan destek için AnyDesk indirme, kurulum, AnyDesk kodunu IT ile güvenle paylaşma ve bağlantıyı kabul etme.',
    tags: ['anydesk', 'uzaktan bağlantı', 'uzaktan destek', 'kod', 'kurulum'] }
];
async function seedExtraDocs(pool) {
  const author = await q(pool, `SELECT id FROM users WHERE role IN ('admin','it') ORDER BY id LIMIT 1`);
  for (const d of EXTRA_DOCS) {
    const file = path.join(__dirname, '..', 'database', d.file);
    if (!fs.existsSync(file)) continue;
    await q(pool, `INSERT INTO kb_articles (title, slug, category_id, content, excerpt, tags, is_published, author_id)
      VALUES ($1, $2, (SELECT id FROM categories WHERE name = $3 AND parent_id IS NULL LIMIT 1), $4, $5, $6, TRUE, $7)
      ON CONFLICT (slug) DO NOTHING`,
      [d.title, d.slug, d.category, fs.readFileSync(file, 'utf8'), d.excerpt, d.tags, author.rows[0] ? author.rows[0].id : null]);
  }
}

// Satın alma (onaylı) kategorisi, talep şablonları, atama kuralları, nöbet ve lisans örnekleri
async function seedWorkflow(pool) {
  const cat = async (name, parent) => (await q(pool, 'SELECT id FROM categories WHERE name = $1 AND ' + (parent ? 'parent_id = $2' : 'parent_id IS NULL'),
    parent ? [name, parent] : [name])).rows[0];
  let buy = await cat('Satın Alma');
  if (!buy) {
    buy = (await q(pool, `INSERT INTO categories (name, description, icon, sort_order, requires_approval)
      VALUES ('Satın Alma', 'Yeni cihaz, aksesuar ve lisans talepleri (yönetici onaylı)', '🛍️', 6, TRUE) RETURNING id`)).rows[0];
    for (const [i, n] of ['Yeni Cihaz', 'Aksesuar', 'Yazılım Lisansı'].entries()) {
      await q(pool, 'INSERT INTO categories (name, parent_id, sort_order) VALUES ($1,$2,$3)', [n, buy.id, i + 1]);
    }
  }
  const tplCount = Number((await q(pool, 'SELECT COUNT(*) AS n FROM request_templates')).rows[0].n);
  if (tplCount === 0) {
    const acc = await cat('Hesap/Yetki'), hw = await cat('Donanım');
    const pos = hw ? await cat('POS Cihazı', hw.id) : null;
    const newDev = await cat('Yeni Cihaz', buy.id);
    const T = [
      ['Yeni personel girişi', '👋', acc, null, 'Yüksek', 'Yeni personel: [Ad Soyad] — [Başlangıç tarihi]',
        'Ad soyad:\nDepartman / mağaza:\nUnvan:\nBaşlangıç tarihi:\nYöneticisi:\nİhtiyaç duyulan cihazlar:\nErişmesi gereken sistemler (ERP, T-Soft, FaturaTurka…):',
        ['Kullanıcı hesabı ve e-posta açıldı', 'E-posta imzası ayarlandı', 'ERP / yetki grupları tanımlandı', 'Bilgisayar hazırlandı ve zimmetlendi',
          'Zimmet tutanağı imzalandı', 'VPN / uzaktan erişim kuruldu', 'İlk gün kısa eğitim verildi'], false, 1,
        'Yeni başlayan çalışan için hesap, cihaz ve yetkiler'],
      ['İşten ayrılış', '🚪', acc, null, 'Yüksek', 'İşten ayrılış: [Ad Soyad] — [Son çalışma günü]',
        'Ad soyad:\nDepartman / mağaza:\nSon çalışma günü:\nE-postaları kime yönlendirilsin:\nİade edilecek cihazlar:',
        ['Hesaplar son gün kapatıldı', 'E-posta yönlendirmesi yapıldı', 'Zimmetli cihazlar teslim alındı', 'Zimmetten düşüldü / tutanak hazırlandı',
          'Lisanslar geri alındı', 'Dosyalar yöneticiye devredildi'], false, 2, 'Hesap kapatma, cihaz iadesi, lisans geri alma'],
      ['Mağaza cihaz kurulumu', '🏬', hw, pos, 'Orta', 'Mağaza kurulumu: [Mağaza adı]',
        'Mağaza:\nKurulacak cihazlar (POS, yazıcı, barkod okuyucu…):\nPlanlanan tarih:\nMağaza yetkilisi ve telefonu:',
        ['POS terminali kuruldu ve test satışı yapıldı', 'Fiş yazıcısı bağlandı', 'Barkod okuyucu tanımlandı', 'Ağ / internet testi yapıldı',
          'Cihazlar zimmetlendi'], false, 3, 'POS, yazıcı ve barkod okuyucu kurulumu'],
      ['Yeni cihaz talebi', '💻', buy, newDev, 'Orta', 'Yeni cihaz: [Cihaz] — [Kimin için]',
        'Talep edilen cihaz:\nKimin için:\nGerekçe:\nAciliyet / istenen tarih:',
        ['Yönetici onayı alındı', 'Fiyat teklifi alındı', 'Sipariş verildi', 'Cihaz kuruldu', 'Zimmetlendi ve tutanak imzalandı'], true, 4,
        'Birim yöneticisinin onayından sonra IT\'ye düşer']
    ];
    for (const t of T) {
      await q(pool, `INSERT INTO request_templates (name, icon, category_id, subcategory_id, priority, title, body, tasks, requires_approval, sort_order, description_hint)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (name) DO NOTHING`,
        [t[0], t[1], t[2] ? t[2].id : null, t[3] ? t[3].id : null, t[4], t[5], t[6].replace(/\\n/g, '\n'), t[7], t[8], t[9], t[10]]);
    }
  }
  await once(pool, '2026-12-assign-rules', async () => {
    const agent = async u => (await q(pool, 'SELECT a.id FROM agents a JOIN users u ON u.id = a.user_id WHERE u.username = $1', [u])).rows[0];
    const rules = [['Ağ/İnternet', 'mehmet.kaya'], ['Yazılım', 'zeynep.aydin'], ['E-Ticaret', 'zeynep.aydin'], ['Donanım', 'ayse.demir'], ['Hesap/Yetki', 'ayse.demir'], ['Satın Alma', 'ayse.demir']];
    for (const [c, u] of rules) {
      const cc = await cat(c), a = await agent(u);
      if (cc && a) await q(pool, 'INSERT INTO assignment_rules (category_id, agent_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [cc.id, a.id]);
    }
    await q(pool, `INSERT INTO app_state (key, value) VALUES ('assign_mode', 'rule') ON CONFLICT DO NOTHING`);
  });
  await once(pool, '2026-12-oncall-seed', async () => {
    const uid = async u => ((await q(pool, 'SELECT id FROM users WHERE username = $1', [u])).rows[0] || {}).id;
    const people = [await uid('mehmet.kaya'), await uid('zeynep.aydin'), await uid('ayse.demir')].filter(Boolean);
    for (let i = 0; i < 6 && people.length; i++) {
      await q(pool, `INSERT INTO oncall_schedule (week_start, user_id)
        VALUES ((date_trunc('week', (NOW() AT TIME ZONE 'Europe/Istanbul')) + ($1 || ' weeks')::interval)::date, $2) ON CONFLICT (week_start) DO NOTHING`,
        [String(i), people[i % people.length]]);
    }
  });
  await once(pool, '2026-12-license-seed', async () => {
    const n = Number((await q(pool, 'SELECT COUNT(*) AS n FROM licenses')).rows[0].n);
    if (n) return;
    const L = [['Microsoft 365 Business Standard', 'Microsoft', 60, 180], ['ESET Endpoint Antivirus', 'ESET', 40, 20], ['Adobe Acrobat Pro', 'Adobe', 5, 75]];
    for (const [name, vendor, seats, days] of L) {
      const l = (await q(pool, `INSERT INTO licenses (name, vendor, seats, expires_at) VALUES ($1,$2,$3, (CURRENT_DATE + ($4 || ' days')::interval)::date) RETURNING id`,
        [name, vendor, seats, String(days)])).rows[0];
      await q(pool, `INSERT INTO license_assignments (license_id, user_id) SELECT $1, id FROM users
        WHERE ($2 = 'Microsoft' OR ($2 = 'ESET' AND role <> 'admin') OR ($2 = 'Adobe' AND department IN ('Muhasebe', 'IT Destek'))) ON CONFLICT DO NOTHING`, [l.id, vendor]);
    }
  });
}

// Planlı bakım örnekleri ve AnyDesk kodları
async function seedMaintenance(pool) {
  await once(pool, '2026-12-recurring-seed', async () => {
    const cat = async (n, parent) => (await q(pool, 'SELECT id FROM categories WHERE name = $1 AND ' + (parent ? 'parent_id = $2' : 'parent_id IS NULL'), parent ? [n, parent] : [n])).rows[0];
    const hw = await cat('Donanım'), net = await cat('Ağ/İnternet');
    const prn = hw ? await cat('Yazıcı', hw.id) : null;
    const agent = async u => (await q(pool, 'SELECT a.id FROM agents a JOIN users u ON u.id = a.user_id WHERE u.username = $1', [u])).rows[0];
    const R = [
      ['Aylık yazıcı bakımı · Kanyon', 'Fiş ve ofis yazıcılarının temizliği, kafa kontrolü, toner/kağıt stoku.', hw, prn, 'Düşük', await agent('ayse.demir'), 'Kanyon', 'monthly', 3,
        ['Yazıcı kafası temizlendi', 'Test çıktısı alındı', 'Toner / rulo stoğu kontrol edildi']],
      ['3 aylık yedek kontrolü', 'Sunucu ve kritik bilgisayarların yedeklerinin geri yüklenebilirliğini test et.', net, null, 'Orta', await agent('mehmet.kaya'), 'Merkez', 'quarterly', 10,
        ['Son yedek tarihi kontrol edildi', 'Örnek dosya geri yüklendi', 'Rapor yazıldı']],
      ['Haftalık POS bağlantı testi', 'Mağaza POS terminallerinde test işlemi ve gün sonu kontrolü.', hw, hw ? await cat('POS Cihazı', hw.id) : null, 'Orta', await agent('ayse.demir'), null, 'weekly', 1,
        ['Test işlemi yapıldı', 'Gün sonu raporu alındı']]
    ];
    for (const r of R) {
      await q(pool, `INSERT INTO recurring_tasks (title, description, category_id, subcategory_id, priority, agent_id, location, frequency, next_run, tasks)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8, CURRENT_DATE + $9::int, $10)`,
        [r[0], r[1], r[2] ? r[2].id : null, r[3] ? r[3].id : null, r[4], r[5] ? r[5].id : null, r[6], r[7], r[8], r[9]]);
    }
    await q(pool, `UPDATE assets SET remote_id = '1 2' || LPAD(id::text, 2, '0') || ' 345 ' || LPAD((id * 37 % 1000)::text, 3, '0') WHERE remote_id IS NULL AND type IN ('POS', 'Desktop', 'Laptop')`);
  });
  // Periyodik bakım örnekleri: ayın belirli gününde açılan görevler
  await once(pool, '2026-12-recurring-seed-2', async () => {
    const cat = async (n, parent) => (await q(pool, 'SELECT id FROM categories WHERE name = $1 AND ' + (parent ? 'parent_id = $2' : 'parent_id IS NULL'), parent ? [n, parent] : [n])).rows[0];
    const agent = async u => (await q(pool, 'SELECT a.id FROM agents a JOIN users u ON u.id = a.user_id WHERE u.username = $1', [u])).rows[0];
    const hw = await cat('Donanım'), net = await cat('Ağ/İnternet');
    const pc = hw ? await cat('Bilgisayar', hw.id) : null;
    // Bu ayın günü geçtiyse bir sonraki ayın o günü
    const firstRun = day => {
      const now = new Date(); let y = now.getFullYear(), m = now.getMonth() + 1;
      if (now.getDate() >= day) { m++; if (m > 12) { m = 1; y++; } }
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
    };
    // Eski "3 aylık yedek kontrolü" örneği aylığa çevrilir (yeni bir tekrar eklemek yerine)
    const old = (await q(pool, `SELECT id FROM recurring_tasks WHERE title = '3 aylık yedek kontrolü' AND last_ticket_id IS NULL`)).rows[0];
    const R = [
      ['Aylık yedek kontrolü', 'Sunucu, ERP ve kritik bilgisayar yedeklerinin alındığını ve geri yüklenebildiğini kontrol et.', net, null, 'Orta', await agent('mehmet.kaya'), 'Merkez', 1,
        ['Son yedek tarihleri kontrol edildi (sunucu, ERP, dosya sunucusu)', 'Örnek bir dosya geri yüklendi', 'Yedek alanı doluluk oranı kontrol edildi', 'Sorun varsa rapor yazıldı']],
      ['Envanter / demo cihaz sayımı', 'Mağaza ve depodaki demo cihazlar ile zimmetli cihazların fiziksel sayımı; sistemdeki zimmet kayıtlarıyla karşılaştırma.', hw, pc, 'Düşük', await agent('ayse.demir'), null, 15,
        ['Demo cihaz listesi alındı', 'Seri numaraları sayılan cihazlarla eşleştirildi', 'Eksik / fazla cihazlar Zimmet sayfasında düzeltildi', 'Arızalı demo cihazlar için talep açıldı']],
      ['SSL sertifika yenileme takibi', 'troyestore.com, ERP, VPN ve e-posta sertifikalarının bitiş tarihlerini kontrol et; 30 günden az kalanları yenile.', net, null, 'Yüksek', await agent('mehmet.kaya'), null, 25,
        ['Sertifika bitiş tarihleri listelendi', '30 günden az kalanlar yenilendi', 'Yenilenen sertifika sunucuya yüklenip test edildi', 'Lisanslar sayfasındaki tarihler güncellendi']]
    ];
    for (const [idx, r] of R.entries()) {
      const vals = [r[0], r[1], r[2] ? r[2].id : null, r[3] ? r[3].id : null, r[4], r[5] ? r[5].id : null, r[6], firstRun(r[7]), r[8], r[7]];
      if (idx === 0 && old) {
        await q(pool, `UPDATE recurring_tasks SET title=$1, description=$2, category_id=$3, subcategory_id=$4, priority=$5, agent_id=$6, location=$7,
          frequency='monthly', next_run=$8, tasks=$9, day_of_month=$10 WHERE id=$11`, [...vals, old.id]);
      } else if (!(await q(pool, 'SELECT 1 FROM recurring_tasks WHERE title = $1', [r[0]])).rows.length) {
        await q(pool, `INSERT INTO recurring_tasks (title, description, category_id, subcategory_id, priority, agent_id, location, frequency, next_run, tasks, day_of_month)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'monthly',$8,$9,$10)`, vals);
      }
    }
  });
}

async function seedCanned(pool) {
  const file = path.join(__dirname, '..', 'database', 'sample-canned-responses.sql');
  if (!fs.existsSync(file)) return;
  // Eski kurulumdan kalan tekrarlar (sifre/vpn/pos) temizlenir, imza kısayolu /imza olur
  await q(pool, `DELETE FROM canned_responses o WHERE o.shortcut IN ('sifre','vpn','pos')
    AND EXISTS (SELECT 1 FROM canned_responses n WHERE n.shortcut = '/' || o.shortcut)`).catch(() => {});
  await q(pool, `UPDATE canned_responses SET shortcut = '/imza' WHERE shortcut = 'imza'`).catch(() => {});
  const has = await q(pool, `SELECT 1 FROM canned_responses WHERE title = 'Şifre Sıfırlama Talimatı'`);
  if (has.rows.length) return;
  const author = await q(pool, `SELECT id FROM users WHERE role IN ('admin','it') ORDER BY id LIMIT 1`);
  if (!author.rows[0]) return;
  const body = fs.readFileSync(file, 'utf8').split('-- Kullanım istatistiklerini')[0]
    .replace(/,\s*\n\s*1\s*\n\);/g, `,\n  ${author.rows[0].id}\n);`);
  try { await q(pool, body); } catch (e) { console.warn('Hazır yanıt örnekleri yüklenemedi:', e.message); }
  await q(pool, `DELETE FROM canned_responses o WHERE o.shortcut IN ('sifre','vpn','pos')
    AND EXISTS (SELECT 1 FROM canned_responses n WHERE n.shortcut = '/' || o.shortcut)`).catch(() => {});
  await q(pool, `UPDATE canned_responses SET shortcut = '/imza' WHERE shortcut = 'imza'`).catch(() => {});
}

async function seedAssets(pool) {
  const n = Number((await q(pool, 'SELECT COUNT(*) AS n FROM assets')).rows[0].n);
  if (n > 0) return;
  const uid = async u => ((await q(pool, 'SELECT id FROM users WHERE username = $1', [u])).rows[0] || {}).id || null;
  const rows = [
    ['TROY-MAC-001', 'MacBook Pro 14" M3', 'Laptop', 'Apple', 'MacBook Pro 14 M3', 'C02ZL7UXMD6R', 'active', 'Merkez', 'IT Destek', await uid('ayse.demir'), '2024-01-15', '2027-01-15'],
    ['TROY-MAC-002', 'MacBook Air 13" M2', 'Laptop', 'Apple', 'MacBook Air 13 M2', 'C02ZK8BXJG5H', 'active', 'Merkez', 'Muhasebe', await uid('selin.yildiz'), '2024-02-10', '2027-02-10'],
    ['TROY-POS-001', 'POS Terminali', 'POS', 'Ingenico', 'Move/5000', 'ING5K-778812', 'active', 'Kanyon', 'Mağaza Operasyonları', await uid('elif.arslan'), '2024-03-20', '2026-03-20'],
    ['TROY-BAR-001', 'Barkod Okuyucu', 'Barkod Okuyucu', 'Zebra', 'DS2208', 'ZB-22080091', 'active', 'Kanyon', 'Mağaza Operasyonları', await uid('elif.arslan'), '2024-03-20', '2026-03-20'],
    ['TROY-PRN-001', 'Fiş Yazıcısı', 'Printer', 'Epson', 'TM-T20III', 'EPT20-55120', 'active', 'Kanyon', 'Mağaza Operasyonları', await uid('elif.arslan'), '2023-08-15', '2025-08-15'],
    ['TROY-MAC-003', 'iMac 24" M3', 'Desktop', 'Apple', 'iMac 24 M3', 'C02YM9BXJH6K', 'active', 'Lojistik', 'Depo', await uid('murat.celik'), '2023-06-20', '2026-06-20'],
    ['TROY-BAR-002', 'El Terminali', 'Barkod Okuyucu', 'Zebra', 'TC21', 'ZB-TC21-3301', 'maintenance', 'Lojistik', 'Depo', await uid('murat.celik'), '2023-06-20', '2025-06-20'],
    ['TROY-MAC-004', 'MacBook Air 13" M3', 'Laptop', 'Apple', 'MacBook Air 13 M3', 'C02ZQ1MXJG7A', 'active', 'Merkez', 'İnsan Kaynakları', await uid('deniz.koc'), '2024-05-10', '2027-05-10'],
    ['TROY-NET-001', 'Ağ Anahtarı', 'Network', 'Cisco', 'Catalyst 2960-X', 'FCW2143L0QZ', 'active', 'Merkez', 'IT Destek', null, '2023-01-10', '2028-01-10']
  ];
  for (const r of rows) {
    await q(pool, `INSERT INTO assets (asset_tag, name, type, brand, model, serial_number, status, location, department, assigned_to, purchase_date, warranty_expiry)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`, r);
  }
  await q(pool, `INSERT INTO asset_history (asset_id, to_user, note, created_at)
    SELECT a.id, a.assigned_to, 'İlk zimmet kaydı', COALESCE(a.purchase_date::timestamp, a.created_at) FROM assets a
    WHERE a.assigned_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM asset_history h WHERE h.asset_id = a.id)`);
}

async function oneTimeMigrations(pool) {
  // Mevcut zimmetler için başlangıç kaydı (devir geçmişi buradan başlar)
  await once(pool, '2026-12-asset-history-init', async () => {
    await q(pool, `INSERT INTO asset_history (asset_id, to_user, note, created_at)
      SELECT id, assigned_to, 'İlk zimmet kaydı', COALESCE(purchase_date::timestamp, created_at) FROM assets WHERE assigned_to IS NOT NULL`);
  });
  // Öncelik adı: Normal → Orta
  await once(pool, '2026-12-priority-orta', async () => {
    await q(pool, `UPDATE tickets SET priority = 'Orta' WHERE priority = 'Normal'`);
    await q(pool, `UPDATE sla_policies SET priority = 'Orta', name = 'Orta Öncelik' WHERE priority = 'Normal'`);
  });
  // Acil talepler (kasa/POS) mağaza saatlerinde de çalışır: mesai saati sınırı yok
  await once(pool, '2026-12-sla-acil-7x24', async () => {
    await q(pool, `UPDATE sla_policies SET work_hours_only = FALSE WHERE priority = 'Acil'`);
  });
  // Talep sahibinin departmanını talebe yaz (departman bazlı rapor için)
  await once(pool, '2026-12-ticket-department', async () => {
    await q(pool, `UPDATE tickets t SET department = u.department, location = COALESCE(t.location, u.location)
      FROM users u WHERE t.created_by = u.id AND t.department IS NULL`);
    await q(pool, `UPDATE tickets SET category = 'Ağ/İnternet' WHERE category = 'Ağ'`);
    await q(pool, `UPDATE tickets t SET category_id = c.id FROM categories c
      WHERE t.category_id IS NULL AND c.parent_id IS NULL AND (c.name = t.category OR (t.category = 'Ağ' AND c.name = 'Ağ/İnternet'))`);
  });
  // Açık taleplere SLA hedefi ata
  await once(pool, '2026-12-sla-backfill', async () => {
    const open = await q(pool, `SELECT id FROM tickets WHERE status <> 'Çözüldü' AND due_date IS NULL`);
    for (const r of open.rows) await sla.setSLATargets(pool, r.id);
  });
}

async function bootstrap(pool, { samples = true } = {}) {
  await init(pool);
  await initExtended(pool);
  await seedExtendedData(pool);
  await schemaUpgrades(pool);
  await require('../routes/kvkk').schema(pool);
  await seedUsers(pool);
  await oneTimeMigrations(pool);
  if (samples) {
    await seedKB(pool);
    await seedExtraDocs(pool);
    await seedWorkflow(pool);
    await seedMaintenance(pool);
    await seedCanned(pool);
    await seedAssets(pool);
  }
}

module.exports = { bootstrap };
