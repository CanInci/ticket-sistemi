// Operasyon özellikleri:
//  QR etiket + QR ile talep · PWA / anlık bildirim · talep şablonları + kontrol listesi · otomatik atama
//  Kanban panosu · nöbet · uzman performans raporu · garanti/lisans takibi · onay akışı · yedekleme
const zlib = require('zlib');
const QRCode = require('qrcode');
const sla = require('../lib/sla');
const push = require('../lib/push');

const code = id => 'TM-' + String(id).padStart(4, '0');
const WORK = () => require('../app').workStatus();

// ------------------------------------------------------------------
// Otomatik atama: kural (kategori → uzman), iş yükü veya sırayla
// ------------------------------------------------------------------
async function getState(pool, key, def = null) {
  const r = await pool.query('SELECT value FROM app_state WHERE key = $1', [key]);
  return r.rows[0] ? r.rows[0].value : def;
}
async function setState(pool, key, value) {
  await pool.query('INSERT INTO app_state (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
}
const activeAgentsSql = `SELECT a.id, a.name, a.user_id FROM agents a JOIN users u ON u.id = a.user_id
  WHERE COALESCE(a.is_active, TRUE) AND COALESCE(u.is_active, TRUE) AND u.role IN ('it','admin')`;

async function pickAgent(pool, t) {
  const mode = await getState(pool, 'assign_mode', 'rule');
  if (mode === 'off') return null;
  if (mode === 'rule') {
    const r = await pool.query(
      `SELECT a.id, a.name, a.user_id FROM assignment_rules ar JOIN agents a ON a.id = ar.agent_id
       WHERE ar.category_id = ANY($1::int[]) AND COALESCE(a.is_active, TRUE)
       ORDER BY (ar.category_id = $2) DESC LIMIT 1`, [[t.subcategory_id, t.category_id].filter(Boolean), t.subcategory_id || 0]);
    if (r.rows[0]) return r.rows[0];
  }
  // Sistem yöneticisi otomatik dağıtıma girmez; sadece destek uzmanları
  const its = (await pool.query(activeAgentsSql + ` AND u.role = 'it' ORDER BY a.id`)).rows;
  if (!its.length) return null;
  if (mode === 'round_robin') {
    const last = Number(await getState(pool, 'rr_last', '0'));
    const next = its.find(a => a.id > last) || its[0];
    await setState(pool, 'rr_last', String(next.id));
    return next;
  }
  // iş yükü: en az açık talebi olan uzman (kural bulunamazsa da bu kullanılır)
  const load = (await pool.query(`SELECT assignee_id, COUNT(*)::int AS n FROM tickets WHERE status <> 'Çözüldü' AND assignee_id IS NOT NULL GROUP BY assignee_id`)).rows;
  const n = id => (load.find(l => l.assignee_id === id) || { n: 0 }).n;
  return its.slice().sort((a, b) => n(a.id) - n(b.id) || a.id - b.id)[0];
}

// ------------------------------------------------------------------
// Nöbet: bu haftanın nöbetçisi (hafta Pazartesi başlar, Türkiye saati)
// ------------------------------------------------------------------
async function currentOncall(pool) {
  const r = await pool.query(`SELECT u.id, u.full_name, u.phone FROM oncall_schedule o JOIN users u ON u.id = o.user_id
    WHERE o.week_start = date_trunc('week', NOW() AT TIME ZONE 'Europe/Istanbul')::date`);
  return r.rows[0] || null;
}

// ------------------------------------------------------------------
// Yeni talep oluşunca çalışan akış: şablon görevleri, onay, otomatik atama, nöbet
// ------------------------------------------------------------------
async function afterCreate(ctx, req, t, { templateId } = {}) {
  const { pool, note, log, notify } = ctx;
  let tpl = null;
  if (templateId) {
    tpl = (await pool.query('SELECT * FROM request_templates WHERE id = $1 AND is_active', [templateId])).rows[0] || null;
    if (tpl) {
      await pool.query('UPDATE tickets SET template_id = $1 WHERE id = $2', [tpl.id, t.id]);
      for (const [i, text] of (tpl.tasks || []).entries()) {
        await pool.query('INSERT INTO ticket_tasks (ticket_id, text, sort_order) VALUES ($1,$2,$3)', [t.id, text.slice(0, 200), i]);
      }
    }
  }
  // Onay akışı: kategori veya şablon onay istiyorsa birim yöneticisine düşer
  const cats = (await pool.query('SELECT requires_approval FROM categories WHERE id = ANY($1::int[])', [[t.category_id, t.subcategory_id].filter(Boolean)])).rows;
  const needsApproval = (tpl && tpl.requires_approval) || cats.some(c => c.requires_approval);
  if (needsApproval && req.user.role !== 'admin') {
    await pool.query(`UPDATE tickets SET approval_status = 'pending', due_date = NULL, first_response_due = NULL WHERE id = $1`, [t.id]);
    const approvers = (await pool.query(`SELECT id FROM users WHERE COALESCE(is_active, TRUE) AND
      ((role = 'manager' AND department = $1) OR role = 'admin')`, [t.department || ''])).rows.map(r => r.id);
    await note(t.id, 'Bu talep yönetici onayı bekliyor', req.user);
    await notify(approvers, t.id, `✋ Onayınız bekleniyor: ${code(t.id)} · ${t.title} (${t.requester})`, req.user.id);
    log(req, t.id, 'Onaya gönderildi', null, null);
    return { pending: true };
  }
  await assignAndAlert(ctx, req, t);
  return { pending: false };
}

async function assignAndAlert(ctx, req, t) {
  const { pool, note, log, notify, fire } = ctx;
  const fresh = (await pool.query('SELECT * FROM tickets WHERE id = $1', [t.id])).rows[0];
  if (!fresh.assignee_id) {
    const a = await pickAgent(pool, fresh);
    if (a) {
      await pool.query('UPDATE tickets SET assignee_id = $1 WHERE id = $2', [a.id, t.id]);
      await note(t.id, `Otomatik atandı: ${a.name}`, { full_name: 'Sistem' });
      log(req, t.id, 'Otomatik atama', null, a.name);
      if (a.user_id) await notify([a.user_id], t.id, `Size yeni talep atandı: ${code(t.id)} · ${fresh.title}`, req.user.id);
      fire({ ...fresh, assignee_name: a.name }, 'assigned');
    }
  }
  // Mesai dışı acil talep → nöbetçiye anında haber
  if (fresh.priority === 'Acil' && !WORK().open) {
    const oc = await currentOncall(pool);
    if (oc) {
      await notify([oc.id], t.id, `🚨 Nöbet: mesai dışı ACİL talep ${code(t.id)} · ${fresh.title}`, null);
      await note(t.id, `Mesai dışı acil talep: nöbetçi ${oc.full_name} bilgilendirildi`, { full_name: 'Sistem' });
    }
  }
}

// ------------------------------------------------------------------
// Zamanlanmış: garanti / lisans uyarısı (günde bir) ve gece yedeği
// ------------------------------------------------------------------
async function expiryAlerts(pool) {
  const today = new Date().toISOString().slice(0, 10);
  if ((await getState(pool, 'expiry_check')) === today) return 0;
  await setState(pool, 'expiry_check', today);
  const items = [
    ...(await pool.query(`SELECT 'asset' AS kind, id, asset_tag || ' · ' || name AS label, warranty_expiry AS d FROM assets
       WHERE warranty_expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + 30 AND status <> 'retired'`)).rows,
    ...(await pool.query(`SELECT 'license' AS kind, id, name AS label, expires_at AS d FROM licenses
       WHERE expires_at BETWEEN CURRENT_DATE AND CURRENT_DATE + 30`)).rows
  ];
  const staff = (await pool.query(`SELECT id FROM users WHERE role IN ('it','admin') AND COALESCE(is_active, TRUE)`)).rows.map(r => r.id);
  let sent = 0;
  for (const it of items) {
    const key = `warn:${it.kind}:${it.id}`;
    const ds = new Date(it.d).toISOString().slice(0, 10);
    if ((await getState(pool, key)) === ds) continue;
    await setState(pool, key, ds);
    const days = Math.ceil((new Date(it.d) - Date.now()) / 86400000);
    const text = `${it.kind === 'asset' ? '🛡️ Garanti' : '🔑 Lisans'} ${days} gün içinde bitiyor: ${it.label}`;
    for (const u of staff) await pool.query(`INSERT INTO notifications (user_id, text, type) VALUES ($1,$2,'expiry')`, [u, text.slice(0, 200)]);
    push.sendToUsers(pool, staff, { title: 'Süre uyarısı', body: text, url: it.kind === 'asset' ? '/assets' : '/licenses' }).catch(() => {});
    sent++;
  }
  return sent;
}

const BACKUP_TABLES = ['users', 'agents', 'categories', 'category_fields', 'tickets', 'comments', 'attachments', 'notifications', 'canned_responses',
  'kb_articles', 'sla_policies', 'sla_breaches', 'assets', 'asset_tickets', 'asset_history', 'time_entries', 'audit_logs', 'integrations',
  'satisfaction_surveys', 'locations', 'departments', 'saved_searches', 'announcements', 'request_templates', 'ticket_tasks', 'assignment_rules',
  'oncall_schedule', 'licenses', 'license_assignments', 'app_state'];

async function buildBackup(pool, { files = false } = {}) {
  const out = { app: 'Troy Ticket Sistemi', created_at: new Date().toISOString(), tables: {} };
  for (const t of BACKUP_TABLES) {
    try {
      const cols = t === 'attachments' && !files ? 'id, ticket_id, comment_id, filename, original_name, mime_type, file_size, uploaded_by, created_at' : '*';
      const rows = (await pool.query(`SELECT ${cols} FROM ${t} ORDER BY 1`)).rows;
      out.tables[t] = rows.map(r => {
        const o = { ...r };
        for (const k of Object.keys(o)) if (Buffer.isBuffer(o[k])) o[k] = o[k].toString('base64');
        if (t === 'users') { delete o.password_hash; delete o.totp_secret; }
        return o;
      });
    } catch (e) { out.tables[t] = { error: e.message }; }
  }
  return zlib.gzipSync(Buffer.from(JSON.stringify(out)));
}

async function nightlyBackup(pool) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Istanbul' }));
  const today = now.toISOString().slice(0, 10);
  if (now.getHours() < 3 || (await getState(pool, 'backup_date')) === today) return null;
  await setState(pool, 'backup_date', today);
  const gz = await buildBackup(pool);
  await pool.query('INSERT INTO backups (size_bytes, data, note) VALUES ($1,$2,$3)', [gz.length, gz, 'Otomatik gece yedeği']);
  await pool.query('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 7)');
  return gz.length;
}

