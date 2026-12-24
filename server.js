const express = require('express');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {
  db,
  logAudit,
  sanitizeUser,
  safeParseJSON,
  formatEssential,
  getClergyWithRatings,
  DEFAULT_PAGE_CONFIGS,
} = require('./src/db');
const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
} = require('./src/auth');
const { getR2Config, uploadToR2 } = require('./src/r2');
const { getCloudinaryConfig, uploadToCloudinary } = require('./src/cloudinary');
const { bootstrapTurso, flushQueue, getTursoStatus } = require('./src/turso');

const app = express();
const PORT = process.env.PORT || 3000;
const VALID_RELIGIONS = ['hindu', 'muslim', 'sikh', 'christian'];
const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, 'public')));

// Safe file upload (routes automatically to Cloudflare R2 when configured, else local disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if ((file.mimetype || '').startsWith('image/')) return cb(null, true);
    cb(new Error('Only image files are allowed'));
  },
});

// Geo distance (Haversine km)
function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Auth lookup middleware
function attachUser(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  const payload = verifyToken(token);
  if (!payload || !payload.uid) {
    req.user = null;
    return next();
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid);
  if (!row || row.status !== 'active' || row.token_version !== payload.tv) {
    req.user = null;
    return next();
  }
  req.user = sanitizeUser(row);
  next();
}

app.use(attachUser);

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in to continue.' });
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Admin login required.' });
  if (!['master_admin', 'sub_admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Admin access denied.' });
  }
  next();
}

function requireMasterAdmin(actionLabel) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Login required.' });
    if (req.user.role !== 'master_admin') {
      logAudit({
        actor: req.user,
        action: actionLabel || 'BLOCKED_MASTER_ACTION',
        targetType: 'admin_rbac',
        targetId: req.params.id || 'n/a',
        details: `Denied: ${req.user.name} (${req.user.role}) attempted ${req.method} ${req.originalUrl}. Sub-admins cannot remove or modify other admins.`,
        allowed: 0,
      });
      return res.status(403).json({
        error: 'Forbidden: Only the Master Admin can manage, edit, suspend, or remove admin accounts. Sub-admins cannot remove or modify each other.',
      });
    }
    next();
  };
}

function hasPermission(user, perm) {
  if (!user) return false;
  if (user.role === 'master_admin') return true;
  if (user.role !== 'sub_admin') return false;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('all') || perms.includes(perm);
}

function requirePerm(perm) {
  return (req, res, next) => {
    if (!hasPermission(req.user, perm)) {
      logAudit({
        actor: req.user,
        action: 'BLOCKED_PERMISSION',
        targetType: perm,
        targetId: req.params.id || 'n/a',
        details: `Sub-admin lacked '${perm}' permission for ${req.method} ${req.originalUrl}.`,
        allowed: 0,
      });
      return res.status(403).json({
        error: `You do not have permission to manage '${perm}'. Contact the Master Admin.`,
      });
    }
    next();
  };
}


function formatISTServer(val) {
  try {
    const d = val ? new Date(String(val).includes('T') ? val : String(val).replace(' ', 'T') + 'Z') : new Date();
    if (Number.isNaN(d.getTime())) return String(val || '');
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }) + ' IST';
  } catch {
    return String(val || '');
  }
}

function issueSession(res, userRow) {
  const token = signToken({ uid: userRow.id, role: userRow.role, tv: userRow.token_version, login_at: new Date().toISOString() });
  setSessionCookie(res, token);
  return token;
}

// ============================================================
// IMAGE UPLOAD (Cloudflare R2 when configured, else local disk)
// ============================================================
app.get('/api/storage/status', requireAdmin, (_req, res) => {
  const cl = getCloudinaryConfig();
  const r2 = getR2Config();
  if (cl.enabled) {
    return res.json({
      provider: 'cloudinary',
      configured: true,
      mode: cl.canSigned ? 'signed' : 'unsigned_preset',
      folder: cl.folder,
      cloud_name: cl.cloudName,
    });
  }
  res.json({
    provider: r2.enabled ? 'cloudflare_r2' : 'local',
    configured: r2.enabled,
    bucket: r2.enabled ? r2.bucket : null,
  });
});

app.post('/api/upload', requireAdmin, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image file provided.' });
  try {
    const clResult = await uploadToCloudinary({
      buffer: req.file.buffer,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
    });
    if (clResult) return res.json(clResult);
  } catch (err) {
    console.error('Cloudinary upload failed, trying fallback:', err.message);
  }
  try {
    const r2Result = await uploadToR2({
      buffer: req.file.buffer,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
    });
    if (r2Result) return res.json(r2Result);
  } catch (err) {
    console.error('Cloudflare R2 upload failed, falling back to local disk:', err.message);
  }
  const ext = path.extname(req.file.originalname || '').toLowerCase();
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.png';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), req.file.buffer);
  res.json({ url: `/uploads/${filename}`, storage: 'local' });
});

// ============================================================
// REAL-TIME ADMIN STREAM (Server-Sent Events)
// ============================================================
const sseClients = new Set();

function broadcastAdmin(event, payload = {}) {
  const frame = `event: ${event}\ndata: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function getCustomerList() {
  return db.prepare(`
    SELECT
      u.id, u.name, u.email, u.phone, u.religion, u.email_verified, u.status, u.created_at, u.updated_at,
      (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id) AS bookings_count,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count,
      (SELECT COUNT(*) FROM coupons c WHERE c.user_id = u.id) AS coupons_count
    FROM users u
    WHERE u.role = 'user'
    ORDER BY u.id DESC
  `).all();
}

function getReligionCounts() {
  const rows = db.prepare(`
    SELECT COALESCE(religion, 'pending') AS rel, COUNT(*) AS cnt
    FROM users WHERE role = 'user'
    GROUP BY COALESCE(religion, 'pending')
  `).all();
  const out = { hindu: 0, muslim: 0, sikh: 0, christian: 0, pending: 0 };
  for (const r of rows) {
    if (out[r.rel] !== undefined) out[r.rel] = r.cnt;
  }
  return out;
}

app.get('/api/admin/stream', requireAdmin, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, admin: req.user.name })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// ============================================================
// AUTHENTICATION ROUTES (No-OTP Verification Link + Password + Reset Link)
// ============================================================
function createAuthToken(userId, purpose = 'verify', ttlMinutes = 30) {
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + ttlMinutes * 60 * 1000;
  db.prepare('INSERT INTO verification_tokens (user_id, token, purpose, expires_at) VALUES (?, ?, ?, ?)')
    .run(userId, token, purpose, expiresAt);
  return token;
}

// Step 1: Enter Name + Phone + Email -> sends verification link (no OTP!)
app.post('/api/auth/send-verification', (req, res) => {
  const name = String(req.body.name || '').trim();
  const rawPhone = String(req.body.phone || '').replace(/\D/g, '');
  const email = String(req.body.email || '').trim().toLowerCase();

  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Please enter your full name.' });
  }
  if (!rawPhone || rawPhone.length < 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit phone number.' });
  }
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const matchedAdmin = db.prepare(`
    SELECT * FROM users
    WHERE (LOWER(email) = ? OR (phone IS NOT NULL AND phone != '' AND phone = ?))
      AND role IN ('master_admin', 'sub_admin')
    LIMIT 1
  `).get(email, rawPhone);

  if (matchedAdmin) {
    return res.status(403).json({
      requirePassword: true,
      error: 'This account is already registered. Please sign in with your password (or use Forgot Password).',
    });
  }

  let userRow = db.prepare(`
    SELECT * FROM users
    WHERE LOWER(email) = ? OR (phone IS NOT NULL AND phone != '' AND phone = ?)
    LIMIT 1
  `).get(email, rawPhone);

  let isNew = false;
  if (!userRow) {
    isNew = true;
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, email_verified, religion)
      VALUES (?, ?, ?, ?, 'user', 'active', 0, NULL)
    `).run(name, email, rawPhone, hashPassword(crypto.randomBytes(16).toString('hex')));
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else {
    try {
      db.prepare(`
        UPDATE users SET name = ?, email = ?, phone = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(name, email, rawPhone, userRow.id);
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
    } catch {
      db.prepare(`UPDATE users SET name = ?, updated_at = datetime('now') WHERE id = ?`).run(name, userRow.id);
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
    }
  }

  if (userRow.status !== 'active') {
    return res.status(403).json({ error: 'This account has been suspended.' });
  }

  const vToken = createAuthToken(userRow.id, 'verify', 30);
  const verifyPath = `/?verify_token=${vToken}`;
  const safe = sanitizeUser(userRow);

  broadcastAdmin(isNew ? 'customer_joined' : 'customer_updated', {
    customer: {
      id: safe.id,
      name: safe.name,
      email: safe.email,
      phone: safe.phone,
      email_verified: safe.email_verified,
      religion: safe.religion,
      created_at: safe.created_at,
    },
    religion_counts: getReligionCounts(),
  });

  if (isNew) {
    logAudit({
      actor: safe,
      action: 'CUSTOMER_JOINED',
      targetType: 'user',
      targetId: safe.id,
      details: `Customer ${safe.name} (${safe.phone}, ${safe.email}) requested verification link.`,
    });
  }

  const allowDemoLinks = process.env.DEMO_EMAIL_LINKS === 'true';
  res.status(isNew ? 201 : 200).json({
    sent: true,
    realEmailMode: !allowDemoLinks,
    verify_url: allowDemoLinks ? verifyPath : undefined,
    email: safe.email,
    phone: safe.phone,
    message: allowDemoLinks
      ? 'Demo verification link generated.'
      : 'Real verification mode is ON. Please use the email + password signup flow so Firebase sends a genuine verification link to your inbox.',
  });
});

// ============================================================
// REAL FIREBASE AUTH VERIFICATION (Google accounts:lookup)
// ============================================================
const FIREBASE_WEB_API_KEY = (process.env.FIREBASE_API_KEY || 'AIzaSyCocumHKDgfxr9HMWG0NxExckG4wWFrlhQ').trim();

async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') return null;
  const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!resp.ok) return null;
  const data = await resp.json().catch(() => null);
  const fbUser = data && Array.isArray(data.users) ? data.users[0] : null;
  if (!fbUser || !fbUser.email) return null;
  return {
    uid: fbUser.localId,
    email: String(fbUser.email).toLowerCase(),
    emailVerified: Boolean(fbUser.emailVerified),
  };
}

// Step 1 (Real Email Mode): Save pending customer after Firebase creates account & emails verification link
app.post('/api/auth/register-real', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const rawPhone = String(req.body.phone || '').replace(/\D/g, '');
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const idToken = String(req.body.idToken || '');

  if (!name || name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!rawPhone || rawPhone.length < 10) return res.status(400).json({ error: 'Please enter a valid 10-digit phone number.' });
  if (!email || !email.includes('@')) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const matchedAdmin = db.prepare(`
    SELECT * FROM users WHERE (LOWER(email) = ? OR phone = ?) AND role IN ('master_admin','sub_admin') LIMIT 1
  `).get(email, rawPhone);
  if (matchedAdmin) {
    return res.status(403).json({ requirePassword: true, error: 'This account is already registered. Please sign in on Password Login.' });
  }

  let fbInfo = null;
  if (idToken) {
    fbInfo = await verifyFirebaseIdToken(idToken).catch(() => null);
  }
  const verifiedNow = Boolean(fbInfo && fbInfo.email === email && fbInfo.emailVerified);

  let userRow = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? OR phone = ? LIMIT 1').get(email, rawPhone);
  let isNew = false;
  if (!userRow) {
    isNew = true;
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, email_verified, firebase_uid, religion)
      VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, NULL)
    `).run(name, email, rawPhone, hashPassword(password), verifiedNow ? 1 : 0, fbInfo ? fbInfo.uid : '');
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else {
    db.prepare(`
      UPDATE users SET name=?, phone=?, password_hash=?, firebase_uid=?, email_verified=CASE WHEN ?=1 THEN 1 ELSE email_verified END, updated_at=datetime('now')
      WHERE id=?
    `).run(name, rawPhone, hashPassword(password), fbInfo ? fbInfo.uid : (userRow.firebase_uid || ''), verifiedNow ? 1 : 0, userRow.id);
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
  }

  const safe = sanitizeUser(userRow);
  broadcastAdmin(isNew ? 'customer_joined' : 'customer_updated', {
    customer: { id: safe.id, name: safe.name, email: safe.email, phone: safe.phone, email_verified: safe.email_verified, religion: safe.religion, created_at: safe.created_at },
    religion_counts: getReligionCounts(),
  });
  logAudit({ actor: safe, action: isNew ? 'CUSTOMER_JOINED' : 'CUSTOMER_REVERIFY_SENT', targetType: 'user', targetId: safe.id, details: `${safe.name} (${safe.phone}, ${safe.email}) — real email verification ${verifiedNow ? 'confirmed' : 'sent to inbox'}.` });

  if (verifiedNow) {
    const token = issueSession(res, userRow);
    return res.status(200).json({ ok: true, verified: true, user: safe, token });
  }
  res.status(isNew ? 201 : 200).json({
    ok: true,
    verified: false,
    email: safe.email,
    message: `Verification email sent to ${safe.email}. Open your inbox (check Spam too), click the link, then tap "I Verified My Email".`,
  });
});

