/* Driver app */
(async function () {
  'use strict';
  const Y = window.YAS;
  const { sb, $, $$, esc, icon } = Y;
  const ctx = await Y.requireRole(['driver']);
  const me = ctx.profile;

  $('#app').hidden = false;
  $('#d-name').textContent = me.full_name;
  Y.hydrateIcons();
  $('#refresh-btn').innerHTML = icon('refresh');
  $('#logout-btn').innerHTML = icon('logout');
  $('#photo-icon').innerHTML = icon('camera');
  Y.bindThemeToggle($('#theme-btn'));
  $('#logout-btn').addEventListener('click', async () => { stopSharing(); await Y.logout(); });
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });

  let orders = [], tab = 'active', current = null;

  /* ---------- data ---------- */
  async function load(silent) {
    const { data, error } = await sb.from('orders').select('*').eq('driver_id', me.id).order('created_at', { ascending: false }).limit(300);
    if (error) { Y.toast(Y.errMsg(error), 'error'); return; }
    orders = data;
    render();
    syncSharing();
    if (!silent) Y.toast('تم التحديث');
  }
  $('#refresh-btn').addEventListener('click', () => load(false));
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]') && !document.querySelector('.hd:active')) load(true); }, 40000);

  function itemsText(o) {
    if (Array.isArray(o.items) && o.items.length) return o.items.map((i) => i.type + (i.qty ? ' ×' + i.qty : '')).join('، ');
    return o.devicetype || '';
  }

  /* ---------- render ---------- */
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    tab = b.dataset.t; $$('#tabs button').forEach((t) => t.classList.toggle('on', t === b)); render(); $('#list').scrollLeft = 0;
  });
  function render() {
    const act = orders.filter((o) => Y.ACTIVE_STATUSES.includes(o.status));
    const done = orders.filter((o) => o.status === 'تم التوصيل');
    $('#d-sum').textContent = 'سائق · ' + Y.fmtNum(act.length) + ' مفتوح · ' + Y.fmtNum(done.length) + ' اتسلّم';
    const list = tab === 'active' ? act.slice().reverse() : orders.filter((o) => !Y.ACTIVE_STATUSES.includes(o.status));
    $('#list').innerHTML = list.map((o, i) => page(o, i, list.length)).join('');
    $('#list').hidden = !list.length;
    $('#dots').hidden = !list.length;
    paintDots();
    const empty = $('#empty');
    empty.hidden = list.length > 0;
    empty.innerHTML = icon('truck') + '<h2>' + (tab === 'active' ? 'مفيش توصيلات دلوقتي' : 'مفيش طلبات منتهية لسه') + '</h2><div>' + (tab === 'active' ? 'هتظهر هنا أول ما تتسند لك طلبات.' : 'اللي تخلّصه هيتسجّل هنا.') + '</div>';
  }
  function paintDots() {
    const pg = $('#list'); const n = pg.children.length;
    const w = pg.clientWidth || 1; const idx = Math.min(n - 1, Math.max(0, Math.round(Math.abs(pg.scrollLeft) / w)));
    $('#dots').innerHTML = Array.from({ length: n }, (_, k) => '<i class="' + (k === idx ? 'on' : '') + '"></i>').join('') + '<span>' + Y.fmtNum(n ? idx + 1 : 0) + ' / ' + Y.fmtNum(n) + '</span>';
  }
  $('#list').addEventListener('scroll', paintDots, { passive: true });
  function page(o, i, n) {
    const out = o.status === 'خرج للتوصيل';
    const canStart = o.status === 'تم طلبه' || o.status === 'تم الشحن';
    let act = '';
    if (canStart) act = '<button type="button" class="bigbtn go" data-a="start" data-id="' + esc(o.id) + '">ابدأ التوصيل</button>';
    if (out) act = '<button type="button" class="bigbtn ok" data-a="deliver" data-id="' + esc(o.id) + '">وصلت وسلّمت ✓</button><button type="button" class="bigbtn gray fail-link" data-id="' + esc(o.id) + '">ما قدرتش أسلّم</button>';
    return '<section class="pg" data-id="' + esc(o.id) + '">' +
      '<div class="no"><span>محطة ' + Y.fmtNum(i + 1) + ' من ' + Y.fmtNum(n) + '</span>' + Y.statusBadge(o.status) + '</div>' +
      '<div class="step-say">' + (canStart ? 'الطلب جاهز. دوس ابدأ لما تتحرك.' : out ? 'إنت في الطريق للعميل. لما تسلّم دوس على الزرار الأخضر.' : o.status === 'تم التوصيل' ? 'تم التسليم' : 'ما اتسلمش') + '</div>' +
      '<div class="big-id">' + esc(o.id) + '</div>' +
      '<h2>' + esc(o.customer) + '</h2>' +
      '<div class="addr">' + esc(o.address) + '</div>' +
      '<div class="what">' + esc(itemsText(o)) + (o.brand ? ' · ' + esc(o.brand) : '') + '</div>' +
      (o.paymentstatus !== 'مدفوع' && !['تم التوصيل', 'تعذر التسليم'].includes(o.status) ? '<div class="pay">' + (o.amount ? 'اقبض من العميل ' + Y.fmtMoney(o.amount) : 'ادفع / ' + esc(o.paymentmethod || '')) + '</div>' : (o.paymentstatus === 'مدفوع' && !['تم التوصيل', 'تعذر التسليم'].includes(o.status) ? '<div class="pay paid">مدفوع، ما تقبضش حاجة</div>' : '')) +
      (o.notes ? '<div class="note">' + esc(o.notes) + '</div>' : '') +
      (o.status === 'تعذر التسليم' && o.failure_reason ? '<div class="note">' + esc(o.failure_reason) + '</div>' : '') +
      '<div class="acts"><a href="tel:' + esc(o.phone) + '">' + icon('phone') + 'اتصال</a><a href="' + esc(Y.mapsHref(o)) + '" target="_blank" rel="noopener">' + icon('nav') + 'الخريطة</a></div>' +
      act + '</section>';
  }

  async function update(o, patch, status, note) {
    const hist = Array.isArray(o.history) ? o.history.slice() : [];
    const entry = { status, at: new Date().toISOString(), by: me.full_name };
    if (note) entry.note = note;
    hist.push(entry);
    const { data, error } = await sb.from('orders').update(Object.assign({ status, history: hist }, patch || {})).eq('id', o.id).select().single();
    if (error) throw error;
    Object.assign(o, data);
    return data;
  }

  async function act(kind, id, el) {
    if (kind === 'start') { /* fallthrough */ }
    const o = orders.find((x) => x.id === id); if (!o) return;
    if (kind === 'start') {
      try { await update(o, null, 'خرج للتوصيل'); Y.toast('تم بدء التوصيل', 'success'); render(); if (!watchId) startSharing(true); } catch (x) { Y.toast(Y.errMsg(x), 'error'); render(); }
    } else if (kind === 'deliver') { openDeliver(o); render();
    } else if (kind === 'fail') { current = o; $('#fail-reason').value = ''; $('#fail-note').value = ''; $('#fail-err').textContent = ''; $('#fail-dlg').showModal(); }
  }
  $('#list').addEventListener('click', (e) => {
    const f = e.target.closest('.fail-link'); if (f) { act('fail', f.dataset.id); return; }
    const b = e.target.closest('.bigbtn[data-a]'); if (b && !b.disabled) { b.disabled = true; act(b.dataset.a, b.dataset.id).finally(() => { b.disabled = false; }); }
  });
  const REASONS = ['العميل مش بيرد', 'العميل مش موجود', 'العميل رفض الاستلام', 'العنوان غلط', 'العميل عايز يأجّل', 'مشكلة في الدفع', 'سبب تاني'];
  $('#fail-reasons').innerHTML = REASONS.map((r) => '<button type="button" class="bigbtn gray" data-r="' + r + '">' + r + '</button>').join('');
  $('#fail-reasons').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (!b) return; $('#fail-reason').value = b.dataset.r; $('#fail-form').requestSubmit(); });

  /* ---------- failure ---------- */
  $('#fail-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = $('#fail-reason').value, n = $('#fail-note').value.trim(); $('#fail-reason').value = '';
    if (!r) { $('#fail-err').textContent = 'اختار السبب'; return; }
    const reason = r + (n ? ' - ' + n : '');
    const btn = $('#fail-save'); btn.disabled = true;
    try { await update(current, { failure_reason: reason }, 'تعذر التسليم', reason); $('#fail-dlg').close(); Y.toast('تم تسجيل التعذر'); render(); syncSharing(); }
    catch (x) { $('#fail-err').textContent = Y.errMsg(x); } finally { btn.disabled = false; }
  });

  /* ---------- delivery proof ---------- */
  const pad = $('#sig-pad'), pctx = pad.getContext('2d');
  let drawing = false, signed = false, photoBlob = null;
  function sizePad() {
    const r = pad.getBoundingClientRect(); const ratio = window.devicePixelRatio || 1;
    pad.width = Math.max(10, r.width * ratio); pad.height = Math.max(10, r.height * ratio);
    pctx.setTransform(ratio, 0, 0, ratio, 0, 0); pctx.lineWidth = 2.4; pctx.lineCap = 'round'; pctx.lineJoin = 'round'; pctx.strokeStyle = '#0b1b5e';
    signed = false;
  }
  const pt = (e) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  pad.addEventListener('pointerdown', (e) => { drawing = true; pad.setPointerCapture(e.pointerId); const p = pt(e); pctx.beginPath(); pctx.moveTo(p.x, p.y); });
  pad.addEventListener('pointermove', (e) => { if (!drawing) return; const p = pt(e); pctx.lineTo(p.x, p.y); pctx.stroke(); signed = true; });
  ['pointerup', 'pointercancel'].forEach((ev) => pad.addEventListener(ev, () => { drawing = false; }));
  $('#sig-clear').addEventListener('click', sizePad);

  function resizeImage(file, max) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.82);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }
  $('#photo-input').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      photoBlob = await resizeImage(f, 1280);
      const pv = $('#photo-preview'); pv.src = URL.createObjectURL(photoBlob); pv.hidden = false;
    } catch (x) { Y.toast('تعذر قراءة الصورة', 'error'); photoBlob = null; }
  });
  let payChoice = null;
  $('#pay-ask').addEventListener('click', (e) => { const b = e.target.closest('[data-pay]'); if (!b) return; payChoice = b.dataset.pay; $$('#pay-ask [data-pay]').forEach((x) => x.classList.toggle('sel', x === b)); });
  function openDeliver(o) {
    current = o; photoBlob = null; payChoice = null; $('#photo-input').value = '';
    const unpaid = o.paymentstatus !== 'مدفوع';
    $('#pay-ask').hidden = !unpaid;
    $('#pay-amt').textContent = o.amount ? 'العميل عليه ' + Y.fmtMoney(o.amount) + '، قبضتهم؟' : 'قبضت الفلوس من العميل؟';
    $$('#pay-ask [data-pay]').forEach((b) => b.classList.remove('sel')); $('#photo-preview').hidden = true; $('#dv-err').textContent = '';
    $('#dv-title').textContent = 'تأكيد تسليم ' + o.id;
    $('#deliver-dlg').showModal(); sizePad();
  }
  $('#deliver-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#dv-err');
    if (!photoBlob) { err.textContent = 'لازم تصوّر التسليم الأول. دوس على زرار الكاميرا.'; return; }
    if (current.paymentstatus !== 'مدفوع' && !payChoice) { err.textContent = 'اختار: قبضت الفلوس ولا لسه؟'; return; }
    const btn = $('#dv-save'); btn.disabled = true; btn.textContent = 'جاري الحفظ...';
    try {
      const patch = {}; const stamp = Date.now();
      if (photoBlob) {
        const path = current.id + '/photo-' + stamp + '.jpg';
        const { error } = await sb.storage.from('proofs').upload(path, photoBlob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error; patch.deliveryphoto = path;
      }
      if (signed) {
        const blob = await new Promise((r) => pad.toBlob(r, 'image/png'));
        const path = current.id + '/signature-' + stamp + '.png';
        const { error } = await sb.storage.from('proofs').upload(path, blob, { contentType: 'image/png', upsert: false });
        if (error) throw error; patch.signature = path;
      }
      let note = null;
      if (current.paymentstatus !== 'مدفوع') { if (payChoice === 'yes') { patch.paymentstatus = 'مدفوع'; note = 'السائق قبض المبلغ'; } else note = 'السائق لم يقبض المبلغ'; }
      await update(current, patch, 'تم التوصيل', note);
      $('#deliver-dlg').close(); Y.toast('تم تأكيد التسليم', 'success'); render(); syncSharing();
    } catch (x) { err.textContent = Y.errMsg(x); } finally { btn.disabled = false; btn.textContent = 'تم التسليم ✓'; }
  });

  /* ---------- location sharing ---------- */
  let watchId = null, lastSent = 0, wantShare = false;
  const dot = $('#loc-dot'), locBtn = $('#loc-btn');
  function paintLoc(state, sub) {
    dot.classList.toggle('live', state === 'live');
    $('#loc-title').textContent = state === 'live' ? 'مشاركة الموقع شغالة' : 'مشاركة الموقع متوقفة';
    $('#loc-sub').textContent = sub || (state === 'live' ? 'العميل بيشوف مكانك. سيب الشاشة مفتوحة.' : 'فعّلها عشان العميل يشوف مكانك أثناء التوصيل');
    locBtn.textContent = state === 'live' ? 'إيقاف' : 'تفعيل';
  }
  async function sendPos(pos) {
    const now = Date.now(); if (now - lastSent < 12000) return; lastSent = now;
    const c = pos.coords;
    const { error } = await sb.from('driver_locations').upsert({ driver_id: me.id, lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: c.heading, speed: c.speed, updated_at: new Date().toISOString() }, { onConflict: 'driver_id' });
    if (error) paintLoc('live', 'تعذر إرسال الموقع، هنحاول تاني'); else paintLoc('live');
  }
  let wl = null;
  async function lockScreen() { try { if ('wakeLock' in navigator && !wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); } } catch (x) { wl = null; } }
  function unlockScreen() { if (wl) { wl.release().catch(() => {}); wl = null; } }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const anyOut = orders.some((o) => o.status === 'خرج للتوصيل');
    if (anyOut && watchId === null && wantShare) startSharing(true);
    if (watchId !== null) lockScreen();
  });
  function startSharing(auto) {
    if (!navigator.geolocation) { paintLoc('off', 'الجهاز لا يدعم تحديد الموقع'); return; }
    wantShare = true;
    if (watchId !== null) return;
    watchId = navigator.geolocation.watchPosition(sendPos, (err) => {
      stopSharing(true);
      paintLoc('off', err.code === 1 ? 'لازم تسمح للمتصفح بالوصول للموقع من الإعدادات' : 'تعذر تحديد الموقع، تأكد من تشغيل الـ GPS');
      if (!auto) Y.toast('تعذر تفعيل الموقع', 'error');
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    paintLoc('live'); lockScreen(); $('#loc-banner').hidden = false;
  }
  function stopSharing(keepText) {
    if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
    unlockScreen();
    if (!keepText) paintLoc('off');
  }
  function syncSharing() {
    const anyOut = orders.some((o) => o.status === 'خرج للتوصيل');
    $('#loc-banner').hidden = !anyOut;
    if (!anyOut && watchId !== null) { stopSharing(); wantShare = false; }
    if (anyOut && watchId === null && !wantShare && navigator.permissions) {
      navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted' && watchId === null) startSharing(true); }).catch(() => {});
    }
  }
  locBtn.addEventListener('click', () => { if (watchId !== null) { stopSharing(); wantShare = false; } else startSharing(false); });
  window.addEventListener('pagehide', () => stopSharing(true));
  window.addEventListener('pageshow', () => { if (orders.some((o) => o.status === 'خرج للتوصيل') && wantShare && watchId === null) startSharing(true); });

  await load(true);
  if (orders.some((o) => o.status === 'خرج للتوصيل') && watchId === null) paintLoc('off', 'دوس تفعيل عشان العميل يشوف مكانك');
})();
