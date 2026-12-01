(function () {
  'use strict';
  const { sb, $, icon, hydrateIcons, ROLE_HOME, loginEmail, bindThemeToggle } = window.YAS;
  hydrateIcons();
  bindThemeToggle($('#theme-btn'));

  const form = $('#login-form');
  const alertBox = $('#login-alert');
  const btn = $('#login-btn');
  const pw = $('#password');
  const tg = $('#pw-toggle');
  tg.innerHTML = icon('eye');
  tg.addEventListener('click', () => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    tg.innerHTML = icon(show ? 'eyeoff' : 'eye');
  });

  function showError(msg) { alertBox.textContent = msg; alertBox.hidden = false; }

  const params = new URLSearchParams(location.search);
  if (params.get('e') === 'registered') showError('تم التسجيل. سجّل دخول بنفس رقم الموبايل.');
  if (params.get('e') === 'rejected') showError('تم رفض طلب التسجيل. كلم مدير النظام.');
  if (params.get('e') === 'inactive') showError('الحساب ده متوقف أو غير موجود. كلم مدير النظام.');

  // already signed in -> go to the right page
  (async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return;
    const { data } = await sb.from('profiles').select('role, active, status').eq('id', session.user.id).maybeSingle();
    if (data && data.active) location.replace(ROLE_HOME[data.role]);
    else if (data && data.status === 'pending') location.replace('pending.html');
  })();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.hidden = true;
    const u = $('#email').value.trim();
    if (!u || !pw.value) { showError('اكتب اسم المستخدم وكلمة المرور'); return; }
    btn.disabled = true; btn.textContent = 'جاري الدخول...';
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: loginEmail(u), password: pw.value });
      if (error) { showError(/network|fetch/i.test(error.message) ? 'تعذر الاتصال بالخادم، حاول تاني' : 'اسم المستخدم أو كلمة المرور غير صحيحة'); return; }
      const { data: prof } = await sb.from('profiles').select('role, active, status').eq('id', data.user.id).maybeSingle();
      if (prof && prof.status === 'pending') { location.replace('pending.html'); return; }
      if (prof && prof.status === 'rejected') { await sb.auth.signOut(); showError('تم رفض طلب التسجيل أو الحساب متوقف. كلم مدير النظام.'); return; }
      if (!prof || !prof.active) { await sb.auth.signOut(); showError('الحساب ده متوقف. كلم مدير النظام.'); return; }
      location.replace(ROLE_HOME[prof.role]);
    } catch (err) {
      showError('تعذر الاتصال بالخادم، حاول تاني');
    } finally {
      btn.disabled = false; btn.textContent = 'دخول';
    }
  });
})();
