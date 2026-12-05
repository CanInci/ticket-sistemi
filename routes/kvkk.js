// KVKK (6698 sayılı Kişisel Verilerin Korunması Kanunu) özellikleri:
//  - Aydınlatma metni (/kvkk, giriş gerektirmez) ve ilk girişte bilgilendirme bandı
//  - Kişinin kendi verilerini indirmesi (KVKK md. 11 — bilgi talep etme hakkı)
//  - Saklama süresi: süresi dolan kapalı taleplerde kişisel veriler anonimleştirilir, IP kayıtları silinir
//  - Ayrılan çalışanın kişisel verilerinin anonimleştirilmesi (silme / unutulma talebi)
const crypto = require('crypto');
const { hashPassword } = require('../lib/auth');
const audit = require('../lib/audit');

const DEFAULTS = { retention_months: 24, log_months: 12, auto: 'on', contact: '', controller: 'Troy (Arti Bilgisayar)' };
const PLACEHOLDER = '[Saklama süresi dolduğu için kişisel veriler anonimleştirildi]';

async function getSettings(pool) {
  const r = await pool.query(`SELECT key, value FROM app_state WHERE key LIKE 'kvkk_%'`).catch(() => ({ rows: [] }));
  const s = { ...DEFAULTS };
  for (const row of r.rows) s[row.key.slice(5)] = row.value;
  s.retention_months = Math.max(1, Number(s.retention_months) || DEFAULTS.retention_months);
  s.log_months = Math.max(1, Number(s.log_months) || DEFAULTS.log_months);
  return s;
}
async function saveSetting(pool, key, value) {
  await pool.query(`INSERT INTO app_state (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, ['kvkk_' + key, String(value)]);
}

// Süresi dolan kapalı talepler: kaç tane var? (önizleme)
async function preview(pool, s) {
  const [t, l, n] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS n FROM tickets WHERE status = 'Çözüldü' AND anonymized_at IS NULL
      AND COALESCE(closed_at, resolved_at, updated_at) < NOW() - make_interval(months => $1)`, [s.retention_months]),
    pool.query(`SELECT COUNT(*)::int AS n FROM audit_logs WHERE (ip_address IS NOT NULL OR user_agent IS NOT NULL)
      AND created_at < NOW() - make_interval(months => $1)`, [s.log_months]),
    pool.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE created_at < NOW() - make_interval(months => $1)`, [s.log_months])
  ]);
  return { tickets: t.rows[0].n, logs: l.rows[0].n, notifications: n.rows[0].n };
}

// Saklama süresi uygulaması. İstatistik için kategori, öncelik, tarih ve puan kalır; kişiyi tanımlayan her şey gider.
async function applyRetention(pool, s) {
  s = s || await getSettings(pool);
  const ids = (await pool.query(`SELECT id FROM tickets WHERE status = 'Çözüldü' AND anonymized_at IS NULL
    AND COALESCE(closed_at, resolved_at, updated_at) < NOW() - make_interval(months => $1)`, [s.retention_months])).rows.map(r => r.id);
  if (ids.length) {
    await pool.query(`DELETE FROM attachments WHERE ticket_id = ANY($1) OR comment_id IN (SELECT id FROM comments WHERE ticket_id = ANY($1))`, [ids]);
    await pool.query(`DELETE FROM comments WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`UPDATE satisfaction_surveys SET feedback = NULL WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`UPDATE time_entries SET description = NULL WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`UPDATE remote_sessions SET remote_id = NULL WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`UPDATE audit_logs SET old_value = NULL, new_value = NULL, ip_address = NULL, user_agent = NULL WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`DELETE FROM notifications WHERE ticket_id = ANY($1)`, [ids]);
    await pool.query(`UPDATE tickets SET requester = 'Anonim', requester_email = NULL, requester_phone = NULL, remote_id = NULL,
      created_by = NULL, description = $2, custom_fields = NULL, anonymized_at = NOW() WHERE id = ANY($1)`, [ids, PLACEHOLDER]);
  }
  const logs = await pool.query(`UPDATE audit_logs SET ip_address = NULL, user_agent = NULL
    WHERE (ip_address IS NOT NULL OR user_agent IS NOT NULL) AND created_at < NOW() - make_interval(months => $1)`, [s.log_months]);
  const notes = await pool.query(`DELETE FROM notifications WHERE created_at < NOW() - make_interval(months => $1)`, [s.log_months]);
  await saveSetting(pool, 'last_run', new Date().toISOString());
  return { tickets: ids.length, logs: logs.rowCount, notifications: notes.rowCount };
}

