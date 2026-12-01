/* Sales / admin console */
(async function () {
  'use strict';
  const Y = window.YAS;
  const { sb, $, $$, esc, icon, hydrateIcons, STATUSES, ACTIVE_STATUSES, DEVICE_TYPES, PAY_METHODS, PAY_STATUSES, ROLE_LABEL } = Y;

  const ctx = await Y.requireRole(['admin', 'sales']);
  const me = ctx.profile;
  const isAdmin = me.role === 'admin';

  const state = { orders: [], drivers: [], view: 'orders', period: 'today', page: 1, pageSize: 25, selected: new Set(), staff: [], charts: {} };

  /* ---------- shell ---------- */
  $('#shell').hidden = false;
  hydrateIcons();
  $('#menu-btn').innerHTML = icon('menu');
  $('#refresh-btn').innerHTML = icon('refresh');
  Y.bindThemeToggle($('#theme-btn'));
  $('#u-avatar').textContent = (me.full_name || '?').trim().charAt(0);
  $('#u-name').textContent = me.full_name;
  $('#u-role').textContent = ROLE_LABEL[me.role] || me.role;
  if (isAdmin) $('#nav-team').hidden = false;
  $('#logout-btn').addEventListener('click', Y.logout);

  const sidebar = $('#sidebar'), scrim = $('#scrim');
  const closeMenu = () => { sidebar.classList.remove('open'); scrim.classList.remove('show'); };
  $('#menu-btn').addEventListener('click', () => { sidebar.classList.add('open'); scrim.classList.add('show'); });
  scrim.addEventListener('click', closeMenu);

  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { const d = c.closest('dialog'); if (d) d.close(); }
  });

  const TITLES = {
    dashboard: ['لوحة الإحصائيات', 'نظرة عامة على أداء المبيعات والتوصيل'],
    orders: ['الطلبات', 'تابع كل الطلبات وحالة التوصيل'],
    team: ['الفريق', 'إدارة حسابات المبيعات والسائقين'],
  };
  function go(view) {
    if (view === 'team' && !isAdmin) view = 'orders';
    if (!TITLES[view]) view = 'orders';
    state.view = view;
    ['dashboard', 'orders', 'team'].forEach((v) => { $('#view-' + v).hidden = v !== view; });
    $$('.nav-item[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $('#page-title').textContent = TITLES[view][0];
    $('#page-sub').textContent = TITLES[view][1];
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
    closeMenu();
    render();
  }
  $$('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
  $$('[data-action="new-order"]').forEach((b) => b.addEventListener('click', () => { closeMenu(); openOrderForm(null); }));
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));

  /* ---------- data ---------- */
  const odate = (o) => new Date(o.receivedat || o.created_at);
  const driverName = (o) => (o.driver_id && (state.drivers.find((d) => d.id === o.driver_id) || {}).full_name) || o.driver || '';
  function itemsOf(o) {
    if (Array.isArray(o.items) && o.items.length) return o.items;
    return String(o.devicetype || '').split(/[,،]/).map((s) => s.trim()).filter(Boolean).map((t) => ({ type: t, qty: 0 }));
  }
  const itemsText = (o) => itemsOf(o).map((i) => i.type + (i.qty ? ' ×' + i.qty : '')).join('، ');

  async function loadOrders() {
    let all = [], from = 0;
    for (;;) {
      const { data, error } = await sb.from('orders').select('*').order('created_at', { ascending: false }).range(from, from + 999);
      if (error) throw error;
      all = all.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    state.orders = all;
  }
  async function loadDrivers() {
    const { data, error } = await sb.from('profiles').select('id, full_name, phone, active').eq('role', 'driver').order('full_name');
    if (error) throw error;
    state.drivers = data;
  }
  async function refresh(silent) {
    try {
      await Promise.all([loadOrders(), loadDrivers()]);
      if (!silent) Y.toast('تم التحديث');
    } catch (e) {
      Y.toast(Y.errMsg(e), 'error');
    }
    fillFilters();
    render();
  }
  $('#refresh-btn').addEventListener('click', () => refresh(false));

  /* ---------- render router ---------- */
  function render() {
    $('#nav-count').textContent = Y.fmtNum(state.orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length);
    if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'orders') renderOrders();
    else if (state.view === 'team') loadStaff();
  }

  /* ---------- dashboard ---------- */
  function periodStart(p) {
    const d = new Date();
    if (p === 'today') { d.setHours(0, 0, 0, 0); return d; }
    if (p === 'week') { d.setDate(d.getDate() - 6); d.setHours(0, 0, 0, 0); return d; }
    if (p === 'month') { d.setDate(d.getDate() - 29); d.setHours(0, 0, 0, 0); return d; }
    return null;
  }
  $('#period-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.tab'); if (!b) return;
    state.period = b.dataset.p;
    $$('#period-tabs .tab').forEach((t) => t.classList.toggle('active', t === b));
    renderDashboard();
  });
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

  function renderDashboard() {
    const start = periodStart(state.period);
    const list = state.orders.filter((o) => !start || odate(o) >= start);
    const count = (s) => list.filter((o) => o.status === s).length;
    const active = state.orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length;
    const unpaid = list.filter((o) => o.paymentstatus !== 'مدفوع').length;
    const sum = list.reduce((a, o) => a + (Number(o.amount) || 0), 0);
    const card = (cls, ico, label, value, foot) => '<div class="card stat ' + cls + '"><span class="ico">' + icon(ico) + '</span><div class="label">' + label + '</div><div class="value">' + value + '</div><div class="foot">' + foot + '</div></div>';
    $('#stats').innerHTML =
      card('', 'box', 'إجمالي الطلبات', Y.fmtNum(list.length), 'في الفترة المحددة') +
      card('warn', 'clock', 'قيد التنفيذ الآن', Y.fmtNum(active), 'كل الفترات') +
      card('ok', 'check', 'تم التوصيل', Y.fmtNum(count('تم التوصيل')), list.length ? Math.round(count('تم التوصيل') / list.length * 100) + '% من الطلبات' : 'لا توجد طلبات') +
      card('bad', 'alert', 'تعذر التسليم', Y.fmtNum(count('تعذر التسليم')), 'تحتاج متابعة') +
      card('warn', 'file', 'غير مدفوع بالكامل', Y.fmtNum(unpaid), 'طلبات في الفترة') +
      card('', 'chart', 'إجمالي المبالغ', Y.fmtMoney(sum), 'المبالغ المسجلة فقط');

    Chart.defaults.font.family = "'IBM Plex Sans Arabic', Tahoma, sans-serif";
    Chart.defaults.color = cssVar('--muted');
    Object.values(state.charts).forEach((c) => c.destroy());
    const colors = [cssVar('--brand'), '#f5a800', '#0c7a86', cssVar('--ok'), cssVar('--bad')];
    state.charts.status = new Chart($('#chart-status'), {
      type: 'doughnut',
      data: { labels: STATUSES, datasets: [{ data: list.length ? STATUSES.map(count) : [1], backgroundColor: list.length ? colors : [cssVar('--line')], borderWidth: 2, borderColor: cssVar('--surface') }] },
      options: { maintainAspectRatio: false, cutout: '58%', plugins: { tooltip: { enabled: list.length > 0 }, legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'rect', padding: 14 } } } },
    });
    const days = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d); }
    const dayKey = (d) => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
    const perDay = {}; state.orders.forEach((o) => { const k = dayKey(odate(o)); perDay[k] = (perDay[k] || 0) + 1; });
    state.charts.days = new Chart($('#chart-days'), {
      type: 'bar',
      data: { labels: days.map((d) => d.getDate() + '/' + (d.getMonth() + 1)), datasets: [{ label: 'الطلبات', data: days.map((d) => perDay[dayKey(d)] || 0), backgroundColor: cssVar('--brand'), borderRadius: 0, maxBarThickness: 22 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: cssVar('--line') } }, x: { grid: { display: false } } } },
    });

    $('#drivers-period').textContent = { today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يوم', all: 'كل الفترات' }[state.period];
    const rows = state.drivers.map((d) => {
      const mine = list.filter((o) => o.driver_id === d.id);
      const done = mine.filter((o) => o.status === 'تم التوصيل').length;
      const failed = mine.filter((o) => o.status === 'تعذر التسليم').length;
      const prog = mine.filter((o) => ACTIVE_STATUSES.includes(o.status)).length;
      const rated = mine.filter((o) => o.driver_rating);
      const avg = rated.length ? rated.reduce((a, o) => a + o.driver_rating, 0) / rated.length : 0;
      const closed = done + failed;
      return '<tr><td><b>' + esc(d.full_name) + '</b>' + (d.active ? '' : ' <span class="badge plain s-failed">متوقف</span>') + '</td><td>' + mine.length + '</td><td>' + done + '</td><td>' + prog + '</td><td>' + failed + '</td><td>' + (closed ? Math.round(done / closed * 100) + '%' : '—') + '</td><td>' + (avg ? Y.stars(Math.round(avg)) + ' <span class="muted small num">' + avg.toFixed(1) + '</span>' : '—') + '</td></tr>';
    });
    $('#drivers-body').innerHTML = rows.length ? rows.join('') : '<tr><td colspan="7" class="empty">لسه مفيش سائقين. ضيفهم من صفحة الفريق.</td></tr>';
  }

  /* ---------- orders list ---------- */
  function fillFilters() {
    const keep = { s: $('#f-status').value, p: $('#f-pay').value, d: $('#f-driver').value };
    $('#f-status').innerHTML = '<option value="">كل الحالات</option>' + STATUSES.map((s) => '<option>' + esc(s) + '</option>').join('');
    $('#f-pay').innerHTML = '<option value="">كل حالات الدفع</option>' + PAY_STATUSES.map((s) => '<option>' + esc(s) + '</option>').join('');
    $('#f-driver').innerHTML = '<option value="">كل السائقين</option><option value="__none">بدون سائق</option>' + state.drivers.map((d) => '<option value="' + d.id + '">' + esc(d.full_name) + '</option>').join('');
    $('#f-status').value = keep.s; $('#f-pay').value = keep.p; $('#f-driver').value = keep.d;
    $('#bulk-status').innerHTML = STATUSES.map((s) => '<option>' + esc(s) + '</option>').join('');
  }
  function filtered() {
    const q = $('#f-search').value.trim().toLowerCase();
    const st = $('#f-status').value, py = $('#f-pay').value, dr = $('#f-driver').value;
    const from = $('#f-from').value ? new Date($('#f-from').value + 'T00:00:00') : null;
    const to = $('#f-to').value ? new Date($('#f-to').value + 'T23:59:59') : null;
    return state.orders.filter((o) => {
      if (st && o.status !== st) return false;
      if (py && o.paymentstatus !== py) return false;
      if (dr === '__none' && (o.driver_id || o.driver)) return false;
      if (dr && dr !== '__none' && o.driver_id !== dr) return false;
      const d = odate(o);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (q) {
        const hay = [o.id, o.customer, o.phone, o.address, o.brand, driverName(o)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function renderOrders() {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if (state.page > pages) state.page = pages;
    const slice = list.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    $('#orders-body').innerHTML = slice.map((o) => {
      const dn = driverName(o);
      return '<tr class="clickable" data-id="' + esc(o.id) + '">' +
        '<td><input type="checkbox" class="sel" data-id="' + esc(o.id) + '"' + (state.selected.has(o.id) ? ' checked' : '') + ' aria-label="تحديد"></td>' +
        '<td><b class="num">' + esc(o.id) + '</b></td>' +
        '<td>' + esc(o.customer) + '<div class="sub num">' + esc(o.phone) + '</div></td>' +
        '<td class="hide-sm">' + esc(itemsText(o)) + '<div class="sub">' + esc(o.brand || '') + '</div></td>' +
        '<td class="hide-sm">' + (dn ? esc(dn) : '<span class="muted">—</span>') + '</td>' +
        '<td>' + Y.statusBadge(o.status) + '</td>' +
        '<td class="hide-sm">' + Y.payBadge(o.paymentstatus || 'غير مدفوع') + (o.amount ? '<div class="sub">' + Y.fmtMoney(o.amount) + '</div>' : '') + '</td>' +
        '<td class="hide-sm"><span class="sub">' + Y.fmtDateTime(o.receivedat || o.created_at) + '</span></td>' +
        '<td class="actions"><button class="btn sm secondary" data-act="view">عرض</button></td></tr>';
    }).join('');
    const empty = $('#orders-empty');
    empty.hidden = list.length > 0;
    if (!list.length) {
      empty.innerHTML = icon('box') + '<div>' + (state.orders.length ? 'مفيش طلبات مطابقة للبحث أو الفلاتر.' : 'لسه مفيش طلبات. ابدأ بإنشاء أول طلب.') + '</div>';
    }
    $('#pager-info').textContent = list.length ? 'عرض ' + Y.fmtNum((state.page - 1) * state.pageSize + 1) + ' - ' + Y.fmtNum(Math.min(state.page * state.pageSize, list.length)) + ' من ' + Y.fmtNum(list.length) : '';
    $('#pg-prev').disabled = state.page <= 1;
    $('#pg-next').disabled = state.page >= pages;
    const n = state.selected.size;
    $('#bulkbar').hidden = n === 0;
    $('#bulk-count').textContent = n ? 'تم تحديد ' + Y.fmtNum(n) + ' طلب' : '';
    $('#select-all').checked = slice.length > 0 && slice.every((o) => state.selected.has(o.id));
  }
  ['f-search', 'f-status', 'f-pay', 'f-driver', 'f-from', 'f-to'].forEach((id) => {
    $('#' + id).addEventListener(id === 'f-search' ? 'input' : 'change', () => { state.page = 1; renderOrders(); });
  });
  $('#f-clear').addEventListener('click', () => { ['f-search', 'f-status', 'f-pay', 'f-driver', 'f-from', 'f-to'].forEach((id) => { $('#' + id).value = ''; }); state.page = 1; renderOrders(); });
  $('#pg-prev').addEventListener('click', () => { state.page--; renderOrders(); });
  $('#pg-next').addEventListener('click', () => { state.page++; renderOrders(); });
  $('#select-all').addEventListener('change', (e) => {
    const list = filtered().slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    list.forEach((o) => { if (e.target.checked) state.selected.add(o.id); else state.selected.delete(o.id); });
    renderOrders();
  });
  $('#orders-body').addEventListener('click', (e) => {
    const cb = e.target.closest('.sel');
    if (cb) { if (cb.checked) state.selected.add(cb.dataset.id); else state.selected.delete(cb.dataset.id); renderOrders(); return; }
    const tr = e.target.closest('tr[data-id]');
    if (tr) openDetail(tr.dataset.id);
  });
  $('#bulk-cancel').addEventListener('click', () => { state.selected.clear(); renderOrders(); });
  $('#bulk-apply').addEventListener('click', async () => {
    const status = $('#bulk-status').value;
    const ids = Array.from(state.selected);
    if (!ids.length) return;
    if (!(await Y.confirmBox('تحديث حالة ' + ids.length + ' طلب إلى "' + status + '"؟', 'تحديث'))) return;
    let failed = 0;
    for (const id of ids) {
      const o = state.orders.find((x) => x.id === id); if (!o || o.status === status) continue;
      const r = await setStatus(o, status, true);
      if (!r) failed++;
    }
    state.selected.clear();
    Y.toast(failed ? 'تم التحديث مع ' + failed + ' أخطاء' : 'تم تحديث الحالة', failed ? 'error' : 'success');
    renderOrders();
  });

  /* ---------- export ---------- */
  $('#export-btn').addEventListener('click', () => {
    const list = filtered();
    if (!list.length) { Y.toast('مفيش طلبات للتصدير', 'error'); return; }
    const head = ['رقم الطلب', 'العميل', 'الهاتف', 'العنوان', 'الأجهزة', 'الماركة', 'المبلغ', 'طريقة الدفع', 'حالة الدفع', 'السائق', 'الحالة', 'تاريخ الاستلام', 'ملاحظات'];
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = list.map((o) => [o.id, o.customer, o.phone, o.address, itemsText(o), o.brand, o.amount ?? '', o.paymentmethod, o.paymentstatus, driverName(o), o.status, Y.fmtDateTime(o.receivedat || o.created_at), o.notes || '']);
    const csv = '\ufeff' + [head].concat(rows).map((r) => r.map(cell).join(',')).join('\r\n');
    Y.download('yas-orders-' + new Date().toISOString().slice(0, 10) + '.csv', csv, 'text/csv;charset=utf-8');
    Y.toast('تم تصدير ' + list.length + ' طلب');
  });

  /* ---------- status update ---------- */
  async function setStatus(o, status, quiet, reason) {
    const hist = Array.isArray(o.history) ? o.history.slice() : [];
    const entry = { status, at: new Date().toISOString(), by: me.full_name };
    if (reason) entry.note = reason;
    hist.push(entry);
    const patch = { status, history: hist };
    if (status === 'تعذر التسليم') patch.failure_reason = reason || o.failure_reason || null;
    const { data, error } = await sb.from('orders').update(patch).eq('id', o.id).select().single();
    if (error) { Y.toast(Y.errMsg(error), 'error'); return null; }
    Object.assign(o, data);
    if (!quiet) Y.toast('تم تحديث الحالة', 'success');
    return data;
  }

  /* ---------- order form ---------- */
  const orderDlg = $('#order-dlg'), orderForm = $('#order-form');
  let editing = null;
  const chipsEl = $('#device-chips'), qtyEl = $('#qty-list');
  chipsEl.innerHTML = DEVICE_TYPES.map((t) => '<label class="chip"><input type="checkbox" value="' + esc(t) + '">' + esc(t) + '</label>').join('');
  const qtyState = {};
  function renderQty() {
    qtyEl.innerHTML = Object.keys(qtyState).map((t) => '<div class="qty-row"><span>' + esc(t) + '</span><input type="number" min="1" max="1000" value="' + qtyState[t] + '" data-t="' + esc(t) + '" aria-label="الكمية"></div>').join('');
    $$('.chip', chipsEl).forEach((c) => c.classList.toggle('on', c.querySelector('input').checked));
  }
  chipsEl.addEventListener('change', (e) => {
    const t = e.target.value;
    if (e.target.checked) qtyState[t] = qtyState[t] || 1; else delete qtyState[t];
    renderQty();
  });
  qtyEl.addEventListener('input', (e) => { const i = e.target.closest('input'); if (i) qtyState[i.dataset.t] = Math.max(1, parseInt(i.value, 10) || 1); });

  function fillSelect(name, values, current) {
    orderForm.elements[name].innerHTML = values.map((v) => '<option' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
  }
  function openOrderForm(o) {
    editing = o;
    orderForm.reset();
    $('#order-err').textContent = '';
    $('#order-dlg-title').textContent = o ? 'تعديل الطلب ' + o.id : 'طلب جديد';
    $('#order-save').textContent = o ? 'حفظ التعديلات' : 'حفظ الطلب';
    Object.keys(qtyState).forEach((k) => delete qtyState[k]);
    $$('input', chipsEl).forEach((i) => { i.checked = false; });
    fillSelect('paymentmethod', PAY_METHODS, o ? o.paymentmethod : PAY_METHODS[0]);
    fillSelect('paymentstatus', PAY_STATUSES, o ? o.paymentstatus : PAY_STATUSES[0]);
    const f = orderForm.elements;
    const drv = state.drivers.filter((d) => d.active || (o && d.id === o.driver_id));
    f.driver_id.innerHTML = '<option value="">' + (o && !o.driver_id && o.driver ? esc(o.driver) + ' (سجل قديم)' : 'بدون سائق حاليًا') + '</option>' + drv.map((d) => '<option value="' + d.id + '">' + esc(d.full_name) + (d.active ? '' : ' (متوقف)') + '</option>').join('');
    f.receivedat.value = Y.toLocalInput(o ? (o.receivedat || o.created_at) : new Date());
    if (o) {
      f.customer.value = o.customer || ''; f.phone.value = o.phone || ''; f.address.value = o.address || ''; f.maplink.value = o.maplink || '';
      f.brand.value = o.brand || ''; f.details.value = o.details || ''; f.amount.value = o.amount ?? ''; f.notes.value = o.notes || '';
      f.driver_id.value = o.driver_id || '';
      itemsOf(o).forEach((i) => { const cb = $$('input', chipsEl).find((x) => x.value === i.type); if (cb) { cb.checked = true; qtyState[i.type] = i.qty || 1; } });
    }
    renderQty();
    orderDlg.showModal();
  }
  orderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = orderForm.elements, err = $('#order-err');
    const v = (n) => f[n].value.trim();
    const items = Object.keys(qtyState).map((t) => ({ type: t, qty: qtyState[t] }));
    const phone = Y.normPhone(v('phone'));
    let msg = '';
    if (v('customer').length < 3) msg = 'اكتب اسم العميل (3 حروف على الأقل)';
    else if (!Y.isPhone(phone)) msg = 'رقم الهاتف لازم يبدأ بـ 01 ويكون 11 رقم';
    else if (v('address').length < 8) msg = 'اكتب العنوان بالتفصيل';
    else if (v('maplink') && !Y.safeUrl(v('maplink'))) msg = 'رابط الخريطة غير صالح (لازم يبدأ بـ https://)';
    else if (!items.length) msg = 'اختار نوع جهاز واحد على الأقل';
    else if (v('brand').length < 2) msg = 'اكتب الماركة أو الموديل';
    else if (v('details').length < 5) msg = 'اكتب تفاصيل الطلب';
    else if (v('amount') !== '' && !(Number(v('amount')) >= 0)) msg = 'المبلغ غير صالح';
    err.textContent = msg;
    if (msg) return;
    const row = {
      customer: v('customer'), phone, address: v('address'), maplink: v('maplink') || null,
      devicetype: items.map((i) => i.type).join('، '), items, quantity: items.reduce((a, i) => a + i.qty, 0),
      brand: v('brand'), details: v('details'), amount: v('amount') === '' ? null : Number(v('amount')),
      paymentmethod: v('paymentmethod'), paymentstatus: v('paymentstatus'), notes: v('notes') || null,
      receivedat: f.receivedat.value ? new Date(f.receivedat.value).toISOString() : new Date().toISOString(),
    };
    const newDriver = f.driver_id.value || null;
    const btn = $('#order-save'); btn.disabled = true;
    try {
      let res;
      if (editing) {
        if (newDriver !== (editing.driver_id || null) && (newDriver || editing.driver_id)) {
          row.driver_id = newDriver;
          if (!newDriver) { row.driver = null; row.driverphone = null; }
        }
        res = await sb.from('orders').update(row).eq('id', editing.id).select().single();
      } else {
        row.driver_id = newDriver;
        row.status = 'تم طلبه';
        row.history = [{ status: 'تم طلبه', at: new Date().toISOString(), by: me.full_name }];
        res = await sb.from('orders').insert(row).select().single();
      }
      if (res.error) throw res.error;
      if (editing) Object.assign(editing, res.data); else state.orders.unshift(res.data);
      orderDlg.close();
      Y.toast(editing ? 'تم حفظ التعديلات' : 'تم تسجيل الطلب ' + res.data.id, 'success');
      render();
    } catch (ex) {
      err.textContent = Y.errMsg(ex);
    } finally { btn.disabled = false; }
  });

  /* ---------- order detail ---------- */
  const detailDlg = $('#detail-dlg');
  async function signedUrl(path) {
    if (!path) return '';
    if (/^data:image\//.test(path)) return path;
    const { data } = await sb.storage.from('proofs').createSignedUrl(path, 600);
    return (data && data.signedUrl) || '';
  }
  function trackLink(o) { return new URL('track.html?id=' + encodeURIComponent(o.id), location.href).href; }
  async function openDetail(id) {
    const o = state.orders.find((x) => x.id === id); if (!o) return;
    $('#d-title').textContent = 'طلب ' + o.id;
    $('#d-status').innerHTML = Y.statusBadge(o.status);
    const hist = (Array.isArray(o.history) ? o.history : []).slice().reverse();
    const dn = driverName(o);
    const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
    let html = '<dl class="kv">' +
      kv('العميل', esc(o.customer)) +
      kv('الهاتف', '<a class="num" href="tel:' + esc(o.phone) + '">' + esc(o.phone) + '</a> &nbsp; <a href="' + esc(Y.waLink(o.phone)) + '" target="_blank" rel="noopener">واتساب</a>') +
      kv('العنوان', esc(o.address) + ' &nbsp; <a href="' + esc(Y.mapsHref(o)) + '" target="_blank" rel="noopener">فتح الخريطة</a>') +
      kv('الأجهزة', esc(itemsText(o)) + ' <span class="muted">(الإجمالي ' + Y.fmtNum(o.quantity || 0) + ')</span>') +
      kv('الماركة / الموديل', esc(o.brand || '—')) +
      kv('التفاصيل', esc(o.details || '—')) +
      kv('الدفع', esc(o.paymentmethod || '—') + ' &nbsp; ' + Y.payBadge(o.paymentstatus || 'غير مدفوع') + (o.amount ? ' &nbsp; <b>' + Y.fmtMoney(o.amount) + '</b>' : '')) +
      kv('السائق', dn ? esc(dn) + (o.driverphone ? ' &nbsp; <a class="num" href="tel:' + esc(o.driverphone) + '">' + esc(o.driverphone) + '</a>' : '') : '<span class="muted">لم يُسند بعد</span>') +
      kv('تاريخ الاستلام', Y.fmtDateTime(o.receivedat || o.created_at)) +
      (o.notes ? kv('ملاحظات داخلية', esc(o.notes)) : '') +
      (o.status === 'تعذر التسليم' && o.failure_reason ? kv('سبب التعذر', '<span style="color:var(--bad);font-weight:700">' + esc(o.failure_reason) + '</span>') : '') +
      '</dl>';
    html += '<div><h4 style="margin-bottom:10px">سجل الحالة</h4><ul class="timeline">' + (hist.length ? hist.map((h) => '<li><div>' + Y.statusBadge(h.status) + (h.by ? ' <span class="muted small">بواسطة ' + esc(h.by) + '</span>' : '') + '</div><div class="when">' + Y.fmtDateTime(h.at) + (h.note ? ' · ' + esc(h.note) : '') + '</div></li>').join('') : '<li class="muted">لا يوجد سجل</li>') + '</ul></div>';
    html += '<div id="d-proof"></div>';
    if (o.feedback_at || o.driver_rating) {
      html += '<div><h4 style="margin-bottom:10px">تقييم العميل</h4><dl class="kv">' + kv('السائق', Y.stars(o.driver_rating)) + kv('المنتج', Y.stars(o.product_rating)) + kv('الخدمة', Y.stars(o.service_rating)) + (o.customernotes ? kv('ملاحظات', esc(o.customernotes)) : '') + '</dl></div>';
    }
    $('#d-body').innerHTML = html;

    const foot = $('#d-foot');
    foot.innerHTML = '<div class="row wrap" style="margin-inline-end:auto"><select id="d-status-sel" style="width:auto">' + STATUSES.map((s) => '<option' + (s === o.status ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select><button class="btn sm" id="d-apply">تحديث الحالة</button></div>' +
      '<button class="btn sm secondary" data-a="link" title="نسخ رابط التتبع">' + icon('copy') + 'رابط التتبع</button>' +
      '<a class="btn sm secondary" data-a="wa" target="_blank" rel="noopener" href="' + esc(Y.waLink(o.phone, 'تابع طلبك ' + o.id + ' من هنا: ' + trackLink(o))) + '">' + icon('share') + 'إرسال للعميل</a>' +
      '<button class="btn sm secondary" data-a="print">' + icon('print') + 'طباعة</button>' +
      '<button class="btn sm secondary" data-a="edit">' + icon('edit') + 'تعديل</button>' +
      (isAdmin ? '<button class="btn sm danger" data-a="del">' + icon('trash') + 'حذف</button>' : '');
    foot.onclick = async (e) => {
      const b = e.target.closest('[data-a],#d-apply'); if (!b) return;
      if (b.id === 'd-apply') {
        const s = $('#d-status-sel').value; if (s === o.status) return;
        let reason = null;
        if (s === 'تعذر التسليم') { reason = window.prompt('سبب تعذر التسليم (اختياري)') || null; }
        if (await setStatus(o, s, false, reason)) { openDetail(o.id); render(); }
      } else if (b.dataset.a === 'link') {
        try { await navigator.clipboard.writeText(trackLink(o)); Y.toast('تم نسخ رابط التتبع', 'success'); } catch (x) { Y.toast(trackLink(o)); }
      } else if (b.dataset.a === 'print') { printOrder(o);
      } else if (b.dataset.a === 'edit') { detailDlg.close(); openOrderForm(o);
      } else if (b.dataset.a === 'del') {
        if (!(await Y.confirmBox('حذف الطلب ' + o.id + ' نهائيًا؟ مينفعش التراجع.', 'حذف', true))) return;
        const { error } = await sb.from('orders').delete().eq('id', o.id);
        if (error) { Y.toast(Y.errMsg(error), 'error'); return; }
        state.orders = state.orders.filter((x) => x.id !== o.id); state.selected.delete(o.id);
        detailDlg.close(); Y.toast('تم حذف الطلب'); render();
      }
    };
    if (!detailDlg.open) detailDlg.showModal();

    if (o.deliveryphoto || o.signature) {
      const [p, s] = await Promise.all([signedUrl(o.deliveryphoto), signedUrl(o.signature)]);
      const box = $('#d-proof');
      if (box && (p || s)) {
        box.innerHTML = '<h4 style="margin-bottom:10px">إثبات التسليم</h4><div class="proof">' +
          (p ? '<figure><img src="' + esc(p) + '" alt="صورة التسليم" data-big><figcaption class="muted small">صورة التسليم</figcaption></figure>' : '') +
          (s ? '<figure><img src="' + esc(s) + '" alt="توقيع العميل" data-big><figcaption class="muted small">توقيع العميل</figcaption></figure>' : '') + '</div>';
      }
    }
  }
  $('#d-body').addEventListener('click', (e) => {
    const img = e.target.closest('img[data-big]'); if (!img) return;
    $('#image-big').src = img.src; $('#image-dlg').showModal();
  });

  function printOrder(o) {
    const dn = driverName(o);
    $('#print-area').innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px"><img src="img/logo.png" alt="YAS" style="height:70px"><div style="text-align:left"><h2>بوليصة تسليم</h2><div>رقم الطلب: <b>' + esc(o.id) + '</b></div><div>' + Y.fmtDateTime(o.receivedat || o.created_at) + '</div></div></div>' +
      '<table><tbody>' +
      '<tr><th style="width:150px">العميل</th><td>' + esc(o.customer) + '</td></tr>' +
      '<tr><th>الهاتف</th><td>' + esc(o.phone) + '</td></tr>' +
      '<tr><th>العنوان</th><td>' + esc(o.address) + '</td></tr>' +
      '<tr><th>الأجهزة</th><td>' + esc(itemsText(o)) + '</td></tr>' +
      '<tr><th>الماركة / الموديل</th><td>' + esc(o.brand || '') + '</td></tr>' +
      '<tr><th>التفاصيل</th><td>' + esc(o.details || '') + '</td></tr>' +
      '<tr><th>الدفع</th><td>' + esc(o.paymentmethod || '') + ' - ' + esc(o.paymentstatus || '') + (o.amount ? ' - ' + Y.fmtMoney(o.amount) : '') + '</td></tr>' +
      '<tr><th>السائق</th><td>' + esc(dn || '') + '</td></tr>' +
      '</tbody></table>' +
      '<div style="display:flex;justify-content:space-between;margin-top:60px"><div>توقيع المستلم: ____________________</div><div>توقيع السائق: ____________________</div></div>';
    setTimeout(() => { window.print(); }, 150);
  }

  /* ---------- team ---------- */
  async function loadStaff() {
    if (!isAdmin) return;
    const { data, error } = await sb.rpc('list_staff');
    if (error) { Y.toast(Y.errMsg(error), 'error'); return; }
    state.staff = data;
    $('#staff-body').innerHTML = data.map((s) =>
      '<tr><td><b>' + esc(s.full_name) + '</b>' + (s.id === me.id ? ' <span class="badge plain">أنت</span>' : '') + '</td><td class="num">' + esc(Y.displayLogin(s.email)) + '</td><td class="num">' + esc(s.phone || '—') + '</td><td>' + esc(ROLE_LABEL[s.role] || s.role) + '</td>' +
      '<td>' + (s.active ? '<span class="badge s-done">مفعّل</span>' : '<span class="badge s-failed">متوقف</span>') + '</td><td class="hide-sm"><span class="sub">' + (s.last_sign_in_at ? Y.fmtDateTime(s.last_sign_in_at) : 'لم يدخل بعد') + '</span></td>' +
      '<td class="actions"><button class="btn sm secondary" data-sa="edit" data-id="' + s.id + '">تعديل</button> <button class="btn sm secondary" data-sa="pw" data-id="' + s.id + '">كلمة مرور جديدة</button></td></tr>').join('');
  }
  const staffDlg = $('#staff-dlg'), staffForm = $('#staff-form');
  let staffEditing = null;
  function openStaff(s) {
    staffEditing = s; staffForm.reset(); $('#staff-err').textContent = '';
    const f = staffForm.elements;
    $('#staff-title').textContent = s ? 'تعديل ' + s.full_name : 'إضافة موظف';
    $('#login-field').hidden = !!s; $('#pw-field').hidden = !!s; $('#active-field').hidden = !s;
    f.login.required = !s; f.password.required = !s;
    if (s) { f.full_name.value = s.full_name; f.phone.value = s.phone || ''; f.role.value = s.role; f.active.checked = s.active; }
    else { f.password.value = Y.randomPassword(12); }
    staffDlg.showModal();
  }
  $('#add-staff').addEventListener('click', () => openStaff(null));
  $('#gen-pw').addEventListener('click', () => { staffForm.elements.password.value = Y.randomPassword(12); });
  $('#staff-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sa]'); if (!b) return;
    const s = state.staff.find((x) => x.id === b.dataset.id); if (!s) return;
    if (b.dataset.sa === 'edit') openStaff(s); else resetPassword(s);
  });
  function showCredentials(title, login, pw) {
    const d = document.createElement('dialog'); d.className = 'narrow';
    d.innerHTML = '<div class="dlg"><div class="dlg-head"><h3></h3></div><div class="dlg-body stack"><div class="alert info">احفظ البيانات دي وسلّمها للموظف دلوقتي. كلمة المرور مش هتظهر تاني.</div><dl class="kv"><dt>اسم الدخول</dt><dd class="num" data-l></dd><dt>كلمة المرور</dt><dd class="num" data-p style="font-weight:800;font-size:17px"></dd></dl></div><div class="dlg-foot"><button class="btn secondary" data-copy>نسخ البيانات</button><button class="btn" data-ok>تم</button></div></div>';
    d.querySelector('h3').textContent = title; d.querySelector('[data-l]').textContent = login; d.querySelector('[data-p]').textContent = pw;
    d.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ok]')) d.close();
      if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText('اسم الدخول: ' + login + '\nكلمة المرور: ' + pw + '\nالرابط: ' + new URL('login.html', location.href).href); Y.toast('تم النسخ', 'success'); } catch (x) { Y.toast('تعذر النسخ', 'error'); } }
    });
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d); d.showModal();
  }
  function resetPassword(s) {
    const d = document.createElement('dialog'); d.className = 'narrow';
    d.innerHTML = '<form class="dlg"><div class="dlg-head"><h3></h3></div><div class="dlg-body stack"><label class="field"><span>كلمة المرور الجديدة</span><span class="row"><input type="text" class="ltr" minlength="8" required style="flex:1" data-pw><button type="button" class="btn secondary sm" data-gen>توليد</button></span></label><div class="err-text" data-err></div></div><div class="dlg-foot"><button type="button" class="btn secondary" data-no>إلغاء</button><button class="btn" type="submit">حفظ</button></div></form>';
    d.querySelector('h3').textContent = 'كلمة مرور جديدة لـ ' + s.full_name;
    const inp = d.querySelector('[data-pw]'); inp.value = Y.randomPassword(12);
    d.querySelector('[data-gen]').addEventListener('click', () => { inp.value = Y.randomPassword(12); });
    d.querySelector('[data-no]').addEventListener('click', () => d.close());
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const { error } = await sb.rpc('set_staff_password', { p_id: s.id, p_password: inp.value });
      if (error) { d.querySelector('[data-err]').textContent = Y.errMsg(error); return; }
      d.close(); showCredentials('تم تغيير كلمة المرور', Y.displayLogin(s.email), inp.value);
    });
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d); d.showModal();
  }
  staffForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = staffForm.elements, err = $('#staff-err'); err.textContent = '';
    const name = f.full_name.value.trim(), phone = Y.normPhone(f.phone.value);
    if (name.length < 2) { err.textContent = 'اكتب الاسم'; return; }
    if (f.phone.value.trim() && !Y.isPhone(phone)) { err.textContent = 'رقم الهاتف غير صالح'; return; }
    const btn = $('#staff-save'); btn.disabled = true;
    try {
      if (staffEditing) {
        const { error } = await sb.rpc('update_staff', { p_id: staffEditing.id, p_name: name, p_phone: f.phone.value.trim() ? phone : '', p_role: f.role.value, p_active: f.active.checked });
        if (error) throw error;
        staffDlg.close(); Y.toast('تم حفظ التعديلات', 'success');
      } else {
        const login = f.login.value.trim();
        if (login.length < 3) { err.textContent = 'اكتب اسم المستخدم'; return; }
        if (f.password.value.length < 8) { err.textContent = 'كلمة المرور 8 أحرف على الأقل'; return; }
        const email = Y.loginEmail(login);
        const { error } = await sb.rpc('create_staff', { p_email: email, p_password: f.password.value, p_name: name, p_phone: f.phone.value.trim() ? phone : '', p_role: f.role.value });
        if (error) throw error;
        const pw = f.password.value;
        staffDlg.close(); showCredentials('تم إنشاء الحساب', Y.displayLogin(email), pw);
      }
      await Promise.all([loadStaff(), loadDrivers()]); fillFilters();
    } catch (ex) { err.textContent = Y.errMsg(ex); } finally { btn.disabled = false; }
  });

  /* ---------- boot ---------- */
  fillFilters();
  go(location.hash.slice(1) || 'orders');
  await refresh(true);
  setInterval(() => {
    if (document.hidden || document.querySelector('dialog[open]')) return;
    refresh(true);
  }, 45000);
})();
