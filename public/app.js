'use strict';
/**
 * App shell — state, router, API client, layout, thông báo
 * Vanilla JS, không framework.
 */

// ---------------------------------------------------------------- state

const S = {
  user: null,
  screen: 'S1',
  params: {},
  notifUnread: 0,
  notifOpen: false,
  history: [],          // ngăn xếp điều hướng cho nút Quay lại
  navCollapsed: localStorage.getItem('navCollapsed') === '1',
};

/** Thu gọn / mở lại sidebar — nhớ lựa chọn qua localStorage */
function toggleSidebar() {
  S.navCollapsed = !S.navCollapsed;
  localStorage.setItem('navCollapsed', S.navCollapsed ? '1' : '0');
  const app = document.querySelector('.app');
  if (app) app.classList.toggle('nav-collapsed', S.navCollapsed);
  const btn = document.querySelector('#nav-toggle');
  if (btn) {
    btn.innerHTML = icon(S.navCollapsed ? 'panelOpen' : 'panelClose');
    btn.title = S.navCollapsed ? 'Mở rộng menu' : 'Thu gọn menu';
  }
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------- api

async function api(method, url, body) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(url, opt);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || `Lỗi ${res.status}`);
  return data;
}

const API = {
  get:   (u) => api('GET', u),
  post:  (u, b) => api('POST', u, b || {}),
  put:   (u, b) => api('PUT', u, b),
  patch: (u, b) => api('PATCH', u, b),
  del:   (u) => api('DELETE', u),
};

// ---------------------------------------------------------------- format

const VN_DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const VN_MONTH = ['Tháng 1','Tháng 2','Tháng 3','Tháng 4','Tháng 5','Tháng 6',
                  'Tháng 7','Tháng 8','Tháng 9','Tháng 10','Tháng 11','Tháng 12'];