// Step 2 (Real Email Mode): Confirm real Firebase emailVerified status server-side
app.post('/api/auth/confirm-firebase-email', async (req, res) => {
  const idToken = String(req.body.idToken || '');
  if (!idToken) return res.status(400).json({ error: 'Firebase verification token is missing. Please sign in or resend the email.' });

  const fbInfo = await verifyFirebaseIdToken(idToken).catch(() => null);
  if (!fbInfo) return res.status(401).json({ error: 'Could not verify token with Firebase. Please try again.' });
  if (!fbInfo.emailVerified) {
    return res.status(403).json({
      verified: false,
      error: `Email ${fbInfo.email} is not verified yet. Please click the verification link in your inbox (or Spam folder) first.`,
    });
  }

  let userRow = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1').get(fbInfo.email);
  if (!userRow) {
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, email_verified, firebase_uid, religion)
      VALUES (?, ?, NULL, ?, 'user', 'active', 1, ?, NULL)
    `).run(fbInfo.email.split('@')[0], fbInfo.email, hashPassword(crypto.randomBytes(16).toString('hex')), fbInfo.uid);
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else {
    db.prepare(`UPDATE users SET email_verified = 1, firebase_uid = ?, updated_at = datetime('now') WHERE id = ?`).run(fbInfo.uid, userRow.id);
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
  }

  if (userRow.status !== 'active') return res.status(403).json({ error: 'This account has been suspended.' });
  const token = issueSession(res, userRow);
  const safe = sanitizeUser(userRow);

  broadcastAdmin('customer_updated', {
    customer: { id: safe.id, name: safe.name, email: safe.email, phone: safe.phone, email_verified: true, religion: safe.religion },
    religion_counts: getReligionCounts(),
  });
  logAudit({ actor: safe, action: 'EMAIL_VERIFIED_REAL', targetType: 'user', targetId: safe.id, details: `${safe.name} verified ${safe.email} via Firebase Auth.` });

  res.json({ ok: true, verified: true, user: safe, token });
});

// Allow returning users who authenticated or reset password via Firebase Auth to open a backend session
app.post('/api/auth/firebase-login', async (req, res) => {
  const idToken = String(req.body.idToken || '');
  const fbInfo = await verifyFirebaseIdToken(idToken).catch(() => null);
  if (!fbInfo) return res.status(401).json({ error: 'Invalid Firebase login token.' });
  if (!fbInfo.emailVerified) {
    return res.status(403).json({ needVerification: true, email: fbInfo.email, error: `Please verify ${fbInfo.email} from your inbox before logging in.` });
  }
  let userRow = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1').get(fbInfo.email);
  if (!userRow) {
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, email_verified, firebase_uid, religion)
      VALUES (?, ?, NULL, ?, 'user', 'active', 1, ?, NULL)
    `).run(fbInfo.email.split('@')[0], fbInfo.email, hashPassword(crypto.randomBytes(16).toString('hex')), fbInfo.uid);
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  } else if (!userRow.email_verified || !userRow.firebase_uid) {
    db.prepare(`UPDATE users SET email_verified = 1, firebase_uid = ?, updated_at = datetime('now') WHERE id = ?`).run(fbInfo.uid, userRow.id);
    userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id);
  }
  if (userRow.status !== 'active') return res.status(403).json({ error: 'This account has been suspended.' });
  const token = issueSession(res, userRow);
  logAudit({
    actor: sanitizeUser(userRow),
    action: 'LOGIN_SESSION',
    targetType: 'session',
    targetId: userRow.id,
    details: `${userRow.name} (${userRow.role}) logged in at ${formatISTServer()}.`,
  });
  res.json({ user: sanitizeUser(userRow), token, server_time_ist: formatISTServer() });
});

// Step 2: Legacy/optional backend verify token endpoint
app.post('/api/auth/verify-link', (req, res) => {
  const tokenStr = String(req.body.token || '').trim();
  if (!tokenStr) return res.status(400).json({ error: 'Verification token is required.' });

  const vt = db.prepare(`
    SELECT * FROM verification_tokens
    WHERE token = ? AND purpose = 'verify' AND used = 0 AND expires_at > ?
    LIMIT 1
  `).get(tokenStr, Date.now());
  if (!vt) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });

  db.prepare('UPDATE verification_tokens SET used = 1 WHERE id = ?').run(vt.id);
  db.prepare(`UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?`).run(vt.user_id);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(vt.user_id);
  if (!userRow || userRow.status !== 'active') {
    return res.status(403).json({ error: 'Account unavailable or suspended.' });
  }

  const sessionToken = issueSession(res, userRow);
  const safe = sanitizeUser(userRow);

  broadcastAdmin('customer_updated', {
    customer: {
      id: safe.id,
      name: safe.name,
      email: safe.email,
      phone: safe.phone,
      email_verified: true,
      religion: safe.religion,
    },
    religion_counts: getReligionCounts(),
  });

  logAudit({
    actor: safe,
    action: 'EMAIL_VERIFIED',
    targetType: 'user',
    targetId: safe.id,
    details: `${safe.name} verified ${safe.email} and phone ${safe.phone}.`,
  });

  res.json({ ok: true, user: safe, token: sessionToken });
});

// Step 3: Verified user creates their password (can also skip and continue)
app.post('/api/auth/set-password', requireAuth, (req, res) => {
  const password = String(req.body.password || '');
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(hashPassword(password), req.user.id);
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, user: sanitizeUser(userRow) });
});

// Forgot Password via Real Verified Email (no fake link returned unless DEMO_EMAIL_LINKS=true)
app.post('/api/auth/forgot-password', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Enter your registered email address.' });
  }
  const userRow = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1').get(email);
  if (!userRow) {
    return res.json({ sent: true, realEmailMode: true, email, message: 'If this email is registered and verified, a real password reset link has been sent to your inbox.' });
  }
  if (!userRow.email_verified) {
    return res.status(403).json({ error: 'This email is not verified yet. Complete email verification first.' });
  }

  const allowDemoLinks = process.env.DEMO_EMAIL_LINKS === 'true';
  let resetPath;
  if (allowDemoLinks) {
    const rToken = createAuthToken(userRow.id, 'reset', 30);
    resetPath = `/?reset_token=${rToken}`;
  }
  logAudit({
    actor: sanitizeUser(userRow),
    action: 'PASSWORD_RESET_REQUESTED',
    targetType: 'auth',
    targetId: userRow.id,
    details: `Password reset requested for verified email ${userRow.email}.`,
  });

  res.json({
    sent: true,
    realEmailMode: !allowDemoLinks,
    reset_url: allowDemoLinks ? resetPath : undefined,
    email: userRow.email,
    message: allowDemoLinks
      ? 'Demo reset link generated.'
      : 'Check your inbox (and Spam folder) for the real Firebase password reset link.',
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const tokenStr = String(req.body.token || '').trim();
  const password = String(req.body.password || '');
  if (!tokenStr) return res.status(400).json({ error: 'Reset token is required.' });
  if (password.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });

  const vt = db.prepare(`
    SELECT * FROM verification_tokens
    WHERE token = ? AND purpose = 'reset' AND used = 0 AND expires_at > ?
    LIMIT 1
  `).get(tokenStr, Date.now());
  if (!vt) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });

  db.prepare('UPDATE verification_tokens SET used = 1 WHERE id = ?').run(vt.id);
  db.prepare(`UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = datetime('now') WHERE id = ?`)
    .run(hashPassword(password), vt.user_id);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(vt.user_id);
  if (!userRow || userRow.status !== 'active') {
    return res.status(403).json({ error: 'Account unavailable or suspended.' });
  }
  const sessionToken = issueSession(res, userRow);
  const safe = sanitizeUser(userRow);
  logAudit({
    actor: safe,
    action: 'PASSWORD_RESET_COMPLETED',
    targetType: 'auth',
    targetId: safe.id,
    details: `Password reset completed via verified email ${safe.email}.`,
  });

  res.json({ ok: true, user: safe, token: sessionToken });
});

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
  const phone = req.body.phone ? String(req.body.phone).replace(/\D/g, '') : null;
  const password = String(req.body.password || '');

  if (!name) return res.status(400).json({ error: 'Name is required.' });
  if (!email && !phone) return res.status(400).json({ error: 'Provide an email or phone number.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  try {
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, email_verified, religion)
      VALUES (?, ?, ?, ?, 'user', 'active', 0, NULL)
    `).run(name, email || null, phone || null, hashPassword(password));
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    const token = issueSession(res, userRow);
    const safe = sanitizeUser(userRow);
    broadcastAdmin('customer_joined', { customer: safe, religion_counts: getReligionCounts() });
    res.status(201).json({ user: safe, token });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'An account with this email or phone already exists.' });
    }
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const identifier = String(req.body.identifier || req.body.email || req.body.phone || '').trim();
  const password = String(req.body.password || '');
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/phone and password are required.' });
  }

  const lower = identifier.toLowerCase();
  const digits = identifier.replace(/\D/g, '');
  const userRow = db.prepare(`
    SELECT * FROM users
    WHERE LOWER(email) = ? OR (phone IS NOT NULL AND phone != '' AND phone = ?)
    LIMIT 1
  `).get(lower, digits || '__none__');

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials. Please try again.' });
  }
  if (userRow.status !== 'active') {
    return res.status(403).json({ error: 'This account has been suspended by the Master Admin.' });
  }
  const token = issueSession(res, userRow);
  const istNow = formatISTServer();
  logAudit({
    actor: sanitizeUser(userRow),
    action: userRow.role !== 'user' ? 'ADMIN_LOGIN' : 'LOGIN_SESSION',
    targetType: 'session',
    targetId: userRow.id,
    details: `${userRow.name} (${userRow.role_title || userRow.role}) signed in at ${istNow}.`,
  });
  res.json({ user: sanitizeUser(userRow), token, server_time_ist: istNow });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.user) {
    logAudit({
      actor: req.user,
      action: 'LOGOUT_SESSION',
      targetType: 'session',
      targetId: req.user.id,
      details: `${req.user.name} logged out at ${formatISTServer()}.`,
    });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractToken(req);
  const payload = token ? verifyToken(token) : null;
  if (!req.user) return res.json({ user: null, session_started_at: null, server_time_ist: formatISTServer() });
  res.json({
    user: req.user,
    session_started_at: payload?.login_at || null,
    server_time_ist: formatISTServer(),
  });
});

app.patch('/api/auth/religion', requireAuth, (req, res) => {
  const religion = String(req.body.religion || '').toLowerCase();
  if (!VALID_RELIGIONS.includes(religion)) {
    return res.status(400).json({ error: 'Choose Hindu, Muslim, Sikh, or Christian.' });
  }
  db.prepare(`UPDATE users SET religion = ?, updated_at = datetime('now') WHERE id = ?`).run(religion, req.user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const safe = sanitizeUser(updated);
  if (safe.role === 'user') {
    broadcastAdmin('customer_updated', {
      customer: {
        id: safe.id,
        name: safe.name,
        email: safe.email,
        phone: safe.phone,
        religion: safe.religion,
      },
      religion_counts: getReligionCounts(),
    });
  }
  res.json({ user: safe });
});

// ============================================================
// FEATURE FLAGS & PUBLIC LIVE STREAM
// ============================================================
const publicSseClients = new Set();

function broadcastPublic(event, payload = {}) {
  const frame = `event: ${event}\ndata: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
  for (const res of publicSseClients) {
    try { res.write(frame); } catch { publicSseClients.delete(res); }
  }
}

