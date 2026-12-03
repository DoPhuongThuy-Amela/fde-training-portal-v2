'use strict';
/**
 * Các màn hình S0 → S9
 * Mỗi màn là 1 hàm trả về HTML string (async nếu cần gọi API).
 * SCREENS.Sx_init(params) chạy sau khi HTML đã vào DOM.
 */

// ================================================================ S0 — Đăng nhập / Đăng ký

SCREENS.S0 = function () {
  return `<div class="auth-wrap auth-single">
    <section class="auth-form">
      <div class="auth-box">
        <div class="mb-4">${logoHtml()}</div>
        <h1 class="mb-4">Truy cập hệ thống</h1>

        <div class="tabs">
          <button class="tab on" id="tab-login" onclick="authTab('login')">Đăng nhập</button>
          <button class="tab" id="tab-reg" onclick="authTab('reg')">Đăng ký</button>
        </div>

        <div id="auth-msg"></div>

        <form id="form-login" onsubmit="doLogin(event)">
          <div class="field">
            <label for="li-email">Email công ty</label>
            <input id="li-email" type="email" placeholder="ten@company.vn" autocomplete="username" required>
          </div>
          <div class="field">
            <label for="li-pw">Mật khẩu</label>
            <input id="li-pw" type="password" placeholder="••••••••" autocomplete="current-password" required>
          </div>
          <button class="btn btn-dark btn-lg btn-block" type="submit">${icon('lock')}Đăng nhập</button>
        </form>

        <form id="form-reg" class="hidden" onsubmit="doSignup(event)">
          <div class="field">
            <label for="rg-name">Họ và tên <span class="req">*</span></label>
            <input id="rg-name" type="text" placeholder="Nguyễn Văn A" required>
          </div>
          <div class="field">
            <label for="rg-email">Email công ty <span class="req">*</span></label>
            <input id="rg-email" type="email" placeholder="ten@company.vn" required>
            <span class="field-hint">Chỉ nhận email tên miền @company.vn</span>
          </div>
          <div class="grid g2" style="gap:12px">
            <div class="field">
              <label for="rg-dept">Bộ phận</label>
              <select id="rg-dept">
                ${DEPARTMENTS.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="rg-job">Chức danh</label>
              <select id="rg-job">
                ${Object.entries(JOB_ROLES).map(([k, v]) =>
                  `<option value="${k}" ${k === 'dev' ? 'selected' : ''}>${esc(v)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid g2" style="gap:12px">
            <div class="field">
              <label for="rg-pw">Mật khẩu <span class="req">*</span></label>
              <input id="rg-pw" type="password" placeholder="Tối thiểu 6 ký tự" required>
            </div>
            <div class="field">
              <label for="rg-pw2">Nhập lại <span class="req">*</span></label>
              <input id="rg-pw2" type="password" required>
            </div>
          </div>
          <div class="field">
            <label>Bạn đăng ký với vai trò <span class="req">*</span></label>
            <div class="role-pick">
              <label class="role-opt on" id="role-opt-emp">
                <input type="radio" name="rg-role" value="employee" checked
                       onchange="pickRegRole('employee')">
                <span class="role-opt-body">
                  ${icon('user')}
                  <b>Nhân viên</b>
                  <small>Đăng ký khóa học, cần quản lý phê duyệt</small>
                </span>
              </label>
              <label class="role-opt" id="role-opt-mgr">
                <input type="radio" name="rg-role" value="manager"
                       onchange="pickRegRole('manager')">
                <span class="role-opt-body">
                  ${icon('shield')}
                  <b>Quản lý</b>
                  <small>Duyệt đơn của nhân viên trong nhóm</small>
                </span>
              </label>
            </div>
          </div>

          <div class="field" id="rg-mgr-field">
            <label for="rg-mgr">Quản lý trực tiếp</label>
            <select id="rg-mgr"><option value="">Đang tải…</option></select>
            <span class="field-hint">Người sẽ duyệt đơn đăng ký khóa học của bạn.
              Để trống nếu chưa rõ — bộ phận L&amp;D sẽ duyệt thay.</span>
          </div>

          <div class="alert alert-info" id="rg-note-emp">${icon('info')}<span>Đơn đăng ký khóa học của bạn cần quản lý phê duyệt trước khi được ghi nhận.</span></div>
          <div class="alert alert-warn hidden" id="rg-note-mgr">${icon('mail')}<span>Sau khi đăng ký, hệ thống gửi <b>link xác thực</b> tới email của bạn. Xác thực xong mới duyệt được đơn của nhân viên.</span></div>
          <div class="alert alert-info">${icon('lock')}<span>Quyền <b>bộ phận L&amp;D (ALC)</b> không tự đăng ký được — do ALC cấp.</span></div>
          <button class="btn btn-dark btn-lg btn-block" type="submit">${icon('userPlus')}Tạo tài khoản</button>
        </form>
      </div>
    </section>
  </div>`;
};

function authTab(which) {
  const isLogin = which === 'login';
  $('#tab-login').classList.toggle('on', isLogin);
  $('#tab-reg').classList.toggle('on', !isLogin);
  $('#form-login').classList.toggle('hidden', !isLogin);
  $('#form-reg').classList.toggle('hidden', isLogin);
  $('#auth-msg').innerHTML = '';
  if (!isLogin) loadManagerOptions();
}

/** Nạp danh sách quản lý đã xác thực — gọi khi mở tab Đăng ký */
let MANAGER_CACHE = null;

async function loadManagerOptions() {
  const sel = $('#rg-mgr');
  if (!sel) return;
  try {
    if (!MANAGER_CACHE) MANAGER_CACHE = (await API.get('/api/managers')).items;
    sel.innerHTML = '<option value="">— Chưa rõ / không có quản lý —</option>'
      + MANAGER_CACHE.map((m) =>
          `<option value="${m.id}">${esc(m.full_name)} — ${esc(m.department)}</option>`).join('');
  } catch {
    sel.innerHTML = '<option value="">— Không tải được danh sách —</option>';
  }
}

/** Đổi vai trò khi đăng ký: quản lý thì không chọn quản lý cấp trên */
function pickRegRole(role) {
  const isMgr = role === 'manager';
  $('#role-opt-emp').classList.toggle('on', !isMgr);
  $('#role-opt-mgr').classList.toggle('on', isMgr);
  $('#rg-mgr-field').classList.toggle('hidden', isMgr);
  $('#rg-note-emp').classList.toggle('hidden', isMgr);
  $('#rg-note-mgr').classList.toggle('hidden', !isMgr);
}

function authError(msg) {
  $('#auth-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(msg)}</span></div>`;
}

async function doLogin(ev) {
  ev.preventDefault();
  try {
    const d = await API.post('/api/auth/login', {
      email: $('#li-email').value, password: $('#li-pw').value,
    });
    S.user = d.user; S.screen = 'S1'; S.history = [];
    await loadNotifCount();
    render();
    toast(`Xin chào ${d.user.full_name}`, 'ok');
  } catch (e) { authError(e.message); }
}

async function doSignup(ev) {
  ev.preventDefault();
  const asManager = document.querySelector('input[name="rg-role"]:checked')?.value === 'manager';
  try {
    const d = await API.post('/api/auth/register', {
      full_name: $('#rg-name').value,
      email: $('#rg-email').value,
      department: $('#rg-dept').value,
      job_role: $('#rg-job').value,
      password: $('#rg-pw').value,
      password2: $('#rg-pw2').value,
      is_manager: asManager,
      manager_id: asManager ? null : ($('#rg-mgr')?.value || null),
    });
    S.user = d.user; S.screen = 'S1'; S.history = [];
    await loadNotifCount();
    render();
    toast(d.message || 'Tạo tài khoản thành công', 'ok');
  } catch (e) { authError(e.message); }
}

// ================================================================ S1 — Dashboard

SCREENS.S1 = async function () {
  const d = await API.get('/api/dashboard');
  const isALC = d.role === 'alc';
  const wishes = isALC ? (await API.get('/api/wishes')).items : [];

  const statCards = isALC ? [
    ['layers',  d.stats.total_activities,    'Tổng hoạt động'],
    ['check',   d.stats.open_activities,     'Đang mở đăng ký'],
    ['users',   d.stats.total_registrations, 'Lượt đăng ký'],
    ['alert',   d.stats.nearly_full,         'Sắp hết chỗ'],
  ] : [
    ['hourglass', d.stats.my_pending,  'Chờ phê duyệt'],
    ['check',     d.stats.my_approved, 'Đã được duyệt'],
    ['play',      d.stats.my_ongoing,  'Đang diễn ra'],
    ['checkCircle', d.stats.my_finished, 'Đã hoàn thành'],
  ];

  // Ô nổi bật: số đơn đang chờ chính mình duyệt
  const approvalBanner = d.pending_approvals > 0 ? `
    <button class="feature mb-4" style="width:100%;text-align:left;cursor:pointer;border:none;font-family:inherit"
            onclick="go('S8')">
      <div class="flex-gap" style="margin-top:6px;gap:14px">
        <div class="stat-ico" style="width:42px;height:42px;background:var(--accent);border-color:var(--accent)">
          ${icon('checkCircle', { size: 21, cls: 'ico' })}
        </div>
        <div style="min-width:0;flex:1">
          <div class="stat-num" style="font-size:24px">${d.pending_approvals} đơn chờ bạn duyệt</div>
          <div class="small muted">${isALC
            ? 'Nhân viên chưa có quản lý trực tiếp'
            : 'Nhân viên trong team bạn đang chờ phê duyệt'}</div>
        </div>
        <span class="btn btn-primary">${icon('arrowRight')}Duyệt ngay</span>
      </div>
    </button>` : '';

  const catBlocks = Object.entries(CATEGORIES).map(([k, c]) => `
    <button class="catblock" onclick="go('S2',{category:'${k}'})">
      <div class="catblock-ico">${icon(c.icon)}</div>
      <div class="catblock-name">${c.label}</div>
      <div class="catblock-sub">${esc(c.desc)}</div>
    </button>`).join('');

  const upcomingHtml = d.upcoming.length
    ? `<div class="grid g-auto">${d.upcoming.map((a) => `
        <article class="feature" onclick="go('S3',{id:${a.id}})" style="cursor:pointer">
          <div class="flex-gap wrap mb-3" style="margin-top:6px">${chipCat(a.category)}${tagStatus(a)}</div>
          <h3 style="font-size:17px;margin-bottom:6px">${esc(a.title)}</h3>
          <p class="act-desc mb-3">${esc(a.description)}</p>
          <div class="act-meta mb-3">
            <div class="act-row">${icon('clock')}<span>${fmtRange(a.start_at, a.end_at)}</span></div>
            ${a.instructor ? `<div class="act-row">${icon('teacher')}<span>${esc(a.instructor)}</span></div>` : ''}
            ${a.location ? `<div class="act-row">${icon('pin')}<span>${esc(a.location)}</span></div>` : ''}
            <div class="act-row">${icon('hourglass')}<span>Hạn đăng ký: ${fmtDT(a.register_deadline)}</span></div>
          </div>
          <div class="act-foot">${seatsMeter(a)}${isALC
            ? `<button class="btn btn-sm" onclick="go('S7',{id:${a.id}});event.stopPropagation()">${icon('users')}Người ĐK</button>`
            : registerButton(a, 'sm')}</div>
        </article>`).join('')}</div>`
    : emptyState('hourglass', 'Chưa có hoạt động sắp diễn ra',
        isALC ? 'Tạo hoạt động mới ở màn hình S5.' : 'Quay lại sau nhé.');

  const ongoingHtml = d.ongoing.length
    ? `<div class="grid g-auto">${d.ongoing.map((a) => activityCard(a, { noButton: true })).join('')}</div>`
    : emptyState('play', isALC ? 'Không có hoạt động nào đang diễn ra' : 'Bạn không có khóa nào đang diễn ra');

  // Nhân viên: danh mục → sắp diễn ra → đang diễn ra. Bỏ phần "thông tin mới".
  if (!isALC) {
    return `
      <div class="page-head">
        <h1>Xin chào, ${esc(S.user.full_name.split(' ').slice(-1)[0])}</h1>
      </div>

      ${approvalBanner}

      <div class="grid g4 mb-4">
        ${statCards.map(([ic, num, lbl]) => `
          <div class="stat"><div class="stat-ico">${icon(ic)}</div>
            <div class="stat-num">${num}</div><div class="stat-lbl">${lbl}</div></div>`).join('')}
      </div>

      <section class="section">
        <div class="section-head"><h2>${icon('layers')}Danh mục đào tạo</h2></div>
        <div class="grid g3">${catBlocks}</div>
      </section>

      <section class="section">
        <div class="section-head">
          <h2>${icon('hourglass')}Sắp diễn ra</h2>
          <button class="btn btn-sm btn-ghost" onclick="go('S2',{state:'upcoming'})">Xem tất cả ${icon('arrowRight')}</button>
        </div>
        ${upcomingHtml}
      </section>

      <section class="section">
        <div class="section-head">
          <h2>${icon('play')}Đang diễn ra</h2>
          <button class="btn btn-sm btn-ghost" onclick="go('S2',{state:'ongoing'})">Xem tất cả ${icon('arrowRight')}</button>
        </div>
        ${ongoingHtml}
      </section>`;
  }

  // ALC — giữ phần đăng ký mới
  const newsHtml = d.whats_new && d.whats_new.length
    ? `<div class="table-wrap"><table>
         <thead><tr><th>Nhân viên</th><th>Bộ phận</th><th>Hoạt động</th><th>Thời điểm</th></tr></thead>
         <tbody>${d.whats_new.map((r) => `<tr class="clickable" onclick="go('S7',{id:${r.activity_id}})">
           <td><div class="flex-gap"><div class="avatar">${initials(r.full_name)}</div><b>${esc(r.full_name)}</b></div></td>
           <td class="small muted">${esc(r.department || '—')}</td>
           <td class="small">${esc(r.title)}</td>
           <td class="small mono muted">${relTime(r.registered_at)}</td>
         </tr>`).join('')}</tbody></table></div>`
    : emptyState('users', 'Chưa có đăng ký mới trong 7 ngày');

  return `
    <div class="page-head">
      <h1>Xin chào, ${esc(S.user.full_name.split(' ').slice(-1)[0])}</h1>
    </div>

    ${approvalBanner}

    <div class="grid g4 mb-4">
      ${statCards.map(([ic, num, lbl]) => `
        <div class="stat"><div class="stat-ico">${icon(ic)}</div>
          <div class="stat-num">${num}</div><div class="stat-lbl">${lbl}</div></div>`).join('')}
    </div>

    <section class="section">
      <div class="section-head">
        <h2>${icon('hourglass')}Sắp diễn ra</h2>
        <button class="btn btn-sm btn-ghost" onclick="go('S2',{state:'upcoming'})">Xem tất cả ${icon('arrowRight')}</button>
      </div>
      ${upcomingHtml}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${icon('play')}Đang diễn ra</h2>
        <button class="btn btn-sm btn-ghost" onclick="go('S2',{state:'ongoing'})">Xem tất cả ${icon('arrowRight')}</button>
      </div>
      ${ongoingHtml}
    </section>

    <section class="section">
      <div class="section-head"><h2>${icon('layers')}Danh mục đào tạo</h2></div>
      <div class="grid g3">${catBlocks}</div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${icon('sparkle')}Đăng ký mới</h2>
        <span class="small muted">7 ngày gần nhất</span>
      </div>
      ${newsHtml}
    </section>

    <section class="section">
      <div class="section-head">
        <h2>${icon('bookmark')}Nguyện vọng đào tạo</h2>
        <button class="btn btn-sm btn-ghost" onclick="go('S6')">Xem tất cả ${icon('arrowRight')}</button>
      </div>
      ${wishes.length
        ? `<div class="grid g4 mb-3">
            ${[['hourglass', wishes.filter(x=>x.status==='pending').length, 'Chờ xem xét'],
               ['check', wishes.filter(x=>x.status==='noted').length, 'Đã ghi nhận'],
               ['calendar', wishes.filter(x=>x.status==='planned').length, 'Đã lên kế hoạch'],
               ['checkCircle', wishes.filter(x=>x.status==='done').length, 'Đã mở khóa']].map(([ic,n2,l]) => `
              <div class="stat"><div class="stat-ico">${icon(ic)}</div>
                <div class="stat-num">${n2}</div><div class="stat-lbl">${l}</div></div>`).join('')}
          </div>
          <div class="table-wrap"><table>
            <thead><tr><th>Người đề xuất</th><th>Chủ đề</th><th>Danh mục</th>
              <th>Trạng thái</th><th style="text-align:right">Trả lời</th></tr></thead>
            <tbody>${wishes.slice(0, 5).map((x) => `<tr class="clickable" onclick="openWishReply(${x.id})">
              <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div>
                <b class="small">${esc(x.full_name)}</b></div></td>
              <td><b>${esc(x.topic)}</b></td>
              <td>${chipCat(x.category)}</td>
              <td class="nowrap">${wishTag(x.status)}</td>
              <td style="text-align:right">
                <button class="btn btn-sm btn-primary" onclick="openWishReply(${x.id});event.stopPropagation()">
                  ${icon('mail')}Trả lời</button>
              </td>
            </tr>`).join('')}</tbody></table></div>
          ${wishes.length > 5 ? `<p class="small muted mt-3">Hiện 5/${wishes.length} nguyện vọng — <button class="cal-more" onclick="go('S6')">xem tất cả</button></p>` : ''}`
        : emptyState('bookmark', 'Chưa có nguyện vọng nào',
            'Nhân viên có thể đề xuất chủ đề muốn học ở màn Đăng ký của tôi.')}
    </section>`;
};

/** Nhãn trạng thái đăng ký — dùng ở S3, S4, S7 */
const REG_STATUS_MAP = {
  pending:   { label: 'Chờ duyệt',       cls: 'reg-pending',  ico: 'hourglass' },
  approved:  { label: 'Đã được duyệt',   cls: 'reg-approved', ico: 'check' },
  rejected:  { label: 'Bị từ chối',      cls: 'reg-rejected', ico: 'xCircle' },
  cancelled: { label: 'Đã hủy',          cls: 'closed',       ico: 'x' },
};
function regStatusBadge(reg) {
  const st = REG_STATUS_MAP[reg.status] || { label: reg.status, cls: '', ico: 'info' };
  return `<span class="tag tag-${st.cls}">${icon(st.ico, { size: 11 })}${st.label}</span>`;
}

/** Nhãn trạng thái nguyện vọng — dùng chung NV và ALC */
const WISH_STATUS_MAP = {
  pending:  { label: 'Chờ xem xét',      cls: 'upcoming', ico: 'hourglass' },
  noted:    { label: 'Đã ghi nhận',      cls: 'mine',     ico: 'check' },
  planned:  { label: 'Đã lên kế hoạch',  cls: 'public',   ico: 'calendar' },
  declined: { label: 'Chưa duyệt',       cls: 'closed',   ico: 'xCircle' },
  done:     { label: 'Đã mở khóa',       cls: 'ongoing',  ico: 'checkCircle' },
};

function wishTag(status) {
  const st = WISH_STATUS_MAP[status] || WISH_STATUS_MAP.pending;
  return `<span class="tag tag-${st.cls}">${icon(st.ico, { size: 11 })}${st.label}</span>`;
}

// ================================================================ S6 — Quản lý nguyện vọng (ALC)

SCREENS.S6 = async function (p) {
  const d = await API.get('/api/wishes');
  let items = d.items;
  if (p.status) items = items.filter((x) => x.status === p.status);

  const c = d.counts || {};
  const total = d.items.length;

  const tiles = [
    ['', 'layers',      total,            'Tất cả'],
    ['pending',  'hourglass',   c.pending  || 0, 'Chờ xem xét'],
    ['noted',    'check',       c.noted    || 0, 'Đã ghi nhận'],
    ['planned',  'calendar',    c.planned  || 0, 'Đã lên kế hoạch'],
    ['done',     'checkCircle', c.done     || 0, 'Đã mở khóa'],
    ['declined', 'xCircle',     c.declined || 0, 'Chưa duyệt'],
  ];

  return `<div class="page-head"><h1>Nguyện vọng đào tạo</h1></div>

    <div class="grid g-auto mb-4" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
      ${tiles.map(([st, ic, num, lbl]) => `
        <button class="stat stat-click ${(p.status || '') === st ? 'on' : ''}"
                onclick="go('S6',{status:'${st}'},{replace:true})">
          <div class="stat-ico">${icon(ic)}</div>
          <div class="stat-num">${num}</div><div class="stat-lbl">${lbl}</div></button>`).join('')}
    </div>

    ${items.length
      ? `<div class="table-wrap"><table>
          <thead><tr>
            <th>Người đề xuất</th><th>Chủ đề</th><th>Danh mục</th><th>Lý do</th>
            <th>Trạng thái</th><th>Phản hồi của ALC</th><th style="text-align:right">Thao tác</th>
          </tr></thead>
          <tbody>${items.map((x) => `<tr class="clickable" onclick="openWishReply(${x.id})">
            <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div>
              <div style="min-width:0"><b class="small">${esc(x.full_name)}</b>
              <div class="tiny muted">${esc(JOB_ROLES[x.job_role] || '')} · ${esc(x.department || '')}</div></div></div></td>
            <td><b>${esc(x.topic)}</b><div class="tiny muted mono">${fmtDate(x.created_at)}</div></td>
            <td>${chipCat(x.category)}</td>
            <td class="small muted">${esc(x.reason || '—')}</td>
            <td class="nowrap">${wishTag(x.status)}</td>
            <td class="small">${x.reply
              ? `${esc(x.reply)}<div class="tiny muted mt-2">${icon('user',{size:11})} ${esc(x.replied_by_name || '')} · ${fmtDate(x.replied_at)}</div>`
              : '<span class="muted">Chưa trả lời</span>'}</td>
            <td style="text-align:right" class="nowrap">
              <button class="btn btn-sm btn-primary" onclick="openWishReply(${x.id});event.stopPropagation()">
                ${icon('mail')}${x.reply ? 'Sửa' : 'Trả lời'}</button>
            </td>
          </tr>`).join('')}</tbody></table></div>
        <p class="small muted mt-3">${icon('info', { size: 13 })} Click vào dòng để mở phản hồi. Nhân viên nhận thông báo mỗi khi bạn trả lời.</p>`
      : emptyState('bookmark',
          p.status ? 'Không có nguyện vọng nào ở trạng thái này' : 'Chưa có nguyện vọng nào',
          'Nhân viên đề xuất chủ đề muốn học ở màn Đăng ký của tôi.')}`;
};

/** Mở hộp thoại trả lời nguyện vọng (ALC) */
async function openWishReply(id) {
  const d = await API.get('/api/wishes');
  const w = d.items.find((x) => x.id === id);
  if (!w) return toast('Không tìm thấy nguyện vọng', 'err');

  const OPTS = [
    ['noted',    'Ghi nhận',          'Đã đọc, sẽ cân nhắc trong các đợt tới'],
    ['planned',  'Đưa vào kế hoạch',  'Sẽ mở khóa, đang sắp lịch'],
    ['done',     'Đã mở khóa',        'Đã có khóa học tương ứng'],
    ['declined', 'Chưa duyệt',        'Chưa phù hợp — cần nêu lý do'],
  ];

  modal(`Trả lời nguyện vọng`,
    `<div class="card card-tight card-flat mb-4">
      <div class="flex-gap mb-3">
        <div class="avatar">${initials(w.full_name)}</div>
        <div style="min-width:0">
          <b class="small">${esc(w.full_name)}</b>
          <div class="tiny muted">${esc(JOB_ROLES[w.job_role] || '')} · ${esc(w.department || '')} · ${fmtDate(w.created_at)}</div>
        </div>
        <div style="margin-left:auto">${wishTag(w.status)}</div>
      </div>
      <dl class="kv" style="grid-template-columns:92px 1fr;font-size:13px">
        <dt>Chủ đề</dt><dd><b>${esc(w.topic)}</b></dd>
        <dt>Danh mục</dt><dd>${chipCat(w.category)}</dd>
        <dt>Lý do</dt><dd>${esc(w.reason || '—')}</dd>
      </dl>
    </div>

    <div id="wreply-msg"></div>

    <div class="field">
      <label>Quyết định <span class="req">*</span></label>
      <div class="radio-grid" id="wreply-opts">
        ${OPTS.map(([k, label, hint]) => `
          <label class="radio-card ${w.status === k ? 'on' : ''}" onclick="pickWishStatus(this)">
            <input type="radio" name="wstatus" value="${k}" ${w.status === k ? 'checked' : ''}>
            <div><b>${label}</b><span>${hint}</span></div>
          </label>`).join('')}
      </div>
    </div>

    <div class="field">
      <label for="wreply-text">Phản hồi gửi nhân viên</label>
      <textarea id="wreply-text" maxlength="1000"
        placeholder="VD: Khóa này sẽ mở vào quý sau, bạn theo dõi lịch đào tạo nhé.">${esc(w.reply || '')}</textarea>
      <span class="field-hint">Nhân viên sẽ nhận thông báo kèm nội dung này. Bắt buộc nhập nếu chọn "Chưa duyệt".</span>
    </div>`,
    `<button class="btn" onclick="closeModal()">Hủy</button>
     <button class="btn btn-primary" onclick="sendWishReply(${id})">${icon('mail')}Gửi phản hồi</button>`,
    { lg: true });
}

function pickWishStatus(el) {
  el.parentElement.querySelectorAll('.radio-card').forEach((c) => c.classList.remove('on'));
  el.classList.add('on');
  el.querySelector('input').checked = true;
}

async function sendWishReply(id) {
  const picked = document.querySelector('#wreply-opts input:checked');
  if (!picked) {
    $('#wreply-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>Vui lòng chọn một quyết định</span></div>`;
    return;
  }
  try {
    await API.post(`/api/wishes/${id}/reply`, {
      status: picked.value,
      reply: $('#wreply-text').value,
    });
    closeModal();
    toast('Đã gửi phản hồi tới nhân viên', 'ok');
    render();
  } catch (e) {
    $('#wreply-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
  }
}

// ================================================================ S2 — Danh sách hoạt động

SCREENS.S2 = async function (p) {
  const qs = new URLSearchParams();
  if (p.q) qs.set('q', p.q);
  if (p.category) qs.set('category', p.category);
  if (p.state) qs.set('state', p.state);
  if (p.finished) qs.set('finished', '1');

  const d = await API.get('/api/activities?' + qs);
  const isALC = d.role === 'alc';
  const list = d.activities;
  const hasFilter = !!(p.q || p.category || p.state);

  const toolbar = `<div class="toolbar">
    <div class="search">
      ${icon('search')}
      <input type="text" id="f-q" placeholder="Tìm theo tên hoặc mô tả…" value="${esc(p.q || '')}">
    </div>
    <select id="f-cat">
      <option value="">Mọi danh mục</option>
      ${Object.entries(CATEGORIES).map(([k, c]) =>
        `<option value="${k}" ${p.category === k ? 'selected' : ''}>${c.label}</option>`).join('')}
    </select>
    <select id="f-state">
      <option value="">Mọi trạng thái</option>
      ${Object.entries(TIME_STATES).map(([k, t]) =>
        `<option value="${k}" ${p.state === k ? 'selected' : ''}>${t.label}</option>`).join('')}
    </select>
    <button class="btn btn-sm btn-primary" onclick="applyFilter()">${icon('search')}Tìm kiếm</button>
    ${hasFilter ? `<button class="btn btn-sm btn-ghost" onclick="go('S2',{},{replace:true})">${icon('x')}Xóa lọc</button>` : ''}
    ${isALC ? `<button class="btn btn-sm btn-dark" style="margin-left:auto" onclick="go('S5')">${icon('plus')}Tạo hoạt động</button>` : ''}
  </div>`;

  // Gom nhóm theo trạng thái thời gian — dùng chung cho cả hai vai trò
  const ongoing  = list.filter((a) => a.time_state === 'ongoing');
  const upcoming = list.filter((a) => a.time_state === 'upcoming');
  const finished = list.filter((a) => a.time_state === 'finished');

  // ---- ALC ----
  if (isALC) {
    const isCal = p.view === 'calendar';
    const today = new Date();
    const year = p.year || today.getFullYear();
    const month = p.month || today.getMonth() + 1;
    // Chỉ gọi API lịch khi thật sự đang ở tab lịch
    const cal = isCal ? await API.get(`/api/calendar?year=${year}&month=${month}`) : null;

    const tableGroup = (title, ico, items, tone) => items.length ? `
      <div class="group-head ${tone || ''}">
        <h2>${icon(ico)}${title}</h2>
        <span class="group-count">${items.length}</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr>
          <th>Hoạt động</th><th>Danh mục</th><th>Giảng viên</th><th>Thời gian</th>
          <th>Đăng ký</th><th>Trạng thái</th><th style="text-align:right">Sửa</th>
        </tr></thead>
        <tbody>${items.map((a) => `<tr class="clickable" onclick="go('S7',{id:${a.id}})">
          <td><b>${esc(a.title)}</b>${a.location ? `<div class="tiny muted">${icon('pin')} ${esc(a.location)}</div>` : ''}</td>
          <td>${chipCat(a.category)}</td>
          <td class="small">${esc(a.instructor || '—')}</td>
          <td class="small nowrap">${fmtRange(a.start_at, a.end_at)}</td>
          <td style="min-width:120px">${seatsMeter(a)}</td>
          <td class="nowrap">${a.is_public ? '' : '<span class="tag tag-private">Chưa công khai</span>'}
            ${a.status === 'closed' ? '<span class="tag tag-closed">Đã đóng ĐK</span>' : ''}
            ${a.is_public && a.status !== 'closed' ? '<span class="tag tag-public">Đang mở</span>' : ''}</td>
          <td style="text-align:right">
            <button class="btn btn-sm btn-ghost" onclick="go('S5',{id:${a.id}});event.stopPropagation()"
              title="Sửa hoạt động">${icon('edit')}</button>
          </td>
        </tr>`).join('')}</tbody></table></div>` : '';

    return `<div class="page-head"><h1>Quản lý hoạt động</h1></div>

      <div class="subtabs">
        <button class="subtab ${!isCal ? 'on' : ''}"
          onclick="go('S2',{q:'${esc(p.q || '')}',category:'${esc(p.category || '')}',state:'${esc(p.state || '')}'},{replace:true})">${icon('list')}Danh sách</button>
        <button class="subtab ${isCal ? 'on' : ''}"
          onclick="go('S2',{view:'calendar'},{replace:true})">${icon('calendar')}Lịch theo tháng</button>
      </div>

      ${isCal
        ? renderCalendar(cal, year, month)
        : toolbar + (list.length
            ? tableGroup('Đang diễn ra', 'play', ongoing)
              + tableGroup('Sắp diễn ra', 'hourglass', upcoming)
              + tableGroup('Đã kết thúc', 'checkCircle', finished)
              + `<p class="small muted mt-3">${icon('info', { size: 13 })} Click vào dòng để xem chi tiết khóa học và danh sách người tham gia.</p>`
            : emptyState('search', 'Không tìm thấy hoạt động nào', 'Thử bỏ bớt điều kiện tìm.'))}`;
  }

  // ---- Nhân viên ----
  const head = `<div class="page-head"><h1>Hoạt động đào tạo</h1></div>`;
  if (!list.length)
    return head + toolbar + emptyState('search', 'Không tìm thấy hoạt động nào', 'Thử bỏ bớt điều kiện tìm.');

  const group = (title, ico, items, note) => items.length ? `
    <div class="group-head">
      <h2>${icon(ico)}${title}</h2>
      <span class="group-count">${items.length}</span>
      ${note ? `<span class="group-note">${icon('info')}${esc(note)}</span>` : ''}
    </div>
    <div class="grid g-auto">${items.map((a) => activityCard(a, { noButton: true })).join('')}</div>` : '';

  return head + toolbar
    + group('Đang diễn ra', 'play', ongoing, 'Chỉ xem, không nhận đăng ký mới')
    + group('Sắp diễn ra', 'hourglass', upcoming)
    + group('Đã kết thúc', 'checkCircle', finished);
};

SCREENS.S2_init = function () {
  $('#f-q')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyFilter(); });
};

/** Áp bộ lọc ở S2 — dùng replace để không đẩy mỗi lần lọc vào lịch sử */
function applyFilter() {
  go('S2', {
    q: $('#f-q')?.value.trim() || '',
    category: $('#f-cat')?.value || '',
    state: $('#f-state')?.value || '',
  }, { replace: true });
}

/** Mở lại / đóng đăng ký của một hoạt động (ALC) */
async function toggleStatus(id, next) {
  try {
    await API.post(`/api/activities/${id}/status`, { status: next });
    toast(next === 'closed' ? 'Đã đóng đăng ký' : 'Đã mở lại đăng ký', 'ok');
    render();
  } catch (e) { toast(e.message, 'err'); }
}

/** Xóa hoạt động — server chặn nếu đã có người đăng ký */
async function deleteActivity(id) {
  if (!confirm('Xóa hoạt động này? Chỉ xóa được khi chưa có ai đăng ký.')) return;
  try {
    await API.del(`/api/activities/${id}`);
    toast('Đã xóa hoạt động', 'ok');
    goBack('S2');
  } catch (e) { toast(e.message, 'err'); }
}

/** Lịch theo tháng — nhúng trong màn quản lý hoạt động (ALC) */
function renderCalendar(d, year, month) {
  const acts = d.activities;
  const today = new Date();

  const first = new Date(year, month - 1, 1);
  const startOffset = (first.getDay() + 6) % 7;   // tuần bắt đầu Thứ 2
  const daysInMonth = new Date(year, month, 0).getDate();
  const prevDays = new Date(year, month - 1, 0).getDate();

  const byDay = {};
  for (const a of acts) {
    const s = new Date(a.start_at); s.setHours(0, 0, 0, 0);
    const e = new Date(a.end_at); e.setHours(0, 0, 0, 0);
    for (let t = new Date(s); t <= e; t.setDate(t.getDate() + 1)) {
      if (t.getFullYear() === year && t.getMonth() === month - 1) {
        const k = t.getDate();
        (byDay[k] = byDay[k] || []).push({
          ...a,
          isStart: t.getTime() === s.getTime(),
          isMulti: s.getTime() !== e.getTime(),
        });
      }
    }
  }

  const cells = [];
  for (let i = startOffset - 1; i >= 0; i--)
    cells.push(`<div class="cal-cell out"><span class="cal-num">${prevDays - i}</span></div>`);

  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(year, month - 1, day).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const isToday = today.getFullYear() === year && today.getMonth() === month - 1 && today.getDate() === day;
    const list = byDay[day] || [];
    const show = list.slice(0, 3);
    const more = list.length - show.length;
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    if (isWeekend) {
      cells.push(`<div class="cal-cell weekend" title="Cuối tuần — không xếp lịch đào tạo">
        <span class="cal-num">${day}</span></div>`);
      continue;
    }

    cells.push(`<div class="cal-cell ${isToday ? 'today' : ''}" onclick="go('S5',{date:'${dateStr}'})">
      <span class="cal-num">${day}</span>
      <button class="cal-add" title="Tạo hoạt động ngày ${day}"
        onclick="go('S5',{date:'${dateStr}'});event.stopPropagation()">+</button>
      ${show.map((a) => `<div class="cal-chip c-${a.category}"
          onclick="go('S7',{id:${a.id}});event.stopPropagation()"
          title="${esc(a.title)} · ${fmtRange(a.start_at, a.end_at)} · ${a.registered_count}/${a.capacity} đăng ký">
          <b>${a.registered_count}/${a.capacity}</b>
          <span>${a.isMulti && !a.isStart ? '↳ ' : ''}${esc(a.title)}</span>
        </div>`).join('')}
      ${more > 0 ? `<button class="cal-more" onclick="showDayList('${dateStr}',${day},${month},${year});event.stopPropagation()">+ ${more} khóa khác</button>` : ''}
    </div>`);
  }

  const rest = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= rest; i++)
    cells.push(`<div class="cal-cell out"><span class="cal-num">${i}</span></div>`);

  const prevM = month === 1 ? 12 : month - 1;
  const prevY = month === 1 ? year - 1 : year;
  const nextM = month === 12 ? 1 : month + 1;
  const nextY = month === 12 ? year + 1 : year;

  window.__calActs = acts;
  const DOW_MON = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  return `
    <div class="cal-head">
      <button class="iconbtn" onclick="go('S2',{view:'calendar',year:${prevY},month:${prevM}},{replace:true})" aria-label="Tháng trước">${icon('chevronL')}</button>
      <div class="cal-month">${VN_MONTH[month - 1]} ${year}</div>
      <button class="iconbtn" onclick="go('S2',{view:'calendar',year:${nextY},month:${nextM}},{replace:true})" aria-label="Tháng sau">${icon('chevronR')}</button>
      <button class="btn btn-sm btn-ghost" onclick="go('S2',{view:'calendar'},{replace:true})">${icon('refresh')}Hôm nay</button>
      <div style="margin-left:auto" class="flex-gap">
        <span class="small muted">${acts.length} hoạt động trong tháng</span>
        <button class="btn btn-sm btn-primary" onclick="go('S5')">${icon('plus')}Tạo hoạt động</button>
      </div>
    </div>

    <div class="cal">
      <div class="cal-dow">${DOW_MON.map((x, i) =>
        `<div class="${i >= 5 ? 'dow-weekend' : ''}">${x}</div>`).join('')}</div>
      <div class="cal-body">${cells.join('')}</div>
    </div>

    <div class="cal-legend">
      ${Object.entries(CATEGORIES).map(([k, c]) => {
        const col = { frontend: ['#E8F0EA', '#1B4D2E'], backend: ['#F0EEE8', '#0A0A0A'],
                      devops: ['#FBF0D6', '#8A5A00'], softskills: ['#fff', '#3D3A33'],
                      ai: ['#F0EAF8', '#5B3A8C'],
                      process: ['#E8F4FB', '#1A6895'], other: ['#F5F5F5', '#666'] }[k]
              || ['#F5F5F5', '#666'];
        return `<div class="cal-legend-item">
          <span class="cal-legend-swatch" style="background:${col[0]};border-color:${col[1]}"></span>
          <span>${c.label}</span></div>`;
      }).join('')}
      <div class="cal-legend-item"><span class="cal-legend-swatch" style="background:var(--bg-sunk);border-color:var(--line-soft)"></span><span>Cuối tuần — không xếp lịch</span></div>
      <div class="cal-legend-item" style="margin-left:auto">
        <span class="mono tiny muted">Click ô ngày để tạo · click khóa để xem chi tiết</span>
      </div>
    </div>`;
}

