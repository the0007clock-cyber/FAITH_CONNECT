(() => {
  const ALL_PERMISSIONS = [
    { key: 'places', label: 'Places & Live Timings' },
    { key: 'clergy', label: 'Pandit Ji / Clergy' },
    { key: 'services', label: 'Ceremony Packages' },
    { key: 'essentials', label: 'Store Products' },
    { key: 'bookings', label: 'Bookings' },
    { key: 'orders', label: 'Orders' },
    { key: 'coupons', label: 'Coupons' },
    { key: 'community', label: 'Community Feed' },
    { key: 'customers', label: 'Customers & Leads' },
  ];

  const state = {
    user: null,
    faith: 'hindu',
    lang: 'en',
    activeTab: 'places',
    activeAdminTab: 'overview',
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

    es.addEventListener('payments_updated', (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (Array.isArray(data.methods)) {
          state.paymentMethods = data.methods;
          renderPaymentDropdown();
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
    bindStaticEvents();
    updateAlertsButton();
    saveCart();

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.location = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: 'Your GPS location' };
          $('#location-pill').textContent = state.location.label;
          if (state.map) state.map.setView([state.location.lat, state.location.lng], 13);
          if (state.user && state.user.religion) {
            renderPlaces();
            renderClergy();
          }
        },
        () => { $('#location-pill').textContent = state.location.label; }
      );
    }
    $('#location-pill').textContent = state.location.label;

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
    $('#nav-admin').classList.toggle('hidden', !isAdmin);
    $('#header-user-name').textContent = user.name;

    applyFaithTheme();
    await loadAllData();
    connectAdminStream();
    switchTab(state.activeTab === 'admin' && !isAdmin ? 'places' : state.activeTab);
    startCountdownLoop();
  }

  function applyFaithTheme() {
    document.body.dataset.faith = state.faith;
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
  }

  async function loadAllData() {
    const [faithData, payRes, coupons, bookings, orders] = await Promise.all([
      api(`/api/faith-data?religion=${encodeURIComponent(state.faith)}`),
      api('/api/payments/public').catch(() => ({ methods: [] })),
      api('/api/coupons/mine').catch(() => ({ coupons: [] })),
      api('/api/bookings/mine').catch(() => ({ bookings: [] })),
      api('/api/orders/mine').catch(() => ({ orders: [] })),
    ]);
    state.data = faithData;
    state.paymentMethods = payRes.methods || [];
    state.myCoupons = coupons.coupons || [];
    state.myBookings = bookings.bookings || [];
    state.myOrders = orders.orders || [];
    state.storeCategory = 'All';

    applyFeatureFlags(faithData.features || state.features);
    renderPlaces();
    renderClergy();
    renderStore();
    renderServices();
    renderCommunity();
    renderAccount();
    renderPublicTeam();
    renderPaymentDropdown();
    $('#places-count').textContent = String(state.data.places.length);
    $('#coupons-count').textContent = String(state.myCoupons.filter((c) => !c.used).length);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab-section').forEach((s) => s.classList.toggle('active', s.id === `tab-${tab}`));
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
    rec.lang = state.lang === 'hi' ? 'hi-IN' : 'en-IN';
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
  function ensureMap() {
    if (!state.map && window.L) {
      state.map = L.map('map').setView([state.location.lat, state.location.lng], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(state.map);
    }
  }

  function renderPlaces() {
    ensureMap();
    const t = getFaithText();
    if (state.map) {
      state.markers.forEach((m) => state.map.removeLayer(m));
      state.markers = [];
    }
    const grid = $('#places-grid');
    if (!state.data.places.length) {
      grid.innerHTML = '<div class="panel-card"><p class="muted">No verified spaces added yet.</p></div>';
      return;
    }
    grid.innerHTML = state.data.places.map((p) => {
      const dist = haversineKm(state.location.lat, state.location.lng, p.lat, p.lng);
      if (state.map) {
        state.markers.push(L.marker([p.lat, p.lng]).addTo(state.map).bindPopup(`<strong>${esc(p.name)}</strong><br>${esc(p.event_name)} · ${esc(p.event_time)}`));
      }
      return `
        <article class="card">
          <div class="card-media">
            <img src="${esc(p.image)}" alt="${esc(p.name)}">
            <span class="card-badge">${dist.toFixed(1)} km away</span>
          </div>
          <div class="card-body">
            <h3>${esc(p.name)}</h3>
            <p class="muted" style="font-family:'${esc(p.desc_font || 'Plus Jakarta Sans')}', 'Noto Sans Devanagari', sans-serif">${esc(p.desc)}</p>
            <div class="tag-row">
              <span class="tag">${esc(p.guide_name)}</span>
              ${p.address ? `<span class="tag">${esc(p.address)}</span>` : ''}
            </div>
            <div class="countdown-box">
              <span>${esc(p.event_name)} (${esc(p.event_time)})</span>
              <span class="countdown-time" data-place-id="${p.id}">${timeLeft(p.event_time, p.duration_min)}</span>
            </div>
            <div class="card-actions" data-feature="feature_coupons">
              <button class="btn btn-primary" data-checkin="${p.id}">${esc(t.checkinBtn)}</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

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
            <p class="muted">${esc(c.bio)}</p>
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
            <p class="muted" style="font-size:0.84rem">${esc(p.desc)}</p>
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
      <p class="muted" style="margin:6px 0 12px">${esc(p.desc)}</p>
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
    $('#cart-quick-coupons').innerHTML = activeCoupons.slice(0, 4).map((c) => `<button type="button" class="chip-btn" data-use-coupon="${esc(c.code)}">${esc(c.code)} (${c.pct}% off)</button>`).join('');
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
    const found = state.myCoupons.find((c) => c.code.toUpperCase() === code && !c.used);
    if (!found) { state.appliedCoupon = null; toast('Coupon invalid or already used.', 'error'); }
    else { state.appliedCoupon = found; toast(`Coupon ${found.code} applied!`, 'success'); }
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

  function renderAccount() {
    $('#my-bookings-list').innerHTML = state.myBookings.length ? state.myBookings.map((b) => `
      <div class="list-item">
        <div>
          <strong>${esc(b.service_name)}</strong>
          <div class="muted">${esc(b.clergy_name)} · ${esc(b.booking_date)} at ${esc(b.booking_time)}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
          <span class="tag ${b.status === 'completed' ? 'green' : 'accent'}">${esc(b.status)}</span>
          ${b.clergy_id && !b.reviewed ? `<button class="btn btn-secondary btn-sm" data-rate-booking="${b.id}|${b.clergy_id}|${esc(b.service_name)}">Rate Now</button>` : ''}
        </div>
      </div>
    `).join('') : '<p class="muted">No ceremony bookings yet.</p>';
    $$('[data-rate-booking]').forEach((btn) => (btn.onclick = () => {
      const [bkId, cId, sName] = btn.dataset.rateBooking.split('|');
      openRateModal(Number(cId), Number(bkId), sName);
    }));

    $('#my-orders-list').innerHTML = state.myOrders.length ? state.myOrders.map((o) => `
      <div class="list-item">
        <div>
          <strong>Order #${o.id} · ₹${o.total}</strong>
          <div class="muted" style="font-size:0.82rem">${(o.items || []).map((i) => `${esc(i.name)} (${esc(i.quality)}) ×${i.qty}`).join(', ')} · ${esc(o.payment_mode)}</div>
        </div>
        <span class="tag accent">${esc(o.status)}</span>
      </div>
    `).join('') : '<p class="muted">No store orders yet.</p>';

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
          <p class="muted">${esc(a.bio)}</p>
          <p style="font-size:0.84rem"><strong>Responsibilities:</strong> ${esc(a.responsibilities)}</p>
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
      api('/api/admin/clergy'),
      api('/api/admin/places'),
      api('/api/admin/bookings'),
      api('/api/admin/orders'),
      api('/api/audit-logs'),
      isMaster ? api('/api/admin/payments') : Promise.resolve({ methods: [] }),
    ];
    const [ov, cust, feat, admins, products, clergy, places, bookings, orders, logs, pay] = await Promise.all(calls);
    state.featureItems = feat.items || [];
    state.adminCache = {
      overview: ov.stats,
      religion_counts: cust.religion_counts || {},
      customers: cust.customers || [],
      admins: admins.admins || [],
      payments: pay.methods || [],
      products: products.essentials || [],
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
        <div class="panel-card" style="margin-top:16px">
          <h2>Firebase Connection</h2>
          <div class="tag-row" style="margin-top:8px">
            <span class="tag ${window.FaithFirebase?.ready ? 'green' : 'red'}">${window.FaithFirebase?.ready ? 'SDK Initialized' : 'Loading...'}</span>
            <span class="tag">Project: <code>faithconnect-8cb01</code></span>
            <span class="tag">Analytics: <code>G-CFP9KZD8QB</code></span>
          </div>
          <p class="muted" style="margin-top:8px;font-size:0.84rem">Web SDK is connected for Analytics, Auth verification/reset emails, and Firestore customer mirroring. Enable <strong>Email/Password Auth</strong>, <strong>Authorized Domains</strong>, and <strong>Firestore Database + Security Rules</strong> inside the Firebase Console to activate live email delivery and cloud sync.</p>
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
                <p class="muted">${esc(a.bio)}</p>
                <p style="font-size:0.84rem"><strong>Duties:</strong> ${esc(a.responsibilities)}</p>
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
              <td><strong>${esc(p.name)}</strong></td><td><span class="tag accent">${esc(p.religion)}</span></td><td>${esc(p.event_name)} · ${esc(p.event_time)}</td>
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
        <h2 style="margin-bottom:8px">Orders (${state.adminCache.orders.length})</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>#</th><th>Customer</th><th>Items</th><th>Total & Payment</th><th>Status</th></tr></thead>
          <tbody>${state.adminCache.orders.map((o) => `
            <tr>
              <td>#${o.id}</td><td><strong>${esc(o.user_name)}</strong><div class="muted" style="font-size:0.78rem">${esc(o.address)}</div></td>
              <td>${(o.items || []).map((i) => `${esc(i.name)} (${esc(i.quality)}) ×${i.qty}`).join('<br>')}</td>
              <td>₹${o.total} · ${esc(o.payment_mode)}</td>
              <td>${can('orders') ? `<select data-ord-status="${o.id}">${['placed', 'packed', 'shipped', 'delivered', 'cancelled'].map((st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select>` : esc(o.status)}</td>
            </tr>`).join('')}</tbody>
        </table></div>`;
      $$('[data-bk-status]').forEach((s) => (s.onchange = () => api(`/api/admin/bookings/${s.dataset.bkStatus}`, { method: 'PATCH', body: JSON.stringify({ status: s.value }) }).then(() => toast('Booking updated.'))));
      $$('[data-ord-status]').forEach((s) => (s.onchange = () => api(`/api/admin/orders/${s.dataset.ordStatus}`, { method: 'PATCH', body: JSON.stringify({ status: s.value }) }).then(() => toast('Order updated.'))));
      return;
    }

    if (state.activeAdminTab === 'audit') {
      root.innerHTML = `
        <h2 style="margin-bottom:10px">Security & RBAC Audit Log</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Details</th><th>Result</th></tr></thead>
          <tbody>${state.adminCache.logs.map((l) => `
            <tr class="${l.allowed ? '' : 'blocked-row'}">
              <td style="white-space:nowrap">${esc(l.created_at)}</td>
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
        <label class="full">About / Bio <textarea name="bio">${esc(a.bio)}</textarea></label>
        <label class="full">Actual Work / Duties <textarea name="responsibilities">${esc(a.responsibilities)}</textarea></label>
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
        <label class="full">Description <textarea name="desc">${esc(p.desc)}</textarea></label>
        <label class="full">Highlights ( | separated) <input name="highlights" value="${esc(p.highlights)}"></label>
        <div class="full"><div style="display:flex;justify-content:space-between;margin-bottom:6px"><strong>Quality Variants</strong><button type="button" class="btn btn-secondary btn-sm" id="btn-add-variant">+ Add Quality</button></div><div id="variant-rows"></div></div>
        <button type="submit" class="btn btn-primary full">${isEdit ? 'Save Product' : 'Publish Product'}</button>
      </form>
    `);
    wireImageUpload('#prd-photo-file', '#prd-photo-url', '#prd-preview');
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
        <label class="full">Bio <textarea name="bio">${esc(c.bio)}</textarea></label>
        <button type="submit" class="btn btn-primary full">Save Profile</button>
      </form>
    `);
    wireImageUpload('#clg-photo-file', '#clg-photo-url', '#clg-preview');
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

  function openPlaceEditor(existing) {
    const isEdit = Boolean(existing);
    const fonts = ['Plus Jakarta Sans', 'Fraunces', 'Playfair Display', 'Lora', 'Poppins', 'Cinzel', 'Noto Sans Devanagari'];
    const defaultImgs = { hindu: '/assets/temple.jpg', muslim: '/assets/mosque.jpg', sikh: '/assets/gurudwara.jpg', christian: '/assets/church.jpg' };
    const p = existing || { religion: state.faith, name: '', address: '', desc: '', desc_font: 'Plus Jakarta Sans', event_name: 'Sandhya Aarti', event_time: '18:30', guide_name: '', lat: 28.55, lng: 77.20, image: defaultImgs[state.faith] || '/assets/temple.jpg' };
    showModal(`
      <h2>${isEdit ? 'Edit Place' : 'Add Sacred Place'}</h2>
      <form id="place-edit-form" class="form-grid" style="margin-top:12px">
        <div class="full upload-row"><img id="plc-preview" src="${esc(p.image)}" class="avatar"><div style="flex:1"><label>Image URL <input name="image" id="plc-photo-url" value="${esc(p.image)}"></label><input type="file" id="plc-photo-file" accept="image/*" style="margin-top:6px;font-size:0.8rem"></div></div>
        <label>Name <input name="name" value="${esc(p.name)}" required></label>
        <label>Faith <select name="religion" id="plc-religion">${['hindu', 'muslim', 'sikh', 'christian'].map((f) => `<option value="${f}" ${p.religion === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
        <label>Event <input name="event_name" value="${esc(p.event_name)}"></label>
        <label>Time (HH:MM) <input name="event_time" value="${esc(p.event_time)}"></label>
        <label>Lat <input type="number" step="0.0001" name="lat" value="${p.lat}"></label>
        <label>Lng <input type="number" step="0.0001" name="lng" value="${p.lng}"></label>
        <label class="full">Address <input name="address" value="${esc(p.address)}"></label>
        <label class="full">Guide <input name="guide_name" value="${esc(p.guide_name)}"></label>
        <label class="full">Description Font Style
          <select name="desc_font" id="plc-font">
            ${fonts.map((f) => `<option value="${f}" ${(p.desc_font || 'Plus Jakarta Sans') === f ? 'selected' : ''} style="font-family:'${f}', sans-serif">${f}</option>`).join('')}
          </select>
        </label>
        <label class="full">Description (live font preview below)
          <textarea name="desc" id="plc-desc" style="font-family:'${esc(p.desc_font || 'Plus Jakarta Sans')}', 'Noto Sans Devanagari', sans-serif">${esc(p.desc)}</textarea>
        </label>
        <button type="submit" class="btn btn-primary full">Save Place</button>
      </form>
    `);
    wireImageUpload('#plc-photo-file', '#plc-photo-url', '#plc-preview');
    $('#plc-font').onchange = (e) => {
      $('#plc-desc').style.fontFamily = `'${e.target.value}', 'Noto Sans Devanagari', sans-serif`;
    };
    $('#plc-religion').onchange = (e) => {
      if (!isEdit && defaultImgs[e.target.value]) {
        $('#plc-photo-url').value = defaultImgs[e.target.value];
        $('#plc-preview').src = defaultImgs[e.target.value];
      }
    };
    $('#place-edit-form').onsubmit = async (e) => {
      e.preventDefault();
      await api(isEdit ? `/api/admin/places/${p.id}` : '/api/admin/places', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())),
      });
      closeModal(); toast('Saved!', 'success'); await loadAdminPanel(); await loadAllData();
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

    // Step 1: No-OTP Verification Link Signup
    $('#form-send-verify').onsubmit = async (e) => {
      e.preventDefault();
      const email = $('#verify-email').value.trim();
      try {
        const res = await api('/api/auth/send-verification', {
          method: 'POST',
          body: JSON.stringify({
            name: $('#verify-name').value,
            phone: $('#verify-phone').value,
            email,
          }),
        });
        const box = $('#verify-link-preview');
        box.innerHTML = `
          <div><strong>Demo Email Preview for ${esc(res.email)}:</strong></div>
          <div style="font-size:0.82rem;margin:4px 0">No SMTP connected locally — tap below to verify your email & phone and create your password:</div>
          <a href="${esc(res.verify_url)}" class="btn btn-primary btn-sm" style="margin-top:6px">Tap to Verify Account</a>
        `;
        box.classList.remove('hidden');
        toast('Verification link generated! Tap the button to verify.', 'success');
      } catch (err) {
        if (err.data && err.data.requirePassword) {
          switchAuthMode('password');
          $('#login-identifier').value = email;
        }
        toast(err.message, 'error');
      }
    };

    // Returning Password Login
    $('#form-login-password').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const { user } = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: $('#login-identifier').value, password: $('#login-password').value }),
        });
        handleAuthenticated(user);
      } catch (err) { toast(err.message, 'error'); }
    };

    // Forgot Password via Verified Email Link (+ Firebase Auth Reset Email when enabled)
    $('#form-forgot-password').onsubmit = async (e) => {
      e.preventDefault();
      const email = $('#forgot-email').value.trim();
      try {
        const res = await api('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        let fbNote = '';
        if (window.FaithFirebase?.trySendPasswordReset) {
          const fbRes = await window.FaithFirebase.trySendPasswordReset(email);
          fbNote = fbRes.ok
            ? '<div style="color:var(--success);font-size:0.82rem;margin-top:4px">Firebase also sent a password reset email to your inbox.</div>'
            : '';
        }
        const box = $('#reset-link-preview');
        box.innerHTML = `
          <div><strong>Verified Email Reset Link for ${esc(res.email)}:</strong></div>
          <div style="font-size:0.82rem;margin:4px 0">Tap below to set a new password:</div>
          <a href="${esc(res.reset_url)}" class="btn btn-primary btn-sm" style="margin-top:6px">Reset My Password</a>
          ${fbNote}
        `;
        box.classList.remove('hidden');
        toast('Password reset link ready!', 'success');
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

    // Header actions
    $$('.nav-btn').forEach((btn) => (btn.onclick = () => switchTab(btn.dataset.tab)));
    $('#nav-brand-link').onclick = (e) => { e.preventDefault(); switchTab('places'); };
    $('#btn-switch-faith').onclick = () => showReligionScreen();
    $('#btn-lang-toggle').onclick = () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; applyFaithTheme(); renderPlaces(); renderClergy(); };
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
})();
