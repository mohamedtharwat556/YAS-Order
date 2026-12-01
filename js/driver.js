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
    if (canStart) act = '<div class="slide" data-a="start" data-id="' + esc(o.id) + '"><span class="lb">اسحب لبدء التوصيل</span><button type="button" class="hd" aria-label="بدء التوصيل">' + icon('truck') + '</button></div>';
    if (out) act = '<div class="slide ok" data-a="deliver" data-id="' + esc(o.id) + '"><span class="lb">اسحب لتأكيد التسليم</span><button type="button" class="hd" aria-label="تأكيد التسليم">' + icon('check') + '</button></div><button class="fail-link" data-a="fail" data-id="' + esc(o.id) + '">تعذر التسليم</button>';
    return '<section class="pg" data-id="' + esc(o.id) + '">' +
      '<div class="no"><span>محطة ' + Y.fmtNum(i + 1) + ' من ' + Y.fmtNum(n) + '</span>' + Y.statusBadge(o.status) + '</div>' +
      '<div class="big-id">' + esc(o.id) + '</div>' +
      '<h2>' + esc(o.customer) + '</h2>' +
      '<div class="addr">' + esc(o.address) + '</div>' +
      '<div class="what">' + esc(itemsText(o)) + (o.brand ? ' · ' + esc(o.brand) : '') + '</div>' +
      (o.paymentstatus !== 'مدفوع' ? '<div class="pay">' + esc(o.paymentmethod || '') + ' · ' + esc(o.paymentstatus || 'غير مدفوع') + (o.amount ? ' · ' + Y.fmtMoney(o.amount) : '') + '</div>' : '') +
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
    const o = orders.find((x) => x.id === id); if (!o) return;
    if (kind === 'start') {
      try { await update(o, null, 'خرج للتوصيل'); Y.toast('تم بدء التوصيل', 'success'); render(); if (!watchId) startSharing(true); } catch (x) { Y.toast(Y.errMsg(x), 'error'); render(); }
    } else if (kind === 'deliver') { openDeliver(o); render();
    } else if (kind === 'fail') { current = o; $('#fail-reason').value = ''; $('#fail-note').value = ''; $('#fail-err').textContent = ''; $('#fail-dlg').showModal(); }
  }
  $('#list').addEventListener('click', (e) => { const b = e.target.closest('.fail-link'); if (b) act('fail', b.dataset.id); });
  /* slide to confirm */
  (function () {
    let drag = null;
    const list = $('#list');
    list.addEventListener('pointerdown', (e) => {
      const hd = e.target.closest('.hd'); if (!hd) return;
      const box = hd.parentElement; hd.setPointerCapture(e.pointerId);
      drag = { hd, box, x0: e.clientX, max: box.clientWidth - 66, dx: 0 };
    });
    list.addEventListener('pointermove', (e) => {
      if (!drag) return;
      drag.dx = Math.max(0, Math.min(drag.max, drag.x0 - e.clientX));
      drag.hd.style.transform = 'translateX(' + (-drag.dx) + 'px)';
    });
    const end = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.dx >= d.max * 0.82) { d.hd.style.transform = 'translateX(' + (-d.max) + 'px)'; act(d.box.dataset.a, d.box.dataset.id); }
      else { d.hd.style.transition = 'transform .2s'; d.hd.style.transform = ''; setTimeout(() => { d.hd.style.transition = ''; }, 250); }
    };
    list.addEventListener('pointerup', end); list.addEventListener('pointercancel', end);
    list.addEventListener('keydown', (e) => { const hd = e.target.closest('.hd'); if (hd && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(hd.parentElement.dataset.a, hd.parentElement.dataset.id); } });
  })();

  /* ---------- failure ---------- */
  $('#fail-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = $('#fail-reason').value, n = $('#fail-note').value.trim();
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
  function openDeliver(o) {
    current = o; photoBlob = null; $('#photo-input').value = ''; $('#photo-preview').hidden = true; $('#dv-err').textContent = '';
    $('#dv-title').textContent = 'تأكيد تسليم ' + o.id;
    $('#deliver-dlg').showModal(); sizePad();
  }
  $('#deliver-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#dv-err');
    if (!photoBlob && !signed) { err.textContent = 'ضيف صورة التسليم أو توقيع العميل'; return; }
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
      await update(current, patch, 'تم التوصيل');
      $('#deliver-dlg').close(); Y.toast('تم تأكيد التسليم', 'success'); render(); syncSharing();
    } catch (x) { err.textContent = Y.errMsg(x); } finally { btn.disabled = false; btn.textContent = 'تأكيد التسليم'; }
  });

  /* ---------- location sharing ---------- */
  let watchId = null, lastSent = 0, wantShare = false;
  const dot = $('#loc-dot'), locBtn = $('#loc-btn');
  function paintLoc(state, sub) {
    dot.classList.toggle('live', state === 'live');
    $('#loc-title').textContent = state === 'live' ? 'مشاركة الموقع شغالة' : 'مشاركة الموقع متوقفة';
    $('#loc-sub').textContent = sub || (state === 'live' ? 'العميل بيشوف مكانك أثناء التوصيل' : 'فعّلها عشان العميل يشوف مكانك أثناء التوصيل');
    locBtn.textContent = state === 'live' ? 'إيقاف' : 'تفعيل';
  }
  async function sendPos(pos) {
    const now = Date.now(); if (now - lastSent < 15000) return; lastSent = now;
    const c = pos.coords;
    const { error } = await sb.from('driver_locations').upsert({ driver_id: me.id, lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: c.heading, speed: c.speed, updated_at: new Date().toISOString() }, { onConflict: 'driver_id' });
    if (error) paintLoc('live', 'تعذر إرسال الموقع، هنحاول تاني');
  }
  function startSharing(auto) {
    if (!navigator.geolocation) { paintLoc('off', 'الجهاز لا يدعم تحديد الموقع'); return; }
    wantShare = true;
    if (watchId !== null) return;
    watchId = navigator.geolocation.watchPosition(sendPos, (err) => {
      stopSharing(true);
      paintLoc('off', err.code === 1 ? 'لازم تسمح للمتصفح بالوصول للموقع من الإعدادات' : 'تعذر تحديد الموقع، تأكد من تشغيل الـ GPS');
      if (!auto) Y.toast('تعذر تفعيل الموقع', 'error');
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    paintLoc('live');
  }
  function stopSharing(keepText) {
    if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
    if (!keepText) paintLoc('off');
  }
  function syncSharing() {
    const anyOut = orders.some((o) => o.status === 'خرج للتوصيل');
    if (!anyOut && watchId !== null) { stopSharing(); wantShare = false; paintLoc('off', 'هتتفعل تلقائيًا لما تبدأ توصيل طلب'); }
  }
  locBtn.addEventListener('click', () => { if (watchId !== null) { stopSharing(); wantShare = false; } else startSharing(false); });
  window.addEventListener('pagehide', () => stopSharing(true));

  await load(true);
  if (orders.some((o) => o.status === 'خرج للتوصيل')) paintLoc('off', 'اضغط تفعيل لمشاركة موقعك مع العميل');
})();
