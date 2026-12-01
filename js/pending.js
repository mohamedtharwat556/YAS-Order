(function () {
  'use strict';
  const { sb, $, icon, hydrateIcons, ROLE_HOME, ROLE_LABEL, bindThemeToggle } = window.YAS;
  hydrateIcons(); bindThemeToggle($('#theme-btn'));
  $('#out-btn').addEventListener('click', async () => { try { await sb.auth.signOut(); } catch (e) { /* ignore */ } location.replace('index.html'); });
  async function check() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { location.replace('index.html'); return; }
    const { data: p, error } = await sb.from('profiles').select('full_name, role, status, active').eq('id', session.user.id).maybeSingle();
    if (error) return;
    if (!p) { await sb.auth.signOut(); location.replace('index.html?e=inactive'); return; }
    if (p.status === 'approved' && p.active) { location.replace(ROLE_HOME[p.role]); return; }
    $('#card').hidden = false;
    if (p.status === 'rejected') {
      $('#ico').textContent = '✕'; $('#ico').className = 'wait-ico bad';
      $('#title').textContent = 'تم رفض طلب التسجيل';
      $('#msg').textContent = 'لو شايف إن ده غلط، كلم مدير النظام.';
      $('#live').hidden = true;
      clearInterval(timer);
    } else {
      $('#ico').textContent = '⏳'; $('#ico').className = 'wait-ico';
      $('#title').textContent = 'أهلاً ' + p.full_name + '، طلبك في انتظار الموافقة';
      $('#msg').textContent = 'سجلنا طلبك بصفة ' + (ROLE_LABEL[p.role] || '') + '. مدير النظام هيراجعه ويوافق عليه، وبعدها تقدر تستخدم النظام.';
    }
  }
  const timer = setInterval(check, 8000);
  check();
})();
