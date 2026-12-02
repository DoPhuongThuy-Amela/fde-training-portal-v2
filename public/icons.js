'use strict';
/**
 * Icon set — line-art nét mảnh + khối hình học phẳng
 * Dựng tay, không dùng thư viện ngoài. stroke-width 1.5, viewBox 24.
 */

const ICONS = {
  // điều hướng
  grid:      '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:      '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><rect x="3" y="4.5" width="3" height="3" rx=".5"/><rect x="3" y="10.5" width="3" height="3" rx=".5"/><rect x="3" y="16.5" width="3" height="3" rx=".5"/>',
  bookmark:  '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  calendar:  '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  plus:      '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  settings:  '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6 1.65 1.65 0 0 0 10 3.09V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  bell:      '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  logout:    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  user:      '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  users:     '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  lock:      '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',

  // thời gian / địa điểm
  clock:     '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  pin:       '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  hourglass: '<path d="M6 2h12M6 22h12M6 2v4l6 6 6-6V2M6 22v-4l6-6 6 6v4"/>',
  play:      '<circle cx="12" cy="12" r="9"/><polygon points="10 8.5 16 12 10 15.5"/>',
  check:     '<polyline points="20 6 9 17 4 12"/>',
  checkCircle:'<circle cx="12" cy="12" r="9"/><polyline points="16 10 11 15 8.5 12.5"/>',
  x:         '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  xCircle:   '<circle cx="12" cy="12" r="9"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
  alert:     '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  info:      '<circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="11"/><line x1="12" y1="8" x2="12.01" y2="8"/>',

  // hành động
  search:    '<circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/>',
  download:  '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  edit:      '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  trash:     '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  eye:       '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
  arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
  arrowRight:'<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  chevronL:  '<polyline points="15 18 9 12 15 6"/>',
  chevronR:  '<polyline points="9 18 15 12 9 6"/>',
  external:  '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',

  // danh mục — khối hình học phẳng
  frontend:  '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="2" y1="7" x2="22" y2="7"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/><circle cx="5" cy="5" r=".6" fill="currentColor"/><circle cx="7" cy="5" r=".6" fill="currentColor"/>',
  backend:   '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  devops:    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  ai:        '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M12 7V3"/><circle cx="12" cy="2.5" r="1.2"/><path d="M2 12h3M19 12h3"/><circle cx="9.2" cy="12.5" r="1.1" fill="currentColor"/><circle cx="14.8" cy="12.5" r="1.1" fill="currentColor"/><path d="M9.5 16h5"/>',
  teacher:   '<path d="M22 9 12 4 2 9l10 5 10-5z"/><path d="M6 11.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/><path d="M22 9v6"/>',
  softskills:'<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>',

  // khác
  book:      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  sparkle:   '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5 10.1 12 4.5 10l5.6-1.4z"/><path d="M19 17l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6z"/>',
  layers:    '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  chart:     '<line x1="3" y1="21" x2="21" y2="21"/><rect x="5" y="12" width="3.5" height="9"/><rect x="10.2" y="7" width="3.5" height="14"/><rect x="15.5" y="14" width="3.5" height="7"/>',
  route:     '<circle cx="5" cy="5" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M5 7.5v4a4 4 0 0 0 4 4h6a4 4 0 0 1 4 4"/>',
  seat:      '<path d="M4 18v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6"/><path d="M6 10V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4"/><line x1="2" y1="18" x2="22" y2="18"/><line x1="6" y1="18" x2="6" y2="21"/><line x1="18" y1="18" x2="18" y2="21"/>',
  shield:    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11.5 14.5 15.5 10"/>',
  mail:      '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="2.5 6 12 13 21.5 6"/>',
  building:  '<rect x="4" y="2" width="16" height="20" rx="1"/><line x1="9" y1="7" x2="9" y2="7"/><line x1="15" y1="7" x2="15" y2="7"/><line x1="9" y1="11" x2="9" y2="11"/><line x1="15" y1="11" x2="15" y2="11"/><path d="M10 22v-4h4v4"/>',
  userMinus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="22" y1="11" x2="16" y2="11"/>',
  userPlus:  '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>',
  panelClose:'<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9.5" y1="4" x2="9.5" y2="20"/><polyline points="16 10 13.5 12 16 14"/>',
  panelOpen: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9.5" y1="4" x2="9.5" y2="20"/><polyline points="13.5 10 16 12 13.5 14"/>',
  filter:    '<polygon points="22 3 2 3 10 12.5 10 19 14 21 14 12.5 22 3"/>',
  refresh:   '<polyline points="23 4 23 10 17 10"/><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10"/>',
};

