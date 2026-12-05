// Hizmet akışları:
//  1) Profil + parola değiştirme          2) Memnuniyet anketi / talebi onayla-yeniden aç
//  3) Çözülen talebin otomatik kapanması  4) Günlük özet (bildirim + Teams/Slack)
//  5) Talep bağlama / birleştirme         6) Duyuru bandı (planlı bakım vb.)
//  7) Zimmet devir geçmişi + tutanak      8) Mağaza / lokasyon raporu + aylık Excel
//  9) E-postadan talep açma (gelen e-posta webhook'u)
const multer = require('multer');
const { hashPassword, verifyPassword } = require('../lib/auth');
const sla = require('../lib/sla');
const webhooks = require('../lib/webhooks');

const AUTO_CLOSE_DAYS = Number(process.env.AUTO_CLOSE_DAYS) || 3;
const code = id => 'TM-' + String(id).padStart(4, '0');
const istanbul = (d = new Date()) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d);
  const g = t => p.find(x => x.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, mins: Number(g('hour')) * 60 + Number(g('minute')), weekday: g('weekday') };
};

// ------------------------------------------------------------------
// Zamanlanmış işler (SLA izleyicisiyle birlikte dakikada bir çalışır)
// ------------------------------------------------------------------
async function getState(pool, key) {
  const r = await pool.query('SELECT value FROM app_state WHERE key = $1', [key]);
  return r.rows[0] ? r.rows[0].value : null;
}
async function setState(pool, key, value) {
  await pool.query(`INSERT INTO app_state (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, value]);
}

// 3) Çözüldü durumunda N gün itiraz gelmeyen talepler kapanır
async function autoClose(pool) {
  const r = await pool.query(
    `UPDATE tickets SET closed_at = NOW() WHERE status = 'Çözüldü' AND closed_at IS NULL
       AND resolved_at < NOW() - ($1 || ' days')::interval RETURNING id, created_by`, [String(AUTO_CLOSE_DAYS)]);
  for (const t of r.rows) {
    await pool.query(`INSERT INTO comments (ticket_id, author, body) VALUES ($1,'Sistem',$2)`,
      [t.id, `Talep ${AUTO_CLOSE_DAYS} gün içinde itiraz gelmediği için otomatik kapatıldı`]);
  }
  return r.rows.length;
}

// 4) Günlük özet: hafta içi 08.30'dan sonra günde bir kez
async function buildDigest(pool) {
  const one = async sql => (await pool.query(sql)).rows[0];
  const y = await one(`SELECT COUNT(*)::int AS n FROM tickets WHERE created_at >= date_trunc('day', NOW()) - INTERVAL '1 day' AND created_at < date_trunc('day', NOW())`);
  const open = await one(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE assignee_id IS NULL)::int AS unassigned,
      COUNT(*) FILTER (WHERE priority = 'Acil')::int AS urgent FROM tickets WHERE status <> 'Çözüldü'`);
  const late = (await pool.query(`SELECT id, title, priority, due_date FROM tickets
      WHERE status <> 'Çözüldü' AND due_date IS NOT NULL AND due_date < NOW() + INTERVAL '8 hours'
      ORDER BY due_date LIMIT 5`)).rows;
  return { yesterday: y.n, open: open.n, unassigned: open.unassigned, urgent: open.urgent, late };
}
async function dailyDigest(pool, force = false) {
  const now = istanbul();
  if (!force) {
    if (['Sat', 'Sun'].includes(now.weekday) || now.mins < 8 * 60 + 30) return null;
    if ((await getState(pool, 'digest_date')) === now.date) return null;
  }
  await setState(pool, 'digest_date', now.date);
  const d = await buildDigest(pool);
  const text = `☀️ Günlük özet: dün ${d.yesterday} yeni talep · ${d.open} açık (${d.urgent} acil, ${d.unassigned} atanmamış) · ${d.late.length} talebin SLA'sı doluyor`;
  const staff = await pool.query(`SELECT id FROM users WHERE role IN ('it','admin') AND COALESCE(is_active, TRUE)`);
  for (const u of staff.rows) await pool.query(`INSERT INTO notifications (user_id, text, type) VALUES ($1,$2,'digest')`, [u.id, text.slice(0, 200)]);
  webhooks.sendDigest(pool, d, text).catch(err => console.warn('Özet webhook hatası:', err.message));
  return d;
}