function fmtDate(iso) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}
function fmtTime(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
function fmtDT(iso) { return `${fmtDate(iso)} · ${fmtTime(iso)}`; }

function fmtRange(a, b) {
  const d1 = new Date(a), d2 = new Date(b);
  const same = d1.toDateString() === d2.toDateString();
  return same
    ? `${fmtDate(a)} · ${fmtTime(a)}–${fmtTime(b)}`
    : `${fmtDate(a)} → ${fmtDate(b)}`;
}

function relTime(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'vừa xong';
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ngày trước`;
  return fmtDate(iso);
}

function initials(name) {
  return esc(String(name || '?').trim().split(/\s+/).slice(-2)
    .map((w) => w[0]).join('').toUpperCase());
}

function dtLocalValue(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ---------------------------------------------------------------- toast

function toast(msg, kind = '') {
  $$('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ' toast-' + kind : '');
  const ic = kind === 'err' ? 'xCircle' : kind === 'ok' ? 'checkCircle' : 'info';
  el.innerHTML = icon(ic) + `<span>${esc(msg)}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

// ---------------------------------------------------------------- modal

function modal(title, bodyHtml, footHtml, opts = {}) {
  closeModal();
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.id = 'modal-bg';
  bg.innerHTML = `
    <div class="modal ${opts.lg ? 'modal-lg' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h2>${esc(title)}</h2>
        <button class="iconbtn" onclick="closeModal()" aria-label="Đóng">${icon('x')}</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
    </div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) closeModal(); });
  document.body.appendChild(bg);
  return bg;
}
function closeModal() { const m = $('#modal-bg'); if (m) m.remove(); }

function confirmDialog(message, onConfirm, opts = {}) {
  const confirmLabel = opts.confirmLabel || 'Xác nhận';
  const confirmClass = opts.confirmClass || 'btn-primary';
  modal(
    opts.title || 'Xác nhận',
    `<p style="margin:0">${esc(message)}</p>`,
    `<button class="btn btn-ghost" onclick="closeModal()">Hủy</button>
     <button class="btn ${confirmClass}" id="confirm-ok-btn">${confirmLabel}</button>`
  );
  $('#confirm-ok-btn').addEventListener('click', () => { closeModal(); onConfirm(); });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); if (S.notifOpen) { S.notifOpen = false; render(); } }
});

// ---------------------------------------------------------------- UI bits

function tagTime(state) {
  const t = TIME_STATES[state];
  if (!t) return '';
  return `<span class="tag tag-${state}"><span class="tag-dot"></span>${t.label}</span>`;
}

function chipCat(cat) {
  const c = CATEGORIES[cat];
  if (!c) return '';
  return `<span class="cat cat-${cat}">${icon(c.icon)}${esc(c.label)}</span>`;
}

function seatsMeter(a) {
  const left = a.seats_left ?? Math.max(0, a.capacity - (a.registered_count || 0));
  const pct = a.capacity ? Math.min(100, Math.round((a.registered_count || 0) / a.capacity * 100)) : 0;
  const cls = left === 0 ? 'done' : pct >= 80 ? 'hot' : '';
  return `<div class="seats">
    <div class="seats-txt">${left === 0 ? 'Hết chỗ' : `Còn ${left}/${a.capacity} chỗ`}</div>
    <div class="seats-bar"><div class="seats-fill ${cls}" style="width:${pct}%"></div></div>
  </div>`;
}

/** Nút đăng ký — GĐ2 thêm trạng thái chờ duyệt và bị từ chối */
function registerButton(a, size = '') {
  const cls = 'btn ' + (size ? 'btn-' + size + ' ' : '');

  if (a.my_registration) {
    const st = a.my_registration.status;
    if (st === 'pending')
      return `<button class="${cls}" disabled>${icon('hourglass')}Chờ phê duyệt</button>`;
    if (st === 'rejected')
      return `<button class="${cls}" disabled>${icon('xCircle')}Đã bị từ chối</button>`;
    return `<button class="${cls}" disabled>${icon('check')}Đã đăng ký</button>`;
  }
  if (a.time_state === 'finished')
    return `<button class="${cls}" disabled>Đã kết thúc</button>`;
  if (a.block_reason === 'ongoing' || a.time_state === 'ongoing')
    return `<button class="${cls}" disabled>Đang diễn ra</button>`;
  if (a.block_reason === 'closed')
    return `<button class="${cls}" disabled>Đã đóng đăng ký</button>`;
  if (a.block_reason === 'deadline')
    return `<button class="${cls}" disabled>Quá hạn đăng ký</button>`;
  if (a.block_reason === 'full')
    return `<button class="${cls}" disabled>Hết chỗ</button>`;
  const t = a.title.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `<button class="${cls}btn-primary" onclick="doRegister(${a.id},event,'${t}')">${icon('plus')}Đăng ký</button>`;
}

function activityCard(a, opts = {}) {
  return `<article class="act" onclick="go('S3',{id:${a.id}})">
    <div class="act-top">
      <div style="min-width:0">
        <div class="flex-gap wrap mb-2">${chipCat(a.category)}${tagStatus(a)}
          ${a.is_public === 0 ? '<span class="tag tag-closed">Chưa công khai</span>' : ''}</div>
        <h3 class="act-title">${esc(a.title)}</h3>
      </div>
    </div>
    <p class="act-desc">${esc(a.description)}</p>
    <div class="act-meta">
      <div class="act-row">${icon('clock')}<span>${fmtRange(a.start_at, a.end_at)}</span></div>
      ${a.instructor ? `<div class="act-row">${icon('teacher')}<span>${esc(a.instructor)}</span></div>` : ''}
      ${a.location ? `<div class="act-row">${icon('pin')}<span>${esc(a.location)}</span></div>` : ''}
    </div>
    <div class="act-foot">
      ${seatsMeter(a)}
      ${opts.noButton ? `<span class="small muted">Chi tiết ${icon('chevronR')}</span>` : registerButton(a, 'sm')}
    </div>
  </article>`;
}

function emptyState(iconName, title, sub) {
  return `<div class="empty">
    <div class="empty-ico">${icon(iconName)}</div>
    <h3 class="mb-2">${esc(title)}</h3>
    ${sub ? `<p class="small muted">${esc(sub)}</p>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- actions

async function doRegister(id, ev, actTitle) {
  if (ev) ev.stopPropagation();
  const name = actTitle || 'hoạt động này';
  confirmDialog(
    `Bạn muốn đăng ký tham gia khóa học "${name}"?`,
    async () => {
      try {
        await API.post(`/api/activities/${id}/register`);
        toast('Đã nhận đăng ký! Vui lòng chờ quản lý phê duyệt.', 'ok');
        await loadNotifCount();
        render();
      } catch (e) { toast(e.message, 'err'); }
    },
    { title: 'Xác nhận đăng ký', confirmLabel: 'Đăng ký', confirmClass: 'btn-primary' }
  );
}

/** Nhãn trạng thái dễ hiểu cho nhân viên — gộp trạng thái thời gian + đăng ký */
function statusLabel(a) {
  if (a.my_registration) {
    const st = a.my_registration.status;
    if (st === 'pending')
      return { text: 'Chờ phê duyệt', cls: 'reg-pending',  ico: 'hourglass' };
    if (st === 'rejected')
      return { text: 'Bị từ chối',    cls: 'reg-rejected', ico: 'xCircle' };
    if (a.time_state === 'finished')
      return { text: 'Đã hoàn thành', cls: 'reg-done',     ico: 'checkCircle' };
    if (a.time_state === 'ongoing')
      return { text: 'Đang học',      cls: 'reg-learning', ico: 'play' };
    return   { text: 'Đã đăng ký',   cls: 'reg-approved', ico: 'check' };
  }
  if (a.time_state === 'finished') return { text: 'Đã kết thúc',    cls: 'finished', ico: 'checkCircle' };
  if (a.time_state === 'ongoing')  return { text: 'Đang diễn ra',   cls: 'ongoing',  ico: 'play' };
  if (a.block_reason === 'full')     return { text: 'Hết chỗ',      cls: 'full',     ico: 'alert' };
  if (a.block_reason === 'deadline') return { text: 'Hết hạn ĐK',   cls: 'closed',   ico: 'hourglass' };
  if (a.block_reason === 'closed')   return { text: 'Đã đóng ĐK',   cls: 'closed',   ico: 'xCircle' };
  return { text: 'Đang mở đăng ký', cls: 'reg-open', ico: 'circle' };
}

function tagStatus(a) {
  const s = statusLabel(a);
  return `<span class="tag tag-${s.cls}">${icon(s.ico, { size: 11 })}${s.text}</span>`;
}

async function doCancel(id, ev, actTitle) {
  if (ev) ev.stopPropagation();
  const name = actTitle || 'hoạt động này';
  confirmDialog(
    `Bạn có chắc muốn hủy đăng ký khóa học "${name}"?`,
    async () => {
      try {
        await API.post(`/api/activities/${id}/cancel`);
        toast('Đã hủy đăng ký thành công');
        render();
      } catch (e) { toast(e.message, 'err'); }
    },
    { title: 'Hủy đăng ký', confirmLabel: 'Hủy đăng ký', confirmClass: 'btn-danger' }
  );
}

async function doLogout() {
  await API.post('/api/auth/logout');
  S.user = null; S.screen = 'S1'; S.notifOpen = false; S.history = [];
  render();
}

async function loadNotifCount() {
  if (!S.user) return;
  try {
    const d = await API.get('/api/notifications');
    S.notifUnread = d.unread;
  } catch {}
}

async function toggleNotif() {
  S.notifOpen = !S.notifOpen;
  if (S.notifOpen) {
    const panel = $('#notif-panel');
    if (panel) {
      panel.classList.remove('hidden');
      panel.innerHTML = `<div class="loading"><div class="spin"></div></div>`;
      const d = await API.get('/api/notifications');
      panel.innerHTML = renderNotifPanel(d);
    }
  } else {
    const panel = $('#notif-panel');
    if (panel) panel.classList.add('hidden');
  }
}

function renderNotifPanel(d) {
  const items = d.items.length
    ? d.items.map((n) => `
      <div class="notif-item ${n.is_read ? '' : 'unread'}"
           ${n.related_activity_id ? `onclick="go('S3',{id:${n.related_activity_id}});S.notifOpen=false"` : ''}>
        <div class="notif-ico">${icon('bell')}</div>
        <div style="min-width:0">
          <b class="small">${esc(n.title)}</b>
          <p class="tiny muted" style="margin:2px 0">${esc(n.content)}</p>
          <span class="tiny muted-2 mono">${relTime(n.created_at)}</span>
        </div>
      </div>`).join('')
    : `<div style="padding:32px 16px;text-align:center">
         <div class="empty-ico" style="margin:0 auto 10px">${icon('bell')}</div>
         <p class="small muted">Chưa có thông báo</p></div>`;

  return `<div class="notif-head">
      <b class="small">Thông báo${d.unread ? ` (${d.unread} mới)` : ''}</b>
      ${d.items.length ? `<button class="btn btn-sm btn-ghost" onclick="markAllRead()">Đánh dấu đã đọc</button>` : ''}
    </div>${items}`;
}

async function markAllRead() {
  await API.post('/api/notifications/read');
  S.notifUnread = 0;
  const d = await API.get('/api/notifications');
  const panel = $('#notif-panel');
  if (panel) panel.innerHTML = renderNotifPanel(d);
  $('#notif-badge')?.remove();
}

// ---------------------------------------------------------------- router

const ROLE_LABEL = {
  employee: 'Nhân viên',
  manager:  'Quản lý',
  alc:      'ALC · L&D',
};

const NAV = {
  employee: [
    { id: 'S1',  label: 'Dashboard',         icon: 'grid',     sid: 'S1' },
    { id: 'S2',  label: 'Hoạt động đào tạo', icon: 'list',     sid: 'S2' },
    { id: 'S4',  label: 'Đăng ký của tôi',   icon: 'bookmark', sid: 'S4' },
  ],
  // GĐ2: vai trò thứ 3 — quản lý trực tiếp
  manager: [
    { id: 'S1',  label: 'Dashboard',         icon: 'grid',        sid: 'S1' },
    { id: 'S8',  label: 'Duyệt đăng ký',     icon: 'checkCircle', sid: 'S8' },
    { id: 'S2',  label: 'Hoạt động đào tạo', icon: 'list',        sid: 'S2' },
    { id: 'S4',  label: 'Đăng ký của tôi',   icon: 'bookmark',    sid: 'S4' },
  ],
  alc: [
    { id: 'S1',  label: 'Dashboard',         icon: 'grid',        sid: 'S1' },
    { id: 'S2',  label: 'Quản lý hoạt động', icon: 'list',        sid: 'S2' },
    { id: 'S8',  label: 'Duyệt đăng ký',     icon: 'checkCircle', sid: 'S8' },
    { id: 'S10', label: 'Nhân sự & quản lý', icon: 'users',       sid: 'S10' },
    { id: 'S6',  label: 'Nguyện vọng',       icon: 'bookmark',    sid: 'S6' },
    { id: 'S5',  label: 'Tạo hoạt động',     icon: 'plus',        sid: 'S5' },
  ],
};

/**
 * Điều hướng. Mặc định đẩy màn hiện tại vào lịch sử để nút Quay lại
 * trở về đúng nơi vừa đến, không phải một màn cố định.
 */
function go(screen, params = {}, opts = {}) {
  if (!opts.replace && S.screen && !(S.screen === screen && JSON.stringify(S.params) === JSON.stringify(params))) {
    S.history.push({ screen: S.screen, params: S.params });
    if (S.history.length > 30) S.history.shift();
  }
  S.screen = screen;
  S.params = params;
  S.notifOpen = false;
  window.scrollTo(0, 0);
  render();
}

/** Quay lại màn trước đó; không có lịch sử thì về fallback */
function goBack(fallback = 'S1') {
  const prev = S.history.pop();
  if (prev) {
    S.screen = prev.screen;
    S.params = prev.params;
    S.notifOpen = false;
    window.scrollTo(0, 0);
    render();
  } else {
    go(fallback, {}, { replace: true });
  }
}

/** Nút Quay lại dùng chung — nhãn lấy theo màn trước đó */
function backButton(fallback = 'S1') {
  const prev = S.history[S.history.length - 1];
  const label = prev ? (SCREEN_TITLE[prev.screen] || 'Quay lại') : (SCREEN_TITLE[fallback] || 'Quay lại');
  return `<button class="btn btn-sm btn-ghost mb-4" onclick="goBack('${fallback}')">${icon('arrowLeft')}${esc(label)}</button>`;
}

const SCREEN_TITLE = {
  S1: 'Dashboard', S2: 'Hoạt động đào tạo', S3: 'Chi tiết hoạt động',
  S4: 'Đăng ký của tôi', S5: 'Tạo / sửa hoạt động',
  S6: 'Nguyện vọng đào tạo',
  S7: 'Chi tiết & người đăng ký',
  S8: 'Duyệt đăng ký',
  S9: 'Cài đặt tài khoản',
  S10: 'Nhân sự & quản lý',
};

// ---------------------------------------------------------------- layout

function logoHtml(small) {
  return `<a class="logo" href="#" onclick="go('S1');return false">
    <div class="logo-mark"><i></i><i></i><i></i><i></i></div>
    ${small ? '' : `<div class="logo-text"><b>ALC Academy</b><span>Training Portal</span></div>`}
  </a>`;
}

function layout(inner) {
  const nav = NAV[S.user.role] || [];
  const isALC = S.user.role === 'alc';

  return `<div class="app ${S.navCollapsed ? 'nav-collapsed' : ''}">
    <aside class="sidebar">
      <div class="sidebar-head">
        ${logoHtml()}
        <button class="sidebar-toggle" id="nav-toggle" onclick="toggleSidebar()"
          title="${S.navCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}"
          aria-label="Thu gọn menu" style="margin-left:auto">
          ${icon(S.navCollapsed ? 'panelOpen' : 'panelClose')}
        </button>
      </div>
      <nav class="nav">
        <div class="nav-label">Màn hình</div>
        ${nav.map((n) => `
          <button class="nav-item ${S.screen === n.id ? 'on' : ''}" onclick="go('${n.id}')"
            title="${esc(n.label)}">
            ${icon(n.icon)}<span>${n.label}</span><span class="sid">${n.sid}</span>
          </button>`).join('')}
        <div class="nav-label">Tài khoản</div>
        <button class="nav-item ${S.screen === 'S9' ? 'on' : ''}" onclick="go('S9')" title="Cài đặt">
          ${icon('settings')}<span>Cài đặt</span><span class="sid">S9</span>
        </button>
        <button class="nav-item" onclick="doLogout()" title="Đăng xuất">
          ${icon('logout')}<span>Đăng xuất</span>
        </button>
      </nav>
      <div class="sidebar-foot" style="margin-top:auto">
        <div class="card card-tight card-flat sidebar-user">
          <div class="flex-gap mb-2">
            <div class="avatar">${initials(S.user.full_name)}</div>
            <div style="min-width:0">
              <b class="small" style="display:block">${esc(S.user.full_name)}</b>
              <span class="tiny muted">${esc(S.user.department || '—')}</span>
            </div>
          </div>
          <span class="role-pill role-${S.user.role}">${ROLE_LABEL[S.user.role] || 'Nhân viên'}</span>
          ${S.user.role === 'manager' && !S.user.is_verified
            ? `<div class="tiny mt-2" style="color:var(--danger)">${icon('alert', { size: 11 })} Chưa xác thực email</div>`
            : ''}
        </div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <span class="topbar-title">${esc(SCREEN_TITLE[S.screen] || '')}</span>
        <span class="eyebrow mono">${S.screen}</span>
        <div class="topbar-spacer"></div>
        <div style="position:relative">
          <button class="iconbtn" onclick="toggleNotif()" aria-label="Thông báo">
            ${icon('bell')}
            ${S.notifUnread ? `<span class="badge-dot" id="notif-badge">${S.notifUnread}</span>` : ''}
          </button>
          <div class="notif-panel hidden" id="notif-panel"></div>
        </div>
        <button class="iconbtn" onclick="go('S9')" aria-label="Cài đặt tài khoản">${icon('settings')}</button>
        <button class="iconbtn" onclick="doLogout()" aria-label="Đăng xuất">${icon('logout')}</button>
      </header>
      <main class="content" id="screen">${inner}</main>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- render

const SCREENS = {};   // screens.js đăng ký vào đây

async function render() {
  const root = $('#root');

  if (!S.user) { root.innerHTML = SCREENS.S0(); SCREENS.S0_init?.(); return; }

  root.innerHTML = layout(`<div class="loading"><div class="spin"></div></div>`);

  const fn = SCREENS[S.screen];
  if (!fn) { $('#screen').innerHTML = emptyState('alert', 'Màn hình không tồn tại'); return; }

  try {
    const html = await fn(S.params);
    $('#screen').innerHTML = html;
    SCREENS[S.screen + '_init']?.(S.params);
  } catch (e) {
    $('#screen').innerHTML = `<div class="alert alert-err">${icon('alert')}<span>${esc(e.message)}</span></div>`;
  }
}

async function boot() {
  try {
    const d = await API.get('/api/me');
    S.user = d.user;
    await loadNotifCount();
  } catch { S.user = null; }
  render();
}

window.boot = boot; window.render = render; window.go = go; window.S = S;
window.goBack = goBack; window.backButton = backButton; window.toggleSidebar = toggleSidebar;
window.statusLabel = statusLabel; window.tagStatus = tagStatus;
window.ROLE_LABEL = ROLE_LABEL;
window.API = API; window.toast = toast; window.modal = modal; window.closeModal = closeModal;
window.doRegister = doRegister; window.doCancel = doCancel; window.doLogout = doLogout;
window.toggleNotif = toggleNotif; window.markAllRead = markAllRead;
window.SCREENS = SCREENS; window.esc = esc; window.$ = $; window.$$ = $$;
window.fmtDate = fmtDate; window.fmtTime = fmtTime; window.fmtDT = fmtDT; window.fmtRange = fmtRange;
window.relTime = relTime; window.initials = initials; window.dtLocalValue = dtLocalValue;
window.tagTime = tagTime; window.chipCat = chipCat; window.seatsMeter = seatsMeter;
window.registerButton = registerButton; window.activityCard = activityCard;
window.emptyState = emptyState; window.logoHtml = logoHtml;
window.VN_DOW = VN_DOW; window.VN_MONTH = VN_MONTH;
window.loadNotifCount = loadNotifCount;
