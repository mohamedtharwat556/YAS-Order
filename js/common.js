/* Shared helpers for all YAS Order pages */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://yqowwxluffpblwiosjyq.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_hp6aLVSHigmdWTG86kTrDg_1hh1X6wr';

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'yas-order-auth' },
  });

  const STAFF_DOMAIN = 'yas.local';
  const STATUSES = ['تم طلبه', 'تم الشحن', 'خرج للتوصيل', 'تم التوصيل', 'تعذر التسليم'];
  const ACTIVE_STATUSES = ['تم طلبه', 'تم الشحن', 'خرج للتوصيل'];
  const STATUS_CLASS = { 'تم طلبه': 's-new', 'تم الشحن': 's-shipped', 'خرج للتوصيل': 's-out', 'تم التوصيل': 's-done', 'تعذر التسليم': 's-failed' };
  const DEVICE_TYPES = ['لابتوب', 'كمبيوتر مكتبي', 'شاشة تفاعلية', 'جهاز POS / كاشير', 'بروجكتور', 'إكسسوارات', 'أخرى'];
  const PAY_METHODS = ['كاش', 'عند الاستلام', 'تحويل بنكي', 'اتفاق بين السيلز والعميل'];
  const PAY_STATUSES = ['غير مدفوع', 'مدفوع جزئيًا', 'مدفوع'];
  const ROLE_LABEL = { admin: 'مدير النظام', sales: 'مبيعات', driver: 'سائق' };
  const ROLE_HOME = { admin: 'sales.html', sales: 'sales.html', driver: 'driver.html' };

  const ICONS = {
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 7.6L12 12.5l8.7-4.9M12 22V12.5"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    users: '<path d="M16 20v-1.5a4 4 0 00-4-4H7a4 4 0 00-4 4V20"/><circle cx="9.5" cy="8" r="3.5"/><path d="M21 20v-1.5a4 4 0 00-3-3.9M16 4.2a3.5 3.5 0 010 7.6"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
    moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    truck: '<path d="M1 6h13v10H1zM14 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/>',
    print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 01-1-1v-6a2 2 0 012-2h14a2 2 0 012 2v6a1 1 0 01-1 1h-2"/><rect x="6" y="14" width="12" height="7"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>',
    refresh: '<path d="M21 12a9 9 0 01-15.5 6.2L3 16M3 12A9 9 0 0118.5 5.8L21 8M21 3v5h-5M3 21v-5h5"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.6 6.6A17 17 0 002 12s4 7 10 7a9.7 9.7 0 004.4-1M9.9 9.9a3 3 0 004.2 4.2"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    nav: '<path d="M3 11l18-8-8 18-2-8z"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.9l7.6-3.8M8.2 13.1l7.6 3.8"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    file: '<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/>',
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((el) => {
      if (!el.dataset.iconDone) { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.dataset.iconDone = '1'; }
    });
  }

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const TZ = 'Africa/Cairo';
  const fmtDateTime = (d) => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '—';
  const fmtDate = (d) => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, dateStyle: 'medium' }).format(new Date(d)) : '—';
  const fmtMoney = (n) => (n === null || n === undefined || n === '') ? '—' : new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 2 }).format(Number(n)) + ' ج.م';
  const fmtNum = (n) => new Intl.NumberFormat('ar-EG-u-nu-latn').format(n);
  function toLocalInput(d) {
    const dt = new Date(d || Date.now());
    const p = (x) => String(x).padStart(2, '0');
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate()) + 'T' + p(dt.getHours()) + ':' + p(dt.getMinutes());
  }
  const isPhone = (v) => /^01[0-9]{9}$/.test(v);
  function normPhone(v) {
    let d = String(v || '').replace(/[^0-9]/g, '');
    if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
    else if (d.length === 10 && d.startsWith('1')) d = '0' + d;
    return d;
  }
  function waLink(phone, text) {
    const p = normPhone(phone);
    return 'https://wa.me/' + (p.startsWith('0') ? '2' + p : p) + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  const safeUrl = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch (e) { return ''; } };
  function mapsHref(o) {
    return safeUrl(o.maplink) || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.address || ''));
  }
  function stars(n) {
    if (!n) return '<span class="muted">—</span>';
    return '<span class="stars" aria-label="' + n + ' من 5">' + '★'.repeat(n) + '<span class="off">' + '★'.repeat(5 - n) + '</span></span>';
  }
  const statusBadge = (s) => '<span class="badge ' + (STATUS_CLASS[s] || '') + '">' + esc(s) + '</span>';
  function payBadge(s) {
    const c = s === 'مدفوع' ? 'paid' : s === 'مدفوع جزئيًا' ? 'partial' : 'unpaid';
    return '<span class="badge plain ' + c + '">' + esc(s) + '</span>';
  }

  let toastWrap;
  function toast(msg, type) {
    if (!toastWrap) { toastWrap = document.createElement('div'); toastWrap.className = 'toast-wrap'; toastWrap.setAttribute('role', 'status'); document.body.appendChild(toastWrap); }
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    toastWrap.appendChild(t);
    setTimeout(() => t.remove(), type === 'error' ? 5200 : 3000);
  }

  function confirmBox(message, okLabel, danger) {
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      d.className = 'narrow';
      d.innerHTML = '<div class="dlg"><div class="dlg-body" style="padding-top:22px"><p style="font-weight:700;font-size:16px"></p></div><div class="dlg-foot"><button class="btn secondary" data-v="0">إلغاء</button><button class="btn ' + (danger ? 'danger' : '') + '" data-v="1"></button></div></div>';
      d.querySelector('p').textContent = message;
      d.querySelector('[data-v="1"]').textContent = okLabel || 'تأكيد';
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { d.close(); resolve(b.dataset.v === '1'); } });
      d.addEventListener('cancel', () => resolve(false));
      d.addEventListener('close', () => d.remove());
      document.body.appendChild(d);
      d.showModal();
    });
  }

  /* theme */
  function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('yas-theme', t); } catch (e) { /* ignore */ } }
  (function initTheme() {
    let t = 'light';
    try { t = localStorage.getItem('yas-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { /* ignore */ }
    document.documentElement.setAttribute('data-theme', t);
  })();
  function bindThemeToggle(btn) {
    if (!btn) return;
    const paint = () => { const dark = document.documentElement.getAttribute('data-theme') === 'dark'; btn.innerHTML = icon(dark ? 'sun' : 'moon'); btn.setAttribute('aria-label', dark ? 'الوضع الفاتح' : 'الوضع الداكن'); };
    paint();
    btn.addEventListener('click', () => { applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); paint(); });
  }

  /* auth */
  async function getProfile(user) {
    const { data, error } = await sb.from('profiles').select('id, full_name, phone, role, active').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function requireRole(roles) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.replace('login.html'); return new Promise(() => {}); }
    let profile = null;
    try { profile = await getProfile(session.user); } catch (e) { profile = null; }
    if (!profile || !profile.active) {
      await sb.auth.signOut();
      location.replace('login.html?e=inactive');
      return new Promise(() => {});
    }
    if (!roles.includes(profile.role)) { location.replace(ROLE_HOME[profile.role] || 'login.html'); return new Promise(() => {}); }
    return { user: session.user, profile };
  }
  async function logout() {
    try { await sb.auth.signOut(); } catch (e) { /* ignore */ }
    location.replace('login.html');
  }
  function loginEmail(v) {
    v = String(v || '').trim().toLowerCase();
    return v.includes('@') ? v : v + '@' + STAFF_DOMAIN;
  }
  function displayLogin(email) { return String(email || '').endsWith('@' + STAFF_DOMAIN) ? email.split('@')[0] : email; }

  function randomPassword(len) {
    len = len || 12;
    const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const buf = new Uint32Array(len); crypto.getRandomValues(buf);
    let out = ''; for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
    return out;
  }
  function download(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function errMsg(e) {
    const m = (e && (e.message || e.error_description)) || '';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'تعذر الاتصال بالخادم، تأكد من الإنترنت وحاول تاني';
    if (/row-level security|permission denied|not allowed|forbidden/i.test(m)) return 'مفيش صلاحية لتنفيذ العملية دي';
    if (/too_many_attempts/.test(m)) return 'محاولات كتير، جرب بعد شوية';
    if (/email exists/.test(m)) return 'اسم المستخدم أو الإيميل مستخدم قبل كده';
    if (/password too short/.test(m)) return 'كلمة المرور لازم تكون 8 أحرف على الأقل';
    if (/bad email/.test(m)) return 'اسم المستخدم غير صالح';
    if (/yourself/.test(m)) return 'مينفعش تعطل أو تقلل صلاحية حسابك أنت';
    return 'حصل خطأ غير متوقع، حاول مرة تانية';
  }

  window.YAS = {
    sb, STATUSES, ACTIVE_STATUSES, STATUS_CLASS, DEVICE_TYPES, PAY_METHODS, PAY_STATUSES, ROLE_LABEL, ROLE_HOME,
    icon, hydrateIcons, esc, $, $$, fmtDate, fmtDateTime, fmtMoney, fmtNum, toLocalInput, isPhone, normPhone, waLink, safeUrl, mapsHref,
    stars, statusBadge, payBadge, toast, confirmBox, bindThemeToggle, requireRole, logout, loginEmail, displayLogin, randomPassword, download, errMsg,
  };
})();