function getFeatureFlags() {
  const rows = db.prepare(`SELECT key, value, label, description, updated_at FROM app_settings WHERE key LIKE 'feature_%' ORDER BY key ASC`).all();
  const flags = {};
  for (const r of rows) {
    flags[r.key] = r.value === 'true';
  }
  return { flags, items: rows.map((r) => ({ ...r, enabled: r.value === 'true' })) };
}

function getCustomFonts() {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('custom_fonts_json');
  const arr = row ? safeParseJSON(row.value, []) : [];
  return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && /^[A-Za-z0-9\s\-]{2,40}$/.test(x)) : [];
}

function isFeatureEnabled(key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value === 'true' : true;
}

function getPageConfigs() {
  const rows = db.prepare('SELECT page_key, config_json, updated_at FROM page_configs').all();
  const pages = {};
  for (const [k, def] of Object.entries(DEFAULT_PAGE_CONFIGS)) {
    pages[k] = JSON.parse(JSON.stringify(def));
  }
  for (const r of rows) {
    const parsed = safeParseJSON(r.config_json, null);
    if (parsed && typeof parsed === 'object') {
      pages[r.page_key] = { ...(pages[r.page_key] || {}), ...parsed };
    }
  }
  return { pages };
}

app.get('/api/stream', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: features_updated\ndata: ${JSON.stringify(getFeatureFlags())}\n\n`);
  res.write(`event: pages_updated\ndata: ${JSON.stringify(getPageConfigs())}\n\n`);
  res.write(`event: fonts_updated\ndata: ${JSON.stringify({ fonts: getCustomFonts() })}\n\n`);
  publicSseClients.add(res);
  const hb = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { clearInterval(hb); publicSseClients.delete(res); }
  }, 25000);
  res.on('close', () => { clearInterval(hb); publicSseClients.delete(res); });
});

app.get('/api/features', (_req, res) => {
  res.json(getFeatureFlags());
});

app.get('/api/page-config', (_req, res) => {
  res.json(getPageConfigs());
});

app.get('/api/fonts', (_req, res) => {
  res.json({ fonts: getCustomFonts() });
});

// ============================================================
// COMMUNITY FEED (Controlled by feature_community ON/OFF flag)
// ============================================================
app.get('/api/community', (req, res) => {
  if (!isFeatureEnabled('feature_community')) {
    return res.status(403).json({ error: 'Community Feed is currently disabled by the Master Admin.' });
  }
  const religion = VALID_RELIGIONS.includes(String(req.query.religion || '').toLowerCase())
    ? String(req.query.religion).toLowerCase()
    : 'hindu';
  const posts = db.prepare('SELECT * FROM community_posts WHERE religion = ? ORDER BY id DESC LIMIT 50').all(religion);
  res.json({ posts });
});

app.post('/api/community', requireAuth, (req, res) => {
  if (!isFeatureEnabled('feature_community')) {
    return res.status(403).json({ error: 'Community Feed is currently disabled.' });
  }
  const title = String(req.body.title || '').trim().slice(0, 120);
  const body = String(req.body.body || '').trim().slice(0, 800);
  const tag = String(req.body.tag || 'Reflection').trim().slice(0, 30);
  const religion = VALID_RELIGIONS.includes(req.body.religion) ? req.body.religion : (req.user.religion || 'hindu');
  if (!title || !body) return res.status(400).json({ error: 'Title and message are required.' });

  const info = db.prepare(`
    INSERT INTO community_posts (religion, user_id, author_name, author_role, title, body, tag)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(religion, req.user.id, req.user.name, req.user.role, title, body, tag);
  const post = db.prepare('SELECT * FROM community_posts WHERE id = ?').get(info.lastInsertRowid);
  broadcastPublic('community_updated', { religion, post });
  res.status(201).json({ post });
});

app.post('/api/community/:id/like', requireAuth, (req, res) => {
  if (!isFeatureEnabled('feature_community')) {
    return res.status(403).json({ error: 'Community Feed is currently disabled.' });
  }
  const id = Number(req.params.id);
  db.prepare('UPDATE community_posts SET likes = likes + 1 WHERE id = ?').run(id);
  const post = db.prepare('SELECT * FROM community_posts WHERE id = ?').get(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  res.json({ post });
});

app.delete('/api/community/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const post = db.prepare('SELECT * FROM community_posts WHERE id = ?').get(id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  if (post.user_id !== req.user.id && !['master_admin', 'sub_admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed.' });
  }
  db.prepare('DELETE FROM community_posts WHERE id = ?').run(id);
  broadcastPublic('community_updated', { religion: post.religion, deletedId: id });
  res.json({ deleted: true });
});

// ============================================================
// PUBLIC / USER FAITH DATA
// ============================================================
app.get('/api/faith-data', (req, res) => {
  const requested = String(req.query.religion || (req.user && req.user.religion) || 'hindu').toLowerCase();
  const religion = VALID_RELIGIONS.includes(requested) ? requested : 'hindu';
  const { flags } = getFeatureFlags();

  const places = db.prepare('SELECT * FROM places WHERE religion = ? ORDER BY id ASC').all(religion).map(formatPlace);
  const clergy = getClergyWithRatings('WHERE religion = ?', [religion]);
  const services = db.prepare('SELECT * FROM services WHERE religion = ? ORDER BY id ASC').all(religion);
  const essentials = flags.feature_store !== false
    ? db.prepare('SELECT * FROM essentials WHERE religion = ? ORDER BY id DESC').all(religion).map(formatEssential)
    : [];
  const community = flags.feature_community !== false
    ? db.prepare('SELECT * FROM community_posts WHERE religion = ? ORDER BY id DESC LIMIT 50').all(religion)
    : [];

  // Public leadership profiles (photo, name, role_title, bio, responsibilities — no sensitive fields!)
  const team = db.prepare(`
    SELECT id, name, role, role_title, photo, bio, responsibilities
    FROM users
    WHERE role IN ('master_admin', 'sub_admin') AND status = 'active'
    ORDER BY CASE role WHEN 'master_admin' THEN 0 ELSE 1 END, id ASC
  `).all();

  res.json({ religion, features: flags, places, clergy, services, essentials, community, team });
});

// Place Check-in -> Random Discount Coupon
app.post('/api/places/:id/checkin', requireAuth, (req, res) => {
  if (!isFeatureEnabled('feature_coupons')) {
    return res.status(403).json({ error: 'Check-in reward coupons are currently turned off by the Master Admin.' });
  }
  const place = db.prepare('SELECT * FROM places WHERE id = ?').get(Number(req.params.id));
  if (!place) return res.status(404).json({ error: 'Place not found.' });

  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  const demoOverride = Boolean(req.body.demoOverride);
  const dist = Number.isFinite(lat) && Number.isFinite(lng) ? haversineKm(lat, lng, place.lat, place.lng) : 99;

  if (dist > 0.35 && !demoOverride) {
    return res.status(400).json({
      requiresOverride: true,
      distanceKm: Number(dist.toFixed(2)),
      error: `You appear to be ${dist.toFixed(1)} km away from ${place.name}.`,
    });
  }

  const rules = db.prepare(`
    SELECT * FROM coupon_rules
    WHERE active = 1 AND (religion = 'all' OR religion = ?) AND weight > 0
    ORDER BY weight DESC, id ASC
  `).all(place.religion);

  if (!rules.length) {
    return res.json({ won: false, message: 'Thank you for checking in! No active coupon rewards are configured right now.' });
  }

  const totalWeight = rules.reduce((s, x) => s + Number(x.weight || 0), 0);
  let r = Math.random() * totalWeight;
  let pick = rules[0];
  for (const rule of rules) {
    if (r < Number(rule.weight)) {
      pick = rule;
      break;
    }
    r -= Number(rule.weight);
  }

  if (!Number(pick.pct)) {
    return res.json({ won: false, rarity_tier: pick.rarity_tier, message: pick.label || 'Thank you for checking in! Better luck next time.' });
  }

  const prefix = String(pick.prefix || 'FC').replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'FC';
  const code = prefix + crypto.randomBytes(3).toString('hex').toUpperCase();
  const days = Math.max(1, Number(pick.validity_days || 15));
  const expiresAt = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  db.prepare(`
    INSERT INTO coupons (user_id, religion, place_id, place_name, code, pct, rarity_tier, label, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(req.user.id, place.religion, place.id, place.name, code, Number(pick.pct), pick.rarity_tier || 'Common', pick.label || `${pick.pct}% Off`, expiresAt);

  res.json({
    won: true,
    coupon: { code, pct: Number(pick.pct), rarity_tier: pick.rarity_tier, label: pick.label, expires_at: expiresAt, place_name: place.name, religion: place.religion },
    message: `[${pick.rarity_tier}] ${pick.label}! Code: ${code} (${pick.pct}% off).`,
  });
});

app.get('/api/coupons/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM coupons WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const today = new Date().toISOString().slice(0, 10);
  const rel = req.user.religion || 'hindu';
  const promos = db.prepare(`
    SELECT id, code, religion, pct, min_order, max_uses, used_count, expires_at, notes
    FROM promo_codes
    WHERE active = 1 AND expires_at >= ? AND used_count < max_uses AND (religion = 'all' OR religion = ?)
    ORDER BY pct DESC
  `).all(today, rel);
  res.json({ coupons: rows, promo_codes: promos });
});

// ============================================================
// CLERGY REVIEWS & RATINGS
// ============================================================
app.get('/api/clergy/:id/reviews', (req, res) => {
  const reviews = db
    .prepare('SELECT id, user_name, service_name, rating, comment, created_at FROM reviews WHERE clergy_id = ? ORDER BY id DESC')
    .all(Number(req.params.id));
  res.json({ reviews });
});

app.post('/api/clergy/:id/reviews', requireAuth, (req, res) => {
  const clergyId = Number(req.params.id);
  const clergy = db.prepare('SELECT * FROM clergy WHERE id = ?').get(clergyId);
  if (!clergy) return res.status(404).json({ error: 'Profile not found.' });

  const rating = Math.round(Number(req.body.rating));
  const comment = String(req.body.comment || '').trim().slice(0, 600);
  const bookingId = req.body.booking_id ? Number(req.body.booking_id) : null;
  let serviceName = String(req.body.service_name || '').trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Please select a star rating from 1 to 5.' });
  }

  if (bookingId) {
    const bk = db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(bookingId, req.user.id);
    if (!bk) return res.status(404).json({ error: 'Booking not found.' });
    if (bk.reviewed) return res.status(409).json({ error: 'You have already rated this booking.' });
    serviceName = serviceName || bk.service_name;
    db.prepare('UPDATE bookings SET reviewed = 1, status = ? WHERE id = ?').run('completed', bookingId);
  }

  db.prepare(`
    INSERT INTO reviews (clergy_id, booking_id, user_id, user_name, service_name, rating, comment)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(clergyId, bookingId, req.user.id, req.user.name, serviceName, rating, comment);

  const updated = getClergyWithRatings('WHERE id = ?', [clergyId])[0];
  res.status(201).json({ ok: true, clergy: updated });
});

// ============================================================
// BOOKINGS
// ============================================================
app.post('/api/bookings', requireAuth, (req, res) => {
  const clergyId = req.body.clergy_id ? Number(req.body.clergy_id) : null;
  const serviceId = req.body.service_id ? Number(req.body.service_id) : null;
  const bookingDate = String(req.body.booking_date || '').trim();
  const bookingTime = String(req.body.booking_time || '').trim();
  const address = String(req.body.address || '').trim();
  const notes = String(req.body.notes || '').trim();
  const religion = VALID_RELIGIONS.includes(req.body.religion) ? req.body.religion : (req.user.religion || 'hindu');

  if (!bookingDate || !bookingTime || !address) {
    return res.status(400).json({ error: 'Date, time, and address are required.' });
  }

  const clergy = clergyId ? db.prepare('SELECT * FROM clergy WHERE id = ?').get(clergyId) : null;
  const service = serviceId ? db.prepare('SELECT * FROM services WHERE id = ?').get(serviceId) : null;

  const info = db.prepare(`
    INSERT INTO bookings (user_id, user_name, user_contact, religion, clergy_id, clergy_name, service_id, service_name, booking_date, booking_time, address, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')
  `).run(
    req.user.id,
    req.user.name,
    req.user.phone || req.user.email || '',
    religion,
    clergy ? clergy.id : null,
    clergy ? clergy.name : String(req.body.clergy_name || 'Assigned Partner'),
    service ? service.id : null,
    service ? service.name : String(req.body.service_name || 'Sacred Ceremony'),
    bookingDate,
    bookingTime,
    address,
    notes
  );

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(info.lastInsertRowid);
  broadcastAdmin('booking_updated', { booking });
  res.status(201).json({ booking });
});

app.get('/api/bookings/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ bookings: rows });
});

