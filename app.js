const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const i18n = require('./lib/i18n');
const kvkk = require('./routes/kvkk');
const auth = require('./lib/auth');
const { acceptFiles, saveFiles } = require('./middleware/upload');
const sla = require('./lib/sla');
const slaMonitor = require('./lib/sla-monitor');
const audit = require('./lib/audit');
const webhooks = require('./lib/webhooks');
const kb = require('./lib/knowledge-base');
const markdown = require('./lib/markdown');
const push = require('./lib/push');
const operations = require('./routes/operations');
const remoteIncidents = require('./routes/remote-incidents');

const STATUSES = ['Açık', 'İşlemde', 'Bilgi Bekleniyor', 'Çözüldü'];
const PRIORITIES = ['Düşük', 'Orta', 'Yüksek', 'Acil'];
const TEAMS = ['IT Destek', 'Mağaza Operasyon', 'İş Geliştirme', 'E-Ticaret'];
const ROLES = { user: 'Standart Kullanıcı', it: 'Destek Uzmanı', manager: 'Birim Yöneticisi', admin: 'Sistem Yöneticisi' };
const SESSION_HOURS = 8;

// Rol yardımcıları (RBAC)
const isAgent = u => Boolean(u && (u.role === 'it' || u.role === 'admin'));      // talepleri yönetir
const isStaff = u => Boolean(u && ['it', 'admin', 'manager'].includes(u.role));  // panoyu görür
const isAdmin = u => Boolean(u && u.role === 'admin');

const MESSAGES = {
  created: 'Talep oluşturuldu.',
  updated: 'Talep güncellendi.',
  status: 'Durum güncellendi.',
  assigned: 'Sorumlu güncellendi.',
  taken: 'Talep üzerinize alındı.',
  team: 'Talep başka bir ekibe yönlendirildi.',
  commented: 'Mesaj gönderildi.',
  deleted: 'Talep silindi.',
  bulk: 'Seçili talepler güncellendi.',
  saved: 'Arama kaydedildi.',
  kbsaved: 'Doküman kaydedildi.',
  kbdeleted: 'Doküman silindi.',
  voted: 'Geri bildiriminiz için teşekkürler.',
  linked: 'Cihaz talebe bağlandı.'
};

function clean(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}
const asArray = v => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);

// Çalışma saatleri: hafta içi 09.00 – 18.00 (Türkiye saati)
const WORK_START = 9 * 60, WORK_END = 18 * 60;
function workStatus(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const get = t => parts.find(p => p.type === t).value;
  const weekend = ['Sat', 'Sun'].includes(get('weekday'));
  const mins = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  const open = !weekend && mins >= WORK_START && mins < WORK_END;
  return { open, label: open ? 'Şu an açık' : (weekend ? 'Hafta sonu kapalı' : 'Şu an kapalı') };
}

// Sunum için: SHOW_DEMO_ACCOUNTS=true ise giriş ekranında örnek hesaplar gösterilir.
// Parolalar ortam değişkenlerinden okunur, kodda/repoda yer almaz.
function buildDemo() {
  const { PEOPLE } = require('./lib/people');
  const pw = { it: process.env.IT_PASSWORD, user: process.env.USER_PASSWORD };
  return PEOPLE.filter(p => pw[p.pw]).map(p => ({
    username: p.username, label: p.full_name, sub: p.title, role: p.role, password: pw[p.pw]
  }));
}

