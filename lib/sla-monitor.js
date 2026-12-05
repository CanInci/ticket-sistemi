// SLA izleyici: yanıt/çözüm süresi aşılan veya dolmak üzere olan talepler için
// IT ekibine, birim yöneticilerine ve sistem yöneticilerine otomatik uyarı gönderir.
// Her uyarı talep başına bir kez gönderilir (sla_breaches tablosu ile tekilleştirilir).
const webhooks = require('./webhooks');

const code = id => 'TM-' + String(id).padStart(4, '0');

async function alreadyRecorded(pool, ticketId, type) {
  const r = await pool.query('SELECT 1 FROM sla_breaches WHERE ticket_id = $1 AND breach_type = $2 LIMIT 1', [ticketId, type]);
  return r.rows.length > 0;
}

async function record(pool, t, type, expectedAt) {
  const policy = await pool.query(
    'SELECT id FROM sla_policies WHERE priority = $1 AND is_active = TRUE ORDER BY id LIMIT 1', [t.priority]);
  const late = Math.max(0, Math.floor((Date.now() - new Date(expectedAt)) / 60000));
  await pool.query(
    `INSERT INTO sla_breaches (ticket_id, sla_policy_id, breach_type, expected_at, actual_at, breach_minutes)
     VALUES ($1,$2,$3,$4,NOW(),$5)`,
    [t.id, policy.rows[0] ? policy.rows[0].id : null, type, expectedAt, type.endsWith('_warning') ? null : late]);
}

async function alertStaff(pool, t, text) {
  const staff = await pool.query(
    `SELECT id FROM users WHERE COALESCE(is_active, TRUE) AND (role IN ('admin','it')
       OR (role = 'manager' AND (department IS NULL OR department = $1)))`, [t.department || null]);
  for (const u of staff.rows) {
    await pool.query(
      `INSERT INTO notifications (user_id, ticket_id, text, type) VALUES ($1,$2,$3,'sla')`,
      [u.id, t.id, text.slice(0, 200)]);
  }
  require('./push').sendToUsers(pool, staff.rows.map(u => u.id), { title: 'SLA uyarısı', body: text, url: '/tickets/' + t.id }).catch(() => {});
}

async function checkOnce(pool) {
  const rows = (await pool.query(
    `SELECT id, title, description, priority, status, category, requester, department, created_at,
            first_response_at, first_response_due, due_date
     FROM tickets
     WHERE status <> 'Çözüldü' AND (first_response_due IS NOT NULL OR due_date IS NOT NULL)`)).rows;
  const now = Date.now();
  let sent = 0;
  for (const t of rows) {
    // 1) İlk yanıt süresi aşıldı (örn. Acil: 15 dk içinde IT yanıt vermedi)
    if (!t.first_response_at && t.first_response_due && new Date(t.first_response_due) < now
        && !(await alreadyRecorded(pool, t.id, 'first_response'))) {
      await record(pool, t, 'first_response', t.first_response_due);
      await alertStaff(pool, t, `🚨 SLA: ${code(t.id)} (${t.priority}) ilk yanıt süresi aşıldı · ${t.title}`);
      webhooks.triggerIntegrations(pool, t, 'sla_breach').catch(() => {});
      sent++;
    }
    if (!t.due_date) continue;
    const due = new Date(t.due_date), created = new Date(t.created_at);
    // 2) Çözüm süresi aşıldı
    if (due < now) {
      if (!(await alreadyRecorded(pool, t.id, 'resolution'))) {
        await record(pool, t, 'resolution', t.due_date);
        await alertStaff(pool, t, `🚨 SLA: ${code(t.id)} (${t.priority}) çözüm süresi aşıldı · ${t.title}`);
        webhooks.triggerIntegrations(pool, t, 'sla_breach').catch(() => {});
        sent++;
      }
    // 3) Sürenin %80'i doldu → erken uyarı
    } else if ((now - created) / (due - created) >= 0.8 && !(await alreadyRecorded(pool, t.id, 'resolution_warning'))) {
      await record(pool, t, 'resolution_warning', t.due_date);
      const left = Math.max(1, Math.round((due - now) / 60000));
      await alertStaff(pool, t, `⏰ SLA: ${code(t.id)} için ${left} dk kaldı · ${t.title}`);
      webhooks.triggerIntegrations(pool, t, 'sla_warning').catch(() => {});
      sent++;
    }
  }
  return sent;
}

// Render ücretsiz planda uygulama boştayken uyuyabilir; bu yüzden zamanlayıcıya ek olarak
// sayfa isteklerinde de (en fazla dakikada bir) kontrol tetiklenir.
let last = 0, running = false;
function maybeCheck(pool, minGapMs = 60000) {
  if (running || Date.now() - last < minGapMs) return;
  running = true; last = Date.now();
  checkOnce(pool)
    .then(() => require('../routes/service').runJobs(pool)) // otomatik kapanma + günlük özet
    .then(() => require('../routes/operations').runJobs(pool)) // garanti/lisans uyarısı + gece yedeği
    .then(() => require('../routes/remote-incidents').runJobs(pool)) // planlı bakım görevleri
    .then(() => require('../routes/kvkk').runJobs(pool)) // KVKK saklama süresi
    .catch(err => console.error('Zamanlanmış iş hatası:', err.message))
    .then(() => { running = false; });
}

function start(pool, intervalMs = 60000) {
  maybeCheck(pool, 0);
  const timer = setInterval(() => maybeCheck(pool, 0), intervalMs);
  timer.unref();
  return timer;
}

module.exports = { checkOnce, maybeCheck, start };