app.post('/api/bookings/:id/cancel', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Booking not found.' });
  if (Number(row.user_id) !== Number(req.user.id)) return res.status(403).json({ error: 'You can only cancel your own bookings.' });
  if (row.status === 'cancelled') return res.status(400).json({ error: 'Booking is already cancelled.' });
  if (row.status === 'completed') return res.status(400).json({ error: 'Completed bookings cannot be cancelled.' });
  const reason = String(req.body.reason || 'Cancelled by customer').trim().slice(0, 200);
  db.prepare("UPDATE bookings SET status = 'cancelled', notes = CASE WHEN notes = '' THEN ? ELSE notes || ' | ' || ? END WHERE id = ?")
    .run(`Cancel reason: ${reason}`, `Cancel reason: ${reason}`, id);
  logAudit({ actor: req.user, action: 'BOOKING_CANCELLED_CUSTOMER', targetType: 'booking', targetId: id, details: `Cancelled booking #${id} at ${formatISTServer()}. Reason: ${reason}` });
  const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  broadcastAdmin('booking_updated', { booking: updated });
  res.json({ booking: updated });
});

app.patch('/api/bookings/:id/reschedule', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Booking not found.' });
  if (Number(row.user_id) !== Number(req.user.id)) return res.status(403).json({ error: 'You can only reschedule your own bookings.' });
  if (!['pending', 'confirmed'].includes(row.status)) return res.status(400).json({ error: `Cannot reschedule a ${row.status} booking.` });
  const newDate = String(req.body.booking_date || '').trim();
  const newTime = String(req.body.booking_time || '').trim();
  if (!newDate || !newTime) return res.status(400).json({ error: 'New date and time are required.' });
  db.prepare("UPDATE bookings SET booking_date = ?, booking_time = ?, status = 'pending' WHERE id = ?").run(newDate, newTime, id);
  logAudit({ actor: req.user, action: 'BOOKING_RESCHEDULED', targetType: 'booking', targetId: id, details: `Rescheduled booking #${id} to ${newDate} ${newTime} at ${formatISTServer()}.` });
  const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  broadcastAdmin('booking_updated', { booking: updated });
  res.json({ booking: updated });
});

app.patch('/api/bookings/:id/complete', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const bk = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!bk) return res.status(404).json({ error: 'Booking not found.' });
  if (bk.user_id !== req.user.id && !hasPermission(req.user, 'bookings')) {
    return res.status(403).json({ error: 'Not allowed.' });
  }
  db.prepare(`UPDATE bookings SET status = 'completed' WHERE id = ?`).run(id);
  res.json({ booking: db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) });
});

// ============================================================
// E-COMMERCE ORDERS (with Quality Variants, Tracking & Cancel)
// ============================================================
const VALID_ORDER_STATUSES = ['placed', 'packed', 'shipped', 'delivered', 'cancelled'];
const CANCELLABLE_ORDER_STATUSES = ['placed', 'packed'];

function makeTrackingId(orderId) {
  const yr = new Date().getFullYear();
  return `FC-${yr}-${String(orderId).padStart(5, '0')}`;
}

function defaultEstDelivery() {
  const d = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function formatOrder(o) {
  if (!o) return null;
  const items = safeParseJSON(o.items_json, []);
  let timeline = safeParseJSON(o.timeline_json, []);
  if (!Array.isArray(timeline) || !timeline.length) {
    timeline = [{
      status: 'placed',
      note: 'Order placed successfully.',
      at: o.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19),
      actor: o.user_name || 'Customer',
    }];
    if (o.status && o.status !== 'placed') {
      timeline.push({
        status: o.status,
        note: o.status === 'cancelled'
          ? (o.cancel_reason || 'Order cancelled.')
          : (o.status_note || `Order marked as ${o.status}.`),
        at: o.cancelled_at || o.updated_at || o.created_at || '',
        actor: o.status === 'cancelled' ? (o.cancel_reason ? 'Customer' : 'Admin') : 'Admin',
      });
    }
  }
  return {
    ...o,
    tracking_id: o.tracking_id || makeTrackingId(o.id),
    courier: o.courier || '',
    est_delivery: o.est_delivery || '',
    status_note: o.status_note || '',
    cancel_reason: o.cancel_reason || '',
    can_cancel: CANCELLABLE_ORDER_STATUSES.includes(o.status),
    items,
    timeline,
  };
}

app.post('/api/orders', requireAuth, (req, res) => {
  if (!isFeatureEnabled('feature_store')) {
    return res.status(403).json({ error: 'The store is currently turned off by the Master Admin.' });
  }
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const address = String(req.body.address || '').trim();
  const couponCode = String(req.body.coupon_code || '').trim().toUpperCase();
  const paymentMode = String(req.body.payment_mode || 'COD').trim();
  const religion = VALID_RELIGIONS.includes(req.body.religion) ? req.body.religion : (req.user.religion || 'hindu');

  if (!items.length) return res.status(400).json({ error: 'Your cart is empty.' });
  if (!address) return res.status(400).json({ error: 'Delivery address is required.' });

  const resolvedItems = [];
  let subtotal = 0;

  for (const rawItem of items) {
    const prodRow = db.prepare('SELECT * FROM essentials WHERE id = ?').get(Number(rawItem.id));
    if (!prodRow) continue;
    const prod = formatEssential(prodRow);
    const qty = Math.max(1, Math.min(20, Math.round(Number(rawItem.qty || 1))));
    const variant = prod.variants.find((v) => v.id === rawItem.variant_id) || prod.variants[0];
    const lineTotal = Number(variant.price) * qty;
    subtotal += lineTotal;
    resolvedItems.push({
      id: prod.id,
      name: prod.name,
      variant_id: variant.id,
      quality: variant.quality,
      label: variant.label,
      price: Number(variant.price),
      qty,
      line_total: lineTotal,
    });
  }

  if (!resolvedItems.length) return res.status(400).json({ error: 'No valid products found.' });

  let discount = 0;
  let appliedCoupon = null;
  let appliedPromo = null;
  if (couponCode) {
    const today = new Date().toISOString().slice(0, 10);
    const cp = db.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND user_id = ? AND used = 0').get(couponCode, req.user.id);
    if (cp) {
      if (cp.expires_at < today) {
        return res.status(400).json({ error: 'Coupon has expired.' });
      }
      discount = Math.round((subtotal * cp.pct) / 100);
      appliedCoupon = cp;
    } else {
      const pr = db.prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ? AND active = 1').get(couponCode);
      if (!pr) return res.status(400).json({ error: 'Coupon or promo code is invalid or already used.' });
      if (pr.expires_at < today) return res.status(400).json({ error: 'This promo code has expired.' });
      if (pr.used_count >= pr.max_uses) return res.status(400).json({ error: 'This promo code has reached its usage limit.' });
      if (pr.religion !== 'all' && pr.religion !== religion) return res.status(400).json({ error: `This promo code is only for ${pr.religion} store orders.` });
      if (subtotal < Number(pr.min_order || 0)) return res.status(400).json({ error: `Minimum order ₹${pr.min_order} required for ${pr.code}.` });
      discount = Math.round((subtotal * pr.pct) / 100);
      appliedPromo = pr;
    }
  }

  const total = Math.max(0, subtotal - discount);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const initialTimeline = JSON.stringify([{
    status: 'placed',
    note: 'Order placed successfully. Preparing for confirmation.',
    at: nowStr,
    actor: req.user.name,
  }]);
  const estDelivery = defaultEstDelivery();

  const info = db.prepare(`
    INSERT INTO orders (user_id, user_name, user_contact, religion, items_json, subtotal, discount, coupon_code, total, address, payment_mode, status, est_delivery, timeline_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?, ?, datetime('now'))
  `).run(
    req.user.id,
    req.user.name,
    req.user.phone || req.user.email || '',
    religion,
    JSON.stringify(resolvedItems),
    subtotal,
    discount,
    appliedCoupon ? appliedCoupon.code : (appliedPromo ? appliedPromo.code : null),
    total,
    address,
    paymentMode,
    estDelivery,
    initialTimeline
  );

  const trackingId = makeTrackingId(info.lastInsertRowid);
  db.prepare('UPDATE orders SET tracking_id = ? WHERE id = ?').run(trackingId, info.lastInsertRowid);

  if (appliedCoupon) {
    db.prepare('UPDATE coupons SET used = 1 WHERE id = ?').run(appliedCoupon.id);
  }
  if (appliedPromo) {
    db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(appliedPromo.id);
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(info.lastInsertRowid);
  const fullOrder = formatOrder(order);
  broadcastAdmin('order_updated', { order: fullOrder });
  res.status(201).json({ order: fullOrder });
});

app.get('/api/orders/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ orders: rows.map(formatOrder) });
});

app.get('/api/orders/:id/track', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid order ID.' });
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  const isAdmin = ['master_admin', 'sub_admin'].includes(req.user.role);
  if (!isAdmin && Number(row.user_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'You can only track your own orders.' });
  }
  res.json({ order: formatOrder(row) });
});

app.post('/api/orders/:id/cancel', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid order ID.' });
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  if (Number(row.user_id) !== Number(req.user.id)) {
    return res.status(403).json({ error: 'You can only cancel your own orders.' });
  }
  if (row.status === 'cancelled') {
    return res.status(400).json({ error: 'This order is already cancelled.' });
  }
  if (!CANCELLABLE_ORDER_STATUSES.includes(row.status)) {
    return res.status(400).json({ error: `Orders that are already ${row.status} cannot be cancelled online. Please contact support.` });
  }

  const reason = String(req.body.reason || 'Cancelled by customer').trim().slice(0, 250);
  const formattedExisting = formatOrder(row);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const nextTimeline = [
    ...formattedExisting.timeline,
    { status: 'cancelled', note: reason || 'Cancelled by customer.', at: nowStr, actor: req.user.name },
  ];

  db.prepare(`
    UPDATE orders
    SET status = 'cancelled', cancel_reason = ?, status_note = ?, cancelled_at = datetime('now'), timeline_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(reason, reason, JSON.stringify(nextTimeline), id);

  logAudit({
    actor: req.user,
    action: 'ORDER_CANCELLED_CUSTOMER',
    targetType: 'order',
    targetId: id,
    details: `Customer ${req.user.name} cancelled order #${id}. Reason: ${reason}`,
  });

  const updated = formatOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));
  broadcastAdmin('order_updated', { order: updated });
  broadcastPublic('order_status_updated', { order_id: id, user_id: updated.user_id, status: 'cancelled' });
  res.json({ order: updated });
});

// ============================================================
// ADMIN DASHBOARD OVERVIEW, REAL-TIME CUSTOMERS & FEATURE FLAGS
// ============================================================
app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const stats = {
    customers: db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'user'`).get().c,
    places: db.prepare('SELECT COUNT(*) AS c FROM places').get().c,
    clergy: db.prepare('SELECT COUNT(*) AS c FROM clergy').get().c,
    services: db.prepare('SELECT COUNT(*) AS c FROM services').get().c,
    essentials: db.prepare('SELECT COUNT(*) AS c FROM essentials').get().c,
    vendors: db.prepare('SELECT COUNT(*) AS c FROM vendors').get().c,
    promo_codes: db.prepare('SELECT COUNT(*) AS c FROM promo_codes WHERE active = 1').get().c,
    bookings: db.prepare('SELECT COUNT(*) AS c FROM bookings').get().c,
    orders: db.prepare('SELECT COUNT(*) AS c FROM orders').get().c,
    coupons: db.prepare('SELECT COUNT(*) AS c FROM coupons').get().c,
    sub_admins: db.prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'sub_admin' AND status = 'active'`).get().c,
    reviews: db.prepare('SELECT COUNT(*) AS c FROM reviews').get().c,
    blocked_attempts: db.prepare('SELECT COUNT(*) AS c FROM audit_logs WHERE allowed = 0').get().c,
  };
  res.json({ stats, religion_counts: getReligionCounts(), features: getFeatureFlags().flags, db_status: getTursoStatus(), me: req.user });
});

