(() => {
  const ALL_PERMISSIONS = [
    { key: 'places', label: 'Places & Live Timings' },
    { key: 'clergy', label: 'Pandit Ji / Clergy' },
    { key: 'services', label: 'Ceremony Packages' },
    { key: 'essentials', label: 'Store Products' },
    { key: 'bookings', label: 'Bookings' },
    { key: 'orders', label: 'Orders' },
    { key: 'coupons', label: 'Coupons & Odds' },
    { key: 'vendors', label: 'Vendors Network' },
    { key: 'community', label: 'Community Feed' },
    { key: 'customers', label: 'Customers & Leads' },
    { key: 'pages', label: 'Pages Studio (Login/Home)' },
  ];

  const THEME_PRESETS = [
    { id: 'ivory-saffron', name: 'Ivory & Saffron Coral (Default)', bg: '#f7f8fa', surface: '#fffcf8', surfaceSoft: '#f5efe8', line: '#e7e2dc', ink: '#16181d', muted: '#5c5f68', accent: '#d94e28', accentSoft: '#fff1eb', highlight: '#e89a24' },
    { id: 'cool-white', name: 'Cool White & Cobalt', bg: '#f4f7fb', surface: '#ffffff', surfaceSoft: '#eaf0f7', line: '#dce5f0', ink: '#0f172a', muted: '#475569', accent: '#2563eb', accentSoft: '#eff6ff', highlight: '#f43f5e' },
    { id: 'warm-white', name: 'Warm White & Marigold', bg: '#fcf8f2', surface: '#fffdf9', surfaceSoft: '#f4ebe0', line: '#e9dfd1', ink: '#231b15', muted: '#6b5c4f', accent: '#c86d0b', accentSoft: '#fff4e5', highlight: '#0f5132' },
    { id: 'emerald', name: 'Emerald & Pure White', bg: '#f6f9f7', surface: '#ffffff', surfaceSoft: '#eef4f1', line: '#dde7e2', ink: '#0f201e', muted: '#536562', accent: '#0f6f57', accentSoft: '#e6f5f0', highlight: '#e88b17' },
    { id: 'navy', name: 'Royal Navy & Gold', bg: '#f4f7fb', surface: '#ffffff', surfaceSoft: '#eaeff6', line: '#d8e1ec', ink: '#10243d', muted: '#4e6078', accent: '#183d6b', accentSoft: '#e6edf6', highlight: '#d98218' },
    { id: 'dark', name: 'Midnight Dark', bg: '#101318', surface: '#181c24', surfaceSoft: '#222834', line: '#2d3544', ink: '#f3f4f6', muted: '#9ca3af', accent: '#ff784f', accentSoft: '#351f1a', highlight: '#fbbf24' },
  ];

  const BUILTIN_FONTS = [
    'Plus Jakarta Sans',
    'Fraunces',
    'Poppins',
    'Playfair Display',
    'Cinzel',
    'Lora',
    'Montserrat',
    'Raleway',
    'Merriweather',
    'Cormorant Garamond',
    'Dancing Script',
    'DM Sans',
    'Space Grotesk',
    'Noto Sans Devanagari',
    'Noto Sans Arabic',
  ];
  const PAGE_FONTS = BUILTIN_FONTS;

  const state = {
    user: null,
    faith: 'hindu',
    lang: localStorage.getItem('fc_lang') || 'en',
    activeTab: 'home',
    activeAdminTab: 'overview',
    pageConfigs: {},
    customFonts: [],
    features: {
      feature_community: true,
      feature_notifications: true,
      feature_voice_search: true,
      feature_store: true,
      feature_coupons: true,
    },
    featureItems: [],
    paymentMethods: [],
    data: { places: [], clergy: [], services: [], essentials: [], community: [], team: [] },
    myCoupons: [],
    myPromoCodes: [],
    myBookings: [],
    myOrders: [],
    cart: JSON.parse(localStorage.getItem('fc_cart') || '[]'),
    appliedCoupon: null,
    selectedVariants: {},
    storeCategory: 'All',
    storeSearch: '',
    clergySearch: '',
    communitySearch: '',
    customerFilter: 'all',
    customerSearch: '',
    vendorFilter: 'all',
    placeRadiusKm: 15,
    homeSlideIdx: 0,
    homeSlideTimer: null,
    lastFlashCustomerId: null,
    alertsEnabled: localStorage.getItem('fc_alerts') === 'true',
    notifiedEvents: new Set(),
    location: { lat: 28.5494, lng: 77.2001, label: 'Hauz Khas, New Delhi' },
    map: null,
    markers: [],
    countdownTimer: null,
    publicES: null,
    adminES: null,
    adminCache: {
      overview: null,
      religion_counts: {},
      customers: [],
      admins: [],
      payments: [],
      products: [],
      vendors: [],
      couponRules: [],
      promoCodes: [],
      issuedCoupons: [],
      clergy: [],
      places: [],
      bookings: [],
      orders: [],
      logs: [],
    },
  };

  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getAllFonts() {
    const merged = [...BUILTIN_FONTS];
    (state.customFonts || []).forEach((f) => {
      if (f && !merged.some((x) => x.toLowerCase() === f.toLowerCase())) merged.push(f);
    });
    return merged;
  }

  function loadGoogleFonts(fontNames) {
    (fontNames || []).forEach((name) => {
      const clean = String(name || '').trim();
      if (!/^[A-Za-z0-9\s\-]{2,40}$/.test(clean)) return;
      if (BUILTIN_FONTS.some((b) => b.toLowerCase() === clean.toLowerCase())) return;
      const id = 'gfont-' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (document.getElementById(id)) return;
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(clean).replace(/%20/g, '+')}:ital,wght@0,400;0,600;0,700;1,400&display=swap`;
      document.head.appendChild(link);
    });
  }

  // Strict allowlist XSS sanitizer for rich text descriptions
  function sanitizeRichHtml(input) {
    const raw = String(input ?? '');
    if (!raw.trim()) return '';
    if (!/[<>]/.test(raw)) return esc(raw).replace(/\n/g, '<br>');
    const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html');
    const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'DIV', 'SPAN', 'UL', 'OL', 'LI', 'FONT']);
    const ALLOWED_STYLES = new Set(['font-family', 'font-size', 'color', 'font-weight', 'font-style', 'text-decoration']);
    const walk = (node) => {
      if (node.nodeType === 3) return esc(node.nodeValue || '');
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toUpperCase();
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG'].includes(tag)) return '';
      const inner = Array.from(node.childNodes).map(walk).join('');
      if (!ALLOWED_TAGS.has(tag)) return inner;
      const attrs = [];
      if (tag === 'FONT') {
        const face = node.getAttribute('face');
        const col = node.getAttribute('color');
        const sz = node.getAttribute('size');
        const styles = [];
        if (face && /^[A-Za-z0-9\s\-,'"]+$/.test(face)) styles.push(`font-family:${face.replace(/["<>]/g, '')}`);
        if (col && /^#[0-9a-fA-F]{3,8}$|^rgb\([\d,\s]+\)$|^[a-zA-Z]{3,20}$/.test(col)) styles.push(`color:${col}`);
        const sizeMap = { '1': '0.78rem', '2': '0.86rem', '3': '0.95rem', '4': '1.08rem', '5': '1.22rem', '6': '1.45rem', '7': '1.7rem' };
        if (sz && sizeMap[sz]) styles.push(`font-size:${sizeMap[sz]}`);
        if (styles.length) attrs.push(`style="${esc(styles.join(';'))}"`);
        return `<span${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner}</span>`;
      }
      const styleRaw = node.getAttribute('style') || '';
      if (styleRaw) {
        const safeParts = styleRaw.split(';').map((p) => p.trim()).filter(Boolean).map((decl) => {
          const idx = decl.indexOf(':');
          if (idx === -1) return '';
          const prop = decl.slice(0, idx).trim().toLowerCase();
          const val = decl.slice(idx + 1).trim();
          if (!ALLOWED_STYLES.has(prop)) return '';
          if (/url\(|expression|javascript|@import|[<>]/i.test(val)) return '';
          return `${prop}:${val}`;
        }).filter(Boolean);
        if (safeParts.length) attrs.push(`style="${esc(safeParts.join(';'))}"`);
      }
      const lower = tag.toLowerCase();
      if (lower === 'br') return '<br>';
      return `<${lower}${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner}</${lower}>`;
    };
    return Array.from(doc.body.firstChild.childNodes).map(walk).join('');
  }

  function richHtml(val) {
    return sanitizeRichHtml(val);
  }

  function richEditorHtml(name, initialValue, placeholder = 'Write rich description with custom fonts, bold, italic & underline...') {
    const uid = `rte-${name.replace(/[^a-z0-9]/gi, '')}-${Math.random().toString(36).slice(2, 7)}`;
    const fonts = getAllFonts();
    return `
      <div class="rte-wrap" data-rte-id="${uid}">
        <div class="rte-toolbar">
          <select class="rte-select" data-rte-font title="Font Family">
            ${fonts.map((f) => `<option value="${esc(f)}" style="font-family:'${esc(f)}', sans-serif">${esc(f)}</option>`).join('')}
          </select>
          <button type="button" class="rte-btn" data-rte-add-font title="Add Custom Google Font">+ Font</button>
          <select class="rte-select" style="max-width:86px" data-rte-size title="Text Size">
            <option value="">Size</option>
            <option value="2">Small</option>
            <option value="3">Normal</option>
            <option value="4">Large</option>
            <option value="5">XL</option>
          </select>
          <button type="button" class="rte-btn" data-rte-cmd="bold" title="Bold (Ctrl+B)"><b>B</b></button>
          <button type="button" class="rte-btn" data-rte-cmd="italic" title="Italic (Ctrl+I)"><i>I</i></button>
          <button type="button" class="rte-btn" data-rte-cmd="underline" title="Underline (Ctrl+U)"><u>U</u></button>
          <button type="button" class="rte-btn" data-rte-cmd="insertUnorderedList" title="Bullet List">&bull; List</button>
          <button type="button" class="rte-color-dot" style="background:#D94E28" data-rte-preset-color="#D94E28" title="Saffron Coral"></button>
          <button type="button" class="rte-color-dot" style="background:#C88A04" data-rte-preset-color="#C88A04" title="Royal Gold"></button>
          <input type="color" class="rte-color-inp" data-rte-color value="#16181d" title="Text Color">
          <button type="button" class="rte-btn" data-rte-cmd="removeFormat" title="Clear Formatting">Tx</button>
        </div>
        <div class="rte-surface" contenteditable="true" data-placeholder="${esc(placeholder)}">${richHtml(initialValue || '')}</div>
        <input type="hidden" name="${esc(name)}" value="${esc(initialValue || '')}">
      </div>`;
  }

  function wireRichEditors(container) {
    $$('.rte-wrap', container).forEach((wrap) => {
      const surface = $('.rte-surface', wrap);
      const hidden = $('input[type="hidden"]', wrap);
      const fontSel = $('[data-rte-font]', wrap);
      const sizeSel = $('[data-rte-size]', wrap);
      const colorInp = $('[data-rte-color]', wrap);
      const addFontBtn = $('[data-rte-add-font]', wrap);

      const sync = () => {
        hidden.value = sanitizeRichHtml(surface.innerHTML);
      };
      sync();
      surface.addEventListener('input', sync);
      surface.addEventListener('blur', sync);

      const applyExec = (cmd, val = null) => {
        surface.focus();
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(cmd, false, val);
        sync();
      };

      $$('[data-rte-cmd]', wrap).forEach((btn) => {
        btn.onmousedown = (e) => e.preventDefault();
        btn.onclick = () => applyExec(btn.dataset.rteCmd);
      });

      fontSel.onchange = () => {
        const f = fontSel.value;
        surface.focus();
        const sel = window.getSelection();
        if (sel && sel.toString().length > 0) {
          document.execCommand('styleWithCSS', false, true);
          document.execCommand('fontName', false, f);
        } else {
          surface.style.fontFamily = `'${f}', 'Noto Sans Devanagari', sans-serif`;
          document.execCommand('fontName', false, f);
        }
        sync();
      };

      sizeSel.onchange = () => {
        if (!sizeSel.value) return;
        applyExec('fontSize', sizeSel.value);
        sizeSel.value = '';
      };

      colorInp.oninput = () => applyExec('foreColor', colorInp.value);
      $$('[data-rte-preset-color]', wrap).forEach((btn) => {
        btn.onmousedown = (e) => e.preventDefault();
        btn.onclick = () => applyExec('foreColor', btn.dataset.rtePresetColor);
      });

      if (addFontBtn) {
        addFontBtn.onclick = async () => {
          const fname = prompt('Enter any Google Font name to add (e.g. Pacifico, Oswald, Kalam, Great Vibes, Amiri):');
          if (!fname || !fname.trim()) return;
          try {
            const res = await api('/api/admin/fonts', {
              method: 'POST',
              body: JSON.stringify({ name: fname.trim() }),
            });
            state.customFonts = res.fonts || [];
            loadGoogleFonts(state.customFonts);
            const allF = getAllFonts();
            $$('[data-rte-font]').forEach((sel) => {
              sel.innerHTML = allF.map((f) => `<option value="${esc(f)}" style="font-family:'${esc(f)}', sans-serif">${esc(f)}</option>`).join('');
            });
            fontSel.value = fname.trim();
            fontSel.onchange();
            toast(`Added Google Font "${fname.trim()}" for all admins & visitors!`, 'success');
          } catch (err) {
            toast(err.message, 'error');
          }
        };
      }
    });
  }

  function formatIST(val) {
    if (!val) return '—';
    try {
      const raw = String(val).trim();
      const iso = raw.includes('T') ? raw : (raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z'));
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return raw;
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
      return String(val);
    }
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(total / 3600)).padStart(2, '0');
    const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const sec = String(total % 60).padStart(2, '0');
    return `${h}:${m}:${sec}`;
  }

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toast-container').appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  async function api(url, opts = {}) {
    const headers = opts.body instanceof FormData
      ? { ...(opts.headers || {}) }
      : { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    const res = await fetch(url, { ...opts, headers, credentials: 'same-origin' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = json;
      throw err;
    }
    return json;
  }

  function haversineKm(a, b, c, d) {
    const R = 6371, rad = Math.PI / 180;
    const dl = (c - a) * rad, dg = (d - b) * rad;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dg / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function diffSecondsToEvent(eventTime, durationMin = 30) {
    const [h, m] = String(eventTime || '18:30').split(':').map(Number);
    const now = new Date();
    const target = new Date();
    target.setHours(h || 18, m || 30, 0, 0);
    let diff = (target - now) / 1000;
    if (diff < -(durationMin * 60)) diff += 86400;
    return diff;
  }

  function timeLeft(eventTime, durationMin = 30) {
    const diff = diffSecondsToEvent(eventTime, durationMin);
    if (diff <= 0) return 'Live now';
    return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m ${Math.floor(diff % 60)}s`;
  }

  function getFaithText() {
    const cfg = window.FAITH_CONFIG[state.faith] || window.FAITH_CONFIG.hindu;
    return cfg[state.lang] || cfg.en;
  }

  function saveCart() {
    localStorage.setItem('fc_cart', JSON.stringify(state.cart));
    const el = $('#cart-count');
    if (el) el.textContent = String(state.cart.reduce((s, i) => s + i.qty, 0));
  }

  function showModal(html) {
    $('#modal-content').innerHTML = html;
    $('#modal-root').classList.remove('hidden');
  }

  function closeModal() {
    $('#modal-root').classList.add('hidden');
    $('#modal-content').innerHTML = '';
  }

  function openDrawer() {
    $('#cart-drawer').classList.remove('hidden');
    renderCart();
  }

  function closeDrawer() {
    $('#cart-drawer').classList.add('hidden');
  }

  // ============================================================
  // FEATURE FLAGS (Master Admin ON/OFF synced live across whole app!)
  // ============================================================
  function applyFeatureFlags(flags) {
    state.features = { ...state.features, ...(flags || {}) };
    $$('[data-feature]').forEach((el) => {
      const key = el.dataset.feature;
      const enabled = state.features[key] !== false;
      el.classList.toggle('feature-hidden', !enabled);
    });
    if (state.activeTab === 'store' && state.features.feature_store === false) {
      switchTab('places');
    }
    if (state.activeTab === 'community' && state.features.feature_community === false) {
      switchTab('places');
    }
  }

  function applyPageConfigs(pages) {
    if (pages && typeof pages === 'object') {
      state.pageConfigs = { ...state.pageConfigs, ...pages };
    }
    const p = state.pageConfigs || {};
    const login = p.login || {};
    if (login.brand_mark && $('#login-brand-mark')) $('#login-brand-mark').textContent = login.brand_mark;
    if (login.brand_name && $('#login-brand-name')) $('#login-brand-name').textContent = login.brand_name;
    if (login.brand_tagline && $('#login-brand-tagline')) $('#login-brand-tagline').textContent = login.brand_tagline;
    if (login.headline && $('#login-headline')) {
      $('#login-headline').textContent = login.headline;
      if (login.font_family) $('#login-headline').style.fontFamily = `"${login.font_family}", serif`;
    }
    if (login.subtitle && $('#login-subtitle')) $('#login-subtitle').textContent = login.subtitle;
    if (login.tab_new_label && $('#tab-auth-verify')) $('#tab-auth-verify').textContent = login.tab_new_label;
    if (login.tab_login_label && $('#tab-auth-password')) $('#tab-auth-password').textContent = login.tab_login_label;
    if (login.tab_forgot_label && $('#tab-auth-forgot')) $('#tab-auth-forgot').textContent = login.tab_forgot_label;
    if (login.cta_verify_label && $('#btn-send-real-verify')) $('#btn-send-real-verify').textContent = login.cta_verify_label;
    if (login.cta_login_label && $('#btn-login-submit')) $('#btn-login-submit').textContent = login.cta_login_label;
    const ln = $('#login-notice-banner');
    if (ln) {
      if (login.notice_enabled && login.notice_text) {
        ln.textContent = login.notice_text;
        ln.classList.remove('hidden');
      } else {
        ln.classList.add('hidden');
      }
    }
    if (Array.isArray(login.photos) && $('#login-mosaic')) {
      const imgs = $$('#login-mosaic img');
      login.photos.slice(0, 4).forEach((ph, i) => {
        if (imgs[i] && ph && ph.url) {
          imgs[i].src = ph.url;
          if (ph.alt) imgs[i].alt = ph.alt;
        }
      });
    }

    // Religion Picker Screen
    const rel = p.religion || {};
    if (login.brand_mark && $('#rel-brand-mark')) $('#rel-brand-mark').textContent = login.brand_mark;
    if (login.brand_name && $('#rel-brand-name')) $('#rel-brand-name').textContent = login.brand_name;
    if (rel.headline && $('#religion-headline')) $('#religion-headline').textContent = rel.headline;
    if (rel.subtitle && $('#religion-subtitle')) $('#religion-subtitle').textContent = rel.subtitle;
    if (rel.cards) {
      ['hindu', 'muslim', 'sikh', 'christian'].forEach((f) => {
        const card = $(`#pick-${f}`);
        const cfg = rel.cards[f];
        if (!card || !cfg) return;
        const img = card.querySelector('img');
        const tag = card.querySelector('.faith-tag');
        const h3 = card.querySelector('h3');
        const desc = card.querySelector('p');
        if (img && cfg.image) img.src = cfg.image;
        if (tag && cfg.tag) tag.textContent = cfg.tag;
        if (h3 && cfg.title) h3.textContent = cfg.title;
        if (desc && cfg.desc) desc.textContent = cfg.desc;
      });
    }

    // Home / Places overrides & announcement banner
    const home = p.home || {};
    const hBan = $('#home-announcement-banner');
    if (hBan) {
      if (home.announcement_enabled && home.announcement_text) {
        hBan.textContent = home.announcement_text;
        hBan.className = `app-announcement tone-${home.announcement_tone || 'emerald'}`;
      } else {
        hBan.className = 'app-announcement hidden';
      }
    }
    if (home.places_heading_override && $('#places-heading')) $('#places-heading').textContent = home.places_heading_override;
    if (home.places_subtitle_override && $('#places-subtitle')) $('#places-subtitle').textContent = home.places_subtitle_override;
    if (home.stat_spaces_label && $('#stat-spaces-label')) $('#stat-spaces-label').textContent = home.stat_spaces_label;
    if (home.stat_coupons_label && $('#stat-coupons-label')) $('#stat-coupons-label').textContent = home.stat_coupons_label;

    // Sub-pages banners & optional headings
    [['clergy', '#clergy-page-banner', '#clergy-heading', '#clergy-subtitle'],
     ['store', '#store-page-banner', '#store-heading', '#store-subtitle'],
     ['services', '#services-page-banner', '#services-heading', '#services-subtitle']].forEach(([key, banSel, hSel, subSel]) => {
      const cfg = p[key] || {};
      const ban = $(banSel);
      if (ban) {
        if (cfg.banner_enabled && cfg.banner_text) {
          ban.textContent = cfg.banner_text;
          ban.className = 'app-announcement tone-emerald';
        } else {
          ban.className = 'app-announcement hidden';
        }
      }
      if (cfg.heading_override && $(hSel)) $(hSel).textContent = cfg.heading_override;
      if (cfg.subtitle_override && $(subSel)) $(subSel).textContent = cfg.subtitle_override;
    });
  }

  function connectPublicStream() {
    if (state.publicES) state.publicES.close();
    const es = new EventSource('/api/stream');
    state.publicES = es;

    es.addEventListener('features_updated', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.flags) {
          applyFeatureFlags(data.flags);
          state.featureItems = data.items || state.featureItems;
          if (state.activeTab === 'admin' && state.activeAdminTab === 'features') renderAdminTab();
        }
      } catch {}
    });

    es.addEventListener('pages_updated', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.pages) {
          applyPageConfigs(data.pages);
          if (state.activeTab === 'admin' && state.activeAdminTab.startsWith('page_')) renderAdminTab();
        }
      } catch {}
    });

    es.addEventListener('fonts_updated', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (Array.isArray(data.fonts)) {
          state.customFonts = data.fonts;
          loadGoogleFonts(state.customFonts);
        }
      } catch {}
    });

    es.addEventListener('payments_updated', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (Array.isArray(data.methods)) {
          state.paymentMethods = data.methods;
          renderPaymentDropdown();
        }
      } catch {}
    });

    es.addEventListener('order_status_updated', async (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (state.user && Number(data.user_id) === Number(state.user.id)) {
          const res = await api('/api/orders/mine');
          state.myOrders = res.orders || [];
          renderAccount();
          toast(`Order #${data.order_id} updated → ${data.status}`, 'success');
        }
      } catch {}
    });

    es.addEventListener('community_updated', async (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.religion === state.faith && state.features.feature_community !== false) {
          const res = await api(`/api/community?religion=${encodeURIComponent(state.faith)}`);
          state.data.community = res.posts || [];
          renderCommunity();
        }
      } catch {}
    });
  }

  function connectAdminStream() {
    if (state.adminES) state.adminES.close();
    if (!state.user || !['master_admin', 'sub_admin'].includes(state.user.role)) return;

    const es = new EventSource('/api/admin/stream');
    state.adminES = es;

    const onCustomerEvent = async (ev, isNew) => {
      try {
        const d = JSON.parse(ev.data);
        if (d.customer && d.customer.id) state.lastFlashCustomerId = d.customer.id;
        toast(isNew
          ? `Live: New customer ${d.customer?.name || ''} (${d.customer?.phone || ''})`
          : `Live: Updated ${d.customer?.name || ''} ${d.customer?.religion ? '→ ' + d.customer.religion : ''}`,
          'success'
        );
        const [custRes, ovRes] = await Promise.all([
          api('/api/admin/customers'),
          api('/api/admin/overview'),
        ]);
        state.adminCache.customers = custRes.customers || [];
        state.adminCache.religion_counts = custRes.religion_counts || {};
        state.adminCache.overview = ovRes.stats;
        if (state.activeTab === 'admin' && ['customers', 'overview'].includes(state.activeAdminTab)) {
          renderAdminTab();
        }
      } catch {}
    };

    es.addEventListener('customer_joined', (ev) => onCustomerEvent(ev, true));
    es.addEventListener('customer_updated', (ev) => onCustomerEvent(ev, false));

    es.addEventListener('booking_updated', async () => {
      toast('Live: New ceremony booking received!', 'success');
      const [bk, ov] = await Promise.all([api('/api/admin/bookings'), api('/api/admin/overview')]);
      state.adminCache.bookings = bk.bookings || [];
      state.adminCache.overview = ov.stats;
      if (state.activeTab === 'admin' && ['orders', 'overview'].includes(state.activeAdminTab)) renderAdminTab();
    });

    es.addEventListener('order_updated', async () => {
      toast('Live: New store order placed!', 'success');
      const [od, ov] = await Promise.all([api('/api/admin/orders'), api('/api/admin/overview')]);
      state.adminCache.orders = od.orders || [];
      state.adminCache.overview = ov.stats;
      if (state.activeTab === 'admin' && ['orders', 'overview'].includes(state.activeAdminTab)) renderAdminTab();
    });
  }

  // ============================================================
  // BOOT & VERIFICATION / RESET LINK HANDLING
  // ============================================================
  async function boot() {
    applySavedTheme();
    bindStaticEvents();
    updateAlertsButton();
    saveCart();

    api('/api/page-config').then((res) => applyPageConfigs(res.pages)).catch(() => {});
    api('/api/fonts').then((res) => { state.customFonts = res.fonts || []; loadGoogleFonts(state.customFonts); }).catch(() => {});

    async function resolveLiveLocation(notify = false) {
      if (!navigator.geolocation) {
        $('#location-pill').textContent = state.location.label;
        if (notify) toast('GPS not available on this device — using default city.', 'info');
        return;
      }
      $('#location-pill').textContent = 'Locating...';
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          let label = `Lat ${lat.toFixed(2)}, Lng ${lng.toFixed(2)}`;
          try {
            const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=14`);
            if (r.ok) {
              const j = await r.json();
              const a = j.address || {};
              const area = a.suburb || a.neighbourhood || a.town || a.village || a.city_district || '';
              const city = a.city || a.state_district || a.state || '';
              label = [area, city].filter(Boolean).join(', ') || label;
            }
          } catch {}
          state.location = { lat, lng, label };
          $('#location-pill').textContent = label;
          if ($('#drawer-location-text')) $('#drawer-location-text').textContent = label;
          if (state.map) state.map.flyTo([lat, lng], 13, { duration: 0.8 });
          if (state.user && state.user.religion) {
            renderPlaces();
            renderClergy();
          }
          if (notify) toast(`Location updated: ${label}`, 'success');
        },
        () => {
          $('#location-pill').textContent = state.location.label;
          if ($('#drawer-location-text')) $('#drawer-location-text').textContent = state.location.label;
          if (notify) toast('Allow browser location access to see your live area.', 'info');
        }
      );
    }
    window.__fcLocate = resolveLiveLocation;
    resolveLiveLocation(false);

    connectPublicStream();

    // Check URL tokens first (one-tap email verification or forgot-password reset!)
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verify_token');
    const resetToken = params.get('reset_token');

    if (verifyToken) {
      window.history.replaceState({}, '', '/');
      return handleVerifyToken(verifyToken);
    }
    if (resetToken) {
      window.history.replaceState({}, '', '/');
      return openResetPasswordModal(resetToken);
    }

    try {
      const { user } = await api('/api/auth/me');
      if (!user) return showAuthScreen();
      handleAuthenticated(user);
    } catch {
      showAuthScreen();
    }
  }

  async function handleVerifyToken(token) {
    try {
      const res = await api('/api/auth/verify-link', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      toast('Email & phone verified successfully!', 'success');
      showSetPasswordModal(res.user);
    } catch (err) {
      toast(err.message, 'error');
      showAuthScreen();
    }
  }

  function showSetPasswordModal(user) {
    showAuthScreen();
    showModal(`
      <h2>Account Verified!</h2>
      <p class="muted" style="margin-bottom:14px">
        <strong>${esc(user.email)}</strong> and <strong>${esc(user.phone || '')}</strong> are now verified.
        Create a password so you can sign in easily next time (and use Forgot Password anytime).
      </p>
      <form id="form-set-pw" class="auth-form">
        <label>Create Password (min 6 characters)
          <input type="password" id="new-pw-input" minlength="6" placeholder="Choose a strong password" required>
        </label>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1">Save Password & Continue</button>
          <button type="button" class="btn btn-outline" id="btn-skip-pw">Skip for Now</button>
        </div>
      </form>
    `);
    $('#form-set-pw').onsubmit = async (e) => {
      e.preventDefault();
      const pw = $('#new-pw-input').value;
      try {
        const res = await api('/api/auth/set-password', {
          method: 'POST',
          body: JSON.stringify({ password: pw }),
        });
        if (window.FaithFirebase?.trySendVerificationEmail && res.user?.email) {
          window.FaithFirebase.trySendVerificationEmail(res.user.email, pw).catch(() => {});
          window.FaithFirebase.syncCustomerProfile(res.user).catch(() => {});
        }
        closeModal();
        toast('Password saved!', 'success');
        handleAuthenticated(res.user);
      } catch (err) { toast(err.message, 'error'); }
    };
    $('#btn-skip-pw').onclick = () => {
      window.FaithFirebase?.syncCustomerProfile?.(user);
      closeModal();
      handleAuthenticated(user);
    };
  }

  function openResetPasswordModal(resetToken) {
    showAuthScreen();
    showModal(`
      <h2>Set New Password</h2>
      <p class="muted" style="margin-bottom:14px">Your verified email link is confirmed. Enter a new password below.</p>
      <form id="form-reset-pw" class="auth-form">
        <label>New Password (min 6 characters)
          <input type="password" id="reset-pw-input" minlength="6" placeholder="Enter new password" required>
        </label>
        <button type="submit" class="btn btn-primary btn-block">Reset Password & Sign In</button>
      </form>
    `);
    $('#form-reset-pw').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, password: $('#reset-pw-input').value }),
        });
        closeModal();
        toast('Password reset complete! You are now signed in.', 'success');
        handleAuthenticated(res.user);
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function showAuthScreen() {
    $('#auth-screen').classList.remove('hidden');
    $('#religion-screen').classList.add('hidden');
    $('#app-shell').classList.add('hidden');
  }

  function showReligionScreen() {
    $('#auth-screen').classList.add('hidden');
    $('#religion-screen').classList.remove('hidden');
    $('#app-shell').classList.add('hidden');
  }

  async function handleAuthenticated(user) {
    state.user = user;
    if (!user.religion) return showReligionScreen();
    state.faith = user.religion;
    $('#auth-screen').classList.add('hidden');
    $('#religion-screen').classList.add('hidden');
    $('#app-shell').classList.remove('hidden');

    const isAdmin = ['master_admin', 'sub_admin'].includes(user.role);
    $('#drawer-admin-link')?.classList.toggle('hidden', !isAdmin);
    $('#nav-admin')?.classList.toggle('hidden', !isAdmin);
    $('#header-user-name').textContent = user.name;

    applyFaithTheme();
    await loadAllData();
    connectAdminStream();
    switchTab(state.activeTab === 'admin' && !isAdmin ? 'places' : state.activeTab);
    startCountdownLoop();
  }

  function isDarkHex(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
  }

  function applyCustomThemeObj(theme) {
    const root = document.documentElement;
    if (!theme) {
      ['--bg', '--surface', '--surface-soft', '--line', '--ink', '--ink-muted', '--accent', '--accent-deep', '--accent-soft', '--secondary-highlight'].forEach((k) => root.style.removeProperty(k));
      localStorage.removeItem('fc_theme');
      return;
    }
    const dark = isDarkHex(theme.bg);
    root.style.setProperty('--bg', theme.bg || '#f7f8fa');
    root.style.setProperty('--surface', theme.surface || (dark ? '#181c24' : '#fffcf8'));
    root.style.setProperty('--surface-soft', theme.surfaceSoft || (dark ? '#222834' : '#f5efe8'));
    root.style.setProperty('--line', theme.line || (dark ? '#2d3544' : '#e7e2dc'));
    root.style.setProperty('--ink', theme.ink || (dark ? '#f3f4f6' : '#16181d'));
    root.style.setProperty('--ink-muted', theme.muted || (dark ? '#9ca3af' : '#5c5f68'));
    root.style.setProperty('--accent', theme.accent || (dark ? '#ff784f' : '#d94e28'));
    root.style.setProperty('--accent-deep', theme.accent || (dark ? '#ff9473' : '#b03818'));
    root.style.setProperty('--accent-soft', theme.accentSoft || (dark ? '#2a2220' : '#fff1eb'));
    root.style.setProperty('--secondary-highlight', theme.highlight || (dark ? '#fbbf24' : '#e89a24'));
    localStorage.setItem('fc_theme', JSON.stringify(theme));
  }

  function applySavedTheme() {
    try {
      const saved = JSON.parse(localStorage.getItem('fc_theme') || 'null');
      if (saved) applyCustomThemeObj(saved);
    } catch {}
  }

  function openThemeStudio() {
    const cur = JSON.parse(localStorage.getItem('fc_theme') || 'null') || THEME_PRESETS[0];
    showModal(`
      <h2>Theme & Color Studio</h2>
      <p class="muted" style="margin-bottom:10px">Choose Cool White, Warm White, Dark Mode, or craft your own 3-color combo. Highlight contrast adjusts automatically.</p>
      <div class="theme-presets">
        ${THEME_PRESETS.map((p) => `
          <button type="button" class="theme-swatch-card" data-preset="${p.id}">
            <div class="theme-dots">
              <span style="background:${p.bg}"></span>
              <span style="background:${p.surface}"></span>
              <span style="background:${p.accent}"></span>
              <span style="background:${p.highlight}"></span>
            </div>
            <strong style="font-size:0.84rem">${esc(p.name)}</strong>
          </button>
        `).join('')}
      </div>
      <h3 style="font-size:1rem;margin:8px 0">Custom 3-Color Combination</h3>
      <div class="color-picker-row">
        <label>Background <input type="color" id="th-bg" value="${esc(cur.bg || '#f7f8fa')}"></label>
        <label>Primary Accent <input type="color" id="th-accent" value="${esc(cur.accent || '#d94e28')}"></label>
        <label>Highlight <input type="color" id="th-highlight" value="${esc(cur.highlight || '#e89a24')}"></label>
      </div>
      <div style="display:flex;gap:10px;margin-top:16px">
        <button type="button" class="btn btn-primary" style="flex:1" id="btn-apply-custom-theme">Apply Custom Colors</button>
        <button type="button" class="btn btn-outline" id="btn-reset-theme">Reset Default</button>
      </div>
    `);
    $$('[data-preset]').forEach((btn) => (btn.onclick = () => {
      const p = THEME_PRESETS.find((x) => x.id === btn.dataset.preset);
      if (p) { applyCustomThemeObj(p); closeModal(); toast(`Theme applied: ${p.name}`, 'success'); }
    }));
    $('#btn-apply-custom-theme').onclick = () => {
      const bg = $('#th-bg').value;
      const dark = isDarkHex(bg);
      applyCustomThemeObj({
        id: 'custom', name: 'Custom',
        bg,
        surface: dark ? '#181c24' : '#fffcf8',
        ink: dark ? '#f3f4f6' : '#16181d',
        accent: $('#th-accent').value,
        highlight: $('#th-highlight').value,
      });
      closeModal(); toast('Custom colors saved with auto-adjusted contrast!', 'success');
    };
    $('#btn-reset-theme').onclick = () => { applyCustomThemeObj(null); closeModal(); toast('Ivory & Saffron Coral default restored.'); };
  }

  function applyFaithTheme() {
    document.body.dataset.faith = state.faith;
    document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = state.lang;
    const langBtn = $('#btn-lang-toggle');
    if (langBtn) langBtn.textContent = state.lang === 'en' ? 'EN · हिं · اردو' : state.lang === 'hi' ? 'हिं · اردو · EN' : 'اردو · EN · हिं';
    const t = getFaithText();
    $('#brand-subtitle').textContent = t.subtitle;
    $('#utility-faith-label').textContent = `FaithConnect · ${t.subtitle}`;
    $('#nav-places').textContent = t.navPlaces;
    $('#nav-clergy').textContent = t.navClergy;
    $('#nav-store').textContent = t.navStore;
    $('#nav-services').textContent = t.navServices;
    $('#places-heading').textContent = t.placesHeading;
    $('#places-subtitle').textContent = t.placesSub;
    $('#clergy-heading').textContent = t.clergyHeading;
    $('#clergy-subtitle').textContent = t.clergySub;
    $('#store-heading').textContent = t.storeHeading;
    $('#store-subtitle').textContent = t.storeSub;
    $('#services-heading').textContent = t.servicesHeading;
    $('#services-subtitle').textContent = t.servicesSub;
    applySavedTheme();
    applyPageConfigs();
  }

  async function loadAllData() {
    const [faithData, payRes, coupons, bookings, orders] = await Promise.all([
      api(`/api/faith-data?religion=${encodeURIComponent(state.faith)}`),
      api('/api/payments/public').catch(() => ({ methods: [] })),
      api('/api/coupons/mine').catch(() => ({ coupons: [], promo_codes: [] })),
      api('/api/bookings/mine').catch(() => ({ bookings: [] })),
      api('/api/orders/mine').catch(() => ({ orders: [] })),
    ]);
    state.data = faithData;
    state.paymentMethods = payRes.methods || [];
    state.myCoupons = coupons.coupons || [];
    state.myPromoCodes = coupons.promo_codes || [];
    state.myBookings = bookings.bookings || [];
    state.myOrders = orders.orders || [];
    state.storeCategory = 'All';

    applyFeatureFlags(faithData.features || state.features);
    renderHome();
    renderPlaces();
    renderClergy();
    renderStore();
    renderServices();
    renderCommunity();
    renderAccount();
    renderPublicTeam();
    renderPaymentDropdown();
    $('#places-count').textContent = String(state.data.places.length);
    $('#coupons-count').textContent = String(state.myCoupons.filter((c) => !c.used).length + state.myPromoCodes.length);
  }

  function renderHome() {
    const root = $('#home-dashboard');
    if (!root) return;
    const t = getFaithText();
    const places = state.data.places || [];
    const clergy = state.data.clergy || [];
    const store = state.data.essentials || [];
    const services = state.data.services || [];
    const radiusKm = Number(state.placeRadiusKm || 15);
    const withDist = places
      .map((p) => ({ ...p, _dist: haversineKm(state.location.lat, state.location.lng, p.lat, p.lng) }))
      .sort((a, b) => a._dist - b._dist);
    const withinRadius = radiusKm > 0 ? withDist.filter((p) => p._dist <= radiusKm) : withDist;
    const usedFallback = radiusKm > 0 && withinRadius.length === 0 && withDist.length > 0;
    const nearbyPlaces = usedFallback ? withDist.slice(0, 5) : withinRadius;
    const sliderList = nearbyPlaces;
    const featStore = store.slice(0, 3);
    const activeOffers = state.myCoupons.filter((c) => !c.used).length + (state.myPromoCodes || []).length;
    const homeTitle = state.lang === 'hi'
      ? `नमस्ते — ${t.subtitle} में आपका स्वागत है`
      : state.lang === 'ur'
        ? `خوش آمدید — ${t.subtitle}`
        : `Welcome to ${t.subtitle}`;

    root.innerHTML = `
      <div class="home-hero">
        <div>
          <span class="home-hero-badge">${esc(t.name)} · ${esc(state.location.label || 'Live')} · ${usedFallback ? 'Nearest Available' : (radiusKm > 0 ? `${radiusKm} km` : 'All')}</span>
          <h1>${esc(homeTitle)}</h1>
          <p>${esc(t.placesSub)}</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
            <button type="button" class="btn btn-primary" data-home-go="places">${esc(t.navPlaces)}</button>
            <button type="button" class="btn btn-secondary" data-home-go="store" data-feature="feature_store">${esc(t.navStore)}</button>
            <button type="button" class="btn btn-ghost" style="color:#fff;border:1px solid rgba(255,255,255,0.28)" data-home-go="clergy">${esc(t.navClergy)}</button>
          </div>
        </div>
        <div class="hero-meta">
          <div class="stat-mini" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2);color:#fff">
            <strong style="color:#ffd88a">${nearbyPlaces.length}</strong>
            <span style="color:rgba(255,255,255,0.8)">${usedFallback ? 'Nearest Found' : (radiusKm > 0 ? `Within ${radiusKm} km` : 'All Spaces')}</span>
          </div>
          <div class="stat-mini" style="background:rgba(255,255,255,0.1);border-color:rgba(255,255,255,0.2);color:#fff" data-feature="feature_coupons">
            <strong style="color:#ffd88a">${activeOffers}</strong>
            <span style="color:rgba(255,255,255,0.8)">Active Offers</span>
          </div>
        </div>
      </div>

      <div class="home-quick-grid">
        <button type="button" class="home-quick-card" data-home-go="places">
          <span class="home-quick-count">${nearbyPlaces.length}</span>
          <strong>${esc(t.navPlaces)}</strong>
          <span class="muted" style="font-size:0.82rem">${usedFallback ? 'Showing nearest registered spaces' : `Auto-filtered within ${radiusKm > 0 ? `${radiusKm} km` : 'all'} GPS`}</span>
        </button>
        <button type="button" class="home-quick-card" data-home-go="clergy">
          <span class="home-quick-count">${clergy.length}</span>
          <strong>${esc(t.navClergy)}</strong>
          <span class="muted" style="font-size:0.82rem">Verified profiles & family ratings</span>
        </button>
        <button type="button" class="home-quick-card" data-home-go="store" data-feature="feature_store">
          <span class="home-quick-count">${store.length}</span>
          <strong>${esc(t.navStore)}</strong>
          <span class="muted" style="font-size:0.82rem">Multi-quality packs & promo offers</span>
        </button>
        <button type="button" class="home-quick-card" data-home-go="services">
          <span class="home-quick-count">${services.length}</span>
          <strong>${esc(t.navServices)}</strong>
          <span class="muted" style="font-size:0.82rem">Complete ceremony checklists</span>
        </button>
      </div>

      <div class="home-split-grid">
        <div class="panel-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
            <h2>${usedFallback ? 'Nearest Registered Spaces' : `Nearby Within ${radiusKm > 0 ? `${radiusKm} km` : 'All Areas'}`}</h2>
            <button type="button" class="btn btn-outline btn-sm" data-home-go="places">Open Map</button>
          </div>
          ${usedFallback ? `<p class="muted" style="font-size:0.78rem;margin-bottom:8px">No uploaded spaces within ${radiusKm} km of <strong>${esc(state.location.label || 'your location')}</strong> — showing closest available.</p>` : ''}
          ${sliderList.length ? `
            <div class="gps-slider-wrap">
              <div class="gps-slider-track" id="gps-slider-track">
                ${sliderList.map((p) => {
                  const gUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.lat)},${encodeURIComponent(p.lng)}`;
                  return `
                  <div class="gps-slide">
                    <img src="${esc(p.image)}" alt="${esc(p.name)}" data-home-go="places" style="cursor:pointer">
                    <span class="gps-slide-badge">${p._dist.toFixed(1)} km away</span>
                    <div class="gps-slide-overlay">
                      <strong style="font-size:1.12rem">${esc(p.name)}</strong>
                      <span style="font-size:0.82rem;opacity:0.9">${esc(p.address || p.guide_name || '')}</span>
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:4px">
                        <span style="font-size:0.8rem;color:#ffd88a;font-weight:700">${esc(p.event_name)} (${esc(p.event_time)}) · <span class="countdown-time" data-place-id="${p.id}">${timeLeft(p.event_time, p.duration_min)}</span></span>${(() => { const st = getPlaceOpenStatus(p); return st.hasSlots ? ` <span class="open-status-pill sm ${st.isOpen ? 'open' : 'closed'}"><span class="status-dot"></span>${esc(st.isOpen ? 'Open Now' : 'Closed')}</span>` : ''; })()}
                        <a href="${gUrl}" target="_blank" rel="noopener" class="map-dir-btn" style="margin-top:0;padding:5px 10px;font-size:0.74rem">Directions &rarr;</a>
                      </div>
                    </div>
                  </div>`;
                }).join('')}
              </div>
            </div>
            ${sliderList.length > 1 ? `<div class="gps-slider-dots" id="gps-slider-dots">${sliderList.map((_, i) => `<button type="button" class="gps-dot ${i === 0 ? 'active' : ''}" data-slide-to="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>` : ''}
          ` : `
            <div style="text-align:center;padding:18px 10px">
              <p class="muted">No spaces uploaded for this faith yet. Add one in <em>Admin → Places</em>.</p>
            </div>
          `}
        </div>

        <div class="panel-card" data-feature="feature_store">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px">
            <h2>Featured Essentials</h2>
            <button type="button" class="btn btn-outline btn-sm" data-home-go="store">View All</button>
          </div>
          ${featStore.map((p) => {
            const v = (p.variants && p.variants[0]) || { price: p.price, mrp: p.mrp, quality: 'Standard' };
            return `
              <div class="list-item" style="align-items:center">
                <div style="display:flex;gap:10px;align-items:center">
                  <img src="${esc(p.image || '/assets/essentials.jpg')}" style="width:46px;height:46px;border-radius:10px;object-fit:cover;border:1px solid var(--line)">
                  <div>
                    <strong>${esc(p.name)}</strong>
                    <div class="muted" style="font-size:0.78rem">₹${v.price} ${v.mrp > v.price ? `<span class="price-mrp">₹${v.mrp}</span>` : ''} · ${esc(v.quality)}</div>
                  </div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-home-go="store">Shop</button>
              </div>`;
          }).join('') || '<p class="muted">No essentials listed yet.</p>'}
        </div>
      </div>

      ${(() => {
        const c = (state.pageConfigs && state.pageConfigs.contact) || { enabled: true, email: 'the0007clock@gmail.com' };
        if (c.enabled === false) return '';
        return `
          <div class="social-connect-card">
            <div>
              <h2 style="font-size:1.3rem">${esc(c.heading || 'Connect With FaithConnect')}</h2>
              <p class="muted" style="margin-top:4px;max-width:520px">${esc(c.subtitle || 'Reach us anytime on WhatsApp, Instagram, phone, or email.')}</p>
            </div>
            <div class="social-pills">
              ${socialButtonsHtml(c)}
              <button type="button" class="social-pill social-pill-phone" id="home-open-contact"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>Message Us</span></button>
            </div>
          </div>`;
      })()}
    `;
    $$('[data-home-go]', root).forEach((b) => (b.onclick = () => switchTab(b.dataset.homeGo)));
    if ($('#home-open-contact')) $('#home-open-contact').onclick = openContactModal;
    if ($('#home-show-all-places')) $('#home-show-all-places').onclick = () => { state.placeRadiusKm = 0; renderHome(); renderPlaces(); switchTab('places'); };
    $$('[data-unconfigured-social]', root).forEach((b) => (b.onclick = openContactModal));

    // Auto-moving slider timer for nearby places within GPS radius
    if (state.homeSlideTimer) { clearInterval(state.homeSlideTimer); state.homeSlideTimer = null; }
    state.homeSlideIdx = 0;
    const goSlide = (idx) => {
      const track = $('#gps-slider-track');
      if (!track || !sliderList.length) return;
      state.homeSlideIdx = (idx + sliderList.length) % sliderList.length;
      track.style.transform = `translateX(-${state.homeSlideIdx * 100}%)`;
      $$('.gps-dot', root).forEach((d, i) => d.classList.toggle('active', i === state.homeSlideIdx));
    };
    $$('[data-slide-to]', root).forEach((d) => (d.onclick = () => goSlide(Number(d.dataset.slideTo))));
    if (sliderList.length > 1) {
      state.homeSlideTimer = setInterval(() => {
        if (state.activeTab === 'home') goSlide(state.homeSlideIdx + 1);
      }, 3600);
    }
    applyFeatureFlags(state.features);
  }

  const SOCIAL_ICONS = {
    whatsapp: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.59 5.96L0 24l6.28-1.65a11.88 11.88 0 0 0 5.78 1.48h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.17-3.47-8.43zm-8.46 18.33h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.73.98.99-3.64-.24-.37a9.85 9.85 0 0 1-1.51-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 6.99 2.9a9.82 9.82 0 0 1 2.9 7c0 5.45-4.44 9.88-9.9 9.88zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35z"/></svg>`,
    instagram: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.43.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.43.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.43-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.43-.16 1.06-.36 2.23-.41 1.27-.06 1.65-.07 4.85-.07M12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63c-.79.3-1.46.72-2.13 1.38A5.88 5.88 0 0 0 .63 4.14C.33 4.9.13 5.78.07 7.05.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.3.79.72 1.46 1.38 2.13a5.88 5.88 0 0 0 2.13 1.38c.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.88 5.88 0 0 0 2.13-1.38 5.88 5.88 0 0 0 1.38-2.13c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.88 5.88 0 0 0-1.38-2.13A5.88 5.88 0 0 0 19.86.63c-.76-.3-1.64-.5-2.91-.56C15.67.01 15.26 0 12 0zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 0-12.32zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.41-11.85a1.44 1.44 0 1 0 0 2.88 1.44 1.44 0 0 0 0-2.88z"/></svg>`,
    youtube: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.51 3.55 12 3.55 12 3.55s-7.51 0-9.38.51A3.02 3.02 0 0 0 .5 6.2C0 8.08 0 12 0 12s0 3.92.5 5.8a3.02 3.02 0 0 0 2.12 2.14c1.87.51 9.38.51 9.38.51s7.51 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14C24 15.92 24 12 24 12s0-3.92-.5-5.8zM9.6 15.57V8.43L15.82 12 9.6 15.57z"/></svg>`,
    facebook: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.41 0 12.07c0 6.02 4.39 11.01 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.89v2.25h3.32l-.53 3.49h-2.79v8.44C19.61 23.08 24 18.09 24 12.07z"/></svg>`,
    gmail: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.5 6.8v11.7c0 .8-.7 1.5-1.5 1.5h-2.5V10.7L12 15.6l-6.5-4.9V20H3c-.8 0-1.5-.7-1.5-1.5V6.8c0-1.2 1.4-1.9 2.4-1.2L5.5 6.8 12 11.7l6.5-4.9 1.6-1.2c1-.7 2.4 0 2.4 1.2z"/><path fill="#34A853" d="M18.5 20H21c.8 0 1.5-.7 1.5-1.5V10l-4 3v7z"/><path fill="#FBBC05" d="M1.5 10v8.5c0 .8.7 1.5 1.5 1.5h2.5v-7l-4-3z"/><path fill="#EA4335" d="M18.5 6.8L12 11.7 5.5 6.8 3.9 5.6C2.9 4.9 1.5 5.6 1.5 6.8V10l4 3 6.5 4.9 6.5-4.9 4-3V6.8c0-1.2-1.4-1.9-2.4-1.2l-1.6 1.2z"/></svg>`,
    phone: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
  };

  function socialButtonsHtml(c = {}) {
    const pills = [];
    const waDigits = String(c.whatsapp || '').replace(/\D/g, '');
    const waText = encodeURIComponent(c.whatsapp_message || 'Namaste FaithConnect! I have a question.');
    if (waDigits) {
      pills.push(`<a class="social-pill social-pill-whatsapp" href="https://wa.me/${waDigits}?text=${waText}" target="_blank" rel="noopener">${SOCIAL_ICONS.whatsapp}<span>WhatsApp</span></a>`);
    } else {
      pills.push(`<button type="button" class="social-pill social-pill-whatsapp" data-unconfigured-social="whatsapp">${SOCIAL_ICONS.whatsapp}<span>WhatsApp</span></button>`);
    }
    const ig = String(c.instagram_url || '').trim();
    if (ig && /^https?:\/\//i.test(ig)) {
      pills.push(`<a class="social-pill social-pill-instagram" href="${esc(ig)}" target="_blank" rel="noopener">${SOCIAL_ICONS.instagram}<span>${esc(c.instagram_handle || 'Instagram')}</span></a>`);
    } else {
      pills.push(`<button type="button" class="social-pill social-pill-instagram" data-unconfigured-social="instagram">${SOCIAL_ICONS.instagram}<span>${esc(c.instagram_handle || 'Instagram')}</span></button>`);
    }
    if (c.youtube_url && /^https?:\/\//i.test(c.youtube_url)) {
      pills.push(`<a class="social-pill social-pill-youtube" href="${esc(c.youtube_url)}" target="_blank" rel="noopener">${SOCIAL_ICONS.youtube}<span>YouTube</span></a>`);
    }
    if (c.facebook_url && /^https?:\/\//i.test(c.facebook_url)) {
      pills.push(`<a class="social-pill social-pill-facebook" href="${esc(c.facebook_url)}" target="_blank" rel="noopener">${SOCIAL_ICONS.facebook}<span>Facebook</span></a>`);
    }
    if (c.phone) {
      pills.push(`<a class="social-pill social-pill-phone" href="tel:${esc(String(c.phone).replace(/[^\d+]/g, ''))}">${SOCIAL_ICONS.phone}<span>${esc(c.phone)}</span></a>`);
    }
    if (c.email) {
      pills.push(`<a class="social-pill social-pill-email" href="mailto:${esc(c.email)}">${SOCIAL_ICONS.gmail}<span>${esc(c.email)}</span></a>`);
    }
    return pills.join('');
  }

  function openContactModal() {
    const c = (state.pageConfigs && state.pageConfigs.contact) || {};
    const supportEmail = c.email || 'the0007clock@gmail.com';
    const isAdmin = state.user && ['master_admin', 'sub_admin'].includes(state.user.role);
    const missingLinks = !c.whatsapp || !c.instagram_url;
    showModal(`
      <h2>${esc(c.heading || 'Contact Us')}</h2>
      <p class="muted" style="margin-bottom:12px">${esc(c.subtitle || 'Have a question about bookings, sacred spaces, vendors, or orders? Reach our team anytime.')}</p>
      <div class="social-pills" style="margin-bottom:14px">${socialButtonsHtml(c)}</div>
      <div class="lock-note" style="margin-bottom:14px">
        <div><strong>Support Email:</strong> <a href="mailto:${esc(supportEmail)}" style="color:var(--accent-deep);font-weight:700">${esc(supportEmail)}</a></div>
        ${c.phone ? `<div style="margin-top:4px"><strong>Phone:</strong> ${esc(c.phone)}</div>` : ''}
        <div class="muted" style="font-size:0.82rem;margin-top:4px">Hours: ${esc(c.hours || '8:00 AM – 9:00 PM IST (Mon–Sun)')}</div>
        ${isAdmin && missingLinks ? '<div style="margin-top:6px;font-size:0.8rem;color:var(--accent-deep)"><strong>Admin Tip:</strong> Add your real WhatsApp number & Instagram link in <em>Admin → Pages Studio → Contact & Social</em>.</div>' : ''}
      </div>
      <form id="contact-form" class="form-grid">
        <label>Your Name <input name="name" value="${esc(state.user?.name || '')}" required></label>
        <label>Email or Phone <input name="contact" value="${esc(state.user?.email || state.user?.phone || '')}" required></label>
        <label class="full">Message <textarea name="message" rows="3" placeholder="How can we help you?" required></textarea></label>
        <button type="submit" class="btn btn-primary full">Send Message via Email</button>
      </form>
    `);
    $$('[data-unconfigured-social]').forEach((b) => (b.onclick = () => {
      toast(isAdmin
        ? `Add your real ${b.dataset.unconfiguredSocial} link inside Admin → Pages Studio → Contact & Social.`
        : `${b.dataset.unconfiguredSocial} link will be added soon — use Email below!`, 'info');
    }));
    $('#contact-form').onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const subj = encodeURIComponent(`FaithConnect Support — ${fd.get('name')}`);
      const body = encodeURIComponent(`From: ${fd.get('name')} (${fd.get('contact')})\n\n${fd.get('message')}`);
      window.location.href = `mailto:${supportEmail}?subject=${subj}&body=${body}`;
      closeModal();
      toast('Opening your email app to send your message!', 'success');
    };
  }

  function switchTab(tab) {
    state.activeTab = tab;
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab-section').forEach((s) => s.classList.toggle('active', s.id === `tab-${tab}`));
    if (tab === 'home') renderHome();
    if (tab === 'places') setTimeout(() => { if (state.map) state.map.invalidateSize(); }, 80);
    if (tab === 'admin') loadAdminPanel();
  }

  function startCountdownLoop() {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    state.countdownTimer = setInterval(() => {
      $$('.countdown-time').forEach((el) => {
        const place = state.data.places.find((p) => p.id === Number(el.dataset.placeId));
        if (!place) return;
        const diff = diffSecondsToEvent(place.event_time, place.duration_min);
        el.textContent = timeLeft(place.event_time, place.duration_min);
        // Location-aware prayer reminder alert when within 15 minutes
        if (state.alertsEnabled && state.features.feature_notifications !== false && diff > 0 && diff <= 900) {
          const k = `${place.id}-${new Date().toDateString()}`;
          if (!state.notifiedEvents.has(k)) {
            state.notifiedEvents.add(k);
            const msg = `${place.event_name} starts soon at ${place.name} (${place.event_time})!`;
            toast(msg, 'info');
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('FaithConnect Prayer Alert', { body: msg });
            }
          }
        }
      });
    }, 1000);
  }

  function updateAlertsButton() {
    const btn = $('#btn-prayer-alerts');
    if (btn) btn.textContent = state.alertsEnabled ? 'Alerts: ON' : 'Alerts: Off';
  }

  // ============================================================
  // MULTILINGUAL VOICE SEARCH (Hindi / English Web Speech API)
  // ============================================================
  function startVoiceSearch(inputId, btn) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      return toast('Voice search is not supported in this browser. Try Chrome or Edge.', 'error');
    }
    const rec = new SR();
    rec.lang = state.lang === 'hi' ? 'hi-IN' : state.lang === 'ur' ? 'ur-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    btn.classList.add('listening');
    btn.textContent = '...';
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript || '';
      const inp = $('#' + inputId);
      if (inp) {
        inp.value = text;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      toast(`Voice search: "${text}"`, 'success');
    };
    rec.onerror = () => toast('Could not hear clearly. Please try again.', 'error');
    rec.onend = () => {
      btn.classList.remove('listening');
      btn.textContent = 'Mic';
    };
    rec.start();
  }

  // ============================================================
  // PLACES & MAP
  // ============================================================
  const MAP_TILES = {
    modern: {
      url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      attr: '&copy; OpenStreetMap contributors, HOT',
      subdomains: 'abc',
      maxNativeZoom: 18,
      mapClass: '',
    },
    street: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attr: '&copy; OpenStreetMap contributors',
      subdomains: '',
      maxNativeZoom: 19,
      mapClass: '',
    },
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      overlay: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      attr: 'Tiles &copy; Esri &mdash; World Imagery',
      subdomains: '',
      maxNativeZoom: 18,
      mapClass: '',
    },
    minimal: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attr: '&copy; OpenStreetMap contributors',
      subdomains: '',
      maxNativeZoom: 19,
      mapClass: 'fc-map-minimal',
    },
    dark: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attr: '&copy; OpenStreetMap contributors',
      subdomains: '',
      maxNativeZoom: 19,
      mapClass: 'fc-map-dark',
    },
  };

  function googleMapsUrl(lat, lng) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`;
  }

  function setMapStyle(styleKey) {
    const key = MAP_TILES[styleKey] ? styleKey : 'modern';
    localStorage.setItem('fc_map_style', key);
    $$('[data-map-style]').forEach((b) => b.classList.toggle('active', b.dataset.mapStyle === key));
    if (!state.map || !window.L) return;
    if (state.tileLayer) { state.map.removeLayer(state.tileLayer); state.tileLayer = null; }
    if (state.tileOverlay) { state.map.removeLayer(state.tileOverlay); state.tileOverlay = null; }
    const cfg = MAP_TILES[key];
    const mapEl = $('#map');
    if (mapEl) {
      mapEl.classList.remove('fc-map-minimal', 'fc-map-dark');
      if (cfg.mapClass) mapEl.classList.add(cfg.mapClass);
    }
    const opts = {
      attribution: cfg.attr,
      maxNativeZoom: cfg.maxNativeZoom || 18,
      maxZoom: 20,
      minZoom: 2,
    };
    if (cfg.subdomains) opts.subdomains = cfg.subdomains;
    state.tileLayer = L.tileLayer(cfg.url, opts).addTo(state.map);
    if (cfg.overlay) {
      state.tileOverlay = L.tileLayer(cfg.overlay, {
        maxNativeZoom: cfg.maxNativeZoom || 18,
        maxZoom: 20,
        minZoom: 2,
      }).addTo(state.map);
    }
  }

  function ensureMap() {
    if (!state.map && window.L) {
      state.map = L.map('map', { zoomControl: false, worldCopyJump: true, minZoom: 2 }).setView([state.location.lat, state.location.lng], 13);
      L.control.zoom({ position: 'bottomright' }).addTo(state.map);
      setMapStyle(localStorage.getItem('fc_map_style') || 'modern');

      $$('[data-map-style]').forEach((btn) => {
        btn.onclick = () => setMapStyle(btn.dataset.mapStyle);
      });
      const locBtn = $('#btn-map-locate');
      if (locBtn) {
        locBtn.onclick = () => {
          if (window.__fcLocate) {
            window.__fcLocate(true);
          } else {
            state.map.flyTo([state.location.lat, state.location.lng], 13, { duration: 0.8 });
          }
        };
      }
    }
  }

  function renderPlaces() {
    ensureMap();
    const t = getFaithText();
    const radiusKm = Number(state.placeRadiusKm || 0);
    $$('[data-radius-km]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.radiusKm) === radiusKm);
      b.onclick = () => {
        state.placeRadiusKm = Number(b.dataset.radiusKm);
        renderPlaces();
      };
    });

    const withDist = (state.data.places || [])
      .map((p) => ({ ...p, _dist: haversineKm(state.location.lat, state.location.lng, p.lat, p.lng) }))
      .sort((a, b) => a._dist - b._dist);
    const withinRadius = radiusKm > 0 ? withDist.filter((p) => p._dist <= radiusKm) : withDist;
    const usedFallback = radiusKm > 0 && withinRadius.length === 0 && withDist.length > 0;
    const displayList = usedFallback ? withDist : withinRadius;

    if (state.map) {
      state.markers.forEach((m) => state.map.removeLayer(m));
      state.markers = [];
      const userIcon = L.divIcon({ className: 'fc-map-pin-wrap', html: '<div class="fc-user-dot"></div>', iconSize: [16, 16], iconAnchor: [8, 8] });
      state.markers.push(L.marker([state.location.lat, state.location.lng], { icon: userIcon }).addTo(state.map).bindPopup(`<strong>Your Location</strong><br>${esc(state.location.label)}`));
      if (radiusKm > 0 && !usedFallback) {
        state.markers.push(
          L.circle([state.location.lat, state.location.lng], {
            radius: radiusKm * 1000,
            color: '#d94e28',
            weight: 1.5,
            fillColor: '#d94e28',
            fillOpacity: 0.08,
          }).addTo(state.map)
        );
      }
    }

    if ($('#places-count')) $('#places-count').textContent = String(displayList.length);
    const grid = $('#places-grid');
    if (!displayList.length) {
      grid.innerHTML = `<div class="panel-card" style="grid-column:1 / -1;text-align:center;padding:28px"><p class="muted">No verified spaces uploaded for this faith yet. Add one with exact Latitude & Longitude inside <em>Admin → Places</em>.</p></div>`;
      return;
    }

    const fallbackNotice = usedFallback
      ? `<div class="lock-note" style="grid-column:1 / -1;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <span>No spaces uploaded within <strong>${radiusKm} km</strong> of <strong>${esc(state.location.label || 'your location')}</strong> yet — showing the <strong>nearest registered spaces</strong> automatically (closest is <strong>${displayList[0]._dist.toFixed(1)} km</strong> away).</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-show-all-inline">Show All</button>
        </div>`
      : '';

    const pinIcon = window.L ? L.divIcon({ className: 'fc-map-pin-wrap', html: '<div class="fc-map-pin"></div>', iconSize: [24, 28], iconAnchor: [12, 26], popupAnchor: [0, -24] }) : null;
    const bounds = [];
    grid.innerHTML = fallbackNotice + displayList.map((p) => {
      const dist = p._dist;
      const gUrl = googleMapsUrl(p.lat, p.lng);
      if (state.map) {
        bounds.push([p.lat, p.lng]);
        state.markers.push(
          L.marker([p.lat, p.lng], pinIcon ? { icon: pinIcon } : undefined)
            .addTo(state.map)
            .bindPopup(`
              <div style="min-width:190px">
                <strong style="font-size:0.95rem">${esc(p.name)}</strong>
                <div style="font-size:0.78rem;color:#5c5f68;margin:2px 0">${esc(p.event_name)} · ${esc(p.event_time)}</div>${(() => { const st = getPlaceOpenStatus(p); return st.hasSlots ? `<div style="font-size:0.74rem;font-weight:700;color:${st.isOpen ? '#0f6f57' : '#be123c'};margin:2px 0">${esc(st.badge)}</div>` : ''; })()}
                <div style="font-size:0.78rem;font-weight:700;color:#b03818">${dist.toFixed(1)} km from you</div>
                <a href="${gUrl}" target="_blank" rel="noopener" class="map-dir-btn" style="width:100%">Navigate in Google Maps &rarr;</a>
              </div>
            `)
        );
      }
      return `
        <article class="card">
          <div class="card-media">
            <img src="${esc(p.image)}" alt="${esc(p.name)}">
            <span class="card-badge">${dist.toFixed(1)} km away</span>
          </div>
          <div class="card-body">
            <h3>${esc(p.name)}</h3>
            <div class="muted rich-copy" style="font-family:'${esc(p.desc_font || 'Plus Jakarta Sans')}', 'Noto Sans Devanagari', sans-serif">${richHtml(p.desc)}</div>
            <div class="tag-row">
              <span class="tag">${esc(p.guide_name)}</span>
              ${p.address ? `<span class="tag">${esc(p.address)}</span>` : ''}
            </div>
            <div class="countdown-box">
              <span>${esc(p.event_name)} (${esc(p.event_time)})</span>
              <span class="countdown-time" data-place-id="${p.id}">${timeLeft(p.event_time, p.duration_min)}</span>
            </div>
            ${openStatusHtml(p)}
            <div class="card-actions">
              <a href="${gUrl}" target="_blank" rel="noopener" class="btn btn-secondary">Directions</a>
              <button class="btn btn-primary" data-feature="feature_coupons" data-checkin="${p.id}">${esc(t.checkinBtn)}</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
    if ($('#btn-show-all-inline')) $('#btn-show-all-inline').onclick = () => { state.placeRadiusKm = 0; renderPlaces(); };
    if (state.map && bounds.length) {
      try {
        const allPts = [...bounds];
        if (allPts.length === 1) {
          state.map.setView(allPts[0], 13);
        } else {
          state.map.fitBounds(L.latLngBounds(allPts).pad(0.22), { maxZoom: 14 });
        }
      } catch {}
    }

    applyFeatureFlags(state.features);
    $$('[data-checkin]', grid).forEach((btn) => { btn.onclick = () => handleCheckin(Number(btn.dataset.checkin)); });
  }

  async function handleCheckin(placeId, demoOverride = false) {
    try {
      const res = await api(`/api/places/${placeId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ lat: state.location.lat, lng: state.location.lng, demoOverride }),
      });
      toast(res.message, res.won ? 'success' : 'info');
      const cp = await api('/api/coupons/mine');
      state.myCoupons = cp.coupons || [];
      $('#coupons-count').textContent = String(state.myCoupons.filter((c) => !c.used).length);
      renderAccount();
    } catch (err) {
      if (err.data && err.data.requiresOverride && !demoOverride) {
        if (confirm(`${err.message}\n\nContinue with Demo Check-in?`)) return handleCheckin(placeId, true);
        return;
      }
      toast(err.message, 'error');
    }
  }

  // ============================================================
  // CLERGY / PANDIT JI DIRECTORY + RATINGS
  // ============================================================
  function renderClergy() {
    const t = getFaithText();
    const q = state.clergySearch.trim().toLowerCase();
    const list = state.data.clergy.filter((c) => !q || (c.name + ' ' + c.title + ' ' + c.specialties + ' ' + c.bio).toLowerCase().includes(q));
    const grid = $('#clergy-grid');
    if (!list.length) {
      grid.innerHTML = '<div class="panel-card"><p class="muted">No matching profiles found.</p></div>';
      return;
    }
    grid.innerHTML = list.map((c) => {
      const dist = haversineKm(state.location.lat, state.location.lng, c.lat, c.lng);
      const ok = dist <= Number(c.radius_km || 15);
      const avg = c.rating_count ? Number(c.rating_avg).toFixed(1) : 'New';
      return `
        <article class="card">
          <div class="card-body">
            <div class="profile-head">
              <img class="avatar" src="${esc(c.photo || '/assets/admin_master.jpg')}" alt="${esc(c.name)}">
              <div>
                <h3>${esc(c.name)}</h3>
                <p class="muted">${esc(c.title)} · ${c.exp_years} yrs exp</p>
                <div class="tag-row" style="margin-top:6px">
                  <span class="rating-pill">&#9733; ${avg} (${c.rating_count})</span>
                  ${c.verified ? '<span class="tag green">Verified</span>' : ''}
                  <span class="tag ${ok ? 'accent' : 'red'}">${dist.toFixed(1)} km</span>
                </div>
              </div>
            </div>
            <div class="muted rich-copy">${richHtml(c.bio)}</div>
            <div class="tag-row">${(c.specialties_list || []).map((s) => `<span class="tag accent">${esc(s)}</span>`).join('')}</div>
            <p class="muted" style="font-size:0.8rem">Languages: ${esc(c.languages)} · Radius: ${c.radius_km} km</p>
            <div class="card-actions">
              <button class="btn btn-primary" ${ok ? '' : 'disabled'} data-book-clergy="${c.id}">${esc(t.bookBtn)}</button>
              <button class="btn btn-outline btn-sm" data-view-reviews="${c.id}">Reviews</button>
              <button class="btn btn-secondary btn-sm" data-rate-clergy="${c.id}">Rate</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
    $$('[data-book-clergy]', grid).forEach((b) => (b.onclick = () => openBookingModal(Number(b.dataset.bookClergy))));
    $$('[data-view-reviews]', grid).forEach((b) => (b.onclick = () => openReviewsModal(Number(b.dataset.viewReviews))));
    $$('[data-rate-clergy]', grid).forEach((b) => (b.onclick = () => openRateModal(Number(b.dataset.rateClergy))));
  }

  function openBookingModal(clergyId = null, serviceId = null) {
    const clergyOpts = state.data.clergy.map((c) => `<option value="${c.id}" ${c.id === clergyId ? 'selected' : ''}>${esc(c.name)} (${c.exp_years} yrs · &#9733;${c.rating_avg || 'New'})</option>`).join('');
    const svcOpts = state.data.services.map((s) => `<option value="${s.id}" ${s.id === serviceId ? 'selected' : ''}>${esc(s.name)} — ₹${s.est_price}</option>`).join('');
    const defaultDate = new Date(Date.now() + 864e5 * 2).toISOString().slice(0, 10);
    showModal(`
      <h2>Book Verified Guide</h2>
      <p class="muted" style="margin-bottom:14px">Reserve a live slot and leave a star rating after completion.</p>
      <form id="booking-form" class="form-grid">
        <label class="full">Select Guide / Pandit Ji <select name="clergy_id" required>${clergyOpts}</select></label>
        <label class="full">Ceremony / Service <select name="service_id">${svcOpts}<option value="">Custom Ceremony</option></select></label>
        <label>Date <input type="date" name="booking_date" value="${defaultDate}" required></label>
        <label>Preferred Time <input type="time" name="booking_time" value="10:00" required></label>
        <label class="full">Full Address <input type="text" name="address" placeholder="House no., locality, city" required></label>
        <label class="full">Special Notes <textarea name="notes"></textarea></label>
        <button type="submit" class="btn btn-primary full">Confirm Live Booking</button>
      </form>
    `);
    $('#booking-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({
            religion: state.faith, clergy_id: Number(fd.get('clergy_id')),
            service_id: fd.get('service_id') ? Number(fd.get('service_id')) : null,
            booking_date: fd.get('booking_date'), booking_time: fd.get('booking_time'),
            address: fd.get('address'), notes: fd.get('notes'),
          }),
        });
        closeModal();
        toast('Booking confirmed!', 'success');
        const bk = await api('/api/bookings/mine');
        state.myBookings = bk.bookings || [];
        renderAccount();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  async function openReviewsModal(clergyId) {
    const c = state.data.clergy.find((x) => x.id === clergyId);
    if (!c) return;
    const { reviews } = await api(`/api/clergy/${clergyId}/reviews`);
    showModal(`
      <h2>Reviews for ${esc(c.name)}</h2>
      <p class="muted" style="margin-bottom:14px">Average &#9733; ${c.rating_avg || 'New'} (${reviews.length} reviews)</p>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${reviews.length ? reviews.map((r) => `
          <div style="border-top:1px solid var(--line);padding-top:10px">
            <div style="display:flex;justify-content:space-between"><strong>${esc(r.user_name)}</strong><span class="rating-pill">&#9733; ${r.rating}</span></div>
            ${r.service_name ? `<div class="muted" style="font-size:0.78rem">${esc(r.service_name)}</div>` : ''}
            <p style="margin-top:4px;font-size:0.9rem">${esc(r.comment || 'Rated without comment.')}</p>
          </div>
        `).join('') : '<p class="muted">No reviews yet.</p>'}
      </div>
      <div style="margin-top:16px"><button class="btn btn-primary" id="modal-btn-rate-now">Leave a Rating</button></div>
    `);
    $('#modal-btn-rate-now').onclick = () => openRateModal(clergyId);
  }

  function openRateModal(clergyId, bookingId = null, serviceName = '') {
    const c = state.data.clergy.find((x) => x.id === clergyId);
    let picked = 5;
    showModal(`
      <h2>Rate ${esc(c ? c.name : 'Pandit Ji')}</h2>
      <form id="rate-form" class="form-grid" style="margin-top:12px">
        <div class="full"><div class="star-picker">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-btn active" data-star="${n}">&#9733;</button>`).join('')}</div></div>
        <label class="full">Ceremony <input name="service_name" value="${esc(serviceName)}" placeholder="e.g. Satyanarayan Puja"></label>
        <label class="full">Comment <textarea name="comment" placeholder="Share your experience..."></textarea></label>
        <button type="submit" class="btn btn-primary full">Submit Rating</button>
      </form>
    `);
    $$('.star-btn').forEach((btn) => {
      btn.onclick = () => {
        picked = Number(btn.dataset.star);
        $$('.star-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.star) <= picked));
      };
    });
    $('#rate-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(`/api/clergy/${clergyId}/reviews`, {
          method: 'POST',
          body: JSON.stringify({ rating: picked, comment: fd.get('comment'), service_name: fd.get('service_name'), booking_id: bookingId }),
        });
        closeModal();
        toast('Thank you for your rating!', 'success');
        await loadAllData();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  // ============================================================
  // FLIPKART-STYLE E-COMMERCE STORE + DYNAMIC PAYMENT GATEWAYS
  // ============================================================
  function getActiveVariant(prod) {
    return prod.variants.find((v) => v.id === state.selectedVariants[prod.id]) || prod.variants[0];
  }

  function renderStore() {
    const cats = ['All', ...new Set(state.data.essentials.map((p) => p.category || 'Essentials'))];
    $('#store-categories').innerHTML = cats.map((c) => `<button class="filter-chip ${state.storeCategory === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    $$('[data-cat]', $('#store-categories')).forEach((b) => (b.onclick = () => { state.storeCategory = b.dataset.cat; renderStore(); }));

    const q = state.storeSearch.trim().toLowerCase();
    const list = state.data.essentials.filter((p) => {
      if (state.storeCategory !== 'All' && (p.category || 'Essentials') !== state.storeCategory) return false;
      return !q || (p.name + ' ' + p.desc + ' ' + p.category + ' ' + p.highlights).toLowerCase().includes(q);
    });
    const grid = $('#store-grid');
    if (!list.length) {
      grid.innerHTML = '<div class="panel-card"><p class="muted">No products found.</p></div>';
      return;
    }
    grid.innerHTML = list.map((p) => {
      const v = getActiveVariant(p);
      const offPct = v.mrp > v.price ? Math.round(((v.mrp - v.price) / v.mrp) * 100) : 0;
      return `
        <article class="card">
          <div class="card-media" style="cursor:pointer" data-detail-prod="${p.id}">
            <img src="${esc(p.image || '/assets/essentials.jpg')}" alt="${esc(p.name)}">
            <span class="card-badge">${esc(p.category || 'Essentials')}</span>
            ${offPct > 0 ? `<span class="discount-badge">${offPct}% OFF</span>` : ''}
          </div>
          <div class="card-body">
            <div style="display:flex;justify-content:space-between;gap:8px">
              <h3 style="cursor:pointer" data-detail-prod="${p.id}">${esc(p.name)}</h3>
              <span class="rating-pill">&#9733; ${Number(p.rating_avg || 4.6).toFixed(1)}</span>
            </div>
            <div class="muted rich-copy" style="font-size:0.84rem">${richHtml(p.desc)}</div>
            <div class="variant-group">
              ${p.variants.map((vr) => `<button type="button" class="variant-pill ${vr.id === v.id ? 'active' : ''}" data-pick-variant="${p.id}|${esc(vr.id)}">${esc(vr.quality)}</button>`).join('')}
            </div>
            <div class="price-row">
              <span class="price-now">₹${v.price}</span>
              ${v.mrp > v.price ? `<span class="price-mrp">₹${v.mrp}</span>` : ''}
              ${offPct > 0 ? `<span class="price-off">${offPct}% off</span>` : ''}
              <span class="muted" style="font-size:0.78rem">· ${esc(v.label)}</span>
            </div>
            <div class="card-actions">
              <button class="btn btn-secondary" data-add-cart="${p.id}">Add to Cart</button>
              <button class="btn btn-primary" data-buy-now="${p.id}">Buy Now</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    $$('[data-pick-variant]', grid).forEach((b) => {
      b.onclick = () => { const [pid, vid] = b.dataset.pickVariant.split('|'); state.selectedVariants[Number(pid)] = vid; renderStore(); };
    });
    $$('[data-add-cart]', grid).forEach((b) => (b.onclick = () => addToCart(Number(b.dataset.addCart), false)));
    $$('[data-buy-now]', grid).forEach((b) => (b.onclick = () => addToCart(Number(b.dataset.buyNow), true)));
    $$('[data-detail-prod]', grid).forEach((b) => (b.onclick = () => openProductModal(Number(b.dataset.detailProd))));
  }

  function openProductModal(prodId) {
    const p = state.data.essentials.find((x) => x.id === prodId);
    if (!p) return;
    const v = getActiveVariant(p);
    const highlights = (p.highlights || '').split('|').map((h) => h.trim()).filter(Boolean);
    showModal(`
      <img src="${esc(p.image || '/assets/essentials.jpg')}" style="width:100%;height:220px;object-fit:cover;border-radius:14px;margin-bottom:14px">
      <h2>${esc(p.name)}</h2>
      <div class="muted rich-copy" style="margin:6px 0 12px">${richHtml(p.desc)}</div>
      <div class="price-row" style="margin-bottom:12px"><span class="price-now">₹${v.price}</span>${v.mrp > v.price ? `<span class="price-mrp">₹${v.mrp}</span>` : ''}<span class="muted">${esc(v.quality)} · ${esc(v.label)}</span></div>
      ${highlights.length ? `<ul style="padding-left:18px;font-size:0.88rem;color:var(--ink-muted);margin-bottom:14px">${highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      <div style="display:flex;gap:10px"><button class="btn btn-secondary" style="flex:1" id="pm-add">Add to Cart</button><button class="btn btn-primary" style="flex:1" id="pm-buy">Buy Now</button></div>
    `);
    $('#pm-add').onclick = () => { addToCart(p.id, false); closeModal(); };
    $('#pm-buy').onclick = () => { closeModal(); addToCart(p.id, true); };
  }

  function addToCart(prodId, buyNow = false) {
    const prod = state.data.essentials.find((p) => p.id === prodId);
    if (!prod) return;
    const v = getActiveVariant(prod);
    const existing = state.cart.find((i) => i.id === prod.id && i.variant_id === v.id);
    if (existing) existing.qty = Math.min(20, existing.qty + 1);
    else state.cart.push({ id: prod.id, name: prod.name, variant_id: v.id, quality: v.quality, label: v.label, price: Number(v.price), qty: 1 });
    saveCart();
    if (buyNow) openDrawer();
    else toast(`Added ${prod.name} (${v.quality}) to cart`, 'success');
  }

  function renderPaymentDropdown() {
    const sel = $('#cart-payment');
    if (!sel) return;
    const methods = state.paymentMethods.length
      ? state.paymentMethods
      : [{ provider: 'cod', label: 'Cash on Delivery (COD)', instructions: 'Pay in cash on delivery.' }];
    sel.innerHTML = methods.map((m) => `<option value="${esc(m.provider)}">${esc(m.label)}</option>`).join('');
    sel.onchange = renderPaymentDetailsBox;
    renderPaymentDetailsBox();
  }

  function renderPaymentDetailsBox() {
    const box = $('#cart-payment-details');
    const sel = $('#cart-payment');
    if (!box || !sel) return;
    const m = state.paymentMethods.find((x) => x.provider === sel.value);
    if (!m) { box.classList.add('hidden'); return; }
    let extra = '';
    if (m.qr_image) extra += `<img src="${esc(m.qr_image)}" class="payment-qr-img" alt="Payment QR Code">`;
    if (m.upi_id) extra += `<div><strong>UPI ID:</strong> <code>${esc(m.upi_id)}</code></div>`;
    if (m.public_key) extra += `<div><strong>Gateway ID:</strong> <code>${esc(m.public_key)}</code> (${esc(m.mode)})</div>`;
    if (m.payment_link) extra += `<div style="margin-top:6px"><a href="${esc(m.payment_link)}" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">Open Payment Link</a></div>`;
    box.innerHTML = `<div>${esc(m.instructions)}</div>${extra}`;
    box.classList.remove('hidden');
  }

  function renderCart() {
    const body = $('#cart-items');
    if (!state.cart.length) {
      body.innerHTML = '<p class="muted">Your cart is empty.</p>';
    } else {
      body.innerHTML = state.cart.map((item, idx) => `
        <div class="cart-row">
          <div>
            <strong>${esc(item.name)}</strong>
            <div class="muted" style="font-size:0.8rem">${esc(item.quality)} · ${esc(item.label)}</div>
            <div style="font-weight:700;margin-top:4px">₹${item.price} × ${item.qty} = ₹${item.price * item.qty}</div>
          </div>
          <div class="qty-control">
            <button data-qty-dec="${idx}">-</button><span>${item.qty}</span><button data-qty-inc="${idx}">+</button>
          </div>
        </div>
      `).join('');
      $$('[data-qty-dec]', body).forEach((b) => (b.onclick = () => {
        const i = Number(b.dataset.qtyDec); state.cart[i].qty -= 1; if (state.cart[i].qty <= 0) state.cart.splice(i, 1); saveCart(); renderCart();
      }));
      $$('[data-qty-inc]', body).forEach((b) => (b.onclick = () => {
        const i = Number(b.dataset.qtyInc); state.cart[i].qty = Math.min(20, state.cart[i].qty + 1); saveCart(); renderCart();
      }));
    }
    const activeCoupons = state.myCoupons.filter((c) => !c.used);
    const activePromos = (state.myPromoCodes || []).map((p) => ({ code: p.code, pct: p.pct, promo: true }));
    const chips = [...activeCoupons.slice(0, 3), ...activePromos.slice(0, 2)];
    $('#cart-quick-coupons').innerHTML = chips.map((c) => `<button type="button" class="chip-btn" data-use-coupon="${esc(c.code)}">${esc(c.code)} (${c.pct}% off${c.promo ? ' · Promo' : ''})</button>`).join('');
    $$('[data-use-coupon]').forEach((b) => (b.onclick = () => { $('#cart-coupon-input').value = b.dataset.useCoupon; applyCartCoupon(); }));
    const subtotal = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    const discount = state.appliedCoupon ? Math.round((subtotal * state.appliedCoupon.pct) / 100) : 0;
    $('#cart-summary').innerHTML = `
      <div class="summary-line"><span>Subtotal</span><span>₹${subtotal}</span></div>
      ${discount > 0 ? `<div class="summary-line" style="color:var(--success)"><span>Coupon (${esc(state.appliedCoupon.code)})</span><span>-₹${discount}</span></div>` : ''}
      <div class="summary-line total"><span>Total Payable</span><span>₹${Math.max(0, subtotal - discount)}</span></div>
    `;
    renderPaymentDetailsBox();
  }

  function applyCartCoupon() {
    const code = $('#cart-coupon-input').value.trim().toUpperCase();
    if (!code) { state.appliedCoupon = null; return renderCart(); }
    const foundPersonal = state.myCoupons.find((c) => c.code.toUpperCase() === code && !c.used);
    const foundPromo = (state.myPromoCodes || []).find((p) => p.code.toUpperCase() === code);
    const found = foundPersonal || foundPromo;
    if (!found) {
      state.appliedCoupon = null;
      toast('Coupon or promo code invalid or already used.', 'error');
    } else if (found.min_order && state.cart.reduce((s, i) => s + i.price * i.qty, 0) < Number(found.min_order)) {
      state.appliedCoupon = null;
      toast(`Minimum order ₹${found.min_order} required for ${found.code}.`, 'error');
    } else {
      state.appliedCoupon = found;
      toast(`${found.code} applied (${found.pct}% off)!`, 'success');
    }
    renderCart();
  }

  async function checkoutCart() {
    if (!state.cart.length) return toast('Add at least one item.', 'error');
    const address = $('#cart-address').value.trim();
    if (!address) return toast('Enter delivery address.', 'error');
    try {
      await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          religion: state.faith,
          items: state.cart.map((i) => ({ id: i.id, variant_id: i.variant_id, qty: i.qty })),
          address,
          coupon_code: state.appliedCoupon ? state.appliedCoupon.code : '',
          payment_mode: $('#cart-payment').value,
        }),
      });
      state.cart = []; state.appliedCoupon = null; $('#cart-coupon-input').value = '';
      saveCart(); closeDrawer();
      toast('Order placed successfully!', 'success');
      await loadAllData(); switchTab('account');
    } catch (err) { toast(err.message, 'error'); }
  }

  // ============================================================
  // COMMUNITY FEED (Toggleable ON/OFF)
  // ============================================================
  function renderCommunity() {
    const q = state.communitySearch.trim().toLowerCase();
    const list = (state.data.community || []).filter((p) => !q || (p.title + ' ' + p.body + ' ' + p.author_name + ' ' + p.tag).toLowerCase().includes(q));
    const grid = $('#community-grid');
    if (!list.length) {
      grid.innerHTML = '<div class="panel-card"><p class="muted">No community posts yet. Share an announcement or reflection!</p></div>';
      return;
    }
    const isAdmin = state.user && ['master_admin', 'sub_admin'].includes(state.user.role);
    grid.innerHTML = list.map((p) => `
      <article class="card">
        <div class="card-body">
          <div class="tag-row">
            <span class="tag accent">${esc(p.tag)}</span>
            <span class="tag">${esc(p.author_name)}</span>
          </div>
          <h3>${esc(p.title)}</h3>
          <p class="muted">${esc(p.body)}</p>
          <div class="card-actions">
            <button class="btn btn-secondary btn-sm" data-like-post="${p.id}">Appreciate (${p.likes})</button>
            ${(isAdmin || (state.user && p.user_id === state.user.id)) ? `<button class="btn btn-danger btn-sm" data-del-post="${p.id}">Delete</button>` : ''}
          </div>
        </div>
      </article>
    `).join('');
    $$('[data-like-post]', grid).forEach((b) => (b.onclick = async () => {
      try {
        await api(`/api/community/${b.dataset.likePost}/like`, { method: 'POST' });
        const r = await api(`/api/community?religion=${encodeURIComponent(state.faith)}`);
        state.data.community = r.posts || [];
        renderCommunity();
      } catch (err) { toast(err.message, 'error'); }
    }));
    $$('[data-del-post]', grid).forEach((b) => (b.onclick = async () => {
      await api(`/api/community/${b.dataset.delPost}`, { method: 'DELETE' });
      const r = await api(`/api/community?religion=${encodeURIComponent(state.faith)}`);
      state.data.community = r.posts || [];
      renderCommunity();
    }));
  }

  function openNewPostModal() {
    showModal(`
      <h2>Share with Your Community</h2>
      <form id="post-form" class="form-grid" style="margin-top:12px">
        <label class="full">Headline <input name="title" placeholder="e.g. Weekend Seva Gathering" required></label>
        <label class="full">Tag
          <select name="tag"><option>Announcement</option><option>Festival</option><option>Seva</option><option>Gathering</option><option>Reflection</option></select>
        </label>
        <label class="full">Message <textarea name="body" placeholder="Write your update..." required></textarea></label>
        <button type="submit" class="btn btn-primary full">Publish Post</button>
      </form>
    `);
    $('#post-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/community', {
          method: 'POST',
          body: JSON.stringify({ religion: state.faith, title: fd.get('title'), tag: fd.get('tag'), body: fd.get('body') }),
        });
        closeModal();
        toast('Post published!', 'success');
        const r = await api(`/api/community?religion=${encodeURIComponent(state.faith)}`);
        state.data.community = r.posts || [];
        renderCommunity();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  // ============================================================
  // SERVICES, ACCOUNT & TEAM
  // ============================================================
  function renderServices() {
    const grid = $('#services-grid');
    grid.innerHTML = state.data.services.map((s) => `
      <article class="card">
        <div class="card-body">
          <div class="tag-row"><span class="tag accent">${esc(s.duration_label)}</span><span class="tag green">Est. ₹${s.est_price}</span></div>
          <h3>${esc(s.name)}</h3>
          <p class="muted">${esc(s.desc)}</p>
          <p style="font-size:0.84rem"><strong>Includes:</strong> ${esc(s.items)}</p>
          <div class="card-actions"><button class="btn btn-primary" data-book-service="${s.id}">Book Package</button></div>
        </div>
      </article>
    `).join('');
    $$('[data-book-service]', grid).forEach((b) => (b.onclick = () => openBookingModal(null, Number(b.dataset.bookService))));
  }

  const ORDER_STEPS = ['placed', 'packed', 'shipped', 'delivered'];
  const ORDER_STEP_LABELS = { placed: 'Placed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
  function orderStatusClass(st) {
    if (st === 'delivered') return 'green';
    if (st === 'cancelled') return 'red';
    return 'accent';
  }

  function openTrackOrderModal(order) {
    const isCancelled = order.status === 'cancelled';
    const curIdx = ORDER_STEPS.indexOf(order.status);
    const timeline = Array.isArray(order.timeline) && order.timeline.length ? order.timeline : [{ status: order.status, note: 'Order recorded.', at: order.created_at }];
    openModal(`
      <div class="modal-head">
        <h3>Track Order #${order.id}</h3>
        <button class="modal-close" data-close>×</button>
      </div>
      <div class="track-summary-box">
        <div>
          <span class="muted" style="font-size:0.78rem">Tracking ID</span>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <strong style="font-family:monospace;font-size:1.02rem">${esc(order.tracking_id || ('FC-' + order.id))}</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-track">Copy</button>
          </div>
        </div>
        <span class="tag ${orderStatusClass(order.status)}">${esc(ORDER_STEP_LABELS[order.status] || order.status)}</span>
      </div>
      <div class="track-meta-grid">
        <div><span class="muted">Courier</span><strong>${esc(order.courier || 'Assigning partner')}</strong></div>
        <div><span class="muted">Est. Delivery</span><strong>${esc(order.est_delivery || '3–5 business days')}</strong></div>
        <div><span class="muted">Payment</span><strong>${esc(order.payment_mode)} · ₹${order.total}</strong></div>
        <div><span class="muted">Last Updated (IST)</span><strong>${esc(formatIST(order.updated_at || order.created_at))}</strong></div>
      </div>
      ${isCancelled ? `<div class="lock-note" style="margin:12px 0;border-color:rgba(190,18,60,0.35);background:#fff1f2;color:#9f1239"><strong>Order Cancelled</strong>${order.cancel_reason ? ` — ${esc(order.cancel_reason)}` : ''}</div>` : `
        <div class="order-steps" style="margin:14px 0">
          ${ORDER_STEPS.map((st, idx) => `
            <div class="order-step ${idx <= curIdx ? 'done' : ''} ${idx === curIdx ? 'current' : ''}">
              <span class="order-step-dot">${idx <= curIdx ? '✓' : idx + 1}</span>
              <small>${ORDER_STEP_LABELS[st]}</small>
            </div>
          `).join('')}
        </div>
      `}
      <div style="margin-top:12px">
        <strong style="font-size:0.9rem">Live Status Timeline (India Time)</strong>
        <div class="track-timeline">
          ${timeline.slice().reverse().map((ev) => `
            <div class="track-ev ${ev.status === 'cancelled' ? 'cancelled' : ''}">
              <div class="track-ev-dot"></div>
              <div>
                <strong>${esc(ORDER_STEP_LABELS[ev.status] || ev.status)}</strong>
                <div class="muted" style="font-size:0.82rem">${esc(ev.note || '')}</div>
                <small class="muted">${esc(formatIST(ev.at))}${ev.actor ? ` · ${esc(ev.actor)}` : ''}</small>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
      <div style="margin-top:12px;font-size:0.84rem" class="muted">
        <strong>Items:</strong> ${(order.items || []).map((i) => `${esc(i.name)} (${esc(i.quality)}) ×${i.qty}`).join(', ')}<br>
        <strong>Address:</strong> ${esc(order.address || '—')}
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
        ${order.can_cancel ? `<button class="btn btn-danger btn-sm" id="btn-modal-cancel-ord">Cancel This Order</button>` : ''}
        <button class="btn btn-secondary btn-sm" data-close>Close</button>
      </div>
    `);
    $('#btn-copy-track')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(order.tracking_id || `FC-${order.id}`).then(() => toast('Tracking ID copied!', 'success')).catch(() => {});
    });
    $('#btn-modal-cancel-ord')?.addEventListener('click', () => openCancelOrderModal(order));
  }

  function openCancelOrderModal(order) {
    openModal(`
      <div class="modal-head">
        <h3>Cancel Order #${order.id}?</h3>
        <button class="modal-close" data-close>×</button>
      </div>
      <p class="muted" style="margin-bottom:10px">Order #${order.id} (₹${order.total}) will be marked cancelled immediately. You can select or type a reason below.</p>
      <label>Reason (optional)
        <select id="cancel-reason-pick">
          <option value="Ordered by mistake">Ordered by mistake</option>
          <option value="Changed mind / not needed">Changed mind / not needed</option>
          <option value="Delivery taking too long">Delivery taking too long</option>
          <option value="Found a better price">Found a better price</option>
          <option value="Wrong address / phone number">Wrong address / phone number</option>
          <option value="other">Other reason</option>
        </select>
      </label>
      <label id="cancel-reason-other-wrap" class="hidden" style="margin-top:8px">Custom Reason
        <input type="text" id="cancel-reason-other" maxlength="200" placeholder="Enter reason...">
      </label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
        <button class="btn btn-secondary btn-sm" data-close>Keep Order</button>
        <button class="btn btn-danger btn-sm" id="btn-confirm-cancel-ord">Confirm Cancellation</button>
      </div>
    `);
    $('#cancel-reason-pick').onchange = (e) => {
      $('#cancel-reason-other-wrap').classList.toggle('hidden', e.target.value !== 'other');
    };
    $('#btn-confirm-cancel-ord').onclick = async () => {
      const sel = $('#cancel-reason-pick').value;
      const reason = sel === 'other' ? ($('#cancel-reason-other').value.trim() || 'Cancelled by customer') : sel;
      try {
        await api(`/api/orders/${order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
        closeModal();
        const res = await api('/api/orders/mine');
        state.myOrders = res.orders || [];
        renderAccount();
        toast(`Order #${order.id} cancelled.`, 'success');
      } catch (err) {
        toast(err.message || 'Could not cancel order.', 'error');
      }
    };
  }

  function openRescheduleBookingModal(bk) {
    openModal(`
      <div class="modal-head">
        <h3>Reschedule Booking #${bk.id}</h3>
        <button class="modal-close" data-close>×</button>
      </div>
      <p class="muted" style="margin-bottom:10px">${esc(bk.service_name)} · ${esc(bk.clergy_name)}</p>
      <label>New Date <input type="date" id="resched-date" value="${esc(bk.booking_date)}" required></label>
      <label style="margin-top:8px">New Time <input type="time" id="resched-time" value="${esc(bk.booking_time)}" required></label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
        <button class="btn btn-secondary btn-sm" data-close>Close</button>
        <button class="btn btn-primary btn-sm" id="btn-save-resched">Save New Slot</button>
      </div>
    `);
    $('#btn-save-resched').onclick = async () => {
      const booking_date = $('#resched-date').value;
      const booking_time = $('#resched-time').value;
      try {
        await api(`/api/bookings/${bk.id}/reschedule`, { method: 'PATCH', body: JSON.stringify({ booking_date, booking_time }) });
        closeModal();
        const res = await api('/api/bookings/mine');
        state.myBookings = res.bookings || [];
        renderAccount();
        toast(`Booking #${bk.id} rescheduled!`, 'success');
      } catch (err) {
        toast(err.message || 'Reschedule failed.', 'error');
      }
    };
  }

  function renderAccount() {
    $('#my-bookings-list').innerHTML = state.myBookings.length ? state.myBookings.map((b) => `
      <div class="list-item order-card">
        <div style="flex:1;min-width:200px">
          <strong>${esc(b.service_name)}</strong>
          <div class="muted">${esc(b.clergy_name)} · ${esc(b.booking_date)} at ${esc(b.booking_time)}</div>
          <div class="muted" style="font-size:0.75rem;margin-top:2px">Booked: ${esc(formatIST(b.created_at))}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
          <span class="tag ${b.status === 'completed' ? 'green' : (b.status === 'cancelled' ? 'red' : 'accent')}">${esc(b.status)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
            ${['pending', 'confirmed'].includes(b.status) ? `<button class="btn btn-secondary btn-sm" data-resched-bk="${b.id}">Reschedule</button><button class="btn btn-danger btn-sm" data-cancel-bk="${b.id}">Cancel</button>` : ''}
            ${b.clergy_id && !b.reviewed && b.status !== 'cancelled' ? `<button class="btn btn-secondary btn-sm" data-rate-booking="${b.id}|${b.clergy_id}|${esc(b.service_name)}">Rate Now</button>` : ''}
          </div>
        </div>
      </div>
    `).join('') : '<p class="muted">No ceremony bookings yet.</p>';
    $$('[data-rate-booking]').forEach((btn) => (btn.onclick = () => {
      const [bkId, cId, sName] = btn.dataset.rateBooking.split('|');
      openRateModal(Number(cId), Number(bkId), sName);
    }));
    $$('[data-resched-bk]').forEach((btn) => (btn.onclick = () => {
      const bk = state.myBookings.find((x) => Number(x.id) === Number(btn.dataset.reschedBk));
      if (bk) openRescheduleBookingModal(bk);
    }));
    $$('[data-cancel-bk]').forEach((btn) => (btn.onclick = async () => {
      const id = Number(btn.dataset.cancelBk);
      if (!confirm(`Cancel booking #${id}?`)) return;
      try {
        await api(`/api/bookings/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'Cancelled by customer' }) });
        const res = await api('/api/bookings/mine');
        state.myBookings = res.bookings || [];
        renderAccount();
        toast(`Booking #${id} cancelled.`, 'success');
      } catch (err) {
        toast(err.message || 'Could not cancel booking.', 'error');
      }
    }));

    $('#my-orders-list').innerHTML = state.myOrders.length ? state.myOrders.map((o) => {
      const curIdx = ORDER_STEPS.indexOf(o.status);
      const isCancelled = o.status === 'cancelled';
      return `
      <div class="order-card">
        <div class="order-card-head">
          <div>
            <strong>Order #${o.id} · ₹${o.total}</strong>
            <span class="track-chip">${esc(o.tracking_id || ('FC-' + o.id))}</span>
            <div class="muted" style="font-size:0.82rem;margin-top:3px">${(o.items || []).map((i) => `${esc(i.name)} (${esc(i.quality)}) ×${i.qty}`).join(', ')} · ${esc(o.payment_mode)}</div>
            <div class="muted" style="font-size:0.75rem;margin-top:2px">Ordered: ${esc(formatIST(o.created_at))}${o.est_delivery && !isCancelled ? ` · Est. Delivery: ${esc(o.est_delivery)}` : ''}${o.courier ? ` · ${esc(o.courier)}` : ''}</div>
          </div>
          <span class="tag ${orderStatusClass(o.status)}">${esc(ORDER_STEP_LABELS[o.status] || o.status)}</span>
        </div>
        ${isCancelled ? `<div class="muted" style="font-size:0.8rem;color:var(--danger);margin-top:6px">Cancelled${o.cancel_reason ? `: ${esc(o.cancel_reason)}` : ''}</div>` : `
          <div class="order-steps">
            ${ORDER_STEPS.map((st, idx) => `
              <div class="order-step ${idx <= curIdx ? 'done' : ''} ${idx === curIdx ? 'current' : ''}">
                <span class="order-step-dot">${idx <= curIdx ? '✓' : idx + 1}</span>
                <small>${ORDER_STEP_LABELS[st]}</small>
              </div>
            `).join('')}
          </div>
        `}
        <div class="order-card-actions">
          <button class="btn btn-secondary btn-sm" data-track-ord="${o.id}">Track Order</button>
          ${o.can_cancel ? `<button class="btn btn-danger btn-sm" data-cancel-ord="${o.id}">Cancel Order</button>` : ''}
        </div>
      </div>`;
    }).join('') : '<p class="muted">No store orders yet.</p>';
    $$('[data-track-ord]').forEach((btn) => (btn.onclick = () => {
      const ord = state.myOrders.find((x) => Number(x.id) === Number(btn.dataset.trackOrd));
      if (ord) openTrackOrderModal(ord);
    }));
    $$('[data-cancel-ord]').forEach((btn) => (btn.onclick = () => {
      const ord = state.myOrders.find((x) => Number(x.id) === Number(btn.dataset.cancelOrd));
      if (ord) openCancelOrderModal(ord);
    }));

    $('#my-coupons-list').innerHTML = state.myCoupons.length ? state.myCoupons.map((c) => `
      <div class="coupon-card ${c.used ? 'used' : ''}">
        <div class="coupon-code">${esc(c.code)}</div>
        <div style="font-weight:700;margin:4px 0">${c.pct}% OFF · ${esc(c.place_name)}</div>
        <div class="muted" style="font-size:0.78rem">Expires ${esc(c.expires_at)} · ${c.used ? 'Used' : 'Active'}</div>
      </div>
    `).join('') : '<p class="muted">Check in at a nearby sacred space to unlock discount coupons.</p>';
  }

  function renderPublicTeam() {
    $('#public-team-grid').innerHTML = (state.data.team || []).map((a) => `
      <article class="card">
        <div class="card-body">
          <div class="profile-head">
            <img class="avatar lg" src="${esc(a.photo || '/assets/admin_master.jpg')}" alt="${esc(a.name)}">
            <div><h3>${esc(a.name)}</h3><span class="tag ${a.role === 'master_admin' ? 'accent' : 'green'}" style="margin-top:4px">${esc(a.role_title || a.role)}</span></div>
          </div>
          <div class="muted rich-copy">${richHtml(a.bio)}</div>
          <div style="font-size:0.84rem" class="rich-copy"><strong>Responsibilities:</strong> ${richHtml(a.responsibilities)}</div>
        </div>
      </article>
    `).join('');
  }

  // ============================================================
  // MULTI-LEVEL ADMIN PANEL (Live Customers, Flags, Payments, RBAC)
  // ============================================================
  async function loadAdminPanel() {
    if (!state.user || !['master_admin', 'sub_admin'].includes(state.user.role)) return;
    const isMaster = state.user.role === 'master_admin';
    $('#admin-role-badge').textContent = isMaster ? 'MASTER ADMIN · FULL AUTHORITY' : 'SUB-ADMIN · ASSIGNED ACCESS';
    $('#admin-role-banner').textContent = isMaster
      ? 'Full control: live customers, ON/OFF feature toggles, payment gateways & QR, granular sub-admin permissions, profiles & audit logs.'
      : 'Live customers directory & your assigned modules. Sub-admins CANNOT edit or delete other admins.';

    const calls = [
      api('/api/admin/overview'),
      api('/api/admin/customers'),
      api('/api/admin/features'),
      api('/api/admins'),
      api('/api/admin/essentials'),
      api('/api/admin/vendors'),
      api('/api/admin/coupon-rules'),
      api('/api/admin/promo-codes'),
      api('/api/admin/coupons'),
      api('/api/admin/clergy'),
      api('/api/admin/places'),
      api('/api/admin/bookings'),
      api('/api/admin/orders'),
      api('/api/audit-logs'),
      api('/api/page-config').catch(() => ({ pages: state.pageConfigs })),
      isMaster ? api('/api/admin/payments') : Promise.resolve({ methods: [] }),
    ];
    const [ov, cust, feat, admins, products, vendors, couponRules, promoCodes, issuedCoupons, clergy, places, bookings, orders, logs, pageRes, pay] = await Promise.all(calls);
    state.featureItems = feat.items || [];
    if (pageRes && pageRes.pages) state.pageConfigs = pageRes.pages;
    state.adminCache = {
      overview: ov.stats,
      db_status: ov.db_status || null,
      religion_counts: cust.religion_counts || {},
      customers: cust.customers || [],
      admins: admins.admins || [],
      payments: pay.methods || [],
      products: products.essentials || [],
      vendors: vendors.vendors || [],
      couponRules: couponRules.rules || [],
      promoCodes: promoCodes.promo_codes || [],
      issuedCoupons: issuedCoupons.coupons || [],
      clergy: clergy.clergy || [],
      places: places.places || [],
      bookings: bookings.bookings || [],
      orders: orders.orders || [],
      logs: logs.logs || [],
    };
    renderAdminTab();
  }

  function renderAdminTab() {
    $$('.admin-tab').forEach((b) => b.classList.toggle('active', b.dataset.adminTab === state.activeAdminTab));
    const root = $('#admin-content');
    const isMaster = state.user.role === 'master_admin';
    const perms = state.user.permissions || [];
    const can = (p) => isMaster || perms.includes('all') || perms.includes(p);

    if (state.activeAdminTab.startsWith('page_')) {
      return renderPageStudio(state.activeAdminTab.replace('page_', ''), root, isMaster || perms.includes('pages'));
    }

    if (state.activeAdminTab === 'overview') {
      const s = state.adminCache.overview || {};
      const rc = state.adminCache.religion_counts || {};
      root.innerHTML = `
        <div class="stats-row">
          <div class="stat-tile"><strong>${s.customers || 0}</strong><span>Live Customers</span></div>
          <div class="stat-tile"><strong>${s.places || 0}</strong><span>Sacred Places</span></div>
          <div class="stat-tile"><strong>${s.clergy || 0}</strong><span>Pandit Ji / Clergy</span></div>
          <div class="stat-tile"><strong>${s.essentials || 0}</strong><span>Store Products</span></div>
          <div class="stat-tile"><strong>${s.bookings || 0}</strong><span>Bookings</span></div>
          <div class="stat-tile"><strong>${s.orders || 0}</strong><span>Orders</span></div>
          <div class="stat-tile"><strong>${s.sub_admins || 0}</strong><span>Sub-Admins</span></div>
          <div class="stat-tile"><strong style="color:var(--danger)">${s.blocked_attempts || 0}</strong><span>Blocked Attempts</span></div>
        </div>
        <div class="panel-card">
          <h2>Customers by Tradition (Real-Time)</h2>
          <div class="tag-row" style="margin-top:8px">
            <span class="tag accent">Hindu: ${rc.hindu || 0}</span>
            <span class="tag green">Muslim: ${rc.muslim || 0}</span>
            <span class="tag">Sikh: ${rc.sikh || 0}</span>
            <span class="tag">Christian: ${rc.christian || 0}</span>
            <span class="tag red">Pending Faith: ${rc.pending || 0}</span>
          </div>
        </div>
      `;
      return;
    }

    if (state.activeAdminTab === 'customers') {
      const q = state.customerSearch.trim().toLowerCase();
      const filtered = state.adminCache.customers.filter((c) => {
        if (state.customerFilter !== 'all' && (c.religion || 'pending') !== state.customerFilter) return false;
        return !q || (c.name + ' ' + (c.phone || '') + ' ' + (c.email || '')).toLowerCase().includes(q);
      });
      const rc = state.adminCache.religion_counts || {};
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Customers & Leads Directory (${filtered.length})</h2>
            <p class="muted">Updates in real time via SSE whenever a customer verifies, sets faith, books, or orders.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="search" id="adm-cust-search" class="search-input" value="${esc(state.customerSearch)}" placeholder="Search name, phone, email...">
            <button class="btn btn-secondary btn-sm" id="btn-export-csv">Export CSV</button>
          </div>
        </div>
        <div class="filter-bar">
          ${[['all', 'All'], ['hindu', `Hindu (${rc.hindu || 0})`], ['muslim', `Muslim (${rc.muslim || 0})`], ['sikh', `Sikh (${rc.sikh || 0})`], ['christian', `Christian (${rc.christian || 0})`], ['pending', `Pending (${rc.pending || 0})`]].map(([k, lbl]) => `
            <button class="filter-chip ${state.customerFilter === k ? 'active' : ''}" data-cfilt="${k}">${lbl}</button>
          `).join('')}
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Status</th><th>Religion</th><th>Activity</th><th>Joined</th></tr></thead>
            <tbody>
              ${filtered.map((c) => `
                <tr class="${c.id === state.lastFlashCustomerId ? 'flash-row' : ''}">
                  <td><strong>${esc(c.name)}</strong></td>
                  <td>${esc(c.phone || '—')}</td>
                  <td>${esc(c.email || '—')}</td>
                  <td><span class="tag ${c.email_verified ? 'green' : 'red'}">${c.email_verified ? 'Verified ✓' : 'Pending Link'}</span></td>
                  <td><span class="tag accent">${esc(c.religion || 'Not chosen')}</span></td>
                  <td>${c.bookings_count} bk · ${c.orders_count} ord · ${c.coupons_count} cpn</td>
                  <td style="white-space:nowrap">${esc(c.created_at)}</td>
                </tr>
              `).join('') || '<tr><td colspan="7" class="muted">No customers match yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
      $('#adm-cust-search').oninput = (e) => {
        const pos = e.target.selectionStart || e.target.value.length;
        state.customerSearch = e.target.value;
        renderAdminTab();
        const next = $('#adm-cust-search');
        if (next) {
          next.focus();
          try { next.setSelectionRange(pos, pos); } catch {}
        }
      };
      $$('[data-cfilt]').forEach((b) => (b.onclick = () => { state.customerFilter = b.dataset.cfilt; renderAdminTab(); }));
      $('#btn-export-csv').onclick = () => exportCustomersCSV(filtered);
      return;
    }

    if (state.activeAdminTab === 'features') {
      root.innerHTML = `
        <div class="lock-note">
          <strong>Instant Global Switch:</strong> ${isMaster
            ? 'Flip any switch below to turn a feature ON or OFF across the ENTIRE app in real time (no refresh needed!).'
            : 'Only the Master Admin can toggle global app features.'}
        </div>
        <div style="display:flex;flex-direction:column;gap:12px">
          ${state.featureItems.map((f) => `
            <div class="feature-card">
              <div>
                <h3>${esc(f.label)}</h3>
                <p class="muted">${esc(f.description)}</p>
                <span class="tag ${f.enabled ? 'green' : 'red'}" style="margin-top:6px">${f.enabled ? 'ON · Live across app' : 'OFF · Hidden & blocked'}</span>
              </div>
              <label class="switch">
                <input type="checkbox" data-toggle-feature="${esc(f.key)}" ${f.enabled ? 'checked' : ''} ${isMaster ? '' : 'disabled'}>
                <span class="slider"></span>
              </label>
            </div>
          `).join('')}
        </div>
      `;
      if (isMaster) {
        $$('[data-toggle-feature]').forEach((chk) => {
          chk.onchange = async () => {
            try {
              const res = await api(`/api/admin/features/${chk.dataset.toggleFeature}`, {
                method: 'PATCH',
                body: JSON.stringify({ enabled: chk.checked }),
              });
              state.featureItems = res.items;
              applyFeatureFlags(res.flags);
              toast(`${chk.dataset.toggleFeature} switched ${chk.checked ? 'ON' : 'OFF'} globally!`, 'success');
              renderAdminTab();
            } catch (err) { toast(err.message, 'error'); chk.checked = !chk.checked; }
          };
        });
      }
      return;
    }

    if (state.activeAdminTab === 'payments') {
      if (!isMaster) {
        root.innerHTML = '<div class="lock-note"><strong>Restricted:</strong> Only the Master Admin can view or configure payment gateway keys and QR codes.</div>';
        return;
      }
      root.innerHTML = `
        <div class="lock-note">
          <strong>Payment Gateways & QR Setup:</strong> Turn any method ON/OFF, paste your Razorpay Key/Secret, PayPal Client ID or direct link, or upload your UPI QR Code image. Checkout updates live across the app. Secret keys stay masked and are never exposed publicly.
        </div>
        <div class="admin-card-grid">
          ${state.adminCache.payments.map((m) => `
            <article class="card">
              <div class="card-body">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <h3>${esc(m.label)}</h3>
                  <span class="tag ${m.enabled ? 'green' : 'red'}">${m.enabled ? 'ON' : 'OFF'}</span>
                </div>
                <p class="muted" style="font-size:0.84rem">${esc(m.instructions)}</p>
                ${m.qr_image ? `<img src="${esc(m.qr_image)}" class="payment-qr-img" alt="QR">` : ''}
                ${m.upi_id ? `<div><strong>UPI ID:</strong> <code>${esc(m.upi_id)}</code></div>` : ''}
                ${m.public_key ? `<div><strong>Key / Client ID:</strong> <code>${esc(m.public_key)}</code></div>` : ''}
                ${m.has_secret ? `<div><strong>Secret:</strong> <code>${esc(m.secret_masked)}</code></div>` : ''}
                ${m.payment_link ? `<div class="muted" style="font-size:0.78rem;word-break:break-all">${esc(m.payment_link)}</div>` : ''}
                <div class="card-actions">
                  <button class="btn btn-primary btn-sm" data-edit-pay="${esc(m.provider)}">Configure ${m.enabled ? '/ Edit' : '& Enable'}</button>
                </div>
              </div>
            </article>
          `).join('')}
        </div>
      `;
      $$('[data-edit-pay]').forEach((b) => (b.onclick = () => {
        const m = state.adminCache.payments.find((x) => x.provider === b.dataset.editPay);
        if (m) openPaymentEditor(m);
      }));
      return;
    }

    if (state.activeAdminTab === 'admins') {
      root.innerHTML = `
        <div class="lock-note">
          <strong>Master Admin Authority & Peer Lock:</strong> ${isMaster
            ? 'Assign exact permissions per email, edit photos/bios/duties, add or remove sub-admins anytime.'
            : 'Sub-Admins CANNOT remove or edit each other or the Master Admin (enforced server-side with HTTP 403).'}
        </div>
        <div class="admin-toolbar">
          <h2>Admin Team & Assigned Duties (${state.adminCache.admins.length})</h2>
          ${isMaster ? '<button class="btn btn-primary" id="btn-add-subadmin">+ Add Sub-Admin by Email</button>' : ''}
        </div>
        <div class="admin-card-grid">
          ${state.adminCache.admins.map((a) => `
            <article class="card">
              <div class="card-body">
                <div class="profile-head">
                  <img class="avatar lg" src="${esc(a.photo || '/assets/admin_master.jpg')}" alt="${esc(a.name)}">
                  <div>
                    <h3>${esc(a.name)}</h3>
                    <div class="tag-row" style="margin-top:4px">
                      <span class="tag ${a.role === 'master_admin' ? 'accent' : 'green'}">${a.role === 'master_admin' ? 'Master Admin' : 'Protected Sub-Admin'}</span>
                      <span class="tag ${a.status === 'active' ? 'green' : 'red'}">${esc(a.status)}</span>
                    </div>
                  </div>
                </div>
                <p><strong>Role:</strong> ${esc(a.role_title)}</p>
                <div class="muted rich-copy">${richHtml(a.bio)}</div>
                <div style="font-size:0.84rem" class="rich-copy"><strong>Duties:</strong> ${richHtml(a.responsibilities)}</div>
                <div class="tag-row">${(a.permissions || []).map((p) => `<span class="tag">${esc(p)}</span>`).join('')}</div>
                <p class="muted" style="font-size:0.78rem">${esc(a.email || '')} ${a.phone ? '· ' + esc(a.phone) : ''}</p>
                <div class="card-actions">
                  ${isMaster ? `
                    <button class="btn btn-secondary btn-sm" data-edit-admin="${a.id}">Edit Profile & Permissions</button>
                    ${a.role !== 'master_admin' ? `<button class="btn btn-danger btn-sm" data-del-admin="${a.id}">Remove</button>` : ''}
                  ` : `
                    ${a.id !== state.user.id ? `<button class="btn btn-outline btn-sm" data-test-block="${a.id}">Test Peer Lock</button>` : '<span class="tag accent">Your Account</span>'}
                  `}
                </div>
              </div>
            </article>
          `).join('')}
        </div>
      `;
      if (isMaster) {
        $('#btn-add-subadmin').onclick = () => openAdminEditor(null);
        $$('[data-edit-admin]').forEach((b) => (b.onclick = () => openAdminEditor(state.adminCache.admins.find((x) => x.id === Number(b.dataset.editAdmin)))));
        $$('[data-del-admin]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Remove this sub-admin account permanently?')) return;
          await api(`/api/admins/${b.dataset.delAdmin}`, { method: 'DELETE' });
          toast('Sub-admin removed.', 'success');
          await loadAdminPanel();
        }));
      } else {
        $$('[data-test-block]').forEach((b) => (b.onclick = async () => {
          try { await api(`/api/admins/${b.dataset.testBlock}`, { method: 'DELETE' }); }
          catch (err) { toast(`Blocked (${err.status}): ${err.message}`, 'error'); await loadAdminPanel(); }
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'products') {
      root.innerHTML = `
        <div class="admin-toolbar">
          <h2>Store Listings (${state.adminCache.products.length})</h2>
          ${can('essentials') ? '<button class="btn btn-primary" id="btn-add-product">+ List New Product</button>' : '<span class="tag red">View Only</span>'}
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Product</th><th>Faith</th><th>Category</th><th>Quality Variants</th><th>Actions</th></tr></thead>
          <tbody>${state.adminCache.products.map((p) => `
            <tr>
              <td><strong>${esc(p.name)}</strong></td><td><span class="tag accent">${esc(p.religion)}</span></td><td>${esc(p.category)}</td>
              <td>${p.variants.map((v) => `<div>${esc(v.quality)}: ₹${v.price} <span class="muted">MRP ₹${v.mrp}</span></div>`).join('')}</td>
              <td>${can('essentials') ? `<button class="btn btn-secondary btn-sm" data-edit-prod="${p.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-prod="${p.id}">Delete</button>` : '—'}</td>
            </tr>`).join('')}</tbody>
        </table></div>`;
      if (can('essentials')) {
        $('#btn-add-product').onclick = () => openProductEditor(null);
        $$('[data-edit-prod]').forEach((b) => (b.onclick = () => openProductEditor(state.adminCache.products.find((x) => x.id === Number(b.dataset.editProd)))));
        $$('[data-del-prod]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Delete product?')) return;
          await api(`/api/admin/essentials/${b.dataset.delProd}`, { method: 'DELETE' });
          await loadAdminPanel(); await loadAllData();
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'vendors') {
      const canVendor = can('vendors') || can('essentials');
      const allV = state.adminCache.vendors || [];
      const list = state.vendorFilter === 'all' ? allV : allV.filter((v) => v.religion === state.vendorFilter || v.religion === 'all');
      const onlineCnt = allV.filter((v) => v.status === 'online').length;
      const verifiedCnt = allV.filter((v) => v.verified).length;
      const pendingCnt = allV.filter((v) => v.status === 'pending').length;
      root.innerHTML = `
        <div class="stats-row">
          <div class="stat-tile"><strong>${allV.length}</strong><span>Total Vendors</span></div>
          <div class="stat-tile"><strong style="color:var(--success)">${onlineCnt}</strong><span>Online Now</span></div>
          <div class="stat-tile"><strong>${verifiedCnt}</strong><span>Verified Partners</span></div>
          <div class="stat-tile"><strong style="color:var(--gold)">${pendingCnt}</strong><span>Pending Approval</span></div>
        </div>
        <div class="admin-toolbar">
          <div>
            <h2>Registered Vendors Network (${list.length})</h2>
            <p class="muted">Manage samagri suppliers, brassware makers, florists, and faith-specific partners. Tap Online/Offline to toggle live availability.</p>
          </div>
          ${canVendor ? '<button class="btn btn-primary" id="btn-add-vendor">+ Add Vendor</button>' : '<span class="tag red">View Only</span>'}
        </div>
        <div class="filter-bar">
          ${['all', 'hindu', 'muslim', 'sikh', 'christian'].map((f) => `<button class="filter-chip ${state.vendorFilter === f ? 'active' : ''}" data-vfilt="${f}">${f}</button>`).join('')}
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Vendor / Business</th><th>Category</th><th>Faith</th><th>Rating</th><th>Contact</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${list.map((v) => `
            <tr>
              <td>
                <div style="display:flex;align-items:center;gap:10px">
                  <img src="${esc(v.photo || '/assets/essentials.jpg')}" style="width:42px;height:42px;border-radius:10px;object-fit:cover;border:1px solid var(--line)">
                  <div><strong>${esc(v.business_name)}</strong> ${v.verified ? '<span class="tag green">Verified</span>' : ''}<div class="muted" style="font-size:0.78rem">${esc(v.name)}</div></div>
                </div>
              </td>
              <td><span class="tag">${esc(v.category)}</span></td>
              <td><span class="tag accent">${esc(v.religion)}</span></td>
              <td><span class="rating-pill">&#9733; ${Number(v.rating || 4.8).toFixed(1)}</span></td>
              <td><div>${esc(v.phone || '—')}</div><div class="muted" style="font-size:0.75rem">${esc(v.email || '')}</div></td>
              <td>
                ${canVendor ? `<button type="button" class="status-toggle-btn status-${esc(v.status)}" data-vtoggle="${v.id}|${esc(v.status)}"><span class="status-dot"></span>${esc(v.status)}</button>` : `<span class="tag">${esc(v.status)}</span>`}
              </td>
              <td>${canVendor ? `<button class="btn btn-secondary btn-sm" data-edit-vendor="${v.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-vendor="${v.id}">Delete</button>` : '—'}</td>
            </tr>`).join('') || '<tr><td colspan="7" class="muted">No vendors added yet.</td></tr>'}</tbody>
        </table></div>`;
      $$('[data-vfilt]').forEach((b) => (b.onclick = () => { state.vendorFilter = b.dataset.vfilt; renderAdminTab(); }));
      if (canVendor) {
        $('#btn-add-vendor').onclick = () => openVendorEditor(null);
        $$('[data-edit-vendor]').forEach((b) => (b.onclick = () => openVendorEditor(allV.find((x) => x.id === Number(b.dataset.editVendor)))));
        $$('[data-vtoggle]').forEach((b) => (b.onclick = async () => {
          const [id, cur] = b.dataset.vtoggle.split('|');
          const next = cur === 'online' ? 'offline' : 'online';
          await api(`/api/admin/vendors/${id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
          toast(`Vendor marked ${next}!`, 'success');
          await loadAdminPanel();
        }));
        $$('[data-del-vendor]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Remove this vendor permanently?')) return;
          await api(`/api/admin/vendors/${b.dataset.delVendor}`, { method: 'DELETE' });
          toast('Vendor removed.');
          await loadAdminPanel();
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'coupons') {
      const canCp = can('coupons');
      const rules = state.adminCache.couponRules || [];
      const promos = state.adminCache.promoCodes || [];
      const issued = state.adminCache.issuedCoupons || [];
      const activeRules = rules.filter((r) => r.active && Number(r.weight) > 0);
      const totalWeight = activeRules.reduce((s, r) => s + Number(r.weight), 0) || 1;
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Check-In Reward Pool & Rarity Odds (${rules.length})</h2>
            <p class="muted">Full control over discount %, rarity tier, drop weight probability, validity days, code prefix, and faith scope.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-outline btn-sm" id="btn-test-roll">Test Roll</button>
            ${canCp ? '<button class="btn btn-primary btn-sm" id="btn-add-rule">+ Add Reward Rule</button>' : ''}
          </div>
        </div>
        <div class="table-wrap" style="margin-bottom:24px"><table>
          <thead><tr><th>Reward Label</th><th>Rarity</th><th>Discount</th><th>Weight / Live Drop Chance</th><th>Validity & Prefix</th><th>Faith</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${rules.map((r) => {
            const prob = r.active ? (Number(r.weight) / totalWeight) : 0;
            const chance = prob * 100;
            const oneIn = prob > 0 ? Math.max(1, Math.round(1 / prob)) : 0;
            return `
              <tr>
                <td><strong>${esc(r.label)}</strong></td>
                <td><span class="rarity-badge rarity-${esc(r.rarity_tier)}">${esc(r.rarity_tier)}</span></td>
                <td><strong>${r.pct > 0 ? `${r.pct}% OFF` : 'No Win (0%)'}</strong></td>
                <td>
                  <div>Weight: <strong>${r.weight}</strong> · <strong>${chance >= 1 ? chance.toFixed(1) : chance.toFixed(2)}%</strong> ${r.active ? `<span class="muted">(≈ 1 in ${oneIn.toLocaleString()})</span>` : ''}</div>
                  <div class="odds-bar"><div class="odds-fill" style="width:${Math.min(100, chance)}%"></div></div>
                </td>
                <td>${r.validity_days} days · <code>${esc(r.prefix)}</code></td>
                <td><span class="tag accent">${esc(r.religion)}</span></td>
                <td><span class="tag ${r.active ? 'green' : 'red'}">${r.active ? 'Active' : 'Paused'}</span></td>
                <td>${canCp ? `<button class="btn btn-secondary btn-sm" data-edit-rule="${r.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-rule="${r.id}">Delete</button>` : '—'}</td>
              </tr>`;
          }).join('')}</tbody>
        </table></div>

        <div class="admin-toolbar">
          <div>
            <h2>Custom Promo Codes (${promos.length})</h2>
            <p class="muted">Create festival or VIP checkout codes with min order, usage caps, and expiry dates.</p>
          </div>
          ${canCp ? '<button class="btn btn-primary btn-sm" id="btn-add-promo">+ Create Promo Code</button>' : ''}
        </div>
        <div class="table-wrap" style="margin-bottom:24px"><table>
          <thead><tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Uses</th><th>Expires</th><th>Faith</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${promos.map((p) => `
            <tr>
              <td><code style="font-weight:800;font-size:0.95rem">${esc(p.code)}</code></td>
              <td><strong>${p.pct}% OFF</strong></td>
              <td>₹${p.min_order}</td>
              <td>${p.used_count} / ${p.max_uses}</td>
              <td>${esc(p.expires_at)}</td>
              <td><span class="tag accent">${esc(p.religion)}</span></td>
              <td><span class="tag ${p.active ? 'green' : 'red'}">${p.active ? 'Active' : 'Paused'}</span></td>
              <td>${canCp ? `<button class="btn btn-secondary btn-sm" data-edit-promo="${p.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-promo="${p.id}">Delete</button>` : '—'}</td>
            </tr>`).join('') || '<tr><td colspan="8" class="muted">No promo codes yet.</td></tr>'}</tbody>
        </table></div>

        <h2 style="margin-bottom:8px">Issued Check-In Coupons (${issued.length})</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Code</th><th>Reward</th><th>Discount</th><th>Place</th><th>Expires</th><th>Used</th></tr></thead>
          <tbody>${issued.slice(0, 30).map((c) => `
            <tr>
              <td><code>${esc(c.code)}</code></td>
              <td><span class="rarity-badge rarity-${esc(c.rarity_tier || 'Common')}">${esc(c.rarity_tier || 'Common')}</span> ${esc(c.label || '')}</td>
              <td>${c.pct}%</td><td>${esc(c.place_name)}</td><td>${esc(c.expires_at)}</td>
              <td><span class="tag ${c.used ? 'red' : 'green'}">${c.used ? 'Used' : 'Unused'}</span></td>
            </tr>`).join('') || '<tr><td colspan="6" class="muted">No check-in coupons issued yet.</td></tr>'}</tbody>
        </table></div>`;

      $('#btn-test-roll').onclick = async () => {
        const res = await api('/api/admin/coupon-rules/test-roll', { method: 'POST', body: JSON.stringify({ religion: state.faith }) });
        if (!res.result) return toast('No active reward rules configured.', 'error');
        toast(`Test Roll → [${res.result.rarity_tier}] ${res.result.label} (${res.chance_pct}% · ≈ 1 in ${res.odds_one_in || 1})`, 'success');
      };
      if (canCp) {
        $('#btn-add-rule').onclick = () => openCouponRuleEditor(null);
        $$('[data-edit-rule]').forEach((b) => (b.onclick = () => openCouponRuleEditor(rules.find((x) => x.id === Number(b.dataset.editRule)))));
        $$('[data-del-rule]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Delete this reward rule?')) return;
          await api(`/api/admin/coupon-rules/${b.dataset.delRule}`, { method: 'DELETE' });
          await loadAdminPanel();
        }));
        $('#btn-add-promo').onclick = () => openPromoEditor(null);
        $$('[data-edit-promo]').forEach((b) => (b.onclick = () => openPromoEditor(promos.find((x) => x.id === Number(b.dataset.editPromo)))));
        $$('[data-del-promo]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Delete this promo code?')) return;
          await api(`/api/admin/promo-codes/${b.dataset.delPromo}`, { method: 'DELETE' });
          await loadAdminPanel();
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'clergy') {
      root.innerHTML = `
        <div class="admin-toolbar">
          <h2>Pandit Ji / Clergy (${state.adminCache.clergy.length})</h2>
          ${can('clergy') ? '<button class="btn btn-primary" id="btn-add-clergy">+ Add Profile</button>' : '<span class="tag red">View Only</span>'}
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Profile</th><th>Faith</th><th>Experience & Specialties</th><th>Rating</th><th>Actions</th></tr></thead>
          <tbody>${state.adminCache.clergy.map((c) => `
            <tr>
              <td><strong>${esc(c.name)}</strong><div class="muted" style="font-size:0.78rem">${esc(c.title)}</div></td>
              <td><span class="tag accent">${esc(c.religion)}</span></td>
              <td>${c.exp_years} yrs · ${esc(c.specialties)}</td>
              <td><span class="rating-pill">&#9733; ${c.rating_avg || 'New'} (${c.rating_count})</span></td>
              <td>${can('clergy') ? `<button class="btn btn-secondary btn-sm" data-edit-clergy="${c.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-clergy="${c.id}">Delete</button>` : '—'}</td>
            </tr>`).join('')}</tbody>
        </table></div>`;
      if (can('clergy')) {
        $('#btn-add-clergy').onclick = () => openClergyEditor(null);
        $$('[data-edit-clergy]').forEach((b) => (b.onclick = () => openClergyEditor(state.adminCache.clergy.find((x) => x.id === Number(b.dataset.editClergy)))));
        $$('[data-del-clergy]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Remove profile?')) return;
          await api(`/api/admin/clergy/${b.dataset.delClergy}`, { method: 'DELETE' });
          await loadAdminPanel(); await loadAllData();
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'places') {
      root.innerHTML = `
        <div class="admin-toolbar">
          <h2>Sacred Places (${state.adminCache.places.length})</h2>
          ${can('places') ? '<button class="btn btn-primary" id="btn-add-place">+ Add Place</button>' : '<span class="tag red">View Only</span>'}
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Name</th><th>Faith</th><th>Schedule</th><th>Actions</th></tr></thead>
          <tbody>${state.adminCache.places.map((p) => `
            <tr>
              <td><strong>${esc(p.name)}</strong><div class="muted" style="font-size:0.72rem">${esc(formatCoordLabel(p.lat, p.lng))}</div></td><td><span class="tag accent">${esc(p.religion)}</span></td><td>${esc(p.event_name)} · ${esc(p.event_time)}${(() => { const st = getPlaceOpenStatus(p); return st.hasSlots ? `<div style="font-size:0.73rem;font-weight:700;color:${st.isOpen ? '#0f6f57' : '#be123c'};margin-top:2px">${esc(st.badge)}</div>` : ''; })()}</td>
              <td>${can('places') ? `<button class="btn btn-secondary btn-sm" data-edit-place="${p.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del-place="${p.id}">Delete</button>` : '—'}</td>
            </tr>`).join('')}</tbody>
        </table></div>`;
      if (can('places')) {
        $('#btn-add-place').onclick = () => openPlaceEditor(null);
        $$('[data-edit-place]').forEach((b) => (b.onclick = () => openPlaceEditor(state.adminCache.places.find((x) => x.id === Number(b.dataset.editPlace)))));
        $$('[data-del-place]').forEach((b) => (b.onclick = async () => {
          if (!confirm('Remove place?')) return;
          await api(`/api/admin/places/${b.dataset.delPlace}`, { method: 'DELETE' });
          await loadAdminPanel(); await loadAllData();
        }));
      }
      return;
    }

    if (state.activeAdminTab === 'orders') {
      root.innerHTML = `
        <h2 style="margin-bottom:8px">Bookings (${state.adminCache.bookings.length})</h2>
        <div class="table-wrap" style="margin-bottom:20px"><table>
          <thead><tr><th>Customer</th><th>Service</th><th>Slot</th><th>Status</th></tr></thead>
          <tbody>${state.adminCache.bookings.map((b) => `
            <tr>
              <td><strong>${esc(b.user_name)}</strong><div class="muted" style="font-size:0.78rem">${esc(b.user_contact)}</div></td>
              <td>${esc(b.service_name)} · ${esc(b.clergy_name)}</td><td>${esc(b.booking_date)} ${esc(b.booking_time)}</td>
              <td>${can('bookings') ? `<select data-bk-status="${b.id}">${['confirmed', 'pending', 'completed', 'cancelled'].map((st) => `<option value="${st}" ${b.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select>` : esc(b.status)}</td>
            </tr>`).join('')}</tbody>
        </table></div>
        <h2 style="margin-bottom:8px">Orders & Live Tracking (${state.adminCache.orders.length})</h2>
        <div class="table-wrap"><table>
          <thead><tr><th># / Date (IST)</th><th>Customer</th><th>Items & Total</th><th>Tracking Details</th><th>Status & Save</th></tr></thead>
          <tbody>${state.adminCache.orders.map((o) => `
            <tr>
              <td><strong>#${o.id}</strong><div class="muted" style="font-size:0.72rem;white-space:nowrap">${esc(formatIST(o.created_at))}</div></td>
              <td><strong>${esc(o.user_name)}</strong><div class="muted" style="font-size:0.76rem">${esc(o.address)}</div></td>
              <td>${(o.items || []).map((i) => `${esc(i.name)} (${esc(i.quality)}) ×${i.qty}`).join('<br>')}<div style="font-weight:700;margin-top:3px">₹${o.total} · ${esc(o.payment_mode)}</div>${o.cancel_reason ? `<div style="color:var(--danger);font-size:0.75rem">Cancel: ${esc(o.cancel_reason)}</div>` : ''}</td>
              <td style="min-width:190px">
                ${can('orders') ? `
                  <input type="text" class="mini-adm-inp" data-ord-track="${o.id}" value="${esc(o.tracking_id || '')}" placeholder="Tracking ID">
                  <input type="text" class="mini-adm-inp" data-ord-courier="${o.id}" value="${esc(o.courier || '')}" placeholder="Courier (e.g. Delhivery)">
                  <input type="date" class="mini-adm-inp" data-ord-eta="${o.id}" value="${esc(o.est_delivery || '')}" title="Est. Delivery">
                  <input type="text" class="mini-adm-inp" data-ord-note="${o.id}" value="${esc(o.status_note || '')}" placeholder="Update note for customer">
                ` : `<div>${esc(o.tracking_id || '—')}</div><div class="muted" style="font-size:0.76rem">${esc(o.courier || '')} ${esc(o.est_delivery || '')}</div>`}
              </td>
              <td>
                ${can('orders') ? `
                  <select data-ord-status="${o.id}" style="margin-bottom:6px;width:100%">${['placed', 'packed', 'shipped', 'delivered', 'cancelled'].map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select>
                  <button class="btn btn-primary btn-sm" style="width:100%" data-ord-save="${o.id}">Save</button>
                ` : `<span class="tag ${orderStatusClass(o.status)}">${esc(o.status)}</span>`}
              </td>
            </tr>`).join('')}</tbody>
        </table></div>`;
      $$('[data-bk-status]').forEach((s) => (s.onchange = () => api(`/api/admin/bookings/${s.dataset.bkStatus}`, { method: 'PATCH', body: JSON.stringify({ status: s.value }) }).then(() => toast('Booking updated.'))));
      $$('[data-ord-save]').forEach((btn) => (btn.onclick = async () => {
        const id = btn.dataset.ordSave;
        const body = {
          status: $(`[data-ord-status="${id}"]`).value,
          tracking_id: $(`[data-ord-track="${id}"]`).value.trim(),
          courier: $(`[data-ord-courier="${id}"]`).value.trim(),
          est_delivery: $(`[data-ord-eta="${id}"]`).value.trim(),
          status_note: $(`[data-ord-note="${id}"]`).value.trim(),
        };
        try {
          const res = await api(`/api/admin/orders/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
          state.adminCache.orders = state.adminCache.orders.map((x) => (Number(x.id) === Number(id) ? res.order : x));
          toast(`Order #${id} tracking saved!`, 'success');
        } catch (err) {
          toast(err.message || 'Save failed.', 'error');
        }
      }));
      return;
    }

    if (state.activeAdminTab === 'audit') {
      const sessStart = state.sessionStartedAt || new Date().toISOString();
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Security & RBAC Audit Log (Real-Time IST)</h2>
            <p class="muted">All timestamps shown in India Standard Time (Asia/Kolkata).</p>
          </div>
          <div class="session-pill">
            <span>Live Session: <strong id="live-session-dur">00:00:00</strong></span>
            <small class="muted">Started ${esc(formatIST(sessStart))}</small>
          </div>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Time (India / IST)</th><th>Actor</th><th>Action</th><th>Details</th><th>Result</th></tr></thead>
          <tbody>${state.adminCache.logs.map((l) => `
            <tr class="${l.allowed ? '' : 'blocked-row'}">
              <td style="white-space:nowrap">${esc(formatIST(l.created_at))}</td>
              <td><strong>${esc(l.actor_name)}</strong><div class="muted" style="font-size:0.75rem">${esc(l.actor_role)}</div></td>
              <td><code>${esc(l.action)}</code></td><td>${esc(l.details)}</td>
              <td><span class="tag ${l.allowed ? 'green' : 'red'}">${l.allowed ? 'Allowed' : 'BLOCKED'}</span></td>
            </tr>`).join('')}</tbody>
        </table></div>`;
    }
  }

  function exportCustomersCSV(rows) {
    const header = ['Name', 'Phone', 'Email', 'Verified', 'Religion', 'Bookings', 'Orders', 'Coupons', 'Joined'];
    const lines = [header.join(',')].concat(rows.map((r) => [
      r.name, r.phone || '', r.email || '', r.email_verified ? 'Yes' : 'Pending', r.religion || 'Pending',
      r.bookings_count, r.orders_count, r.coupons_count, r.created_at,
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `faithconnect-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  function wireImageUpload(fileInputId, targetInputId, previewId) {
    const fi = $(fileInputId);
    if (!fi) return;
    fi.onchange = async () => {
      const file = fi.files[0];
      if (!file) return;
      const fd = new FormData();
      fd.append('image', file);
      try {
        const res = await api('/api/upload', { method: 'POST', body: fd });
        $(targetInputId).value = res.url;
        if (previewId && $(previewId)) { $(previewId).src = res.url; $(previewId).classList.remove('hidden'); }
        toast('Image uploaded!', 'success');
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openPaymentEditor(m) {
    showModal(`
      <h2>Configure ${esc(m.label)}</h2>
      <form id="pay-edit-form" class="form-grid" style="margin-top:12px">
        <label style="flex-direction:row;align-items:center;gap:8px" class="full">
          <input type="checkbox" name="enabled" ${m.enabled ? 'checked' : ''}> Enable this payment method at checkout
        </label>
        <label>Display Name <input name="label" value="${esc(m.label)}" required></label>
        <label>Mode <select name="mode"><option value="test" ${m.mode === 'test' ? 'selected' : ''}>Test / Sandbox</option><option value="live" ${m.mode === 'live' ? 'selected' : ''}>Live</option></select></label>
        ${m.provider === 'upi_qr' ? `
          <label class="full">UPI ID <input name="upi_id" value="${esc(m.upi_id)}" placeholder="merchant@upi"></label>
          <div class="full upload-row">
            <img id="qr-preview" src="${esc(m.qr_image)}" class="payment-qr-img ${m.qr_image ? '' : 'hidden'}" style="margin:0;width:88px;height:88px">
            <div style="flex:1">
              <label>QR Code Image URL <input name="qr_image" id="qr-url-input" value="${esc(m.qr_image)}"></label>
              <input type="file" id="qr-file-input" accept="image/*" style="margin-top:6px;font-size:0.8rem">
            </div>
          </div>
        ` : ''}
        ${['razorpay', 'paypal'].includes(m.provider) ? `
          <label class="full">${m.provider === 'razorpay' ? 'Razorpay Key ID (rzp_...)' : 'PayPal Client ID / Merchant Email'}
            <input name="public_key" value="${esc(m.public_key)}" placeholder="Paste public key or client ID">
          </label>
          <label class="full">Secret Key (saved securely, masked ${esc(m.secret_masked || 'none')})
            <input type="password" name="secret_key" placeholder="Leave blank to keep existing">
          </label>
        ` : ''}
        ${['paypal', 'custom_link'].includes(m.provider) ? `
          <label class="full">Direct Payment Link (e.g. paypal.me/... or checkout URL)
            <input name="payment_link" value="${esc(m.payment_link)}" placeholder="https://...">
          </label>
        ` : ''}
        <label class="full">Customer Instructions <textarea name="instructions">${esc(m.instructions)}</textarea></label>
        <button type="submit" class="btn btn-primary full">Save Payment Settings</button>
      </form>
    `);
    wireImageUpload('#qr-file-input', '#qr-url-input', '#qr-preview');
    $('#pay-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api(`/api/admin/payments/${m.provider}`, {
          method: 'PATCH',
          body: JSON.stringify({
            enabled: fd.get('enabled') === 'on',
            label: fd.get('label'),
            mode: fd.get('mode'),
            upi_id: fd.get('upi_id') ?? m.upi_id,
            qr_image: fd.get('qr_image') ?? m.qr_image,
            public_key: fd.get('public_key') ?? m.public_key,
            secret_key: fd.get('secret_key') || '',
            payment_link: fd.get('payment_link') ?? m.payment_link,
            instructions: fd.get('instructions'),
          }),
        });
        state.adminCache.payments = res.methods;
        state.paymentMethods = res.public_methods;
        renderPaymentDropdown();
        closeModal();
        toast(`${m.label} updated & live at checkout!`, 'success');
        renderAdminTab();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openAdminEditor(existing) {
    const isEdit = Boolean(existing);
    const a = existing || { name: '', email: '', phone: '', photo: '/assets/admin_sub1.jpg', bio: '', role_title: 'Sub-Admin', responsibilities: '', permissions: ['customers', 'places'], status: 'active', role: 'sub_admin' };
    showModal(`
      <h2>${isEdit ? `Edit Admin — ${esc(a.name)}` : 'Add Sub-Admin by Email'}</h2>
      <p class="muted" style="margin-bottom:12px">Assign exact work permissions and edit profile photo, bio, and duties.</p>
      <form id="admin-edit-form" class="form-grid">
        <div class="full upload-row">
          <img id="adm-preview" src="${esc(a.photo || '/assets/admin_master.jpg')}" class="avatar">
          <div style="flex:1">
            <label>Photo URL <input name="photo" id="adm-photo-url" value="${esc(a.photo)}"></label>
            <input type="file" id="adm-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem">
          </div>
        </div>
        <label>Full Name <input name="name" value="${esc(a.name)}" required></label>
        <label>Role Title <input name="role_title" value="${esc(a.role_title)}" required></label>
        <label>Email <input name="email" type="email" value="${esc(a.email || '')}" required></label>
        <label>Phone <input name="phone" value="${esc(a.phone || '')}"></label>
        <div class="full"><label>About / Bio (Rich Text · 15+ Fonts · B / I / U)</label>${richEditorHtml('bio', a.bio, 'Write bio with custom fonts, bold, italic & underline...')}</div>
        <div class="full"><label>Actual Work / Duties (Rich Text)</label>${richEditorHtml('responsibilities', a.responsibilities, 'List work duties with bold, bullets & color highlights...')}</div>
        ${a.role !== 'master_admin' ? `
          <div class="full">
            <strong style="font-size:0.84rem;display:block;margin-bottom:6px">Allowed Permissions (add or remove anytime)</strong>
            <div class="tag-row">
              ${ALL_PERMISSIONS.map((pm) => `<label style="flex-direction:row;align-items:center;gap:5px;font-weight:500"><input type="checkbox" name="perm" value="${pm.key}" ${(a.permissions || []).includes(pm.key) ? 'checked' : ''}> ${pm.label}</label>`).join('')}
            </div>
          </div>
          <label>Status <select name="status"><option value="active" ${a.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${a.status === 'suspended' ? 'selected' : ''}>Suspended</option></select></label>
        ` : ''}
        <label>${isEdit ? 'Reset Password (optional)' : 'Initial Password'} <input name="password" type="password" placeholder="${isEdit ? 'Leave blank to keep' : 'Min 6 chars'}" ${isEdit ? '' : 'required minlength="6"'}></label>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Profile & Permissions' : 'Create Sub-Admin'}</button>
      </form>
    `);
    wireImageUpload('#adm-photo-file', '#adm-photo-url', '#adm-preview');
    wireRichEditors($('#admin-edit-form'));
    $('#admin-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        name: fd.get('name'), role_title: fd.get('role_title'), email: fd.get('email'),
        phone: fd.get('phone'), photo: fd.get('photo'), bio: fd.get('bio'), responsibilities: fd.get('responsibilities'),
      };
      if (a.role !== 'master_admin') { payload.permissions = fd.getAll('perm'); payload.status = fd.get('status'); }
      if (fd.get('password')) payload.password = fd.get('password');
      try {
        await api(isEdit ? `/api/admins/${a.id}` : '/api/admins', { method: isEdit ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
        closeModal(); toast(isEdit ? 'Admin updated!' : 'Sub-admin created!', 'success');
        await loadAdminPanel(); await loadAllData();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  function openProductEditor(existing) {
    const isEdit = Boolean(existing);
    const p = existing || {
      religion: state.faith, name: '', category: 'Puja Kits', desc: '', highlights: '', image: '/assets/essentials.jpg',
      variants: [
        { id: 'std', quality: 'Standard', label: '1 pack', price: 150, mrp: 220, stock: 30 },
        { id: 'prm', quality: 'Premium', label: '1 deluxe pack', price: 299, mrp: 420, stock: 15 },
      ],
    };
    let variants = (p.variants || []).map((v) => ({ ...v }));
    showModal(`
      <h2>${isEdit ? 'Edit Product' : 'List New Product'}</h2>
      <form id="prod-edit-form" class="form-grid" style="margin-top:12px">
        <div class="full upload-row"><img id="prd-preview" src="${esc(p.image)}" class="avatar"><div style="flex:1"><label>Image URL <input name="image" id="prd-photo-url" value="${esc(p.image)}"></label><input type="file" id="prd-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem"></div></div>
        <label>Product Name <input name="name" value="${esc(p.name)}" required></label>
        <label>Faith <select name="religion">${['hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${p.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label class="full">Category <input name="category" value="${esc(p.category)}"></label>
        <div class="full"><label>Description (Rich Text · 15+ Fonts · B / I / U)</label>${richEditorHtml('desc', p.desc, 'Describe product quality, items included & usage...')}</div>
        <label class="full">Highlights ( | separated) <input name="highlights" value="${esc(p.highlights)}"></label>
        <div class="full"><div style="display:flex;justify-content:space-between;margin-bottom:6px"><strong>Quality Variants</strong><button type="button" class="btn btn-secondary btn-sm" id="btn-add-variant">+ Add Quality</button></div><div id="variant-rows"></div></div>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Product' : 'Publish Product'}</button>
      </form>
    `);
    wireImageUpload('#prd-photo-file', '#prd-photo-url', '#prd-preview');
    wireRichEditors($('#prod-edit-form'));
    const renderRows = () => {
      $('#variant-rows').innerHTML = variants.map((v, i) => `
        <div class="variant-editor-row">
          <input placeholder="Quality" data-vi="${i}" data-vf="quality" value="${esc(v.quality)}">
          <input placeholder="Pack" data-vi="${i}" data-vf="label" value="${esc(v.label)}">
          <input placeholder="Price" type="number" data-vi="${i}" data-vf="price" value="${v.price}">
          <input placeholder="MRP" type="number" data-vi="${i}" data-vf="mrp" value="${v.mrp}">
          <input placeholder="Stock" type="number" data-vi="${i}" data-vf="stock" value="${v.stock}">
          <button type="button" class="btn btn-danger btn-sm" data-vdel="${i}">&times;</button>
        </div>`).join('');
      $$('[data-vi]').forEach((inp) => (inp.oninput = () => {
        const f = inp.dataset.vf;
        variants[Number(inp.dataset.vi)][f] = ['price', 'mrp', 'stock'].includes(f) ? Number(inp.value) : inp.value;
      }));
      $$('[data-vdel]').forEach((b) => (b.onclick = () => { if (variants.length > 1) { variants.splice(Number(b.dataset.vdel), 1); renderRows(); } }));
    };
    renderRows();
    $('#btn-add-variant').onclick = () => { variants.push({ id: `v${Date.now()}`, quality: 'Royal', label: '1 gift box', price: 499, mrp: 699, stock: 10 }); renderRows(); };
    $('#prod-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api(isEdit ? `/api/admin/essentials/${p.id}` : '/api/admin/essentials', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({ religion: fd.get('religion'), name: fd.get('name'), category: fd.get('category'), desc: fd.get('desc'), highlights: fd.get('highlights'), image: fd.get('image'), variants }),
      });
      closeModal(); toast('Product saved!', 'success'); await loadAdminPanel(); await loadAllData();
    };
  }

  function openClergyEditor(existing) {
    const isEdit = Boolean(existing);
    const defaultTitles = {
      hindu: 'Vedic Pandit Ji',
      muslim: 'Maulana / Imam',
      sikh: 'Granthi Ji',
      christian: 'Pastor / Priest',
    };
    const c = existing || { religion: state.faith, name: '', title: defaultTitles[state.faith] || 'Vedic Pandit Ji', exp_years: 10, specialties: '', languages: 'Hindi, English', radius_km: 15, photo: '/assets/admin_master.jpg', bio: '' };
    showModal(`
      <h2>${isEdit ? 'Edit Profile' : 'Add Pandit Ji / Maulana / Granthi / Pastor'}</h2>
      <form id="clergy-edit-form" class="form-grid" style="margin-top:12px">
        <div class="full upload-row"><img id="clg-preview" src="${esc(c.photo)}" class="avatar"><div style="flex:1"><label>Photo URL <input name="photo" id="clg-photo-url" value="${esc(c.photo)}"></label><input type="file" id="clg-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem"></div></div>
        <label>Faith (auto-sets role label) <select name="religion" id="clg-religion">${['hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${c.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Title <input name="title" id="clg-title" value="${esc(c.title)}" required></label>
        <label>Name <input name="name" value="${esc(c.name)}" required></label>
        <label>Experience (yrs) <input type="number" name="exp_years" value="${c.exp_years}"></label>
        <label class="full">Specialties <input name="specialties" value="${esc(c.specialties)}"></label>
        <label>Languages <input name="languages" value="${esc(c.languages)}"></label>
        <label>Radius (km) <input type="number" name="radius_km" value="${c.radius_km}"></label>
        <div class="full"><label>Bio (Rich Text · 15+ Fonts · B / I / U)</label>${richEditorHtml('bio', c.bio, 'Share experience, traditions & ceremony style...')}</div>
        <button type="submit" class="btn btn-primary full">Save Profile</button>
      </form>
    `);
    wireImageUpload('#clg-photo-file', '#clg-photo-url', '#clg-preview');
    wireRichEditors($('#clergy-edit-form'));
    $('#clg-religion').onchange = (e) => {
      const val = e.target.value;
      const tInput = $('#clg-title');
      if (!isEdit || Object.values(defaultTitles).includes(tInput.value)) {
        tInput.value = defaultTitles[val] || '';
      }
    };
    $('#clergy-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api(isEdit ? `/api/admin/clergy/${c.id}` : '/api/admin/clergy', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...Object.fromEntries(fd.entries()), exp_years: Number(fd.get('exp_years')), radius_km: Number(fd.get('radius_km')) }),
      });
      closeModal(); toast('Saved!', 'success'); await loadAdminPanel(); await loadAllData();
    };
  }

  
  function parseOpenSlots(place) {
    let raw = place?.open_slots;
    if (!Array.isArray(raw)) {
      try { raw = JSON.parse(place?.open_slots_json || '[]'); } catch { raw = []; }
    }
    if (!Array.isArray(raw)) return [];
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    return raw.filter((s) => s && re.test(s.open) && re.test(s.close) && s.open !== s.close);
  }

  function fmtTime12(hhmm) {
    const [hStr, mStr] = String(hhmm || '').split(':');
    const h = Number(hStr);
    const m = Number(mStr);
    if (Number.isNaN(h) || Number.isNaN(m)) return String(hhmm || '');
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  }

  function toMinutes(hhmm) {
    const [h, m] = String(hhmm || '').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function getIstMinutesNow() {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      const h = Number(parts.find((p) => p.type === 'hour')?.value || 0);
      const m = Number(parts.find((p) => p.type === 'minute')?.value || 0);
      return (h % 24) * 60 + m;
    } catch {
      const d = new Date();
      return d.getHours() * 60 + d.getMinutes();
    }
  }

  function getPlaceOpenStatus(place) {
    const slots = parseOpenSlots(place);
    if (!slots.length) return { hasSlots: false, isOpen: null, badge: '', detail: '', slots: [] };
    const nowMin = getIstMinutesNow();
    for (const s of slots) {
      const st = toMinutes(s.open);
      const en = toMinutes(s.close);
      const inside = st < en ? (nowMin >= st && nowMin < en) : (nowMin >= st || nowMin < en);
      if (inside) {
        return {
          hasSlots: true,
          isOpen: true,
          badge: `Open Now · Closes ${fmtTime12(s.close)}`,
          detail: slots.map((x) => `${x.label ? x.label + ': ' : ''}${fmtTime12(x.open)}–${fmtTime12(x.close)}`).join(' | '),
          slots,
        };
      }
    }
    const sorted = slots.slice().sort((x, y) => toMinutes(x.open) - toMinutes(y.open));
    const next = sorted.find((x) => toMinutes(x.open) > nowMin) || sorted[0];
    return {
      hasSlots: true,
      isOpen: false,
      badge: `Closed · Opens ${fmtTime12(next.open)}`,
      detail: slots.map((x) => `${x.label ? x.label + ': ' : ''}${fmtTime12(x.open)}–${fmtTime12(x.close)}`).join(' | '),
      slots,
    };
  }

  function openStatusHtml(place) {
    const st = getPlaceOpenStatus(place);
    if (!st.hasSlots) return '';
    return `
      <div class="place-open-wrap">
        <span class="open-status-pill ${st.isOpen ? 'open' : 'closed'}">
          <span class="status-dot"></span>${esc(st.badge)}
        </span>
        <div class="open-slots-line">${st.slots.map((x) => `<span>${x.label ? `<strong>${esc(x.label)}:</strong> ` : ''}${esc(fmtTime12(x.open))} – ${esc(fmtTime12(x.close))}</span>`).join('')}</div>
      </div>`;
  }

  function formatCoordLabel(lat, lng) {
    const la = Number(lat);
    const lo = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return '—';
    return `${Math.abs(la).toFixed(6)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(6)}° ${lo >= 0 ? 'E' : 'W'}`;
  }

  function parseGeoInputClient(raw, fallbackDir, axis) {
    const str = String(raw || '').trim().toUpperCase();
    if (!str) return null;
    const max = axis === 'lat' ? 90 : 180;
    const dms = str.match(/(-?\d+(?:\.\d+)?)\s*[°D\s]+\s*(\d+(?:\.\d+)?)\s*['’M\s]+\s*(\d+(?:\.\d+)?)?\s*["”S]?\s*([NSEW])?/);
    if (dms && (str.includes('°') || str.includes("'") || str.includes('’'))) {
      let val = Math.abs(Number(dms[1])) + Number(dms[2] || 0) / 60 + Number(dms[3] || 0) / 3600;
      const dir = dms[4] || fallbackDir || '';
      if (String(dms[1]).startsWith('-') || dir === 'S' || dir === 'W') val = -Math.abs(val);
      return Number.isFinite(val) && Math.abs(val) <= max ? Number(val.toFixed(6)) : null;
    }
    const m = str.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    let val = Number(m[0]);
    const dir = str.includes('S') ? 'S' : (str.includes('N') ? 'N' : (str.includes('W') ? 'W' : (str.includes('E') ? 'E' : fallbackDir)));
    if (dir === 'S' || dir === 'W' || str.startsWith('-')) val = -Math.abs(val);
    else val = Math.abs(val);
    return Number.isFinite(val) && Math.abs(val) <= max ? Number(val.toFixed(6)) : null;
  }

  function openPlaceEditor(existing) {
    const isEdit = Boolean(existing);
    const fonts = getAllFonts();
    const defaultImgs = { hindu: '/assets/temple.jpg', muslim: '/assets/mosque.jpg', sikh: '/assets/gurudwara.jpg', christian: '/assets/church.jpg' };
    const p = existing || { religion: state.faith, name: '', address: '', desc: '', desc_font: 'Plus Jakarta Sans', event_name: 'Sandhya Aarti', event_time: '18:30', guide_name: '', lat: 25.594095, lng: 85.137565, image: defaultImgs[state.faith] || '/assets/temple.jpg', open_slots: [] };
    const latNum = Number(p.lat);
    const lngNum = Number(p.lng);
    const initLatDir = Number.isFinite(latNum) && latNum < 0 ? 'S' : 'N';
    const initLngDir = Number.isFinite(lngNum) && lngNum < 0 ? 'W' : 'E';
    const initLatAbs = Number.isFinite(latNum) ? Math.abs(latNum).toFixed(6) : '';
    const initLngAbs = Number.isFinite(lngNum) ? Math.abs(lngNum).toFixed(6) : '';
    let slots = parseOpenSlots(p);
    if (!slots.length) slots = [{ label: 'Morning', open: '05:00', close: '12:00' }];

    showModal(`
      <h2>${isEdit ? 'Edit Place' : 'Add Sacred Place'}</h2>
      <form id="place-edit-form" class="form-grid" style="margin-top:12px">
        <div class="full upload-row"><img id="plc-preview" src="${esc(p.image)}" class="avatar"><div style="flex:1"><label>Image URL <input name="image" id="plc-photo-url" value="${esc(p.image)}"></label><input type="file" id="plc-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem"></div></div>
        <label>Name <input name="name" value="${esc(p.name)}" required></label>
        <label>Faith <select name="religion" id="plc-religion">${['hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${p.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Main Event / Aarti <input name="event_name" value="${esc(p.event_name)}"></label>
        <label>Aarti / Event Time <input type="time" name="event_time" value="${esc(p.event_time)}"></label>

        <div class="full open-slots-editor">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <strong>Opening & Closing Timings (India Time · IST)</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-open-slot">+ Add Timing Slot</button>
          </div>
          <p class="muted" style="font-size:0.78rem;margin-bottom:8px">Add 1, 2, 3, or more daily sessions (e.g. Morning 05:00–12:00, Afternoon 13:00–15:00, Evening 16:00–21:00). Live <strong>Open Now / Closed</strong> badge updates automatically.</p>
          <div id="plc-slots-list"></div>
        </div>

        <div class="full coord-smart-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <strong>GPS Coordinates (N/S & E/W · 6-Decimal Precision)</strong>
            <span class="tag green" id="plc-coord-preview">${esc(formatCoordLabel(latNum, lngNum))}</span>
          </div>
          <label style="margin-bottom:8px">Quick Paste (Google Maps link, 25.5941° N, 85.1376° E, or DMS)
            <input type="text" id="plc-coord-paste" placeholder="Paste Google Maps URL or coordinates here...">
          </label>
          <div class="coord-grid-2">
            <div>
              <span class="coord-lbl">Latitude (North / South)</span>
              <div class="coord-input-row">
                <input type="text" inputmode="text" id="plc-lat-val" value="${esc(initLatAbs)}" placeholder="25.594095 or 25°35'38.7&quot;" required>
                <select id="plc-lat-dir" aria-label="Latitude direction">
                  <option value="N" ${initLatDir === 'N' ? 'selected' : ''}>N</option>
                  <option value="S" ${initLatDir === 'S' ? 'selected' : ''}>S</option>
                </select>
              </div>
            </div>
            <div>
              <span class="coord-lbl">Longitude (East / West)</span>
              <div class="coord-input-row">
                <input type="text" inputmode="text" id="plc-lng-val" value="${esc(initLngAbs)}" placeholder="85.137565 or 85°08'15.2&quot;" required>
                <select id="plc-lng-dir" aria-label="Longitude direction">
                  <option value="E" ${initLngDir === 'E' ? 'selected' : ''}>E</option>
                  <option value="W" ${initLngDir === 'W' ? 'selected' : ''}>W</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <label class="full">Address <input name="address" value="${esc(p.address)}"></label>
        <label class="full">Guide <input name="guide_name" value="${esc(p.guide_name)}"></label>
        <label class="full">Default Description Font Style
          <select name="desc_font" id="plc-font">
            ${fonts.map((f) => `<option value="${esc(f)}" ${(p.desc_font || 'Plus Jakarta Sans') === f ? 'selected' : ''} style="font-family:'${esc(f)}', sans-serif">${esc(f)}</option>`).join('')}
          </select>
        </label>
        <div class="full">
          <label>Description (Rich Text · 15+ Fonts · B / I / U · + Add Font)</label>
          ${richEditorHtml('desc', p.desc, 'Write temple/mosque/gurudwara/church history, timings & highlights...')}
        </div>
        <button type="submit" class="btn btn-primary full">Save Place</button>
      </form>
    `);

    const renderSlots = () => {
      const box = $('#plc-slots-list');
      if (!box) return;
      box.innerHTML = slots.map((s, i) => `
        <div class="open-slot-row" data-slot-idx="${i}">
          <input type="text" class="slot-lbl" data-si="${i}" data-sf="label" value="${esc(s.label || '')}" placeholder="Session ${i + 1} (e.g. Morning)">
          <input type="time" data-si="${i}" data-sf="open" value="${esc(s.open || '05:00')}">
          <span class="muted" style="font-size:0.8rem">to</span>
          <input type="time" data-si="${i}" data-sf="close" value="${esc(s.close || '12:00')}">
          <button type="button" class="btn btn-danger btn-sm" data-del-slot="${i}" title="Remove">×</button>
        </div>
      `).join('') || '<p class="muted" style="font-size:0.8rem">No opening slots added yet.</p>';
      box.querySelectorAll('input').forEach((inp) => {
        inp.oninput = () => { slots[Number(inp.dataset.si)][inp.dataset.sf] = inp.value; };
      });
      box.querySelectorAll('[data-del-slot]').forEach((btn) => {
        btn.onclick = () => { slots.splice(Number(btn.dataset.delSlot), 1); renderSlots(); };
      });
    };
    renderSlots();
    $('#btn-add-open-slot').onclick = () => {
      if (slots.length >= 6) return toast('Maximum 6 daily sessions allowed.', 'error');
      const presets = [
        { label: 'Morning', open: '05:00', close: '12:00' },
        { label: 'Evening', open: '16:00', close: '21:00' },
        { label: 'Afternoon', open: '13:00', close: '15:00' },
      ];
      slots.push({ ...(presets[slots.length] || { label: `Session ${slots.length + 1}`, open: '18:00', close: '20:00' }) });
      renderSlots();
    };

    const updateCoordPreview = () => {
      const la = parseGeoInputClient($('#plc-lat-val').value, $('#plc-lat-dir').value, 'lat');
      const lo = parseGeoInputClient($('#plc-lng-val').value, $('#plc-lng-dir').value, 'lng');
      const prev = $('#plc-coord-preview');
      if (la !== null && lo !== null) {
        prev.textContent = formatCoordLabel(la, lo);
        prev.className = 'tag green';
      } else {
        prev.textContent = 'Check coordinates';
        prev.className = 'tag red';
      }
    };
    ['#plc-lat-val', '#plc-lng-val', '#plc-lat-dir', '#plc-lng-dir'].forEach((sel) => {
      $(sel).addEventListener('input', updateCoordPreview);
      $(sel).addEventListener('change', updateCoordPreview);
    });
    $('#plc-coord-paste').addEventListener('input', (e) => {
      const txt = e.target.value.trim();
      if (!txt) return;
      const gm = txt.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || txt.match(/[?&](?:q|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
      if (gm) {
        const la = Number(gm[1]); const lo = Number(gm[2]);
        $('#plc-lat-val').value = Math.abs(la).toFixed(6);
        $('#plc-lat-dir').value = la < 0 ? 'S' : 'N';
        $('#plc-lng-val').value = Math.abs(lo).toFixed(6);
        $('#plc-lng-dir').value = lo < 0 ? 'W' : 'E';
        updateCoordPreview();
        return;
      }
      const parts = txt.split(',');
      if (parts.length >= 2) {
        const la = parseGeoInputClient(parts[0], $('#plc-lat-dir').value, 'lat');
        const lo = parseGeoInputClient(parts[1], $('#plc-lng-dir').value, 'lng');
        if (la !== null && lo !== null) {
          $('#plc-lat-val').value = Math.abs(la).toFixed(6);
          $('#plc-lat-dir').value = la < 0 ? 'S' : 'N';
          $('#plc-lng-val').value = Math.abs(lo).toFixed(6);
          $('#plc-lng-dir').value = lo < 0 ? 'W' : 'E';
          updateCoordPreview();
        }
      }
    });

    wireImageUpload('#plc-photo-file', '#plc-photo-url', '#plc-preview');
    wireRichEditors($('#place-edit-form'));
    const plcSurf = $('#place-edit-form .rte-surface');
    if (plcSurf) plcSurf.style.fontFamily = `'${p.desc_font || 'Plus Jakarta Sans'}', 'Noto Sans Devanagari', sans-serif`;
    $('#plc-font').onchange = (e) => {
      if (plcSurf) plcSurf.style.fontFamily = `'${e.target.value}', 'Noto Sans Devanagari', sans-serif`;
    };
    $('#plc-religion').onchange = (e) => {
      if (!isEdit && defaultImgs[e.target.value]) {
        $('#plc-photo-url').value = defaultImgs[e.target.value];
        $('#plc-preview').src = defaultImgs[e.target.value];
      }
    };
    $('#place-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const la = parseGeoInputClient($('#plc-lat-val').value, $('#plc-lat-dir').value, 'lat');
      const lo = parseGeoInputClient($('#plc-lng-val').value, $('#plc-lng-dir').value, 'lng');
      if (la === null || lo === null) {
        return toast('Please enter valid Latitude (-90..90 N/S) and Longitude (-180..180 E/W).', 'error');
      }
      const cleanSlots = slots.filter((x) => x.open && x.close && x.open !== x.close);
      const data = Object.fromEntries(new FormData(e.target).entries());
      data.lat = la;
      data.lng = lo;
      data.open_slots = cleanSlots;
      await api(isEdit ? `/api/admin/places/${p.id}` : '/api/admin/places', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      closeModal(); toast('Place saved with timings & GPS!', 'success'); await loadAdminPanel(); await loadAllData();
    };
  }

  function renderPageStudio(pageKey, root, canEdit) {
    const cfg = JSON.parse(JSON.stringify((state.pageConfigs && state.pageConfigs[pageKey]) || {}));
    const lockHtml = canEdit ? '' : '<div class="lock-note"><strong>View Only:</strong> Only the Master Admin or admins granted <em>Pages Studio</em> permission can edit live pages.</div>';
    const resetBtn = canEdit ? `<button type="button" class="btn btn-outline btn-sm" id="btn-page-reset">Reset Default</button>` : '';

    const bindSaveAndReset = (collectFn) => {
      if (!canEdit) return;
      const form = $('#page-studio-form');
      if (form) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          try {
            const payload = collectFn(new FormData(form));
            const res = await api(`/api/admin/page-config/${pageKey}`, {
              method: 'PUT',
              body: JSON.stringify({ config: payload }),
            });
            applyPageConfigs(res.pages);
            toast(`"${pageKey}" page updated live for everyone!`, 'success');
          } catch (err) { toast(err.message, 'error'); }
        };
      }
      const rb = $('#btn-page-reset');
      if (rb) {
        rb.onclick = async () => {
          if (!confirm(`Reset the "${pageKey}" page back to default text & images?`)) return;
          try {
            const res = await api(`/api/admin/page-config/${pageKey}/reset`, { method: 'POST' });
            applyPageConfigs(res.pages);
            toast(`"${pageKey}" page restored to defaults.`, 'success');
            renderAdminTab();
          } catch (err) { toast(err.message, 'error'); }
        };
      }
    };

    if (pageKey === 'login') {
      const photos = Array.isArray(cfg.photos) && cfg.photos.length === 4
        ? cfg.photos
        : [
            { url: '/assets/temple.jpg', alt: 'Temple courtyard' },
            { url: '/assets/mosque.jpg', alt: 'Mosque courtyard' },
            { url: '/assets/gurudwara.jpg', alt: 'Gurudwara sarovar' },
            { url: '/assets/church.jpg', alt: 'Church courtyard' },
          ];
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Pages Studio · Login Page</h2>
            <p class="muted">Modify brand mark, headline, font, notice banner, button labels, and all 4 photos live.</p>
          </div>
          ${resetBtn}
        </div>
        ${lockHtml}
        <div class="studio-preview">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
            <span class="brand-mark">${esc(cfg.brand_mark || 'FC')}</span>
            <div><strong>${esc(cfg.brand_name || 'FaithConnect')}</strong><div style="font-size:0.76rem;opacity:0.8">${esc(cfg.brand_tagline || '')}</div></div>
          </div>
          <div style="font-family:'${esc(cfg.font_family || 'Fraunces')}', serif;font-size:1.3rem;font-weight:700;line-height:1.25">${esc(cfg.headline || '')}</div>
          <div style="font-size:0.84rem;opacity:0.85;margin-top:6px">${esc(cfg.subtitle || '')}</div>
          <div class="studio-preview-grid">${photos.map((ph) => `<img src="${esc(ph.url)}" alt="${esc(ph.alt || '')}">`).join('')}</div>
        </div>
        <div class="panel-card">
          <form id="page-studio-form" class="form-grid">
            <label>Brand Mark (2 letters) <input name="brand_mark" maxlength="4" value="${esc(cfg.brand_mark || 'FC')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Brand Name <input name="brand_name" value="${esc(cfg.brand_name || 'FaithConnect')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Brand Tagline <input name="brand_tagline" value="${esc(cfg.brand_tagline || '')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Headline Font <select name="font_family" ${canEdit ? '' : 'disabled'}>${PAGE_FONTS.map((f) => `<option value="${esc(f)}" ${cfg.font_family === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
            <label class="full">Main Headline <textarea name="headline" rows="2" ${canEdit ? '' : 'disabled'}>${esc(cfg.headline || '')}</textarea></label>
            <label class="full">Subtitle / Description <textarea name="subtitle" rows="2" ${canEdit ? '' : 'disabled'}>${esc(cfg.subtitle || '')}</textarea></label>
            <label>New Account Tab Label <input name="tab_new_label" value="${esc(cfg.tab_new_label || 'New Account')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Login Tab Label <input name="tab_login_label" value="${esc(cfg.tab_login_label || 'Password Login')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Forgot Tab Label <input name="tab_forgot_label" value="${esc(cfg.tab_forgot_label || 'Forgot Password')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Login Button Text <input name="cta_login_label" value="${esc(cfg.cta_login_label || 'Sign In')}" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Verify Button Text <input name="cta_verify_label" value="${esc(cfg.cta_verify_label || 'Send Real Verification Email')}" ${canEdit ? '' : 'disabled'}></label>
            <label style="flex-direction:row;align-items:center;gap:8px" class="full">
              <input type="checkbox" name="notice_enabled" ${cfg.notice_enabled ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Show Notice Banner on Login Page
            </label>
            <label class="full">Notice Banner Text <input name="notice_text" value="${esc(cfg.notice_text || '')}" placeholder="e.g. Festival offer live after login!" ${canEdit ? '' : 'disabled'}></label>

            <div class="full" style="margin-top:8px"><strong style="font-size:0.9rem">4 Login Page Photos (Upload or Paste URL)</strong></div>
            ${photos.map((ph, i) => `
              <div class="photo-edit-card">
                <img id="lp-prev-${i}" src="${esc(ph.url)}" alt="${esc(ph.alt || '')}">
                <label>Photo ${i + 1} URL <input name="photo_url_${i}" id="lp-url-${i}" value="${esc(ph.url)}" ${canEdit ? '' : 'disabled'}></label>
                <label>Caption / Alt <input name="photo_alt_${i}" value="${esc(ph.alt || '')}" ${canEdit ? '' : 'disabled'}></label>
                ${canEdit ? `<input type="file" id="lp-file-${i}" accept="image/*" style="font-size:0.78rem">` : ''}
              </div>`).join('')}

            ${canEdit ? '<button type="submit" class="btn btn-primary full">Save & Publish Login Page Live</button>' : ''}
          </form>
        </div>`;
      if (canEdit) {
        [0, 1, 2, 3].forEach((i) => wireImageUpload(`#lp-file-${i}`, `#lp-url-${i}`, `#lp-prev-${i}`));
      }
      bindSaveAndReset((fd) => ({
        brand_mark: fd.get('brand_mark'),
        brand_name: fd.get('brand_name'),
        brand_tagline: fd.get('brand_tagline'),
        font_family: fd.get('font_family'),
        headline: fd.get('headline'),
        subtitle: fd.get('subtitle'),
        tab_new_label: fd.get('tab_new_label'),
        tab_login_label: fd.get('tab_login_label'),
        tab_forgot_label: fd.get('tab_forgot_label'),
        cta_verify_label: fd.get('cta_verify_label'),
        cta_login_label: fd.get('cta_login_label'),
        notice_enabled: fd.get('notice_enabled') === 'on',
        notice_text: fd.get('notice_text'),
        photos: [0, 1, 2, 3].map((i) => ({ url: fd.get(`photo_url_${i}`), alt: fd.get(`photo_alt_${i}`) })),
      }));
      return;
    }

    if (pageKey === 'religion') {
      const cards = cfg.cards || {};
      const faiths = ['hindu', 'muslim', 'sikh', 'christian'];
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Pages Studio · Religion Selection Screen</h2>
            <p class="muted">Edit the onboarding headline and each of the 4 tradition cards (Hindu, Muslim, Sikh, Christian).</p>
          </div>
          ${resetBtn}
        </div>
        ${lockHtml}
        <div class="panel-card">
          <form id="page-studio-form" class="form-grid">
            <label class="full">Screen Headline <input name="headline" value="${esc(cfg.headline || '')}" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Screen Subtitle <textarea name="subtitle" rows="2" ${canEdit ? '' : 'disabled'}>${esc(cfg.subtitle || '')}</textarea></label>
            ${faiths.map((f) => {
              const c = cards[f] || {};
              return `
                <div class="photo-edit-card">
                  <strong style="text-transform:uppercase;font-size:0.8rem;color:var(--accent)">${f} Card</strong>
                  <img id="rel-prev-${f}" src="${esc(c.image || '')}" alt="${f}">
                  <label>Image URL <input name="img_${f}" id="rel-url-${f}" value="${esc(c.image || '')}" ${canEdit ? '' : 'disabled'}></label>
                  ${canEdit ? `<input type="file" id="rel-file-${f}" accept="image/*" style="font-size:0.78rem">` : ''}
                  <label>Tagline <input name="tag_${f}" value="${esc(c.tag || '')}" ${canEdit ? '' : 'disabled'}></label>
                  <label>Title <input name="title_${f}" value="${esc(c.title || '')}" ${canEdit ? '' : 'disabled'}></label>
                  <label>Description <textarea name="desc_${f}" rows="2" ${canEdit ? '' : 'disabled'}>${esc(c.desc || '')}</textarea></label>
                </div>`;
            }).join('')}
            ${canEdit ? '<button type="submit" class="btn btn-primary full">Save & Publish Religion Screen</button>' : ''}
          </form>
        </div>`;
      if (canEdit) {
        faiths.forEach((f) => wireImageUpload(`#rel-file-${f}`, `#rel-url-${f}`, `#rel-prev-${f}`));
      }
      bindSaveAndReset((fd) => {
        const nextCards = {};
        faiths.forEach((f) => {
          nextCards[f] = {
            image: fd.get(`img_${f}`),
            tag: fd.get(`tag_${f}`),
            title: fd.get(`title_${f}`),
            desc: fd.get(`desc_${f}`),
          };
        });
        return { headline: fd.get('headline'), subtitle: fd.get('subtitle'), cards: nextCards };
      });
      return;
    }

    if (pageKey === 'home') {
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Pages Studio · Home & Places Page</h2>
            <p class="muted">Control the top announcement banner, custom hero title override, and stat labels. Leave heading blank to keep auto-translated text.</p>
          </div>
          ${resetBtn}
        </div>
        ${lockHtml}
        <div class="panel-card">
          <form id="page-studio-form" class="form-grid">
            <label style="flex-direction:row;align-items:center;gap:8px" class="full">
              <input type="checkbox" name="announcement_enabled" ${cfg.announcement_enabled ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Show Top Announcement Banner on Home Page
            </label>
            <label class="full">Announcement Text <input name="announcement_text" value="${esc(cfg.announcement_text || '')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Banner Color Tone
              <select name="announcement_tone" ${canEdit ? '' : 'disabled'}>
                ${['emerald', 'saffron', 'dark'].map((t) => `<option value="${t}" ${cfg.announcement_tone === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </label>
            <label>Stat 1 Label <input name="stat_spaces_label" value="${esc(cfg.stat_spaces_label || 'Verified Spaces')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Stat 2 Label <input name="stat_coupons_label" value="${esc(cfg.stat_coupons_label || 'Active Coupons')}" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Custom Places Heading Override (optional) <input name="places_heading_override" value="${esc(cfg.places_heading_override || '')}" placeholder="Leave blank for auto-faith/language heading" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Custom Places Subtitle Override (optional) <textarea name="places_subtitle_override" rows="2" placeholder="Leave blank for default" ${canEdit ? '' : 'disabled'}>${esc(cfg.places_subtitle_override || '')}</textarea></label>
            ${canEdit ? '<button type="submit" class="btn btn-primary full">Save & Publish Home Settings</button>' : ''}
          </form>
        </div>`;
      bindSaveAndReset((fd) => ({
        announcement_enabled: fd.get('announcement_enabled') === 'on',
        announcement_text: fd.get('announcement_text'),
        announcement_tone: fd.get('announcement_tone'),
        stat_spaces_label: fd.get('stat_spaces_label'),
        stat_coupons_label: fd.get('stat_coupons_label'),
        places_heading_override: fd.get('places_heading_override'),
        places_subtitle_override: fd.get('places_subtitle_override'),
      }));
      return;
    }

    if (pageKey === 'contact') {
      root.innerHTML = `
        <div class="admin-toolbar">
          <div>
            <h2>Pages Studio · Contact & Social Links</h2>
            <p class="muted">Set your real WhatsApp number, Instagram profile link, YouTube, Facebook, phone & email. Shown live on both Home Page and Contact Us modal.</p>
          </div>
          ${resetBtn}
        </div>
        ${lockHtml}
        <div class="panel-card">
          <div class="social-pills" style="margin-bottom:14px">${socialButtonsHtml(cfg)}</div>
          <form id="page-studio-form" class="form-grid">
            <label style="flex-direction:row;align-items:center;gap:8px" class="full">
              <input type="checkbox" name="enabled" ${cfg.enabled !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Show Connect With Us Strip on Home Page
            </label>
            <label class="full">Section Heading <input name="heading" value="${esc(cfg.heading || 'Connect With FaithConnect')}" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Subtitle <textarea name="subtitle" rows="2" ${canEdit ? '' : 'disabled'}>${esc(cfg.subtitle || '')}</textarea></label>
            <label>WhatsApp Number (with country code, e.g. 919876543210) <input name="whatsapp" value="${esc(cfg.whatsapp || '')}" placeholder="919876543210" ${canEdit ? '' : 'disabled'}></label>
            <label>Pre-filled WhatsApp Greeting <input name="whatsapp_message" value="${esc(cfg.whatsapp_message || 'Namaste FaithConnect! I have a question.')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Instagram Profile URL <input name="instagram_url" value="${esc(cfg.instagram_url || '')}" placeholder="https://instagram.com/yourhandle" ${canEdit ? '' : 'disabled'}></label>
            <label>Instagram Label / Handle <input name="instagram_handle" value="${esc(cfg.instagram_handle || '@faithconnect')}" placeholder="@faithconnect" ${canEdit ? '' : 'disabled'}></label>
            <label>YouTube Channel URL (optional) <input name="youtube_url" value="${esc(cfg.youtube_url || '')}" placeholder="https://youtube.com/@..." ${canEdit ? '' : 'disabled'}></label>
            <label>Facebook Page URL (optional) <input name="facebook_url" value="${esc(cfg.facebook_url || '')}" placeholder="https://facebook.com/..." ${canEdit ? '' : 'disabled'}></label>
            <label>Support Email <input name="email" type="email" value="${esc(cfg.email || 'the0007clock@gmail.com')}" ${canEdit ? '' : 'disabled'}></label>
            <label>Support Phone (optional) <input name="phone" value="${esc(cfg.phone || '')}" placeholder="+91 98765 43210" ${canEdit ? '' : 'disabled'}></label>
            <label class="full">Support Hours <input name="hours" value="${esc(cfg.hours || '8:00 AM – 9:00 PM IST (Mon–Sun)')}" ${canEdit ? '' : 'disabled'}></label>
            ${canEdit ? '<button type="submit" class="btn btn-primary full">Save & Publish Contact & Social Links Live</button>' : ''}
          </form>
        </div>`;
      bindSaveAndReset((fd) => ({
        enabled: fd.get('enabled') === 'on',
        heading: fd.get('heading'),
        subtitle: fd.get('subtitle'),
        whatsapp: fd.get('whatsapp'),
        whatsapp_message: fd.get('whatsapp_message'),
        instagram_url: fd.get('instagram_url'),
        instagram_handle: fd.get('instagram_handle'),
        youtube_url: fd.get('youtube_url'),
        facebook_url: fd.get('facebook_url'),
        email: fd.get('email'),
        phone: fd.get('phone'),
        hours: fd.get('hours'),
      }));
      return;
    }

    // Store / Clergy / Services generic header & banner editor
    const titleMap = { store: 'Store Header & Promo Strip', clergy: 'Pandit Ji / Clergy Header', services: 'Ceremony Packages Header' };
    root.innerHTML = `
      <div class="admin-toolbar">
        <div>
          <h2>Pages Studio · ${esc(titleMap[pageKey] || pageKey)}</h2>
          <p class="muted">Add an optional announcement banner or override the default heading & subtitle for this page.</p>
        </div>
        ${resetBtn}
      </div>
      ${lockHtml}
      <div class="panel-card">
        <form id="page-studio-form" class="form-grid">
          <label style="flex-direction:row;align-items:center;gap:8px" class="full">
            <input type="checkbox" name="banner_enabled" ${cfg.banner_enabled ? 'checked' : ''} ${canEdit ? '' : 'disabled'}> Show Banner Strip on This Page
          </label>
          <label class="full">Banner Message <input name="banner_text" value="${esc(cfg.banner_text || '')}" ${canEdit ? '' : 'disabled'}></label>
          <label class="full">Custom Heading Override (optional) <input name="heading_override" value="${esc(cfg.heading_override || '')}" placeholder="Leave blank for auto-faith/language heading" ${canEdit ? '' : 'disabled'}></label>
          <label class="full">Custom Subtitle Override (optional) <textarea name="subtitle_override" rows="2" placeholder="Leave blank for default" ${canEdit ? '' : 'disabled'}>${esc(cfg.subtitle_override || '')}</textarea></label>
          ${canEdit ? `<button type="submit" class="btn btn-primary full">Save & Publish ${esc(titleMap[pageKey] || pageKey)}</button>` : ''}
        </form>
      </div>`;
    bindSaveAndReset((fd) => ({
      banner_enabled: fd.get('banner_enabled') === 'on',
      banner_text: fd.get('banner_text'),
      heading_override: fd.get('heading_override'),
      subtitle_override: fd.get('subtitle_override'),
    }));
  }

  function openVendorEditor(existing) {
    const isEdit = Boolean(existing);
    const v = existing || { name: '', business_name: '', category: 'Puja Kits & Samagri', religion: state.faith, phone: '', email: '', address: '', photo: '/assets/essentials.jpg', rating: 4.8, verified: 1, status: 'online', notes: '' };
    showModal(`
      <h2>${isEdit ? 'Edit Vendor Partner' : 'Add New Vendor'}</h2>
      <form id="vendor-edit-form" class="form-grid" style="margin-top:12px">
        <div class="full upload-row">
          <img id="vnd-preview" src="${esc(v.photo || '/assets/essentials.jpg')}" class="avatar">
          <div style="flex:1">
            <label>Photo / Logo URL <input name="photo" id="vnd-photo-url" value="${esc(v.photo)}"></label>
            <input type="file" id="vnd-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem">
          </div>
        </div>
        <label>Business / Shop Name <input name="business_name" value="${esc(v.business_name)}" required></label>
        <label>Owner / Contact Name <input name="name" value="${esc(v.name)}" required></label>
        <label>Category <input name="category" value="${esc(v.category)}" placeholder="Samagri, Brassware, Flowers..."></label>
        <label>Faith Scope <select name="religion">${['all', 'hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${v.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Phone <input name="phone" value="${esc(v.phone)}"></label>
        <label>Email <input name="email" type="email" value="${esc(v.email)}"></label>
        <label>Rating (1–5) <input name="rating" type="number" step="0.1" min="1" max="5" value="${v.rating}"></label>
        <label>Status <select name="status">${['online', 'offline', 'pending'].map((st) => `<option value="${st}" ${v.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select></label>
        <label class="full">Address <input name="address" value="${esc(v.address)}"></label>
        <label class="full">Notes <textarea name="notes">${esc(v.notes)}</textarea></label>
        <label style="flex-direction:row;align-items:center;gap:8px" class="full"><input type="checkbox" name="verified" ${v.verified ? 'checked' : ''}> Verified Vendor Badge</label>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Vendor' : 'Add Vendor'}</button>
      </form>
    `);
    wireImageUpload('#vnd-photo-file', '#vnd-photo-url', '#vnd-preview');
    $('#vendor-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api(isEdit ? `/api/admin/vendors/${v.id}` : '/api/admin/vendors', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...Object.fromEntries(fd.entries()),
          rating: Number(fd.get('rating') || 4.8),
          verified: fd.get('verified') === 'on',
        }),
      });
      closeModal(); toast('Vendor saved!', 'success'); await loadAdminPanel();
    };
  }

  function openCouponRuleEditor(existing) {
    const isEdit = Boolean(existing);
    const r = existing || { label: '', religion: 'all', pct: 5, weight: 1, rarity_tier: 'Rare', validity_days: 15, prefix: 'FC', active: 1 };
    showModal(`
      <h2>${isEdit ? 'Edit Reward Rule' : 'Add Check-In Reward Rule'}</h2>
      <p class="muted" style="margin-bottom:8px">Tip: Keep total pool weights summing to <strong>100</strong> so each weight equals the exact % chance (e.g. <strong>1</strong> = 1% / 1 in 100 · <strong>0.1</strong> = 0.1% / 1 in 1,000).</p>
      <div class="odds-preset-row" style="margin-bottom:12px">
        <button type="button" class="chip-btn" data-rpreset="Common|60|2">Common (60% · 2%)</button>
        <button type="button" class="chip-btn" data-rpreset="Uncommon|20|5">Uncommon (20% · 5%)</button>
        <button type="button" class="chip-btn" data-rpreset="Rare|1|10">Rare (1 in 100 · 10%)</button>
        <button type="button" class="chip-btn" data-rpreset="Epic|0.1|25">Epic (1 in 1,000 · 25%)</button>
        <button type="button" class="chip-btn" data-rpreset="Legendary|0.01|50">Legendary (1 in 10,000 · 50%)</button>
      </div>
      <form id="rule-edit-form" class="form-grid">
        <label class="full">Reward Label <input name="label" id="rule-label" value="${esc(r.label)}" placeholder="e.g. Epic 25% Blessing Jackpot" required></label>
        <label>Discount % (0–90) <input type="number" name="pct" id="rule-pct" min="0" max="90" value="${r.pct}" required></label>
        <label>Rarity Weight (min 0.01) <input type="number" step="0.01" name="weight" id="rule-weight" min="0.01" value="${r.weight}" required></label>
        <label>Rarity Tier <select name="rarity_tier" id="rule-tier">${['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'None'].map((t) => `<option value="${t}" ${r.rarity_tier === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Validity (Days) <input type="number" name="validity_days" min="0" value="${r.validity_days}"></label>
        <label>Code Prefix <input name="prefix" value="${esc(r.prefix)}" maxlength="8" placeholder="FC"></label>
        <label>Faith Scope <select name="religion">${['all', 'hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${r.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label style="flex-direction:row;align-items:center;gap:8px" class="full"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> Active in Live Check-In Pool</label>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Reward Rule' : 'Create Reward Rule'}</button>
      </form>
    `);
    $$('[data-rpreset]').forEach((btn) => (btn.onclick = () => {
      const [tier, w, pct] = btn.dataset.rpreset.split('|');
      $('#rule-tier').value = tier;
      $('#rule-weight').value = w;
      $('#rule-pct').value = pct;
      if (!$('#rule-label').value.trim()) $('#rule-label').value = `${tier} ${pct}% Reward`;
    }));
    $('#rule-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      await api(isEdit ? `/api/admin/coupon-rules/${r.id}` : '/api/admin/coupon-rules', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify({
          label: fd.get('label'), pct: Number(fd.get('pct')), weight: Number(fd.get('weight')),
          rarity_tier: fd.get('rarity_tier'), validity_days: Number(fd.get('validity_days')),
          prefix: fd.get('prefix'), religion: fd.get('religion'), active: fd.get('active') === 'on',
        }),
      });
      closeModal(); toast('Reward rule saved!', 'success'); await loadAdminPanel();
    };
  }

  function openPromoEditor(existing) {
    const isEdit = Boolean(existing);
    const defaultExp = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const p = existing || { code: '', pct: 10, min_order: 200, max_uses: 100, expires_at: defaultExp, religion: 'all', active: 1, notes: '' };
    showModal(`
      <h2>${isEdit ? `Edit Promo ${esc(p.code)}` : 'Create Promo Code'}</h2>
      <form id="promo-edit-form" class="form-grid" style="margin-top:12px">
        <label>Promo Code <input name="code" value="${esc(p.code)}" ${isEdit ? 'readonly' : 'required'} placeholder="e.g. DIWALI15"></label>
        <label>Discount % <input type="number" name="pct" min="1" max="90" value="${p.pct}" required></label>
        <label>Min Order (₹) <input type="number" name="min_order" min="0" value="${p.min_order}"></label>
        <label>Max Uses <input type="number" name="max_uses" min="1" value="${p.max_uses}"></label>
        <label>Expiry Date <input type="date" name="expires_at" value="${esc(p.expires_at)}" required></label>
        <label>Faith Scope <select name="religion">${['all', 'hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${p.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label class="full">Notes <input name="notes" value="${esc(p.notes)}"></label>
        <label style="flex-direction:row;align-items:center;gap:8px" class="full"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Active at Checkout</label>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Promo' : 'Publish Promo Code'}</button>
      </form>
    `);
    $('#promo-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(isEdit ? `/api/admin/promo-codes/${p.id}` : '/api/admin/promo-codes', {
          method: isEdit ? 'PATCH' : 'POST',
          body: JSON.stringify({
            code: fd.get('code'), pct: Number(fd.get('pct')), min_order: Number(fd.get('min_order')),
            max_uses: Number(fd.get('max_uses')), expires_at: fd.get('expires_at'),
            religion: fd.get('religion'), notes: fd.get('notes'), active: fd.get('active') === 'on',
          }),
        });
        closeModal(); toast('Promo code saved!', 'success'); await loadAdminPanel(); await loadAllData();
      } catch (err) { toast(err.message, 'error'); }
    };
  }

  // ============================================================
  // STATIC EVENT BINDINGS
  // ============================================================
  function switchAuthMode(mode) {
    $$('.auth-tab').forEach((b) => b.classList.toggle('active', b.dataset.authMode === mode));
    $('#form-send-verify').classList.toggle('hidden', mode !== 'verify');
    $('#form-login-password').classList.toggle('hidden', mode !== 'password');
    $('#form-forgot-password').classList.toggle('hidden', mode !== 'forgot');
  }

  function bindStaticEvents() {
    $$('.auth-tab').forEach((btn) => (btn.onclick = () => switchAuthMode(btn.dataset.authMode)));
    $('#btn-go-forgot').onclick = () => switchAuthMode('forgot');

    // Real Firebase Auth Email Verification Signup (no fake preview links!)
    $('#form-send-verify').onsubmit = async (e) => {
      e.preventDefault();
      const name = $('#verify-name').value.trim();
      const phone = $('#verify-phone').value.trim();
      const email = $('#verify-email').value.trim();
      const password = $('#verify-password').value;
      const box = $('#verify-link-preview');
      const btn = $('#btn-send-real-verify');
      btn.disabled = true;
      btn.textContent = 'Sending verification email...';
      try {
        if (!window.FaithFirebase?.registerAndSendEmail) {
          throw new Error('Firebase Auth is still loading. Please wait 2 seconds and try again.');
        }
        const fbRes = await window.FaithFirebase.registerAndSendEmail(email, password);
        if (!fbRes.ok) {
          throw new Error(fbRes.message || 'Could not send verification email from Firebase.');
        }
        const apiRes = await api('/api/auth/register-real', {
          method: 'POST',
          body: JSON.stringify({ name, phone, email, password, idToken: fbRes.idToken }),
        });
        if (apiRes.verified && apiRes.user) {
          toast('Email verified! Welcome to FaithConnect.', 'success');
          return handleAuthenticated(apiRes.user);
        }
        box.innerHTML = `
          <div><strong>Real verification email sent to ${esc(email)}!</strong></div>
          <div style="font-size:0.82rem;margin:5px 0">Open your inbox (and check Spam/Promotions), tap the Firebase verification link, then click below:</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <button type="button" class="btn btn-primary btn-sm" id="btn-check-verified">I Verified My Email — Continue</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-resend-verify">Resend Email</button>
          </div>
        `;
        box.classList.remove('hidden');
        toast(`Verification link emailed to ${email}!`, 'success');

        $('#btn-check-verified').onclick = async () => {
          try {
            const rl = await window.FaithFirebase.reloadAndGetIdToken();
            if (!rl.ok) return toast(rl.error, 'error');
            const confirmRes = await api('/api/auth/confirm-firebase-email', {
              method: 'POST',
              body: JSON.stringify({ idToken: rl.idToken }),
            });
            toast('Email verified successfully!', 'success');
            handleAuthenticated(confirmRes.user);
          } catch (err) { toast(err.message, 'error'); }
        };
        $('#btn-resend-verify').onclick = async () => {
          const rs = await window.FaithFirebase.resendEmailVerification().catch((x) => ({ ok: false, error: x.message }));
          toast(rs.ok ? 'Verification email resent!' : (rs.error || 'Could not resend.'), rs.ok ? 'success' : 'error');
        };
      } catch (err) {
        if (err.data && err.data.requirePassword) {
          switchAuthMode('password');
          $('#login-identifier').value = email;
        }
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Real Verification Email';
      }
    };

    // Password Login (local backend for Master Admin/Sub-Admins + Firebase Auth fallback for real-verified users)
    $('#form-login-password').onsubmit = async (e) => {
      e.preventDefault();
      const identifier = $('#login-identifier').value.trim();
      const password = $('#login-password').value;
      try {
        const { user } = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, password }),
        });
        return handleAuthenticated(user);
      } catch (localErr) {
        if (identifier.includes('@') && window.FaithFirebase?.signInFirebase) {
          const fbRes = await window.FaithFirebase.signInFirebase(identifier, password);
          if (fbRes.ok) {
            if (!fbRes.emailVerified) {
              toast('Please verify your email from your inbox before logging in.', 'error');
              return;
            }
            try {
              const sess = await api('/api/auth/firebase-login', {
                method: 'POST',
                body: JSON.stringify({ idToken: fbRes.idToken }),
              });
              return handleAuthenticated(sess.user);
            } catch (e2) { return toast(e2.message, 'error'); }
          }
        }
        toast(localErr.message, 'error');
      }
    };

    // Real Forgot Password via Firebase Auth inbox email (no fake link on screen!)
    $('#form-forgot-password').onsubmit = async (e) => {
      e.preventDefault();
      const email = $('#forgot-email').value.trim();
      try {
        const box = $('#reset-link-preview');
        if (window.FaithFirebase?.trySendPasswordReset) {
          const fbRes = await window.FaithFirebase.trySendPasswordReset(email);
          if (fbRes.ok) {
            box.innerHTML = `<strong>Real password reset email sent to ${esc(email)}.</strong><div style="font-size:0.82rem;margin-top:4px">Open your inbox (and Spam folder), click the link to set your new password, then sign in on Password Login.</div>`;
            box.classList.remove('hidden');
            toast('Password reset email sent!', 'success');
            return;
          }
        }
        const res = await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
        box.innerHTML = `<div>${esc(res.message)}</div>`;
        box.classList.remove('hidden');
        toast(res.message, 'success');
      } catch (err) { toast(err.message, 'error'); }
    };

    // Religion picker (+ mirrors customer profile to Firestore when enabled)
    $$('[data-select-faith]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const { user } = await api('/api/auth/religion', { method: 'PATCH', body: JSON.stringify({ religion: btn.dataset.selectFaith }) });
          window.FaithFirebase?.syncCustomerProfile?.(user);
          toast(`Switched to ${window.FAITH_CONFIG[user.religion].en.subtitle}`, 'success');
          handleAuthenticated(user);
        } catch (err) { toast(err.message, 'error'); }
      };
    });

    // Header actions (EN -> HI -> UR cycle + top-right Theme button + top-left Menu drawer)
    const openSideMenu = () => $('#side-nav-drawer')?.classList.remove('hidden');
    const closeSideMenu = () => $('#side-nav-drawer')?.classList.add('hidden');
    if ($('#btn-side-menu')) $('#btn-side-menu').onclick = openSideMenu;
    $$('[data-close-side-menu]').forEach((el) => (el.onclick = closeSideMenu));
    $$('[data-drawer-tab]').forEach((btn) => (btn.onclick = () => {
      closeSideMenu();
      switchTab(btn.dataset.drawerTab);
    }));
    if ($('#drawer-locate-btn')) $('#drawer-locate-btn').onclick = () => { closeSideMenu(); window.__fcLocate?.(true); };
    if ($('#drawer-faith-btn')) $('#drawer-faith-btn').onclick = () => { closeSideMenu(); showReligionScreen(); };
    if ($('#drawer-theme-btn')) $('#drawer-theme-btn').onclick = () => { closeSideMenu(); openThemeStudio(); };
    if ($('#drawer-contact-btn')) {
      $('#drawer-contact-btn').onclick = () => {
        closeSideMenu();
        openContactModal();
      };
    }
    if ($('#drawer-logout-btn')) $('#drawer-logout-btn').onclick = () => { closeSideMenu(); $('#btn-logout')?.click(); };
    if ($('#location-pill')) $('#location-pill').onclick = () => window.__fcLocate?.(true);

    $$('.nav-btn').forEach((btn) => (btn.onclick = () => switchTab(btn.dataset.tab)));
    $('#nav-brand-link').onclick = (e) => { e.preventDefault(); switchTab('home'); };
    $('#btn-switch-faith').onclick = () => showReligionScreen();
    $('#btn-open-theme').onclick = openThemeStudio;
    $('#btn-lang-toggle').onclick = () => {
      state.lang = state.lang === 'en' ? 'hi' : state.lang === 'hi' ? 'ur' : 'en';
      localStorage.setItem('fc_lang', state.lang);
      applyFaithTheme();
      renderHome();
      renderPlaces();
      renderClergy();
    };
    $('#btn-prayer-alerts').onclick = async () => {
      if (!state.alertsEnabled) {
        if ('Notification' in window && Notification.permission === 'default') {
          await Notification.requestPermission().catch(() => {});
        }
        state.alertsEnabled = true;
        localStorage.setItem('fc_alerts', 'true');
        toast('Prayer & Aarti alerts turned ON! You will be notified 15 min before events.', 'success');
      } else {
        state.alertsEnabled = false;
        localStorage.setItem('fc_alerts', 'false');
        toast('Prayer alerts turned off.');
      }
      updateAlertsButton();
    };
    $('#btn-logout').onclick = async () => {
      if (state.adminES) { state.adminES.close(); state.adminES = null; }
      window.FaithFirebase?.signOut?.();
      await api('/api/auth/logout', { method: 'POST' });
      state.user = null;
      showAuthScreen();
    };

    // Searches & voice search
    $('#clergy-search').oninput = (e) => { state.clergySearch = e.target.value; renderClergy(); };
    $('#store-search').oninput = (e) => { state.storeSearch = e.target.value; renderStore(); };
    $('#community-search').oninput = (e) => { state.communitySearch = e.target.value; renderCommunity(); };
    $('#btn-new-post').onclick = openNewPostModal;
    $$('[data-voice-target]').forEach((btn) => (btn.onclick = () => startVoiceSearch(btn.dataset.voiceTarget, btn)));

    // Admin tabs
    $$('.admin-tab').forEach((btn) => (btn.onclick = () => { state.activeAdminTab = btn.dataset.adminTab; renderAdminTab(); }));

    // Cart & Modal
    $('#btn-open-cart').onclick = openDrawer;
    $$('[data-close-drawer]').forEach((el) => (el.onclick = closeDrawer));
    $('#btn-apply-coupon').onclick = applyCartCoupon;
    $('#btn-checkout').onclick = checkoutCart;
    $$('[data-close-modal]').forEach((el) => (el.onclick = closeModal));
  }

  boot();

  if (!window.__fcSessionTimer) {
    window.__fcSessionTimer = setInterval(() => {
      const el = document.getElementById('live-session-dur');
      if (el && typeof state !== 'undefined' && state.sessionStartedAt) {
        const diff = Date.now() - new Date(state.sessionStartedAt).getTime();
        el.textContent = formatDuration(diff);
      }
    }, 1000);
  }

})();
