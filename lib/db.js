const crypto = require('crypto');
const { Pool } = require('pg');
const { hashPassword } = require('./auth');

function createPool() {
  const cs = process.env.DATABASE_URL;
  if (!cs) throw new Error('DATABASE_URL tanımlı değil (.env.example dosyasına bak).');
  const local = /localhost|127\.0\.0\.1/.test(cs);
  return new Pool({ connectionString: cs, ssl: local ? false : { rejectUnauthorized: false } });
}

async function init(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS agents (
    id SERIAL PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(80) NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'user',
    password_hash VARCHAR(200) NOT NULL
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS tickets (
    id SERIAL PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    category VARCHAR(30) NOT NULL,
    priority VARCHAR(10) NOT NULL DEFAULT 'Orta',
    status VARCHAR(15) NOT NULL DEFAULT 'Açık',
    description TEXT NOT NULL,
    requester VARCHAR(80) NOT NULL,
    assignee_id INTEGER REFERENCES agents(id) ON DELETE SET NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMP
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS comments (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    author VARCHAR(80) NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
    text VARCHAR(200) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  )`);
  // Eski kurulumlar için sütun eklemeleri (yeni kurulumda zaten vardır)
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP'); } catch (e) { /* var */ }
  try { await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL'); } catch (e) { /* var */ }
  try { await pool.query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES users(id) ON DELETE SET NULL'); } catch (e) { /* sütun zaten var */ }

  const agents = await pool.query('SELECT COUNT(*) AS n FROM agents');
  if (Number(agents.rows[0].n) === 0) {
    for (const n of ['Ayşe Demir', 'Mehmet Kaya', 'Zeynep Aydın']) {
      await pool.query('INSERT INTO agents (name) VALUES ($1)', [n]);
    }
  }
  const users = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (Number(users.rows[0].n) === 0) {
    const gen = () => crypto.randomBytes(6).toString('base64url');
    const itPw = process.env.IT_PASSWORD || gen();
    const userPw = process.env.USER_PASSWORD || gen();
    const seedUsers = [
      ['it', 'IT Destek', 'it', itPw],
      ['depo', 'Depo Birimi', 'user', userPw],
      ['muhasebe', 'Muhasebe Birimi', 'user', userPw],
      ['ik', 'İK Birimi', 'user', userPw]
    ];
    for (const [u, n, r, pw] of seedUsers) {
      await pool.query('INSERT INTO users (username, full_name, role, password_hash) VALUES ($1,$2,$3,$4)', [u, n, r, hashPassword(pw)]);
    }
    if (!process.env.IT_PASSWORD || !process.env.USER_PASSWORD) {
      console.log('Parola ortam değişkenleri tanımlı değil, geçici parolalar üretildi:');
      if (!process.env.IT_PASSWORD) console.log('  it ->', itPw);
      if (!process.env.USER_PASSWORD) console.log('  depo / muhasebe / ik ->', userPw);
    }
  }

  const tickets = await pool.query('SELECT COUNT(*) AS n FROM tickets');
  if (Number(tickets.rows[0].n) === 0) {
    const uid = async name => (await pool.query('SELECT id FROM users WHERE username = $1', [name])).rows[0].id;
    const depo = await uid('depo'), muh = await uid('muhasebe'), ik = await uid('ik');
    const ago = h => new Date(Date.now() - h * 3600 * 1000);
    // [konu, kategori, öncelik, durum, açıklama, talep sahibi, sorumlu, oluşturan, kaç saat önce açıldı, kaç saat önce çözüldü]
    const seed = [
      ['Depo bilgisayarı açılmıyor', 'Donanım', 'Yüksek', 'Açık', 'Depo girişindeki bilgisayar güç düğmesine basılınca hiçbir tepki vermiyor. Sevkiyat kayıtları girilemiyor.', 'Depo Birimi', 1, depo, 5, null],
      ['VPN bağlantısı sürekli kopuyor', 'Ağ/İnternet', 'Orta', 'İşlemde', 'Evden çalışırken VPN yaklaşık 10 dakikada bir bağlantıyı kaybediyor.', 'Muhasebe Birimi', 2, muh, 26, null],
      ['Yeni personel için e-posta hesabı', 'Hesap/Yetki', 'Orta', 'Açık', 'Pazartesi başlayacak muhasebe personeli için e-posta ve ERP erişimi açılması gerekiyor.', 'İK Birimi', null, ik, 30, null],
      ['Yazıcı toner uyarısı', 'Donanım', 'Düşük', 'Çözüldü', '2. kat ortak yazıcı toner değişimi istiyor.', 'Depo Birimi', 3, depo, 74, 60],
      ['ERP raporlama ekranı hata veriyor', 'Yazılım', 'Acil', 'İşlemde', 'Aylık satış raporu alınırken "zaman aşımı" hatası çıkıyor. Ay sonu kapanışı etkileniyor.', 'Muhasebe Birimi', 1, muh, 52, null],
      ['Ofis Wi-Fi şifresi çalışmıyor', 'Ağ/İnternet', 'Düşük', 'Çözüldü', 'Misafir ağı şifresi güncellenmiş, yeni şifre bilinmiyor.', 'İK Birimi', 2, ik, 100, 96]
    ];
    for (const t of seed) {
      const created = ago(t[8]);
      await pool.query(
        `INSERT INTO tickets (title, category, priority, status, description, requester, assignee_id, created_by, created_at, updated_at, resolved_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10)`,
        [t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], created, t[9] == null ? null : ago(t[9])]);
    }
  }
}

module.exports = { createPool, init };