// All Admins receive the live customer/leads list (Name, Phone, Email, Verified, Religion)
app.get('/api/admin/customers', requireAdmin, (_req, res) => {
  res.json({ customers: getCustomerList(), religion_counts: getReligionCounts() });
});

// Master Admin ON/OFF Feature Toggles (broadcasts instantly to entire app!)
app.get('/api/admin/features', requireAdmin, (_req, res) => {
  res.json(getFeatureFlags());
});

app.patch('/api/admin/features/:key', requireAdmin, requireMasterAdmin('BLOCKED_FEATURE_TOGGLE'), (req, res) => {
  const key = String(req.params.key || '').trim();
  const existing = db.prepare('SELECT * FROM app_settings WHERE key = ?').get(key);
  if (!existing) return res.status(404).json({ error: 'Feature flag not found.' });

  const enabled = Boolean(req.body.enabled);
  db.prepare(`UPDATE app_settings SET value = ?, updated_at = datetime('now') WHERE key = ?`)
    .run(enabled ? 'true' : 'false', key);

  const payload = getFeatureFlags();
  logAudit({
    actor: req.user,
    action: 'FEATURE_FLAG_TOGGLED',
    targetType: 'feature',
    targetId: key,
    details: `${existing.label} switched ${enabled ? 'ON' : 'OFF'} globally across the entire app.`,
  });

  // Push instantly to every connected user and admin!
  broadcastPublic('features_updated', payload);
  broadcastAdmin('features_updated', payload);
  res.json(payload);
});

// ============================================================
// PAYMENT GATEWAYS & UPI QR SETTINGS (Master Admin Controlled)
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS payment_settings (
    provider TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'test',
    public_key TEXT NOT NULL DEFAULT '',
    secret_key TEXT NOT NULL DEFAULT '',
    upi_id TEXT NOT NULL DEFAULT '',
    qr_image TEXT NOT NULL DEFAULT '',
    payment_link TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const seedPay = db.prepare(`
  INSERT OR IGNORE INTO payment_settings (provider, label, enabled, mode, instructions)
  VALUES (?, ?, ?, ?, ?)
`);
seedPay.run('cod', 'Cash on Delivery (COD)', 1, 'live', 'Pay securely in cash when your sacred essentials arrive.');
seedPay.run('upi_qr', 'UPI / QR Code Pay', 1, 'live', 'Scan the QR code with GPay, PhonePe, or Paytm and confirm your order.');
seedPay.run('razorpay', 'Razorpay', 0, 'test', 'Paste your Razorpay Key ID (rzp_test_... / rzp_live_...) and optional Secret Key.');
seedPay.run('paypal', 'PayPal', 0, 'sandbox', 'Paste your PayPal Client ID, Merchant Email, or direct PayPal.me payment link.');
seedPay.run('custom_link', 'Custom Gateway / Payment Link', 0, 'live', 'Paste any external checkout link or gateway reference.');

function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 4) return '••••';
  return '••••••' + val.slice(-4);
}

function getPublicPaymentMethods() {
  const rows = db.prepare('SELECT provider, label, enabled, mode, public_key, upi_id, qr_image, payment_link, instructions FROM payment_settings WHERE enabled = 1 ORDER BY rowid ASC').all();
  return rows.map((r) => ({ ...r, enabled: Boolean(r.enabled) }));
}

function getAdminPaymentMethods() {
  const rows = db.prepare('SELECT * FROM payment_settings ORDER BY rowid ASC').all();
  return rows.map((r) => ({
    provider: r.provider,
    label: r.label,
    enabled: Boolean(r.enabled),
    mode: r.mode,
    public_key: r.public_key,
    has_secret: Boolean(r.secret_key),
    secret_masked: maskSecret(r.secret_key),
    upi_id: r.upi_id,
    qr_image: r.qr_image,
    payment_link: r.payment_link,
    instructions: r.instructions,
    updated_at: r.updated_at,
  }));
}

app.get('/api/payments/public', (_req, res) => {
  res.json({ methods: getPublicPaymentMethods() });
});

app.get('/api/admin/payments', requireAdmin, requireMasterAdmin('BLOCKED_PAYMENTS_VIEW'), (_req, res) => {
  res.json({ methods: getAdminPaymentMethods() });
});

app.patch('/api/admin/payments/:provider', requireAdmin, requireMasterAdmin('BLOCKED_PAYMENT_EDIT'), (req, res) => {
  const provider = String(req.params.provider || '').trim();
  const ex = db.prepare('SELECT * FROM payment_settings WHERE provider = ?').get(provider);
  if (!ex) return res.status(404).json({ error: 'Payment provider not found.' });

  const b = req.body;
  const enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : ex.enabled;
  const label = b.label !== undefined ? String(b.label).trim() : ex.label;
  const mode = b.mode !== undefined ? String(b.mode).trim() : ex.mode;
  const publicKey = b.public_key !== undefined ? String(b.public_key).trim() : ex.public_key;
  const secretKey = b.secret_key && String(b.secret_key).trim() ? String(b.secret_key).trim() : ex.secret_key;
  const upiId = b.upi_id !== undefined ? String(b.upi_id).trim() : ex.upi_id;
  const qrImage = b.qr_image !== undefined ? String(b.qr_image).trim() : ex.qr_image;
  const paymentLink = b.payment_link !== undefined ? String(b.payment_link).trim() : ex.payment_link;
  const instructions = b.instructions !== undefined ? String(b.instructions).trim() : ex.instructions;

  db.prepare(`
    UPDATE payment_settings
    SET label=?, enabled=?, mode=?, public_key=?, secret_key=?, upi_id=?, qr_image=?, payment_link=?, instructions=?, updated_at=datetime('now')
    WHERE provider=?
  `).run(label, enabled, mode, publicKey, secretKey, upiId, qrImage, paymentLink, instructions, provider);

  logAudit({
    actor: req.user,
    action: 'PAYMENT_CONFIG_UPDATED',
    targetType: 'payment',
    targetId: provider,
    details: `${label} set ${enabled ? 'ON' : 'OFF'} (${mode}).${b.secret_key ? ' Secret key updated.' : ''}`,
  });

  const pub = getPublicPaymentMethods();
  broadcastPublic('payments_updated', { methods: pub });
  broadcastAdmin('payments_updated', { methods: pub });
  res.json({ methods: getAdminPaymentMethods(), public_methods: pub });
});

// ============================================================
// MULTI-LEVEL ADMIN RBAC (Master Admin ONLY can manage admins!)
// ============================================================
app.get('/api/admins', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT * FROM users
    WHERE role IN ('master_admin', 'sub_admin')
    ORDER BY CASE role WHEN 'master_admin' THEN 0 ELSE 1 END, id ASC
  `).all();
  res.json({ admins: rows.map(sanitizeUser) });
});

app.post('/api/admins', requireAdmin, requireMasterAdmin('BLOCKED_ADMIN_CREATE'), (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
  const phone = req.body.phone ? String(req.body.phone).replace(/\D/g, '') : null;
  const password = String(req.body.password || 'Admin@123');
  const photo = String(req.body.photo || '').trim();
  const bio = String(req.body.bio || '').trim();
  const roleTitle = String(req.body.role_title || 'Sub-Admin').trim();
  const responsibilities = String(req.body.responsibilities || '').trim();
  const permissions = Array.isArray(req.body.permissions) ? req.body.permissions : ['places'];
  const assignedFaiths = Array.isArray(req.body.assigned_faiths) ? req.body.assigned_faiths : ['all'];

  if (!name || (!email && !phone)) {
    return res.status(400).json({ error: 'Name and email or phone are required.' });
  }
  try {
    const info = db.prepare(`
      INSERT INTO users (name, email, phone, password_hash, role, status, photo, bio, role_title, responsibilities, permissions_json, assigned_faiths_json)
      VALUES (?, ?, ?, ?, 'sub_admin', 'active', ?, ?, ?, ?, ?, ?)
    `).run(
      name,
      email,
      phone,
      hashPassword(password),
      photo,
      bio,
      roleTitle,
      responsibilities,
      JSON.stringify(permissions),
      JSON.stringify(assignedFaiths)
    );
    const created = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid));
    logAudit({
      actor: req.user,
      action: 'ADMIN_CREATED',
      targetType: 'admin',
      targetId: created.id,
      details: `Master Admin created sub-admin ${created.name} (${created.role_title}).`,
    });
    res.status(201).json({ admin: created });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email or phone already in use.' });
    }
    res.status(500).json({ error: 'Could not create sub-admin.' });
  }
});

app.patch('/api/admins/:id', requireAdmin, requireMasterAdmin('BLOCKED_ADMIN_EDIT'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM users WHERE id = ? AND role IN ('master_admin','sub_admin')`).get(id);
  if (!existing) return res.status(404).json({ error: 'Admin profile not found.' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  const email = req.body.email !== undefined ? (String(req.body.email).trim().toLowerCase() || null) : existing.email;
  const phone = req.body.phone !== undefined ? (String(req.body.phone).replace(/\D/g, '') || null) : existing.phone;
  const photo = req.body.photo !== undefined ? String(req.body.photo).trim() : existing.photo;
  const bio = req.body.bio !== undefined ? String(req.body.bio).trim() : existing.bio;
  const roleTitle = req.body.role_title !== undefined ? String(req.body.role_title).trim() : existing.role_title;
  const responsibilities = req.body.responsibilities !== undefined ? String(req.body.responsibilities).trim() : existing.responsibilities;
  const status = req.body.status && ['active', 'suspended'].includes(req.body.status) && existing.role !== 'master_admin'
    ? req.body.status
    : existing.status;
  const permissionsJson = Array.isArray(req.body.permissions) && existing.role !== 'master_admin'
    ? JSON.stringify(req.body.permissions)
    : existing.permissions_json;
  const assignedFaithsJson = Array.isArray(req.body.assigned_faiths)
    ? JSON.stringify(req.body.assigned_faiths)
    : existing.assigned_faiths_json;
  const bumpTv = status === 'suspended' ? existing.token_version + 1 : existing.token_version;

  try {
    db.prepare(`
      UPDATE users
      SET name=?, email=?, phone=?, photo=?, bio=?, role_title=?, responsibilities=?, status=?, permissions_json=?, assigned_faiths_json=?, token_version=?, updated_at=datetime('now')
      WHERE id=?
    `).run(name, email, phone, photo, bio, roleTitle, responsibilities, status, permissionsJson, assignedFaithsJson, bumpTv, id);

    if (req.body.password && String(req.body.password).length >= 6) {
      db.prepare('UPDATE users SET password_hash=?, token_version=token_version+1 WHERE id=?').run(hashPassword(req.body.password), id);
    }

    const updated = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
    logAudit({
      actor: req.user,
      action: 'ADMIN_PROFILE_UPDATED',
      targetType: 'admin',
      targetId: id,
      details: `Updated profile/settings for ${updated.name} (${updated.role_title}).`,
    });
    res.json({ admin: updated });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email or phone already in use by another account.' });
    }
    res.status(500).json({ error: 'Could not update admin profile.' });
  }
});