// Ayrılan çalışan: hesabı pasif olmalı, üzerinde zimmet kalmamalı
async function anonymizeUser(pool, userId, actor) {
  const u = (await pool.query('SELECT * FROM users WHERE id = $1', [userId])).rows[0];
  if (!u) return { error: 'Kullanıcı bulunamadı' };
  if (u.anonymized_at) return { error: 'Bu kullanıcı zaten anonimleştirilmiş' };
  if (u.is_active) return { error: 'Önce hesabı pasif yapın (Kullanıcılar sekmesi)' };
  if (actor && actor.id === u.id) return { error: 'Kendi hesabınızı anonimleştiremezsiniz' };
  const assets = (await pool.query('SELECT asset_tag FROM assets WHERE assigned_to = $1', [u.id])).rows;
  if (assets.length) return { error: 'Üzerinde zimmetli cihaz var, önce iade alın: ' + assets.map(a => a.asset_tag).join(', ') };
  const alias = `Eski çalışan #${u.id}`;
  await pool.query(`UPDATE tickets SET requester = $1, requester_email = NULL, requester_phone = NULL, remote_id = NULL
    WHERE created_by = $2 OR requester = $3`, [alias, u.id, u.full_name]);
  await pool.query('UPDATE comments SET author = $1 WHERE user_id = $2 OR author = $3', [alias, u.id, u.full_name]);
  await pool.query('UPDATE agents SET name = $1, email = NULL, is_active = FALSE WHERE user_id = $2', [alias, u.id]).catch(() => {});
  await pool.query('UPDATE audit_logs SET ip_address = NULL, user_agent = NULL WHERE user_id = $1', [u.id]);
  for (const sql of ['DELETE FROM notifications WHERE user_id = $1', 'DELETE FROM push_subscriptions WHERE user_id = $1',
    'DELETE FROM saved_searches WHERE user_id = $1', 'DELETE FROM license_assignments WHERE user_id = $1']) {
    await pool.query(sql, [u.id]).catch(() => {});
  }
  await pool.query(`UPDATE users SET full_name = $1, username = $2, email = NULL, phone = NULL, title = NULL, remote_id = NULL,
    ms_oid = NULL, totp_secret = NULL, totp_enabled = FALSE, password_hash = $3, anonymized_at = NOW() WHERE id = $4`,
  [alias, 'anonim-' + u.id, hashPassword(crypto.randomBytes(24).toString('hex')), u.id]);
  return { ok: true, alias };
}

// Kişinin kendi verileri (JSON)
async function exportUser(pool, user) {
  const q = (sql, p) => pool.query(sql, p).then(r => r.rows).catch(() => []);
  const profile = (await q(`SELECT id, username, full_name, title, email, phone, role, department, location, remote_id, lang,
    last_login, created_at, totp_enabled, kvkk_ack_at FROM users WHERE id = $1`, [user.id]))[0];
  const tickets = await q(`SELECT id, title, category, priority, status, description, location, remote_id, created_at, resolved_at, closed_at
    FROM tickets WHERE (created_by = $1 OR requester = $2) AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY id`, [user.id, user.full_name]);
  const ids = tickets.map(t => t.id);
  return {
    olusturulma: new Date().toISOString(),
    aciklama: 'KVKK md. 11 kapsamında Ticket Sistemi\'nde hakkınızda tutulan kişisel veriler.',
    profil: profile,
    talepler: tickets,
    mesajlar: await q(`SELECT ticket_id, body, is_internal, created_at FROM comments WHERE user_id = $1 AND COALESCE(is_internal, FALSE) = FALSE ORDER BY id`, [user.id]),
    ekler: await q(`SELECT ticket_id, original_name, mime_type, file_size, created_at FROM attachments WHERE uploaded_by = $1 ORDER BY id`, [user.id]),
    degerlendirmeler: ids.length ? await q('SELECT ticket_id, rating, reason, feedback, created_at FROM satisfaction_surveys WHERE ticket_id = ANY($1)', [ids]) : [],
    zimmetli_cihazlar: await q('SELECT asset_tag, name, type, brand, model, serial_number, location FROM assets WHERE assigned_to = $1', [user.id]),
    lisanslar: await q(`SELECT l.name, l.vendor, l.expires_at FROM license_assignments la JOIN licenses l ON l.id = la.license_id WHERE la.user_id = $1`, [user.id]),
    bildirimler: await q('SELECT ticket_id, text, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 500', [user.id]),
    islem_kayitlari: await q('SELECT action, ticket_id, ip_address, created_at FROM audit_logs WHERE user_id = $1 ORDER BY id DESC LIMIT 200', [user.id])
  };
}

async function schema(pool) {
  const q = sql => pool.query(sql).catch(e => console.warn('KVKK şema:', e.message));
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS kvkk_ack_at TIMESTAMP`);
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMP`);
  await q(`ALTER TABLE tickets ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMP`);
}

