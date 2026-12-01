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
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) load(true); }, 40000);

  function itemsText(o) {
    if (Array.isArray(o.items) && o.items.length) return o.items.map((i) => i.type + (i.qty ? ' ×' + i.qty : '')).join('، ');
    return o.devicetype || '';
  }

  /* ---------- render ---------- */
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    tab = b.dataset.t; $$('#tabs .tab').forEach((t) => t.classList.toggle('active', t === b)); render();
  });
  function render() {
    const act = orders.filter((o) => Y.ACTIVE_STATUSES.includes(o.status));
    const done = orders.filter((o) => o.status === 'تم التوصيل');
    $('#s-total').textContent = Y.fmtNum(orders.length);
    $('#s-active').textContent = Y.fmtNum(act.length);
    $('#s-done').textContent = Y.fmtNum(done.length);
    const list = tab === 'active' ? act.slice().reverse() : orders.filter((o) => !Y.ACTIVE_STATUSES.includes(o.status));
    $('#list').innerHTML = list.map(card).join('');
    const empty = $('#empty');
    empty.hidden = list.length > 0;
    empty.innerHTML = icon('truck') + '<div>' + (tab === 'active' ? 'مفيش طلبات متاحة دلوقتي. هتظهر هنا أول ما تتسند لك.' : 'مفيش طلبات منتهية لسه.') + '</div>';
  }
  function card(o) {
    const out = o.status === 'خرج للتوصيل';
    const canStart = o.status === 'تم طلبه' || o.status === 'تم الشحن';
    let btns = '';
    if (canStart) btns += '<button class="btn" data-a="start" data-id="' + esc(o.id) + '">' + icon('truck') + 'بدء التوصيل</button>';
    if (out) btns += '<button class="btn ok" data-a="deliver" data-id="' + esc(o.id) + '">' + icon('check') + 'تم التسليم</button><button class="btn secondary" data-a="fail" data-id="' + esc(o.id) + '">تعذر التسليم</button>';
    return '<article class="card order-card">' +
      '<div class="head"><span class="id num">' + esc(o.id) + '</span>' + Y.statusBadge(o.status) + '</div>' +
      '<div class="who">' + esc(o.customer) + '</div>' +
      '<div class="addr">' + esc(o.address) + '</div>' +
      '<div class="meta">' + esc(itemsText(o)) + (o.brand ? ' · ' + esc(o.brand) : '') + '</div>' +
      (o.paymentstatus !== 'مدفوع' ? '<div class="meta"><b style="color:var(--warn)">' + esc(o.paymentmethod || '') + ' · ' + esc(o.paymentstatus || 'غير مدفوع') + (o.amount ? ' · ' + Y.fmtMoney(o.amount) : '') + '</b></div>' : '') +
      (o.notes ? '<div class="meta">ملاحظة: ' + esc(o.notes) + '</div>' : '') +
      (o.status === 'تعذر التسليم' && o.failure_reason ? '<div class="alert bad">' + esc(o.failure_reason) + '</div>' : '') +
      '<div class="btns">' +
      '<a class="btn secondary" href="tel:' + esc(o.phone) + '">' + icon('phone') + 'اتصال</a>' +
      '<a class="btn secondary" href="' + esc(Y.mapsHref(o)) + '" target="_blank" rel="noopener">' + icon('nav') + 'الخريطة</a>' +
      '</div>' + (btns ? '<div class="btns">' + btns + '</div>' : '') + '</article>';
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

  $('#list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const o = orders.find((x) => x.id === b.dataset.id); if (!o) return;
    if (b.dataset.a === 'start') {
      b.disabled = true;
      try { await update(o, null, 'خرج للتوصيل'); Y.toast('تم بدء التوصيل', 'success'); render(); if (!watchId) startSharing(true); } catch (x) { Y.toast(Y.errMsg(x), 'error'); b.disabled = false; }
    } else if (b.dataset.a === 'deliver') { openDeliver(o);
    } else if (b.dataset.a === 'fail') { current = o; $('#fail-reason').value = ''; $('#fail-note').value = ''; $('#fail-err').textContent = ''; $('#fail-dlg').showModal(); }
  });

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
