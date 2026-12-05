const crypto = require('crypto');
const { Pool } = require('pg');
const { hashPassword } = require('./auth');

function createPool() {
  const cs = process.env.DATABASE_URL;
  if (!cs) throw new Error('DATABASE_URL tanımlı değil (.env.example dosyasına bak).');
  const local = /localhost|127\.0\.0\.1/.test(cs);
  return new Pool({ connectionString: cs, ssl: local ? false : { rejectUnauthorized: false } });
}

async function initExtended(pool) {
  // ============================================
  // AGENTS (Genişletilmiş)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS agents (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    email VARCHAR(120),
    department VARCHAR(50),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // Mevcut tabloya yeni sütunlar ekle
  try { await pool.query('ALTER TABLE agents ADD COLUMN IF NOT EXISTS email VARCHAR(120)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE agents ADD COLUMN IF NOT EXISTS department VARCHAR(50)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE agents ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE agents ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW()'); } catch (e) { /* zaten var */ }

  // ============================================
  // USERS (Genişletilmiş)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(80) NOT NULL,
    email VARCHAR(120),
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    department VARCHAR(50),
    location VARCHAR(100),
    password_hash VARCHAR(200) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(120)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS department VARCHAR(50)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS location VARCHAR(100)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW()'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE users ALTER COLUMN role TYPE VARCHAR(20)'); } catch (e) { /* tip değişmedi */ }

  // ============================================
  // CATEGORIES (Ana + Alt Kategori)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
    description TEXT,
    icon VARCHAR(30),
    sort_order INTEGER DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS category_fields (
    id SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    field_name VARCHAR(50) NOT NULL,
    field_label VARCHAR(100) NOT NULL,
    field_type VARCHAR(20) NOT NULL,
    field_options TEXT,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0
  )`);

  // ============================================
  // TICKETS (Genişletilmiş)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS tickets (
    id SERIAL PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    category VARCHAR(30),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    subcategory_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    priority VARCHAR(10) NOT NULL DEFAULT 'Orta',
    status VARCHAR(20) NOT NULL DEFAULT 'Açık',
    description TEXT NOT NULL,
    requester VARCHAR(80) NOT NULL,
    requester_email VARCHAR(120),
    requester_phone VARCHAR(20),
    department VARCHAR(50),
    location VARCHAR(100),
    assignee_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMP,
    closed_at TIMESTAMP,
    due_date TIMESTAMP,
    sla_breach_at TIMESTAMP,
    first_response_at TIMESTAMP,
    custom_fields JSONB,
    tags TEXT[],
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMP,
    deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL
  )`);

  // Mevcut tickets tablosuna yeni sütunlar
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS subcategory_id INTEGER REFERENCES categories(id) ON DELETE SET NULL'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS requester_email VARCHAR(120)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS requester_phone VARCHAR(20)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS department VARCHAR(50)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS location VARCHAR(100)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS closed_at TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS due_date TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS sla_breach_at TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS custom_fields JSONB'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS tags TEXT[]'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE tickets ALTER COLUMN status TYPE VARCHAR(20)'); } catch (e) { /* tip değişmedi */ }

  // ============================================
  // COMMENTS (Genişletilmiş)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS comments (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    author VARCHAR(80) NOT NULL,
    body TEXT NOT NULL,
    is_internal BOOLEAN NOT NULL DEFAULT FALSE,
    attachments JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP,
    is_edited BOOLEAN NOT NULL DEFAULT FALSE
  )`);

  try { await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_internal BOOLEAN NOT NULL DEFAULT FALSE'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS attachments JSONB'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT FALSE'); } catch (e) { /* zaten var */ }

  // ============================================
  // ATTACHMENTS (Dosya Yönetimi)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS attachments (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
    comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100),
    file_size INTEGER,
    storage_path VARCHAR(500) NOT NULL,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // NOTIFICATIONS (Genişletilmiş)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL DEFAULT 'info',
    title VARCHAR(200),
    text VARCHAR(500) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  try { await pool.query('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type VARCHAR(30) NOT NULL DEFAULT \'info\''); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title VARCHAR(200)'); } catch (e) { /* zaten var */ }
  try { await pool.query('ALTER TABLE notifications ALTER COLUMN text TYPE VARCHAR(500)'); } catch (e) { /* tip değişmedi */ }

  // ============================================
  // CANNED RESPONSES (Hazır Yanıtlar)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS canned_responses (
    id SERIAL PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    category VARCHAR(50),
    body TEXT NOT NULL,
    shortcut VARCHAR(20),
    usage_count INTEGER DEFAULT 0,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // KNOWLEDGE BASE (Bilgi Bankası)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS kb_articles (
    id SERIAL PRIMARY KEY,
    title VARCHAR(200) NOT NULL,
    slug VARCHAR(220) UNIQUE NOT NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    excerpt VARCHAR(300),
    tags TEXT[],
    view_count INTEGER DEFAULT 0,
    helpful_count INTEGER DEFAULT 0,
    not_helpful_count INTEGER DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS kb_ticket_relations (
    id SERIAL PRIMARY KEY,
    kb_article_id INTEGER NOT NULL REFERENCES kb_articles(id) ON DELETE CASCADE,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(kb_article_id, ticket_id)
  )`);

  // ============================================
  // SLA POLICIES
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS sla_policies (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    priority VARCHAR(10),
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    department VARCHAR(50),
    first_response_minutes INTEGER,
    resolution_minutes INTEGER,
    work_hours_only BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS sla_breaches (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    sla_policy_id INTEGER REFERENCES sla_policies(id) ON DELETE SET NULL,
    breach_type VARCHAR(30) NOT NULL,
    expected_at TIMESTAMP NOT NULL,
    actual_at TIMESTAMP,
    breach_minutes INTEGER,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // ASSETS (Varlık Yönetimi)
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS assets (
    id SERIAL PRIMARY KEY,
    asset_tag VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(50) NOT NULL,
    brand VARCHAR(50),
    model VARCHAR(100),
    serial_number VARCHAR(100) UNIQUE,
    purchase_date DATE,
    warranty_expiry DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'Aktif',
    assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
    location VARCHAR(100),
    department VARCHAR(50),
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS asset_tickets (
    id SERIAL PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // TIME TRACKING
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS time_entries (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    minutes INTEGER NOT NULL,
    description TEXT,
    billable BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // AUDIT LOGS
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL,
    entity_type VARCHAR(30) NOT NULL,
    entity_id INTEGER,
    old_value TEXT,
    new_value TEXT,
    ip_address VARCHAR(45),
    user_agent VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // INTEGRATIONS
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS integrations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE,
    type VARCHAR(30) NOT NULL,
    config JSONB NOT NULL,
    events TEXT[],
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_triggered_at TIMESTAMP,
    error_count INTEGER DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS email_tickets (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER UNIQUE NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    message_id VARCHAR(255) UNIQUE NOT NULL,
    thread_id VARCHAR(255),
    from_email VARCHAR(120) NOT NULL,
    to_email VARCHAR(120),
    subject VARCHAR(200),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // REPORTING
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS saved_reports (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    type VARCHAR(30) NOT NULL,
    filters JSONB,
    schedule VARCHAR(20),
    recipients TEXT[],
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS satisfaction_surveys (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER UNIQUE NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    rating INTEGER CHECK (rating >= 1 AND rating <= 5),
    feedback TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // WORKFLOW
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS workflow_rules (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    trigger_event VARCHAR(50) NOT NULL,
    conditions JSONB,
    actions JSONB,
    priority INTEGER DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // LOCATIONS & DEPARTMENTS
  // ============================================
  await pool.query(`CREATE TABLE IF NOT EXISTS locations (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    code VARCHAR(20) UNIQUE,
    type VARCHAR(30),
    address TEXT,
    city VARCHAR(50),
    phone VARCHAR(20),
    manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS departments (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    code VARCHAR(20) UNIQUE,
    manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    sla_policy_id INTEGER REFERENCES sla_policies(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  // ============================================
  // INDEXES
  // ============================================
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_priority ON tickets(priority)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_assignee ON tickets(assignee_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_created_by ON tickets(created_by)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON tickets(created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_category ON tickets(category_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_tickets_deleted ON tickets(is_deleted)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_comments_ticket ON comments(ticket_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_comments_internal ON comments(is_internal)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_attachments_ticket ON attachments(ticket_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_ticket ON audit_logs(ticket_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_kb_articles_published ON kb_articles(is_published)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_kb_articles_slug ON kb_articles(slug)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_assets_assigned ON assets(assigned_to)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_time_entries_ticket ON time_entries(ticket_id)');

  console.log('✓ Genişletilmiş veritabanı şeması hazır');
}

async function seedExtendedData(pool) {
  // Kategorileri ekle
  const catCount = await pool.query('SELECT COUNT(*) AS n FROM categories');
  if (Number(catCount.rows[0].n) === 0) {
    // Ana kategoriler
    const hardware = await pool.query(`INSERT INTO categories (name, description, icon, sort_order)
      VALUES ('Donanım', 'Bilgisayar, yazıcı, POS ve diğer fiziksel ekipmanlar', '🖥️', 1) RETURNING id`);
    const software = await pool.query(`INSERT INTO categories (name, description, icon, sort_order)
      VALUES ('Yazılım', 'ERP, muhasebe yazılımları ve uygulamalar', '💻', 2) RETURNING id`);
    const network = await pool.query(`INSERT INTO categories (name, description, icon, sort_order)
      VALUES ('Ağ/İnternet', 'Wi-Fi, VPN, internet bağlantı sorunları', '🌐', 3) RETURNING id`);
    const account = await pool.query(`INSERT INTO categories (name, description, icon, sort_order)
      VALUES ('Hesap/Yetki', 'Kullanıcı hesapları, şifreler, erişim yetkileri', '🔐', 4) RETURNING id`);
    const ecommerce = await pool.query(`INSERT INTO categories (name, description, icon, sort_order)
      VALUES ('E-Ticaret', 'T-Soft, ürün aktarımı, online satış', '🛒', 5) RETURNING id`);

    // Alt kategoriler - Donanım
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Yazıcı', hardware.rows[0].id, 1]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['POS Cihazı', hardware.rows[0].id, 2]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Bilgisayar', hardware.rows[0].id, 3]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Monitör', hardware.rows[0].id, 4]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Klavye/Mouse', hardware.rows[0].id, 5]);

    // Alt kategoriler - Yazılım
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['ERP Sistemi', software.rows[0].id, 1]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['FaturaTurka', software.rows[0].id, 2]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['E-posta', software.rows[0].id, 3]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Ofis Yazılımları', software.rows[0].id, 4]);

    // Alt kategoriler - E-Ticaret
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['T-Soft Entegrasyonu', ecommerce.rows[0].id, 1]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Ürün Aktarımı', ecommerce.rows[0].id, 2]);
    await pool.query('INSERT INTO categories (name, parent_id, sort_order) VALUES ($1, $2, $3)', ['Stok Senkronizasyonu', ecommerce.rows[0].id, 3]);

    console.log('✓ Kategoriler oluşturuldu');
  }

  // SLA Politikalarını ekle
  const slaCount = await pool.query('SELECT COUNT(*) AS n FROM sla_policies');
  if (Number(slaCount.rows[0].n) === 0) {
    await pool.query(`INSERT INTO sla_policies (name, description, priority, first_response_minutes, resolution_minutes)
      VALUES ('Acil Destek', 'Kritik sistemlerde iş durması (kasa/POS)', 'Acil', 15, 120)`);
    await pool.query(`INSERT INTO sla_policies (name, description, priority, first_response_minutes, resolution_minutes)
      VALUES ('Yüksek Öncelik', 'İş akışını etkileyen sorunlar', 'Yüksek', 30, 480)`);
    await pool.query(`INSERT INTO sla_policies (name, description, priority, first_response_minutes, resolution_minutes)
      VALUES ('Orta Öncelik', 'Standart destek talepleri', 'Orta', 120, 1440)`);
    await pool.query(`INSERT INTO sla_policies (name, description, priority, first_response_minutes, resolution_minutes)
      VALUES ('Düşük Öncelik', 'Acil olmayan talepler', 'Düşük', 480, 2880)`);
    console.log('✓ SLA politikaları oluşturuldu');
  }

  // Hazır yanıtlar ekle
  const cannedCount = await pool.query('SELECT COUNT(*) AS n FROM canned_responses');
  if (Number(cannedCount.rows[0].n) === 0) {
    await pool.query(`INSERT INTO canned_responses (title, category, body, shortcut) VALUES
      ('Şifre Sıfırlama', 'Hesap', 'Şifreniz sıfırlanmıştır. Yeni şifreniz e-posta adresinize gönderilmiştir. İlk girişte şifrenizi değiştirmenizi öneririz.', 'sifre'),
      ('VPN Kurulum', 'Ağ', 'VPN bağlantısı için şu adımları takip edin:\n1. VPN yazılımını indirin\n2. Kullanıcı adı ve şifrenizle giriş yapın\n3. Bağlan butonuna tıklayın\n\nSorun devam ederse IT destek ekibiyle iletişime geçin.', 'vpn'),
      ('E-posta İmza Kurulumu', 'E-posta', 'E-posta imzanızı kurmak için:\n1. E-posta ayarlarına gidin\n2. İmza sekmesini açın\n3. Şablonu kopyalayıp yapıştırın\n4. Kaydet butonuna tıklayın', 'imza'),
      ('POS Yeniden Başlatma', 'Donanım', 'POS cihazınızı yeniden başlatmak için:\n1. Çıkış butonuna basın\n2. Cihazı kapatın (güç düğmesi 3 saniye basılı)\n3. 10 saniye bekleyin\n4. Tekrar açın ve giriş yapın', 'pos')
    `);
    console.log('✓ Hazır yanıtlar eklendi');
  }

  // Lokasyonlar ekle
  const locCount = await pool.query('SELECT COUNT(*) AS n FROM locations');
  if (Number(locCount.rows[0].n) === 0) {
    await pool.query(`INSERT INTO locations (name, code, type, city) VALUES
      ('Merkez Ofis', 'MRK', 'Office', 'İstanbul'),
      ('Kadıköy Mağaza', 'KDK01', 'Store', 'İstanbul'),
      ('Beylikdüzü Mağaza', 'BEY01', 'Store', 'İstanbul'),
      ('Ana Depo', 'DEP01', 'Warehouse', 'İstanbul')
    `);
    console.log('✓ Lokasyonlar eklendi');
  }

  // Departmanlar ekle
  const deptCount = await pool.query('SELECT COUNT(*) AS n FROM departments');
  if (Number(deptCount.rows[0].n) === 0) {
    await pool.query(`INSERT INTO departments (name, code) VALUES
      ('IT Destek', 'IT'),
      ('Muhasebe', 'MUH'),
      ('İnsan Kaynakları', 'IK'),
      ('Depo', 'DEPO'),
      ('Satış', 'SATIS'),
      ('Mağaza Operasyonları', 'MOP')
    `);
    console.log('✓ Departmanlar eklendi');
  }
}

module.exports = { createPool, initExtended, seedExtendedData };
