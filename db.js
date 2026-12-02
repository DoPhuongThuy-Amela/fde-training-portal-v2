'use strict';
/**
 * Lớp dữ liệu — SQLite (node:sqlite, built-in từ Node 22+)
 *
 * users          — F0.1 F0.2 F0.4 F0.5 (+ job_role: chức danh nhân viên)
 * activities     — F2.1 F2.2 F2.6 F3.1 F3.2 (+ instructor, is_public)
 * registrations  — F1.3 F1.4 F1.5 (UNIQUE = cách implement DoD #3 ở tầng DB)
 * notifications  — F3.4 (in-app only; KHÔNG push/email)
 */

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');

// DB_PATH cho phép test chạy trên database riêng, không đụng dữ liệu thật
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

// Danh mục chuẩn — dùng chung cho server và client
const CATEGORY_KEYS = ['frontend', 'backend', 'devops', 'softskills', 'ai', 'process', 'other'];
const FORMAT_KEYS   = ['online', 'in-person', 'hybrid'];
const TARGET_ROLES  = ['bod', 'al', 'pm', 'developer', 'tester', 'brse', 'comtor', 'alc', 'hr', 'marketing', 'sale', 'account'];
const JOB_ROLES = ['dev', 'tester', 'brse', 'pm', 'ba', 'designer', 'devops', 'other'];
const REG_STATUS = ['pending', 'approved', 'rejected', 'cancelled'];
const TOKEN_TTL_DAYS = 7;        // link xác thực email hết hạn sau 7 ngày
const REMIND_BEFORE_DAYS = 2;    // nhắc manager trước hạn đăng ký 2 ngày
const DEPARTMENTS = [
  'Phòng Kỹ thuật', 'Phòng Sản phẩm', 'Phòng Kinh doanh',
  'Phòng Nhân sự', 'Phòng Marketing', 'Phòng Tài chính', 'Ban Giám đốc',
];

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  department    TEXT NOT NULL DEFAULT '',
  job_role      TEXT NOT NULL DEFAULT 'other',
  role          TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','alc')),
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  activity_type     TEXT NOT NULL CHECK (activity_type IN ('internal','onboarding')),
  category          TEXT NOT NULL,
  instructor        TEXT NOT NULL DEFAULT '',
  start_at          TEXT NOT NULL,
  end_at            TEXT NOT NULL,
  register_deadline TEXT NOT NULL,
  capacity          INTEGER NOT NULL CHECK (capacity > 0),
  location          TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  is_public         INTEGER NOT NULL DEFAULT 1,
  created_by        INTEGER NOT NULL REFERENCES users(id),
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registrations (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id   INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','cancelled')),
  registered_at TEXT NOT NULL,
  UNIQUE (activity_id, user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id),
  title               TEXT NOT NULL,
  content             TEXT NOT NULL DEFAULT '',
  is_read             INTEGER NOT NULL DEFAULT 0,
  related_activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wishes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  topic         TEXT NOT NULL,
  category      TEXT NOT NULL,
  reason        TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','noted','planned','declined','done')),
  reply         TEXT NOT NULL DEFAULT '',
  replied_by    INTEGER REFERENCES users(id),
  replied_at    TEXT,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wish_user ON wishes(user_id);
CREATE INDEX IF NOT EXISTS idx_reg_activity ON registrations(activity_id);
CREATE INDEX IF NOT EXISTS idx_reg_user     ON registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_notif_user   ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_act_start    ON activities(start_at);
`);

// ---------------------------------------------------------------- migration
// Chạy sau CREATE TABLE: bảng mới tự tạo, còn đổi cột/CHECK thì migration lo.
const { runMigrations } = require('./migrations');
const mig = runMigrations(db);
if (mig.applied.length) {
  console.log('[migration] đã áp dụng:');
  mig.applied.forEach((x) => console.log('  ' + x));
}

// ---------------------------------------------------------------- mật khẩu

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const check = crypto.scryptSync(plain, salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(check, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- seed

function iso(d) { return d.toISOString(); }

/** Lùi về ngày làm việc gần nhất — không có khóa vào T7/CN */
function weekday(d) {
  const x = new Date(d);
  if (x.getDay() === 6) x.setDate(x.getDate() + 2);   // T7 → T2
  if (x.getDay() === 0) x.setDate(x.getDate() + 1);   // CN → T2
  return x;
}

function daysFromNow(n, hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(hour, 0, 0, 0);
  return weekday(d);
}

function seed() {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (c > 0) return;

  const now = iso(new Date());
  const insUser = db.prepare(
    `INSERT INTO users (email, password_hash, full_name, department, job_role,
                        role, manager_id, is_verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const alcId = insUser.run('alc@company.vn', hashPassword('alc123456'),
    'Nguyễn Thị Lan', 'Phòng Nhân sự', 'other', 'alc', null, 1, now).lastInsertRowid;

  // ---- Hai quản lý: một đã xác thực, một chưa (để test được cả hai nhánh) ----
  const mgrTech = insUser.run('quan@company.vn', hashPassword('nv123456'),
    'Nguyễn Minh Quân', 'Phòng Kỹ thuật', 'pm', 'manager', null, 1, now).lastInsertRowid;

  const mgrBiz = insUser.run('thao@company.vn', hashPassword('nv123456'),
    'Lê Phương Thảo', 'Phòng Kinh doanh', 'pm', 'manager', null, 1, now).lastInsertRowid;

  // Manager CHƯA xác thực email — không hiện trong dropdown, không duyệt được
  const mgrUnverified = insUser.run('hung@company.vn', hashPassword('nv123456'),
    'Trần Quốc Hưng', 'Phòng Sản phẩm', 'pm', 'manager', null, 0, now).lastInsertRowid;

  const nvId = insUser.run('nv@company.vn', hashPassword('nv123456'),
    'Trần Văn Nam', 'Phòng Kỹ thuật', 'dev', 'employee', mgrTech, 1, now).lastInsertRowid;

  const others = [
    ['linh@company.vn', 'Phạm Thùy Linh', 'Phòng Kỹ thuật',   'tester',   mgrTech],
    ['duc@company.vn',  'Lê Minh Đức',    'Phòng Sản phẩm',   'pm',       mgrTech],
    ['hoa@company.vn',  'Vũ Thanh Hoa',   'Phòng Kinh doanh', 'ba',       mgrBiz],
    ['tuan@company.vn', 'Đỗ Anh Tuấn',    'Phòng Kỹ thuật',   'brse',     mgrTech],
    // mai@ KHÔNG có quản lý → đơn của bạn này do ALC duyệt (quyết định 2)
    ['mai@company.vn',  'Bùi Ngọc Mai',   'Phòng Marketing',  'designer', null],
  ].map(([email, name, dept, job, mgr]) =>
    insUser.run(email, hashPassword('nv123456'), name, dept, job,
                'employee', mgr, 1, now).lastInsertRowid
  );

  const insAct = db.prepare(
    `INSERT INTO activities
       (title, description, activity_type, category, instructor, start_at, end_at,
        register_deadline, capacity, location, status, is_public, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const acts = [
    ['React 19 và Server Components',
     'Kiến trúc mới của React 19: Server Components, Actions, use() hook. Có bài tập thực hành trên dự án mẫu của công ty.',
     'internal', 'frontend', 'Nguyễn Hoàng Long', -14, -13, -16, 25, 'Phòng họp A3'],

    ['Thiết kế hệ thống với PostgreSQL',
     'Chuẩn hóa schema, chỉ mục, phân tích truy vấn chậm, chiến lược migration không downtime.',
     'internal', 'backend', 'Trần Quốc Bảo', -3, 1, -5, 20, 'Phòng họp B1'],

    ['Giao tiếp hiệu quả trong nhóm kỹ thuật',
     'Kỹ năng trình bày vấn đề kỹ thuật cho người không chuyên, viết tài liệu rõ ràng, phản hồi mang tính xây dựng.',
     'internal', 'softskills', 'Lê Thị Hương', 0, 0, -2, 30, 'Hội trường tầng 5'],

    ['Ứng dụng AI vào quy trình phát triển',
     'Dùng AI hỗ trợ viết code, review, sinh test case. Giới hạn của công cụ và cách kiểm chứng kết quả.',
     'internal', 'ai', 'Phan Đức Minh', 3, 4, 1, 28, 'Hội trường tầng 5'],

    ['CI/CD với GitHub Actions',
     'Dựng pipeline từ đầu: test, build, deploy nhiều môi trường. Quản lý secrets và rollback an toàn.',
     'internal', 'devops', 'Hoàng Văn Thái', 4, 5, 2, 18, 'Phòng Lab tầng 3'],

    ['TypeScript nâng cao cho dự án lớn',
     'Generics, conditional types, module augmentation. Cách giữ type-safety khi codebase vượt 100k dòng.',
     'internal', 'frontend', 'Nguyễn Hoàng Long', 7, 8, 5, 22, 'Phòng họp A3'],

    ['Tổng quan kiến trúc hệ thống công ty',
     'Kiến trúc tổng thể, luồng dữ liệu giữa các service, quy ước code và quy trình review. Phù hợp cho người mới và người muốn hệ thống hóa lại.',
     'internal', 'backend', 'Trần Quốc Bảo', 10, 11, 8, 15, 'Phòng họp B2'],

    ['Quy trình làm việc và công cụ nội bộ',
     'Git flow của công ty, bảng công việc, quy trình release, kênh liên lạc nội bộ. Phù hợp cho người mới và người cần ôn lại.',
     'internal', 'softskills', 'Lê Thị Hương', 10, 10, 8, 15, 'Phòng họp B2'],

    ['Prompt engineering cho người làm sản phẩm',
     'Viết prompt hiệu quả, đánh giá đầu ra, ghép AI vào quy trình sẵn có mà không phá vỡ chất lượng.',
     'internal', 'ai', 'Phan Đức Minh', 12, 12, 9, 26, 'Phòng họp A1'],

    ['Design System và component library',
     'Xây dựng design system từ đầu: token màu, typography, component có thể tái dùng. Quy trình đồng bộ giữa design và code.',
     'internal', 'frontend', 'Bùi Ngọc Mai', 6, 6, 3, 5, 'Phòng họp A1'],

    ['Kubernetes cho người mới bắt đầu',
     'Pod, Service, Deployment, ConfigMap. Thực hành triển khai một service thật lên cluster staging.',
     'internal', 'devops', 'Hoàng Văn Thái', 14, 16, 11, 16, 'Phòng Lab tầng 3'],

    ['Tối ưu hiệu năng Frontend',
     'Core Web Vitals, code splitting, lazy loading, phân tích bundle. Đo trước — sửa — đo lại.',
     'internal', 'frontend', 'Nguyễn Hoàng Long', 18, 19, 15, 24, 'Phòng họp A1'],

    ['Quản lý thời gian và ưu tiên công việc',
     'Phân loại việc theo tác động, nói không đúng cách, giữ tiến độ khi có nhiều việc chen ngang.',
     'internal', 'softskills', 'Lê Thị Hương', 21, 21, 18, 35, 'Hội trường tầng 5'],

    ['Bảo mật ứng dụng web — OWASP Top 10',
     'Các lỗ hổng phổ biến và cách phòng: injection, broken auth, XSS, SSRF. Có phần thực hành tìm lỗi.',
     'internal', 'backend', 'Trần Quốc Bảo', 25, 26, 22, 20, 'Phòng họp B1'],

    ['Observability: log, metric, trace',
     'Dựng hệ thống quan sát cho microservices. Khi nào dùng log, khi nào dùng metric, khi nào cần trace.',
     'internal', 'devops', 'Hoàng Văn Thái', 28, 29, 25, 14, 'Phòng Lab tầng 3'],
  ];

  const actIds = acts.map(([t, d, type, cat, ins, s, e, dl, cap, loc]) => {
    const startAt = daysFromNow(s, 9);
    const endAt = daysFromNow(e, 17);
    if (endAt < startAt) endAt.setTime(startAt.getTime() + 8 * 36e5);
    const deadline = daysFromNow(dl, 23);
    const status = dl < -10 ? 'closed' : 'open';
    return insAct.run(t, d, type, cat, ins, iso(startAt), iso(endAt), iso(deadline),
      cap, loc, status, 1, alcId, now).lastInsertRowid;
  });

  const insReg = db.prepare(
    `INSERT INTO registrations (activity_id, user_id, status, registered_at) VALUES (?, ?, ?, ?)`
  );
  // Tra id theo tên khóa — bền hơn index khi thêm/bớt khóa trong mảng acts
  const byTitle = (kw) => actIds[acts.findIndex(([t]) => t.includes(kw))];
  const FULL = byTitle('Design System');   // capacity 5 → cho đầy để minh họa Hết chỗ

  const regs = [
    [byTitle('React 19'), nvId], [byTitle('PostgreSQL'), nvId],
    [byTitle('Giao tiếp'), nvId], [byTitle('CI/CD'), nvId],
    [byTitle('TypeScript'), nvId], [byTitle('Kubernetes'), nvId],

    [byTitle('PostgreSQL'), others[0]], [byTitle('PostgreSQL'), others[1]], [byTitle('PostgreSQL'), others[3]],
    [byTitle('Giao tiếp'), others[0]], [byTitle('Giao tiếp'), others[2]], [byTitle('Giao tiếp'), others[4]],
    [byTitle('Ứng dụng AI'), others[0]], [byTitle('Ứng dụng AI'), others[1]],
    [byTitle('CI/CD'), others[1]], [byTitle('CI/CD'), others[3]],
    [byTitle('TypeScript'), others[0]],
    [byTitle('Tổng quan kiến trúc'), others[2]], [byTitle('Tổng quan kiến trúc'), others[4]],
    [byTitle('Prompt engineering'), others[2]],
    [byTitle('Tối ưu hiệu năng'), others[1]],

    // 5 người cho đủ 5 chỗ → khóa sắp diễn ra nhưng đã hết chỗ
    [FULL, others[0]], [FULL, others[1]], [FULL, others[2]],
    [FULL, others[3]], [FULL, others[4]],
  ];
  // Dữ liệu cũ coi như đã được duyệt — để test regression GĐ1 không vỡ
  for (const [aid, uid] of regs) {
    const when = iso(daysFromNow(-Math.floor(Math.random() * 10) - 1, 14));
    try { insReg.run(aid, uid, 'approved', when); } catch {}
  }

  // ---- Đơn CHỜ DUYỆT để test luồng GĐ2 ----
  // Mỗi trạng thái có sẵn vài bản ghi, không phải tự tạo khi test.
  const pendingRegs = [
    [byTitle('Kubernetes'), others[0]],      // Linh → quan@ duyệt
    [byTitle('Kubernetes'), others[3]],      // Tuấn → quan@ duyệt
    [byTitle('Bảo mật'), others[2]],         // Hoa  → thao@ duyệt
    [byTitle('Bảo mật'), others[4]],         // Mai  → không có manager → ALC duyệt
    [byTitle('Observability'), nvId],        // Nam  → quan@ duyệt
  ];
  const insPending = db.prepare(
    `INSERT INTO registrations (activity_id, user_id, status, registered_at)
     VALUES (?, ?, 'pending', ?)`
  );
  for (const [aid, uid] of pendingRegs) {
    try { insPending.run(aid, uid, iso(daysFromNow(-1, 10))); } catch {}
  }

  // Một đơn đã bị từ chối — để test "không cho đăng ký lại" (quyết định 4)
  try {
    db.prepare(
      `INSERT INTO registrations (activity_id, user_id, status, reject_reason,
                                  reviewed_by, reviewed_at, registered_at)
       VALUES (?, ?, 'rejected', ?, ?, ?, ?)`
    ).run(byTitle('Quản lý thời gian'), others[1],
          'Trùng lịch dự án tháng này', mgrTech,
          iso(daysFromNow(-1, 15)), iso(daysFromNow(-3, 10)));
  } catch {}

  const insNotif = db.prepare(
    `INSERT INTO notifications (user_id, title, content, is_read, related_activity_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insNotif.run(nvId, 'Đăng ký thành công',
    'Bạn đã đăng ký "CI/CD với GitHub Actions". Hẹn gặp tại Phòng Lab tầng 3.',
    0, byTitle('CI/CD'), iso(daysFromNow(-1, 14)));
  insNotif.run(nvId, 'Hoạt động sắp bắt đầu',
    '"Giao tiếp hiệu quả trong nhóm kỹ thuật" bắt đầu hôm nay tại Hội trường tầng 5.',
    0, byTitle('Giao tiếp'), iso(daysFromNow(0, 7)));
  insNotif.run(alcId, 'Có đăng ký mới',
    'Phạm Thùy Linh vừa đăng ký "Thiết kế hệ thống với PostgreSQL".',
    0, byTitle('PostgreSQL'), iso(daysFromNow(-1, 10)));
  insNotif.run(alcId, 'Hoạt động sắp hết chỗ',
    '"Observability: log, metric, trace" chỉ còn ít chỗ trống.',
    1, byTitle('Observability'), iso(daysFromNow(-2, 15)));
  insNotif.run(alcId, 'Hoạt động đã hết chỗ',
    '"Design System và component library" đã kín 5/5 chỗ.',
    0, FULL, iso(daysFromNow(-1, 16)));
}

seed();

module.exports = {
  db, hashPassword, verifyPassword,
  CATEGORY_KEYS, FORMAT_KEYS, TARGET_ROLES,
  JOB_ROLES, DEPARTMENTS, REG_STATUS,
  TOKEN_TTL_DAYS, REMIND_BEFORE_DAYS,
};
