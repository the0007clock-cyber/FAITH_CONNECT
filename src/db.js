const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword } = require('./auth');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'faithconnect.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

const DEFAULT_PAGE_CONFIGS = {
  login: {
    brand_mark: 'FC',
    brand_name: 'FaithConnect',
    brand_tagline: 'One Platform · Four Sacred Traditions',
    headline: 'Peaceful worship, trusted guides, and pure essentials — personalized to your faith.',
    subtitle: 'Create your account with a real email verification link, choose your tradition, and explore nearby sacred spaces, verified guides, and quality-graded essentials.',
    font_family: 'Fraunces',
    notice_enabled: false,
    notice_text: 'Welcome to FaithConnect! Real email verification is active.',
    tab_new_label: 'New Account',
    tab_login_label: 'Password Login',
    tab_forgot_label: 'Forgot Password',
    cta_verify_label: 'Send Real Verification Email',
    cta_login_label: 'Sign In',
    photos: [
      { url: '/assets/temple.jpg', alt: 'Temple courtyard' },
      { url: '/assets/mosque.jpg', alt: 'Mosque courtyard' },
      { url: '/assets/gurudwara.jpg', alt: 'Gurudwara sarovar' },
      { url: '/assets/church.jpg', alt: 'Church courtyard' },
    ],
  },
  religion: {
    headline: 'Which tradition would you like to explore?',
    subtitle: 'Your places, live prayer timings, verified guides, community feed, packages, and essentials store will adapt immediately.',
    cards: {
      hindu: { tag: 'Pooja Seva · पूजा सेवा', title: 'Hindu', desc: 'Nearest temples, live aarti countdown, verified Pandit Ji, puja kits & samagri.', image: '/assets/temple.jpg' },
      muslim: { tag: 'Ibadat & Namaz Seva · عبادت سیوا', title: 'Muslim', desc: 'Nearby mosques, live namaz schedule, Maulana/Imam booking & essentials.', image: '/assets/mosque.jpg' },
      sikh: { tag: 'Paath & Seva · पाठ सेवा', title: 'Sikh', desc: 'Nearby gurudwaras, live kirtan timings, Granthi Ji booking & Rumala kits.', image: '/assets/gurudwara.jpg' },
      christian: { tag: 'Prayer & Church Seva · प्रार्थना सेवा', title: 'Christian', desc: 'Nearby churches, mass & vespers schedule, Pastor/Priest booking & candles.', image: '/assets/church.jpg' },
    },
  },
  home: {
    announcement_enabled: false,
    announcement_text: 'Festival Special: Use code WELCOME10 for 10% off orders above ₹200.',
    announcement_tone: 'emerald',
    places_heading_override: '',
    places_subtitle_override: '',
    stat_spaces_label: 'Verified Spaces',
    stat_coupons_label: 'Active Coupons',
  },
  clergy: {
    heading_override: '',
    subtitle_override: '',
    banner_enabled: false,
    banner_text: 'All clergy profiles are reviewed by our platform leadership.',
  },
  store: {
    heading_override: '',
    subtitle_override: '',
    banner_enabled: true,
    banner_text: 'Pure quality-graded essentials — apply promo code WELCOME10 at checkout.',
  },
  services: {
    heading_override: '',
    subtitle_override: '',
    banner_enabled: false,
    banner_text: 'Custom ceremony packages include full required item checklists.',
  },
  contact: {
    enabled: true,
    heading: 'Connect With FaithConnect',
    subtitle: 'Need help with bookings, sacred spaces, vendors, or orders? Reach us anytime on WhatsApp, Instagram, or Email.',
    email: 'the0007clock@gmail.com',
    phone: '',
    whatsapp: '',
    whatsapp_message: 'Namaste FaithConnect! I have a question.',
    instagram_url: '',
    instagram_handle: '@faithconnect',
    youtube_url: '',
    facebook_url: '',
    hours: '8:00 AM – 9:00 PM IST (Mon–Sun)',
  },
};

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      religion TEXT,
      photo TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      role_title TEXT DEFAULT '',
      responsibilities TEXT DEFAULT '',
      permissions_json TEXT DEFAULT '[]',
      assigned_faiths_json TEXT DEFAULT '["all"]',
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identifier TEXT NOT NULL,
      code TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS places (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      desc TEXT NOT NULL DEFAULT '',
      event_name TEXT NOT NULL DEFAULT 'Prayer',
      event_time TEXT NOT NULL DEFAULT '18:30',
      duration_min INTEGER NOT NULL DEFAULT 30,
      guide_name TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      open_slots_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clergy (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL,
      name TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      exp_years INTEGER NOT NULL DEFAULT 1,
      specialties TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_km REAL NOT NULL DEFAULT 15,
      verified INTEGER NOT NULL DEFAULT 1,
      languages TEXT NOT NULL DEFAULT 'Hindi, English',
      photo TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clergy_id INTEGER NOT NULL,
      booking_id INTEGER,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      service_name TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (clergy_id) REFERENCES clergy(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL,
      name TEXT NOT NULL,
      est_price INTEGER NOT NULL,
      duration_label TEXT NOT NULL DEFAULT '1.5 hrs',
      items TEXT NOT NULL DEFAULT '',
      desc TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS essentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Essentials',
      price INTEGER NOT NULL,
      mrp INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '1 pack',
      desc TEXT NOT NULL DEFAULT '',
      highlights TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      stock INTEGER NOT NULL DEFAULT 25,
      variants_json TEXT NOT NULL DEFAULT '[]',
      rating_avg REAL NOT NULL DEFAULT 4.6,
      rating_count INTEGER NOT NULL DEFAULT 12,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL DEFAULT '',
      user_contact TEXT NOT NULL DEFAULT '',
      religion TEXT NOT NULL,
      clergy_id INTEGER,
      clergy_name TEXT NOT NULL DEFAULT '',
      service_id INTEGER,
      service_name TEXT NOT NULL DEFAULT '',
      booking_date TEXT NOT NULL,
      booking_time TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'confirmed',
      reviewed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      religion TEXT NOT NULL,
      place_id INTEGER,
      place_name TEXT NOT NULL DEFAULT '',
      code TEXT NOT NULL UNIQUE,
      pct INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL DEFAULT '',
      user_contact TEXT NOT NULL DEFAULT '',
      religion TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      coupon_code TEXT,
      total REAL NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      payment_mode TEXT NOT NULL DEFAULT 'COD',
      status TEXT NOT NULL DEFAULT 'placed',
      tracking_id TEXT NOT NULL DEFAULT '',
      courier TEXT NOT NULL DEFAULT '',
      est_delivery TEXT NOT NULL DEFAULT '',
      status_note TEXT NOT NULL DEFAULT '',
      cancel_reason TEXT NOT NULL DEFAULT '',
      cancelled_at TEXT,
      timeline_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_name TEXT NOT NULL DEFAULT 'System',
      actor_role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      allowed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS verification_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      purpose TEXT NOT NULL DEFAULT 'verify',
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL,
      user_id INTEGER,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'user',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT 'Update',
      likes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupon_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      religion TEXT NOT NULL DEFAULT 'all',
      label TEXT NOT NULL,
      pct INTEGER NOT NULL DEFAULT 5,
      weight REAL NOT NULL DEFAULT 20,
      rarity_tier TEXT NOT NULL DEFAULT 'Common',
      validity_days INTEGER NOT NULL DEFAULT 15,
      prefix TEXT NOT NULL DEFAULT 'FC',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      religion TEXT NOT NULL DEFAULT 'all',
      pct INTEGER NOT NULL,
      min_order INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vendors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Samagri Supplier',
      religion TEXT NOT NULL DEFAULT 'all',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      photo TEXT NOT NULL DEFAULT '',
      rating REAL NOT NULL DEFAULT 4.8,
      verified INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'online',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS page_configs (
      page_key TEXT PRIMARY KEY,
      config_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing databases
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;');
  }
  if (!cols.includes('firebase_uid')) {
    db.exec("ALTER TABLE users ADD COLUMN firebase_uid TEXT DEFAULT '';");
  }
  const vtCols = db.prepare('PRAGMA table_info(verification_tokens)').all().map((c) => c.name);
  if (!vtCols.includes('purpose')) {
    db.exec("ALTER TABLE verification_tokens ADD COLUMN purpose TEXT NOT NULL DEFAULT 'verify';");
  }
  const placeCols = db.prepare('PRAGMA table_info(places)').all().map((c) => c.name);
  if (!placeCols.includes('desc_font')) {
    db.exec("ALTER TABLE places ADD COLUMN desc_font TEXT NOT NULL DEFAULT 'Plus Jakarta Sans';");
  }
  if (!placeCols.includes('open_slots_json')) {
    db.exec("ALTER TABLE places ADD COLUMN open_slots_json TEXT NOT NULL DEFAULT '[]';");
  }
  const cpCols = db.prepare('PRAGMA table_info(coupons)').all().map((c) => c.name);
  if (!cpCols.includes('rarity_tier')) {
    db.exec("ALTER TABLE coupons ADD COLUMN rarity_tier TEXT NOT NULL DEFAULT 'Common';");
  }
  if (!cpCols.includes('label')) {
    db.exec("ALTER TABLE coupons ADD COLUMN label TEXT NOT NULL DEFAULT '';");
  }
  const essCols = db.prepare('PRAGMA table_info(essentials)').all().map((c) => c.name);
  if (!essCols.includes('vendor_id')) {
    db.exec('ALTER TABLE essentials ADD COLUMN vendor_id INTEGER;');
  }
  const ordCols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  const ordMigrations = [
    ['tracking_id', "TEXT NOT NULL DEFAULT ''"],
    ['courier', "TEXT NOT NULL DEFAULT ''"],
    ['est_delivery', "TEXT NOT NULL DEFAULT ''"],
    ['status_note', "TEXT NOT NULL DEFAULT ''"],
    ['cancel_reason', "TEXT NOT NULL DEFAULT ''"],
    ['cancelled_at', 'TEXT'],
    ['timeline_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['updated_at', 'TEXT'],
  ];
  for (const [colName, colDef] of ordMigrations) {
    if (!ordCols.includes(colName)) {
      db.exec(`ALTER TABLE orders ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // Idempotent feature flag defaults (all ON by default, toggleable anytime by Master Admin!)
  const seedFlag = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, label, description)
    VALUES (?, ?, ?, ?)
  `);
  seedFlag.run('feature_community', 'true', 'Community Feed', 'Shows the faith-specific Community Feed tab where devotees read announcements, share reflections, and like posts.');
  seedFlag.run('feature_notifications', 'true', 'Prayer / Aarti Notifications', 'Enables location-based prayer, aarti, kirtan, and mass reminder alerts and browser notifications.');
  seedFlag.run('feature_voice_search', 'true', 'Multilingual Voice Search', 'Shows microphone voice search buttons (Hindi & English) in the Store, Clergy, and Community tabs.');
  seedFlag.run('feature_store', 'true', 'E-Commerce Essentials Store', 'Controls the Pooja Samagri / Worship Store tab, quality variants, and cart checkout.');
  seedFlag.run('feature_coupons', 'true', 'Check-in Reward Coupons', 'Allows devotees to check in at sacred spaces to earn discount coupons.');

  // Seed starter community posts if empty
  const postCnt = db.prepare('SELECT COUNT(*) AS c FROM community_posts').get().c;
  if (postCnt === 0) {
    const insPost = db.prepare(`
      INSERT INTO community_posts (religion, user_id, author_name, author_role, title, body, tag, likes)
      VALUES (?, NULL, ?, ?, ?, ?, ?, ?)
    `);
    insPost.run('hindu', 'Shri Hanuman Mandir Committee', 'sub_admin', 'Peaceful Morning Darshan Hours', 'Crowd levels stay calm between 10 AM and 12 PM this week. Senior citizens can use the side courtyard ramp directly.', 'Announcement', 18);
    insPost.run('hindu', 'Pt. Ramesh Sharma', 'user', 'Upcoming Ekadashi Sandhya Aarti', 'Evening lamps will be lit 15 minutes early this Ekadashi. Families bringing children are welcome in the inner hall.', 'Festival', 24);
    insPost.run('muslim', 'Jama Masjid Hauz Khas', 'sub_admin', 'Updated Maghrib & Isha Timings', 'Winter jamaat schedule is live inside the Places tab. Warm wudu water is available from dawn through Isha.', 'Announcement', 15);
    insPost.run('sikh', 'Gurudwara Sahib Committee', 'sub_admin', 'Weekend Akhand Paath & Langar Seva', 'Volunteers interested in morning langar preparation this Saturday can coordinate at the front desk after Rehras Sahib.', 'Seva', 21);
    insPost.run('christian', 'St. Thomas Grace Church', 'sub_admin', 'Candlelight Evening Vespers', 'Join our calm 40-minute acoustic hymn and prayer gathering every Wednesday at 6:00 PM in the stone courtyard.', 'Gathering', 14);
  }

  // Seed customizable check-in coupon reward pool if empty
  const ruleCnt = db.prepare('SELECT COUNT(*) AS c FROM coupon_rules').get().c;
  if (ruleCnt === 0) {
    const insRule = db.prepare(`
      INSERT INTO coupon_rules (religion, label, pct, weight, rarity_tier, validity_days, prefix, active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insRule.run('all', 'Blessing 2% Off', 2, 50, 'Common', 15, 'FC');
    insRule.run('all', 'Harmony 3% Off', 3, 28, 'Uncommon', 15, 'FC');
    insRule.run('all', 'Festival 5% Off', 5, 14, 'Rare', 20, 'FCR');
    insRule.run('all', 'Grand Seva 10% Off', 10, 3, 'Legendary', 30, 'FCVIP');
    insRule.run('all', 'Better luck next time', 0, 5, 'None', 0, 'FC');
  }

  // Seed starter manual promo code if empty
  const promoCnt = db.prepare('SELECT COUNT(*) AS c FROM promo_codes').get().c;
  if (promoCnt === 0) {
    const nextYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
    db.prepare(`
      INSERT OR IGNORE INTO promo_codes (code, religion, pct, min_order, max_uses, expires_at, active, notes)
      VALUES (?, 'all', 10, 200, 500, ?, 1, 'Starter welcome promo code (editable in Admin → Coupons & Odds)')
    `).run('WELCOME10', nextYear);
  }

  // Seed starter vendors if empty
  const vendorCnt = db.prepare('SELECT COUNT(*) AS c FROM vendors').get().c;
  if (vendorCnt === 0) {
    const insVendor = db.prepare(`
      INSERT INTO vendors (name, business_name, category, religion, phone, email, address, photo, rating, verified, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insVendor.run('Rajesh Gupta', 'Kashi Pure Samagri House', 'Puja Kits & Samagri', 'hindu', '9810011223', 'kashi.samagri@example.com', 'Chandni Chowk, New Delhi', '/assets/essentials.jpg', 4.8, 1, 'online', 'Primary supplier for 15-item Satyanarayan kits & pure havan blends.');
    insVendor.run('Aamir Siddiqui', 'Noor Heritage Essentials', 'Prayer Mats & Attar', 'muslim', '9810044556', 'noor.essentials@example.com', 'Nizamuddin West, New Delhi', '/assets/mosque.jpg', 4.9, 1, 'online', 'Velvet janamaz, olivewood tasbih, and alcohol-free attars.');
    insVendor.run('Manjit Kaur', 'Khalsa Darbar Textiles', 'Rumala & Seva Kits', 'sikh', '9810077889', 'khalsa.darbar@example.com', 'Rajouri Garden, New Delhi', '/assets/gurudwara.jpg', 4.8, 1, 'online', 'Cotton-silk Rumala Sahib sets and sealed Karah Prasad packs.');
  }

  // Seed editable page configs for Admin Page Studio
  const insPage = db.prepare(`INSERT OR IGNORE INTO page_configs (page_key, config_json) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(DEFAULT_PAGE_CONFIGS)) {
    insPage.run(k, JSON.stringify(v));
  }
}

function logAudit({ actor, action, targetType = '', targetId = '', details = '', allowed = 1 }) {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details, allowed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    actor ? actor.id : null,
    actor ? actor.name : 'System',
    actor ? actor.role : 'system',
    action,
    targetType,
    String(targetId),
    details,
    allowed ? 1 : 0
  );
}

function safeParseJSON(val, fallback) {
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    email_verified: Boolean(row.email_verified),
    religion: row.religion,
    photo: row.photo || '',
    bio: row.bio || '',
    role_title: row.role_title || '',
    responsibilities: row.responsibilities || '',
    permissions: safeParseJSON(row.permissions_json, []),
    assigned_faiths: safeParseJSON(row.assigned_faiths_json, ['all']),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatEssential(row) {
  const variants = safeParseJSON(row.variants_json, []);
  return {
    ...row,
    variants: Array.isArray(variants) && variants.length ? variants : [
      { id: 'std', quality: 'Standard', label: row.unit || '1 pack', price: row.price, mrp: row.mrp || Math.round(row.price * 1.2), stock: row.stock },
    ],
  };
}

function getClergyWithRatings(whereClause = '', params = []) {
  const rows = db.prepare(`SELECT * FROM clergy ${whereClause} ORDER BY id DESC`).all(...params);
  const statsStmt = db.prepare(`
    SELECT COUNT(*) AS cnt, COALESCE(ROUND(AVG(rating), 1), 0) AS avg_rating
    FROM reviews WHERE clergy_id = ?
  `);
  const recentStmt = db.prepare(`
    SELECT id, user_name, service_name, rating, comment, created_at
    FROM reviews WHERE clergy_id = ? ORDER BY id DESC LIMIT 5
  `);
  return rows.map((r) => {
    const st = statsStmt.get(r.id);
    const reviews = recentStmt.all(r.id);
    return {
      ...r,
      specialties_list: r.specialties
        ? r.specialties.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      rating_avg: st.cnt ? Number(st.avg_rating) : 0,
      rating_count: st.cnt,
      recent_reviews: reviews,
    };
  });
}

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, phone, password_hash, role, status, religion, photo, bio, role_title, responsibilities, permissions_json, assigned_faiths_json)
    VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `);

  // 1 Master Admin
  insertUser.run(
    'Arjun Kulkarni',
    'the0007clock@gmail.com',
    '9999000001',
    hashPassword('Master@123'),
    'master_admin',
    'hindu',
    '/assets/admin_master.jpg',
    'Founder & Master Administrator overseeing all four faith communities on FaithConnect with transparency and equal respect.',
    'Master Admin · Full Platform Control',
    'Controls all settings, creates or removes sub-admins, edits every admin profile (photo, bio, actual duties, permissions), monitors security audit logs, and governs all four faiths.',
    JSON.stringify(['all']),
    JSON.stringify(['all'])
  );

  // 3 Protected Sub-Admins (cannot delete/modify each other!)
  insertUser.run(
    'Priya Nair',
    'priya@faithconnect.app',
    '9999000002',
    hashPassword('Admin@123'),
    'sub_admin',
    'hindu',
    '/assets/admin_sub1.jpg',
    'Coordinates verified sacred spaces so devotees always find accurate live timings, directions, and calm guidance.',
    'Sub-Admin · Places & Live Timings',
    'Manages nearby temples, mosques, gurudwaras, and churches — updating live aarti, namaz, kirtan, and mass schedules, map pins, photos, and visitor check-in rewards.',
    JSON.stringify(['places', 'coupons']),
    JSON.stringify(['all'])
  );

  insertUser.run(
    'Imran Qureshi',
    'imran@faithconnect.app',
    '9999000003',
    hashPassword('Admin@123'),
    'sub_admin',
    'muslim',
    '/assets/admin_sub2.jpg',
    'Supports onboarding, verification, and scheduling for respected Pandit Ji, Maulana/Imam, Granthi Ji, and Pastor/Priest partners.',
    'Sub-Admin · Pandit Ji & Bookings',
    'Adds and verifies clergy profiles (photo, experience, specialties), configures ceremony packages and coverage radius, monitors customer ratings, and manages bookings.',
    JSON.stringify(['clergy', 'services', 'bookings']),
    JSON.stringify(['all'])
  );

  insertUser.run(
    'Harpreet Singh',
    'harpreet@faithconnect.app',
    '9999000004',
    hashPassword('Admin@123'),
    'sub_admin',
    'sikh',
    '/assets/admin_sub3.jpg',
    'Ensures pure, respectfully sourced Pooja Samagri & faith essentials, multi-quality pricing, and reliable doorstep delivery.',
    'Sub-Admin · E-Commerce & Orders',
    'Lists and edits catalog products with multiple quality variants, MRP/selling prices, inventory counts, check-in reward coupons, and order fulfillment statuses.',
    JSON.stringify(['essentials', 'orders', 'coupons']),
    JSON.stringify(['all'])
  );

  // Demo Customer
  const demoUserId = Number(insertUser.run(
    'Rahul Verma',
    'user@faithconnect.app',
    '9876543210',
    hashPassword('User@123'),
    'user',
    null,
    '',
    'Devotee exploring FaithConnect.',
    '',
    '',
    JSON.stringify([]),
    JSON.stringify([])
  ).lastInsertRowid);

  // Places across all 4 faiths
  const insertPlace = db.prepare(`
    INSERT INTO places (religion, name, lat, lng, desc, event_name, event_time, duration_min, guide_name, address, image)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPlace.run('hindu', 'Shri Hanuman Mandir', 28.552, 77.195, 'Historic sandstone Hanuman temple. Peaceful crowd between 10 AM and 12 PM.', 'Sandhya Aarti', '18:30', 30, 'Pt. Ramesh Sharma · 15 yrs exp', 'Hauz Khas Enclave, New Delhi', '/assets/temple.jpg');
  insertPlace.run('hindu', 'Kailash Shiv Mandir', 28.545, 77.205, 'Tranquil courtyard Shiva temple known for morning Rudrabhishek and evening lamps.', 'Maha Aarti', '19:15', 25, 'Pt. Anil Mishra · 10 yrs exp', 'Green Park Main, New Delhi', '/assets/temple.jpg');
  insertPlace.run('muslim', 'Jama Masjid Hauz Khas', 28.551, 77.198, 'Peaceful white marble courtyard with clean wudu area and welcoming congregation.', 'Maghrib Namaz', '18:05', 25, 'Maulana Farooq Ahmed · 18 yrs exp', 'Deer Park Road, Hauz Khas', '/assets/mosque.jpg');
  insertPlace.run('muslim', 'Noorani Masjid & Center', 28.544, 77.208, 'Quiet neighborhood masjid offering daily jamaat, Quran classes, and dua gatherings.', 'Isha Namaz', '19:45', 30, 'Imam Rashid Siddiqui · 12 yrs exp', 'Safdarjung Development Area', '/assets/mosque.jpg');
  insertPlace.run('sikh', 'Gurudwara Sri Guru Singh Sabha', 28.5535, 77.202, 'Serene marble darbar hall with tranquil sarovar, live shabad kirtan, and daily langar seva.', 'Rehras Sahib & Kirtan', '18:15', 45, 'Bhai Gurpreet Singh · 16 yrs exp', 'Malviya Nagar Link Rd, New Delhi', '/assets/gurudwara.jpg');
  insertPlace.run('sikh', 'Gurudwara Sahib Green Park', 28.547, 77.196, 'Peaceful local gurudwara hosting Sukhmani Sahib paath and evening kirtan.', 'Sukhmani Sahib Paath', '19:30', 40, 'Giani Jaswant Singh · 14 yrs exp', 'Block D, Green Park, New Delhi', '/assets/gurudwara.jpg');
  insertPlace.run('christian', 'St. Thomas Grace Church', 28.5505, 77.204, 'Sunlit stone sanctuary with morning hymns, quiet prayer garden, and Sunday fellowship.', 'Evening Vespers & Prayer', '18:00', 40, 'Pastor Daniel Joseph · 14 yrs exp', 'Yusuf Sarai, New Delhi', '/assets/church.jpg');
  insertPlace.run('christian', 'Holy Peace Chapel', 28.5435, 77.199, 'Warm community chapel hosting Bible study, candlelight prayer, and choir worship.', 'Evening Mass', '19:00', 45, 'Fr. Mathew Thomas · 19 yrs exp', 'Kalu Sarai, New Delhi', '/assets/church.jpg');

  // Clergy with Specialties & Photos
  const insertClergy = db.prepare(`
    INSERT INTO clergy (religion, name, title, exp_years, specialties, lat, lng, radius_km, verified, languages, photo, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const c1 = Number(insertClergy.run('hindu', 'Pt. Ramesh Sharma', 'Senior Vedic Pandit Ji', 15, 'Satyanarayan Puja, Griha Pravesh, Havan & Vastu Shanti', 28.56, 77.20, 20, 1, 'Hindi, Sanskrit, English', '/assets/admin_master.jpg', 'Trained in Varanasi with 15 years of experience performing calm, authentic family pujas with clear step-by-step explanations.').lastInsertRowid);
  const c2 = Number(insertClergy.run('hindu', 'Pt. Anil Mishra', 'Acharya & Shastri', 10, 'Rudrabhishek, Navgraha Shanti, Mahamrityunjaya Jaap', 28.548, 77.21, 12, 1, 'Hindi, Sanskrit', '/assets/temple.jpg', 'Dedicated Shaivite scholar known for serene Rudrabhishek chanting and punctuality for home and temple rituals.').lastInsertRowid);
  const c3 = Number(insertClergy.run('muslim', 'Maulana Farooq Ahmed', 'Senior Imam & Qazi', 18, 'Nikah Khwani, Khatam-e-Quran, Aqeeqah Dua', 28.554, 77.199, 20, 1, 'Urdu, Hindi, Arabic, English', '/assets/admin_sub2.jpg', 'Respected scholar with 18 years leading Nikah sermons, family duas, and community guidance.').lastInsertRowid);
  const c4 = Number(insertClergy.run('muslim', 'Qari Rashid Siddiqui', 'Quran Scholar & Imam', 12, 'Quran Recitation, House Blessing Dua, Manzil', 28.546, 77.207, 15, 1, 'Urdu, Hindi, Arabic', '/assets/mosque.jpg', 'Specializes in melodious home Quran recitations, peaceful dua gatherings, and spiritual counseling.').lastInsertRowid);
  const c5 = Number(insertClergy.run('sikh', 'Bhai Gurpreet Singh', 'Head Granthi Ji', 16, 'Akhand Paath, Anand Karaj, Sukhmani Sahib Paath', 28.552, 77.203, 25, 1, 'Punjabi, Hindi, English', '/assets/admin_sub3.jpg', 'Serving families for 16 years with devout Gurbani paath, Ardas, and wedding ceremony coordination.').lastInsertRowid);
  const c6 = Number(insertClergy.run('sikh', 'Giani Jaswant Singh', 'Raagi & Granthi Ji', 14, 'Shabad Kirtan, Sehaj Paath, Grih Ardas', 28.545, 77.194, 15, 1, 'Punjabi, Hindi', '/assets/gurudwara.jpg', 'Experienced in devotional kirtan, home blessings, and guiding families through Sikh traditions.').lastInsertRowid);
  const c7 = Number(insertClergy.run('christian', 'Pastor Daniel Joseph', 'Ordained Pastor', 14, 'House Blessing, Thanksgiving Prayer, Wedding Vows', 28.551, 77.205, 22, 1, 'English, Hindi', '/assets/church.jpg', 'Known for warm pastoral care, meaningful house blessings, and family prayer gatherings.').lastInsertRowid);
  const c8 = Number(insertClergy.run('christian', 'Fr. Mathew Thomas', 'Parish Priest', 19, 'Baptism Guidance, Home Eucharist, Memorial Prayer', 28.544, 77.198, 18, 1, 'English, Hindi, Malayalam', '/assets/admin_master.jpg', 'Nearly two decades guiding baptisms, comforting memorial prayers, and Sunday fellowship.').lastInsertRowid);

  // Sample Reviews so rating cards shine immediately
  const insertReview = db.prepare(`
    INSERT INTO reviews (clergy_id, booking_id, user_id, user_name, service_name, rating, comment)
    VALUES (?, NULL, ?, ?, ?, ?, ?)
  `);
  insertReview.run(c1, demoUserId, 'Ananya S.', 'Satyanarayan Puja', 5, 'Very punctual and explained every mantra calmly. Whole family felt blessed.');
  insertReview.run(c1, demoUserId, 'Vikram M.', 'Griha Pravesh', 5, 'Brought full checklist, guided our housewarming seamlessly.');
  insertReview.run(c2, demoUserId, 'Deepak R.', 'Rudrabhishek', 4, 'Peaceful chanting and very respectful throughout the ceremony.');
  insertReview.run(c3, demoUserId, 'Zoya K.', 'Nikah Khwani', 5, 'Eloquent khutbah and very smooth coordination with both families.');
  insertReview.run(c4, demoUserId, 'Tariq H.', 'House Blessing Dua', 5, 'Heartfelt recitation and punctual arrival.');
  insertReview.run(c5, demoUserId, 'Simran K.', 'Sukhmani Sahib Paath', 5, 'Serene paath and deeply moving Ardas at our home.');
  insertReview.run(c6, demoUserId, 'Jasmeet B.', 'Shabad Kirtan', 4, 'Soulful kirtan enjoyed by everyone.');
  insertReview.run(c7, demoUserId, 'Grace M.', 'House Blessing Prayer', 5, 'Warm, uplifting prayer walk through our new apartment.');
  insertReview.run(c8, demoUserId, 'Rohan D.', 'Baptism Guidance', 5, 'Thoughtful preparation and kind guidance.');

  // Sample completed booking for demo user so they can immediately try rating!
  db.prepare(`
    INSERT INTO bookings (user_id, user_name, user_contact, religion, clergy_id, clergy_name, service_id, service_name, booking_date, booking_time, address, notes, status, reviewed)
    VALUES (?, 'Rahul Verma', '9876543210', 'hindu', ?, 'Pt. Ramesh Sharma', 1, 'Satyanarayan Puja', '2026-12-20', '10:00', 'Hauz Khas, New Delhi', 'Sample completed booking — ready to rate!', 'completed', 0)
  `).run(demoUserId, c1);

  // Ceremony Services / Packages
  const insertService = db.prepare(`
    INSERT INTO services (religion, name, est_price, duration_label, items, desc)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertService.run('hindu', 'Satyanarayan Puja', 2500, '2 hrs', 'Kalash, roli, chawal, phal, panchamrit, supari, deepak', 'Complete traditional katha and havan for family peace and prosperity.');
  insertService.run('hindu', 'Rudrabhishek Puja', 3500, '2.5 hrs', 'Gangajal, bel patra, dhatura, doodh, shahad, chandan', 'Sacred abhishek chanting to invite calm, health, and inner strength.');
  insertService.run('hindu', 'Griha Pravesh', 5100, '3 hrs', 'Kalash, havan samagri, aam patta, nariyal, toran, navgraha kit', 'Full housewarming sanctification with Vastu shanti and havan.');
  insertService.run('muslim', 'Nikah Khwani', 4500, '1.5 hrs', 'Nikahnama guidance, khutbah recitation, dua booklet', 'Dignified Nikah sermon, consent verification, and heartfelt family dua.');
  insertService.run('muslim', 'Dua & Khatam-e-Quran', 2100, '2 hrs', 'Quran Sharif guidance, attar, dates box', 'Collective or home recitation and blessing dua for gratitude or new beginnings.');
  insertService.run('muslim', 'Aqeeqah & House Dua', 3100, '1.5 hrs', 'Recitation guide, tasbih, sadaqah guidance', 'Warm spiritual gathering with prayers of protection for newborns and new homes.');
  insertService.run('sikh', 'Sukhmani Sahib Paath', 3100, '2.5 hrs', 'Rumala Sahib, karah prasad kit, floral garland', 'Peaceful recitation of Gurbani at home followed by heartfelt Ardas.');
  insertService.run('sikh', 'Akhand Paath Seva', 11000, '48 hrs', 'Full Granthi roster, rumala, langar coordination', 'Continuous 48-hour reading of Sri Guru Granth Sahib Ji with devotion.');
  insertService.run('sikh', 'Anand Karaj Guidance', 5500, '2 hrs', 'Laavan recitation, kirtan guidance, palla arrangement', 'Sacred Sikh marriage ceremony with Raagi & Granthi coordination.');
  insertService.run('christian', 'House Blessing Prayer', 2200, '1 hr', 'Blessing candles, olive oil vial, hymn cards', 'Warm prayer walk and scripture reading to bless every room of your new home.');
  insertService.run('christian', 'Baptism Guidance', 3500, '1.5 hrs', 'Baptism candle, certificate guidance, prayer booklet', 'Thoughtful preparation and pastoral guidance for infant or adult baptism.');
  insertService.run('christian', 'Thanksgiving & Memorial Service', 3000, '1.5 hrs', 'Hymn sheets, white lily arrangement guide, prayer cards', 'Comforting scripture, choir support, and community prayer gathering.');

  // Flipkart-style E-Commerce Essentials with Multiple Quality Variants!
  const insertEss = db.prepare(`
    INSERT INTO essentials (religion, name, category, price, mrp, unit, desc, highlights, image, stock, variants_json, rating_avg, rating_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertEss.run(
    'hindu',
    'Pure Havan Samagri Blend',
    'Havan & Puja',
    150,
    220,
    '250g pack',
    'Aromatic traditional blend of dried herbs, guggal, loban, and sandalwood powder prepared cleanly for home havans.',
    '100% Natural herbs | Zero artificial scent | Moisture-sealed pack | Suitable for Satyanarayan & Griha Pravesh',
    '/assets/essentials.jpg',
    65,
    JSON.stringify([
      { id: 'std', quality: 'Standard', label: '250g pack', price: 150, mrp: 220, stock: 40 },
      { id: 'prm', quality: 'Premium Organic', label: '500g jar', price: 320, mrp: 450, stock: 25 },
      { id: 'ryl', quality: 'Vedic Special (Sandalwood+)', label: '1 kg gift box', price: 690, mrp: 950, stock: 12 },
    ]),
    4.7,
    84
  );
  insertEss.run(
    'hindu',
    'Complete 15-Item Satyanarayan Puja Kit',
    'Complete Kits',
    499,
    749,
    '15 items box',
    'All-in-one pre-packed box curated by Pandit Ji so you do not miss a single item during family puja.',
    'Roli, chawal, supari, kalash thread, kapoor, agarbatti, ganga jal, janeu, honey & more | Hygienically packed',
    '/assets/temple.jpg',
    48,
    JSON.stringify([
      { id: 'std', quality: 'Standard (15 Items)', label: '1 box', price: 499, mrp: 749, stock: 30 },
      { id: 'prm', quality: 'Premium (21 Items + Brass Diya)', label: '1 deluxe box', price: 899, mrp: 1299, stock: 18 },
      { id: 'ryl', quality: 'Royal Family Pack (27 Items)', label: '1 gift hamper', price: 1499, mrp: 1999, stock: 8 },
    ]),
    4.8,
    129
  );
  insertEss.run(
    'hindu',
    'Kalash & Deepak Worship Set',
    'Brassware',
    220,
    340,
    '1 set',
    'Hand-finished kalash with matching plate and diya designed for daily worship and festivals.',
    'Mirror polish | Easy to clean | Durable base | Ideal for Griha Pravesh & Navratri',
    '/assets/essentials.jpg',
    40,
    JSON.stringify([
      { id: 'std', quality: 'Copper Coated', label: 'Small (150ml)', price: 220, mrp: 340, stock: 22 },
      { id: 'prm', quality: 'Pure Brass', label: 'Medium (350ml)', price: 540, mrp: 750, stock: 18 },
      { id: 'ryl', quality: 'Heavy Heritage Brass', label: 'Large (500ml)', price: 980, mrp: 1350, stock: 10 },
    ]),
    4.6,
    57
  );
  insertEss.run(
    'hindu',
    'Roli Chawal, Kapoor & Diya Starter',
    'Daily Puja',
    40,
    65,
    '1 kit',
    'Fresh kumkum roli, unbroken akshat rice, pure camphor tablets, and cotton wicks.',
    'Skin-safe natural roli | Clean-burn camphor | Daily altar essential',
    '/assets/essentials.jpg',
    120,
    JSON.stringify([
      { id: 'std', quality: 'Standard Pack', label: '1 kit', price: 40, mrp: 65, stock: 100 },
      { id: 'prm', quality: 'Monthly Family Pack', label: '4 kits', price: 140, mrp: 220, stock: 45 },
    ]),
    4.5,
    43
  );

  // Muslim Store
  insertEss.run(
    'muslim',
    'Velvet Padded Janamaz Prayer Mat',
    'Prayer Essentials',
    380,
    599,
    '1 mat',
    'Soft, breathable padded prayer mat with serene arch motif and anti-slip base.',
    'Knee-comfort padding | Washable woven border | Travel-ready fold',
    '/assets/mosque.jpg',
    35,
    JSON.stringify([
      { id: 'std', quality: 'Classic Cotton', label: 'Standard 70×110 cm', price: 380, mrp: 599, stock: 25 },
      { id: 'prm', quality: 'Turkish Velvet', label: 'Plush Thick', price: 790, mrp: 1150, stock: 18 },
      { id: 'ryl', quality: 'Orthopedic Memory Foam', label: 'Gift Box', price: 1290, mrp: 1799, stock: 10 },
    ]),
    4.8,
    72
  );
  insertEss.run(
    'muslim',
    'Olivewood Tasbih (99 Beads)',
    'Dhikr & Beads',
    180,
    260,
    '1 strand',
    'Smooth hand-turned prayer beads with woven tassel for calm daily remembrance.',
    'Natural matte finish | Tangle-free cord | Includes cotton pouch',
    '/assets/essentials.jpg',
    55,
    JSON.stringify([
      { id: 'std', quality: 'Natural Wood', label: '99 Beads', price: 180, mrp: 260, stock: 35 },
      { id: 'prm', quality: 'Premium Olivewood', label: '99 Beads + Box', price: 360, mrp: 499, stock: 20 },
    ]),
    4.7,
    38
  );
  insertEss.run(
    'muslim',
    'Pure Oud & White Musk Attar',
    'Fragrance',
    260,
    399,
    '6ml roll-on',
    'Alcohol-free concentrated floral and woody fragrance crafted for prayer gatherings.',
    '100% Alcohol-free | Long-lasting | Glass roll-on vial',
    '/assets/essentials.jpg',
    45,
    JSON.stringify([
      { id: 'std', quality: 'Classic Blend', label: '6ml bottle', price: 260, mrp: 399, stock: 30 },
      { id: 'prm', quality: 'Pure Kashmiri Musk', label: '12ml bottle', price: 540, mrp: 799, stock: 15 },
      { id: 'ryl', quality: 'Aged Royal Oud', label: '12ml gift case', price: 1150, mrp: 1599, stock: 8 },
    ]),
    4.9,
    51
  );

  // Sikh Store
  insertEss.run(
    'sikh',
    'Embroidered Rumala Sahib Set',
    'Darbar Essentials',
    650,
    950,
    '1 set',
    'Gracefully stitched cotton-silk Rumala Sahib with subtle golden border and matching Palki cloths.',
    'Soft breathable drape | Neat embroidery | Respectfully sealed packaging',
    '/assets/gurudwara.jpg',
    24,
    JSON.stringify([
      { id: 'std', quality: 'Pure Cotton', label: 'Standard 4-piece', price: 650, mrp: 950, stock: 15 },
      { id: 'prm', quality: 'Silk Blend Embroidered', label: 'Premium 5-piece', price: 1290, mrp: 1799, stock: 10 },
      { id: 'ryl', quality: 'Bridal / Akhand Paath Special', label: 'Heavy Brocade', price: 2250, mrp: 2999, stock: 6 },
    ]),
    4.9,
    64
  );
  insertEss.run(
    'sikh',
    'Karah Prasad Pure Ingredients Kit',
    'Seva Kits',
    240,
    340,
    '1 kg kit',
    'Coarse stone-ground atta, pure cow ghee, and unrefined sugar balanced in equal traditional ratio.',
    'Equal 1:1:1 ratio | Fresh sealed pouches | Ideal for home Sukhmani Sahib paath',
    '/assets/essentials.jpg',
    40,
    JSON.stringify([
      { id: 'std', quality: 'Standard Pack', label: '1 kg kit', price: 240, mrp: 340, stock: 28 },
      { id: 'prm', quality: 'Organic A2 Ghee Pack', label: '2 kg family kit', price: 590, mrp: 799, stock: 15 },
    ]),
    4.7,
    46
  );
  insertEss.run(
    'sikh',
    'Gutka Sahib Protective Cover',
    'Covers & Cloths',
    140,
    220,
    '1 cover',
    'Clean stitched padded cloth cover to keep Gutka Sahib respectfully protected.',
    'Soft inner lining | Washable fabric | Deep navy & ivory options',
    '/assets/essentials.jpg',
    60,
    JSON.stringify([
      { id: 'std', quality: 'Soft Cotton', label: 'Standard size', price: 140, mrp: 220, stock: 45 },
      { id: 'prm', quality: 'Raw Silk Padded', label: 'Deluxe size', price: 290, mrp: 420, stock: 20 },
    ]),
    4.6,
    29
  );

  // Christian Store
  insertEss.run(
    'christian',
    'Warm Beeswax Prayer Candles',
    'Candles & Altar',
    190,
    280,
    'Box of 6',
    'Clean-burning warm ivory candles crafted for evening vespers, thanksgiving, and home blessings.',
    'Low smoke | Subtle honey scent | 6-hour burn time per candle',
    '/assets/church.jpg',
    55,
    JSON.stringify([
      { id: 'std', quality: 'Classic Ivory', label: 'Box of 6', price: 190, mrp: 280, stock: 40 },
      { id: 'prm', quality: 'Pure Beeswax Pillar', label: 'Box of 12', price: 460, mrp: 650, stock: 22 },
      { id: 'ryl', quality: 'Altar Gift Set + Brass Holders', label: 'Deluxe box', price: 980, mrp: 1350, stock: 10 },
    ]),
    4.8,
    53
  );
  insertEss.run(
    'christian',
    'Handcrafted Olivewood Rosary',
    'Prayer Beads',
    290,
    420,
    '1 rosary',
    'Smooth polished wooden beads paired with a sturdy cross charm inside a natural linen pouch.',
    'Smooth hand feel | Lightweight travel pouch | Gift ready',
    '/assets/essentials.jpg',
    35,
    JSON.stringify([
      { id: 'std', quality: 'Olivewood Standard', label: '1 rosary', price: 290, mrp: 420, stock: 25 },
      { id: 'prm', quality: 'Artisan Carved + Velvet Case', label: 'Gift edition', price: 590, mrp: 850, stock: 12 },
    ]),
    4.9,
    41
  );
  insertEss.run(
    'christian',
    'Daily Psalms & Hymns Hardcover',
    'Prayer Books',
    210,
    320,
    '1 hardcover',
    'Easy-read linen-bound devotional book featuring daily prayers, psalms, and classic hymns.',
    'Ribbon bookmark | Large clear print | Lay-flat binding',
    '/assets/essentials.jpg',
    40,
    JSON.stringify([
      { id: 'std', quality: 'Standard Hardcover', label: 'English', price: 210, mrp: 320, stock: 28 },
      { id: 'prm', quality: 'Bilingual (EN + HI) Deluxe', label: 'Ribbon edition', price: 390, mrp: 550, stock: 16 },
    ]),
    4.7,
    34
  );

  logAudit({
    actor: null,
    action: 'SYSTEM_SEED',
    targetType: 'database',
    targetId: 'init',
    details: 'Seeded FaithConnect with 1 Master Admin, 3 protected Sub-Admins, multi-quality e-commerce products, clergy with ratings, and 4 faiths.',
    allowed: 1,
  });
}

initSchema();
seedIfEmpty();

module.exports = {
  db,
  logAudit,
  sanitizeUser,
  safeParseJSON,
  formatEssential,
  getClergyWithRatings,
  DEFAULT_PAGE_CONFIGS,
};