SCREENS.S3 = async function (p) {
  const d = await API.get(`/api/activities/${p.id}`);
  const a = d.activity;
  const isALC = d.role === 'alc';
  const st = statusLabel(a);

  const blockMsg = {
    full: 'Hoạt động đã hết chỗ. Hiện chưa có danh sách chờ.',
    deadline: 'Đã quá hạn đăng ký.',
    closed: 'ALC đã đóng đăng ký cho hoạt động này.',
    ongoing: 'Hoạt động đang diễn ra nên không nhận đăng ký mới.',
  }[a.block_reason];

  return backButton('S2') + `
    <div class="grid g-side">
      <div>
        <div class="card">
          <div class="flex-gap wrap mb-3">${chipCat(a.category)}${tagStatus(a)}</div>
          <h1 class="mb-3">${esc(a.title)}</h1>
          <div class="ql-view" style="font-size:15px;line-height:1.7;color:var(--ink-2)">${a.description || ''}</div>

          <div class="divider"></div>

          <dl class="kv">
            <dt>Danh mục khóa</dt><dd>${esc(CATEGORIES[a.category]?.label || '')}</dd>
            <dt>Hình thức</dt><dd>${esc(FORMAT_LABELS[a.format] || '—')}</dd>
            <dt>Giảng viên</dt><dd>${a.instructor ? icon('teacher', { size: 14 }) + ' ' + esc(a.instructor) : '—'}</dd>
            <dt>Bắt đầu</dt><dd>${fmtDT(a.start_at)}</dd>
            <dt>Kết thúc</dt><dd>${fmtDT(a.end_at)}</dd>
            <dt>Hạn đăng ký</dt><dd>${fmtDT(a.register_deadline)}</dd>
            <dt>Địa điểm</dt><dd>${esc(a.location || '—')}</dd>
            <dt>Số chỗ</dt><dd>${a.registered_count}/${a.capacity} đã đăng ký</dd>
            ${a.target_roles ? `<dt>Dành cho</dt><dd>${esc(a.target_roles.split(',').filter(Boolean).map((r) => TARGET_ROLE_LABELS[r] || r).join(', '))}</dd>` : ''}
          </dl>
        </div>
      </div>

      <aside class="flex-col" style="gap:16px">
        <div class="feature">
          <div style="margin-top:6px">
            <div class="mb-3"><span class="tag tag-${st.cls}" style="font-size:12px;padding:4px 10px">${icon(st.ico, { size: 13 })}${st.text}</span></div>
            ${seatsMeter(a)}
            <div class="mt-4">
              ${isALC
                ? `<button class="btn btn-primary btn-block mb-2" onclick="go('S7',{id:${a.id}})">${icon('users')}Xem người đăng ký</button>
                   <button class="btn btn-block" onclick="go('S5',{id:${a.id}})">${icon('edit')}Sửa hoạt động</button>`
                : (a.my_registration
                    ? (() => {
                        const rs = a.my_registration.status;
                        const badge = rs === 'approved'
                          ? `<button class="btn btn-primary btn-block mb-2" disabled>${icon('check')}Đã được duyệt</button>`
                          : rs === 'rejected'
                          ? `<button class="btn btn-danger btn-block mb-2" disabled>${icon('xCircle')}Bị từ chối</button>`
                          : `<button class="btn btn-block mb-2" disabled>${icon('hourglass')}Chờ duyệt</button>`;
                        const cancelBtn = rs === 'pending' && a.time_state !== 'finished'
                          ? `<button class="btn btn-danger btn-block" onclick="doCancel(${a.id},null,'${a.title.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')">${icon('x')}Hủy đăng ký</button>` : '';
                        return badge + cancelBtn;
                      })()
                    : registerButton(a).replace('class="btn ', 'class="btn btn-block btn-lg '))}
            </div>
            ${blockMsg && !isALC && !a.my_registration ? `<p class="tiny muted mt-3">${icon('info')} ${esc(blockMsg)}</p>` : ''}
          </div>
        </div>

        ${a.my_registration ? `<div class="card card-tight card-flat">
          <span class="eyebrow">Đăng ký của bạn</span>
          <dl class="kv mt-2" style="grid-template-columns:92px 1fr;font-size:13px">
            <dt>Trạng thái</dt><dd>${regStatusBadge(a.my_registration)}</dd>
            <dt>Thời điểm</dt><dd class="mono">${fmtDT(a.my_registration.registered_at)}</dd>
            ${a.my_registration.status === 'rejected' && a.my_registration.reject_reason
              ? `<dt>Lý do</dt><dd class="small" style="color:var(--danger)">${esc(a.my_registration.reject_reason)}</dd>` : ''}
          </dl>
        </div>` : ''}

        <div class="card card-tight card-flat">
          <span class="eyebrow">Mốc thời gian</span>
          <div class="mt-3 flex-col" style="gap:10px">
            ${[['Hạn đăng ký', a.register_deadline, 'hourglass'],
               ['Bắt đầu', a.start_at, 'play'],
               ['Kết thúc', a.end_at, 'checkCircle']].map(([lbl, iso, ic]) => {
              const past = new Date(iso) < new Date();
              return `<div class="flex-gap" style="gap:9px">
                <div style="width:26px;height:26px;display:grid;place-items:center;border:1px solid ${past ? 'var(--accent)' : 'var(--line-soft)'};border-radius:3px;background:${past ? 'var(--accent-soft)' : 'var(--paper)'};color:${past ? 'var(--accent)' : 'var(--ink-3)'}">${icon(ic, { size: 14 })}</div>
                <div style="min-width:0"><div class="tiny muted">${lbl}</div><div class="small mono">${fmtDT(iso)}</div></div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </aside>
    </div>`;
};

// ================================================================ S4 — Đăng ký của tôi

SCREENS.S4 = async function (p) {
  const [d, w] = await Promise.all([
    API.get('/api/my-registrations'),
    API.get('/api/wishes'),
  ]);
  const all = d.items;

  if (!all.length) {
    return `<div class="page-head"><h1>Đăng ký của tôi</h1></div>
      ${emptyState('bookmark', 'Bạn chưa đăng ký khóa nào',
        'Xem danh sách hoạt động để tìm khóa phù hợp.')}
      <div class="center mt-4 mb-4"><button class="btn btn-primary" onclick="go('S2')">${icon('list')}Xem hoạt động đào tạo</button></div>
      ${wishSection(w.items)}`;
  }

  // Lọc ở client — dữ liệu đã có sẵn, không cần gọi lại API
  let items = all;
  if (p.state === 'pending' || p.state === 'rejected') {
    items = items.filter((a) => a.reg_status === p.state);
  } else if (p.state) {
    items = items.filter((a) => a.reg_status === 'approved' && a.time_state === p.state);
  }
  if (p.category) items = items.filter((a) => a.category === p.category);
  const hasFilter = !!(p.state || p.category);

  const countState = (k) => (k === 'pending' || k === 'rejected')
    ? all.filter((a) => a.reg_status === k).length
    : all.filter((a) => a.reg_status === 'approved' && a.time_state === k).length;
  const countCat = (k) => all.filter((a) => a.category === k).length;

  const toolbar = `<div class="toolbar">
    <select id="m-state">
      <option value="">Mọi trạng thái (${all.length})</option>
      ${[['pending', 'Chờ phê duyệt'], ['upcoming', 'Đã duyệt · sắp học'],
         ['ongoing', 'Đang diễn ra'], ['finished', 'Đã hoàn thành'],
         ['rejected', 'Bị từ chối']].map(([k, label]) => {
        const n = countState(k);
        return n ? `<option value="${k}" ${p.state === k ? 'selected' : ''}>${label} (${n})</option>` : '';
      }).join('')}
    </select>
    <select id="m-cat">
      <option value="">Mọi danh mục (${all.length})</option>
      ${Object.entries(CATEGORIES).map(([k, c]) => {
        const n = countCat(k);
        return n ? `<option value="${k}" ${p.category === k ? 'selected' : ''}>${c.label} (${n})</option>` : '';
      }).join('')}
    </select>
    <button class="btn btn-sm btn-primary" onclick="applyMyFilter()">${icon('filter')}Lọc</button>
    ${hasFilter ? `<button class="btn btn-sm btn-ghost" onclick="go('S4',{},{replace:true})">${icon('x')}Xóa lọc</button>` : ''}
    <span class="small muted" style="margin-left:auto">${items.length}/${all.length} khóa</span>
  </div>`;

  return `<div class="page-head"><h1>Đăng ký của tôi</h1></div>

    <div class="grid g4 mb-4">
      ${[['hourglass', d.summary.pending,  'Chờ phê duyệt', 'pending'],
         ['check',     d.summary.upcoming, 'Đã duyệt · sắp học', 'upcoming'],
         ['play',      d.summary.ongoing,  'Đang diễn ra', 'ongoing'],
         ['xCircle',   d.summary.rejected, 'Bị từ chối', 'rejected']].map(([ic, n, l, st]) => `
        <button class="stat stat-click ${p.state === st && st ? 'on' : (!p.state && !st ? 'on' : '')}"
                onclick="go('S4',{state:'${st}',category:'${esc(p.category || '')}'},{replace:true})">
          <div class="stat-ico">${icon(ic)}</div>
          <div class="stat-num">${n}</div><div class="stat-lbl">${l}</div></button>`).join('')}
    </div>

    <section class="section">
      <div class="section-head"><h2>${icon('route')}Lộ trình khóa học</h2></div>
      <div class="card">${renderTimeline(items.filter((a) => a.reg_status === 'approved'))}</div>
      <p class="tiny muted mt-2">${icon('info', { size: 12 })} Chỉ hiện khóa đã được duyệt.</p>
      <div class="cal-legend">
        ${Object.entries(TIME_STATES).map(([k, t]) => `
          <div class="cal-legend-item">
            <span class="cal-legend-swatch" style="background:${k === 'ongoing' ? 'var(--accent)' : k === 'upcoming' ? 'var(--accent-soft)' : 'var(--bg-sunk)'};border-color:${k === 'finished' ? 'var(--line-soft)' : 'var(--accent)'}"></span>
            <span>${t.label}</span>
          </div>`).join('')}
        <div class="cal-legend-item">
          <span style="width:13px;border-top:2px dashed var(--danger)"></span><span>Hôm nay</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>${icon('list')}Chi tiết đăng ký</h2></div>
      ${toolbar}
      ${items.length ? `<div class="table-wrap"><table>
        <thead><tr>
          <th>Hoạt động</th><th>Danh mục</th><th>Giảng viên</th><th>Thời gian</th>
          <th>Trạng thái</th><th style="text-align:right">Thao tác</th>
        </tr></thead>
        <tbody>${items.map((a) => `<tr class="clickable" onclick="go('S3',{id:${a.id}})">
          <td><b>${esc(a.title)}</b>${a.location ? `<div class="tiny muted">${icon('pin')} ${esc(a.location)}</div>` : ''}</td>
          <td>${chipCat(a.category)}</td>
          <td class="small">${esc(a.instructor || '—')}</td>
          <td class="small nowrap">${fmtRange(a.start_at, a.end_at)}</td>
          <td class="nowrap">${tagStatus({ ...a, my_registration: { status: a.reg_status } })}
            ${a.reg_status === 'rejected' && a.reject_reason
              ? `<div class="tiny muted mt-2" style="max-width:220px">${icon('info', { size: 11 })} ${esc(a.reject_reason)}</div>`
              : ''}
            ${a.reg_status === 'rejected' && a.auto_rejected
              ? `<div class="tiny muted mt-2">tự động do quá hạn</div>` : ''}</td>
          <td style="text-align:right" class="nowrap">
            ${a.reg_status === 'pending'
              ? `<button class="btn btn-sm btn-danger" onclick="doCancel(${a.id},event,'${a.title.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}')">${icon('x')}Rút đơn</button>`
              : `<span class="small muted">—</span>`}
          </td>
        </tr>`).join('')}</tbody>
      </table></div>
      <p class="small muted mt-3">${icon('info', { size: 13 })} Click vào dòng để xem chi tiết khóa học.</p>`
      : emptyState('filter', 'Không có khóa nào khớp bộ lọc', 'Thử bỏ bớt điều kiện lọc.')}
    </section>

    ${wishSection(w.items)}`;
};

/** Mục cuối S4 — đăng ký khóa học theo nguyện vọng */
function wishSection(items) {
  return `<section class="section">
    <div class="group-head">
      <h2>${icon('sparkle')}Đăng ký khóa học theo nguyện vọng</h2>
      ${items.length ? `<span class="group-count">${items.length}</span>` : ''}
      <span class="group-note">${icon('info')}Đề xuất chủ đề bạn muốn học — ALC sẽ xem xét mở khóa</span>
    </div>

    <div class="grid g-side">
      <div>
        ${items.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Chủ đề đề xuất</th><th>Danh mục</th>
                <th>Trạng thái</th><th>Phản hồi từ ALC</th><th style="text-align:right">Thao tác</th></tr></thead>
              <tbody>${items.map((x) => `<tr>
                <td><b>${esc(x.topic)}</b>
                  <div class="tiny muted">${esc(x.reason || '')}</div>
                  <div class="tiny muted mono">Gửi ${fmtDate(x.created_at)}</div></td>
                <td>${chipCat(x.category)}</td>
                <td class="nowrap">${wishTag(x.status)}</td>
                <td class="small">${x.reply
                  ? `<div style="max-width:380px">${esc(x.reply)}
                      <div class="tiny muted mt-2">${icon('user', { size: 11 })} ${esc(x.replied_by_name || 'ALC')} · ${fmtDate(x.replied_at)}</div></div>`
                  : '<span class="muted">Đang chờ ALC phản hồi</span>'}</td>
                <td style="text-align:right">
                  ${x.status === 'pending'
                    ? `<button class="btn btn-sm btn-danger" onclick="deleteWish(${x.id})" title="Rút đề xuất">${icon('trash')}</button>`
                    : '<span class="small muted">—</span>'}
                </td>
              </tr>`).join('')}</tbody></table></div>`
          : emptyState('sparkle', 'Bạn chưa gửi nguyện vọng nào',
              'Không tìm thấy khóa phù hợp? Đề xuất chủ đề bạn muốn học.')}
      </div>

      <aside>
        <form class="feature" onsubmit="submitWish(event)">
          <div style="margin-top:6px">
            <h3 class="mb-3">${icon('plus')} Gửi nguyện vọng mới</h3>
            <div id="wish-msg"></div>

            <div class="field">
              <label for="wi-topic">Chủ đề muốn học <span class="req">*</span></label>
              <input id="wi-topic" type="text" maxlength="200" required
                     placeholder="VD: Rust cho hệ thống hiệu năng cao">
            </div>

            <div class="field">
              <label for="wi-cat">Danh mục <span class="req">*</span></label>
              <select id="wi-cat">
                ${Object.entries(CATEGORIES).map(([k, c]) =>
                  `<option value="${k}">${c.label}</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="wi-reason">Lý do cần học</label>
              <textarea id="wi-reason" style="min-height:70px"
                placeholder="Công việc hiện tại cần kỹ năng gì? Dự án nào sẽ dùng tới?"></textarea>
            </div>

            <button class="btn btn-primary btn-block" type="submit">${icon('sparkle')}Gửi nguyện vọng</button>
            <p class="tiny muted mt-3">${icon('info', { size: 12 })} Nguyện vọng được gửi tới bộ phận L&amp;D. Khi có khóa tương ứng, bạn sẽ nhận thông báo.</p>
          </div>
        </form>
      </aside>
    </div>
  </section>`;
}

async function submitWish(ev) {
  ev.preventDefault();
  try {
    await API.post('/api/wishes', {
      topic: $('#wi-topic').value,
      category: $('#wi-cat').value,
      reason: $('#wi-reason').value,
    });
    toast('Đã gửi nguyện vọng tới ALC', 'ok');
    render();
  } catch (e) {
    $('#wish-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
  }
}

async function deleteWish(id) {
  if (!confirm('Rút lại đề xuất này?')) return;
  try {
    await API.del(`/api/wishes/${id}`);
    toast('Đã rút đề xuất');
    render();
  } catch (e) { toast(e.message, 'err'); }
}

function applyMyFilter() {
  go('S4', {
    state: $('#m-state')?.value || '',
    category: $('#m-cat')?.value || '',
  }, { replace: true });
}

/**
 * Biểu đồ lộ trình — phương án P2 trong tài liệu v2 (mục C4):
 * timeline theo thời gian, tô màu theo trạng thái. KHÔNG có % hoàn thành.
 */
function renderTimeline(items) {
  if (!items.length) return emptyState('route', 'Chưa có dữ liệu lộ trình');

  const starts = items.map((i) => new Date(i.start_at).getTime());
  const ends = items.map((i) => new Date(i.end_at).getTime());
  const now = Date.now();

  let min = Math.min(...starts, now);
  let max = Math.max(...ends, now);
  const pad = (max - min) * 0.06 || 864e5 * 3;
  min -= pad; max += pad;
  const span = max - min;
  const pct = (t) => ((t - min) / span) * 100;

  const months = [];
  const cur = new Date(min); cur.setDate(1); cur.setHours(0, 0, 0, 0);
  const end = new Date(max);
  while (cur <= end) {
    months.push(`${cur.getMonth() + 1}/${String(cur.getFullYear()).slice(2)}`);
    cur.setMonth(cur.getMonth() + 1);
  }
  const gridCols = `<div class="tl-grid">${months.map(() => '<i></i>').join('')}</div>`;

  return `<div class="tl">
    <div class="tl-head">
      <div class="tl-head-label"><span class="eyebrow">Khóa học</span></div>
      <div class="tl-head-months">${months.map((m) => `<div class="tl-month">${m}</div>`).join('')}</div>
    </div>
    <div style="position:relative">
      ${items.map((a) => {
        const l = pct(new Date(a.start_at).getTime());
        const r = pct(new Date(a.end_at).getTime());
        const w = Math.max(r - l, 1.2);
        return `<div class="tl-row" onclick="go('S3',{id:${a.id}})" style="cursor:pointer">
          <div class="tl-label" title="${esc(a.title)}">${esc(a.title)}</div>
          <div class="tl-track">
            ${gridCols}
            <div class="tl-bar ${a.time_state}" style="left:${l}%;width:${w}%"
                 title="${esc(a.title)} · ${fmtRange(a.start_at, a.end_at)}">
              ${w > 11 ? fmtDate(a.start_at).slice(0, 5) : ''}
            </div>
          </div>
        </div>`;
      }).join('')}
      <div style="position:absolute;top:0;bottom:0;left:184px;right:0;pointer-events:none">
        <div class="tl-now" style="left:${pct(now)}%"></div>
      </div>
    </div>
  </div>`;
}

// ================================================================ S5 — Form tạo / sửa hoạt động

SCREENS.S5 = async function (p) {
  let a = null;
  if (p.id) {
    const d = await API.get(`/api/activities/${p.id}`);
    a = d.activity;
  }

  const isEdit = !!a;
  const now = new Date();
  const defStart = p.date ? new Date(p.date + 'T09:00') : new Date(now.getTime() + 7 * 864e5);
  if (!p.date) defStart.setHours(9, 0, 0, 0);
  const defEnd = new Date(defStart.getTime() + 8 * 36e5);
  const defDl = new Date(defStart.getTime() - 2 * 864e5);

  const LOCATION_OPTIONS = ['', 'Thấu', 'Hợp', 'Tinh', 'Vượng'];
  const FORMAT_OPTIONS   = [['', 'Chưa xác định'], ['online', 'Online'], ['in-person', 'Trực tiếp'], ['hybrid', 'Kết hợp']];
  const ROLE_OPTIONS     = ['BOD', 'AL', 'PM', 'Developer', 'Tester', 'Brse', 'Comtor', 'ALC', 'HR', 'Marketing', 'Sale', 'Account'];
  const ROLE_KEYS        = ROLE_OPTIONS.map((r) => r.toLowerCase());

  const savedRoles = a?.target_roles ? a.target_roles.split(',').filter(Boolean) : [];

  const v = {
    title: a?.title || '',
    description: a?.description || '',
    activity_type: a?.activity_type || 'internal',
    category: a?.category || 'frontend',
    instructor: a?.instructor || '',
    start_at: dtLocalValue(a?.start_at || defStart.toISOString()),
    end_at: dtLocalValue(a?.end_at || defEnd.toISOString()),
    register_deadline: dtLocalValue(a?.register_deadline || defDl.toISOString()),
    capacity: a?.capacity || 20,
    location: a?.location || '',
    format: a?.format || '',
    status: a?.status || 'open',
    is_public: a ? !!a.is_public : true,
  };

  return backButton(isEdit ? 'S2' : 'S1') + `
    <div class="page-head">
      <h1>${isEdit ? 'Sửa hoạt động đào tạo' : 'Tạo hoạt động đào tạo'}</h1>
      ${p.date ? `<p class="muted small">Ngày ${fmtDate(p.date)} được điền sẵn từ lịch kế hoạch</p>` : ''}
    </div>

    <div id="form-msg"></div>

    <div class="grid g-side">
      <form class="card" id="act-form" onsubmit="submitActivity(event, ${a ? a.id : 'null'})">
        <div class="field">
          <label for="fm-title">Tên hoạt động <span class="req">*</span></label>
          <input id="fm-title" name="title" type="text" value="${esc(v.title)}"
                 placeholder="VD: React 19 và Server Components" required>
        </div>

        <div class="field">
          <label>Nội dung khóa học <span class="req">*</span></label>
          <div id="fm-desc-editor" style="min-height:160px;background:#fff;border-radius:6px;border:1px solid var(--border)"></div>
          <input type="hidden" id="fm-desc" name="description">
        </div>

        <div class="grid g2" style="gap:12px">
          <div class="field">
            <label for="fm-cat">Danh mục khóa <span class="req">*</span></label>
            <select id="fm-cat" name="category">
              ${Object.entries(CATEGORIES).map(([k, c]) =>
                `<option value="${k}" ${v.category === k ? 'selected' : ''}>${c.label}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="fm-fmt">Hình thức</label>
            <select id="fm-fmt" name="format">
              ${FORMAT_OPTIONS.map(([k, lbl]) =>
                `<option value="${k}" ${v.format === k ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="field">
          <label>Dành cho vị trí <span class="field-hint" style="display:inline">(để trống = tất cả)</span></label>
          <div class="checkbox-group" style="display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:4px">
            ${ROLE_OPTIONS.map((r, i) => `
              <label class="check-pill">
                <input type="checkbox" name="target_roles" value="${ROLE_KEYS[i]}"
                  ${savedRoles.includes(ROLE_KEYS[i]) ? 'checked' : ''}>
                ${esc(r)}
              </label>`).join('')}
          </div>
        </div>

        <div class="field">
          <label for="fm-ins">Giảng viên</label>
          <input id="fm-ins" name="instructor" type="text" value="${esc(v.instructor)}" placeholder="VD: Nguyễn Hoàng Long">
        </div>

        <div class="grid g2" style="gap:12px">
          <div class="field">
            <label for="fm-start">Thời gian bắt đầu <span class="req">*</span></label>
            <input id="fm-start" name="start_at" type="datetime-local" value="${v.start_at}" required>
          </div>
          <div class="field">
            <label for="fm-end">Thời gian kết thúc <span class="req">*</span></label>
            <input id="fm-end" name="end_at" type="datetime-local" value="${v.end_at}" required>
            <span class="field-hint">Phải sau thời gian bắt đầu</span>
          </div>
        </div>

        <div class="grid g2" style="gap:12px">
          <div class="field">
            <label for="fm-dl">Hạn đăng ký <span class="req">*</span></label>
            <input id="fm-dl" name="register_deadline" type="datetime-local" value="${v.register_deadline}" required>
            <span class="field-hint">Phải trước thời gian bắt đầu</span>
          </div>
          <div class="field">
            <label for="fm-cap">Số chỗ <span class="req">*</span></label>
            <input id="fm-cap" name="capacity" type="number" min="1" value="${v.capacity}" required>
            ${isEdit ? `<span class="field-hint">Đang có ${a.registered_count} người đăng ký</span>` : ''}
          </div>
        </div>

        <div class="field">
          <label for="fm-loc">Phòng họp</label>
          <select id="fm-loc" name="location">
            ${LOCATION_OPTIONS.map((l) =>
              `<option value="${l}" ${v.location === l ? 'selected' : ''}>${l || '— Chưa xác định —'}</option>`).join('')}
          </select>
        </div>

        <div class="divider"></div>

        <div class="field">
          <label>Công khai khóa học</label>
          <div class="switch-row">
            <div class="switch ${v.is_public ? 'on' : ''}" id="sw-public" onclick="toggleSwitch('sw-public')"><i></i></div>
            <div style="min-width:0">
              <b class="small" id="sw-public-label">${v.is_public ? 'Đang công khai' : 'Chưa công khai'}</b>
              <div class="tiny muted">Tắt thì nhân viên không thấy khóa này trong danh sách. Người đã đăng ký vẫn giữ nguyên.</div>
            </div>
          </div>
          <input type="hidden" name="is_public" id="fm-public" value="${v.is_public ? '1' : '0'}">
        </div>

        <div class="field">
          <label for="fm-status">Trạng thái đăng ký</label>
          <select id="fm-status" name="status">
            <option value="open" ${v.status === 'open' ? 'selected' : ''}>Mở — nhân viên đăng ký được</option>
            <option value="closed" ${v.status === 'closed' ? 'selected' : ''}>Đóng — không nhận đăng ký mới</option>
          </select>
        </div>

        <div class="flex-gap wrap mt-4" style="gap:8px">
          <button class="btn btn-primary btn-lg" type="submit">
            ${icon(isEdit ? 'check' : 'plus')}${isEdit ? 'Lưu thay đổi' : 'Tạo hoạt động'}
          </button>
          <button class="btn btn-lg" type="button" onclick="goBack('${isEdit ? 'S2' : 'S1'}')">Hủy</button>
          ${isEdit ? `<button class="btn btn-lg btn-danger" type="button" style="margin-left:auto"
            onclick="deleteActivity(${a.id})">${icon('trash')}Xóa hoạt động</button>` : ''}
        </div>
      </form>

      <aside class="flex-col" style="gap:16px">
        ${isEdit ? `<div class="card card-tight card-flat">
          <span class="eyebrow">Hoạt động này</span>
          <dl class="kv mt-3" style="grid-template-columns:96px 1fr;font-size:13px">
            <dt>Đã đăng ký</dt><dd><b>${a.registered_count}</b> / ${a.capacity} chỗ</dd>
            <dt>Trạng thái</dt><dd>${tagTime(a.time_state)}</dd>
            <dt>Công khai</dt><dd>${a.is_public
              ? '<span class="tag tag-public">Có</span>' : '<span class="tag tag-private">Không</span>'}</dd>
          </dl>
          <button class="btn btn-sm btn-block mt-3" onclick="go('S7',{id:${a.id}})">${icon('users')}Xem người đăng ký</button>
        </div>` : ''}

        <div class="card card-tight card-flat">
          <span class="eyebrow">Quy tắc kiểm tra</span>
          <div class="mt-3 flex-col" style="gap:9px">
            ${[['Thời gian kết thúc phải sau thời gian bắt đầu', 'check'],
               ['Hạn đăng ký phải trước thời gian bắt đầu', 'check'],
               ['Số chỗ phải lớn hơn 0', 'check'],
               ['Giảm số chỗ dưới số đã đăng ký sẽ được cảnh báo, hệ thống không tự xóa ai', 'alert'],
               ['Sửa thời gian sẽ gửi thông báo cho người đã đăng ký', 'bell'],
               ['Chỉ xóa được khi chưa có ai đăng ký', 'trash']].map(([t, ic]) => `
              <div class="flex-gap" style="gap:8px;align-items:flex-start">
                <span style="color:var(--accent);flex-shrink:0;margin-top:2px">${icon(ic, { size: 13 })}</span>
                <span class="tiny">${esc(t)}</span>
              </div>`).join('')}
          </div>
        </div>
      </aside>
    </div>`;
};

function toggleSwitch(id) {
  const sw = $('#' + id);
  const on = sw.classList.toggle('on');
  $('#fm-public').value = on ? '1' : '0';
  $('#sw-public-label').textContent = on ? 'Đang công khai' : 'Chưa công khai';
}

SCREENS.S5_init = function () {
  if (!window.Quill) return;
  window._quillS5 = new Quill('#fm-desc-editor', {
    theme: 'snow',
    placeholder: 'Nội dung, đối tượng phù hợp, yêu cầu chuẩn bị…',
    modules: {
      toolbar: [
        [{ header: [2, 3, false] }],
        ['bold', 'italic', 'underline'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        ['link', 'image'],
        ['clean'],
      ],
    },
  });
  // Nạp nội dung cũ nếu đang edit
  const existing = $('#fm-desc')?.value;
  if (existing) window._quillS5.root.innerHTML = existing;
  // Upload ảnh dưới dạng base64 (không cần server riêng)
  window._quillS5.getModule('toolbar').addHandler('image', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const range = window._quillS5.getSelection(true);
        window._quillS5.insertEmbed(range.index, 'image', e.target.result);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  });
};

async function submitActivity(ev, id) {
  ev.preventDefault();
  // Sync Quill HTML vào hidden input trước khi đọc FormData
  if (window._quillS5) {
    $('#fm-desc').value = window._quillS5.root.innerHTML;
  }
  const descVal = $('#fm-desc')?.value || '';
  if (!descVal.trim() || descVal === '<p><br></p>') {
    $('#form-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>Nội dung khóa học không được để trống</span></div>`;
    window.scrollTo(0, 0);
    return;
  }
  const f = new FormData(ev.target);
  const payload = {
    title: f.get('title'),
    description: descVal,
    activity_type: 'internal',
    category: f.get('category'),
    instructor: f.get('instructor'),
    start_at: f.get('start_at'),
    end_at: f.get('end_at'),
    register_deadline: f.get('register_deadline'),
    capacity: Number(f.get('capacity')),
    location: f.get('location'),
    format: f.get('format') || '',
    target_roles: f.getAll('target_roles'),
    status: f.get('status'),
    is_public: f.get('is_public') === '1',
  };

  try {
    const r = id ? await API.put(`/api/activities/${id}`, payload)
                 : await API.post('/api/activities', payload);
    if (r.warn) {
      $('#form-msg').innerHTML = `<div class="alert alert-warn">${icon('alert')}<span>${esc(r.warn)}</span></div>`;
      toast('Đã lưu, nhưng có cảnh báo');
      window.scrollTo(0, 0);
      return;
    }
    toast(id ? 'Đã lưu thay đổi' : 'Đã tạo hoạt động', 'ok');
    goBack('S2');
  } catch (e) {
    $('#form-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
    window.scrollTo(0, 0);
  }
}

// ================================================================ S7 — Chi tiết khóa + người đăng ký (ALC)

SCREENS.S7 = async function (p) {
  const d = await API.get(`/api/activities/${p.id}/registrations`);
  const a = d.activity;
  const people = d.people;

  const byDept = {};
  for (const x of people) {
    const k = x.department || '—';
    byDept[k] = (byDept[k] || 0) + 1;
  }

  return backButton('S2') + `
    <div class="page-head">
      <div class="flex-gap wrap mb-2">${chipCat(a.category)}${tagTime(a.time_state)}
        ${a.is_public ? '<span class="tag tag-public">Công khai</span>' : '<span class="tag tag-private">Chưa công khai</span>'}
        ${a.status === 'closed' ? '<span class="tag tag-closed">Đã đóng</span>' : ''}</div>
      <h1>${esc(a.title)}</h1>
    </div>

    <div class="grid g4 mb-4">
      <div class="stat"><div class="stat-ico">${icon('users')}</div>
        <div class="stat-num">${people.length}</div><div class="stat-lbl">Người đăng ký</div></div>
      <div class="stat"><div class="stat-ico">${icon('seat')}</div>
        <div class="stat-num">${a.seats_left}</div><div class="stat-lbl">Chỗ còn lại</div></div>
      <div class="stat"><div class="stat-ico">${icon('chart')}</div>
        <div class="stat-num">${a.capacity ? Math.round(people.length / a.capacity * 100) : 0}%</div>
        <div class="stat-lbl">Tỷ lệ lấp chỗ</div></div>
      <div class="stat"><div class="stat-ico">${icon('building')}</div>
        <div class="stat-num">${Object.keys(byDept).length}</div><div class="stat-lbl">Bộ phận tham gia</div></div>
    </div>

    <section class="section">
      <div class="section-head"><h2>${icon('book')}Nội dung khóa học</h2></div>
      <div class="card">
        <p style="font-size:15px;line-height:1.7;color:var(--ink-2);font-weight:450">${esc(a.description)}</p>
        <div class="divider"></div>
        <dl class="kv">
          <dt>Danh mục khóa</dt><dd>${esc(CATEGORIES[a.category]?.label || '')}</dd>
          <dt>Giảng viên</dt><dd>${a.instructor ? icon('teacher', { size: 14 }) + ' ' + esc(a.instructor) : '—'}</dd>
          <dt>Thời gian</dt><dd>${fmtDT(a.start_at)} → ${fmtDT(a.end_at)}</dd>
          <dt>Hạn đăng ký</dt><dd>${fmtDT(a.register_deadline)}</dd>
          <dt>Địa điểm</dt><dd>${esc(a.location || '—')}</dd>
        </dl>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>${icon('users')}Người tham gia</h2></div>
      <div class="toolbar">
        <div class="search">${icon('search')}
          <input type="text" id="p-search" placeholder="Tìm theo tên, email, bộ phận…"
                 oninput="filterPeople(this.value)">
        </div>
        <div class="flex-gap" style="flex-shrink:0">
          <button class="btn btn-sm btn-active" id="p-filter-all"    onclick="filterPeopleStatus('all')">Tất cả</button>
          <button class="btn btn-sm"             id="p-filter-pending" onclick="filterPeopleStatus('pending')">Chờ duyệt</button>
          <button class="btn btn-sm"             id="p-filter-approved" onclick="filterPeopleStatus('approved')">Đã duyệt</button>
        </div>
        <span class="small muted" id="p-count">${people.length} người</span>
        <div style="margin-left:auto" class="flex-gap">
          <button class="btn btn-sm" onclick="go('S5',{id:${a.id}})">${icon('edit')}Sửa hoạt động</button>
          <a class="btn btn-sm btn-primary" href="/api/activities/${a.id}/registrations.csv" download>
            ${icon('download')}Xuất CSV</a>
        </div>
      </div>

      ${people.length
        ? `<div class="table-wrap"><table id="p-table">
            <thead><tr><th style="width:52px">STT</th><th>Họ và tên</th><th>Chức danh</th>
              <th>Bộ phận</th><th>Email</th><th>Trạng thái</th><th>Thời điểm đăng ký</th></tr></thead>
            <tbody>${people.map((x, i) => `<tr data-s="${esc((x.full_name + ' ' + x.email + ' ' + (x.department || '') + ' ' + (JOB_ROLES[x.job_role] || '') + ' ' + (x.status || '')).toLowerCase())}" data-status="${esc(x.status || '')}">
              <td class="mono muted small">${String(i + 1).padStart(2, '0')}</td>
              <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div><b>${esc(x.full_name)}</b></div></td>
              <td class="small">${esc(JOB_ROLES[x.job_role] || '—')}</td>
              <td class="small">${esc(x.department || '—')}</td>
              <td class="small mono muted">${esc(x.email)}</td>
              <td class="nowrap">${regStatusBadge(x)}</td>
              <td class="small mono muted nowrap">${fmtDT(x.registered_at)}</td>
            </tr>`).join('')}</tbody>
          </table></div>

          <div class="section-head mt-4"><h2>${icon('building')}Theo bộ phận</h2></div>
          <div class="grid g4">
            ${Object.entries(byDept).sort((x, y) => y[1] - x[1]).map(([dept, n]) => `
              <div class="card card-tight card-flat">
                <div class="flex" style="justify-content:space-between;align-items:baseline">
                  <span class="small">${esc(dept)}</span>
                  <b class="mono" style="font-size:18px">${n}</b>
                </div>
              </div>`).join('')}
          </div>`
        : emptyState('users', 'Chưa có ai đăng ký',
            a.is_public ? 'Hoạt động đã hiển thị cho nhân viên.' : 'Khóa chưa công khai nên nhân viên chưa thấy.')}
    </section>`;
};

let _pStatusFilter = 'all';

function filterPeopleStatus(status) {
  _pStatusFilter = status;
  ['all', 'pending', 'approved'].forEach((s) => {
    const btn = $(`#p-filter-${s}`);
    if (btn) btn.classList.toggle('btn-active', s === status);
  });
  filterPeople($('#p-search')?.value || '');
}

function filterPeople(q) {
  const s = q.trim().toLowerCase();
  let n = 0;
  $$('#p-table tbody tr').forEach((tr) => {
    const textHit = !s || tr.dataset.s.includes(s);
    const statusHit = _pStatusFilter === 'all' || (tr.dataset.status || '') === _pStatusFilter;
    const hit = textHit && statusHit;
    tr.style.display = hit ? '' : 'none';
    if (hit) n++;
  });
  const c = $('#p-count');
  if (c) c.textContent = `${n} người`;
}

// ================================================================ S8 — Kế hoạch đào tạo (ALC)

function showDayList(dateStr, day, month, year) {
  const acts = window.__calActs || [];
  const target = new Date(year, month - 1, day);
  target.setHours(12, 0, 0, 0);

  const list = acts.filter((a) => {
    const s = new Date(a.start_at); s.setHours(0, 0, 0, 0);
    const e = new Date(a.end_at); e.setHours(23, 59, 59, 0);
    return target >= s && target <= e;
  });

  modal(`Hoạt động ngày ${day}/${month}/${year}`,
    `<div class="flex-col" style="gap:10px">
      ${list.map((a) => `<div class="card card-tight card-flat" style="cursor:pointer"
          onclick="closeModal();go('S7',{id:${a.id}})">
        <div class="flex-gap wrap mb-2">${chipCat(a.category)}${tagTime(a.time_state)}</div>
        <b class="small">${esc(a.title)}</b>
        <div class="tiny muted mt-2">${icon('clock')} ${fmtRange(a.start_at, a.end_at)}</div>
        ${a.instructor ? `<div class="tiny muted">${icon('teacher')} ${esc(a.instructor)}</div>` : ''}
        <div class="mt-2">${seatsMeter(a)}</div>
      </div>`).join('')}
    </div>`,
    `<button class="btn" onclick="closeModal()">Đóng</button>
     <button class="btn btn-primary" onclick="closeModal();go('S5',{date:'${dateStr}'})">${icon('plus')}Tạo hoạt động ngày này</button>`);
}

// ================================================================ S8 — Duyệt đăng ký (Manager / ALC)

SCREENS.S8 = async function (p) {
  const tab = p.tab === 'history' ? 'history' : 'pending';
  const d = await API.get(tab === 'history'
    ? `/api/approvals/history${p.status ? '?status=' + p.status : ''}`
    : '/api/approvals');

  const isALC = d.role === 'alc';
  const items = d.items;

  const head = `<div class="page-head">
      <h1>Duyệt đăng ký</h1>
      <p class="muted small">${isALC
        ? 'Đơn của nhân viên chưa có quản lý trực tiếp'
        : 'Đơn đăng ký của nhân viên trong team bạn'}</p>
    </div>

    <div class="subtabs">
      <button class="subtab ${tab === 'pending' ? 'on' : ''}" onclick="go('S8',{},{replace:true})">
        ${icon('hourglass')}Chờ duyệt${d.total ? ` (${d.total})` : ''}</button>
      <button class="subtab ${tab === 'history' ? 'on' : ''}" onclick="go('S8',{tab:'history'},{replace:true})">
        ${icon('checkCircle')}Đã xử lý</button>
    </div>`;

  // ---------- Tab: đã xử lý ----------
  if (tab === 'history') {
    return head + `
      <div class="toolbar">
        <select id="h-status">
          <option value="">Tất cả</option>
          <option value="approved" ${p.status === 'approved' ? 'selected' : ''}>Đã duyệt</option>
          <option value="rejected" ${p.status === 'rejected' ? 'selected' : ''}>Đã từ chối</option>
        </select>
        <button class="btn btn-sm btn-primary" onclick="go('S8',{tab:'history',status:$('#h-status').value},{replace:true})">
          ${icon('filter')}Lọc</button>
        <span class="small muted" style="margin-left:auto">${items.length} đơn</span>
      </div>

      ${items.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Nhân viên</th><th>Khóa học</th><th>Quyết định</th>
          <th>Lý do</th><th>Xử lý lúc</th></tr></thead>
        <tbody>${items.map((x) => `<tr>
          <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div>
            <div style="min-width:0"><b class="small">${esc(x.full_name)}</b>
            <div class="tiny muted">${esc(JOB_ROLES[x.job_role] || '')} · ${esc(x.department || '')}</div></div></div></td>
          <td><b>${esc(x.title)}</b><div class="tiny muted">${fmtRange(x.start_at, x.end_at)}</div></td>
          <td class="nowrap">${x.status === 'approved'
            ? '<span class="tag tag-ongoing">' + icon('check', { size: 11 }) + 'Đã duyệt</span>'
            : '<span class="tag tag-closed">' + icon('xCircle', { size: 11 }) + 'Từ chối</span>'}
            ${x.auto_rejected ? '<div class="tiny muted mt-2">tự động</div>' : ''}</td>
          <td class="small">${esc(x.reject_reason || '—')}</td>
          <td class="small mono muted nowrap">${x.reviewed_at ? fmtDT(x.reviewed_at) : '—'}</td>
        </tr>`).join('')}</tbody></table></div>`
        : emptyState('checkCircle', 'Chưa xử lý đơn nào')}`;
  }

  // ---------- Tab: chờ duyệt ----------
  if (!items.length) {
    return head + emptyState('checkCircle', 'Không có đơn nào chờ duyệt',
      isALC ? 'Nhân viên chưa có quản lý sẽ xuất hiện ở đây.'
            : 'Khi nhân viên team bạn đăng ký khóa học, đơn sẽ hiện ở đây.');
  }

  // Gom theo khóa học để manager thấy bối cảnh cả lớp
  const byActivity = {};
  for (const x of items) {
    (byActivity[x.activity_id] = byActivity[x.activity_id] || { info: x, rows: [] }).rows.push(x);
  }

  const urgent = items.filter((i) => i.is_urgent || i.is_overdue).length;

  return head + `
    ${urgent ? `<div class="alert alert-warn mb-4">${icon('alert')}
      <span><b>${urgent} đơn sắp đến hạn.</b> Quá hạn đăng ký mà chưa duyệt, hệ thống sẽ tự động từ chối.</span>
    </div>` : ''}

    ${Object.values(byActivity).map(({ info, rows }) => `
      <div class="group-head">
        <h2>${icon('book')}${esc(info.title)}</h2>
        <span class="group-count">${rows.length}</span>
        <span class="group-note ${info.is_overdue ? 'text-danger' : info.is_urgent ? 'text-warn' : ''}">
          ${icon(info.is_overdue ? 'alert' : 'clock')}
          ${info.is_overdue
            ? 'Đã quá hạn đăng ký'
            : `Hạn duyệt: ${fmtDT(info.register_deadline)} · còn ${info.deadline_in_days} ngày`}
        </span>
      </div>

      <div class="table-wrap mb-4"><table>
        <thead><tr><th>Nhân viên</th><th>Chức danh</th><th>Thời gian học</th>
          <th>Gửi đơn</th><th style="text-align:right;min-width:190px">Quyết định</th></tr></thead>
        <tbody>${rows.map((x) => `<tr>
          <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div>
            <div style="min-width:0"><b class="small">${esc(x.full_name)}</b>
            <div class="tiny muted mono">${esc(x.email)}</div></div></div></td>
          <td class="small">${esc(JOB_ROLES[x.job_role] || '—')}</td>
          <td class="small nowrap">${fmtRange(x.start_at, x.end_at)}
            ${x.location ? `<div class="tiny muted">${icon('pin')} ${esc(x.location)}</div>` : ''}</td>
          <td class="small mono muted nowrap">${fmtDate(x.registered_at)}</td>
          <td style="text-align:right" class="nowrap">
            <button class="btn btn-sm btn-primary" onclick="approveReg(${x.registration_id})">
              ${icon('check')}Duyệt</button>
            <button class="btn btn-sm btn-danger" onclick="openReject(${x.registration_id},'${esc(x.full_name)}','${esc(x.title)}')">
              ${icon('x')}Từ chối</button>
            ${!isALC ? `<button class="btn btn-sm btn-ghost" title="Không phải nhân viên team tôi"
              onclick="removeFromTeam(${x.employee_id},'${esc(x.full_name)}')">${icon('userMinus')}</button>` : ''}
          </td>
        </tr>`).join('')}</tbody>
      </table></div>`).join('')}

    <p class="small muted">${icon('info', { size: 13 })}
      Nhân viên nhận thông báo ngay khi bạn duyệt hoặc từ chối.</p>`;
};

async function approveReg(id) {
  try {
    await API.post(`/api/registrations/${id}/approve`);
    toast('Đã duyệt — nhân viên nhận được thông báo', 'ok');
    await loadNotifCount();
    render();
  } catch (e) { toast(e.message, 'err'); }
}

function openReject(id, name, title) {
  modal('Từ chối đăng ký',
    `<div class="card card-tight card-flat mb-4">
      <dl class="kv" style="grid-template-columns:96px 1fr;font-size:13px">
        <dt>Nhân viên</dt><dd><b>${esc(name)}</b></dd>
        <dt>Khóa học</dt><dd>${esc(title)}</dd>
      </dl>
    </div>

    <div id="rj-msg"></div>

    <div class="field">
      <label for="rj-reason">Lý do từ chối <span class="req">*</span></label>
      <textarea id="rj-reason" maxlength="500"
        placeholder="VD: Trùng lịch dự án tháng này, em đăng ký đợt sau nhé."></textarea>
    </div>`,
    `<button class="btn" onclick="closeModal()">Hủy</button>
     <button class="btn btn-danger" onclick="sendReject(${id})">${icon('x')}Từ chối đăng ký</button>`);
}

async function sendReject(id) {
  const reason = $('#rj-reason')?.value.trim();
  if (!reason) {
    $('#rj-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>Vui lòng nhập lý do từ chối</span></div>`;
    return;
  }
  try {
    await API.post(`/api/registrations/${id}/reject`, { reason });
    closeModal();
    toast('Đã từ chối — nhân viên nhận được thông báo');
    await loadNotifCount();
    render();
  } catch (e) {
    $('#rj-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
  }
}

async function removeFromTeam(userId, name) {
  if (!confirm(`Gỡ ${name} khỏi team của bạn?\n\nĐơn đăng ký của họ sẽ chuyển sang bộ phận L&D duyệt.`)) return;
  try {
    await API.del(`/api/approvals/team/${userId}`);
    toast(`Đã gỡ ${name} khỏi team`);
    render();
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ S10 — ALC: nhân sự & quản lý

/**
 * Vì sao có màn này: quản lý do người dùng tự khai (quyết định 1), nên sẽ có
 * người khai sai hoặc chưa khai. Đơn của họ rơi về ALC duyệt — đúng quy trình,
 * nhưng ALC cần thấy được ai đang thiếu quản lý để sửa, không phải tự đoán.
 */

SCREENS.S10 = async function (p) {
  const d = await API.get('/api/org');
  const s = d.summary;
  const filter = p.filter || '';

  const managers = d.items.filter((x) => x.role === 'manager' && x.is_verified);
  const mgrOptions = (cur) =>
    `<option value="">— Không có quản lý —</option>`
    + managers.map((m) =>
        `<option value="${m.id}" ${cur === m.id ? 'selected' : ''}>${esc(m.full_name)} — ${esc(m.department)}</option>`).join('');

  // Lọc theo đúng 3 việc cần xử lý, không phải lọc chung chung
  const FILTERS = {
    '':            () => true,
    'no_manager':  (x) => x.role === 'employee' && !x.manager_id,
    'unverified':  (x) => x.role === 'manager' && !x.is_verified,
    'orphan':      (x) => x.manager_id && !x.manager_verified,
    'managers':    (x) => x.role === 'manager',
  };
  const rows = d.items.filter(FILTERS[filter] || FILTERS['']);

  const tile = (key, label, value, warn) => `
    <button class="stat ${filter === key ? 'stat-on' : ''} ${warn && value ? 'stat-warn' : ''}"
            onclick="go('S10',{filter:'${key}'},{replace:true})">
      <span class="stat-num">${value}</span>
      <span class="stat-lbl">${label}</span>
    </button>`;

  return `<div class="page-head">
      <h1>Nhân sự &amp; quản lý</h1>
      <p class="muted small">Ai duyệt đơn cho ai. Nhân viên không có quản lý thì đơn về bộ phận L&amp;D.</p>
    </div>

    <div class="stat-row mb-4">
      ${tile('', 'Tổng nhân sự', s.total)}
      ${tile('managers', 'Quản lý', s.managers)}
      ${tile('unverified', 'Chưa xác thực email', s.unverified_managers, true)}
      ${tile('no_manager', 'Chưa có quản lý', s.no_manager, true)}
      ${tile('orphan', 'Quản lý không hợp lệ', s.orphan, true)}
    </div>

    ${filter === 'no_manager' && s.no_manager ? `<div class="alert alert-info mb-4">${icon('info')}
      <span>Đơn của ${s.no_manager} người này đang do bộ phận L&amp;D duyệt. Gán quản lý để chuyển việc duyệt về đúng người.</span>
    </div>` : ''}

    ${filter === 'unverified' && s.unverified_managers ? `<div class="alert alert-warn mb-4">${icon('mail')}
      <span>${s.unverified_managers} người tự khai là quản lý nhưng chưa xác thực email, nên <b>chưa duyệt được đơn</b>.
      Xác thực tay nếu họ không nhận được mail.</span>
    </div>` : ''}

    ${filter === 'orphan' && s.orphan ? `<div class="alert alert-warn mb-4">${icon('alert')}
      <span>${s.orphan} người có quản lý chưa xác thực email — đơn của họ đang về bộ phận L&amp;D.</span>
    </div>` : ''}

    <div class="toolbar mb-3">
      <div class="search">${icon('search')}
        <input type="text" id="s10-search" placeholder="Tìm theo tên, email, bộ phận…"
               oninput="filterS10(this.value)">
      </div>
      <span class="small muted" id="s10-count">${rows.length} người</span>
    </div>

    ${rows.length ? `<div class="table-wrap"><table id="s10-table">
      <thead><tr><th>Người dùng</th><th>Vai trò</th><th>Quản lý duyệt đơn</th>
        <th class="nowrap">Đơn chờ</th><th></th></tr></thead>
      <tbody>${rows.map((x) => `<tr data-s="${esc((x.full_name + ' ' + x.email + ' ' + (x.department || '') + ' ' + (JOB_ROLES[x.job_role] || '')).toLowerCase())}">
        <td><div class="flex-gap"><div class="avatar">${initials(x.full_name)}</div>
          <div style="min-width:0"><b class="small">${esc(x.full_name)}</b>
          <div class="tiny muted">${esc(JOB_ROLES[x.job_role] || '')} · ${esc(x.department || '')}</div>
          <div class="tiny muted mono">${esc(x.email)}</div></div></div></td>

        <td class="nowrap">
          ${x.role === 'manager'
            ? `<span class="role-pill role-manager">Quản lý</span>
               ${x.is_verified
                 ? `<div class="tiny mt-2" style="color:var(--accent)">${icon('check', { size: 11 })} đã xác thực</div>`
                 : `<div class="tiny mt-2" style="color:var(--warn)">${icon('alert', { size: 11 })} chưa xác thực</div>`}
               ${x.team_size ? `<div class="tiny muted">${x.team_size} nhân viên</div>` : ''}`
            : '<span class="role-pill role-employee">Nhân viên</span>'}
        </td>

        <td style="min-width:220px">
          ${x.role === 'manager'
            ? '<span class="small muted">—</span>'
            : `<select class="sel-sm" onchange="setOrgManager(${x.id}, this.value, '${esc(x.full_name).replace(/'/g, "\\'")}')">
                 ${mgrOptions(x.manager_id)}
               </select>
               ${x.manager_id && !x.manager_verified
                 ? `<div class="tiny mt-2" style="color:var(--warn)">${icon('alert', { size: 11 })} quản lý chưa xác thực — ALC đang duyệt thay</div>`
                 : ''}
               ${!x.manager_id
                 ? `<div class="tiny muted mt-2">bộ phận L&amp;D duyệt</div>` : ''}`}
        </td>

        <td class="center">${x.pending_count
          ? `<span class="tag tag-full">${x.pending_count}</span>`
          : '<span class="small muted">0</span>'}</td>

        <td class="nowrap">${x.role === 'manager' && !x.is_verified
          ? `<button class="btn btn-sm btn-primary" onclick="verifyManager(${x.id}, '${esc(x.full_name).replace(/'/g, "\\'")}')">
               ${icon('shield')}Xác thực</button>`
          : ''}</td>
      </tr>`).join('')}</tbody></table></div>`
      : emptyState('users', 'Không có ai trong nhóm này',
          'Chọn ô khác ở trên để xem danh sách.')}`;
};

/** Lọc bảng S10 theo từ khóa tìm kiếm */
function filterS10(q) {
  const kw = q.trim().toLowerCase();
  const rows = document.querySelectorAll('#s10-table tbody tr');
  let visible = 0;
  rows.forEach((tr) => {
    const match = !kw || (tr.dataset.s || '').includes(kw);
    tr.style.display = match ? '' : 'none';
    if (match) visible++;
  });
  const cnt = document.getElementById('s10-count');
  if (cnt) cnt.textContent = visible + ' người';
}

/** ALC gán / đổi / bỏ quản lý cho một nhân viên */
async function setOrgManager(userId, value, name) {
  try {
    const d = await API.patch(`/api/org/${userId}/manager`, { manager_id: value || null });
    if (d.unchanged) return;
    toast(d.manager_name
      ? `${name} → quản lý: ${d.manager_name}`
      : `${name} không còn quản lý — đơn về bộ phận L&D`);
    render();
  } catch (e) { toast(e.message, 'err'); render(); }
}

/** ALC xác thực tay khi manager không nhận được mail */
async function verifyManager(userId, name) {
  if (!confirm(`Xác thực vai trò quản lý cho ${name}?\n\n`
    + 'Sau khi xác thực, người này duyệt được đơn đăng ký của nhân viên trong nhóm.')) return;
  try {
    const d = await API.post(`/api/users/${userId}/verify`, {});
    toast(d.message, 'ok');
    render();
  } catch (e) { toast(e.message, 'err'); }
}

// ================================================================ S9 — Cài đặt tài khoản

SCREENS.S9 = async function () {
  const u = S.user;
  const isALC = u.role === 'alc';
  const isMgr = u.role === 'manager';
  const curDept = u.department || DEPARTMENTS[0];
  const deptOptions = DEPARTMENTS.includes(curDept) ? DEPARTMENTS : [curDept, ...DEPARTMENTS];

  // Nhân viên chọn quản lý của mình — chỉ hiện manager đã xác thực
  const managers = u.role === 'employee' ? (await API.get('/api/managers')).items : [];

  // Manager chưa xác thực email → chưa duyệt được đơn, cần nhắc rõ
  const verifyBox = (isMgr && !u.is_verified)
    ? `<div class="alert alert-warn">${icon('mail')}<span>
         <b>Email chưa được xác thực.</b> Bạn chưa duyệt được đơn đăng ký của nhân viên.
         Kiểm tra hộp thư <span class="mono">${esc(u.email)}</span>, hoặc
         <a href="#" onclick="resendVerify(event)"><b>gửi lại link xác thực</b></a>.
       </span></div>` : '';

  return `<div class="page-head"><h1>Cài đặt tài khoản</h1></div>

    ${verifyBox}
    <div id="s9-msg"></div>

    <div class="grid g-side">
      <div class="flex-col" style="gap:16px">
        <form class="card" onsubmit="saveProfile(event)">
          <div class="flex-gap mb-4">
            <div class="avatar avatar-lg">${initials(u.full_name)}</div>
            <div>
              <h2>${esc(u.full_name)}</h2>
              <span class="small muted mono">${esc(u.email)}</span>
            </div>
          </div>

          <div class="divider"></div>

          <div class="field">
            <label for="s9-name">Họ và tên <span class="req">*</span></label>
            <input id="s9-name" type="text" value="${esc(u.full_name)}" required>
          </div>

          <div class="grid g2" style="gap:12px">
            <div class="field">
              <label for="s9-dept">Bộ phận</label>
              <select id="s9-dept">
                ${deptOptions.map((dp) =>
                  `<option value="${esc(dp)}" ${dp === curDept ? 'selected' : ''}>${esc(dp)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="s9-job">Chức danh</label>
              <select id="s9-job">
                ${Object.entries(JOB_ROLES).map(([k, v]) =>
                  `<option value="${k}" ${u.job_role === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field">
            <label for="s9-email">Email</label>
            <input id="s9-email" type="email" value="${esc(u.email)}" disabled>
            <span class="field-hint">Email dùng để đăng nhập, không thể thay đổi</span>
          </div>

          ${u.role === 'employee' ? `
          <div class="field">
            <label for="s9-mgr">Quản lý trực tiếp</label>
            <select id="s9-mgr">
              <option value="" ${!u.manager_id ? 'selected' : ''}>— Không có quản lý —</option>
              ${managers.map((m) =>
                `<option value="${m.id}" ${u.manager_id === m.id ? 'selected' : ''}>${esc(m.full_name)} — ${esc(m.department)}</option>`).join('')}
            </select>
            <span class="field-hint">${u.manager_id
              ? 'Người duyệt đơn đăng ký khóa học của bạn. Đổi khi bạn chuyển nhóm.'
              : 'Chưa có quản lý — đơn của bạn do bộ phận L&amp;D duyệt.'}</span>
          </div>` : ''}

          <div class="field">
            <label>Quyền truy cập</label>
            <div class="flex-gap" style="gap:8px">
              <span class="role-pill role-${u.role}">${
                isALC ? 'ALC · Bộ phận L&amp;D' : isMgr ? 'Quản lý' : 'Nhân viên'}</span>
              ${isMgr ? (u.is_verified
                ? `<span class="tag tag-upcoming">${icon('checkCircle', { size: 12 })}Đã xác thực</span>`
                : `<span class="tag tag-full">${icon('alert', { size: 12 })}Chưa xác thực email</span>`) : ''}
            </div>
            <span class="field-hint">${isMgr
              ? 'Vai trò quản lý tự khai khi đăng ký, cần xác thực email mới duyệt được đơn'
              : 'Quyền do bộ phận L&amp;D cấp, không tự đổi được'}</span>
          </div>

          <button class="btn btn-primary" type="submit">${icon('check')}Lưu thông tin</button>
        </form>

        <form class="card" onsubmit="savePassword(event)">
          <h2 class="mb-4">${icon('lock')} Đổi mật khẩu</h2>
          <div class="field">
            <label for="pw-cur">Mật khẩu hiện tại <span class="req">*</span></label>
            <input id="pw-cur" type="password" autocomplete="current-password" required>
          </div>
          <div class="grid g2" style="gap:12px">
            <div class="field">
              <label for="pw-new">Mật khẩu mới <span class="req">*</span></label>
              <input id="pw-new" type="password" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự" required>
            </div>
            <div class="field">
              <label for="pw-new2">Nhập lại <span class="req">*</span></label>
              <input id="pw-new2" type="password" autocomplete="new-password" required>
            </div>
          </div>
          <button class="btn btn-dark" type="submit">${icon('shield')}Đổi mật khẩu</button>
        </form>
      </div>

      <aside class="flex-col" style="gap:16px">
        <div class="card card-tight card-flat">
          <span class="eyebrow">Quyền của bạn</span>
          <div class="mt-3 flex-col" style="gap:9px">
            ${(isALC ? [
              'Tạo, sửa, đóng và xóa hoạt động đào tạo',
              'Công khai hoặc ẩn khóa học khỏi nhân viên',
              'Xem chi tiết và người đăng ký của mọi hoạt động',
              'Duyệt đơn của nhân viên chưa có quản lý',
              'Xuất danh sách đăng ký ra CSV',
              'Lên kế hoạch đào tạo theo tháng',
            ] : isMgr ? [
              u.is_verified
                ? 'Duyệt / từ chối đơn đăng ký của nhân viên trong nhóm'
                : 'Duyệt đơn — cần xác thực email trước',
              'Xem đơn đã xử lý của nhóm',
              'Gỡ người không thuộc nhóm khỏi danh sách duyệt',
              'Tự đăng ký khóa học như nhân viên',
            ] : [
              'Xem danh sách hoạt động đào tạo đã công khai',
              'Đăng ký khóa sắp diễn ra, hủy khi còn chờ duyệt',
              'Xem lộ trình khóa học của riêng mình',
              'Nhận thông báo khi đơn được duyệt hoặc bị từ chối',
            ]).map((t) => `<div class="flex-gap" style="gap:8px;align-items:flex-start">
              <span style="color:var(--accent);flex-shrink:0;margin-top:2px">${icon('check', { size: 13 })}</span>
              <span class="tiny">${esc(t)}</span></div>`).join('')}
          </div>
        </div>

        <div class="card card-tight card-flat">
          <span class="eyebrow">Phiên làm việc</span>
          <p class="tiny muted mt-2">Phiên tự hết hạn sau 8 giờ không hoạt động.</p>
          <button class="btn btn-sm btn-danger btn-block mt-3" onclick="doLogout()">${icon('logout')}Đăng xuất</button>
        </div>
      </aside>
    </div>`;
};

async function saveProfile(ev) {
  ev.preventDefault();
  const body = {
    full_name: $('#s9-name').value,
    department: $('#s9-dept').value,
    job_role: $('#s9-job').value,
    role: 'alc',   // chủ ý gửi để chứng minh server BỎ QUA (ngoại lệ #15)
  };
  const mgrSel = $('#s9-mgr');
  if (mgrSel) body.manager_id = mgrSel.value || null;

  try {
    const d = await API.patch('/api/me', body);
    S.user = d.user;
    toast('Đã lưu thông tin', 'ok');
    render();
  } catch (e) {
    $('#s9-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
  }
}

/** Manager chưa xác thực bấm gửi lại link */
async function resendVerify(ev) {
  ev.preventDefault();
  try {
    const d = await API.post('/api/me/resend-verify', {});
    toast(d.message, 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

async function savePassword(ev) {
  ev.preventDefault();
  try {
    await API.post('/api/me/password', {
      current: $('#pw-cur').value,
      next: $('#pw-new').value,
      next2: $('#pw-new2').value,
    });
    toast('Đã đổi mật khẩu', 'ok');
    ev.target.reset();
    $('#s9-msg').innerHTML = '';
  } catch (e) {
    $('#s9-msg').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
    window.scrollTo(0, 0);
  }
}

// ---------------------------------------------------------------- export

Object.assign(window, {
  authTab, doLogin, doSignup, pickRegRole, loadManagerOptions,
  applyFilter, applyMyFilter, renderCalendar, toggleStatus, deleteActivity,
  renderTimeline, toggleSwitch, submitActivity,
  approveReg, openReject, sendReject, removeFromTeam,
  wishSection, submitWish, deleteWish, wishTag,
  openWishReply, pickWishStatus, sendWishReply,
  filterPeople, showDayList, saveProfile, savePassword, resendVerify,
  setOrgManager, verifyManager,
});
