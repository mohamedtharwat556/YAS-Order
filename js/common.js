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
    chart: '<path d="M3 21h18M5 21v-8M10 21V5M15 21v-6M20 21V9"/>',
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    users: '<path d="M5 4h7v7H5zM3 20v-3h11v3M16 5h4v6h-4M17 16h4v4"/>',
    logout: '<path d="M10 4H4v16h6M14 8l4 4-4 4M18 12H9"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
    sun: '<path d="M8 8h8v8H8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    search: '<path d="M10 4a6 6 0 100 12 6 6 0 000-12zM15 15l6 6"/>',
    check: '<path d="M4 12l5 5L20 6"/>',
    truck: '<path d="M2 6h12v10H2zM14 10h4l4 3v3h-8"/><path d="M6 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM18 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z"/>',
    clock: '<path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5h4"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v1"/>',
    phone: '<path d="M4 4h5l2 5-3 2a12 12 0 005 5l2-3 5 2v5h-3A16 16 0 014 7z"/>',
    pin: '<path d="M12 21L5 12V8l7-5 7 5v4z"/><path d="M10 9h4v4h-4z"/>',
    download: '<path d="M12 3v13M6 11l6 6 6-6M4 21h16"/>',
    copy: '<path d="M8 8h13v13H8zM16 8V3H3v13h5"/>',
    print: '<path d="M7 9V3h10v6M7 17H3V9h18v8h-4M7 14h10v7H7z"/>',
    edit: '<path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4"/>',
    trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15"/>',
    refresh: '<path d="M20 12a8 8 0 01-14 5M4 12a8 8 0 0114-5M18 3v4h-4M6 21v-4h4"/>',
    eye: '<path d="M2 12l4-6h12l4 6-4 6H6z"/><path d="M10 10h4v4h-4z"/>',
    eyeoff: '<path d="M2 12l4-6h12l4 6-4 6H6z"/><path d="M3 21L21 3"/>',
    close: '<path d="M5 5l14 14M19 5L5 19"/>',
    camera: '<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><path d="M12 11a3.5 3.5 0 100 7 3.5 3.5 0 000-7z"/>',
    nav: '<path d="M3 11L21 3l-8 18-2-8z"/>',
    share: '<path d="M4 10h4v4H4zM16 4h4v4h-4zM16 16h4v4h-4z"/><path d="M8 11l8-5M8 13l8 5"/>',
    shield: '<path d="M12 3l8 3v7l-8 8-8-8V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12M3 5h3v3H3zM3 11h3v3H3zM3 17h3v3H3z"/>',
    home: '<path d="M3 11l9-8 9 8M5 9v12h14V9"/>',
    key: '<path d="M8 10a4 4 0 100 8 4 4 0 000-8zM11 13l9-9M16 8l3 3"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    file: '<path d="M5 3h9l5 5v13H5z"/><path d="M14 3v5h5"/>',
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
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
    let d = String(v || '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/[^0-9]/g, '');
    if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
    else if (d.length === 10 && d.startsWith('1')) d = '0' + d;
    return d;
  }
  function waLink(phone, text) {
    const p = normPhone(phone);
    return 'https://wa.me/' + (p.startsWith('0') ? '2' + p : p) + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  const safeUrl = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch (e) { return ''; } };
  function parseCoords(t) {
    t = decodeURIComponent(String(t || '')).trim(); if (!t) return null;
    const pats = [/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,،\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/, /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/, /[?&](?:q|ll|query|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/];
    for (const p of pats) { const m = t.match(p); if (m) { const la = +m[1], ln = +m[2]; if (Math.abs(la) <= 90 && Math.abs(ln) <= 180) return { lat: la, lng: ln }; } }
    return null;
  }
  function mapsHref(o) {
    if (o.dest_lat != null && o.dest_lng != null) return 'https://www.google.com/maps/dir/?api=1&destination=' + o.dest_lat + ',' + o.dest_lng;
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
    try { t = localStorage.getItem('yas-theme') || 'light'; } catch (e) { /* ignore */ }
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
    const { data, error } = await sb.from('profiles').select('id, full_name, phone, role, active, status').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function requireRole(roles) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.replace('index.html'); return new Promise(() => {}); }
    let profile = null;
    try { profile = await getProfile(session.user); } catch (e) { profile = null; }
    if (profile && profile.status === 'pending') { location.replace('pending.html'); return new Promise(() => {}); }
    if (!profile || !profile.active) {
      await sb.auth.signOut();
      location.replace('index.html?e=inactive');
      return new Promise(() => {});
    }
    if (!roles.includes(profile.role)) { location.replace(ROLE_HOME[profile.role] || 'index.html'); return new Promise(() => {}); }
    return { user: session.user, profile };
  }
  async function logout() {
    try { await sb.auth.signOut(); } catch (e) { /* ignore */ }
    location.replace('index.html');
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
    if (/email exists/.test(m)) return 'الرقم أو اسم المستخدم ده مسجل قبل كده. لو ده رقمك سجّل دخول، أو كلم المدير.';
    if (/bad phone/.test(m)) return 'اكتب رقم موبايل صحيح من 11 رقم يبدأ بـ 01';
    if (/bad name/.test(m)) return 'اكتب اسمك';
    if (/too many pending/.test(m)) return 'في طلبات تسجيل كتير مستنية دلوقتي، جرب بعدين أو كلم المدير';
    if (/bad role/.test(m)) return 'اختار مبيعات أو سائق';
    if (/password too short/.test(m)) return 'كلمة المرور لازم تكون 8 أحرف على الأقل';
    if (/bad email/.test(m)) return 'اسم المستخدم غير صالح';
    if (/yourself/.test(m)) return 'مينفعش تعطل أو تقلل صلاحية حسابك أنت';
    return 'حصل خطأ غير متوقع، حاول مرة تانية';
  }

  window.YAS = {
    sb, STATUSES, ACTIVE_STATUSES, STATUS_CLASS, DEVICE_TYPES, PAY_METHODS, PAY_STATUSES, ROLE_LABEL, ROLE_HOME,
    icon, hydrateIcons, esc, $, $$, fmtDate, fmtDateTime, fmtMoney, fmtNum, toLocalInput, isPhone, normPhone, waLink, safeUrl, mapsHref, parseCoords,
    stars, statusBadge, payBadge, toast, confirmBox, bindThemeToggle, requireRole, logout, loginEmail, displayLogin, randomPassword, download, errMsg,
  };
})();