async function runJobs(pool) {
  await expiryAlerts(pool);
  await nightlyBackup(pool);
}

// ------------------------------------------------------------------
// Sayfalar ve API
// ------------------------------------------------------------------
function routes(app, ctx) {
  const { pool, wrap, requireIT, requireStaff, requireAdmin, isAgent, getTicket, note, log, notify, fire, clean, scope, MESSAGES } = ctx;
  Object.assign(MESSAGES, { approved: 'Talep onaylandı ve IT ekibine iletildi.', rejected: 'Talep reddedildi.', task: 'Kontrol listesi güncellendi.' });
  const isApprover = (user, t) => user.role === 'admin' || (user.role === 'manager' && user.department && user.department === t.department);

  // ---- PWA / anlık bildirim ----
  app.get('/api/push/key', (req, res) => res.json({ enabled: push.enabled(), key: push.publicKey() }));
  app.post('/api/push/subscribe', wrap(async (req, res) => {
    const s = req.body || {};
    if (!s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth) return res.status(400).json({ error: 'Geçersiz abonelik' });
    await pool.query(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [req.user.id, String(s.endpoint).slice(0, 2000), String(s.keys.p256dh).slice(0, 200), String(s.keys.auth).slice(0, 100)]);
    res.json({ ok: true });
  }));
  app.post('/api/push/unsubscribe', wrap(async (req, res) => {
    await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [String((req.body || {}).endpoint || ''), req.user.id]);
    res.json({ ok: true });
  }));
  app.post('/api/push/test', wrap(async (req, res) => {
    const n = await push.sendToUsers(pool, [req.user.id], { title: 'Ticket Sistemi', body: 'Bildirimler çalışıyor 🎉', url: '/profile' });
    res.json({ ok: true, sent: n });
  }));

  // ---- QR: etiket sayfası ve QR ile talep ----
  const qrSvg = text => QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
  app.get('/assets/labels', requireIT, wrap(async (req, res) => {
    const ids = String(req.query.ids || '').split(',').filter(x => /^\d+$/.test(x)).map(Number);
    const rows = (await pool.query(`SELECT a.id, a.asset_tag, a.name, a.serial_number, a.location, u.full_name FROM assets a
      LEFT JOIN users u ON u.id = a.assigned_to WHERE a.status <> 'retired' ${ids.length ? 'AND a.id = ANY($1::int[])' : ''} ORDER BY a.asset_tag`,
      ids.length ? [ids] : [])).rows;
    const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    for (const r of rows) r.qr = await qrSvg(`${base}/q/${encodeURIComponent(r.asset_tag)}`);
    res.render('labels', { rows, base });
  }));
  app.get('/q/:tag', wrap(async (req, res) => {
    const a = (await pool.query('SELECT id FROM assets WHERE asset_tag = $1', [req.params.tag])).rows[0];
    res.redirect(a ? '/tickets/new?asset=' + a.id : '/tickets/new');
  }));

  // ---- Talep şablonları ----
  app.get('/api/templates', wrap(async (req, res) => {
    const all = req.query.all === '1' && req.user.role === 'admin';
    res.json((await pool.query(`SELECT * FROM request_templates ${all ? '' : 'WHERE is_active'} ORDER BY sort_order, name`)).rows);
  }));
  const tplData = b => ({
    name: clean(b.name, 80), icon: clean(b.icon, 8) || null, priority: ['Düşük', 'Orta', 'Yüksek', 'Acil'].includes(b.priority) ? b.priority : 'Orta',
    title: clean(b.title, 120), body: clean(b.body, 4000), description_hint: clean(b.description_hint, 200) || null,
    category_id: /^\d+$/.test(b.category_id || '') ? Number(b.category_id) : null,
    subcategory_id: /^\d+$/.test(b.subcategory_id || '') ? Number(b.subcategory_id) : null,
    tasks: String(b.tasks || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 30).map(s => s.slice(0, 200)),
    requires_approval: b.requires_approval === true || b.requires_approval === 'true' || b.requires_approval === 'on',
    is_active: b.is_active !== false && b.is_active !== 'false'
  });
  app.post('/api/templates', requireAdmin, wrap(async (req, res) => {
    const d = tplData(req.body);
    if (!d.name || !d.title) return res.status(400).json({ error: 'Ad ve konu gerekli' });
    const id = /^\d+$/.test(String(req.body.id || '')) ? Number(req.body.id) : null;
    const vals = [d.name, d.icon, d.priority, d.title, d.body, d.description_hint, d.category_id, d.subcategory_id, d.tasks, d.requires_approval, d.is_active];
    const r = id
      ? await pool.query(`UPDATE request_templates SET name=$1, icon=$2, priority=$3, title=$4, body=$5, description_hint=$6, category_id=$7,
          subcategory_id=$8, tasks=$9, requires_approval=$10, is_active=$11 WHERE id=$12 RETURNING *`, [...vals, id])
      : await pool.query(`INSERT INTO request_templates (name, icon, priority, title, body, description_hint, category_id, subcategory_id, tasks, requires_approval, is_active)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, vals);
    res.json(r.rows[0]);
  }));
  app.delete('/api/templates/:id', requireAdmin, wrap(async (req, res) => {
    await pool.query('DELETE FROM request_templates WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  }));

  // ---- Kontrol listesi ----
  app.post('/tickets/:id/tasks', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const text = clean(req.body.text, 200);
    if (text) {
      await pool.query(`INSERT INTO ticket_tasks (ticket_id, text, sort_order) VALUES ($1,$2,(SELECT COALESCE(MAX(sort_order),0)+1 FROM ticket_tasks WHERE ticket_id=$1))`, [t.id, text]);
      log(req, t.id, 'Görev eklendi', null, text);
    }
    res.redirect('/tickets/' + t.id + '#tasks');
  }));
  app.post('/tickets/:id/tasks/:taskId/toggle', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const r = await pool.query(`UPDATE ticket_tasks SET is_done = NOT is_done, done_by = CASE WHEN is_done THEN NULL ELSE $3::int END,
      done_at = CASE WHEN is_done THEN NULL ELSE NOW() END WHERE id = $1 AND ticket_id = $2 RETURNING text, is_done`, [req.params.taskId, t.id, req.user.id]);
    if (r.rows[0]) log(req, t.id, r.rows[0].is_done ? 'Görev tamamlandı' : 'Görev geri alındı', null, r.rows[0].text);
    if (req.get('X-Requested-With') === 'fetch') return res.json({ ok: true, done: r.rows[0] && r.rows[0].is_done });
    res.redirect('/tickets/' + t.id + '#tasks');
  }));
  app.post('/tickets/:id/tasks/:taskId/delete', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    await pool.query('DELETE FROM ticket_tasks WHERE id = $1 AND ticket_id = $2', [req.params.taskId, t.id]);
    res.redirect('/tickets/' + t.id + '#tasks');
  }));

  // ---- Onay akışı ----
  app.post('/tickets/:id/approve', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    if (t.approval_status !== 'pending' || !isApprover(req.user, t)) return res.status(403).render('403');
    const ok = req.body.decision === 'approve';
    const why = clean(req.body.note, 500);
    if (ok) {
      await pool.query(`UPDATE tickets SET approval_status = 'approved', approver_id = $1, approved_at = NOW(), updated_at = NOW() WHERE id = $2`, [req.user.id, t.id]);
      await note(t.id, `Onaylandı${why ? ': ' + why : ''}`, req.user);
      log(req, t.id, 'Onaylandı', 'Onay bekliyor', 'Onaylandı');
      await sla.setSLATargets(pool, t.id);
      await notify([t.created_by], t.id, `✅ ${code(t.id)} onaylandı, IT ekibine iletildi`, req.user.id);
      const its = (await pool.query(`SELECT id FROM users WHERE role IN ('it','admin') AND COALESCE(is_active, TRUE)`)).rows.map(r => r.id);
      await notify(its, t.id, `Onaylı yeni talep: ${code(t.id)} · ${t.title}`, req.user.id);
      await assignAndAlert(ctx, req, t);
      fire(t, 'ticket_created');
    } else {
      await pool.query(`UPDATE tickets SET approval_status = 'rejected', approver_id = $1, approved_at = NOW(), status = 'Çözüldü',
        resolved_at = NOW(), closed_at = NOW(), updated_at = NOW() WHERE id = $2`, [req.user.id, t.id]);
      await note(t.id, `Reddedildi${why ? ': ' + why : ''}`, req.user);
      log(req, t.id, 'Reddedildi', 'Onay bekliyor', why || null);
      await notify([t.created_by], t.id, `❌ ${code(t.id)} talebiniz reddedildi${why ? ': ' + why : ''}`, req.user.id);
    }
    res.redirect('/tickets/' + t.id + '?ok=' + (ok ? 'approved' : 'rejected'));
  }));

  // ---- Kanban panosu ----
  app.get('/board', requireIT, wrap(async (req, res) => {
    const f = { who: ['me', 'none', 'all'].includes(req.query.who) ? req.query.who : 'all', team: clean(req.query.team, 50) };
    const params = [];
    const where = [`(t.status <> 'Çözüldü' OR t.resolved_at > NOW() - INTERVAL '7 days')`];
    if (f.who === 'me') { params.push(req.user.id); where.push(`a.user_id = $${params.length}`); }
    if (f.who === 'none') where.push('t.assignee_id IS NULL');
    if (f.team) { params.push(f.team); where.push(`t.team = $${params.length}`); }
    const rows = (await pool.query(
      `SELECT t.id, t.title, t.status, t.priority, t.requester, t.location, t.approval_status, t.due_date, t.created_at, a.name AS assignee_name,
         (SELECT COUNT(*)::int FROM ticket_tasks k WHERE k.ticket_id = t.id) AS task_total,
         (SELECT COUNT(*)::int FROM ticket_tasks k WHERE k.ticket_id = t.id AND k.is_done) AS task_done
       FROM tickets t LEFT JOIN agents a ON a.id = t.assignee_id WHERE ${where.join(' AND ')}
       ORDER BY CASE t.priority WHEN 'Acil' THEN 1 WHEN 'Yüksek' THEN 2 WHEN 'Orta' THEN 3 ELSE 4 END, t.created_at`, params)).rows;
    res.render('board', { rows, f });
  }));

  // ---- Nöbet ----
  app.get('/api/oncall', requireStaff, wrap(async (req, res) => {
    res.json({
      current: await currentOncall(pool),
      weeks: (await pool.query(`SELECT o.week_start, o.user_id, u.full_name FROM oncall_schedule o LEFT JOIN users u ON u.id = o.user_id
        WHERE o.week_start >= date_trunc('week', NOW() AT TIME ZONE 'Europe/Istanbul')::date - 7 ORDER BY o.week_start LIMIT 12`)).rows
    });
  }));
  app.post('/api/oncall', requireAdmin, wrap(async (req, res) => {
    const week = String(req.body.week_start || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return res.status(400).json({ error: 'Hafta seçin' });
    const uid = /^\d+$/.test(String(req.body.user_id || '')) ? Number(req.body.user_id) : null;
    if (!uid) await pool.query(`DELETE FROM oncall_schedule WHERE week_start = date_trunc('week', $1::date)::date`, [week]);
    else await pool.query(`INSERT INTO oncall_schedule (week_start, user_id) VALUES (date_trunc('week', $1::date)::date, $2)
      ON CONFLICT (week_start) DO UPDATE SET user_id = EXCLUDED.user_id`, [week, uid]);
    ctx.clearOncallCache();
    res.json({ ok: true });
  }));

  // ---- Otomatik atama ayarları ----
  app.get('/api/assign-rules', requireAdmin, wrap(async (req, res) => {
    res.json({
      mode: await getState(pool, 'assign_mode', 'rule'),
      rules: (await pool.query('SELECT category_id, agent_id FROM assignment_rules')).rows,
      agents: (await pool.query(activeAgentsSql + ' ORDER BY a.name')).rows
    });
  }));
  app.post('/api/assign-rules', requireAdmin, wrap(async (req, res) => {
    const mode = ['off', 'rule', 'load', 'round_robin'].includes(req.body.mode) ? req.body.mode : 'rule';
    await setState(pool, 'assign_mode', mode);
    for (const r of Array.isArray(req.body.rules) ? req.body.rules : []) {
      const c = Number(r.category_id), a = Number(r.agent_id);
      if (!c) continue;
      if (a) await pool.query('INSERT INTO assignment_rules (category_id, agent_id) VALUES ($1,$2) ON CONFLICT (category_id) DO UPDATE SET agent_id = EXCLUDED.agent_id', [c, a]);
      else await pool.query('DELETE FROM assignment_rules WHERE category_id = $1', [c]);
    }
    res.json({ ok: true });
  }));

  // ---- Uzman performans raporu ----
  app.get('/api/reports/agents', requireStaff, wrap(async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
    const start = new Date(m + '-01T00:00:00'), end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const r = await pool.query(
      `SELECT a.id, a.name,
         COUNT(t.id) FILTER (WHERE t.created_at >= $1 AND t.created_at < $2)::int AS assigned,
         COUNT(t.id) FILTER (WHERE t.resolved_at >= $1 AND t.resolved_at < $2)::int AS resolved,
         COUNT(t.id) FILTER (WHERE t.status <> 'Çözüldü')::int AS open_now,
         ROUND(AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 60) FILTER (WHERE t.resolved_at >= $1 AND t.resolved_at < $2))::int AS avg_minutes,
         COUNT(t.id) FILTER (WHERE t.resolved_at >= $1 AND t.resolved_at < $2 AND t.due_date IS NOT NULL AND t.resolved_at <= t.due_date)::int AS sla_ok,
         COUNT(t.id) FILTER (WHERE t.resolved_at >= $1 AND t.resolved_at < $2 AND t.due_date IS NOT NULL)::int AS sla_total,
         ROUND(AVG(s.rating) FILTER (WHERE s.created_at >= $1 AND s.created_at < $2)::numeric, 1) AS rating,
         (SELECT COALESCE(SUM(te.minutes), 0)::int FROM time_entries te WHERE te.user_id = a.user_id AND te.created_at >= $1 AND te.created_at < $2) AS minutes_logged
       FROM agents a LEFT JOIN tickets t ON t.assignee_id = a.id LEFT JOIN satisfaction_surveys s ON s.ticket_id = t.id
       WHERE COALESCE(a.is_active, TRUE) GROUP BY a.id ORDER BY resolved DESC, a.name`, [start, end]);
    res.json({ month: m, label: start.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }), rows: r.rows });
  }));

  // ---- Lisanslar ----
  app.get('/licenses', requireIT, wrap(async (req, res) => {
    const rows = (await pool.query(`SELECT l.*, (SELECT COUNT(*)::int FROM license_assignments la WHERE la.license_id = l.id) AS used,
      (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM license_assignments la JOIN users u ON u.id = la.user_id WHERE la.license_id = l.id) AS holders
      FROM licenses l ORDER BY l.expires_at NULLS LAST, l.name`)).rows;
    const users = (await pool.query('SELECT id, full_name, department FROM users WHERE COALESCE(is_active, TRUE) ORDER BY full_name')).rows;
    const assigned = (await pool.query('SELECT license_id, user_id FROM license_assignments')).rows;
    res.render('licenses', { rows, users, assigned });
  }));
  app.post('/licenses', requireIT, wrap(async (req, res) => {
    const b = req.body;
    const id = /^\d+$/.test(String(b.id || '')) ? Number(b.id) : null;
    const vals = [clean(b.name, 100), clean(b.vendor, 80) || null, clean(b.license_key, 200) || null, Number(b.seats) || null,
      /^\d{4}-\d{2}-\d{2}$/.test(b.expires_at || '') ? b.expires_at : null, clean(b.notes, 1000) || null];
    if (!vals[0]) return res.redirect('/licenses');
    const lid = id
      ? (await pool.query('UPDATE licenses SET name=$1, vendor=$2, license_key=$3, seats=$4, expires_at=$5, notes=$6 WHERE id=$7 RETURNING id', [...vals, id])).rows[0].id
      : (await pool.query('INSERT INTO licenses (name, vendor, license_key, seats, expires_at, notes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', vals)).rows[0].id;
    const users = [].concat(b.users || []).filter(x => /^\d+$/.test(x)).map(Number);
    await pool.query('DELETE FROM license_assignments WHERE license_id = $1 AND NOT (user_id = ANY($2::int[]))', [lid, users]);
    for (const u of users) await pool.query('INSERT INTO license_assignments (license_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [lid, u]);
    res.redirect('/licenses');
  }));
  app.post('/licenses/:id/delete', requireIT, wrap(async (req, res) => {
    await pool.query('DELETE FROM licenses WHERE id = $1', [req.params.id]);
    res.redirect('/licenses');
  }));

  // ---- Yedekleme ----
  app.get('/api/backups', requireAdmin, wrap(async (req, res) => {
    res.json((await pool.query('SELECT id, created_at, size_bytes, note FROM backups ORDER BY id DESC')).rows);
  }));
  app.get('/admin/backup', requireAdmin, wrap(async (req, res) => {
    const gz = await buildBackup(pool, { files: req.query.files === '1' });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="ticket-sistemi-yedek-${stamp}.json.gz"`);
    res.send(gz);
  }));
  app.post('/api/backups', requireAdmin, wrap(async (req, res) => {
    const gz = await buildBackup(pool);
    await pool.query('INSERT INTO backups (size_bytes, data, note) VALUES ($1,$2,$3)', [gz.length, gz, `Elle alındı · ${req.user.full_name}`]);
    await pool.query('DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY id DESC LIMIT 7)');
    res.json({ ok: true, size: gz.length });
  }));
  app.get('/admin/backups/:id', requireAdmin, wrap(async (req, res, next) => {
    const b = (await pool.query('SELECT created_at, data FROM backups WHERE id = $1', [req.params.id])).rows[0];
    if (!b) return next();
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="ticket-sistemi-yedek-${new Date(b.created_at).toISOString().slice(0, 10)}.json.gz"`);
    res.send(b.data);
  }));
}

module.exports = { routes, afterCreate, assignAndAlert, pickAgent, currentOncall, runJobs, expiryAlerts, nightlyBackup, buildBackup };
