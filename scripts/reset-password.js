// Kullanım: npm run reset-password -- <kullanici_adi> <yeni_parola>
try { require('dotenv').config(); } catch (e) { /* opsiyonel */ }
const { createPool } = require('../lib/db');
const { hashPassword } = require('../lib/auth');
(async () => {
  const [username, password] = process.argv.slice(2);
  if (!username || !password || password.length < 6) {
    console.log('Kullanım: npm run reset-password -- <kullanici_adi> <yeni_parola (en az 6 karakter)>');
    process.exit(1);
  }
  const pool = createPool();
  const r = await pool.query('UPDATE users SET password_hash = $1, is_active = TRUE WHERE username = $2 RETURNING username, role',
    [hashPassword(password), username.toLowerCase()]);
  console.log(r.rows[0] ? `✅ ${r.rows[0].username} (${r.rows[0].role}) parolası güncellendi.` : '❌ Kullanıcı bulunamadı.');
  if (!r.rows[0]) console.log('Mevcut kullanıcılar:', (await pool.query('SELECT username FROM users ORDER BY id')).rows.map(x => x.username).join(', '));
  await pool.end();
})().catch(e => { console.error('Hata:', e.message); process.exit(1); });