/** Trả về SVG string. opts: {size, cls, fill} */
function icon(name, opts = {}) {
  const body = ICONS[name];
  if (!body) return '';
  const size = opts.size || 24;
  const cls = 'ico' + (opts.cls ? ' ' + opts.cls : '');
  const sw = opts.stroke || 1.9;   // nét dày hơn cho dễ nhìn
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" `
    + `fill="none" stroke="currentColor" stroke-width="${sw}" `
    + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const CATEGORIES = {
  frontend:   { label: 'Frontend',    icon: 'frontend',   desc: 'UI, framework, hiệu năng' },
  backend:    { label: 'Backend',     icon: 'backend',    desc: 'API, cơ sở dữ liệu, kiến trúc' },
  devops:     { label: 'DevOps',      icon: 'devops',     desc: 'CI/CD, hạ tầng, vận hành' },
  softskills: { label: 'Soft Skills', icon: 'softskills', desc: 'Giao tiếp, quản lý thời gian' },
  ai:         { label: 'AI Skill',    icon: 'ai',         desc: 'Ứng dụng AI vào công việc' },
  process:    { label: 'Quy trình',   icon: 'route',      desc: 'Quy trình, workflow, vận hành' },
  other:      { label: 'Khác',        icon: 'grid',       desc: 'Chủ đề khác' },
};

const FORMAT_LABELS = {
  'online':    'Online',
  'in-person': 'Trực tiếp',
  'hybrid':    'Kết hợp',
};

const TARGET_ROLE_LABELS = {
  bod: 'BOD', al: 'AL', pm: 'PM', developer: 'Developer', tester: 'Tester',
  brse: 'BrSE', comtor: 'Comtor', alc: 'ALC', hr: 'HR',
  marketing: 'Marketing', sale: 'Sale', account: 'Account',
};

/** Chức danh nhân viên */
const JOB_ROLES = {
  dev:      'Developer',
  tester:   'Tester / QA',
  brse:     'BrSE',
  pm:       'Project Manager',
  ba:       'Business Analyst',
  designer: 'Designer',
  devops:   'DevOps Engineer',
  other:    'Khác',
};

/** Bộ phận */
const DEPARTMENTS = [
  'Phòng Kỹ thuật', 'Phòng Sản phẩm', 'Phòng Kinh doanh',
  'Phòng Nhân sự', 'Phòng Marketing', 'Phòng Tài chính', 'Ban Giám đốc',
];

/** Giữ lại cho dữ liệu cũ — form tạo khóa không còn hỏi loại khóa nữa */
const TYPES = {
  internal:   { label: 'Đào tạo trong công ty', short: 'Nội bộ',      icon: 'building' },
  onboarding: { label: 'Đào tạo nhân viên mới', short: 'Nhân viên mới', icon: 'userPlus' },
};

const TIME_STATES = {
  ongoing:  { label: 'Đang diễn ra',  icon: 'play' },
  upcoming: { label: 'Sắp diễn ra',   icon: 'hourglass' },
  finished: { label: 'Đã kết thúc',   icon: 'checkCircle' },
};

window.ICONS = ICONS;
window.icon = icon;
window.CATEGORIES = CATEGORIES;
window.FORMAT_LABELS = FORMAT_LABELS;
window.TARGET_ROLE_LABELS = TARGET_ROLE_LABELS;
window.JOB_ROLES = JOB_ROLES;
window.DEPARTMENTS = DEPARTMENTS;
window.TYPES = TYPES;
window.TIME_STATES = TIME_STATES;
