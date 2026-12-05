// JSON API (arayüzdeki dinamik bileşenler için)
const express = require('express');
const categories = require('../lib/categories');
const cannedResponses = require('../lib/canned-responses');
const kb = require('../lib/knowledge-base');
const sla = require('../lib/sla');
const assets = require('../lib/assets');
const timeTracking = require('../lib/time-tracking');
const audit = require('../lib/audit');
const webhooks = require('../lib/webhooks');
const { acceptFiles, saveFiles } = require('../middleware/upload');
const { hashPassword } = require('../lib/auth');

// Troy mağaza / lokasyon listesi
const LOCATIONS = [
  'Lojistik', 'Vadi İst.', 'Mavibahçe', 'Meydan', 'Antalya', 'Alanya',
  'Aydın', 'Florya', 'Koru Florya', 'İzmir İstinyePark', 'Troy Bursa',
  'Sakarya', 'İzmit', 'Şanlıurfa', 'Merkez', 'Akbatı', 'Eskişehir',
  'Agora', 'Ankara', 'Galataport', 'Marmarapark', 'Kozyatağı', 'Denizli',
  'İst. İstinyePark', 'City\'s', 'Kanyon'
].sort((a, b) => a.localeCompare(b, 'tr'));

function createAPIRoutes(pool, ctx) {
  const { getTicket, isAgent, isStaff, isAdmin, scope, log, notify, fire, suggestArticles } = ctx;
  const router = express.Router();

  const requireIT = (req, res, next) => isAgent(req.user) ? next() : res.status(403).json({ error: 'Bu işlem için IT yetkisi gerekli' });
  const requireStaff = (req, res, next) => isStaff(req.user) ? next() : res.status(403).json({ error: 'Yetki yok' });
  const requireAdmin = (req, res, next) => isAdmin(req.user) ? next() : res.status(403).json({ error: 'Bu işlem için Sistem Yöneticisi yetkisi gerekli' });
  // Talebe erişim kontrolü (kullanıcı başkasının talebine API'den de ulaşamaz)
  const ticketAccess = async (req, res, next) => {
    try {
      req.ticket = await getTicket(req.params.id, req.user);
      if (!req.ticket) return res.status(404).json({ error: 'Talep bulunamadı' });
      next();
    } catch (e) { next(e); }
  };
  const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(err => {
    console.error(err);
    res.status(500).json({ error: err.publicMessage || 'İşlem başarısız' });
  });
  const id = v => (/^\d+$/.test(String(v)) ? Number(v) : null);
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

  // ============ KATEGORİLER ============
  router.get('/categories', h(async (req, res) => res.json(await categories.getCategoryTree(pool))));
  router.get('/categories/:id/fields', h(async (req, res) => res.json(await categories.getCategoryFields(pool, id(req.params.id)))));
  router.post('/categories', requireAdmin, h(async (req, res) => {
    const name = str(req.body.name, 100);
    if (!name) return res.status(400).json({ error: 'Ad gerekli' });
    res.json(await categories.createCategory(pool, {
      name, description: str(req.body.description, 300) || null, icon: str(req.body.icon, 10) || null,
      parent_id: id(req.body.parent_id), sort_order: Number(req.body.sort_order) || 0
    }));
  }));
  router.put('/categories/:id', requireAdmin, h(async (req, res) => {
    const r = await pool.query(
      `UPDATE categories SET name = COALESCE(NULLIF($1,''), name), description = $2, icon = $3, parent_id = $4
       WHERE id = $5 RETURNING *`,
      [str(req.body.name, 100), str(req.body.description, 300) || null, str(req.body.icon, 10) || null, id(req.body.parent_id), id(req.params.id)]);
    res.json(r.rows[0] || {});
  }));
  router.delete('/categories/:id', requireAdmin, h(async (req, res) => {
    // Talepler kategori geçmişini korusun diye silmek yerine pasifleştirilir
    await pool.query('UPDATE categories SET is_active = FALSE WHERE id = $1 OR parent_id = $1', [id(req.params.id)]);
    res.json({ success: true });
  }));

  // ============ EK DOSYALAR ============
  router.get('/tickets/:id/attachments', ticketAccess, h(async (req, res) => {
    const r = await pool.query(
      `SELECT a.id, a.original_name, a.mime_type, a.file_size, a.created_at, u.full_name AS uploader_name
       FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by LEFT JOIN comments c ON c.id = a.comment_id
       WHERE a.ticket_id = $1 AND (COALESCE(c.is_internal, FALSE) = FALSE OR $2) ORDER BY a.id`, [req.ticket.id, isAgent(req.user)]);
    res.json(r.rows.map(a => ({ ...a, url: '/attachments/' + a.id })));
  }));
  router.post('/tickets/:id/attachments', ticketAccess, acceptFiles('files'), h(async (req, res) => {
    if (req.uploadError) return res.status(400).json({ error: req.uploadError });
    if (!req.files.length) return res.status(400).json({ error: 'Dosya seçilmedi' });
    const saved = await saveFiles(pool, req.files, { ticketId: req.ticket.id, userId: req.user.id });
    log(req, req.ticket.id, 'Dosya eklendi', null, saved.map(f => f.original_name).join(', '));
    res.json({ success: true, attachments: saved });
  }));
  router.delete('/attachments/:id', h(async (req, res) => {
    const a = (await pool.query('SELECT * FROM attachments WHERE id = $1', [id(req.params.id)])).rows[0];
    if (!a || !(await getTicket(a.ticket_id, req.user))) return res.status(404).json({ error: 'Bulunamadı' });
    if (!isAgent(req.user) && a.uploaded_by !== req.user.id) return res.status(403).json({ error: 'Yetki yok' });
    await pool.query('DELETE FROM attachments WHERE id = $1', [a.id]);
    log(req, a.ticket_id, 'Dosya silindi', a.original_name, null);
    res.json({ success: true });
  }));

  // ============ İÇ NOTLAR (yalnızca IT; son kullanıcıya görünmez) ============
  router.get('/tickets/:id/internal-notes', requireIT, ticketAccess, h(async (req, res) => {
    const r = await pool.query(
      `SELECT c.id, c.author AS author_name, c.body AS note, c.created_at FROM comments c
       WHERE c.ticket_id = $1 AND c.is_internal = TRUE ORDER BY c.id DESC`, [req.ticket.id]);
    res.json(r.rows);
  }));
  router.post('/tickets/:id/internal-notes', requireIT, ticketAccess, h(async (req, res) => {
    const body = str(req.body.note, 2000);
    if (!body) return res.status(400).json({ error: 'Not boş olamaz' });
    const r = await pool.query(
      `INSERT INTO comments (ticket_id, user_id, author, body, is_internal) VALUES ($1,$2,$3,$4,TRUE)
       RETURNING id, author AS author_name, body AS note, created_at`, [req.ticket.id, req.user.id, req.user.full_name, body]);
    log(req, req.ticket.id, 'İç not eklendi', null, null);
    res.json(r.rows[0]);
  }));

  // ============ SLA ============
  router.get('/tickets/:id/sla', ticketAccess, h(async (req, res) => {
    const s = await sla.checkSLAStatus(pool, req.ticket.id);
    res.json({ ...s, first_response_due: req.ticket.first_response_due, first_response_at: req.ticket.first_response_at });
  }));
  router.get('/sla/policies', requireStaff, h(async (req, res) => res.json(await sla.getAllSLAPolicies(pool))));
  router.post('/sla/policies', requireAdmin, h(async (req, res) => {
    const d = {
      name: str(req.body.name, 100), priority: str(req.body.priority, 10) || null,
      first: Number(req.body.first_response_minutes) || null, res: Number(req.body.resolution_minutes) || null,
      work: req.body.work_hours_only !== false && req.body.work_hours_only !== 'false'
    };
    if (!d.name) return res.status(400).json({ error: 'Ad gerekli' });
    const pid = id(req.body.id);
    const r = pid
      ? await pool.query(`UPDATE sla_policies SET name=$1, priority=$2, first_response_minutes=$3, resolution_minutes=$4, work_hours_only=$5
          WHERE id=$6 RETURNING *`, [d.name, d.priority, d.first, d.res, d.work, pid])
      : await pool.query(`INSERT INTO sla_policies (name, priority, first_response_minutes, resolution_minutes, work_hours_only)
          VALUES ($1,$2,$3,$4,$5) RETURNING *`, [d.name, d.priority, d.first, d.res, d.work]);
    res.json(r.rows[0]);
  }));
  router.delete('/sla/policies/:id', requireAdmin, h(async (req, res) => {
    await pool.query('UPDATE sla_policies SET is_active = FALSE WHERE id = $1', [id(req.params.id)]);
    res.json({ success: true });
  }));

  // ============ BENZER TALEPLER ============
  router.get('/tickets/:id/similar', ticketAccess, h(async (req, res) => {
    const t = req.ticket;
    const kw = ctx.keywords(t.title);
    if (!kw.length) return res.json([]);
    const params = [t.id, kw, t.category];
    const s = scope(req.user, params);
    const r = await pool.query(
      `SELECT t.id, t.title, t.status, t.created_at FROM tickets t
       WHERE t.id <> $1 AND (t.title ILIKE ANY($2::text[]) OR t.description ILIKE ANY($2::text[]))${s ? ' AND ' + s : ''}
       ORDER BY (t.category = $3) DESC, t.created_at DESC LIMIT 5`, params);
    res.json(r.rows);
  }));

  // ============ HAZIR YANITLAR ============
  router.get('/canned-responses', requireIT, h(async (req, res) => res.json(await cannedResponses.getAllCannedResponses(pool, req.query.category))));
  router.get('/canned-responses/search', requireIT, h(async (req, res) => res.json(await cannedResponses.searchCannedResponses(pool, str(req.query.q, 80)))));
  router.get('/canned-responses/:id', requireIT, h(async (req, res) => {
    const r = await cannedResponses.getCannedResponseById(pool, id(req.params.id));
    if (!r) return res.status(404).json({ error: 'Hazır yanıt bulunamadı' });
    res.json(r);
  }));
  router.post('/canned-responses/:id/use', requireIT, h(async (req, res) => {
    await cannedResponses.incrementUsageCount(pool, id(req.params.id));
    res.json({ success: true });
  }));
  const cannedData = b => ({ title: str(b.title, 100), category: str(b.category, 50) || null, body: str(b.body, 4000), shortcut: str(b.shortcut, 30) || null });
  router.post('/canned-responses', requireIT, h(async (req, res) => {
    const d = cannedData(req.body);
    if (!d.title || !d.body) return res.status(400).json({ error: 'Başlık ve metin gerekli' });
    res.json(await cannedResponses.createCannedResponse(pool, d, req.user.id));
  }));
  router.put('/canned-responses/:id', requireIT, h(async (req, res) => res.json(await cannedResponses.updateCannedResponse(pool, id(req.params.id), cannedData(req.body)))));
  router.delete('/canned-responses/:id', requireIT, h(async (req, res) => {
    await cannedResponses.deleteCannedResponse(pool, id(req.params.id));
    res.json({ success: true });
  }));

  // ============ BİLGİ BANKASI ============
  router.get('/kb/articles', h(async (req, res) => {
    const list = isAgent(req.user) && !req.query.category_id ? await kb.getAllArticles(pool) : await kb.getPublishedArticles(pool, id(req.query.category_id));
    res.json(list.slice(0, Number(req.query.limit) || 100));
  }));
  // Talep başlığı yazılırken ilgili rehberleri öner
  router.get('/kb/search', h(async (req, res) => {
    const q = str(req.query.q, 120);
    if (q.length < 3) return res.json([]);
    res.json(await suggestArticles(q, Math.min(5, Number(req.query.limit) || 3)));
  }));
  router.get('/kb/articles/search', h(async (req, res) => res.json(await kb.searchArticles(pool, str(req.query.q, 80)))));
  router.get('/kb/popular', h(async (req, res) => res.json(await kb.getPopularArticles(pool, Math.min(20, Number(req.query.limit) || 5)))));
  router.get('/kb/helpful', h(async (req, res) => res.json(await kb.getMostHelpfulArticles(pool, Math.min(20, Number(req.query.limit) || 5)))));
  router.get('/kb/stats', requireIT, h(async (req, res) => res.json(await kb.getKBStats(pool))));

  // ============ VARLIKLAR / ENVANTER ============
  const assetData = b => ({
    asset_tag: str(b.asset_tag, 50), name: str(b.name, 100), type: str(b.type, 50), brand: str(b.brand, 50),
    model: str(b.model, 100), serial_number: str(b.serial_number, 100) || null, status: str(b.status, 20) || 'active',
    location: str(b.location || b.location_id, 100) || null, department: str(b.department, 50) || null,
    assigned_to: id(b.assigned_to), purchase_date: b.purchase_date || null, warranty_expiry: b.warranty_expiry || null,
    notes: str(b.notes, 1000) || null,
    remote_id: require('./remote-incidents').cleanRemoteId(b.remote_id) || null
  });
  router.get('/assets', requireIT, h(async (req, res) => res.json(await assets.getAllAssets(pool, req.query))));
  router.get('/assets/search', requireIT, h(async (req, res) => res.json(await assets.searchAssets(pool, str(req.query.q, 80)))));
  router.get('/assets/export', requireIT, h(async (req, res) => {
    const list = await assets.getAllAssets(pool, {});
    const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['Etiket', 'Ad', 'Tip', 'Marka', 'Model', 'Seri No', 'Durum', 'Zimmetli', 'Lokasyon', 'Departman', 'Garanti'];
    const rows = list.map(a => [a.asset_tag, a.name, a.type, a.brand, a.model, a.serial_number, a.status, a.assigned_to_name,
      a.location, a.department, a.warranty_expiry ? new Date(a.warranty_expiry).toLocaleDateString('tr-TR') : ''].map(cell).join(';'));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="varliklar.csv"');
    res.send('﻿' + [head.map(cell).join(';'), ...rows].join('\r\n'));
  }));
  router.get('/assets/:id', requireIT, h(async (req, res) => {
    const a = await assets.getAssetById(pool, id(req.params.id));
    if (!a) return res.status(404).json({ error: 'Zimmet kaydı bulunamadı' });
    res.json(a);
  }));
  router.get('/assets/:id/tickets', requireIT, h(async (req, res) => {
    const r = await pool.query(
      `SELECT DISTINCT ON (t.id) t.id, t.title, t.status, t.created_at FROM tickets t
       LEFT JOIN asset_tickets at ON at.ticket_id = t.id AND at.asset_id = $1
       WHERE at.id IS NOT NULL OR t.created_by = (SELECT assigned_to FROM assets WHERE id = $1)
       ORDER BY t.id DESC LIMIT 20`, [id(req.params.id)]);
    res.json(r.rows);
  }));
  router.post('/assets', requireIT, h(async (req, res) => {
    const d = assetData(req.body);
    if (!d.asset_tag || !d.name || !d.type) return res.status(400).json({ error: 'Etiket, ad ve tip gerekli' });
    try {
      const a = await assets.createAsset(pool, d);
      if (d.remote_id) await pool.query('UPDATE assets SET remote_id = $1 WHERE id = $2', [d.remote_id, a.id]);
      if (a.assigned_to) await pool.query('INSERT INTO asset_history (asset_id, to_user, changed_by, note) VALUES ($1,$2,$3,$4)', [a.id, a.assigned_to, req.user.id, 'Yeni zimmet']);
      res.json(a);
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'Bu etiket veya seri numarası zaten kayıtlı' });
      throw e;
    }
  }));
  router.put('/assets/:id', requireIT, h(async (req, res) => {
    const d = assetData(req.body);
    const before = (await pool.query('SELECT assigned_to FROM assets WHERE id = $1', [id(req.params.id)])).rows[0];
    const r = await pool.query(
      `UPDATE assets SET asset_tag=$1, name=$2, type=$3, brand=$4, model=$5, serial_number=$6, status=$7, location=$8,
         department=$9, assigned_to=$10, purchase_date=$11, warranty_expiry=$12, notes=$13, remote_id=$15, updated_at=NOW() WHERE id=$14 RETURNING *`,
      [d.asset_tag, d.name, d.type, d.brand, d.model, d.serial_number, d.status, d.location, d.department, d.assigned_to,
        d.purchase_date, d.warranty_expiry, d.notes, id(req.params.id), d.remote_id]);
    // Zimmet devri: önceki ve yeni sahip geçmişe yazılır
    if (before && r.rows[0] && (before.assigned_to || null) !== (d.assigned_to || null)) {
      await pool.query('INSERT INTO asset_history (asset_id, from_user, to_user, changed_by, note) VALUES ($1,$2,$3,$4,$5)',
        [r.rows[0].id, before.assigned_to, d.assigned_to, req.user.id, str(req.body.handover_note, 300) || (d.assigned_to ? 'Zimmet devri' : 'Zimmetten düşüldü')]);
    }
    res.json(r.rows[0] || {});
  }));
  router.delete('/assets/:id', requireIT, h(async (req, res) => {
    await assets.deleteAsset(pool, id(req.params.id));
    res.json({ success: true });
  }));
  router.get('/tickets/:id/assets', requireIT, ticketAccess, h(async (req, res) => {
    const owner = req.ticket.created_by ? await assets.getAssetsByUser(pool, req.ticket.created_by) : [];
    const linked = (await pool.query(
      `SELECT a.* FROM asset_tickets at JOIN assets a ON a.id = at.asset_id WHERE at.ticket_id = $1`, [req.ticket.id])).rows;
    res.json({ owner, linked });
  }));

  // Destek uzmanı / sistem yöneticisi hesapları atama listesinde kişi olarak yer alır
  async function ensureAgent(u) {
    const a = (await pool.query('SELECT id FROM agents WHERE user_id = $1', [u.id])).rows[0];
    const active = ['it', 'admin'].includes(u.role) && u.is_active !== false;
    if (a) return pool.query('UPDATE agents SET name = $1, is_active = $2 WHERE id = $3', [u.full_name, active, a.id]).catch(() => {});
    if (active) {
      await pool.query(`INSERT INTO agents (name, user_id) VALUES ($1,$2)
        ON CONFLICT (name) DO UPDATE SET user_id = EXCLUDED.user_id, is_active = TRUE`, [u.full_name, u.id]);
    }
  }

  // ============ KULLANICILAR / UZMANLAR / DEPARTMAN / LOKASYON ============
  router.get('/users', requireIT, h(async (req, res) => {
    const r = await pool.query(
      `SELECT id, username, full_name, title, email, role, department, location, COALESCE(is_active, TRUE) AS is_active, last_login, totp_enabled
       FROM users ORDER BY full_name`);
    res.json(r.rows);
  }));
  router.post('/users', requireAdmin, h(async (req, res) => {
    const d = { username: str(req.body.username, 40).toLowerCase(), full_name: str(req.body.full_name, 80), role: str(req.body.role, 20), title: str(req.body.title, 80) || null, email: str(req.body.email, 120).toLowerCase() || null,
      department: str(req.body.department, 50) || null, location: str(req.body.location, 100) || null, password: String(req.body.password || '') };
    if (!/^[a-z0-9._-]{2,40}$/.test(d.username) || d.full_name.length < 2) return res.status(400).json({ error: 'Kullanıcı adı ve ad soyad gerekli' });
    if (!['user', 'it', 'manager', 'admin'].includes(d.role)) return res.status(400).json({ error: 'Geçersiz rol' });
    if (d.password.length < 6) return res.status(400).json({ error: 'Parola en az 6 karakter olmalı' });
    try {
      const r = await pool.query(
        `INSERT INTO users (username, full_name, role, title, department, location, password_hash, email) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING id, username, full_name, role, title, department, location, email`,
        [d.username, d.full_name, d.role, d.title, d.department, d.location, hashPassword(d.password), d.email]);
      await ensureAgent(r.rows[0]);
      res.json(r.rows[0]);
    } catch (e) {
      if (e.code === '23505') return res.status(400).json({ error: 'Bu kullanıcı adı zaten var' });
      throw e;
    }
  }));
  router.put('/users/:id', requireAdmin, h(async (req, res) => {
    const uid = id(req.params.id);
    const role = str(req.body.role, 20);
    if (!['user', 'it', 'manager', 'admin'].includes(role)) return res.status(400).json({ error: 'Geçersiz rol' });
    if (uid === req.user.id && role !== 'admin') return res.status(400).json({ error: 'Kendi yönetici yetkinizi kaldıramazsınız' });
    const active = req.body.is_active !== false && req.body.is_active !== 'false';
    if (uid === req.user.id && !active) return res.status(400).json({ error: 'Kendi hesabınızı pasifleştiremezsiniz' });
    const fullName = str(req.body.full_name, 80);
    const r = await pool.query(
      `UPDATE users SET role=$1, department=$2, location=$3, is_active=$4, title=$5, full_name=COALESCE(NULLIF($6,''), full_name), email=$7 WHERE id=$8
       RETURNING id, username, full_name, role, title, department, location, is_active, email`,
      [role, str(req.body.department, 50) || null, str(req.body.location, 100) || null, active, str(req.body.title, 80) || null, fullName,
        str(req.body.email, 120).toLowerCase() || null, uid]);
    if (r.rows[0]) await ensureAgent(r.rows[0]);
    if (req.body.reset_2fa === true || req.body.reset_2fa === 'true') {
      await pool.query('UPDATE users SET totp_enabled = FALSE, totp_secret = NULL WHERE id = $1', [uid]);
    }
    if (req.body.password && String(req.body.password).length >= 6) {
      await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashPassword(String(req.body.password)), uid]);
    }
    res.json(r.rows[0] || {});
  }));
  router.get('/agents', requireStaff, h(async (req, res) => {
    res.json((await pool.query('SELECT id, name, user_id, department FROM agents WHERE COALESCE(is_active, TRUE) ORDER BY name')).rows);
  }));
  router.get('/departments', h(async (req, res) => {
    res.json((await pool.query('SELECT id, name, code FROM departments ORDER BY name')).rows);
  }));
  router.get('/locations', h(async (req, res) => res.json(LOCATIONS)));

  // ============ ZAMAN TAKİBİ ============
  router.get('/tickets/:id/time', requireIT, ticketAccess, h(async (req, res) => {
    res.json(await timeTracking.getTimeEntriesForTicket(pool, req.ticket.id));
  }));
  router.post('/tickets/:id/time', requireIT, ticketAccess, h(async (req, res) => {
    const minutes = Math.round(Number(req.body.minutes));
    if (!(minutes > 0 && minutes <= 1440)) return res.status(400).json({ error: 'Süre 1-1440 dakika olmalı' });
    const entry = await timeTracking.addTimeEntry(pool, req.ticket.id, req.user.id, minutes, str(req.body.description, 500) || null, Boolean(req.body.billable));
    log(req, req.ticket.id, 'Zaman kaydı', null, `${minutes} dk`);
    res.json(entry);
  }));

  // ============ PANO (dashboard) ============
  router.get('/reports/dashboard', requireStaff, h(async (req, res) => {
    const end = req.query.end ? new Date(req.query.end) : new Date();
    const start = req.query.start ? new Date(req.query.start) : new Date(Date.now() - 30 * 86400000);
    const params = [isNaN(start) ? new Date(Date.now() - 30 * 86400000) : start, isNaN(end) ? new Date() : end];
    const s = scope(req.user, params);
    const W = `t.created_at BETWEEN $1 AND $2${s ? ' AND ' + s : ''}`;
    const one = async sql => (await pool.query(sql, params)).rows;
    const [fr] = await one(`SELECT AVG(EXTRACT(EPOCH FROM (first_response_at - created_at)) / 60) AS m FROM tickets t WHERE ${W} AND first_response_at IS NOT NULL`);
    const [br] = await one(`SELECT COUNT(DISTINCT b.ticket_id) AS n FROM sla_breaches b JOIN tickets t ON t.id = b.ticket_id
                            WHERE ${W} AND b.breach_type IN ('first_response','resolution')`);
    const byDepartment = await one(`SELECT COALESCE(NULLIF(department,''), 'Belirtilmemiş') AS name, COUNT(*)::int AS count FROM tickets t WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`);
    const byLocation = await one(`SELECT COALESCE(NULLIF(location,''), 'Belirtilmemiş') AS name, COUNT(*)::int AS count FROM tickets t WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`);
    const topRequesters = await one(`SELECT requester AS name, COUNT(*)::int AS count FROM tickets t WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`);
    const [sl] = await one(`SELECT
        COUNT(*) FILTER (WHERE resolved_at IS NOT NULL OR due_date < NOW())::int AS total,
        COUNT(*) FILTER (WHERE resolved_at IS NOT NULL AND resolved_at <= due_date)::int AS within_sla,
        COUNT(*) FILTER (WHERE (resolved_at > due_date) OR (resolved_at IS NULL AND due_date < NOW()))::int AS breached
      FROM tickets t WHERE ${W} AND due_date IS NOT NULL`);
    // Kritik uyarılar: şu an SLA'sı aşılmış / dolmak üzere olan açık talepler
    const ap = [];
    const as = scope(req.user, ap);
    const alerts = (await pool.query(
      `SELECT id, title, priority, due_date, first_response_due, first_response_at, created_at FROM tickets t
       WHERE status <> 'Çözüldü' AND (due_date < NOW() + INTERVAL '2 hours' OR (first_response_at IS NULL AND first_response_due < NOW()))
       ${as ? ' AND ' + as : ''}
       ORDER BY CASE priority WHEN 'Acil' THEN 1 WHEN 'Yüksek' THEN 2 WHEN 'Orta' THEN 3 ELSE 4 END, due_date LIMIT 10`, ap)).rows
      .map(t => {
        const code = 'TM-' + String(t.id).padStart(4, '0');
        const now = Date.now();
        let message;
        if (!t.first_response_at && t.first_response_due && new Date(t.first_response_due) < now) message = 'İlk yanıt süresi aşıldı';
        else if (t.due_date && new Date(t.due_date) < now) message = 'Çözüm süresi aşıldı';
        else message = 'Çözüm süresi 2 saat içinde doluyor';
        return { title: `${code} · ${t.priority}`, message: `${message} — ${t.title}`, ticket_id: t.id };
      });
    res.json({
      firstResponseTime: fr && fr.m ? Number(fr.m) : null,
      slaBreaches: Number(br.n), byDepartment, byLocation, topRequesters, sla: sl, alerts
    });
  }));

  // ============ TOPLU İŞLEMLER (JSON) ============
  router.post('/tickets/bulk/status', requireIT, h(async (req, res) => {
    const ids = (req.body.ticket_ids || []).map(id).filter(Boolean);
    const status = str(req.body.status, 20);
    if (!['Açık', 'İşlemde', 'Bilgi Bekleniyor', 'Çözüldü'].includes(status)) return res.status(400).json({ error: 'Geçersiz durum' });
    const r = await pool.query(`UPDATE tickets SET status = $1, updated_at = NOW(), resolved_at = CASE WHEN $1 = 'Çözüldü' THEN NOW() ELSE NULL END
      WHERE id = ANY($2::int[]) RETURNING id`, [status, ids]);
    r.rows.forEach(x => log(req, x.id, 'Durum değişti', null, status));
    res.json({ success: true, updated: r.rows.length });
  }));
  router.post('/tickets/bulk/assign', requireIT, h(async (req, res) => {
    const ids = (req.body.ticket_ids || []).map(id).filter(Boolean);
    const r = await pool.query('UPDATE tickets SET assignee_id = $1, updated_at = NOW() WHERE id = ANY($2::int[]) RETURNING id', [id(req.body.assignee_id), ids]);
    r.rows.forEach(x => log(req, x.id, 'Sorumlu değişti', null, String(req.body.assignee_id || 'Atanmadı')));
    res.json({ success: true, updated: r.rows.length });
  }));

  // ============ ENTEGRASYONLAR (Teams / Slack / Webhook) ============
  const EVENTS = ['ticket_created', 'status_changed', 'assigned', 'comment_added', 'sla_warning', 'sla_breach', 'daily_digest'];
  router.get('/integrations', requireAdmin, h(async (req, res) => {
    const r = await pool.query('SELECT * FROM integrations ORDER BY name');
    // URL'deki gizli anahtar arayüzde kısaltılarak gösterilir
    res.json(r.rows.map(i => ({ ...i, url_hint: String((i.config || {}).webhook_url || '').replace(/^(https?:\/\/[^/]+\/).+(.{6})$/, '$1…$2') })));
  }));
  router.post('/integrations', requireAdmin, h(async (req, res) => {
    const type = str(req.body.type, 30);
    const url = str(req.body.webhook_url, 1000);
    const iid = id(req.body.id);
    if (!str(req.body.name, 50) || !['teams', 'slack', 'webhook'].includes(type)) return res.status(400).json({ error: 'Ad ve tip gerekli' });
    const events = (req.body.triggers || req.body.events || []).filter(e => EVENTS.includes(e));
    if (iid) {
      const old = (await pool.query('SELECT * FROM integrations WHERE id = $1', [iid])).rows[0];
      if (!old) return res.status(404).json({ error: 'Bulunamadı' });
      const config = url ? { webhook_url: url } : old.config; // URL boş bırakılırsa eskisi korunur
      const r = await pool.query('UPDATE integrations SET name=$1, type=$2, config=$3, events=$4, is_active=$5 WHERE id=$6 RETURNING *',
        [str(req.body.name, 50), type, JSON.stringify(config), events, req.body.is_active !== false, iid]);
      return res.json(r.rows[0]);
    }
    if (!/^https:\/\//i.test(url)) return res.status(400).json({ error: 'Webhook URL https:// ile başlamalı' });
    res.json(await webhooks.saveIntegration(pool, { name: str(req.body.name, 50), type, config: { webhook_url: url }, events, is_active: req.body.is_active !== false }));
  }));
  router.post('/integrations/test', requireAdmin, h(async (req, res) => {
    try { await webhooks.testUrl(str(req.body.type, 30), str(req.body.webhook_url, 1000)); res.json({ success: true }); } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  router.post('/integrations/:id/test', requireAdmin, h(async (req, res) => {
    try { await webhooks.testIntegration(pool, id(req.params.id)); res.json({ success: true }); } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  router.delete('/integrations/:id', requireAdmin, h(async (req, res) => {
    await webhooks.deleteIntegration(pool, id(req.params.id));
    res.json({ success: true });
  }));

  // ============ İŞLEM GEÇMİŞİ ============
  router.get('/tickets/:id/audit', requireIT, ticketAccess, h(async (req, res) => res.json(await audit.getTicketAuditLogs(pool, req.ticket.id))));
  router.get('/audit', requireAdmin, h(async (req, res) => res.json(await audit.getAuditLogs(pool, {}, 100, 0))));

  router.use((req, res) => res.status(404).json({ error: 'Bulunamadı' }));
  return router;
}

module.exports = { createAPIRoutes, LOCATIONS };