async function runJobs(pool) {
  await autoClose(pool);
  await dailyDigest(pool);
}

// ------------------------------------------------------------------
// 9) Gelen e-postadan talep (giriş gerektirmez, gizli anahtarla korunur)
// ------------------------------------------------------------------
const inboundUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 5 } });
function inboundRoute(app, ctxRef) {
  app.post('/inbound/email', (req, res, next) => {
    const token = process.env.INBOUND_EMAIL_TOKEN;
    if (!token) return res.status(404).json({ error: 'E-posta ile talep kapalı (INBOUND_EMAIL_TOKEN tanımlı değil)' });
    if ((req.query.token || req.get('X-Inbound-Token')) !== token) return res.status(401).json({ error: 'Geçersiz anahtar' });
    next();
  }, inboundUpload.any(), async (req, res) => {
    const ctx = ctxRef;
    try {
      const b = req.body || {};
      const pick = (...keys) => { for (const k of keys) if (b[k]) return String(b[k]); return ''; };
      const fromRaw = pick('from', 'sender', 'From', 'Sender', 'fromAddress');
      const email = (fromRaw.match(/[^\s<>"]+@[^\s<>"]+/) || [''])[0].toLowerCase();
      const fromName = fromRaw.replace(/<[^>]*>/, '').replace(/"/g, '').trim() || email;
      const subject = pick('subject', 'Subject').trim().slice(0, 120) || '(Konusuz e-posta)';
      const text = pick('text', 'stripped-text', 'body-plain', 'TextBody', 'body', 'Body', 'plain').trim().slice(0, 4000) || '(boş e-posta)';
      if (!email) return res.status(400).json({ error: 'Gönderen adresi bulunamadı' });
      const user = (await ctx.pool.query('SELECT * FROM users WHERE LOWER(email) = $1 AND COALESCE(is_active, TRUE) LIMIT 1', [email])).rows[0] || null;
      const files = (req.files || []).filter(f => f.size > 0);

      // Yanıt e-postası: konuda [TM-0012] varsa mevcut talebe mesaj olarak eklenir
      const ref = subject.match(/TM-?0*(\d+)/i);
      if (ref) {
        const t = (await ctx.pool.query('SELECT * FROM tickets WHERE id = $1', [Number(ref[1])])).rows[0];
        if (t && user && (t.created_by === user.id || t.requester === user.full_name || ['it', 'admin'].includes(user.role))) {
          const c = (await ctx.pool.query('INSERT INTO comments (ticket_id, user_id, author, body) VALUES ($1,$2,$3,$4) RETURNING id',
            [t.id, user.id, user.full_name, `✉️ ${text}`])).rows[0];
          await ctx.saveFiles(ctx.pool, files, { ticketId: t.id, commentId: c.id, userId: user.id });
          await ctx.pool.query('UPDATE tickets SET updated_at = NOW() WHERE id = $1', [t.id]);
          await ctx.notify(await ctx.itUserIds(), t.id, `${user.full_name}: e-postayla yanıt · ${code(t.id)}`, user.id);
          return res.json({ ok: true, action: 'comment', ticket: t.id });
        }
      }
      const r = await ctx.pool.query(
        `INSERT INTO tickets (title, category, priority, description, requester, created_by, department, location, source)
         VALUES ($1,'Genel (e-posta)','Orta',$2,$3,$4,$5,$6,'email') RETURNING *`,
        [subject, `${text}\n\n— Gönderen: ${fromName} <${email}>`, user ? user.full_name : fromName.slice(0, 80),
          user ? user.id : null, user ? user.department : null, user ? user.location : null]);
      const t = r.rows[0];
      await ctx.saveFiles(ctx.pool, files, { ticketId: t.id, userId: user ? user.id : null });
      await sla.setSLATargets(ctx.pool, t.id);
      await ctx.notify(await ctx.itUserIds(), t.id, `✉️ E-postadan yeni talep: ${code(t.id)} · ${subject}`, null);
      ctx.fire(t, 'ticket_created');
      res.json({ ok: true, action: 'created', ticket: t.id, code: code(t.id) });
    } catch (err) {
      console.error('Gelen e-posta hatası:', err);
      res.status(500).json({ error: 'Talep oluşturulamadı' });
    }
  });
}

// ------------------------------------------------------------------
// Giriş gerektiren sayfalar
// ------------------------------------------------------------------
function routes(app, ctx) {
  const { pool, wrap, requireIT, requireStaff, requireAdmin, isAgent, getTicket, note, log, notify, fire, agentAudience, clean, MESSAGES } = ctx;
  Object.assign(MESSAGES, {
    profile: 'Profil bilgileriniz kaydedildi.', password: 'Parolanız değiştirildi.',
    feedback: 'Değerlendirmeniz için teşekkürler, talep kapatıldı.', reopened: 'Talep yeniden açıldı, IT ekibine iletildi.',
    linkedTicket: 'Talepler bağlandı.', merged: 'Talep ana talebe birleştirildi.', unlinked: 'Bağlantı kaldırıldı.'
  });

  // ---- 1) Profil ----
  app.get('/profile', wrap(async (req, res) => {
    const u = (await pool.query('SELECT id, username, full_name, title, email, phone, department, location, role, last_login, totp_enabled, totp_secret, remote_id FROM users WHERE id = $1', [req.user.id])).rows[0];
    // 2FA kurulumu başlatıldıysa (gizli anahtar var, henüz açılmadı) QR gösterilir
    let totpQr = null;
    if (u.totp_secret && !u.totp_enabled) {
      totpQr = await require('qrcode').toDataURL(require('../lib/totp').otpauthUrl(u.totp_secret, u.username), { margin: 1, width: 220 });
    }
    const totpKey = u.totp_secret && !u.totp_enabled ? u.totp_secret.replace(/(.{4})/g, '$1 ').trim() : null;
    delete u.totp_secret;
    const licenses = (await pool.query(`SELECT l.name, l.vendor, l.expires_at FROM license_assignments la JOIN licenses l ON l.id = la.license_id
      WHERE la.user_id = $1 ORDER BY l.name`, [req.user.id]).catch(() => ({ rows: [] }))).rows;
    const myAssets = (await pool.query('SELECT asset_tag, name, type, serial_number FROM assets WHERE assigned_to = $1 ORDER BY type, name', [req.user.id])).rows;
    const stats = (await pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status <> 'Çözüldü')::int AS open
      FROM tickets WHERE created_by = $1 OR requester = $2`, [req.user.id, req.user.full_name])).rows[0];
    res.render('profile', { u, myAssets, stats, totpQr, totpKey, licenses, pushEnabled: require('../lib/push').enabled(), errors: {}, query: req.query, msg: MESSAGES[req.query.ok] || null });
  }));

  app.post('/profile', wrap(async (req, res) => {
    const email = clean(req.body.email, 120).toLowerCase();
    const errors = {};
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Geçerli bir e-posta adresi girin.';
    if (email && !errors.email) {
      const dup = await pool.query('SELECT 1 FROM users WHERE LOWER(email) = $1 AND id <> $2', [email, req.user.id]);
      if (dup.rows.length) errors.email = 'Bu e-posta başka bir hesapta kayıtlı.';
    }
    if (Object.keys(errors).length) return res.redirect('/profile?err=' + encodeURIComponent(errors.email));
    const rid = require('./remote-incidents').cleanRemoteId(req.body.remote_id);
    if (rid === undefined) return res.redirect('/profile?err=' + encodeURIComponent('AnyDesk kodu geçersiz (9-10 haneli sayı olmalı).'));
    await pool.query('UPDATE users SET email = $1, phone = $2, location = COALESCE(NULLIF($3, \'\'), location), remote_id = $5 WHERE id = $4',
      [email || null, clean(req.body.phone, 30) || null, clean(req.body.location, 100), req.user.id, rid]);
    res.redirect('/profile?ok=profile');
  }));

  app.post('/profile/password', wrap(async (req, res) => {
    const u = (await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])).rows[0];
    const cur = String(req.body.current || ''), pw = String(req.body.password || ''), pw2 = String(req.body.password2 || '');
    let err = null;
    if (!verifyPassword(cur, u.password_hash)) err = 'Mevcut parola hatalı.';
    else if (pw.length < 8) err = 'Yeni parola en az 8 karakter olmalı.';
    else if (pw !== pw2) err = 'Yeni parolalar eşleşmiyor.';
    else if (pw === cur) err = 'Yeni parola eskisiyle aynı olamaz.';
    if (err) return res.redirect('/profile?pwerr=' + encodeURIComponent(err) + '#password');
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashPassword(pw), req.user.id]);
    res.redirect('/profile?ok=password');
  }));

  // ---- İki adımlı doğrulama (2FA) ----
  const totp = require('../lib/totp');
  Object.assign(MESSAGES, { tfaon: 'İki adımlı doğrulama açıldı.', tfaoff: 'İki adımlı doğrulama kapatıldı.' });
  app.post('/profile/2fa/setup', wrap(async (req, res) => {
    await pool.query('UPDATE users SET totp_secret = $1, totp_enabled = FALSE WHERE id = $2', [totp.newSecret(), req.user.id]);
    res.redirect('/profile#tfa');
  }));
  app.post('/profile/2fa/enable', wrap(async (req, res) => {
    const u = (await pool.query('SELECT totp_secret FROM users WHERE id = $1', [req.user.id])).rows[0];
    if (!u.totp_secret || !totp.verify(u.totp_secret, req.body.code)) return res.redirect('/profile?tfaerr=' + encodeURIComponent('Kod hatalı, tekrar deneyin.') + '#tfa');
    await pool.query('UPDATE users SET totp_enabled = TRUE WHERE id = $1', [req.user.id]);
    res.redirect('/profile?ok=tfaon#tfa');
  }));
  app.post('/profile/2fa/disable', wrap(async (req, res) => {
    const u = (await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id])).rows[0];
    if (!verifyPassword(String(req.body.password || ''), u.password_hash)) return res.redirect('/profile?tfaerr=' + encodeURIComponent('Parola hatalı.') + '#tfa');
    await pool.query('UPDATE users SET totp_enabled = FALSE, totp_secret = NULL WHERE id = $1', [req.user.id]);
    res.redirect('/profile?ok=tfaoff#tfa');
  }));

  // ---- 2) Memnuniyet anketi + onayla / yeniden aç ----
  const isRequester = (t, user) => t.created_by === user.id || t.requester === user.full_name;

  app.post('/tickets/:id/feedback', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    if (!isRequester(t, req.user) || t.status !== 'Çözüldü') return res.status(400).send('Bu talep değerlendirilemez.');
    const rating = Math.round(Number(req.body.rating));
    if (!(rating >= 1 && rating <= 5)) return res.redirect('/tickets/' + t.id + '?err=rating');
    const feedback = clean(req.body.feedback, 1000) || null;
    const reason = rating <= 2 && require('./remote-incidents').LOW_REASONS.includes(req.body.reason) ? req.body.reason : null;
    await pool.query(`INSERT INTO satisfaction_surveys (ticket_id, rating, feedback, reason) VALUES ($1,$2,$3,$4)
      ON CONFLICT (ticket_id) DO UPDATE SET rating = EXCLUDED.rating, feedback = EXCLUDED.feedback, reason = EXCLUDED.reason, created_at = NOW()`, [t.id, rating, feedback, reason]);
    // Düşük puan → birim yöneticisi, sistem yöneticisi ve sorumlu uzmana ayrıca uyarı
    if (rating <= 2) {
      const mgrs = (await pool.query(`SELECT id FROM users WHERE COALESCE(is_active, TRUE) AND (role = 'admin' OR (role = 'manager' AND department = $1))`,
        [t.department || ''])).rows.map(r => r.id);
      await notify([...mgrs, t.assignee_user_id], t.id, `⚠️ Düşük puan (${rating}/5): ${code(t.id)} · ${reason || 'neden belirtilmedi'}${feedback ? ' · "' + feedback.slice(0, 60) + '"' : ''}`, req.user.id);
    }
    await pool.query('UPDATE tickets SET closed_at = COALESCE(closed_at, NOW()) WHERE id = $1', [t.id]);
    await note(t.id, `Talep sahibi çözümü onayladı (${'★'.repeat(rating)}${'☆'.repeat(5 - rating)})`, req.user);
    log(req, t.id, 'Değerlendirme', null, `${rating}/5${feedback ? ' · ' + feedback : ''}`);
    await notify(await agentAudience(t), t.id, `${code(t.id)} değerlendirildi: ${rating}/5`, req.user.id);
    res.redirect('/tickets/' + t.id + '?ok=feedback');
  }));

  app.post('/tickets/:id/reopen', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    if (!isRequester(t, req.user) || t.status !== 'Çözüldü' || t.closed_at) return res.status(400).send('Bu talep yeniden açılamaz.');
    const why = clean(req.body.reason, 1000);
    await pool.query(`UPDATE tickets SET status = 'İşlemde', resolved_at = NULL, closed_at = NULL, updated_at = NOW() WHERE id = $1`, [t.id]);
    await note(t.id, 'Durum: Çözüldü → İşlemde (talep sahibi: sorun devam ediyor)', req.user);
    if (why) await pool.query('INSERT INTO comments (ticket_id, user_id, author, body) VALUES ($1,$2,$3,$4)', [t.id, req.user.id, req.user.full_name, why]);
    log(req, t.id, 'Yeniden açıldı', 'Çözüldü', 'İşlemde');
    await notify(await agentAudience(t), t.id, `🔁 ${code(t.id)} yeniden açıldı: sorun devam ediyor`, req.user.id);
    await sla.setSLATargets(pool, t.id);
    fire({ ...t, status: 'İşlemde' }, 'status_changed');
    res.redirect('/tickets/' + t.id + '?ok=reopened');
  }));

  // ---- 5) Talep bağlama / birleştirme (yalnızca IT) ----
  app.post('/tickets/:id/link', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const m = String(req.body.parent || '').match(/^(?:tm-?)?0*(\d+)$/i);
    const parent = m ? await getTicket(m[1], req.user) : null;
    if (!parent || parent.id === t.id) return res.redirect('/tickets/' + t.id + '?err=parent');
    if (parent.parent_ticket_id === t.id) return res.redirect('/tickets/' + t.id + '?err=loop');
    const rootId = parent.parent_ticket_id || parent.id; // zincir yerine tek seviye
    await pool.query('UPDATE tickets SET parent_ticket_id = $1, updated_at = NOW() WHERE id = $2', [rootId, t.id]);
    await pool.query('UPDATE tickets SET parent_ticket_id = $1 WHERE parent_ticket_id = $2', [rootId, t.id]);
    const merge = req.body.mode === 'merge';
    if (merge) {
      await pool.query(`UPDATE tickets SET status = 'Çözüldü', resolved_at = NOW(), closed_at = NOW() WHERE id = $1`, [t.id]);
      await note(t.id, `${code(rootId)} ile birleştirildi; takip ana talepten yapılacak`, req.user);
      await note(rootId, `${code(t.id)} bu talebe birleştirildi (${t.requester})`, req.user);
      await notify([t.created_by], t.id, `${code(t.id)} talebiniz ${code(rootId)} ile birleştirildi`, req.user.id);
      log(req, t.id, 'Birleştirildi', null, code(rootId));
    } else {
      await note(t.id, `${code(rootId)} ana talebine bağlandı`, req.user);
      log(req, t.id, 'Talep bağlandı', null, code(rootId));
    }
    res.redirect('/tickets/' + t.id + '?ok=' + (merge ? 'merged' : 'linkedTicket'));
  }));

  app.post('/tickets/:id/unlink', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    await pool.query('UPDATE tickets SET parent_ticket_id = NULL WHERE id = $1', [t.id]);
    log(req, t.id, 'Bağlantı kaldırıldı', t.parent_ticket_id ? code(t.parent_ticket_id) : null, null);
    res.redirect('/tickets/' + t.id + '?ok=unlinked');
  }));

  // ---- 6) Duyurular (yönetim) ----
  app.get('/api/announcements', requireAdmin, wrap(async (req, res) => {
    res.json((await pool.query(`SELECT a.*, u.full_name AS author FROM announcements a LEFT JOIN users u ON u.id = a.created_by ORDER BY a.id DESC LIMIT 50`)).rows);
  }));
  app.post('/api/announcements', requireAdmin, wrap(async (req, res) => {
    const message = clean(req.body.message, 300);
    const level = ['info', 'warning', 'danger'].includes(req.body.level) ? req.body.level : 'info';
    const ts = v => (v && !isNaN(new Date(v)) ? new Date(v) : null);
    if (message.length < 3) return res.status(400).json({ error: 'Duyuru metni gerekli' });
    const r = await pool.query(`INSERT INTO announcements (message, level, starts_at, ends_at, created_by) VALUES ($1,$2,COALESCE($3, NOW()),$4,$5) RETURNING *`,
      [message, level, ts(req.body.starts_at), ts(req.body.ends_at), req.user.id]);
    ctx.clearAnnouncementCache();
    res.json(r.rows[0]);
  }));
  app.post('/api/announcements/:id/toggle', requireAdmin, wrap(async (req, res) => {
    await pool.query('UPDATE announcements SET is_active = NOT is_active WHERE id = $1', [req.params.id]);
    ctx.clearAnnouncementCache();
    res.json({ ok: true });
  }));
  app.delete('/api/announcements/:id', requireAdmin, wrap(async (req, res) => {
    await pool.query('DELETE FROM announcements WHERE id = $1', [req.params.id]);
    ctx.clearAnnouncementCache();
    res.json({ ok: true });
  }));
  // Günlük özeti hemen gönder (test için)
  app.post('/api/digest/send', requireAdmin, wrap(async (req, res) => res.json({ ok: true, digest: await dailyDigest(pool, true) })));

  // ---- 7) Zimmet geçmişi + tutanak ----
  app.get('/api/assets/:id/history', requireIT, wrap(async (req, res) => {
    res.json((await pool.query(
      `SELECT h.*, f.full_name AS from_name, t.full_name AS to_name, c.full_name AS by_name FROM asset_history h
       LEFT JOIN users f ON f.id = h.from_user LEFT JOIN users t ON t.id = h.to_user LEFT JOIN users c ON c.id = h.changed_by
       WHERE h.asset_id = $1 ORDER BY h.id DESC`, [req.params.id])).rows);
  }));

  app.get('/assets/:id/tutanak', requireIT, wrap(async (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const a = (await pool.query(
      `SELECT a.*, u.full_name, u.title AS user_title, u.department AS user_department, u.location AS user_location
       FROM assets a LEFT JOIN users u ON u.id = a.assigned_to WHERE a.id = $1`, [req.params.id])).rows[0];
    if (!a) return next();
    const last = (await pool.query(
      `SELECT h.created_at, f.full_name AS from_name FROM asset_history h LEFT JOIN users f ON f.id = h.from_user
       WHERE h.asset_id = $1 ORDER BY h.id DESC LIMIT 1`, [a.id])).rows[0];
    res.render('tutanak', { a, last, by: req.user, now: new Date() });
  }));

  // ---- 8) Mağaza / lokasyon raporu ----
  const monthRange = m => {
    const ok = /^\d{4}-\d{2}$/.test(m || '');
    const start = ok ? new Date(m + '-01T00:00:00') : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return { start, end, label: start.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }) };
  };
  async function locationReport(user, month) {
    const { start, end, label } = monthRange(month);
    const params = [start, end];
    const s = ctx.scope(user, params);
    const W = `t.created_at >= $1 AND t.created_at < $2${s ? ' AND ' + s : ''}`;
    const rows = (await pool.query(
      `SELECT COALESCE(NULLIF(t.location,''), 'Belirtilmemiş') AS location, COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE t.status <> 'Çözüldü')::int AS open,
         COUNT(*) FILTER (WHERE t.priority = 'Acil')::int AS urgent,
         ROUND(AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 60) FILTER (WHERE t.resolved_at IS NOT NULL))::int AS avg_minutes,
         COUNT(*) FILTER (WHERE (t.resolved_at > t.due_date) OR (t.resolved_at IS NULL AND t.due_date < NOW()))::int AS sla_breached,
         ROUND(AVG(s.rating)::numeric, 1) AS rating
       FROM tickets t LEFT JOIN satisfaction_surveys s ON s.ticket_id = t.id WHERE ${W}
       GROUP BY 1 ORDER BY total DESC`, params)).rows;
    const byDevice = (await pool.query(
      `SELECT a.type, COUNT(DISTINCT t.id)::int AS n FROM tickets t JOIN asset_tickets at ON at.ticket_id = t.id
       JOIN assets a ON a.id = at.asset_id WHERE ${W} GROUP BY a.type ORDER BY n DESC`, params)).rows;
    const byCategory = (await pool.query(
      `SELECT COALESCE(sc.name, t.category) AS name, COUNT(*)::int AS n FROM tickets t LEFT JOIN categories sc ON sc.id = t.subcategory_id
       WHERE ${W} GROUP BY 1 ORDER BY n DESC LIMIT 8`, params)).rows;
    const [sat] = (await pool.query(`SELECT ROUND(AVG(s.rating)::numeric, 1) AS avg, COUNT(*)::int AS n FROM satisfaction_surveys s
       JOIN tickets t ON t.id = s.ticket_id WHERE ${W}`, params)).rows;
    return { label, rows, byDevice, byCategory, satisfaction: sat };
  }
  app.get('/api/reports/locations', requireStaff, wrap(async (req, res) => res.json(await locationReport(req.user, req.query.month))));

  app.get('/reports/monthly.csv', requireStaff, wrap(async (req, res) => {
    const { start, end } = monthRange(req.query.month);
    const rep = await locationReport(req.user, req.query.month);
    const params = [start, end];
    const s = ctx.scope(req.user, params);
    const list = (await pool.query(
      `SELECT t.id, t.title, t.category, sc.name AS sub, t.priority, t.status, t.requester, t.department, t.location, t.team,
         a.name AS assignee, t.created_at, t.resolved_at, t.due_date, sv.rating
       FROM tickets t LEFT JOIN categories sc ON sc.id = t.subcategory_id LEFT JOIN agents a ON a.id = t.assignee_id
       LEFT JOIN satisfaction_surveys sv ON sv.ticket_id = t.id
       WHERE t.created_at >= $1 AND t.created_at < $2${s ? ' AND ' + s : ''} ORDER BY t.id`, params)).rows;
    const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const f = d => (d ? new Date(d).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '');
    const lines = [[`Aylık rapor: ${rep.label}`].map(cell).join(';'), '',
      ['Lokasyon', 'Toplam', 'Açık', 'Acil', 'Ort. çözüm (dk)', 'SLA ihlali', 'Memnuniyet'].map(cell).join(';'),
      ...rep.rows.map(r => [r.location, r.total, r.open, r.urgent, r.avg_minutes, r.sla_breached, r.rating].map(cell).join(';')), '',
      ['No', 'Konu', 'Kategori', 'Alt kategori', 'Öncelik', 'Durum', 'Talep sahibi', 'Departman', 'Lokasyon', 'Ekip', 'Sorumlu',
        'Açılış', 'Çözüm', 'SLA hedefi', 'Puan'].map(cell).join(';'),
      ...list.map(t => [code(t.id), t.title, t.category, t.sub, t.priority, t.status, t.requester, t.department, t.location, t.team,
        t.assignee, f(t.created_at), f(t.resolved_at), f(t.due_date), t.rating].map(cell).join(';'))];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aylik-rapor-${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}.csv"`);
    res.send('﻿' + lines.join('\r\n'));
  }));
}

module.exports = { routes, inboundRoute, runJobs, autoClose, dailyDigest, AUTO_CLOSE_DAYS };