function createApp(pool, opts = {}) {
  const secret = opts.secret || process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(__dirname, 'public')));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.locals.demo = opts.demo !== undefined ? opts.demo : (process.env.SHOW_DEMO_ACCOUNTS === 'true' ? buildDemo() : []);
  app.locals.workStatus = workStatus;
  app.locals.lang = 'tr';
  app.locals.__ = i18n.translator('tr');
  app.locals.STATUSES = STATUSES;
  app.locals.PRIORITIES = PRIORITIES;
  app.locals.TEAMS = TEAMS;
  app.locals.ROLES = ROLES;
  app.locals.fmtDate = d => d ? new Date(d).toLocaleString('tr-TR', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul'
  }) : '—';
  // Troy logosu: public/troy-logo.svg|png|webp (yoksa yazı logosu gösterilir)
  const logo = ['troy-logo.svg', 'troy-logo.png', 'troy-logo.webp']
    .find(f => fs.existsSync(path.join(__dirname, 'public', f)));
  app.locals.logoFile = logo || null;
  app.locals.logoDark = fs.existsSync(path.join(__dirname, 'public', 'troy-logo-dark.png')) ? 'troy-logo-dark.png' : null;
  app.locals.initials = n => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2)
    .map(w => w[0]).join('').toLocaleUpperCase('tr-TR');
  app.locals.code = id => 'TM-' + String(id).padStart(4, '0');
  app.locals.slug = s => ({ 'Açık': 'acik', 'İşlemde': 'islemde', 'Bilgi Bekleniyor': 'bekleniyor', 'Çözüldü': 'cozuldu',
    'Düşük': 'dusuk', 'Orta': 'normal', 'Normal': 'normal', 'Yüksek': 'yuksek', 'Acil': 'acil' }[s] || 'x');
  app.locals.fileSize = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
  app.locals.fileIcon = m => !m ? '📎' : m.includes('image') ? '🖼️' : m.includes('pdf') ? '📄'
    : (m.includes('sheet') || m.includes('excel') || m.includes('csv')) ? '📊' : (m.includes('word') || m.includes('document')) ? '📝'
    : (m.includes('zip') || m.includes('rar')) ? '📦' : '📎';
  app.locals.minutes = m => {
    m = Math.round(Math.abs(m));
    return m < 60 ? `${m} dk` : m < 1440 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${Math.floor(m / 1440)} gün ${Math.floor((m % 1440) / 60)} sa`;
  };

  const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

  // ---- Oturum: imzalı çerezden kullanıcıyı yükle ----
  app.use(wrap(async (req, res, next) => {
    req.user = null;
    const payload = auth.unsign(auth.parseCookies(req.headers.cookie).sid, secret);
    if (payload && payload.uid && !payload.stage && !payload.state) {
      const r = await pool.query(
        'SELECT id, username, full_name, role, title, department, location, lang, kvkk_ack_at, COALESCE(is_active, TRUE) AS is_active FROM users WHERE id = $1',
        [payload.uid]);
      req.user = r.rows[0] && r.rows[0].is_active ? r.rows[0] : null;
    }
    res.locals.unread = 0;
    if (req.user) {
      const c = await pool.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND is_read = FALSE', [req.user.id]);
      res.locals.unread = Number(c.rows[0].n);
    }
    res.locals.user = req.user;
    res.locals.isIT = isAgent(req.user);
    res.locals.isStaff = isStaff(req.user);
    res.locals.isAdmin = isAdmin(req.user);
    res.locals.isManager = Boolean(req.user && req.user.role === 'manager');
    const cookieLang = auth.parseCookies(req.headers.cookie).lang;
    const lang = cookieLang || (req.user && req.user.lang);
    req.lang = res.locals.lang = i18n.LANGS.includes(lang) ? lang : 'tr';
    req.__ = res.locals.__ = i18n.translator(req.lang);
    if (req.lang === 'en') res.locals.fmtDate = d => d ? new Date(d).toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '—';
    next();
  }));

  // ---- Dil seçimi (Türkçe / English) ----
  app.get('/lang/:code', wrap(async (req, res) => {
    const code = i18n.LANGS.includes(req.params.code) ? req.params.code : 'tr';
    res.cookie('lang', code, { sameSite: 'lax', secure: req.secure, maxAge: 365 * 24 * 3600 * 1000, path: '/' });
    if (req.user) await pool.query('UPDATE users SET lang = $1 WHERE id = $2', [code, req.user.id]);
    let back = '/';
    try { const u = new URL(req.get('referer') || '/', 'http://x'); back = (u.pathname + u.search) || '/'; } catch (e) { /* yok say */ }
    if (!back.startsWith('/') || back.startsWith('//') || back.startsWith('/lang/')) back = '/';
    res.redirect(back);
  }));

  // ---- Giriş / çıkış (herkese açık) ----
  const attempts = new Map(); // ip -> { n, first }
  const blocked = ip => {
    const a = attempts.get(ip);
    if (!a) return false;
    if (Date.now() - a.first > 10 * 60 * 1000) { attempts.delete(ip); return false; }
    return a.n >= 8;
  };

  const safeNext = n => (typeof n === 'string' && /^\/(?!\/)[^\s]*$/.test(n) && !n.startsWith('/login') ? n : '/');
  const startSession = (req, res, u, next) => {
    pool.query('UPDATE users SET last_login = NOW() WHERE id = $1', [u.id]).catch(() => {});
    const token = auth.sign({ uid: u.id, exp: Date.now() + SESSION_HOURS * 3600 * 1000 }, secret);
    if (auth.parseCookies(req.headers.cookie).pre) res.clearCookie('pre', { path: '/' });
    res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: SESSION_HOURS * 3600 * 1000, path: '/' });
    res.redirect(safeNext(next));
  };
  const msEnabled = () => Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);
  app.locals.msLogin = msEnabled;
  const fail = req => { const a = attempts.get(req.ip) || { n: 0, first: Date.now() }; a.n += 1; attempts.set(req.ip, a); };

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect(safeNext(req.query.next));
    res.render('login', { error: req.query.err || null, username: '', next: safeNext(req.query.next), step: 'password' });
  });

  app.post('/login', wrap(async (req, res) => {
    const next = safeNext(req.body.next);
    if (blocked(req.ip)) {
      return res.status(429).render('login', { error: 'Çok fazla hatalı deneme. 10 dakika sonra tekrar deneyin.', username: '', next, step: 'password' });
    }
    const username = clean(req.body.username, 40).toLowerCase();
    const r = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    const u = r.rows[0];
    if (!u || u.is_active === false || !auth.verifyPassword(req.body.password, u.password_hash)) {
      fail(req);
      return res.status(401).render('login', { error: 'Kullanıcı adı veya parola hatalı.', username, next, step: 'password' });
    }
    attempts.delete(req.ip);
    // İki adımlı doğrulama açıksa önce kod istenir
    if (u.totp_enabled && u.totp_secret) {
      const pre = auth.sign({ uid: u.id, stage: '2fa', exp: Date.now() + 5 * 60 * 1000 }, secret);
      res.cookie('pre', pre, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 5 * 60 * 1000, path: '/' });
      return res.render('login', { error: null, username, next, step: '2fa' });
    }
    startSession(req, res, u, next);
  }));

  app.post('/login/2fa', wrap(async (req, res) => {
    const next = safeNext(req.body.next);
    const p = auth.unsign(auth.parseCookies(req.headers.cookie).pre, secret);
    if (!p || p.stage !== '2fa') return res.redirect('/login?err=' + encodeURIComponent('Oturum süresi doldu, tekrar giriş yapın.'));
    if (blocked(req.ip)) return res.status(429).render('login', { error: 'Çok fazla hatalı deneme. 10 dakika sonra tekrar deneyin.', username: '', next, step: '2fa' });
    const u = (await pool.query('SELECT * FROM users WHERE id = $1', [p.uid])).rows[0];
    if (!u || !require('./lib/totp').verify(u.totp_secret, req.body.code)) {
      fail(req);
      return res.status(401).render('login', { error: 'Doğrulama kodu hatalı.', username: '', next, step: '2fa' });
    }
    attempts.delete(req.ip);
    startSession(req, res, u, next);
  }));

  // ---- Microsoft 365 ile giriş (Azure AD / Entra ID, OpenID Connect) ----
  const msRedirect = req => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`) + '/auth/microsoft/callback';
  app.get('/auth/microsoft', (req, res) => {
    if (!msEnabled()) return res.redirect('/login');
    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('msst', auth.sign({ state, next: safeNext(req.query.next), exp: Date.now() + 10 * 60 * 1000 }, secret),
      { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 10 * 60 * 1000, path: '/' });
    const q = new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, response_type: 'code', redirect_uri: msRedirect(req),
      response_mode: 'query', scope: 'openid profile email', state, prompt: 'select_account' });
    res.redirect(`https://login.microsoftonline.com/${process.env.MS_TENANT_ID || 'organizations'}/oauth2/v2.0/authorize?${q}`);
  });
  app.get('/auth/microsoft/callback', wrap(async (req, res) => {
    const st = auth.unsign(auth.parseCookies(req.headers.cookie).msst, secret);
    res.clearCookie('msst', { path: '/' });
    const back = msg => res.redirect('/login?err=' + encodeURIComponent(msg));
    if (!msEnabled() || !st || st.state !== req.query.state) return back('Microsoft girişi doğrulanamadı, tekrar deneyin.');
    if (req.query.error || !req.query.code) return back('Microsoft girişi iptal edildi.');
    const tr = await fetch(`https://login.microsoftonline.com/${process.env.MS_TENANT_ID || 'organizations'}/oauth2/v2.0/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: process.env.MS_CLIENT_ID, client_secret: process.env.MS_CLIENT_SECRET, grant_type: 'authorization_code',
        code: String(req.query.code), redirect_uri: msRedirect(req), scope: 'openid profile email' })
    });
    const tok = await tr.json().catch(() => ({}));
    if (!tr.ok || !tok.id_token) return back('Microsoft girişi başarısız oldu.');
    // id_token doğrudan Microsoft'un token uç noktasından TLS ile alındı (OIDC: imza doğrulaması gerekmez)
    const claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
    if (process.env.MS_TENANT_ID && claims.tid && claims.tid !== process.env.MS_TENANT_ID) return back('Bu Microsoft hesabı şirket dizininde değil.');
    const email = String(claims.email || claims.preferred_username || '').toLowerCase();
    let u = (await pool.query('SELECT * FROM users WHERE ms_oid = $1 OR (LOWER(email) = $2 AND $2 <> \'\') ORDER BY (ms_oid = $1) DESC LIMIT 1', [claims.oid || '-', email])).rows[0];
    if (!u && process.env.MS_AUTO_CREATE === 'true' && email) {
      const uname = email.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'kullanici' + Date.now();
      u = (await pool.query(`INSERT INTO users (username, full_name, email, role, password_hash, ms_oid) VALUES ($1,$2,$3,'user',$4,$5)
        ON CONFLICT (username) DO NOTHING RETURNING *`, [uname, String(claims.name || uname).slice(0, 80), email, auth.hashPassword(crypto.randomBytes(24).toString('hex')), claims.oid || null])).rows[0];
    }
    if (!u) return back(`${email || 'Bu hesap'} için Ticket Sistemi hesabı yok. IT ekibine başvurun.`);
    if (u.is_active === false) return back('Hesabınız pasif. IT ekibine başvurun.');
    if (claims.oid && !u.ms_oid) await pool.query('UPDATE users SET ms_oid = $1 WHERE id = $2', [claims.oid, u.id]);
    startSession(req, res, u, st.next);
  }));

  app.post('/logout', (req, res) => {
    res.clearCookie('sid', { path: '/' });
    res.redirect('/login');
  });

  app.get('/health', (req, res) => res.json({ ok: true }));

  // ---- E-postadan talep (gizli anahtarla; giriş gerektirmez) ----
  const service = require('./routes/service');
  const inboundCtx = {};
  service.inboundRoute(app, inboundCtx);
  // KVKK aydınlatma metni herkese açık
  kvkk.publicRoutes(app, { pool, wrap });

  // ---- Bundan sonrası giriş gerektirir ----
  app.use((req, res, next) => {
    if (req.user) return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Giriş gerekli' });
    if (req.method === 'GET') return res.redirect('/login' + (req.originalUrl && req.originalUrl !== '/' ? '?next=' + encodeURIComponent(req.originalUrl) : ''));
    return res.status(401).send('Giriş gerekli');
  });

  // Uygulama kullanıldıkça SLA kontrolü de tetiklenir (Render uykudan uyandığında da çalışsın)
  app.use((req, res, next) => { if (!opts.disableSlaMonitor) slaMonitor.maybeCheck(pool); next(); });

  // Aktif duyurular (planlı bakım vb.) üst bantta gösterilir; 30 sn önbellek
  let annCache = { at: 0, rows: [] };
  const clearAnnouncementCache = () => { annCache = { at: 0, rows: [] }; };
  app.use(wrap(async (req, res, next) => {
    if (Date.now() - annCache.at > 30000) {
      const r = await pool.query(`SELECT id, message, level, ends_at FROM announcements
        WHERE is_active AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW()) ORDER BY id DESC LIMIT 3`).catch(() => ({ rows: [] }));
      annCache = { at: Date.now(), rows: r.rows };
    }
    res.locals.announcements = annCache.rows;
    if (Date.now() - oncallCache.at > 60000) oncallCache = { at: Date.now(), user: await operations.currentOncall(pool).catch(() => null) };
    res.locals.oncall = oncallCache.user;
    next();
  }));
  let oncallCache = { at: 0, user: null };
  const clearOncallCache = () => { oncallCache = { at: 0, user: null }; };

  const deny = (req, res) => (req.path.startsWith('/api/') || req.xhr)
    ? res.status(403).json({ error: 'Yetki yok' }) : res.status(403).render('403');
  const requireIT = (req, res, next) => isAgent(req.user) ? next() : deny(req, res);
  const requireStaff = (req, res, next) => isStaff(req.user) ? next() : deny(req, res);
  const requireAdmin = (req, res, next) => isAdmin(req.user) ? next() : deny(req, res);

  const agentsList = async () => (await pool.query(
    'SELECT id, name, user_id FROM agents WHERE COALESCE(is_active, TRUE) ORDER BY name')).rows;
  const categoryTree = async () => {
    const r = await pool.query('SELECT id, name, parent_id, icon FROM categories WHERE COALESCE(is_active, TRUE) ORDER BY sort_order, name');
    const mains = r.rows.filter(c => !c.parent_id);
    return mains.map(m => ({ ...m, subcategories: r.rows.filter(c => c.parent_id === m.id) }));
  };

  // Görünürlük kapsamı: uzman her talebi, birim yöneticisi kendi departmanını, kullanıcı kendi taleplerini görür
  function scope(user, params, alias = 't') {
    if (isAgent(user)) return null;
    params.push(user.id);
    const me = '$' + params.length;
    params.push(user.full_name);
    // Kişinin kendi açtığı talepler + IT'nin onun adına açtıkları
    const own = `(${alias}.created_by = ${me} OR ${alias}.requester = $${params.length})`;
    if (user.role === 'manager' && user.department) {
      params.push(user.department);
      return `(${own} OR ${alias}.department = $${params.length})`;
    }
    return own;
  }

  const getTicket = async (id, user) => {
    if (!/^\d+$/.test(String(id))) return null;
    const params = [id];
    const s = scope(user, params);
    const r = await pool.query(
      `SELECT t.*, a.name AS assignee_name, a.user_id AS assignee_user_id,
              sc.name AS subcategory_name, u.username AS creator_username
       FROM tickets t
       LEFT JOIN agents a ON a.id = t.assignee_id
       LEFT JOIN categories sc ON sc.id = t.subcategory_id
       LEFT JOIN users u ON u.id = t.created_by
       WHERE t.id = $1${s ? ' AND ' + s : ''}`, params);
    return r.rows[0] || null;
  };
  app.locals.canSee = getTicket;

  const note = (ticketId, body, actor) =>
    pool.query(`INSERT INTO comments (ticket_id, author, body) VALUES ($1,'Sistem',$2)`,
      [ticketId, `${body} · ${actor.full_name}`]);
  const fmtShort = d => new Date(d).toLocaleString('tr-TR', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul'
  });
  const itUserIds = async () => (await pool.query(
    `SELECT id FROM users WHERE role IN ('it','admin') AND COALESCE(is_active, TRUE)`)).rows.map(r => r.id);
  const notify = async (ids, ticketId, text, exceptId) => {
    const targets = [...new Set(ids)].filter(id => id && id !== exceptId);
    for (const id of targets) {
      await pool.query('INSERT INTO notifications (user_id, ticket_id, text) VALUES ($1,$2,$3)', [id, ticketId, text.slice(0, 200)]);
    }
    // Telefona / masaüstüne anlık bildirim (abonelik varsa)
    if (targets.length) push.sendToUsers(pool, targets, { body: text, url: ticketId ? '/tickets/' + ticketId : '/' }).catch(() => {});
  };
  // Talebi ilgilendiren uzmanlar: sorumlu atanmışsa o, değilse tüm IT
  const agentAudience = async t => (t.assignee_user_id ? [t.assignee_user_id] : await itUserIds());
  // Teams / Slack / webhook bildirimleri arka planda gönderilir; hata akışı durdurmaz
  const fire = (t, event) => {
    webhooks.triggerIntegrations(pool, t, event).catch(err => console.warn('Webhook hatası:', err.message));
  };
  // İşlem geçmişi (audit log)
  const log = (req, ticketId, action, oldV, newV) =>
    audit.createAuditLog(pool, {
      ticket_id: ticketId, user_id: req.user.id, action, entity_type: 'ticket', entity_id: ticketId,
      old_value: oldV == null ? null : String(oldV).slice(0, 500), new_value: newV == null ? null : String(newV).slice(0, 500)
    }, req).catch(err => console.warn('Audit hatası:', err.message));

  const attachmentsFor = async commentIds => {
    if (!commentIds.length) return {};
    const r = await pool.query(
      'SELECT id, comment_id, original_name, mime_type, file_size FROM attachments WHERE comment_id = ANY($1::int[]) ORDER BY id', [commentIds]);
    const map = {};
    r.rows.forEach(a => { (map[a.comment_id] = map[a.comment_id] || []).push({ id: a.id, name: a.original_name, mime: a.mime_type, size: a.file_size }); });
    return map;
  };
  const shapeMsg = (c, user, files) => ({
    id: c.id, author: c.author, system: c.author === 'Sistem',
    mine: c.user_id ? c.user_id === user.id : c.author === user.full_name,
    body: c.body, time: fmtShort(c.created_at), files: files || []
  });
  const publicComments = async (ticketId, after = 0) => {
    const r = await pool.query(
      'SELECT * FROM comments WHERE ticket_id = $1 AND id > $2 AND COALESCE(is_internal, FALSE) = FALSE ORDER BY id ASC', [ticketId, after]);
    return r.rows;
  };
  const touch = id => pool.query('UPDATE tickets SET updated_at = NOW() WHERE id = $1', [id]);

  // Sohbet mesajı ekle + karşı tarafa bildirim gönder (+ ek dosyalar, SLA ilk yanıt, otomatik durum)
  const addMessage = async (req, t, body, files) => {
    const user = req.user;
    const r = await pool.query(
      'INSERT INTO comments (ticket_id, user_id, author, body) VALUES ($1,$2,$3,$4) RETURNING *',
      [t.id, user.id, user.full_name, body]);
    const saved = await saveFiles(pool, files, { ticketId: t.id, commentId: r.rows[0].id, userId: user.id });
    await touch(t.id);
    const code = app.locals.code(t.id);
    if (isAgent(user)) {
      await sla.recordFirstResponse(pool, t.id);
      await notify([t.created_by], t.id, `${user.full_name}: yeni mesaj · ${code}`, user.id);
    } else {
      await notify(await agentAudience(t), t.id, `${user.full_name}: yeni mesaj · ${code}`, user.id);
      // Kullanıcı istenen bilgiyi verdi → talep tekrar işleme alınır
      if (t.status === 'Bilgi Bekleniyor') {
        await pool.query(`UPDATE tickets SET status = 'İşlemde' WHERE id = $1`, [t.id]);
        await note(t.id, 'Durum: Bilgi Bekleniyor → İşlemde (kullanıcı yanıt verdi)', user);
        log(req, t.id, 'Durum değişti', 'Bilgi Bekleniyor', 'İşlemde');
      }
    }
    if (saved.length) log(req, t.id, 'Dosya eklendi', null, saved.map(f => f.original_name).join(', '));
    fire({ ...t, description: body }, 'comment_added');
    return shapeMsg(r.rows[0], user, saved.map(a => ({ id: a.id, name: a.original_name, mime: a.mime_type, size: a.file_size })));
  };

  // ---- Talep formu doğrulama ----
  function validate(body, user, cats) {
    const agent = isAgent(user);
    const data = {
      title: clean(body.title, 120),
      priority: clean(body.priority, 10),
      description: clean(body.description, 4000),
      requester: agent ? clean(body.requester, 80) : user.full_name,
      location: clean(body.location || body.location_id, 100) || (agent ? '' : (user.location || '')),
      category_id: /^\d+$/.test(String(body.category_id || '')) ? Number(body.category_id) : null,
      subcategory_id: /^\d+$/.test(String(body.subcategory_id || '')) ? Number(body.subcategory_id) : null,
      custom_fields: {}
    };
    const errors = {};
    const main = cats.find(c => c.id === data.category_id);
    if (!main) errors.category = 'Bir kategori seçin.';
    data.category = main ? main.name : '';
    if (main && data.subcategory_id && !main.subcategories.some(s => s.id === data.subcategory_id)) {
      errors.category = 'Alt kategori bu ana kategoriye ait değil.';
    }
    if (main && !data.subcategory_id && main.subcategories.length) errors.subcategory = 'Bir alt kategori seçin.';
    Object.keys(body).filter(k => k.startsWith('custom_')).slice(0, 20).forEach(k => {
      const v = clean(body[k], 300);
      if (v) data.custom_fields[k.slice(7, 57)] = v;
    });
    if (data.title.length < 5) errors.title = 'Konu en az 5 karakter olmalı.';
    if (!PRIORITIES.includes(data.priority)) errors.priority = 'Bir öncelik seçin.';
    if (data.requester.length < 2) errors.requester = 'Talep sahibinin adını yazın.';
    if (data.description.length < 10) errors.description = 'Açıklama en az 10 karakter olmalı.';
    return { data, errors };
  }
  const wantsJson = req => req.get('X-Requested-With') === 'fetch' || (req.get('Accept') || '').includes('application/json');

  // ---- Liste + filtre + özet ----
  app.get('/', wrap(async (req, res) => {
    const agent = isAgent(req.user);
    const cats = await categoryTree();
    const f = {
      status: STATUSES.includes(req.query.status) ? req.query.status : '',
      priority: PRIORITIES.includes(req.query.priority) ? req.query.priority : '',
      category: cats.some(c => c.name === req.query.category) ? req.query.category : '',
      assignee: agent && /^(\d+|none)$/.test(req.query.assignee || '') ? req.query.assignee : '',
      q: clean(req.query.q, 80),
      sort: req.query.sort === 'priority' ? 'priority' : 'newest'
    };
    const where = [], params = [];
    const add = (sql, v) => { params.push(v); where.push(sql.replace('?', '$' + params.length)); };
    const s = scope(req.user, params);
    if (s) where.push(s);
    if (f.status) add('t.status = ?', f.status);
    if (f.priority) add('t.priority = ?', f.priority);
    if (f.category) add('t.category = ?', f.category);
    if (f.assignee === 'none') where.push('t.assignee_id IS NULL');
    else if (f.assignee) add('t.assignee_id = ?', Number(f.assignee));
    if (f.q) {
      const num = f.q.match(/^(?:tm-?)?0*(\d+)$/i);
      params.push('%' + f.q + '%');
      const p = '$' + params.length;
      where.push(`(t.title ILIKE ${p} OR t.description ILIKE ${p} OR t.requester ILIKE ${p}${num ? ' OR t.id = ' + Number(num[1]) : ''})`);
    }
    const order = f.sort === 'priority'
      ? `CASE t.priority WHEN 'Acil' THEN 1 WHEN 'Yüksek' THEN 2 WHEN 'Orta' THEN 3 ELSE 4 END, t.created_at DESC`
      : 't.created_at DESC, t.id DESC';
    const list = await pool.query(
      `SELECT t.*, a.name AS assignee_name FROM tickets t
       LEFT JOIN agents a ON a.id = t.assignee_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 500`, params);

    const sp = [];
    const ss = scope(req.user, sp);
    const st = await pool.query(`SELECT status, COUNT(*) AS n FROM tickets t${ss ? ' WHERE ' + ss : ''} GROUP BY status`, sp);
    const stats = {};
    STATUSES.forEach(x => { stats[x] = 0; });
    st.rows.forEach(r => { stats[r.status] = Number(r.n); });
    const urgent = await pool.query(
      `SELECT COUNT(*) AS n FROM tickets t WHERE priority = 'Acil' AND status <> 'Çözüldü'${ss ? ' AND ' + ss : ''}`, sp);
    let unassigned = 0;
    if (agent) {
      const un = await pool.query(`SELECT COUNT(*) AS n FROM tickets WHERE assignee_id IS NULL AND status <> 'Çözüldü'`);
      unassigned = Number(un.rows[0].n);
    }
    const pendingRating = agent ? [] : (await pool.query(
      `SELECT id, title FROM tickets WHERE status = 'Çözüldü' AND closed_at IS NULL AND (created_by = $1 OR requester = $2) ORDER BY resolved_at DESC LIMIT 3`,
      [req.user.id, req.user.full_name])).rows;
    const pendingApprovals = ['admin', 'manager'].includes(req.user.role) ? (await pool.query(
      `SELECT id, title, requester, department FROM tickets WHERE approval_status = 'pending' ${req.user.role === 'manager' ? 'AND department = $1' : ''} ORDER BY id`,
      req.user.role === 'manager' ? [req.user.department || ''] : [])).rows : [];
    res.render('index', {
      pendingApprovals,
      pendingRating,
      myAssets: await myAssets(req.user.id),
      tickets: list.rows, stats, urgent: Number(urgent.rows[0].n), unassigned, f,
      CATEGORIES: cats.map(c => c.name),
      agents: agent ? await agentsList() : [], msg: MESSAGES[req.query.ok] || null,
      filtered: Boolean(f.status || f.priority || f.category || f.assignee || f.q)
    });
  }));

  // ---- Oluştur (tüm giriş yapmış kullanıcılar) ----
  const peopleList = async user => isAgent(user) ? (await pool.query(
    `SELECT full_name, title, department, location FROM users WHERE COALESCE(is_active, TRUE) ORDER BY full_name`)).rows : [];
  const myAssets = userId => pool.query(
    `SELECT id, asset_tag, name, type, serial_number FROM assets WHERE assigned_to = $1 ORDER BY type, name`, [userId]).then(r => r.rows);

  // QR etiketinden gelince (/q/ETIKET → ?asset=ID) cihaz, lokasyon ve kategori önceden seçilir
  const TYPE_CAT = { POS: ['Donanım', 'POS Cihazı'], Printer: ['Donanım', 'Yazıcı'], Laptop: ['Donanım', 'Bilgisayar'], Desktop: ['Donanım', 'Bilgisayar'],
    Monitor: ['Donanım', 'Monitör'], Network: ['Ağ/İnternet', null], 'Barkod Okuyucu': ['Donanım', null] };
  app.get('/tickets/new', wrap(async (req, res) => {
    const t = { priority: 'Orta', location: req.user.location || '' };
    if (!isAgent(req.user)) t.remote_id = ((await pool.query('SELECT remote_id FROM users WHERE id = $1', [req.user.id])).rows[0] || {}).remote_id || '';
    let mine = await myAssets(req.user.id), preAsset = null;
    if (/^\d+$/.test(req.query.asset || '')) {
      const a = (await pool.query('SELECT id, asset_tag, name, type, serial_number, location, assigned_to, remote_id FROM assets WHERE id = $1', [req.query.asset])).rows[0];
      if (a && (isAgent(req.user) || a.assigned_to === req.user.id || a.location === req.user.location)) {
        preAsset = a.id;
        if (!mine.some(m => m.id === a.id)) mine = [a, ...mine];
        if (a.location) t.location = a.location;
        const map = TYPE_CAT[a.type];
        if (map) {
          const main = (await pool.query('SELECT id FROM categories WHERE name = $1 AND parent_id IS NULL', [map[0]])).rows[0];
          const sub = main && map[1] ? (await pool.query('SELECT id FROM categories WHERE name = $1 AND parent_id = $2', [map[1], main.id])).rows[0] : null;
          if (main) { t.category_id = main.id; t.subcategory_id = sub ? sub.id : null; }
        }
        t.title = `${a.name} (${a.asset_tag}) arızası`;
        if (a.remote_id) t.remote_id = a.remote_id;
      }
    }
    const incidents = (await pool.query(`SELECT title, location FROM incidents WHERE status = 'active' AND (location IS NULL OR location = $1)`, [t.location || ''])).rows;
    res.render('form', { mode: 'new', t, errors: {}, myAssets: mine, preAsset, incidents, people: await peopleList(req.user) });
  }));

  app.post('/tickets', acceptFiles(), wrap(async (req, res) => {
    const cats = await categoryTree();
    const { data, errors } = validate(req.body, req.user, cats);
    if (req.uploadError) errors.attachments = req.uploadError;
    const remoteId = remoteIncidents.cleanRemoteId(req.body.remote_id);
    if (remoteId === undefined) errors.remote_id = 'AnyDesk kodu 9-10 haneli sayı olmalı (örn. 123 456 789).';
    if (Object.keys(errors).length) {
      if (wantsJson(req)) return res.status(400).json({ errors });
      data.remote_id = clean(req.body.remote_id, 40);
      return res.status(400).render('form', { mode: 'new', t: data, errors, myAssets: await myAssets(req.user.id), preAsset: null, people: await peopleList(req.user) });
    }
    // IT başkası adına açıyorsa departman/lokasyon o kişiden alınır
    const onBehalf = isAgent(req.user) && data.requester !== req.user.full_name
      ? (await pool.query('SELECT id, department, location FROM users WHERE full_name = $1 LIMIT 1', [data.requester])).rows[0] : null;
    const r = await pool.query(
      `INSERT INTO tickets (title, category, category_id, subcategory_id, priority, description, requester,
         created_by, department, location, custom_fields, remote_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [data.title, data.category, data.category_id, data.subcategory_id, data.priority, data.description, data.requester,
        req.user.id, (onBehalf && onBehalf.department) || req.user.department || null, data.location || (onBehalf && onBehalf.location) || null,
        Object.keys(data.custom_fields).length ? JSON.stringify(data.custom_fields) : null, remoteId]);
    const t = r.rows[0];
    // Kişi profilindeki AnyDesk kodunu hatırla
    if (remoteId && !isAgent(req.user)) pool.query('UPDATE users SET remote_id = $1 WHERE id = $2 AND remote_id IS DISTINCT FROM $1', [remoteId, req.user.id]).catch(() => {});
    const files = await saveFiles(pool, req.files, { ticketId: t.id, userId: req.user.id });
    // Kullanıcının zimmetindeki ilgili cihaz talebe bağlanır
    if (/^\d+$/.test(req.body.asset_id || '')) {
      const a = await pool.query('SELECT id, asset_tag FROM assets WHERE id = $1 AND (assigned_to = $2 OR $3 OR location = $4)', [req.body.asset_id, req.user.id, isAgent(req.user), req.user.location || '-']);
      if (a.rows[0]) {
        await pool.query('INSERT INTO asset_tickets (asset_id, ticket_id) VALUES ($1,$2)', [a.rows[0].id, t.id]);
        log(req, t.id, 'Cihaz bağlandı', null, a.rows[0].asset_tag);
        if (!remoteId) await pool.query('UPDATE tickets SET remote_id = (SELECT remote_id FROM assets WHERE id = $1) WHERE id = $2', [a.rows[0].id, t.id]);
      }
    }
    await sla.setSLATargets(pool, t.id);
    log(req, t.id, 'Talep oluşturuldu', null, `${data.priority} · ${data.category}`);
    // Şablon görevleri, onay akışı, otomatik atama, mesai dışı nöbet bildirimi
    const flow = await operations.afterCreate({ pool, note, log, notify, fire }, req, t,
      { templateId: /^\d+$/.test(req.body.template_id || '') ? Number(req.body.template_id) : null });
    if (files.length) log(req, t.id, 'Dosya eklendi', null, files.map(f => f.original_name).join(', '));
    // Etkin bir olayla (bilinen sorun) eşleşiyorsa ana talebe bağla
    if (!flow.pending) await remoteIncidents.matchIncident({ pool, note, notify }, req, { ...t, location: t.location || data.location });
    if (!flow.pending) {
      await notify(await itUserIds(), t.id, `${data.priority === 'Acil' ? '🚨 ' : ''}Yeni talep: ${app.locals.code(t.id)} · ${data.title}`, req.user.id);
      fire(t, 'ticket_created');
    }
    const to = '/tickets/' + t.id + '?ok=created';
    if (wantsJson(req)) return res.json({ ok: true, id: t.id, redirect: to });
    res.redirect(to);
  }));

  // ---- Detay ----
  app.get('/tickets/:id', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const agent = isAgent(req.user);
    const rows = await publicComments(t.id);
    const files = await attachmentsFor(rows.map(c => c.id));
    const attachments = (await pool.query(
      `SELECT a.id, a.original_name, a.mime_type, a.file_size, a.created_at, a.comment_id, u.full_name AS uploader
       FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by
       LEFT JOIN comments c ON c.id = a.comment_id
       WHERE a.ticket_id = $1 AND COALESCE(c.is_internal, FALSE) = FALSE ORDER BY a.id`, [t.id])).rows;
    // Talep sahibinin zimmetli cihazları + talebe bağlı varlıklar (yalnızca IT görür)
    let ownerAssets = [], linkedAssets = [];
    if (agent || req.user.role === 'manager') {
      // Talep sahibi: adıyla eşleşen kullanıcı (IT başkası adına açtıysa), yoksa talebi açan
      const owner = (await pool.query('SELECT id FROM users WHERE full_name = $1 LIMIT 1', [t.requester])).rows[0];
      const ownerId = owner ? owner.id : t.created_by;
      if (ownerId) {
        ownerAssets = (await pool.query(
          `SELECT id, asset_tag, name, type, brand, model, serial_number, status, warranty_expiry
           FROM assets WHERE assigned_to = $1 ORDER BY type, name`, [ownerId])).rows;
      }
      linkedAssets = (await pool.query(
        `SELECT a.id, a.asset_tag, a.name, a.type, a.serial_number FROM asset_tickets at
         JOIN assets a ON a.id = at.asset_id WHERE at.ticket_id = $1 ORDER BY at.id`, [t.id])).rows;
    }
    const slaStatus = await sla.checkSLAStatus(pool, t.id);
    const similar = (await pool.query(
      `SELECT id, title, status FROM tickets t WHERE id <> $1 AND category = $2 AND
         (title ILIKE ANY($3::text[]) OR description ILIKE ANY($3::text[]))${agent ? '' : ' AND created_by = $4'}
       ORDER BY created_at DESC LIMIT 5`,
      agent ? [t.id, t.category, keywords(t.title)] : [t.id, t.category, keywords(t.title), req.user.id])).rows;
    const related = await suggestArticles(`${t.title} ${t.subcategory_name || ''}`, 3);
    const survey = (await pool.query('SELECT rating, feedback, created_at FROM satisfaction_surveys WHERE ticket_id = $1', [t.id])).rows[0] || null;
    const parent = t.parent_ticket_id ? (await pool.query('SELECT id, title, status FROM tickets WHERE id = $1', [t.parent_ticket_id])).rows[0] : null;
    const children = (await pool.query('SELECT id, title, status, requester, location FROM tickets WHERE parent_ticket_id = $1 ORDER BY id', [t.id])).rows;
    const isRequester = t.created_by === req.user.id || t.requester === req.user.full_name;
    const tasks = (await pool.query(`SELECT k.*, u.full_name AS done_by_name FROM ticket_tasks k LEFT JOIN users u ON u.id = k.done_by
      WHERE k.ticket_id = $1 ORDER BY k.sort_order, k.id`, [t.id])).rows;
    const canApprove = t.approval_status === 'pending' && (req.user.role === 'admin' || (req.user.role === 'manager' && req.user.department === t.department));
    const approver = t.approver_id ? (await pool.query('SELECT full_name FROM users WHERE id = $1', [t.approver_id])).rows[0] : null;
    // AnyDesk: talepteki kod yoksa talep sahibinin profilindeki veya bağlı cihazdaki kod gösterilir
    let remote = t.remote_id ? { id: t.remote_id, from: req.__('Bu talep') } : null;
    if (!remote) {
      const rr = (await pool.query(`SELECT remote_id FROM users WHERE (id = $1 OR full_name = $2) AND remote_id IS NOT NULL LIMIT 1`, [t.created_by || 0, t.requester])).rows[0];
      if (rr) remote = { id: rr.remote_id, from: req.__('Talep sahibinin profili') };
    }
    if (!remote) {
      const ar = (await pool.query(`SELECT a.remote_id, a.asset_tag FROM asset_tickets at JOIN assets a ON a.id = at.asset_id WHERE at.ticket_id = $1 AND a.remote_id IS NOT NULL LIMIT 1`, [t.id])).rows[0];
      if (ar) remote = { id: ar.remote_id, from: req.__('Zimmetli cihaz') + ' ' + ar.asset_tag };
    }
    const sessions = agent ? (await pool.query(`SELECT r.*, u.full_name FROM remote_sessions r LEFT JOIN users u ON u.id = r.user_id
      WHERE r.ticket_id = $1 ORDER BY r.id DESC LIMIT 10`, [t.id])).rows : [];
    const mySession = sessions.find(x => !x.ended_at && x.user_id === req.user.id) || null;
    const incident = (await pool.query(`SELECT * FROM incidents WHERE master_ticket_id = $1 ORDER BY id DESC LIMIT 1`, [t.id])).rows[0] || null;
    const incidentLinked = incident ? Number((await pool.query('SELECT COUNT(*) AS n FROM tickets WHERE incident_id = $1 AND id <> $2', [incident.id, t.id])).rows[0].n) : 0;
    const memberOf = t.incident_id && (!incident || incident.id !== t.incident_id) ? (await pool.query('SELECT id, title, status FROM incidents WHERE id = $1', [t.incident_id])).rows[0] : null;
    res.render('detail', {
      t, comments: rows.map(c => shapeMsg(c, req.user, files[c.id])), attachments, survey, parent, children, isRequester, tasks, canApprove, approver,
      remote, sessions, mySession, incident, incidentLinked, memberOf, lowReasons: remoteIncidents.LOW_REASONS,
      autoCloseDays: service.AUTO_CLOSE_DAYS, err: req.query.err || null,
      agents: agent ? await agentsList() : [], ownerAssets, linkedAssets, slaStatus, similar, related,
      allAssets: agent ? (await pool.query(`SELECT id, asset_tag, name FROM assets ORDER BY asset_tag`)).rows : [],
      msg: MESSAGES[req.query.ok] || null
    });
  }));

  // Başlıktan anahtar kelime üret (benzer talep ve KB önerisi için)
  function keywords(text) {
    const stop = ['için', 'ile', 'olan', 'olarak', 'gibi', 'çok', 'daha', 'şu', 'bu', 've', 'veya', 'ama', 'yok', 'var', 'değil',
      'çalışmıyor', 'çalışmıyo', 'calismiyor', 'sorun', 'sorunu', 'problem', 'olmuyor', 'gitmiyor', 'yapamıyorum', 'lütfen', 'acil', 'hata', 'hatası', 'veriyor'];
    const words = String(text || '').toLocaleLowerCase('tr-TR').split(/[^a-zçğıöşü0-9]+/i)
      .filter(w => w.length >= 3 && !stop.includes(w));
    // Türkçe ekleri tolere etmek için kelime kökünün ilk 5 harfiyle ara (yazıcı / yazıcıda / yazıcım)
    return [...new Set(words.map(w => '%' + w.slice(0, Math.max(3, Math.min(5, w.length))) + '%'))].slice(0, 6);
  }
  async function suggestArticles(text, limit = 3) {
    const kw = keywords(text);
    if (!kw.length) return [];
    const r = await pool.query(
      `SELECT id, title, slug, excerpt,
              (SELECT COUNT(*) FROM unnest($1::text[]) k WHERE kb.title ILIKE k) * 3
            + (SELECT COUNT(*) FROM unnest($1::text[]) k WHERE COALESCE(kb.excerpt,'') ILIKE k OR array_to_string(kb.tags, ' ') ILIKE k) AS score
       FROM kb_articles kb WHERE is_published = TRUE
         AND (title ILIKE ANY($1::text[]) OR COALESCE(excerpt,'') ILIKE ANY($1::text[]) OR array_to_string(tags, ' ') ILIKE ANY($1::text[]))
       ORDER BY score DESC, view_count DESC LIMIT $2`, [kw, limit]);
    return r.rows;
  }
  app.locals.suggestArticles = suggestArticles;

  // ---- Düzenle (yalnızca IT) ----
  app.get('/tickets/:id/edit', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    res.render('form', { mode: 'edit', t, errors: {}, myAssets: [], people: await peopleList(req.user) });
  }));

  app.post('/tickets/:id', requireIT, acceptFiles(), wrap(async (req, res, next) => {
    const old = await getTicket(req.params.id, req.user);
    if (!old) return next();
    const cats = await categoryTree();
    const { data, errors } = validate(req.body, req.user, cats);
    if (req.uploadError) errors.attachments = req.uploadError;
    if (Object.keys(errors).length) {
      if (wantsJson(req)) return res.status(400).json({ errors });
      return res.status(400).render('form', { mode: 'edit', t: { ...old, ...data }, errors, myAssets: [], people: await peopleList(req.user) });
    }
    await pool.query(
      `UPDATE tickets SET title=$1, category=$2, category_id=$3, subcategory_id=$4, priority=$5, description=$6,
         requester=$7, location=$8, updated_at=NOW() WHERE id=$9`,
      [data.title, data.category, data.category_id, data.subcategory_id, data.priority, data.description,
        data.requester, data.location || null, old.id]);
    const files = await saveFiles(pool, req.files, { ticketId: old.id, userId: req.user.id });
    if (files.length) log(req, old.id, 'Dosya eklendi', null, files.map(f => f.original_name).join(', '));
    if (old.priority !== data.priority) {
      await note(old.id, `Öncelik: ${old.priority} → ${data.priority}`, req.user);
      log(req, old.id, 'Öncelik değişti', old.priority, data.priority);
      await sla.setSLATargets(pool, old.id); // yeni önceliğe göre SLA hedefi
    }
    if (old.category !== data.category || old.subcategory_id !== data.subcategory_id) {
      log(req, old.id, 'Kategori değişti', old.category, data.category);
    }
    if (old.title !== data.title || old.description !== data.description) log(req, old.id, 'Talep düzenlendi', null, null);
    const to = '/tickets/' + old.id + '?ok=updated';
    if (wantsJson(req)) return res.json({ ok: true, redirect: to });
    res.redirect(to);
  }));

  // ---- Durum (yalnızca IT) ----
  app.post('/tickets/:id/status', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const status = clean(req.body.status, 20);
    if (!STATUSES.includes(status)) return res.status(400).send('Geçersiz durum.');
    if (status !== t.status) {
      await pool.query(
        `UPDATE tickets SET status = $1, updated_at = NOW(), resolved_at = ${status === 'Çözüldü' ? 'NOW()' : 'NULL'}, closed_at = NULL WHERE id = $2`,
        [status, t.id]);
      if (status !== 'Açık') await sla.recordFirstResponse(pool, t.id);
      // Ana talep çözülünce bağlı talepler de çözülür ve sahiplerine haber verilir
      if (status === 'Çözüldü') {
        const kids = (await pool.query(`UPDATE tickets SET status = 'Çözüldü', resolved_at = NOW(), updated_at = NOW()
          WHERE parent_ticket_id = $1 AND status <> 'Çözüldü' RETURNING id, created_by, status`, [t.id])).rows;
        for (const k of kids) {
          await note(k.id, `Ana talep ${app.locals.code(t.id)} çözüldüğü için bu talep de çözüldü`, req.user);
          log(req, k.id, 'Durum değişti', null, 'Çözüldü (ana talep)');
          await notify([k.created_by], k.id, `${app.locals.code(k.id)} çözüldü (ana talep ${app.locals.code(t.id)})`, req.user.id);
        }
      }
      await note(t.id, `Durum: ${t.status} → ${status}`, req.user);
      log(req, t.id, 'Durum değişti', t.status, status);
      const extra = status === 'Bilgi Bekleniyor' ? ' — sizden ek bilgi bekleniyor'
        : status === 'Çözüldü' ? ' — lütfen çözümü değerlendirin' : '';
      await notify([t.created_by], t.id, `${app.locals.code(t.id)} durumu: ${t.status} → ${status}${extra}`, req.user.id);
      fire({ ...t, status }, 'status_changed');
    }
    res.redirect('/tickets/' + t.id + '?ok=status');
  }));

  // ---- Sorumlu atama / üzerine alma / ekip değiştirme (yalnızca IT) ----
  async function assignTo(req, t, agentId, agentName, agentUserId) {
    if (agentId === t.assignee_id) return false;
    await pool.query('UPDATE tickets SET assignee_id = $1, updated_at = NOW() WHERE id = $2', [agentId, t.id]);
    await note(t.id, `Sorumlu: ${t.assignee_name || 'Atanmadı'} → ${agentName}`, req.user);
    log(req, t.id, 'Sorumlu değişti', t.assignee_name || 'Atanmadı', agentName);
    if (agentId) {
      await notify([t.created_by], t.id, `${app.locals.code(t.id)} için sorumlu atandı: ${agentName}`, req.user.id);
      if (agentUserId) await notify([agentUserId], t.id, `Size bir talep atandı: ${app.locals.code(t.id)} · ${t.title}`, req.user.id);
      fire({ ...t, assignee_name: agentName }, 'assigned');
    }
    return true;
  }

  app.post('/tickets/:id/assign', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    let agentId = null, agentName = 'Atanmadı', agentUserId = null;
    if (/^\d+$/.test(req.body.assignee_id || '')) {
      const a = await pool.query('SELECT id, name, user_id FROM agents WHERE id = $1', [req.body.assignee_id]);
      if (!a.rows[0]) return res.status(400).send('Geçersiz sorumlu.');
      ({ id: agentId, name: agentName, user_id: agentUserId } = a.rows[0]);
    }
    await assignTo(req, t, agentId, agentName, agentUserId);
    res.redirect('/tickets/' + t.id + '?ok=assigned');
  }));

  // Giriş yapan uzmanın uzman kaydı (yoksa oluşturulur)
  async function myAgent(user) {
    let a = await pool.query('SELECT id, name FROM agents WHERE user_id = $1', [user.id]);
    if (a.rows[0]) return a.rows[0];
    a = await pool.query('SELECT id, name FROM agents WHERE name = $1 AND user_id IS NULL', [user.full_name]);
    if (a.rows[0]) {
      await pool.query('UPDATE agents SET user_id = $1 WHERE id = $2', [user.id, a.rows[0].id]);
      return a.rows[0];
    }
    return (await pool.query('INSERT INTO agents (name, user_id) VALUES ($1,$2) RETURNING id, name', [user.full_name, user.id])).rows[0];
  }

  app.post('/tickets/:id/take', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const me = await myAgent(req.user);
    await assignTo(req, t, me.id, me.name, req.user.id);
    if (t.status === 'Açık') {
      await pool.query(`UPDATE tickets SET status = 'İşlemde' WHERE id = $1`, [t.id]);
      await note(t.id, 'Durum: Açık → İşlemde', req.user);
      log(req, t.id, 'Durum değişti', 'Açık', 'İşlemde');
    }
    res.redirect('/tickets/' + t.id + '?ok=taken');
  }));

  app.post('/tickets/:id/team', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const team = clean(req.body.team, 50);
    if (!TEAMS.includes(team)) return res.status(400).send('Geçersiz ekip.');
    if (team !== t.team) {
      await pool.query('UPDATE tickets SET team = $1, assignee_id = NULL, updated_at = NOW() WHERE id = $2', [team, t.id]);
      await note(t.id, `Ekip: ${t.team} → ${team}`, req.user);
      log(req, t.id, 'Ekip değişti', t.team, team);
      await notify([t.created_by], t.id, `${app.locals.code(t.id)} talebiniz ${team} ekibine yönlendirildi`, req.user.id);
      fire({ ...t, team }, 'assigned');
    }
    res.redirect('/tickets/' + t.id + '?ok=team');
  }));

  // ---- Varlık bağlama (yalnızca IT) ----
  app.post('/tickets/:id/assets', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    if (/^\d+$/.test(req.body.asset_id || '')) {
      const a = await pool.query('SELECT id, asset_tag FROM assets WHERE id = $1', [req.body.asset_id]);
      const dup = await pool.query('SELECT 1 FROM asset_tickets WHERE asset_id = $1 AND ticket_id = $2', [req.body.asset_id, t.id]);
      if (a.rows[0] && !dup.rows.length) {
        await pool.query('INSERT INTO asset_tickets (asset_id, ticket_id) VALUES ($1,$2)', [a.rows[0].id, t.id]);
        log(req, t.id, 'Cihaz bağlandı', null, a.rows[0].asset_tag);
        await pool.query('UPDATE tickets SET remote_id = (SELECT remote_id FROM assets WHERE id = $1) WHERE id = $2 AND remote_id IS NULL', [a.rows[0].id, t.id]);
      }
    }
    res.redirect('/tickets/' + t.id + '?ok=linked');
  }));

  app.post('/tickets/:id/assets/:assetId/unlink', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    await pool.query('DELETE FROM asset_tickets WHERE ticket_id = $1 AND asset_id = $2', [t.id, req.params.assetId]);
    res.redirect('/tickets/' + t.id);
  }));

  // ---- Sohbet: mesaj listesi (canlı güncelleme için tarayıcı birkaç saniyede bir sorar) ----
  app.get('/tickets/:id/messages', wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const rows = await publicComments(t.id, Number(req.query.after) || 0);
    const files = await attachmentsFor(rows.map(c => c.id));
    res.json({
      messages: rows.map(c => shapeMsg(c, req.user, files[c.id])),
      status: t.status, status_slug: app.locals.slug(t.status), assignee: t.assignee_name || null
    });
  }));

  // ---- Sohbet: mesaj gönder (JSON veya dosyalı multipart) ----
  app.post('/tickets/:id/messages', acceptFiles('files'), wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    if (req.uploadError) return res.status(400).json({ error: req.uploadError });
    const body = clean(req.body.body, 2000);
    if (body.length < 1 && !req.files.length) return res.status(400).json({ error: 'Mesaj boş olamaz.' });
    res.json({ message: await addMessage(req, t, body || '📎 Dosya gönderildi', req.files) });
  }));

  // ---- Sohbet: JavaScript kapalıysa form gönderimi ----
  app.post('/tickets/:id/comments', acceptFiles('files'), wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    const body = clean(req.body.body, 2000);
    if (body.length < 1 && !req.files.length) return res.redirect('/tickets/' + t.id);
    await addMessage(req, t, body || '📎 Dosya gönderildi', req.files);
    res.redirect('/tickets/' + t.id + '?ok=commented');
  }));

  // ---- Ek dosya indirme (yetki kontrollü; iç not ekleri yalnızca IT) ----
  const legacyUploads = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  app.get('/attachments/:id', wrap(async (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const r = await pool.query(
      `SELECT a.*, COALESCE(c.is_internal, FALSE) AS internal FROM attachments a
       LEFT JOIN comments c ON c.id = a.comment_id WHERE a.id = $1`, [req.params.id]);
    const a = r.rows[0];
    if (!a || !(await getTicket(a.ticket_id, req.user)) || (a.internal && !isAgent(req.user))) return next();
    let data = a.data;
    if (!data) { // eski sürümde diske yazılmış dosyalar
      const candidates = [path.join(legacyUploads, `ticket-${a.ticket_id}`, a.filename), path.join(legacyUploads, a.filename)];
      const found = candidates.find(p => p.startsWith(legacyUploads) && fs.existsSync(p));
      if (!found) return res.status(404).send('Dosya sunucuda bulunamadı (eski yükleme).');
      data = fs.readFileSync(found);
    }
    const inline = /^image\/(png|jpe?g|gif|webp)$|^application\/pdf$|^(audio|video)\/(webm|mp4|mpeg|ogg|x-m4a|mp3|aac)$/.test(a.mime_type || '');
    res.setHeader('Content-Type', inline ? a.mime_type : 'application/octet-stream');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.original_name)}`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(data);
  }));

  // ---- Bildirimler ----
  app.get('/notifications/count', wrap(async (req, res) => {
    const c = await pool.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND is_read = FALSE', [req.user.id]);
    res.json({ count: Number(c.rows[0].n) });
  }));

  app.get('/notifications/list', wrap(async (req, res) => {
    const r = await pool.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 10', [req.user.id]);
    res.json({ items: r.rows.map(n => ({ id: n.id, text: n.text, read: n.is_read, time: fmtShort(n.created_at) })) });
  }));

  app.get('/notifications/:id/open', wrap(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.redirect('/');
    const r = await pool.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING ticket_id', [req.params.id, req.user.id]);
    res.redirect(r.rows[0] && r.rows[0].ticket_id ? '/tickets/' + r.rows[0].ticket_id : '/');
  }));

  app.post('/notifications/read-all', wrap(async (req, res) => {
    await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user.id]);
    res.json({ ok: true });
  }));

  // ---- Yönetim panosu (IT, birim yöneticisi, admin) ----
  app.get('/dashboard', requireStaff, wrap(async (req, res) => {
    const params = [];
    const s = scope(req.user, params);
    const r = await pool.query(
      `SELECT t.id, t.category, t.priority, t.status, t.created_at, t.resolved_at, a.name AS assignee
       FROM tickets t LEFT JOIN agents a ON a.id = t.assignee_id${s ? ' WHERE ' + s : ''}`, params);
    const rows = r.rows;
    const cats = (await categoryTree()).map(c => c.name);
    const tally = (key, order) => order.map(k => ({ label: k, n: rows.filter(x => x[key] === k).length }));
    const open = rows.filter(x => x.status !== 'Çözüldü');
    const byAgent = [...(await agentsList()).map(a => ({ label: a.name, n: open.filter(x => x.assignee === a.name).length })),
      { label: 'Atanmamış', n: open.filter(x => !x.assignee).length }];
    const dayKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      days.push({ label: d.toLocaleDateString('tr-TR', { weekday: 'short', timeZone: 'Europe/Istanbul' }),
        n: rows.filter(x => dayKey(x.created_at) === dayKey(d)).length });
    }
    const solved = rows.filter(x => x.status === 'Çözüldü' && x.resolved_at);
    let avg = null;
    if (solved.length) {
      avg = app.locals.minutes(solved.reduce((sum, x) => sum + (new Date(x.resolved_at) - new Date(x.created_at)), 0) / solved.length / 60000);
    }
    // Birim yöneticisine özel: onay bekleyenler ve en uzun süredir açık departman talepleri
    let approvals = [], oldest = [];
    if (req.user.role === 'manager') {
      approvals = (await pool.query(`SELECT id, title, requester, created_at FROM tickets
        WHERE approval_status = 'pending' AND department = $1 ORDER BY id`, [req.user.department || ''])).rows;
      const p2 = [];
      const s2 = scope(req.user, p2);
      oldest = (await pool.query(`SELECT t.id, t.title, t.requester, t.status, t.priority, t.created_at, t.due_date, a.name AS assignee
        FROM tickets t LEFT JOIN agents a ON a.id = t.assignee_id
        WHERE t.status <> 'Çözüldü' AND COALESCE(t.approval_status, '') <> 'pending'${s2 ? ' AND ' + s2 : ''}
        ORDER BY t.created_at LIMIT 8`, p2)).rows;
    }
    res.render('dashboard', {
      total: rows.length, active: open.length, solvedCount: solved.length, avg,
      byStatus: tally('status', STATUSES), byCategory: tally('category', cats),
      byPriority: tally('priority', PRIORITIES), byAgent, days, approvals, oldest
    });
  }));

  // ---- Sil (yalnızca IT) ----
  app.post('/tickets/:id/delete', requireIT, wrap(async (req, res, next) => {
    const t = await getTicket(req.params.id, req.user);
    if (!t) return next();
    await pool.query('DELETE FROM tickets WHERE id = $1', [t.id]);
    res.redirect('/?ok=deleted');
  }));

  // ---- JSON API (yalnızca IT) ----
  app.get('/api/tickets', requireIT, wrap(async (req, res) => {
    const r = await pool.query(
      `SELECT t.id, t.title, t.category, t.priority, t.status, t.requester, a.name AS assignee, t.created_at
       FROM tickets t LEFT JOIN agents a ON a.id = t.assignee_id ORDER BY t.id DESC`);
    res.json(r.rows);
  }));

  // ---- Dokümanlar (self-servis) ----
  require('./routes/kb')(app, { pool, wrap, requireIT, isAgent, kb, markdown, clean, categoryTree, MESSAGES });

  // ---- Gelişmiş arama + toplu işlemler ----
  require('./routes/search')(app, { pool, wrap, requireIT, isAgent, scope, clean, asArray, categoryTree, agentsList,
    STATUSES, PRIORITIES, TEAMS, MESSAGES, note, log, notify, fire, getTicket });

  // ---- Ek özellikler (profil, anket, bağlama, duyuru, zimmet geçmişi, rapor) ----
  const extraCtx = { pool, wrap, requireIT, requireStaff, requireAdmin, isAgent, getTicket, note, log, notify, fire, agentAudience,
    itUserIds, clean, scope, MESSAGES, clearAnnouncementCache, saveFiles };
  service.routes(app, extraCtx);
  operations.routes(app, { ...extraCtx, clearOncallCache });
  remoteIncidents.routes(app, extraCtx);
  kvkk.routes(app, extraCtx);
  Object.assign(inboundCtx, extraCtx);

  // ---- Varlık Yönetimi (yalnızca IT) ----
  app.get('/assets', requireIT, (req, res) => res.render('assets'));

  // ---- Admin Paneli (yalnızca Sistem Yöneticisi) ----
  app.get('/admin', requireAdmin, (req, res) => res.render('admin'));

  // ---- API Routes (Genişletilmiş özellikler) ----
  const { createAPIRoutes } = require('./routes/api');
  app.use('/api', createAPIRoutes(pool, { getTicket, isAgent, isStaff, isAdmin, scope, log, notify, fire, suggestArticles, keywords }));

  app.use((req, res) => res.status(404).render('404'));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    if (req.path.startsWith('/api/') || wantsJson(req)) return res.status(500).json({ error: 'Sunucu hatası' });
    res.status(500).render('error');
  });
  return app;
}

module.exports = { createApp, workStatus, STATUSES, PRIORITIES, TEAMS, ROLES };
