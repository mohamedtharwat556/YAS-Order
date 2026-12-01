(function () {
  'use strict';
  const { sb, $, icon, hydrateIcons, loginEmail, bindThemeToggle, normPhone, isPhone, errMsg } = window.YAS;
  hydrateIcons();
  bindThemeToggle($('#theme-btn'));
  const pw = $('#r-pw'), tg = $('#pw-toggle'), box = $('#reg-alert'), btn = $('#reg-btn');
  tg.innerHTML = icon('eye');
  tg.addEventListener('click', () => { const s = pw.type === 'password'; pw.type = s ? 'text' : 'password'; tg.innerHTML = icon(s ? 'eyeoff' : 'eye'); });
  const fail = (m) => { box.textContent = m; box.hidden = false; };
  $('#reg-form').addEventListener('submit', async (e) => {
    e.preventDefault(); box.hidden = true;
    const name = $('#r-name').value.trim(), phone = normPhone($('#r-phone').value), role = document.querySelector('input[name=role]:checked').value;
    if (name.length < 2) { fail('اكتب اسمك'); return; }
    if (!isPhone(phone)) { fail('اكتب رقم موبايل صحيح من 11 رقم يبدأ بـ 01'); return; }
    if (pw.value.length < 8) { fail('كلمة المرور لازم تكون 8 حروف أو أرقام على الأقل'); return; }
    btn.disabled = true; btn.textContent = 'جاري الإرسال...';
    try {
      const { error } = await sb.rpc('register_staff', { p_name: name, p_phone: phone, p_password: pw.value, p_role: role });
      if (error) { fail(errMsg(error)); return; }
      const { error: e2 } = await sb.auth.signInWithPassword({ email: loginEmail(phone), password: pw.value });
      location.replace(e2 ? 'index.html?e=registered' : 'pending.html');
    } catch (x) { fail('تعذر الاتصال بالخادم، حاول تاني'); }
    finally { btn.disabled = false; btn.textContent = 'إرسال طلب التسجيل'; }
  });
})();
