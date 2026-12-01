/* Sales / admin console */
(async function () {
  'use strict';
  const Y = window.YAS;
  const { sb, $, $$, esc, icon, hydrateIcons, STATUSES, ACTIVE_STATUSES, DEVICE_TYPES, PAY_METHODS, PAY_STATUSES, ROLE_LABEL } = Y;

  /* admin.html and sales.html share this script.
     Admin-only features (team approvals, staff, deleting orders) run only on admin.html. */
  const PAGE = document.body.dataset.page === 'admin' ? 'admin' : 'sales';
  const ctx = await Y.requireRole(PAGE === 'admin' ? ['admin'] : ['admin', 'sales']);
  const me = ctx.profile;
  const isAdmin = me.role === 'admin';
  const canAdmin = isAdmin && PAGE === 'admin';

  const state = { orders: [], drivers: [], view: 'board', period: 'today', page: 1, pageSize: 30, selected: new Set(), staff: [], charts: {} };

  /* ---------- shell ---------- */
  $('#shell').hidden = false;
  hydrateIcons();
  $('#refresh-btn').innerHTML = icon('refresh');
  $('#logout-btn').innerHTML = icon('logout');
  $('#plus-i').innerHTML = icon('plus');
  Y.bindThemeToggle($('#theme-btn'));
  $('#u-avatar').textContent = (me.full_name || '?').trim().charAt(0);
  $('#u-name').textContent = me.full_name;
  $('#u-role').textContent = ROLE_LABEL[me.role] || me.role;
  if (canAdmin) $('#nav-team').hidden = false;
  $('#u-role').textContent = PAGE === 'admin' ? ROLE_LABEL.admin : (ROLE_LABEL[me.role] || me.role);
  $('#logout-btn').addEventListener('click', Y.logout);

  /* quick switch between the admin console and the sales page */
  const otherPage = PAGE === 'admin' ? { href: 'sales.html', label: 'صفحة المبيعات' } : (isAdmin ? { href: 'admin.html', label: 'لوحة التحكم' } : null);
  if (otherPage) {
    const a = document.createElement('a');
    a.className = 'btn secondary sm';
    a.href = otherPage.href;
    a.textContent = otherPage.label;
    a.style.marginInlineEnd = '10px';
    a.style.alignSelf = 'center';
    const who = document.querySelector('.strip .who');
    if (who) who.parentNode.insertBefore(a, who);
  }

  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { const d = c.closest('dialog'); if (d) d.close(); }
  });

  const VIEWS = ['board', 'orders', 'drivers', 'dashboard', 'team'];
  function go(view) {
    if (view === 'team' && !canAdmin) view = 'board';
    if (!VIEWS.includes(view)) view = 'board';
    state.view = view;
    VIEWS.forEach((v) => { $('#view-' + v).hidden = v !== view; });
    $$('.stop[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
    window.scrollTo(0, 0);
    render();
  }
  $$('.stop[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view)));
  $$('[data-action="new-order"]').forEach((b) => b.addEventListener('click', () => openOrderForm(null)));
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
    const { data, error } = await sb.from('profiles').select('id, full_name, phone, active').eq('role', 'driver').neq('status', 'pending').order('full_name');
    if (error) throw error;
    state.drivers = data;
  }
  async function pendingCount() {
    const { data } = await sb.rpc('list_staff');
    if (data) { state.staff = data; paintTeamBadge(); }
  }
  async function refresh(silent) {
    try {
      await Promise.all([loadOrders(), loadDrivers(), canAdmin && state.view !== 'team' ? pendingCount() : null]);
      if (!silent) Y.toast('تم التحديث');
    } catch (e) {
      Y.toast(Y.errMsg(e), 'error');
    }
    fillFilters();
    render();
  }
  $('#refresh-btn').addEventListener('click', () => refresh(false));

  /* ---------- drivers live map ---------- */
  let dmap = null, dlayer = null, dtimer = null, dfit = false;
  async function renderDrivers() {
    clearTimeout(dtimer);
    if (state.view !== 'drivers') return;
    if (!dmap) {
      dmap = L.map('drv-map').setView([31.4165, 31.8133], 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(dmap);
      dlayer = L.layerGroup().addTo(dmap);
    }
    setTimeout(() => dmap.invalidateSize(), 100);
    const { data, error } = await sb.from('driver_locations').select('*');
    if (!error) {
      dlayer.clearLayers(); const pts = [];
      const rows = (data || []).map((r) => ({ r, d: state.drivers.find((x) => x.id === r.driver_id), mins: Math.max(0, Math.round((Date.now() - new Date(r.updated_at).getTime()) / 60000)) }))
        .filter((x) => x.mins <= 30);
      rows.forEach((x) => {
        const ll = [x.r.lat, x.r.lng]; pts.push(ll);
        const out = state.orders.filter((o) => o.driver_id === x.r.driver_id && o.status === 'خرج للتوصيل').length;
        L.marker(ll).addTo(dlayer).bindPopup('<b>' + esc(x.d ? x.d.full_name : 'سائق') + '</b><br>' + (x.mins < 1 ? 'تحديث من أقل من دقيقة' : 'تحديث من ' + Y.fmtNum(x.mins) + ' دقيقة') + (out ? '<br>' + Y.fmtNum(out) + ' طلب خارج للتوصيل' : ''));
      });
      state.orders.filter((o) => o.status === 'خرج للتوصيل' && o.dest_lat != null).forEach((o) => {
        L.circleMarker([o.dest_lat, o.dest_lng], { radius: 7, color: '#b3261e', fillOpacity: .8 }).addTo(dlayer).bindPopup(esc(o.id) + ' · ' + esc(o.customer));
      });
      if (pts.length && !dfit) { dmap.fitBounds(pts, { padding: [40, 40], maxZoom: 15 }); dfit = true; }
      $('#drv-list').innerHTML = rows.length ? rows.map((x) => '<div>' + esc(x.d ? x.d.full_name : 'سائق') + ' · ' + (x.mins < 1 ? 'دلوقتي' : 'من ' + Y.fmtNum(x.mins) + ' دقيقة') + '</div>').join('') : 'مفيش سائق بيشارك موقعه دلوقتي. الموقع بيظهر لما السائق يبدأ توصيل ويفعّل المشاركة.';
    }
    dtimer = setTimeout(renderDrivers, 20000);
  }

  /* ---------- render router ---------- */
  const bar = (n, m) => Math.max(0, Math.min(100, m ? Math.round(n / m * 100) : 0));
  const deliveredAt = (o) => { if (o.status !== 'تم التوصيل') return null; const h = (Array.isArray(o.history) ? o.history : []).filter((x) => x.status === 'تم التوصيل').map((x) => new Date(x.at)); return h.length ? h[h.length - 1] : new Date(o.updated_at || o.created_at); };
  function sayLine() {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const today = state.orders.filter((o) => odate(o) >= t0);
    const out = state.orders.filter((o) => o.status === 'خرج للتوصيل').length;
    const done = state.orders.filter((o) => { const d = deliveredAt(o); return d && d >= t0; }).length;
    const open = state.orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length;
    $('#say').innerHTML = 'النهاردة <b>' + Y.fmtNum(today.length) + '</b> طلبات اتسجّلت، <b>' + Y.fmtNum(done) + '</b> اتسلّم، و<b>' + Y.fmtNum(out) + '</b> في الطريق. فاضل <b>' + Y.fmtNum(open) + '</b> مفتوح.';
  }
  function render() {
    $('#nav-count').textContent = Y.fmtNum(state.orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length);
    sayLine();
    if (state.view === 'board') renderBoard();
    else if (state.view === 'dashboard') renderDashboard();
    else if (state.view === 'orders') renderOrders();
    else if (state.view === 'team') loadStaff();
    else if (state.view === 'drivers') renderDrivers();
  }

  /* ---------- board: one lane per driver ---------- */
  const STAGE_CLS = { 'تم طلبه': 's-new', 'تم الشحن': 's-shipped', 'خرج للتوصيل': 's-out', 'تم التوصيل': 's-done', 'تعذر التسليم': 's-failed' };
  const STAGE_COL = { 'تم طلبه': 'var(--s-new)', 'تم الشحن': 'var(--s-ship)', 'خرج للتوصيل': 'var(--s-out)', 'تم التوصيل': 'var(--s-done)', 'تعذر التسليم': 'var(--s-fail)' };
  let showOld = false;
  $('#show-old').addEventListener('click', () => { showOld = !showOld; $('#show-old').setAttribute('aria-pressed', showOld); $('#show-old').textContent = showOld ? 'إخفاء اللي اتسلّم' : 'إظهار اللي اتسلّم'; renderBoard(); });
  let boardDriver = '';
  function renderBoard() {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    let visible = state.orders.filter((o) => ACTIVE_STATUSES.includes(o.status) || o.status === 'تعذر التسليم' || (o.status === 'تم التوصيل' && (showOld || deliveredAt(o) >= t0)));
    const sel = $('#b-driver');
    const opts = '<option value="">كل السائقين</option><option value="none">مستني سائق</option>' + state.drivers.filter((d) => d.active).map((d) => '<option value="' + esc(d.id) + '">' + esc(d.full_name) + '</option>').join('');
    if (sel.dataset.sig !== opts) { sel.innerHTML = opts; sel.dataset.sig = opts; }
    sel.value = boardDriver;
    if (boardDriver) visible = visible.filter((o) => (boardDriver === 'none' ? !o.driver_id : o.driver_id === boardDriver));
    const dname = (o) => { if (!o.driver_id) return ''; const d = state.drivers.find((x) => x.id === o.driver_id); return d ? d.full_name : (o.driver || 'سائق'); };
    const card = (o) => '<button class="ocard" data-id="' + esc(o.id) + '"><span class="r1"><b class="id num">' + esc(o.id) + '</b>' + (o.amount ? '<span class="amt num">' + esc(Y.fmtMoney(o.amount)) + '</span>' : '') + '</span><span class="cu">' + esc(o.customer) + '</span>' +
      '<span class="dr' + (o.driver_id ? '' : ' none') + '">' + (o.driver_id ? esc(dname(o)) : 'مستني سائق') + '</span></button>';
    const cols = STATUSES.filter((st) => ACTIVE_STATUSES.includes(st) || visible.some((o) => o.status === st));
    const kpi = STATUSES.filter((st) => st !== 'تعذر التسليم' || visible.some((o) => o.status === st)).map((st) => '<div class="kpi" style="--c:' + STAGE_COL[st] + '"><span>' + esc(st) + '</span><b class="num">' + Y.fmtNum(visible.filter((o) => o.status === st).length) + '</b></div>').join('');
    let h = '<div class="kpis">' + kpi + '</div><div class="kb" style="--n:' + cols.length + '">';
    cols.forEach((st) => {
      const mine = visible.filter((o) => o.status === st);
      h += '<section class="kcol' + (mine.length ? '' : ' empty') + '" style="--c:' + STAGE_COL[st] + '"><header><i></i><h3>' + esc(st) + '</h3><span class="n num">' + Y.fmtNum(mine.length) + '</span></header><div class="kbody">' +
        (mine.length ? mine.map(card).join('') : '<div class="kempty">مفيش طلبات</div>') + '</div></section>';
    });
    h += '</div>';
    if (!state.orders.some((o) => ACTIVE_STATUSES.includes(o.status))) h += '<div class="board-empty">مفيش طلبات شغالة دلوقتي. اضغط "طلب جديد" عشان تبدأ.</div>';
    $('#board').innerHTML = h;
  }
  $('#b-driver').addEventListener('change', (e) => { boardDriver = e.target.value; renderBoard(); });
  $('#board').addEventListener('click', (e) => { const b = e.target.closest('.ocard'); if (b) openDetail(b.dataset.id); });

  /* ---------- numbers ---------- */
  function periodStart(p) {
    const d = new Date();
    if (p === 'today') { d.setHours(0, 0, 0, 0); return d; }
    if (p === 'week') { d.setDate(d.getDate() - 6); d.setHours(0, 0, 0, 0); return d; }
    if (p === 'month') { d.setDate(d.getDate() - 29); d.setHours(0, 0, 0, 0); return d; }
    return null;
  }
  $('#period-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    state.period = b.dataset.p;
    $$('#period-tabs button').forEach((t) => t.classList.toggle('on', t === b));
    renderDashboard();
  });

  function renderDashboard() {
    const start = periodStart(state.period);
    const list = state.orders.filter((o) => !start || odate(o) >= start);
    const count = (s) => list.filter((o) => o.status === s).length;
    const live = list.filter((o) => o.status !== 'تعذر التسليم');
    const sum = live.reduce((a, o) => a + (Number(o.amount) || 0), 0);
    const collected = live.filter((o) => o.paymentstatus === 'مدفوع').reduce((a, o) => a + (Number(o.amount) || 0), 0);
    const unpaid = live.filter((o) => o.paymentstatus !== 'مدفوع').length;
    $('#lead').innerHTML = 'اتسجّل <b>' + Y.fmtNum(list.length) + '</b> طلب، اتسلّم منهم <b>' + Y.fmtNum(count('تم التوصيل')) + '</b>، وتعذّر <b>' + Y.fmtNum(count('تعذر التسليم')) + '</b>. قيمة الطلبات (من غير اللي تعذّر) <b>' + Y.fmtMoney(sum) + '</b>، اللي اتحصّل منها <b>' + Y.fmtMoney(collected) + '</b>، و<b>' + Y.fmtNum(unpaid) + '</b> منهم مش مدفوعين بالكامل.';
    $('#bars').innerHTML = STATUSES.map((s) => '<div class="b" style="--c:' + STAGE_COL[s] + '"><span>' + esc(s) + '</span><span class="t"><i style="width:' + bar(count(s), list.length) + '%"></i></span><em>' + Y.fmtNum(count(s)) + '</em></div>').join('');
    const days = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d); }
    const dayKey = (d) => d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
    const perDay = {}; state.orders.forEach((o) => { const k = dayKey(odate(o)); perDay[k] = (perDay[k] || 0) + 1; });
    const mx = Math.max(1, ...days.map((d) => perDay[dayKey(d)] || 0));
    $('#ticks').innerHTML = days.map((d) => { const n = perDay[dayKey(d)] || 0; return '<div style="height:' + (n ? Math.max(4, Math.round(n / mx * 100)) : 2) + '%"><span>' + (n || '') + '</span></div>'; }).join('');
    $('#tick-lbl').innerHTML = days.map((d) => '<span>' + d.getDate() + '</span>').join('');
    $('#drivers-period').textContent = '/ ' + { today: 'النهاردة', week: 'آخر 7 أيام', month: 'آخر 30 يوم', all: 'كل الفترات' }[state.period];
    let h = '<div class="h">السائق</div><div class="h">الطلبات</div><div class="h">اتسلّم</div><div class="h hide-m">تعذر</div><div class="h">النجاح</div>';
    state.drivers.forEach((d) => {
      const mine = list.filter((o) => o.driver_id === d.id);
      const done = mine.filter((o) => o.status === 'تم التوصيل').length;
      const failed = mine.filter((o) => o.status === 'تعذر التسليم').length;
      const closed = done + failed;
      const rated = mine.filter((o) => o.driver_rating);
      const avg = rated.length ? rated.reduce((a, o) => a + o.driver_rating, 0) / rated.length : 0;
      h += '<div class="nm">' + esc(d.full_name) + (d.active ? '' : ' <span class="badge plain s-failed">متوقف</span>') + (avg ? '<div>' + Y.stars(Math.round(avg)) + '</div>' : '') + '</div><div class="n">' + mine.length + '</div><div class="n">' + done + '</div><div class="n hide-m">' + failed + '</div><div class="n">' + (closed ? Math.round(done / closed * 100) + '%' : '—') + '</div>';
    });
    if (!state.drivers.length) h += '<div class="muted" style="grid-column:1/-1;padding:14px 0">لسه مفيش سائقين. ضيفهم من صفحة الفريق.</div>';
    $('#drivers-body').innerHTML = h;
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
    const shown = state.page * state.pageSize;
    const slice = list.slice(0, shown);
    let h = '', lastDay = '';
    slice.forEach((o) => {
      const dn = driverName(o);
      const day = Y.fmtDate(o.receivedat || o.created_at);
      if (day !== lastDay) { h += '<div class="day"><span>' + day + '</span></div>'; lastDay = day; }
      h += '<div class="entry" data-id="' + esc(o.id) + '">' +
        '<span class="id">' + esc(o.id) + '</span>' +
        '<div class="cu"><b>' + esc(o.customer) + '</b><span>' + esc(o.phone) + '</span></div>' +
        '<div class="it">' + esc(itemsText(o)) + '<span>' + (dn ? 'السائق: ' + esc(dn) : 'من غير سائق') + (o.brand ? ' · ' + esc(o.brand) : '') + '</span></div>' +
        '<div class="stt">' + Y.statusBadge(o.status) + '</div>' +
        '<div class="am">' + (o.amount ? esc(Y.fmtMoney(o.amount)) : '') + '<small>' + Y.payBadge(o.paymentstatus || 'غير مدفوع') + '</small></div>' +
        '<span class="ck"><input type="checkbox" class="sel" data-id="' + esc(o.id) + '"' + (state.selected.has(o.id) ? ' checked' : '') + ' aria-label="تحديد"></span></div>';
    });
    $('#orders-body').innerHTML = h;
    const empty = $('#orders-empty');
    empty.hidden = list.length > 0;
    if (!list.length) empty.textContent = state.orders.length ? 'مفيش طلبات مطابقة للبحث أو الفلاتر.' : 'لسه مفيش طلبات. ابدأ بإنشاء أول طلب.';
    $('#pager-info').textContent = list.length ? 'ظاهر ' + Y.fmtNum(Math.min(shown, list.length)) + ' من ' + Y.fmtNum(list.length) : '';
    $('#pg-next').hidden = shown >= list.length;
    const n = state.selected.size;
    $('#bulkbar').hidden = n === 0;
    $('#bulk-count').textContent = n ? 'تم تحديد ' + Y.fmtNum(n) + ' طلب' : '';
    $('#select-all').checked = slice.length > 0 && slice.every((o) => state.selected.has(o.id));
  }
  ['f-search', 'f-status', 'f-pay', 'f-driver', 'f-from', 'f-to'].forEach((id) => {
    $('#' + id).addEventListener(id === 'f-search' ? 'input' : 'change', () => { state.page = 1; renderOrders(); });
  });
  $('#f-clear').addEventListener('click', () => { ['f-search', 'f-status', 'f-pay', 'f-driver', 'f-from', 'f-to'].forEach((id) => { $('#' + id).value = ''; }); state.page = 1; renderOrders(); });
    $('#pg-next').addEventListener('click', () => { state.page++; renderOrders(); });
  $('#select-all').addEventListener('change', (e) => {
    const list = filtered().slice(0, state.page * state.pageSize);
    list.forEach((o) => { if (e.target.checked) state.selected.add(o.id); else state.selected.delete(o.id); });
    renderOrders();
  });
  $('#orders-body').addEventListener('click', (e) => {
    const cb = e.target.closest('.sel');
    if (cb) { if (cb.checked) state.selected.add(cb.dataset.id); else state.selected.delete(cb.dataset.id); renderOrders(); return; }
    const tr = e.target.closest('.entry[data-id]');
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


  /* ---------- order sheet: one question at a time ---------- */
  const STEPS_N = 5; let stepNo = 0;
  function stepMsg(i) {
    const f = orderForm.elements, v = (n) => f[n].value.trim();
    if (i === 0) { if (v('customer').length < 3) return 'اكتب اسم العميل (3 حروف على الأقل)'; if (!Y.isPhone(Y.normPhone(v('phone')))) return 'رقم الهاتف لازم يبدأ بـ 01 ويكون 11 رقم'; }
    if (i === 1) { if (v('address').length < 8) return 'اكتب العنوان بالتفصيل'; if (v('maplink') && !Y.safeUrl(v('maplink'))) return 'رابط الخريطة غير صالح (لازم يبدأ بـ https://)'; }
    if (i === 2) { if (!Object.keys(qtyState).length) return 'اختار نوع جهاز واحد على الأقل'; if (v('brand').length < 2) return 'اكتب الماركة أو الموديل'; if (v('details').length < 5) return 'اكتب تفاصيل الطلب'; }
    if (i === 3) { if (v('amount') === '') return 'اكتب المبلغ (لو مفيش مبلغ اكتب 0)'; if (!(Number(v('amount')) >= 0)) return 'المبلغ غير صالح'; if (Number(v('amount')) > 10000000) return 'المبلغ كبير جدًا، راجعه'; }
    return '';
  }
  /* ---------- destination pin ---------- */
  function setPin(p, how) {
    const f = orderForm.elements;
    f.dest_lat.value = p ? p.lat.toFixed(6) : ''; f.dest_lng.value = p ? p.lng.toFixed(6) : '';
    $('#pin-state').textContent = p ? 'تم تثبيت الدبوس (' + how + '): ' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) : 'مفيش دبوس لسه. الدبوس بيخلي العميل يشوف المسافة والسواق يفتح الملاحة مباشرة.';
  }
  $('#pin-link').addEventListener('click', () => {
    const p = Y.parseCoords(orderForm.elements.maplink.value);
    if (p) setPin(p, 'من الرابط'); else $('#pin-state').textContent = 'الرابط ده مفيهوش إحداثيات (الروابط المختصرة مش بتشتغل). افتح الرابط في جوجل ماب وانسخ الرابط الطويل، أو استخدم "من العنوان".';
  });
  $('#pin-addr').addEventListener('click', async () => {
    const a = orderForm.elements.address.value.trim(); if (a.length < 4) { $('#pin-state').textContent = 'اكتب العنوان الأول'; return; }
    $('#pin-state').textContent = 'بدور على العنوان...';
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=eg&accept-language=ar&q=' + encodeURIComponent(a));
      const j = await r.json();
      if (j[0]) setPin({ lat: +j[0].lat, lng: +j[0].lon }, 'من العنوان'); else $('#pin-state').textContent = 'مالقيتش العنوان ده على الخريطة. جرّب لينك جوجل ماب أو "موقعي الحالي".';
    } catch (x) { $('#pin-state').textContent = 'تعذر البحث دلوقتي، جرّب تاني.'; }
  });
  $('#pin-me').addEventListener('click', () => {
    if (!navigator.geolocation) { $('#pin-state').textContent = 'الجهاز لا يدعم تحديد الموقع'; return; }
    $('#pin-state').textContent = 'بحدد موقعك...';
    navigator.geolocation.getCurrentPosition((p) => setPin({ lat: p.coords.latitude, lng: p.coords.longitude }, 'موقعك الحالي'), () => { $('#pin-state').textContent = 'تعذر تحديد موقعك، اسمح للمتصفح بالوصول للموقع.'; }, { enableHighAccuracy: true, timeout: 15000 });
  });
  orderForm.elements.maplink.addEventListener('change', () => { const p = Y.parseCoords(orderForm.elements.maplink.value); if (p) setPin(p, 'من الرابط'); });

  function showStep(i) {
    stepNo = i;
    $$('.step-q', orderForm).forEach((el) => { el.hidden = Number(el.dataset.step) !== i; });
    $('#segs').innerHTML = Array.from({ length: STEPS_N }, (_, k) => '<i class="' + (k < i ? 'on' : k === i ? 'cur' : '') + '"></i>').join('');
    $('#step-no').textContent = Y.fmtNum(i + 1) + ' من ' + Y.fmtNum(STEPS_N);
    $('#step-back').hidden = i === 0;
    $('#step-next').hidden = i === STEPS_N - 1;
    $('#order-save').hidden = i !== STEPS_N - 1;
    $('#order-err').textContent = '';
    const first = $$('.step-q:not([hidden]) input:not([type=checkbox]):not([type=hidden]), .step-q:not([hidden]) textarea', orderForm)[0];
    if (first && i !== 2) setTimeout(() => first.focus(), 30);
  }
  $('#step-back').addEventListener('click', () => showStep(Math.max(0, stepNo - 1)));
  $('#step-next').addEventListener('click', () => { const m = stepMsg(stepNo); if (m) { $('#order-err').textContent = m; return; } showStep(Math.min(STEPS_N - 1, stepNo + 1)); });
  orderForm.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && stepNo < STEPS_N - 1) { e.preventDefault(); $('#step-next').click(); } });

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
      f.customer.value = o.customer || ''; f.phone.value = o.phone || ''; f.address.value = o.address || ''; f.maplink.value = o.maplink || ''; setPin(o.dest_lat != null ? { lat: o.dest_lat, lng: o.dest_lng } : null, 'محفوظ');
      f.brand.value = o.brand || ''; f.details.value = o.details || ''; f.amount.value = o.amount ?? ''; f.notes.value = o.notes || '';
      f.driver_id.value = o.driver_id || '';
      itemsOf(o).forEach((i) => { const cb = $$('input', chipsEl).find((x) => x.value === i.type); if (cb) { cb.checked = true; qtyState[i.type] = i.qty || 1; } });
    }
    renderQty();
    showStep(0);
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
    else if (v('amount') === '' || !(Number(v('amount')) >= 0)) msg = 'اكتب مبلغ صحيح (لو مفيش مبلغ اكتب 0)';
    err.textContent = msg;
    if (msg) { for (let k = 0; k < STEPS_N; k++) { if (stepMsg(k)) { showStep(k); err.textContent = msg; break; } } return; }
    const row = {
      customer: v('customer'), phone, address: v('address'), maplink: v('maplink') || null, dest_lat: f.dest_lat.value === '' ? null : Number(f.dest_lat.value), dest_lng: f.dest_lng.value === '' ? null : Number(f.dest_lng.value),
      devicetype: items.map((i) => i.type).join('، '), items, quantity: items.reduce((a, i) => a + i.qty, 0),
      brand: v('brand'), details: v('details'), amount: v('amount') === '' ? null : Number(v('amount')),
      paymentmethod: v('paymentmethod'), paymentstatus: v('paymentstatus'), notes: v('notes') || null,
      receivedat: f.receivedat.value ? new Date(f.receivedat.value).toISOString() : new Date().toISOString(),
    };
    if (!editing) {
      const dup = state.orders.find((o) => o.phone === phone && o.brand === row.brand && Date.now() - new Date(o.created_at).getTime() < 30 * 60000);
      if (dup && !confirm('فيه طلب مشابه لنفس الرقم والجهاز اتسجّل من شوية (' + dup.id + '). تسجّل برضه؟')) return;
    }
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
    html += '<div><h4 class="cap">سجل الحالة</h4><ul class="timeline">' + (hist.length ? hist.map((h) => '<li><div>' + Y.statusBadge(h.status) + (h.by ? ' <span class="muted small">بواسطة ' + esc(h.by) + '</span>' : '') + '</div><div class="when">' + Y.fmtDateTime(h.at) + (h.note ? ' · ' + esc(h.note) : '') + '</div></li>').join('') : '<li class="muted">لا يوجد سجل</li>') + '</ul></div>';
    html += '<div id="d-proof"></div>';
    if (o.feedback_at || o.driver_rating) {
      html += '<div><h4 class="cap">تقييم العميل</h4><dl class="kv">' + kv('السائق', Y.stars(o.driver_rating)) + kv('المنتج', Y.stars(o.product_rating)) + kv('الخدمة', Y.stars(o.service_rating)) + (o.customernotes ? kv('ملاحظات', esc(o.customernotes)) : '') + '</dl></div>';
    }
    $('#d-body').innerHTML = html;

    const foot = $('#d-foot');
    foot.innerHTML = '<div class="row wrap" style="margin-inline-end:auto"><select id="d-status-sel" style="width:auto;min-height:36px;font-size:14px">' + STATUSES.map((s) => '<option' + (s === o.status ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select><button class="btn sm" id="d-apply">تحديث الحالة</button></div>' +
      '<button class="btn sm secondary" data-a="link" title="نسخ رابط التتبع">' + icon('copy') + 'رابط التتبع</button>' +
      '<a class="btn sm secondary" data-a="wa" target="_blank" rel="noopener" href="' + esc(Y.waLink(o.phone, 'تابع طلبك ' + o.id + ' من هنا: ' + trackLink(o))) + '">' + icon('share') + 'إرسال للعميل</a>' +
      '<button class="btn sm secondary" data-a="print">' + icon('print') + 'طباعة</button>' +
      '<button class="btn sm secondary" data-a="edit">' + icon('edit') + 'تعديل</button>' +
      (canAdmin ? '<button class="btn sm danger" data-a="del">' + icon('trash') + 'حذف</button>' : '');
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
        box.innerHTML = '<h4 class="cap">إثبات التسليم</h4><div class="proof">' +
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
      '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:10px;margin-bottom:14px"><img src="img/logo.svg" alt="YAS" style="height:70px"><div style="text-align:left"><h2>بوليصة تسليم</h2><div>رقم الطلب: <b>' + esc(o.id) + '</b></div><div>' + Y.fmtDateTime(o.receivedat || o.created_at) + '</div></div></div>' +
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
    if (!canAdmin) return;
    const { data, error } = await sb.rpc('list_staff');
    if (error) { Y.toast(Y.errMsg(error), 'error'); return; }
    state.staff = data;
    paintTeamBadge();
    const row = (s) => {
      const pend = s.status === 'pending';
      const st = pend ? '<span class="badge s-wait">في انتظار الموافقة</span>' : (s.active ? '<span class="badge s-done">مفعّل</span>' : '<span class="badge s-failed">' + (s.status === 'rejected' ? 'مرفوض / متوقف' : 'متوقف') + '</span>');
      const acts = pend
        ? '<button class="btn sm" data-sa="approve" data-id="' + s.id + '">قبول</button><button class="link no" data-sa="reject" data-id="' + s.id + '">رفض</button><button class="link no" data-sa="del" data-id="' + s.id + '">حذف</button>'
        : '<button class="link" data-sa="edit" data-id="' + s.id + '">تعديل</button><button class="link" data-sa="pw" data-id="' + s.id + '">كلمة مرور جديدة</button>' + (s.id === me.id ? '' : (s.status === 'rejected' ? '<button class="link ok" data-sa="approve" data-id="' + s.id + '">قبول</button>' : '') + '<button class="link no" data-sa="del" data-id="' + s.id + '">حذف</button>');
      return '<div class="p' + (pend ? ' pend' : '') + '"><span class="ini">' + esc((s.full_name || '?').trim().charAt(0)) + '</span><span class="nm">' + esc(s.full_name) + (s.id === me.id ? ' <span class="badge plain">أنت</span>' : '') + '</span><span class="lg">' + esc(Y.displayLogin(s.email)) + (s.phone && Y.displayLogin(s.email) !== s.phone ? ' · ' + esc(s.phone) : '') + '</span>' +
        '<span>' + esc(ROLE_LABEL[s.role] || s.role) + ' ' + st + '</span><span class="muted small">' + (pend ? 'سجّل ' + Y.fmtDateTime(s.created_at) : (s.last_sign_in_at ? 'آخر دخول ' + Y.fmtDateTime(s.last_sign_in_at) : 'لم يدخل بعد')) + '</span>' +
        '<span class="acts">' + acts + '</span></div>';
    };
    const pending = data.filter((s) => s.status === 'pending'), rest = data.filter((s) => s.status !== 'pending');
    $('#staff-body').innerHTML = (pending.length ? '<div class="staff-pending"><h4>طلبات تسجيل مستنية موافقتك (' + Y.fmtNum(pending.length) + ')</h4>' + pending.map(row).join('') + '</div>' : '<div class="alert info" style="margin-bottom:18px">مفيش طلبات تسجيل مستنية.</div>') + rest.map(row).join('');
  }
  function paintTeamBadge() {
    const n = state.staff.filter((s) => s.status === 'pending').length;
    let c = document.querySelector('#nav-team .cnt');
    if (!c) { c = document.createElement('span'); c.className = 'cnt'; $('#nav-team').appendChild(c); }
    c.textContent = Y.fmtNum(n); c.hidden = !n;
  }
  async function staffAction(s, act) {
    if (act === 'del' && !(await Y.confirmBox('حذف حساب ' + s.full_name + ' نهائيًا؟', 'حذف', true))) return;
    if (act === 'reject' && !(await Y.confirmBox('رفض طلب ' + s.full_name + '؟', 'رفض', true))) return;
    const fn = { approve: 'approve_staff', reject: 'reject_staff', del: 'delete_staff' }[act];
    const { error } = await sb.rpc(fn, { p_id: s.id });
    if (error) { Y.toast(Y.errMsg(error), 'error'); return; }
    Y.toast(act === 'approve' ? 'تمت الموافقة. تقدر يدخل دلوقتي' : act === 'reject' ? 'تم الرفض' : 'تم الحذف', 'success');
    await Promise.all([loadStaff(), loadDrivers()]); fillFilters();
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
    if (b.dataset.sa === 'edit') openStaff(s); else if (b.dataset.sa === 'pw') resetPassword(s); else staffAction(s, b.dataset.sa);
  });
  function showCredentials(title, login, pw) {
    const d = document.createElement('dialog'); d.className = 'narrow';
    d.innerHTML = '<div class="dlg"><div class="dlg-head"><h3></h3></div><div class="dlg-body stack"><div class="alert info">احفظ البيانات دي وسلّمها للموظف دلوقتي. كلمة المرور مش هتظهر تاني.</div><dl class="kv"><dt>اسم الدخول</dt><dd class="num" data-l></dd><dt>كلمة المرور</dt><dd class="num" data-p style="font-weight:800;font-size:17px"></dd></dl></div><div class="dlg-foot"><button class="btn secondary" data-copy>نسخ البيانات</button><button class="btn" data-ok>تم</button></div></div>';
    d.querySelector('h3').textContent = title; d.querySelector('[data-l]').textContent = login; d.querySelector('[data-p]').textContent = pw;
    d.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ok]')) d.close();
      if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText('اسم الدخول: ' + login + '\nكلمة المرور: ' + pw + '\nالرابط: ' + new URL('index.html', location.href).href); Y.toast('تم النسخ', 'success'); } catch (x) { Y.toast('تعذر النسخ', 'error'); } }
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
  go(location.hash.slice(1) || 'board');
  await refresh(true);
  setInterval(() => {
    if (document.hidden || document.querySelector('dialog[open]')) return;
    refresh(true);
  }, 45000);
})();
