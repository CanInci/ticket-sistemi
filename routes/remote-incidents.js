// Uzaktan destek ve olaylar: AnyDesk kodu · uzaktan oturum kaydı · memnuniyet analizi · planlı bakım · olay (bilinen sorun) yönetimi
const sla = require('../lib/sla');

const code = id => 'TM-' + String(id).padStart(4, '0');
// AnyDesk adresi: 9–10 haneli sayı (boşluklu yazılabilir) veya takma ad (ad@ad)
function cleanRemoteId(v) {
  const s = String(v == null ? '' : v).trim().slice(0, 40);
  if (!s) return null;
  if (/^[\d\s]{6,16}$/.test(s)) return s.replace(/\s+/g, '').replace(/(\d{1,3})(?=(\d{3})+$)/g, '$1 ');
  if (/^[a-z0-9._-]{2,30}@[a-z0-9._-]{1,20}$/i.test(s)) return s.toLowerCase();
  return undefined; // geçersiz
}
const LOW_REASONS = ['Geç çözüldü', 'Sorun tam çözülmedi', 'İletişim yetersizdi', 'Sorun tekrar etti', 'Diğer'];
const FREQ = { weekly: 'Haftalık', monthly: 'Aylık', quarterly: '3 ayda bir', yearly: 'Yıllık' };
// Tarih hesapları gün bazında (saat dilimi kaymasın diye Date yerine yıl/ay/gün ile)
const ymd = d => (d instanceof Date ? [d.getFullYear(), d.getMonth() + 1, d.getDate()] : String(d).slice(0, 10).split('-').map(Number));
const fmtYmd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
// Sonraki çalışma tarihi. Aylık/3 aylık/yıllıkta "ayın günü" (anchor) korunur;
// ay o günü içermiyorsa (ör. 31 → Şubat) ayın son günü kullanılır ve sonraki ay yine 31'e döner.
function nextDate(d, f, anchor) {
  let [y, m, day] = ymd(d);
  if (f === 'weekly') {
    const t = new Date(Date.UTC(y, m - 1, day + 7));
    return fmtYmd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  m += f === 'quarterly' ? 3 : f === 'yearly' ? 12 : 1;
  while (m > 12) { m -= 12; y++; }
  return fmtYmd(y, m, Math.min(anchor || day, daysInMonth(y, m)));
}
// Sunucu uzun süre kapalı kaldıysa geçmiş tarihler için birikmiş talep açılmaz: bugünden sonraki ilk tarihe atlanır
function nextAfterToday(d, f, anchor, today = new Date().toISOString().slice(0, 10)) {
  let n = nextDate(d, f, anchor);
  for (let i = 0; n <= today && i < 600; i++) n = nextDate(n, f, anchor);
  return n;
}
const words = text => [...new Set(String(text || '').toLocaleLowerCase('tr-TR').split(/[^a-zçğıöşü0-9]+/i).filter(w => w.length >= 4))];

// ------------------------------------------------------------------
// Olay eşleştirme: yeni talep etkin bir olaya uyuyorsa ana talebe bağlanır
// ------------------------------------------------------------------
async function matchIncident(ctx, req, t) {
  const { pool, note, notify } = ctx;
  const list = (await pool.query(`SELECT * FROM incidents WHERE status = 'active' AND master_ticket_id IS NOT NULL AND master_ticket_id <> $1`, [t.id])).rows;
  const tw = words(`${t.title} ${t.description}`);
  for (const inc of list) {
    if (inc.location && t.location && inc.location !== t.location) continue;
    if (inc.location && !t.location) continue;
    const catOk = !inc.category_id || inc.category_id === t.category_id;
    const kws = (inc.keywords || []).map(k => k.toLocaleLowerCase('tr-TR'));
    const kwOk = !kws.length || kws.some(k => tw.some(w => w.startsWith(k.slice(0, 5)) || k.startsWith(w.slice(0, 5))));
    if (!(catOk && kwOk)) continue;
    await pool.query('UPDATE tickets SET parent_ticket_id = $1, incident_id = $2 WHERE id = $3', [inc.master_ticket_id, inc.id, t.id]);
    await note(t.id, `Bilinen sorunla eşleşti: "${inc.title}" (${code(inc.master_ticket_id)}). Çözülünce bu talep de kapanacak`, { full_name: 'Sistem' });
    if (t.created_by) await notify([t.created_by], t.id, `ℹ️ Bu sorun biliniyor: ${inc.title}. IT ekibi ilgileniyor, çözülünce haber vereceğiz.`, null);
    return inc;
  }
  return null;
}

// ------------------------------------------------------------------
// Planlı bakım: zamanı gelen görevler talep olarak açılır
// ------------------------------------------------------------------
async function runRecurring(ctx, { onlyId = null } = {}) {
  const { pool, note, notify, log } = ctx;
  const due = (await pool.query(`SELECT r.*, c.name AS category_name FROM recurring_tasks r LEFT JOIN categories c ON c.id = r.category_id
    WHERE r.is_active AND ${onlyId ? 'r.id = $1' : 'r.next_run <= CURRENT_DATE'}`, onlyId ? [onlyId] : [])).rows;
  const created = [];
  for (const r of due) {
    const t = (await pool.query(
      `INSERT INTO tickets (title, category, category_id, subcategory_id, priority, description, requester, location, assignee_id, source, team)
       VALUES ($1,$2,$3,$4,$5,$6,'Planlı bakım',$7,$8,'recurring','IT Destek') RETURNING *`,
      [`🔁 ${r.title}`.slice(0, 120), r.category_name || 'Genel', r.category_id, r.subcategory_id, r.priority,
        `${r.description || ''}\n\n— ${FREQ[r.frequency] || r.frequency} planlı bakım görevi`.trim(), r.location, r.agent_id])).rows[0];
    for (const [i, text] of (r.tasks || []).entries()) {
      await pool.query('INSERT INTO ticket_tasks (ticket_id, text, sort_order) VALUES ($1,$2,$3)', [t.id, text.slice(0, 200), i]);
    }
    if (r.asset_id) await pool.query('INSERT INTO asset_tickets (asset_id, ticket_id) VALUES ($1,$2)', [r.asset_id, t.id]);
    await sla.setSLATargets(pool, t.id);
    await note(t.id, 'Planlı bakım takviminden otomatik oluşturuldu', { full_name: 'Sistem' });
    const agent = r.agent_id ? (await pool.query('SELECT user_id FROM agents WHERE id = $1', [r.agent_id])).rows[0] : null;
    const to = agent && agent.user_id ? [agent.user_id]
      : (await pool.query(`SELECT id FROM users WHERE role IN ('it','admin') AND COALESCE(is_active, TRUE)`)).rows.map(x => x.id);
    await notify(to, t.id, `🔁 Planlı bakım zamanı: ${r.title}`, null);
    await pool.query('UPDATE recurring_tasks SET last_ticket_id = $1, last_run_at = NOW(), next_run = $2 WHERE id = $3',
      [t.id, onlyId ? r.next_run : nextAfterToday(r.next_run, r.frequency, r.day_of_month), r.id]);
    if (log) log({ user: { id: null }, ip: null, headers: {}, socket: {}, connection: {} }, t.id, 'Planlı bakım', null, r.title);
    created.push(t.id);
  }
  return created;
}

let jobCtx = null;
function routes(app, ctx) {
  jobCtx = ctx;
  const { pool, wrap, requireIT, requireStaff, requireAdmin, getTicket, note, log, notify, clean, MESSAGES, scope } = ctx;
  Object.assign(MESSAGES, {
    remoteStart: 'Uzaktan bağlantı başladı, süre tutuluyor.', remoteEnd: 'Uzaktan bağlantı bitti, süre kaydedildi.',
    incident: 'Olay oluşturuldu; benzer yeni talepler otomatik bağlanacak.', incidentDone: 'Olay çözüldü, bağlı tüm talepler kapatıldı.',
    remoteSaved: 'AnyDesk kodu kaydedildi.'
  });

  // ---- 1) AnyDesk kodu: talep üzerinde güncelleme (talep sahibi veya IT) ----
  app.post('/tickets/:id/remote-id', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const v = cleanRemoteId(req.body.remote_id);
    if (v === undefined) return res.redirect('/tickets/' + t.id + '?err=remote');
    await pool.query('UPDATE tickets SET remote_id = $1, updated_at = NOW() WHERE id = $2', [v, t.id]);
    if (v && (t.created_by === req.user.id) && req.body.save_profile) await pool.query('UPDATE users SET remote_id = $1 WHERE id = $2', [v, req.user.id]);
    if (v) await note(t.id, `AnyDesk kodu paylaşıldı: ${v}`, req.user);
    res.redirect('/tickets/' + t.id + '?ok=remoteSaved');
  }));

  // ---- 2) Uzaktan oturum: başlat / bitir → süre zaman takibine ----
  app.post('/tickets/:id/remote/start', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const open = (await pool.query('SELECT id FROM remote_sessions WHERE ticket_id = $1 AND user_id = $2 AND ended_at IS NULL', [t.id, req.user.id])).rows[0];
    if (!open) {
      const rid = cleanRemoteId(req.body.remote_id) || t.remote_id || null;
      await pool.query('INSERT INTO remote_sessions (ticket_id, user_id, remote_id) VALUES ($1,$2,$3)', [t.id, req.user.id, rid]);
      await note(t.id, `🖥️ Uzaktan bağlantı başladı${rid ? ' (AnyDesk ' + rid + ')' : ''}`, req.user);
      log(req, t.id, 'Uzaktan bağlantı başladı', null, rid);
      await sla.recordFirstResponse(pool, t.id);
      if (t.status === 'Açık') await pool.query(`UPDATE tickets SET status = 'İşlemde', updated_at = NOW() WHERE id = $1`, [t.id]);
    }
    res.redirect('/tickets/' + t.id + '?ok=remoteStart');
  }));
  app.post('/tickets/:id/remote/stop', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const s = (await pool.query(`UPDATE remote_sessions SET ended_at = NOW(),
        minutes = GREATEST(1, CEIL(EXTRACT(EPOCH FROM (NOW() - started_at)) / 60))::int
      WHERE ticket_id = $1 AND user_id = $2 AND ended_at IS NULL RETURNING *`, [t.id, req.user.id])).rows[0];
    if (s) {
      const desc = clean(req.body.note, 300);
      await pool.query('INSERT INTO time_entries (ticket_id, user_id, minutes, description, billable) VALUES ($1,$2,$3,$4,FALSE)',
        [t.id, req.user.id, s.minutes, `Uzaktan bağlantı${s.remote_id ? ' (AnyDesk ' + s.remote_id + ')' : ''}${desc ? ' · ' + desc : ''}`]);
      await note(t.id, `🖥️ Uzaktan bağlantı bitti · ${s.minutes} dk${desc ? ' · ' + desc : ''}`, req.user);
      log(req, t.id, 'Uzaktan bağlantı bitti', null, `${s.minutes} dk`);
    }
    res.redirect('/tickets/' + t.id + '?ok=remoteEnd');
  }));

  // ---- 5) Memnuniyet analizi ----
  app.get('/api/reports/satisfaction', requireStaff, wrap(async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
    const start = new Date(m + '-01T00:00:00'), end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const params = [start, end];
    const sc = scope(req.user, params);
    const W = `s.created_at >= $1 AND s.created_at < $2${sc ? ' AND ' + sc : ''}`;
    const q = sql => pool.query(sql, params).then(r => r.rows);
    const [sum] = await q(`SELECT COUNT(*)::int AS n, ROUND(AVG(s.rating)::numeric, 2) AS avg, COUNT(*) FILTER (WHERE s.rating <= 2)::int AS low
      FROM satisfaction_surveys s JOIN tickets t ON t.id = s.ticket_id WHERE ${W}`);
    const dist = await q(`SELECT s.rating, COUNT(*)::int AS n FROM satisfaction_surveys s JOIN tickets t ON t.id = s.ticket_id WHERE ${W} GROUP BY 1 ORDER BY 1`);
    const reasons = await q(`SELECT COALESCE(s.reason, 'Belirtilmedi') AS reason, COUNT(*)::int AS n FROM satisfaction_surveys s JOIN tickets t ON t.id = s.ticket_id
      WHERE ${W} AND s.rating <= 2 GROUP BY 1 ORDER BY 2 DESC`);
    const byCat = await q(`SELECT t.category AS name, ROUND(AVG(s.rating)::numeric, 1) AS avg, COUNT(*)::int AS n FROM satisfaction_surveys s
      JOIN tickets t ON t.id = s.ticket_id WHERE ${W} GROUP BY 1 ORDER BY avg ASC LIMIT 8`);
    const lows = await q(`SELECT t.id, t.title, t.requester, t.location, s.rating, s.reason, s.feedback, a.name AS assignee, s.created_at
      FROM satisfaction_surveys s JOIN tickets t ON t.id = s.ticket_id LEFT JOIN agents a ON a.id = t.assignee_id
      WHERE ${W} AND s.rating <= 2 ORDER BY s.created_at DESC LIMIT 20`);
    res.json({ month: m, label: start.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }), summary: sum, dist, reasons, byCat, lows });
  }));

  // ---- 6) Planlı bakım (yönetim) ----
  app.get('/api/recurring', requireIT, wrap(async (req, res) => {
    res.json((await pool.query(`SELECT r.*, a.name AS agent_name, c.name AS category_name FROM recurring_tasks r
      LEFT JOIN agents a ON a.id = r.agent_id LEFT JOIN categories c ON c.id = r.category_id ORDER BY r.is_active DESC, r.next_run`)).rows);
  }));
  app.post('/api/recurring', requireAdmin, wrap(async (req, res) => {
    const b = req.body;
    const n = v => (/^\d+$/.test(String(v || '')) ? Number(v) : null);
    const d = [clean(b.title, 120), clean(b.description, 2000), n(b.category_id), n(b.subcategory_id),
      ['Düşük', 'Orta', 'Yüksek', 'Acil'].includes(b.priority) ? b.priority : 'Düşük', n(b.agent_id), clean(b.location, 100) || null, n(b.asset_id),
      FREQ[b.frequency] ? b.frequency : 'monthly', /^\d{4}-\d{2}-\d{2}$/.test(b.next_run || '') ? b.next_run : new Date().toISOString().slice(0, 10),
      String(b.tasks || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 30), b.is_active !== false && b.is_active !== 'false'];
    if (!d[0]) return res.status(400).json({ error: 'Başlık gerekli' });
    const id = n(b.id);
    const r = id
      ? await pool.query(`UPDATE recurring_tasks SET title=$1, description=$2, category_id=$3, subcategory_id=$4, priority=$5, agent_id=$6, location=$7,
          asset_id=$8, frequency=$9, next_run=$10, tasks=$11, is_active=$12, day_of_month = EXTRACT(DAY FROM $10::date) WHERE id=$13 RETURNING *`, [...d, id])
      : await pool.query(`INSERT INTO recurring_tasks (title, description, category_id, subcategory_id, priority, agent_id, location, asset_id, frequency, next_run, tasks, is_active, day_of_month)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, EXTRACT(DAY FROM $10::date)) RETURNING *`, d);
    res.json(r.rows[0]);
  }));
  app.delete('/api/recurring/:id', requireAdmin, wrap(async (req, res) => {
    await pool.query('DELETE FROM recurring_tasks WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  }));
  app.post('/api/recurring/:id/run', requireAdmin, wrap(async (req, res) => {
    const ids = await runRecurring(ctx, { onlyId: Number(req.params.id) });
    res.json({ ok: true, tickets: ids });
  }));

  // ---- 7) Olay / bilinen sorun ----
  app.get('/incidents', requireIT, wrap(async (req, res) => {
    const rows = (await pool.query(`SELECT i.*, u.full_name AS creator, c.name AS category_name, m.status AS master_status,
      (SELECT COUNT(*)::int FROM tickets x WHERE x.incident_id = i.id) AS linked
      FROM incidents i LEFT JOIN users u ON u.id = i.created_by LEFT JOIN categories c ON c.id = i.category_id
      LEFT JOIN tickets m ON m.id = i.master_ticket_id ORDER BY (i.status = 'active') DESC, i.created_at DESC LIMIT 100`)).rows;
    res.render('incidents', { rows, msg: MESSAGES[req.query.ok] || null });
  }));
  app.post('/tickets/:id/incident', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const exists = (await pool.query(`SELECT id FROM incidents WHERE master_ticket_id = $1 AND status = 'active'`, [t.id])).rows[0];
    if (exists) return res.redirect('/tickets/' + t.id);
    const title = clean(req.body.title, 150) || t.title;
    const kws = clean(req.body.keywords, 300).split(',').map(x => x.trim()).filter(Boolean).slice(0, 10);
    const location = req.body.scope === 'location' ? (t.location || null) : null;
    const inc = (await pool.query(`INSERT INTO incidents (title, description, location, category_id, keywords, master_ticket_id, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [title, clean(req.body.description, 1000) || null, location, req.body.same_category ? t.category_id : null, kws.length ? kws : words(t.title).slice(0, 4), t.id, req.user.id])).rows[0];
    await pool.query('UPDATE tickets SET incident_id = $1, parent_ticket_id = NULL WHERE id = $2', [inc.id, t.id]);
    // Son 24 saatte açılmış benzer açık talepleri de bağla
    const recent = (await pool.query(`SELECT * FROM tickets WHERE id <> $1 AND status <> 'Çözüldü' AND parent_ticket_id IS NULL
      AND created_at > NOW() - INTERVAL '24 hours'`, [t.id])).rows;
    let linked = 0;
    for (const r of recent) { if (await matchIncident(ctx, req, r)) linked++; }
    await note(t.id, `📣 Geniş çaplı olay olarak işaretlendi: "${title}"${location ? ' · ' + location : ''}${linked ? ` · ${linked} benzer talep bağlandı` : ''}`, req.user);
    log(req, t.id, 'Olay oluşturuldu', null, title);
    // Etkilenen herkesin görmesi için üst banda duyuru
    await pool.query(`INSERT INTO announcements (message, level, created_by) VALUES ($1, 'danger', $2)`,
      [`Bilinen sorun: ${title}${location ? ' (' + location + ')' : ''} — IT ekibi ilgileniyor, ayrıca talep açmanıza gerek yok.`.slice(0, 300), req.user.id]);
    if (ctx.clearAnnouncementCache) ctx.clearAnnouncementCache();
    res.redirect('/tickets/' + t.id + '?ok=incident');
  }));
  app.post('/incidents/:id/resolve', requireIT, wrap(async (req, res, next) => {
    const inc = (await pool.query(`SELECT * FROM incidents WHERE id = $1 AND status = 'active'`, [req.params.id])).rows[0];
    if (!inc) return next();
    const resolution = clean(req.body.resolution, 1000) || null;
    await pool.query(`UPDATE incidents SET status = 'resolved', resolved_at = NOW(), resolution = $1 WHERE id = $2`, [resolution, inc.id]);
    const kids = (await pool.query(`UPDATE tickets SET status = 'Çözüldü', resolved_at = NOW(), updated_at = NOW()
      WHERE (id = $1 OR incident_id = $2 OR parent_ticket_id = $1) AND status <> 'Çözüldü' RETURNING id, created_by`, [inc.master_ticket_id, inc.id])).rows;
    for (const k of kids) {
      await note(k.id, `Olay çözüldü: ${inc.title}${resolution ? ' · ' + resolution : ''}`, req.user);
      if (k.created_by) await notify([k.created_by], k.id, `✅ Bilinen sorun çözüldü: ${inc.title}`, req.user.id);
    }
    await pool.query(`UPDATE announcements SET is_active = FALSE WHERE message LIKE $1`, [`Bilinen sorun: ${inc.title}%`]);
    if (ctx.clearAnnouncementCache) ctx.clearAnnouncementCache();
    const back = req.body.back === 'ticket' && inc.master_ticket_id ? '/tickets/' + inc.master_ticket_id : '/incidents';
    res.redirect(back + '?ok=incidentDone');
  }));
  app.get('/api/incidents/active', wrap(async (req, res) => {
    res.json((await pool.query(`SELECT id, title, location FROM incidents WHERE status = 'active' AND (location IS NULL OR location = $1) ORDER BY id DESC`,
      [req.user.location || ''])).rows);
  }));
}

async function runJobs() { if (jobCtx) await runRecurring(jobCtx); }

module.exports = { nextDate, nextAfterToday, routes, matchIncident, runRecurring, runJobs, cleanRemoteId, LOW_REASONS, FREQ };
