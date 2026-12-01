/* Public order tracking: order number + phone, limited data only */
(function () {
  'use strict';
  const Y = window.YAS;
  const { sb, $, $$, esc, icon } = Y;
  Y.bindThemeToggle($('#theme-btn'));

  const STEPS = [['تم طلبه', 'file'], ['تم الشحن', 'box'], ['خرج للتوصيل', 'truck'], ['تم التوصيل', 'check']];
  let query = null, timer = null, map = null, marker = null, destMarker = null, ratings = { driver: 0, product: 0, service: 0 };

  // star inputs
  $$('.star-input').forEach((box) => {
    const name = box.dataset.name;
    let h = '';
    for (let i = 5; i >= 1; i--) h += '<input type="radio" name="r-' + name + '" id="r-' + name + i + '" value="' + i + '"><label for="r-' + name + i + '" title="' + i + '">★</label>';
    box.innerHTML = h;
    box.addEventListener('change', (e) => { ratings[name] = parseInt(e.target.value, 10); });
  });

  const params = new URLSearchParams(location.search);
  if (params.get('id')) {
    $('#t-id').value = params.get('id').toUpperCase().slice(0, 20);
    $('#id-field').hidden = true;
    $('#ask-h').textContent = 'طلب رقم ' + $('#t-id').value;
    $('#ask-p').textContent = 'اكتب رقم هاتفك المسجل عشان نوريك حالة الطلب.';
  }

  $('#track-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#t-id').value.trim().toUpperCase().replace(/\s+/g, '');
    const phone = Y.normPhone($('#t-phone').value);
    const err = $('#t-err'); err.textContent = '';
    if (!/^YAS-[0-9]{1,9}$/.test(id)) { err.textContent = 'رقم الطلب بالشكل ده: YAS-123'; return; }
    if (!Y.isPhone(phone)) { err.textContent = 'اكتب رقم الهاتف المسجل (11 رقم يبدأ بـ 01)'; return; }
    query = { id, phone };
    const btn = $('#t-btn'); btn.disabled = true; btn.textContent = 'جاري البحث...';
    const ok = await fetchOrder(true);
    btn.disabled = false; btn.textContent = 'تتبع';
    if (ok) { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) fetchOrder(false); }, 20000); }
  });

  async function fetchOrder(first) {
    const { data, error } = await sb.rpc('track_order', { p_id: query.id, p_phone: query.phone });
    const err = $('#t-err');
    if (error) {
      if (first) { $('#result').hidden = true; err.textContent = Y.errMsg(error); }
      return false;
    }
    if (!data || !data.found) {
      if (first) { $('#result').hidden = true; err.textContent = 'مفيش طلب بالبيانات دي. اتأكد من رقم الطلب ورقم الهاتف المسجل.'; }
      return false;
    }
    paint(data);
    return true;
  }

  function paint(o) {
    $('#result').hidden = false;
    $('#ask-box').hidden = true;
    $('#r-id').textContent = o.id;
    $('#r-status').innerHTML = Y.statusBadge(o.status);
    const failed = o.status === 'تعذر التسليم';
    const idx = STEPS.findIndex((s) => s[0] === o.status);
    const seen = (o.history || []).map((h) => STEPS.findIndex((s) => s[0] === h.status)).filter((n) => n >= 0);
    const last = failed ? (seen.length ? Math.max.apply(null, seen) : 0) : idx;
    const stamp = (name) => { const h = (o.history || []).filter((x) => x.status === name).pop(); return h ? '<small>' + Y.fmtDateTime(h.at) + '</small>' : ''; };
    $('#r-steps').innerHTML = STEPS.map((s, i) => {
      let c = '';
      if (failed) c = i <= last ? 'done' : (i === last + 1 ? 'fail' : '');
      else c = i < idx ? 'done' : (i === idx ? 'cur' : '');
      if (o.status === 'تم التوصيل' && i === idx) c = 'done';
      return '<li class="' + c + '">' + esc(failed && i === last + 1 ? 'تعذر التسليم' : s[0]) + stamp(s[0]) + '</li>';
    }).join('');
    const st = $('#r-state'); st.className = 'state' + (failed ? ' fail' : o.status === 'تم التوصيل' ? ' done' : '');
    $('#r-word').textContent = o.status;
    const alertEl = $('#r-alert');
    if (failed) alertEl.innerHTML = '<p style="margin:6px 0 0;font-weight:600">تعذر تسليم الطلب' + (o.failure_reason ? ': ' + esc(o.failure_reason) : '') + '. هنتواصل معاك لترتيب موعد جديد.</p>';
    else if (o.status === 'تم التوصيل') alertEl.innerHTML = '<p style="margin:6px 0 0;font-weight:600">تم تسليم طلبك. شكرًا لاختيارك YAS!</p>';
    else if (o.status === 'خرج للتوصيل') alertEl.innerHTML = '<p style="margin:6px 0 0;font-weight:600">طلبك مع السائق في الطريق إليك.</p>';
    else alertEl.innerHTML = '';
    if (!window.__scr) { window.__scr = 1; st.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

    const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
    $('#r-info').innerHTML =
      kv('العميل', esc(o.customer || '')) +
      kv('الأجهزة', esc(o.devices || '') + (o.quantity ? ' <span class="muted">(الكمية ' + Y.fmtNum(o.quantity) + ')</span>' : '')) +
      (o.amount ? kv('المبلغ', Y.fmtMoney(o.amount) + ' &nbsp; ' + Y.payBadge(o.payment_status || 'غير مدفوع')) : kv('الدفع', Y.payBadge(o.payment_status || 'غير مدفوع'))) +
      (o.driver_name ? kv('السائق', esc(o.driver_name) + (o.driver_phone ? ' &nbsp; <a class="num" href="tel:' + esc(o.driver_phone) + '">' + esc(o.driver_phone) + '</a>' : '')) : '') +
      kv('تاريخ الطلب', Y.fmtDateTime(o.received_at));

    const hist = (o.history || []).slice().reverse();
    $('#r-timeline').innerHTML = hist.map((h) => '<li><div>' + Y.statusBadge(h.status) + '</div><div class="when">' + Y.fmtDateTime(h.at) + '</div></li>').join('') || '<li class="muted">لا يوجد سجل بعد</li>';

    paintMap(o);

    const fb = $('#feedback');
    fb.hidden = o.status !== 'تم التوصيل';
    $('#fb-form').hidden = !!o.rated;
    $('#fb-done').hidden = !o.rated;
  }

  function km(a, b) {
    const R = 6371, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function paintMap(o) {
    const card = $('#map-card');
    const out = o.status === 'خرج للتوصيل';
    if (!out || (!o.location && !o.dest)) { card.hidden = true; return; }
    card.hidden = false;
    const sub = $('#map-sub'), mapEl = $('#map');
    if (!o.location) { sub.textContent = 'السائق في الطريق. مكانه على الخريطة هيظهر أول ما يفتح مشاركة الموقع.'; mapEl.hidden = true; return; }
    mapEl.hidden = false;
    const mins = Math.max(0, Math.round((Date.now() - new Date(o.location.at).getTime()) / 60000));
    const ll = [o.location.lat, o.location.lng];
    let t = mins < 1 ? 'آخر تحديث للموقع من أقل من دقيقة' : 'آخر تحديث للموقع من ' + Y.fmtNum(mins) + ' دقيقة';
    if (mins >= 5) t += '. التحديث قديم شوية، ممكن السائق مقفل الشاشة.';
    if (o.dest) { const d = km(ll, [o.dest.lat, o.dest.lng]); t += ' · المسافة تقريبًا ' + (d < 1 ? Y.fmtNum(Math.round(d * 1000)) + ' متر' : Y.fmtNum(d.toFixed(1)) + ' كم'); }
    sub.textContent = t;
    if (!map) {
      map = L.map('map', { zoomControl: true, attributionControl: true }).setView(ll, 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
      marker = L.marker(ll).addTo(map).bindTooltip('السائق');
      if (o.dest) { destMarker = L.circleMarker([o.dest.lat, o.dest.lng], { radius: 9, color: '#b3261e', fillOpacity: .85 }).addTo(map).bindTooltip('عنوانك'); map.fitBounds([ll, [o.dest.lat, o.dest.lng]], { padding: [40, 40], maxZoom: 16 }); }
    } else {
      marker.setLatLng(ll);
      if (o.dest && !destMarker) destMarker = L.circleMarker([o.dest.lat, o.dest.lng], { radius: 9, color: '#b3261e', fillOpacity: .85 }).addTo(map).bindTooltip('عنوانك');
      if (!o.dest) map.panTo(ll);
    }
    setTimeout(() => map.invalidateSize(), 150);
  }

  $('#fb-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#fb-err'); err.textContent = '';
    if (!ratings.driver || !ratings.product || !ratings.service) { err.textContent = 'اختار تقييم لكل بند'; return; }
    const btn = $('#fb-btn'); btn.disabled = true;
    const { data, error } = await sb.rpc('submit_feedback', { p_id: query.id, p_phone: query.phone, p_driver: ratings.driver, p_product: ratings.product, p_service: ratings.service, p_notes: $('#fb-notes').value });
    btn.disabled = false;
    if (error || !data || !data.ok) { err.textContent = data && data.error === 'already_sent' ? 'التقييم اتبعت قبل كده' : 'تعذر إرسال التقييم، حاول تاني'; return; }
    $('#fb-form').hidden = true; $('#fb-done').hidden = false;
    Y.toast('شكرًا على تقييمك', 'success');
  });
})();