app.delete('/api/admins/:id', requireAdmin, requireMasterAdmin('BLOCKED_ADMIN_DELETE'), (req, res) => {
  const id = Number(req.params.id);
  const target = db.prepare(`SELECT * FROM users WHERE id = ? AND role IN ('master_admin','sub_admin')`).get(id);
  if (!target) return res.status(404).json({ error: 'Admin account not found.' });
  if (target.role === 'master_admin' || target.id === req.user.id) {
    return res.status(400).json({ error: 'The Master Admin account cannot be removed.' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAudit({
    actor: req.user,
    action: 'ADMIN_DELETED',
    targetType: 'admin',
    targetId: id,
    details: `Master Admin removed sub-admin ${target.name} (${target.email || target.phone}).`,
  });
  res.json({ deleted: true, id });
});

app.get('/api/audit-logs', requireAdmin, (req, res) => {
  const isMaster = req.user.role === 'master_admin';
  const rows = isMaster
    ? db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120').all()
    : db.prepare('SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY id DESC LIMIT 40').all(req.user.id);
  res.json({ logs: rows });
});

// ============================================================
// ADMIN CRUD: PLACES
// ============================================================

function normalizeOpenSlots(raw) {
  let list = raw;
  if (typeof raw === 'string') {
    list = safeParseJSON(raw, []);
  }
  if (!Array.isArray(list)) return [];
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  return list
    .map((slot, i) => ({
      label: String(slot?.label || `Session ${i + 1}`).trim().slice(0, 40),
      open: String(slot?.open || '').trim(),
      close: String(slot?.close || '').trim(),
    }))
    .filter((slot) => timeRe.test(slot.open) && timeRe.test(slot.close) && slot.open !== slot.close)
    .slice(0, 6);
}

function parseGeoCoordServer(raw, axis = 'lat') {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const max = axis === 'lat' ? 90 : 180;
    return Math.abs(raw) <= max ? Number(raw.toFixed(6)) : null;
  }
  const str = String(raw).trim().toUpperCase();
  if (!str) return null;
  const max = axis === 'lat' ? 90 : 180;
  const dms = str.match(/(-?\d+(?:\.\d+)?)\s*[°D\s]+\s*(\d+(?:\.\d+)?)\s*['’M\s]+\s*(\d+(?:\.\d+)?)?\s*["”S]?\s*([NSEW])?/);
  if (dms && (str.includes('°') || str.includes("'") || str.includes('’'))) {
    let val = Math.abs(Number(dms[1])) + Number(dms[2] || 0) / 60 + Number(dms[3] || 0) / 3600;
    const dir = dms[4] || '';
    if (String(dms[1]).startsWith('-') || dir === 'S' || dir === 'W') val = -val;
    return Number.isFinite(val) && Math.abs(val) <= max ? Number(val.toFixed(6)) : null;
  }
  const numMatch = str.match(/-?\d+(?:\.\d+)?/);
  if (!numMatch) return null;
  let val = Number(numMatch[0]);
  if (/[SW]/.test(str)) val = -Math.abs(val);
  else if (/[NE]/.test(str) && !str.startsWith('-')) val = Math.abs(val);
  return Number.isFinite(val) && Math.abs(val) <= max ? Number(val.toFixed(6)) : null;
}

function formatPlace(p) {
  if (!p) return null;
  return { ...p, open_slots: normalizeOpenSlots(p.open_slots_json) };
}

app.get('/api/admin/places', requireAdmin, (_req, res) => {
  res.json({ places: db.prepare('SELECT * FROM places ORDER BY religion, id DESC').all().map(formatPlace) });
});

const ALLOWED_FONTS = ['Plus Jakarta Sans', 'Fraunces', 'Playfair Display', 'Lora', 'Poppins', 'Cinzel', 'Noto Sans Devanagari'];

app.post('/api/admin/places', requireAdmin, requirePerm('places'), (req, res) => {
  const b = req.body;
  if (!VALID_RELIGIONS.includes(b.religion) || !b.name) {
    return res.status(400).json({ error: 'Valid religion and name are required.' });
  }
  const font = ALLOWED_FONTS.includes(b.desc_font) ? b.desc_font : 'Plus Jakarta Sans';
  const lat = parseGeoCoordServer(b.lat, 'lat');
  const lng = parseGeoCoordServer(b.lng, 'lng');
  if (lat === null || lng === null) {
    return res.status(400).json({ error: 'Enter valid Latitude (-90 to 90 N/S) and Longitude (-180 to 180 E/W).' });
  }
  const openSlots = normalizeOpenSlots(b.open_slots ?? b.open_slots_json);
  const info = db.prepare(`
    INSERT INTO places (religion, name, lat, lng, desc, desc_font, event_name, event_time, duration_min, guide_name, address, image, open_slots_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(b.religion, b.name, lat, lng, b.desc || '', font, b.event_name || 'Prayer', b.event_time || '18:30', Number(b.duration_min || 30), b.guide_name || '', b.address || '', b.image || `/assets/${b.religion === 'hindu' ? 'temple' : b.religion === 'muslim' ? 'mosque' : b.religion === 'sikh' ? 'gurudwara' : 'church'}.jpg`, JSON.stringify(openSlots));
  logAudit({ actor: req.user, action: 'PLACE_CREATED', targetType: 'place', targetId: info.lastInsertRowid, details: `Added ${b.name} (${b.religion}) [${lat}, ${lng}] with ${openSlots.length} timing slot(s).` });
  res.status(201).json({ place: formatPlace(db.prepare('SELECT * FROM places WHERE id = ?').get(info.lastInsertRowid)) });
});

app.patch('/api/admin/places/:id', requireAdmin, requirePerm('places'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM places WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Place not found.' });
  const b = req.body;
  const font = b.desc_font && ALLOWED_FONTS.includes(b.desc_font) ? b.desc_font : (ex.desc_font || 'Plus Jakarta Sans');
  let nextLat = ex.lat;
  let nextLng = ex.lng;
  if (b.lat !== undefined) {
    const parsed = parseGeoCoordServer(b.lat, 'lat');
    if (parsed === null) return res.status(400).json({ error: 'Invalid Latitude (-90 to 90 N/S).' });
    nextLat = parsed;
  }
  if (b.lng !== undefined) {
    const parsed = parseGeoCoordServer(b.lng, 'lng');
    if (parsed === null) return res.status(400).json({ error: 'Invalid Longitude (-180 to 180 E/W).' });
    nextLng = parsed;
  }
  const openSlotsJson = (b.open_slots !== undefined || b.open_slots_json !== undefined)
    ? JSON.stringify(normalizeOpenSlots(b.open_slots ?? b.open_slots_json))
    : (ex.open_slots_json || '[]');
  db.prepare(`
    UPDATE places SET religion=?, name=?, lat=?, lng=?, desc=?, desc_font=?, event_name=?, event_time=?, duration_min=?, guide_name=?, address=?, image=?, open_slots_json=?
    WHERE id=?
  `).run(
    VALID_RELIGIONS.includes(b.religion) ? b.religion : ex.religion,
    b.name ?? ex.name,
    nextLat,
    nextLng,
    b.desc ?? ex.desc,
    font,
    b.event_name ?? ex.event_name,
    b.event_time ?? ex.event_time,
    b.duration_min !== undefined ? Number(b.duration_min) : ex.duration_min,
    b.guide_name ?? ex.guide_name,
    b.address ?? ex.address,
    b.image ?? ex.image,
    openSlotsJson,
    id
  );
  logAudit({ actor: req.user, action: 'PLACE_UPDATED', targetType: 'place', targetId: id, details: `Updated place ${b.name ?? ex.name} [${nextLat}, ${nextLng}].` });
  res.json({ place: formatPlace(db.prepare('SELECT * FROM places WHERE id = ?').get(id)) });
});

app.delete('/api/admin/places/:id', requireAdmin, requirePerm('places'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM places WHERE id = ?').run(id);
  logAudit({ actor: req.user, action: 'PLACE_DELETED', targetType: 'place', targetId: id, details: `Removed place #${id}.` });
  res.json({ deleted: true });
});

// ============================================================
// ADMIN CRUD: CLERGY (Pandit Ji / Maulana / Granthi / Pastor)
// ============================================================
app.get('/api/admin/clergy', requireAdmin, (_req, res) => {
  res.json({ clergy: getClergyWithRatings() });
});

app.post('/api/admin/clergy', requireAdmin, requirePerm('clergy'), (req, res) => {
  const b = req.body;
  if (!VALID_RELIGIONS.includes(b.religion) || !b.name) {
    return res.status(400).json({ error: 'Valid religion and name are required.' });
  }
  const info = db.prepare(`
    INSERT INTO clergy (religion, name, title, exp_years, specialties, lat, lng, radius_km, verified, languages, photo, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.religion,
    b.name,
    b.title || '',
    Number(b.exp_years || 1),
    b.specialties || '',
    Number(b.lat || 28.55),
    Number(b.lng || 77.20),
    Number(b.radius_km || 15),
    b.verified === false ? 0 : 1,
    b.languages || 'Hindi, English',
    b.photo || '/assets/admin_master.jpg',
    b.bio || ''
  );
  logAudit({ actor: req.user, action: 'CLERGY_CREATED', targetType: 'clergy', targetId: info.lastInsertRowid, details: `Added profile ${b.name} (${b.religion}).` });
  res.status(201).json({ clergy: getClergyWithRatings('WHERE id = ?', [info.lastInsertRowid])[0] });
});

app.patch('/api/admin/clergy/:id', requireAdmin, requirePerm('clergy'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM clergy WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Clergy profile not found.' });
  const b = req.body;
  db.prepare(`
    UPDATE clergy SET religion=?, name=?, title=?, exp_years=?, specialties=?, lat=?, lng=?, radius_km=?, verified=?, languages=?, photo=?, bio=?
    WHERE id=?
  `).run(
    VALID_RELIGIONS.includes(b.religion) ? b.religion : ex.religion,
    b.name ?? ex.name,
    b.title ?? ex.title,
    b.exp_years !== undefined ? Number(b.exp_years) : ex.exp_years,
    b.specialties ?? ex.specialties,
    b.lat !== undefined ? Number(b.lat) : ex.lat,
    b.lng !== undefined ? Number(b.lng) : ex.lng,
    b.radius_km !== undefined ? Number(b.radius_km) : ex.radius_km,
    b.verified !== undefined ? (b.verified ? 1 : 0) : ex.verified,
    b.languages ?? ex.languages,
    b.photo ?? ex.photo,
    b.bio ?? ex.bio,
    id
  );
  logAudit({ actor: req.user, action: 'CLERGY_UPDATED', targetType: 'clergy', targetId: id, details: `Updated profile ${b.name ?? ex.name}.` });
  res.json({ clergy: getClergyWithRatings('WHERE id = ?', [id])[0] });
});

app.delete('/api/admin/clergy/:id', requireAdmin, requirePerm('clergy'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM clergy WHERE id = ?').run(id);
  logAudit({ actor: req.user, action: 'CLERGY_DELETED', targetType: 'clergy', targetId: id, details: `Removed clergy #${id}.` });
  res.json({ deleted: true });
});

// ============================================================
// ADMIN CRUD: E-COMMERCE ESSENTIALS (Flipkart-style Multi-Quality)
// ============================================================
function normalizeVariants(inputVariants, fallbackPrice, fallbackMrp, fallbackUnit, fallbackStock) {
  if (Array.isArray(inputVariants) && inputVariants.length) {
    return inputVariants
      .filter((v) => v && (v.quality || v.label) && Number(v.price) > 0)
      .map((v, idx) => ({
        id: v.id ? String(v.id) : `v${idx + 1}`,
        quality: String(v.quality || 'Standard').trim(),
        label: String(v.label || '1 pack').trim(),
        price: Number(v.price),
        mrp: Number(v.mrp || Math.round(Number(v.price) * 1.25)),
        stock: Number(v.stock ?? 20),
      }));
  }
  return [{
    id: 'std',
    quality: 'Standard',
    label: fallbackUnit || '1 pack',
    price: Number(fallbackPrice || 100),
    mrp: Number(fallbackMrp || Math.round(Number(fallbackPrice || 100) * 1.25)),
    stock: Number(fallbackStock ?? 20),
  }];
}

app.get('/api/admin/essentials', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM essentials ORDER BY religion, id DESC').all();
  res.json({ essentials: rows.map(formatEssential) });
});

app.post('/api/admin/essentials', requireAdmin, requirePerm('essentials'), (req, res) => {
  const b = req.body;
  if (!VALID_RELIGIONS.includes(b.religion) || !b.name) {
    return res.status(400).json({ error: 'Valid religion and product name are required.' });
  }
  const variants = normalizeVariants(b.variants, b.price, b.mrp, b.unit, b.stock);
  const first = variants[0];
  const info = db.prepare(`
    INSERT INTO essentials (religion, name, category, price, mrp, unit, desc, highlights, image, stock, variants_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    b.religion,
    b.name,
    b.category || 'Essentials',
    first.price,
    first.mrp,
    first.label,
    b.desc || '',
    b.highlights || '',
    b.image || '/assets/essentials.jpg',
    variants.reduce((acc, v) => acc + Number(v.stock || 0), 0),
    JSON.stringify(variants)
  );
  logAudit({ actor: req.user, action: 'PRODUCT_CREATED', targetType: 'essential', targetId: info.lastInsertRowid, details: `Listed product ${b.name} with ${variants.length} quality variant(s).` });
  res.status(201).json({ essential: formatEssential(db.prepare('SELECT * FROM essentials WHERE id = ?').get(info.lastInsertRowid)) });
});

app.patch('/api/admin/essentials/:id', requireAdmin, requirePerm('essentials'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM essentials WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Product not found.' });
  const b = req.body;
  const variants = b.variants
    ? normalizeVariants(b.variants, b.price ?? ex.price, b.mrp ?? ex.mrp, b.unit ?? ex.unit, b.stock ?? ex.stock)
    : safeParseJSON(ex.variants_json, []);
  const first = variants[0] || { price: ex.price, mrp: ex.mrp, label: ex.unit };
  const totalStock = variants.reduce((acc, v) => acc + Number(v.stock || 0), 0);

  db.prepare(`
    UPDATE essentials SET religion=?, name=?, category=?, price=?, mrp=?, unit=?, desc=?, highlights=?, image=?, stock=?, variants_json=?
    WHERE id=?
  `).run(
    VALID_RELIGIONS.includes(b.religion) ? b.religion : ex.religion,
    b.name ?? ex.name,
    b.category ?? ex.category,
    first.price,
    first.mrp,
    first.label,
    b.desc ?? ex.desc,
    b.highlights ?? ex.highlights,
    b.image ?? ex.image,
    totalStock,
    JSON.stringify(variants),
    id
  );
  logAudit({ actor: req.user, action: 'PRODUCT_UPDATED', targetType: 'essential', targetId: id, details: `Updated product ${b.name ?? ex.name}.` });
  res.json({ essential: formatEssential(db.prepare('SELECT * FROM essentials WHERE id = ?').get(id)) });
});

app.delete('/api/admin/essentials/:id', requireAdmin, requirePerm('essentials'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM essentials WHERE id = ?').run(id);
  logAudit({ actor: req.user, action: 'PRODUCT_DELETED', targetType: 'essential', targetId: id, details: `Removed product #${id}.` });
  res.json({ deleted: true });
});

// ============================================================
// ADMIN CRUD: SERVICES, BOOKINGS, ORDERS
// ============================================================
app.get('/api/admin/services', requireAdmin, (_req, res) => {
  res.json({ services: db.prepare('SELECT * FROM services ORDER BY religion, id DESC').all() });
});

app.post('/api/admin/services', requireAdmin, requirePerm('services'), (req, res) => {
  const b = req.body;
  if (!VALID_RELIGIONS.includes(b.religion) || !b.name) {
    return res.status(400).json({ error: 'Valid religion and service name required.' });
  }
  const info = db.prepare(`
    INSERT INTO services (religion, name, est_price, duration_label, items, desc)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(b.religion, b.name, Number(b.est_price || 1500), b.duration_label || '1.5 hrs', b.items || '', b.desc || '');
  res.status(201).json({ service: db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid) });
});

app.delete('/api/admin/services/:id', requireAdmin, requirePerm('services'), (req, res) => {
  db.prepare('DELETE FROM services WHERE id = ?').run(Number(req.params.id));
  res.json({ deleted: true });
});

app.get('/api/admin/bookings', requireAdmin, (_req, res) => {
  res.json({ bookings: db.prepare('SELECT * FROM bookings ORDER BY id DESC').all() });
});

app.patch('/api/admin/bookings/:id', requireAdmin, requirePerm('bookings'), (req, res) => {
  const status = ['confirmed', 'completed', 'cancelled', 'pending'].includes(req.body.status) ? req.body.status : 'confirmed';
  db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, Number(req.params.id));
  logAudit({ actor: req.user, action: 'BOOKING_STATUS', targetType: 'booking', targetId: req.params.id, details: `Marked booking #${req.params.id} as ${status}.` });
  res.json({ booking: db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(req.params.id)) });
});

app.get('/api/admin/orders', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  res.json({ orders: rows.map(formatOrder) });
});

app.patch('/api/admin/orders/:id', requireAdmin, requirePerm('orders'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found.' });
  const status = VALID_ORDER_STATUSES.includes(req.body.status) ? req.body.status : existing.status;
  const trackingId = req.body.tracking_id !== undefined ? String(req.body.tracking_id).trim().slice(0, 60) : (existing.tracking_id || makeTrackingId(id));
  const courier = req.body.courier !== undefined ? String(req.body.courier).trim().slice(0, 80) : (existing.courier || '');
  const estDelivery = req.body.est_delivery !== undefined ? String(req.body.est_delivery).trim().slice(0, 40) : (existing.est_delivery || '');
  const statusNote = req.body.status_note !== undefined ? String(req.body.status_note).trim().slice(0, 220) : (existing.status_note || '');
  const cancelReason = status === 'cancelled' ? (String(req.body.cancel_reason || statusNote || existing.cancel_reason || 'Cancelled by admin').trim().slice(0, 250)) : (existing.cancel_reason || '');

  const formattedPrev = formatOrder(existing);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const noteChanged = req.body.status_note !== undefined && statusNote !== (existing.status_note || '');
  const statusChanged = status !== existing.status;
  const nextTimeline = (statusChanged || noteChanged)
    ? [...formattedPrev.timeline, { status, note: statusNote || (status === 'cancelled' ? cancelReason : `Order marked as ${status}.`), at: nowStr, actor: req.user.name }]
    : formattedPrev.timeline;

  db.prepare(`
    UPDATE orders
    SET status = ?, tracking_id = ?, courier = ?, est_delivery = ?, status_note = ?, cancel_reason = ?,
        cancelled_at = CASE WHEN ? = 'cancelled' THEN COALESCE(cancelled_at, datetime('now')) ELSE cancelled_at END,
        timeline_json = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, trackingId, courier, estDelivery, statusNote, cancelReason, status, JSON.stringify(nextTimeline), id);

  logAudit({
    actor: req.user,
    action: 'ORDER_STATUS',
    targetType: 'order',
    targetId: id,
    details: `Order #${id} → ${status}${trackingId ? ` | Track: ${trackingId}` : ''}${courier ? ` | ${courier}` : ''} (${formatISTServer()})`,
  });
  const updated = formatOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id));
  broadcastAdmin('order_updated', { order: updated });
  broadcastPublic('order_status_updated', { order_id: id, user_id: updated.user_id, status });
  res.json({ ok: true, order: updated });
});

app.get('/api/admin/coupons', requireAdmin, (_req, res) => {
  res.json({ coupons: db.prepare('SELECT * FROM coupons ORDER BY id DESC LIMIT 100').all() });
});

// ============================================================
// ADMIN CRUD: FULLY CONTROLLED COUPON RULES (Rarity / Odds) & PROMO CODES
// ============================================================
const VALID_SCOPES = ['all', 'hindu', 'muslim', 'sikh', 'christian'];

app.get('/api/admin/coupon-rules', requireAdmin, (_req, res) => {
  const rules = db.prepare('SELECT * FROM coupon_rules ORDER BY active DESC, weight DESC, id ASC').all();
  res.json({ rules });
});

app.post('/api/admin/coupon-rules', requireAdmin, requirePerm('coupons'), (req, res) => {
  const b = req.body;
  const label = String(b.label || '').trim();
  if (!label) return res.status(400).json({ error: 'Reward label is required.' });
  const religion = VALID_SCOPES.includes(b.religion) ? b.religion : 'all';
  const pct = Math.max(0, Math.min(90, Math.round(Number(b.pct || 0))));
  const weight = Math.max(0.01, Number(b.weight || 10));
  const rarityTier = String(b.rarity_tier || 'Common').trim();
  const validityDays = Math.max(0, Math.round(Number(b.validity_days ?? 15)));
  const prefix = String(b.prefix || 'FC').replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'FC';
  const active = b.active === false ? 0 : 1;

  const info = db.prepare(`
    INSERT INTO coupon_rules (religion, label, pct, weight, rarity_tier, validity_days, prefix, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(religion, label, pct, weight, rarityTier, validityDays, prefix, active);
  logAudit({ actor: req.user, action: 'COUPON_RULE_CREATED', targetType: 'coupon_rule', targetId: info.lastInsertRowid, details: `Added coupon tier "${label}" (${pct}%, weight ${weight}, ${rarityTier}).` });
  res.status(201).json({ rule: db.prepare('SELECT * FROM coupon_rules WHERE id = ?').get(info.lastInsertRowid) });
});

app.patch('/api/admin/coupon-rules/:id', requireAdmin, requirePerm('coupons'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM coupon_rules WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Coupon rule not found.' });
  const b = req.body;
  const religion = b.religion && VALID_SCOPES.includes(b.religion) ? b.religion : ex.religion;
  const label = b.label !== undefined ? String(b.label).trim() : ex.label;
  const pct = b.pct !== undefined ? Math.max(0, Math.min(90, Math.round(Number(b.pct)))) : ex.pct;
  const weight = b.weight !== undefined ? Math.max(0.01, Number(b.weight)) : ex.weight;
  const rarityTier = b.rarity_tier !== undefined ? String(b.rarity_tier).trim() : ex.rarity_tier;
  const validityDays = b.validity_days !== undefined ? Math.max(0, Math.round(Number(b.validity_days))) : ex.validity_days;
  const prefix = b.prefix !== undefined ? (String(b.prefix).replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'FC') : ex.prefix;
  const active = b.active !== undefined ? (b.active ? 1 : 0) : ex.active;

  db.prepare(`
    UPDATE coupon_rules SET religion=?, label=?, pct=?, weight=?, rarity_tier=?, validity_days=?, prefix=?, active=?
    WHERE id=?
  `).run(religion, label, pct, weight, rarityTier, validityDays, prefix, active, id);
  logAudit({ actor: req.user, action: 'COUPON_RULE_UPDATED', targetType: 'coupon_rule', targetId: id, details: `Updated "${label}" (${pct}%, weight ${weight}, active: ${active}).` });
  res.json({ rule: db.prepare('SELECT * FROM coupon_rules WHERE id = ?').get(id) });
});

app.delete('/api/admin/coupon-rules/:id', requireAdmin, requirePerm('coupons'), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM coupon_rules WHERE id = ?').run(id);
  logAudit({ actor: req.user, action: 'COUPON_RULE_DELETED', targetType: 'coupon_rule', targetId: id, details: `Deleted coupon rule #${id}.` });
  res.json({ deleted: true });
});

app.post('/api/admin/coupon-rules/test-roll', requireAdmin, (req, res) => {
  const rel = VALID_RELIGIONS.includes(req.body.religion) ? req.body.religion : 'hindu';
  const rules = db.prepare(`SELECT * FROM coupon_rules WHERE active = 1 AND (religion = 'all' OR religion = ?) AND weight > 0`).all(rel);
  if (!rules.length) return res.json({ result: null, message: 'No active rules.' });
  const total = rules.reduce((s, r) => s + Number(r.weight), 0);
  let rnd = Math.random() * total;
  let pick = rules[0];
  for (const r of rules) {
    if (rnd < Number(r.weight)) { pick = r; break; }
    rnd -= Number(r.weight);
  }
  const prob = Number(pick.weight) / total;
  res.json({
    result: pick,
    chance_pct: Number((prob * 100).toFixed(2)),
    odds_one_in: prob > 0 ? Math.max(1, Math.round(1 / prob)) : 0,
  });
});

app.get('/api/admin/promo-codes', requireAdmin, (_req, res) => {
  res.json({ promo_codes: db.prepare('SELECT * FROM promo_codes ORDER BY id DESC').all() });
});

app.post('/api/admin/promo-codes', requireAdmin, requirePerm('coupons'), (req, res) => {
  const b = req.body;
  const code = String(b.code || '').replace(/[^A-Z0-9_-]/gi, '').toUpperCase();
  if (!code || code.length < 3) return res.status(400).json({ error: 'Code must be at least 3 letters/numbers.' });
  const religion = VALID_SCOPES.includes(b.religion) ? b.religion : 'all';
  const pct = Math.max(1, Math.min(90, Math.round(Number(b.pct || 5))));
  const minOrder = Math.max(0, Math.round(Number(b.min_order || 0)));
  const maxUses = Math.max(1, Math.round(Number(b.max_uses || 100)));
  const expiresAt = String(b.expires_at || new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10));
  const active = b.active === false ? 0 : 1;
  const notes = String(b.notes || '').trim();
  try {
    const info = db.prepare(`
      INSERT INTO promo_codes (code, religion, pct, min_order, max_uses, expires_at, active, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(code, religion, pct, minOrder, maxUses, expiresAt, active, notes);
    logAudit({ actor: req.user, action: 'PROMO_CODE_CREATED', targetType: 'promo_code', targetId: info.lastInsertRowid, details: `Created promo ${code} (${pct}% off, max ${maxUses} uses).` });
    res.status(201).json({ promo: db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(info.lastInsertRowid) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'This promo code already exists.' });
    res.status(500).json({ error: 'Could not create promo code.' });
  }
});

app.patch('/api/admin/promo-codes/:id', requireAdmin, requirePerm('coupons'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Promo code not found.' });
  const b = req.body;
  db.prepare(`
    UPDATE promo_codes SET religion=?, pct=?, min_order=?, max_uses=?, expires_at=?, active=?, notes=?
    WHERE id=?
  `).run(
    b.religion && VALID_SCOPES.includes(b.religion) ? b.religion : ex.religion,
    b.pct !== undefined ? Math.max(1, Math.min(90, Math.round(Number(b.pct)))) : ex.pct,
    b.min_order !== undefined ? Math.max(0, Math.round(Number(b.min_order))) : ex.min_order,
    b.max_uses !== undefined ? Math.max(1, Math.round(Number(b.max_uses))) : ex.max_uses,
    b.expires_at ?? ex.expires_at,
    b.active !== undefined ? (b.active ? 1 : 0) : ex.active,
    b.notes ?? ex.notes,
    id
  );
  res.json({ promo: db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) });
});

app.delete('/api/admin/promo-codes/:id', requireAdmin, requirePerm('coupons'), (req, res) => {
  db.prepare('DELETE FROM promo_codes WHERE id = ?').run(Number(req.params.id));
  res.json({ deleted: true });
});

// ============================================================
// ADMIN CRUD: VENDORS MANAGEMENT NETWORK
// ============================================================
function requireVendorPerm(req, res, next) {
  if (hasPermission(req.user, 'vendors') || hasPermission(req.user, 'essentials')) return next();
  return res.status(403).json({ error: 'You need vendors or essentials permission.' });
}

app.get('/api/admin/vendors', requireAdmin, (_req, res) => {
  res.json({ vendors: db.prepare('SELECT * FROM vendors ORDER BY id DESC').all() });
});

app.post('/api/admin/vendors', requireAdmin, requireVendorPerm, (req, res) => {
  const b = req.body;
  const name = String(b.name || '').trim();
  const businessName = String(b.business_name || '').trim();
  if (!name || !businessName) return res.status(400).json({ error: 'Owner name and business name are required.' });
  const religion = VALID_SCOPES.includes(b.religion) ? b.religion : 'all';
  const status = ['online', 'offline', 'pending'].includes(b.status) ? b.status : 'online';
  const info = db.prepare(`
    INSERT INTO vendors (name, business_name, category, religion, phone, email, address, photo, rating, verified, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    name,
    businessName,
    String(b.category || 'Samagri Supplier').trim(),
    religion,
    String(b.phone || '').trim(),
    String(b.email || '').trim(),
    String(b.address || '').trim(),
    String(b.photo || '/assets/essentials.jpg').trim(),
    Math.max(1, Math.min(5, Number(b.rating || 4.8))),
    b.verified === false ? 0 : 1,
    status,
    String(b.notes || '').trim()
  );
  logAudit({ actor: req.user, action: 'VENDOR_CREATED', targetType: 'vendor', targetId: info.lastInsertRowid, details: `Added vendor "${businessName}" (${religion}).` });
  res.status(201).json({ vendor: db.prepare('SELECT * FROM vendors WHERE id = ?').get(info.lastInsertRowid) });
});

app.patch('/api/admin/vendors/:id', requireAdmin, requireVendorPerm, (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Vendor not found.' });
  const b = req.body;
  db.prepare(`
    UPDATE vendors SET name=?, business_name=?, category=?, religion=?, phone=?, email=?, address=?, photo=?, rating=?, verified=?, status=?, notes=?
    WHERE id=?
  `).run(
    b.name ?? ex.name,
    b.business_name ?? ex.business_name,
    b.category ?? ex.category,
    b.religion && VALID_SCOPES.includes(b.religion) ? b.religion : ex.religion,
    b.phone ?? ex.phone,
    b.email ?? ex.email,
    b.address ?? ex.address,
    b.photo ?? ex.photo,
    b.rating !== undefined ? Math.max(1, Math.min(5, Number(b.rating))) : ex.rating,
    b.verified !== undefined ? (b.verified ? 1 : 0) : ex.verified,
    b.status && ['online', 'offline', 'pending'].includes(b.status) ? b.status : ex.status,
    b.notes ?? ex.notes,
    id
  );
  logAudit({ actor: req.user, action: 'VENDOR_UPDATED', targetType: 'vendor', targetId: id, details: `Updated vendor "${b.business_name ?? ex.business_name}".` });
  res.json({ vendor: db.prepare('SELECT * FROM vendors WHERE id = ?').get(id) });
});

app.delete('/api/admin/vendors/:id', requireAdmin, requireVendorPerm, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM vendors WHERE id = ?').run(id);
  logAudit({ actor: req.user, action: 'VENDOR_DELETED', targetType: 'vendor', targetId: id, details: `Removed vendor #${id}.` });
  res.json({ deleted: true });
});

// ============================================================
// ADMIN CRUD: PAGE STUDIO (Login Page, Religion Picker, Home & Banners)
// ============================================================
function requirePagesPerm(req, res, next) {
  if (req.user.role === 'master_admin' || hasPermission(req.user, 'pages')) return next();
  logAudit({
    actor: req.user,
    action: 'BLOCKED_PAGE_EDIT',
    targetType: 'page_config',
    targetId: req.params.page || '',
    details: 'Sub-admin attempted to edit site page settings without pages permission.',
    allowed: 0,
  });
  return res.status(403).json({ error: 'Only Master Admin or admins with Pages Studio permission can edit site pages.' });
}

app.put('/api/admin/page-config/:page', requireAdmin, requirePagesPerm, (req, res) => {
  const pageKey = String(req.params.page || '').trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_PAGE_CONFIGS, pageKey)) {
    return res.status(404).json({ error: 'Unknown page key.' });
  }
  const incoming = req.body && typeof req.body.config === 'object' && req.body.config !== null ? req.body.config : req.body;
  if (!incoming || typeof incoming !== 'object') {
    return res.status(400).json({ error: 'Valid config object required.' });
  }
  const merged = { ...DEFAULT_PAGE_CONFIGS[pageKey], ...incoming };
  db.prepare(`
    INSERT INTO page_configs (page_key, config_json, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(page_key) DO UPDATE SET config_json = excluded.config_json, updated_at = datetime('now')
  `).run(pageKey, JSON.stringify(merged));

  const payload = getPageConfigs();
  logAudit({
    actor: req.user,
    action: 'PAGE_CONFIG_UPDATED',
    targetType: 'page_config',
    targetId: pageKey,
    details: `Updated "${pageKey}" page content & visual layout live.`,
  });
  broadcastPublic('pages_updated', payload);
  broadcastAdmin('pages_updated', payload);
  res.json({ page: pageKey, config: payload.pages[pageKey], pages: payload.pages });
});

app.post('/api/admin/page-config/:page/reset', requireAdmin, requirePagesPerm, (req, res) => {
  const pageKey = String(req.params.page || '').trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_PAGE_CONFIGS, pageKey)) {
    return res.status(404).json({ error: 'Unknown page key.' });
  }
  const def = DEFAULT_PAGE_CONFIGS[pageKey];
  db.prepare(`
    INSERT INTO page_configs (page_key, config_json, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(page_key) DO UPDATE SET config_json = excluded.config_json, updated_at = datetime('now')
  `).run(pageKey, JSON.stringify(def));

  const payload = getPageConfigs();
  logAudit({
    actor: req.user,
    action: 'PAGE_CONFIG_RESET',
    targetType: 'page_config',
    targetId: pageKey,
    details: `Reset "${pageKey}" page back to defaults.`,
  });
  broadcastPublic('pages_updated', payload);
  broadcastAdmin('pages_updated', payload);
  res.json({ page: pageKey, config: payload.pages[pageKey], pages: payload.pages });
});