// Giriş gerektirmeyen sayfa: aydınlatma metni
function publicRoutes(app, { pool, wrap }) {
  app.get('/kvkk', wrap(async (req, res) => {
    res.render('kvkk', { s: await getSettings(pool), title: 'KVKK Aydınlatma Metni' });
  }));
}

function routes(app, ctx) {
  const { pool, wrap, requireAdmin, MESSAGES } = ctx;
  Object.assign(MESSAGES, { kvkk: 'Teşekkürler, bilgilendirme kaydedildi.' });
  const auditLog = (req, action, value) => audit.createAuditLog(pool, {
    ticket_id: null, user_id: req.user.id, action, entity_type: 'kvkk', entity_id: null, old_value: null, new_value: value
  }, req).catch(() => {});

  app.post('/kvkk/ack', wrap(async (req, res) => {
    await pool.query('UPDATE users SET kvkk_ack_at = NOW() WHERE id = $1 AND kvkk_ack_at IS NULL', [req.user.id]);
    if (req.get('X-Requested-With') === 'fetch') return res.json({ ok: true });
    let back = '/';
    try { const u = new URL(req.get('referer') || '/', 'http://x'); back = u.pathname + u.search; } catch (e) { /* yok say */ }
    res.redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
  }));

  app.get('/profile/my-data', wrap(async (req, res) => {
    const data = await exportUser(pool, req.user);
    auditLog(req, 'KVKK veri indirme', req.user.username);
    res.setHeader('Content-Disposition', `attachment; filename="kisisel-verilerim-${req.user.username}.json"`);
    res.type('application/json').send(JSON.stringify(data, null, 2));
  }));

  app.get('/api/kvkk', requireAdmin, wrap(async (req, res) => {
    const s = await getSettings(pool);
    const former = (await pool.query(`SELECT id, username, full_name, department, last_login,
      (SELECT COUNT(*)::int FROM assets a WHERE a.assigned_to = u.id) AS assets
      FROM users u WHERE NOT u.is_active AND u.anonymized_at IS NULL ORDER BY full_name`)).rows;
    const acks = (await pool.query(`SELECT COUNT(*) FILTER (WHERE kvkk_ack_at IS NOT NULL)::int AS ack, COUNT(*)::int AS total
      FROM users WHERE is_active AND anonymized_at IS NULL`)).rows[0];
    const anon = (await pool.query(`SELECT (SELECT COUNT(*)::int FROM tickets WHERE anonymized_at IS NOT NULL) AS tickets,
      (SELECT COUNT(*)::int FROM users WHERE anonymized_at IS NOT NULL) AS users`)).rows[0];
    res.json({ settings: s, preview: await preview(pool, s), former, acks, anonymized: anon });
  }));
  app.post('/api/kvkk/settings', requireAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    const rm = Number(b.retention_months), lm = Number(b.log_months);
    if (!(rm >= 1 && rm <= 120) || !(lm >= 1 && lm <= 120)) return res.status(400).json({ error: 'Süreler 1–120 ay arasında olmalı' });
    await saveSetting(pool, 'retention_months', rm);
    await saveSetting(pool, 'log_months', lm);
    await saveSetting(pool, 'auto', b.auto === false || b.auto === 'off' ? 'off' : 'on');
    await saveSetting(pool, 'contact', String(b.contact || '').trim().slice(0, 120));
    await saveSetting(pool, 'controller', String(b.controller || DEFAULTS.controller).trim().slice(0, 120));
    auditLog(req, 'KVKK ayarları', `talep ${rm} ay · kayıt ${lm} ay`);
    res.json({ ok: true });
  }));
  app.post('/api/kvkk/run', requireAdmin, wrap(async (req, res) => {
    const r = await applyRetention(pool);
    auditLog(req, 'KVKK saklama süresi uygulandı', `${r.tickets} talep · ${r.logs} kayıt · ${r.notifications} bildirim`);
    res.json(r);
  }));
  app.post('/api/kvkk/users/:id/anonymize', requireAdmin, wrap(async (req, res) => {
    const r = await anonymizeUser(pool, Number(req.params.id), req.user);
    if (r.error) return res.status(400).json(r);
    auditLog(req, 'KVKK kullanıcı anonimleştirildi', r.alias);
    res.json(r);
  }));
}

// Günlük iş: otomatik saklama süresi (günde bir kez)
let lastRun = 0;
async function runJobs(pool) {
  if (Date.now() - lastRun < 6 * 3600 * 1000) return;
  lastRun = Date.now();
  const s = await getSettings(pool);
  if (s.auto === 'off') return;
  if (s.last_run && Date.now() - new Date(s.last_run).getTime() < 20 * 3600 * 1000) return;
  await applyRetention(pool, s).catch(e => console.warn('KVKK saklama işi:', e.message));
}

module.exports = { schema, publicRoutes, routes, runJobs, applyRetention, anonymizeUser, exportUser, getSettings };