// ============================================================
// ADMIN CRUD: CUSTOM GOOGLE FONTS (Rich Text Editor)
// ============================================================
app.post('/api/admin/fonts', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9\s\-]{2,40}$/.test(name)) {
    return res.status(400).json({ error: 'Enter a valid Google Font name (letters, numbers, spaces only, e.g. Oswald, Pacifico, Kalam).' });
  }
  const existing = getCustomFonts();
  if (existing.some((f) => f.toLowerCase() === name.toLowerCase())) {
    return res.json({ fonts: existing, added: false });
  }
  if (existing.length >= 12) {
    return res.status(400).json({ error: 'Maximum 12 custom fonts allowed.' });
  }
  const next = [...existing, name];
  db.prepare(`
    INSERT INTO app_settings (key, value, label, description, updated_at)
    VALUES ('custom_fonts_json', ?, 'Custom Google Fonts', 'Extra fonts added by Admin for the rich text editor.', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(JSON.stringify(next));

  logAudit({ actor: req.user, action: 'CUSTOM_FONT_ADDED', targetType: 'font', targetId: name, details: `Added Google Font "${name}" to the rich text editor.` });
  broadcastPublic('fonts_updated', { fonts: next });
  res.status(201).json({ fonts: next, added: true });
});

app.delete('/api/admin/fonts/:name', requireAdmin, requireMasterAdmin('BLOCKED_FONT_DELETE'), (req, res) => {
  const target = decodeURIComponent(req.params.name || '').trim().toLowerCase();
  const next = getCustomFonts().filter((f) => f.toLowerCase() !== target);
  db.prepare(`
    INSERT INTO app_settings (key, value, label, description, updated_at)
    VALUES ('custom_fonts_json', ?, 'Custom Google Fonts', 'Extra fonts added by Admin for the rich text editor.', datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(JSON.stringify(next));
  broadcastPublic('fonts_updated', { fonts: next });
  res.json({ fonts: next });
});

// Public lightweight health & persistence check (zero secrets leaked)
app.get('/api/health', (_req, res) => {
  const st = getTursoStatus();
  res.json({
    ok: true,
    status: 'ready',
    uptime_s: Math.floor(process.uptime()),
    db: {
      mode: st.mode,
      configured: st.configured,
      active: st.active,
      last_sync_at: st.last_sync_at,
      pending_writes: st.pending_writes,
    },
    timestamp: new Date().toISOString(),
  });
});

// Express 5 error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || 'Request failed.' });
});

// Express 5 SPA fallback (non-API)
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

let httpServer = null;
let shuttingDown = false;

async function startServer() {
  await bootstrapTurso(db);
  httpServer = app.listen(PORT, '0.0.0.0', () => {
    const st = getTursoStatus();
    console.log(`FaithConnect server running at http://localhost:${PORT} [DB: ${st.mode}]`);
  });
}

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      if (httpServer) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 1500);
          if (timer.unref) timer.unref();
          httpServer.close(() => resolve());
        });
      }
      await Promise.race([
        flushQueue().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
    } finally {
      process.exit(0);
    }
  });
}

startServer();
