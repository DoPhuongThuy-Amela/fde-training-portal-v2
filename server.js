'use strict';
/**
 * FDE Training Portal — server
 * Zero dependency: chỉ dùng Node built-ins (node:http, node:sqlite, node:crypto)
 *
 * Nguyên tắc phân quyền (tài liệu v2, mục J):
 *   - Kiểm role ở SERVER trên từng route, không chỉ ẩn menu ở UI.
 *   - Không tin user_id từ client — luôn lấy từ session (DoD #5).
 *   - Mọi điều kiện đăng ký kiểm 2 lớp: UI ẩn nút + server kiểm lại (DoD #3).
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  db, hashPassword, verifyPassword,
  CATEGORY_KEYS, FORMAT_KEYS, TARGET_ROLES,
  JOB_ROLES, DEPARTMENTS,
  TOKEN_TTL_DAYS, REMIND_BEFORE_DAYS,
} = require('./db');
const { sendEmail, verifyManagerMail } = require('./mailer');
const scheduler = require('./scheduler');

/**
 * Trạng thái đang giữ chỗ — dùng cho mọi phép đếm số chỗ.
 * GĐ2: đơn chờ duyệt CŨNG giữ chỗ, tránh duyệt xong mới biết thừa người.
 */
const HOLDING = "('pending','approved')";

const PORT = process.env.PORT || 4321;
const COMPANY_DOMAIN = 'company.vn';   // F0.4 — tài liệu v2 mục I-#3
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------------------------------------------------------------- session

const sessions = new Map();   // sid -> { userId, createdAt }
const SESSION_TTL = 1000 * 60 * 60 * 8;

function createSession(userId) {
  const sid = crypto.randomBytes(32).toString('hex');
  sessions.set(sid, { userId, createdAt: Date.now() });
  return sid;
}

function getSessionUser(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)sid=([a-f0-9]+)/);
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (Date.now() - s.createdAt > SESSION_TTL) {
    sessions.delete(m[1]);
    return null;
  }
  return db.prepare(
    `SELECT id, email, full_name, department, job_role, role,
            manager_id, is_verified
       FROM users WHERE id = ?`
  ).get(s.userId) || null;
}

function destroySession(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/(?:^|;\s*)sid=([a-f0-9]+)/);
  if (m) sessions.delete(m[1]);
}

// ---------------------------------------------------------------- helpers

function json(res, code, body) {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6) { req.destroy(); reject(new Error('Body quá lớn')); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('JSON không hợp lệ')); }
    });
    req.on('error', reject);
  });
}

/** F3.3 — trạng thái theo thời gian là GIÁ TRỊ TÍNH TOÁN, không lưu DB */
function timeState(a, now = new Date()) {
  const s = new Date(a.start_at);
  const e = new Date(a.end_at);
  if (now < s) return 'upcoming';
  if (now > e) return 'finished';
  return 'ongoing';
}

function canRegister(a, now = new Date()) {
  if (a.status === 'closed')                   return { ok: false, reason: 'closed' };
  // Hoạt động đang diễn ra chỉ xem, không nhận đăng ký mới
  if (timeState(a, now) === 'ongoing')         return { ok: false, reason: 'ongoing' };
  if (now > new Date(a.register_deadline))     return { ok: false, reason: 'deadline' };
  if (a.registered_count >= a.capacity)        return { ok: false, reason: 'full' };
  return { ok: true };
}

const ACT_SELECT = `
  SELECT a.*,
         (SELECT COUNT(*) FROM registrations r
           WHERE r.activity_id = a.id AND r.status IN ${HOLDING}) AS registered_count,
         u.full_name AS created_by_name
    FROM activities a
    JOIN users u ON u.id = a.created_by
`;

function decorate(a, userId) {
  const st = timeState(a);
  // Lấy cả đơn bị từ chối — NV cần thấy lý do, và không được đăng ký lại
  const myReg = userId ? db.prepare(
    `SELECT id, status, reject_reason, auto_rejected, reviewed_at, registered_at
       FROM registrations
      WHERE activity_id = ? AND user_id = ?
        AND status IN ('pending','approved','rejected')`
  ).get(a.id, userId) : null;

  return {
    ...a,
    seats_left: Math.max(0, a.capacity - a.registered_count),
    time_state: st,
    can_register: canRegister(a).ok && !myReg && st !== 'finished',
    block_reason: myReg ? myReg.status : (canRegister(a).reason || null),
    my_registration: myReg || null,
  };
}

function notify(userId, title, content, activityId = null) {
  db.prepare(
    `INSERT INTO notifications (user_id, title, content, is_read, related_activity_id, created_at)
     VALUES (?, ?, ?, 0, ?, ?)`
  ).run(userId, title, content, activityId, new Date().toISOString());
}

/** Ngày giờ dạng dd/mm hh:mm cho nội dung thông báo */
function fmtDeadline(iso) {
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------------------------------------------------------------- guards

function requireAuth(req, res) {
  const u = getSessionUser(req);
  if (!u) { json(res, 401, { error: 'Chưa đăng nhập' }); return null; }
  return u;
}

/** F0.6 — chặn truy cập chéo role ở SERVER, không chỉ ẩn menu */
function requireALC(req, res) {
  const u = requireAuth(req, res);
  if (!u) return null;
  if (u.role !== 'alc') {
    json(res, 403, { error: 'Chỉ bộ phận L&D (ALC) được thao tác chức năng này' });
    return null;
  }
  return u;
}

// ---------------------------------------------------------------- routes

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

// ---- S0: đăng nhập / đăng ký ----

route('POST', /^\/api\/auth\/register$/, async (req, res) => {
  const b = await readBody(req);
  const email = String(b.email || '').trim().toLowerCase();
  const name = String(b.full_name || '').trim();
  const dept = String(b.department || '').trim();
  const pw = String(b.password || '');

  if (!name)                 return json(res, 400, { error: 'Vui lòng nhập họ tên' });
  if (!email)                return json(res, 400, { error: 'Vui lòng nhập email' });
  if (!email.endsWith('@' + COMPANY_DOMAIN))
    return json(res, 400, { error: `Chỉ nhận email tên miền @${COMPANY_DOMAIN}` });
  if (pw.length < 6)         return json(res, 400, { error: 'Mật khẩu tối thiểu 6 ký tự' });
  if (pw !== b.password2)    return json(res, 400, { error: 'Mật khẩu nhập lại không khớp' });

  const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (dup) return json(res, 409, { error: 'Email này đã có tài khoản' });

  const job = JOB_ROLES.includes(String(b.job_role)) ? String(b.job_role) : 'other';

  /**
   * Quyết định 1 — người đăng ký TỰ KHAI mình là quản lý hay nhân viên.
   * X4 vẫn giữ: client chỉ chọn được 'employee' hoặc 'manager'.
   * Không bao giờ đọc b.role thẳng vào DB, nên không ai tự cấp 'alc'.
   */
  const wantsManager = b.is_manager === true || b.is_manager === 'true';
  const role = wantsManager ? 'manager' : 'employee';

  // Nhân viên chọn quản lý của mình từ danh sách manager ĐÃ xác thực.
  // Không chọn (hoặc chọn người không hợp lệ) → để trống, ALC duyệt thay (quyết định 2).
  let managerId = null;
  if (!wantsManager && b.manager_id) {
    const m = db.prepare(
      `SELECT id FROM users WHERE id = ? AND role = 'manager' AND is_verified = 1`
    ).get(Number(b.manager_id));
    if (!m) return json(res, 400, { error: 'Quản lý được chọn không hợp lệ' });
    managerId = m.id;
  }

  /**
   * Quản lý phải xác thực email mới duyệt được đơn. Nhân viên không cần —
   * quyền của họ không ảnh hưởng tới ai khác.
   */
  const isVerified = wantsManager ? 0 : 1;

  const info = db.prepare(
    `INSERT INTO users (email, password_hash, full_name, department, job_role,
                        role, manager_id, is_verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(email, hashPassword(pw), name, dept, job, role, managerId, isVerified,
        new Date().toISOString());

  const userId = Number(info.lastInsertRowid);
  let mailSent = false;

  if (wantsManager) {
    const token = issueVerifyToken(userId);
    const r = await sendEmail(verifyManagerMail({ email, full_name: name }, token));
    mailSent = r.ok;
    db.prepare(
      `INSERT INTO notifications (user_id, title, content, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(userId, 'Cần xác thực vai trò quản lý',
      `Link xác thực đã gửi tới ${email}. Xác thực xong bạn mới duyệt được đơn `
      + 'đăng ký của nhân viên trong nhóm.', new Date().toISOString());
  }

  const sid = createSession(userId);
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; Path=/; SameSite=Lax`);
  json(res, 201, {
    ok: true,
    user: { id: userId, email, full_name: name, department: dept, job_role: job,
            role, manager_id: managerId, is_verified: isVerified },
    needs_verify: wantsManager,
    mail_sent: mailSent,
    message: wantsManager
      ? `Đăng ký thành công! Link xác thực vai trò quản lý đã gửi tới ${email}.`
      : 'Đăng ký thành công!',
  });
});

/**
 * Danh sách quản lý để nhân viên tự chọn khi đăng ký.
 * Công khai (chưa đăng nhập cũng gọi được) nên CHỈ trả 3 trường hiển thị —
 * không email, không gì khác, tránh làm lộ danh bạ công ty.
 */
route('GET', /^\/api\/managers$/, async (req, res) => {
  const rows = db.prepare(
    `SELECT id, full_name, department FROM users
      WHERE role = 'manager' AND is_verified = 1
      ORDER BY department, full_name`
  ).all();
  json(res, 200, { items: rows });
});

// ---- xác thực email vai trò quản lý (quyết định 1) ----

function issueVerifyToken(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const exp = new Date(now.getTime() + TOKEN_TTL_DAYS * 864e5);
  // Hủy token cũ chưa dùng — mỗi lần gửi lại chỉ còn 1 link sống
  db.prepare(
    `UPDATE verify_tokens SET used_at = ?
      WHERE user_id = ? AND purpose = 'manager_role' AND used_at IS NULL`
  ).run(now.toISOString(), userId);
  db.prepare(
    `INSERT INTO verify_tokens (token, user_id, purpose, expires_at, created_at)
     VALUES (?, ?, 'manager_role', ?, ?)`
  ).run(token, userId, exp.toISOString(), now.toISOString());
  return token;
}

/**
 * Link trong email trỏ vào đây. Người dùng bấm từ hộp thư nên trả HTML,
 * không trả JSON — và chuyển về trang chủ sau 3 giây.
 */
route('GET', /^\/api\/verify$/, async (req, res) => {
  const token = new URL(req.url, 'http://x').searchParams.get('token') || '';
  const page = (ok, title, body) => {
    res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="vi"><head><meta charset="utf-8">
<title>${title}</title><style>
body{font-family:-apple-system,"Segoe UI",system-ui,sans-serif;background:#FDF8E7;
  display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;color:#111}
.card{background:#fff;border:2px solid #111;border-radius:14px;padding:36px 40px;
  max-width:460px;box-shadow:5px 5px 0 #111}
h1{font-size:20px;margin:0 0 10px}p{margin:0 0 6px;line-height:1.6;color:#333}
a{color:#1B4D2E;font-weight:600}.ok{color:#1B4D2E}.bad{color:#B42318}
</style></head><body><div class="card">
<h1 class="${ok ? 'ok' : 'bad'}">${title}</h1>${body}
<p style="margin-top:14px"><a href="/">Về trang ALC Academy</a></p>
</div>${ok ? '<script>setTimeout(()=>location.href="/",3000)</script>' : ''}</body></html>`);
  };

  if (!/^[a-f0-9]{64}$/.test(token))
    return page(false, 'Link không hợp lệ', '<p>Link xác thực sai định dạng.</p>');

  const row = db.prepare(
    `SELECT t.*, u.email, u.full_name, u.role, u.is_verified
       FROM verify_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token = ?`
  ).get(token);

  if (!row)
    return page(false, 'Link không tồn tại', '<p>Link này không có trong hệ thống.</p>');
  if (row.used_at)
    return page(false, 'Link đã dùng rồi',
      '<p>Link xác thực chỉ dùng được một lần. Nếu cần, hãy vào Cài đặt để gửi lại.</p>');
  if (new Date(row.expires_at) < new Date())
    return page(false, 'Link đã hết hạn',
      `<p>Link chỉ có hiệu lực ${TOKEN_TTL_DAYS} ngày. Đăng nhập rồi vào Cài đặt để gửi lại link mới.</p>`);

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE verify_tokens SET used_at = ? WHERE token = ?').run(now, token);
    db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(row.user_id);
    db.prepare(
      `INSERT INTO notifications (user_id, title, content, is_read, created_at)
       VALUES (?, ?, ?, 0, ?)`
    ).run(row.user_id, 'Đã xác thực vai trò quản lý',
      'Bạn có thể duyệt đơn đăng ký khóa học của nhân viên trong nhóm.', now);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return page(false, 'Lỗi hệ thống', `<p>${e.message}</p>`);
  }

  page(true, 'Xác thực thành công',
    `<p>Chào ${row.full_name}, vai trò quản lý của bạn đã được xác thực.</p>`
    + '<p>Bây giờ bạn duyệt được đơn đăng ký của nhân viên trong nhóm.</p>');
});

/** Gửi lại link xác thực — cho manager chưa xác thực, tối đa 1 lần / 2 phút */
const resendAt = new Map();

route('POST', /^\/api\/me\/resend-verify$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  if (u.role !== 'manager')
    return json(res, 400, { error: 'Chỉ tài khoản quản lý cần xác thực email' });
  if (u.is_verified)
    return json(res, 400, { error: 'Tài khoản của bạn đã được xác thực' });

  const last = resendAt.get(u.id) || 0;
  const wait = 2 * 60 * 1000;
  if (Date.now() - last < wait) {
    const left = Math.ceil((wait - (Date.now() - last)) / 1000);
    return json(res, 429, { error: `Vui lòng chờ ${left} giây rồi gửi lại` });
  }
  resendAt.set(u.id, Date.now());

  const token = issueVerifyToken(u.id);
  const r = await sendEmail(verifyManagerMail(u, token));
  json(res, 200, {
    ok: true, mail_sent: r.ok,
    message: `Đã gửi link xác thực tới ${u.email}. Link có hiệu lực ${TOKEN_TTL_DAYS} ngày.`,
  });
});

/** ALC xác thực tay — khi manager không nhận được mail (quyết định 1, đường dự phòng) */
route('POST', /^\/api\/users\/(\d+)\/verify$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const id = Number(m[1]);
  const target = db.prepare('SELECT id, full_name, role, is_verified FROM users WHERE id = ?').get(id);

  if (!target)            return json(res, 404, { error: 'Không tìm thấy người dùng' });
  if (target.role !== 'manager')
    return json(res, 400, { error: 'Chỉ xác thực được tài khoản vai trò quản lý' });
  if (target.is_verified) return json(res, 409, { error: 'Tài khoản này đã được xác thực' });

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(id);
  db.prepare(
    `UPDATE verify_tokens SET used_at = ?
      WHERE user_id = ? AND purpose = 'manager_role' AND used_at IS NULL`
  ).run(now, id);
  db.prepare(
    `INSERT INTO notifications (user_id, title, content, is_read, created_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(id, 'Đã xác thực vai trò quản lý',
    `Bộ phận L&D đã xác thực tài khoản của bạn. Bạn có thể duyệt đơn đăng ký `
    + 'của nhân viên trong nhóm.', now);

  json(res, 200, { ok: true, message: `Đã xác thực ${target.full_name}` });
});

route('POST', /^\/api\/auth\/login$/, async (req, res) => {
  const b = await readBody(req);
  const email = String(b.email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  if (!row || !verifyPassword(String(b.password || ''), row.password_hash))
    return json(res, 401, { error: 'Email hoặc mật khẩu không đúng' });

  const sid = createSession(row.id);
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; Path=/; SameSite=Lax`);
  json(res, 200, {
    ok: true,
    user: { id: row.id, email: row.email, full_name: row.full_name,
            department: row.department, job_role: row.job_role, role: row.role,
            manager_id: row.manager_id, is_verified: row.is_verified },
  });
});

route('POST', /^\/api\/auth\/logout$/, async (req, res) => {
  destroySession(req);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0');
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/me$/, async (req, res) => {
  const u = getSessionUser(req);
  if (!u) return json(res, 401, { error: 'Chưa đăng nhập' });
  json(res, 200, { user: u });
});

// ---- S9: cài đặt tài khoản ----

route('PATCH', /^\/api\/me$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  const b = await readBody(req);
  const name = String(b.full_name ?? u.full_name).trim();
  const dept = String(b.department ?? u.department).trim();
  const job = JOB_ROLES.includes(String(b.job_role)) ? String(b.job_role) : u.job_role;
  if (!name) return json(res, 400, { error: 'Họ tên không được để trống' });

  // BUG-THUY-05 — manager_id chỉ được thay đổi bởi ALC qua endpoint riêng; bỏ qua field này nếu client gửi lên.
  const managerId = u.manager_id;

  // Ngoại lệ #15 — BỎ QUA b.role. Email cũng không cho đổi.
  db.prepare(
    'UPDATE users SET full_name = ?, department = ?, job_role = ?, manager_id = ? WHERE id = ?'
  ).run(name, dept, job, managerId, u.id);
  json(res, 200, { ok: true, user: { ...u, full_name: name, department: dept,
    job_role: job, manager_id: managerId } });
});

route('POST', /^\/api\/me\/password$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  const b = await readBody(req);
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id);

  if (!verifyPassword(String(b.current || ''), row.password_hash))
    return json(res, 400, { error: 'Mật khẩu hiện tại không đúng' });
  if (String(b.next || '').length < 6)
    return json(res, 400, { error: 'Mật khẩu mới tối thiểu 6 ký tự' });
  if (b.next !== b.next2)
    return json(res, 400, { error: 'Mật khẩu nhập lại không khớp' });

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(String(b.next)), u.id);
  json(res, 200, { ok: true });
});

// ---- hằng số dùng chung ----

route('GET', /^\/api\/meta$/, async (req, res) => {
  json(res, 200, { departments: DEPARTMENTS, job_roles: JOB_ROLES, categories: CATEGORY_KEYS });
});

// ---- S1: dashboard ----

route('GET', /^\/api\/dashboard$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  const all = db.prepare(ACT_SELECT + ' ORDER BY a.start_at').all()
    .map((a) => decorate(a, u.id));

  const sevenDaysAgo = new Date(Date.now() - 7 * 864e5).toISOString();

  // NV và manager đều là người học — manager thêm số đơn chờ mình duyệt
  if (u.role === 'employee' || u.role === 'manager') {
    const visible = all.filter((a) => a.is_public || a.my_registration);
    const mine = visible.filter((a) => a.my_registration);
    const approved = mine.filter((a) => a.my_registration.status === 'approved');

    const payload = {
      role: u.role,
      ongoing:  approved.filter((a) => a.time_state === 'ongoing'),
      upcoming: visible.filter((a) => a.time_state === 'upcoming' && a.can_register).slice(0, 6),
      stats: {
        my_pending:  mine.filter((a) => a.my_registration.status === 'pending').length,
        my_approved: approved.filter((a) => a.time_state !== 'finished').length,
        my_ongoing:  approved.filter((a) => a.time_state === 'ongoing').length,
        my_finished: approved.filter((a) => a.time_state === 'finished').length,
      },
    };

    if (u.role === 'manager' && u.is_verified) {
      payload.pending_approvals = db.prepare(`
        SELECT COUNT(*) AS c FROM registrations r
          JOIN users e ON e.id = r.user_id
         WHERE r.status = 'pending' AND e.manager_id = ?`).get(u.id).c;
    }
    return json(res, 200, payload);
  }

  // ALC — chỉ đếm đơn giản, KHÔNG thống kê tổng hợp (brief loại trừ "báo cáo")
  const newRegs = db.prepare(`
    SELECT r.registered_at, u.full_name, u.department, a.title, a.id AS activity_id
      FROM registrations r
      JOIN users u ON u.id = r.user_id
      JOIN activities a ON a.id = r.activity_id
     WHERE r.status IN ('pending','approved') AND r.registered_at >= ?
     ORDER BY r.registered_at DESC LIMIT 8
  `).all(sevenDaysAgo);

  json(res, 200, {
    role: 'alc',
    ongoing:  all.filter((a) => a.time_state === 'ongoing'),
    upcoming: all.filter((a) => a.time_state === 'upcoming').slice(0, 4),
    whats_new: newRegs,
    pending_approvals: db.prepare(`
      SELECT COUNT(*) AS c FROM registrations r
        JOIN users e ON e.id = r.user_id
       WHERE r.status = 'pending' AND e.manager_id IS NULL`).get().c,
    stats: {
      total_activities: all.length,
      open_activities: all.filter((a) => a.status === 'open' && a.time_state !== 'finished').length,
      total_registrations: db.prepare(
        `SELECT COUNT(*) AS c FROM registrations WHERE status IN ('pending','approved')`).get().c,
      nearly_full: all.filter((a) =>
        a.time_state !== 'finished' && a.status !== 'closed' && a.capacity > 0 &&
        a.registered_count / a.capacity >= 0.8).length,
    },
  });
});

// ---- S2: danh sách hoạt động (cả 2 role, nội dung khác nhau) ----

route('GET', /^\/api\/activities$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  const url = new URL(req.url, 'http://x');
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const cat = url.searchParams.get('category') || '';
  const type = url.searchParams.get('type') || '';
  const state = url.searchParams.get('state') || '';
  const showFinished = url.searchParams.get('finished') === '1';

  let list = db.prepare(ACT_SELECT + ' ORDER BY a.start_at').all()
    .map((a) => decorate(a, u.id));

  // NV: chỉ thấy khóa đã công khai (hoặc khóa mình đã đăng ký)
  if (u.role === 'employee' || u.role === 'manager')
    list = list.filter((a) => a.is_public || a.my_registration);

  // NV: ẩn hoạt động đã kết thúc theo mặc định (tài liệu v2, S2)
  if ((u.role === 'employee' || u.role === 'manager') && !showFinished && !state)
    list = list.filter((a) => a.time_state !== 'finished');

  if (q)     list = list.filter((a) => (a.title + ' ' + a.description).toLowerCase().includes(q));
  if (cat)   list = list.filter((a) => a.category === cat);
  if (type)  list = list.filter((a) => a.activity_type === type);
  if (state) list = list.filter((a) => a.time_state === state);

  json(res, 200, { role: u.role, activities: list });
});

// ---- S3: chi tiết hoạt động ----

route('GET', /^\/api\/activities\/(\d+)$/, async (req, res, m) => {
  const u = requireAuth(req, res); if (!u) return;
  const a = db.prepare(ACT_SELECT + ' WHERE a.id = ?').get(Number(m[1]));
  if (!a) return json(res, 404, { error: 'Không tìm thấy hoạt động' });
  json(res, 200, { activity: decorate(a, u.id), role: u.role });
});

// ---- S5: ALC tạo / sửa / đóng / xóa ----

function validateActivity(b, existing = null) {
  const err = [];
  const title = String(b.title || '').trim();
  const type = String(b.activity_type || '');
  const cat = String(b.category || '');
  const cap = Number(b.capacity);
  const fmt = String(b.format || '');
  const roles = Array.isArray(b.target_roles) ? b.target_roles : [];

  if (!title) err.push('Tên hoạt động không được để trống');
  if (!['internal', 'onboarding'].includes(type)) err.push('Loại khóa không hợp lệ');
  if (!CATEGORY_KEYS.includes(cat)) err.push('Danh mục không hợp lệ');
  if (!Number.isFinite(cap) || cap < 1) err.push('Số chỗ phải lớn hơn 0');
  if (fmt && !FORMAT_KEYS.includes(fmt)) err.push('Hình thức không hợp lệ');
  if (roles.some((r) => !TARGET_ROLES.includes(r))) err.push('Vị trí không hợp lệ');

  const s = new Date(b.start_at), e = new Date(b.end_at), d = new Date(b.register_deadline);
  if (isNaN(s)) err.push('Thời gian bắt đầu không hợp lệ');
  if (isNaN(e)) err.push('Thời gian kết thúc không hợp lệ');
  if (isNaN(d)) err.push('Hạn đăng ký không hợp lệ');
  if (!isNaN(s) && !isNaN(e) && e < s) err.push('Thời gian kết thúc phải sau thời gian bắt đầu');
  if (!isNaN(s) && !isNaN(d) && d > s) err.push('Hạn đăng ký phải trước thời gian bắt đầu');

  // Ngoại lệ #6 — cảnh báo nhưng KHÔNG tự xóa ai
  let warn = null;
  if (existing) {
    const c = db.prepare(
      `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND status IN ('pending','approved')`
    ).get(existing.id).c;
    if (cap < c) warn = `Số chỗ mới (${cap}) nhỏ hơn số người đã đăng ký (${c}). Hệ thống không xóa ai — bạn cần xử lý thủ công.`;
  }
  return { err, warn };
}

route('POST', /^\/api\/activities$/, async (req, res) => {
  const u = requireALC(req, res); if (!u) return;
  const b = await readBody(req);
  const { err } = validateActivity(b);
  if (err.length) return json(res, 400, { error: err[0], errors: err });

  const roles = Array.isArray(b.target_roles) ? b.target_roles : [];
  const info = db.prepare(`
    INSERT INTO activities
      (title, description, activity_type, category, instructor, start_at, end_at,
       register_deadline, capacity, location, format, target_roles,
       status, is_public, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(b.title).trim(), String(b.description || '').trim(),
    b.activity_type, b.category, String(b.instructor || '').trim(),
    new Date(b.start_at).toISOString(), new Date(b.end_at).toISOString(),
    new Date(b.register_deadline).toISOString(),
    Number(b.capacity), String(b.location || '').trim(),
    String(b.format || ''), roles.join(','),
    b.status === 'closed' ? 'closed' : 'open',
    b.is_public === false || b.is_public === 0 ? 0 : 1,
    u.id, new Date().toISOString()
  );
  json(res, 201, { ok: true, id: info.lastInsertRowid });
});

route('PUT', /^\/api\/activities\/(\d+)$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const id = Number(m[1]);
  const cur = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  if (!cur) return json(res, 404, { error: 'Không tìm thấy hoạt động' });

  const b = await readBody(req);
  const { err, warn } = validateActivity(b, cur);
  if (err.length) return json(res, 400, { error: err[0], errors: err });

  const timeChanged = new Date(b.start_at).toISOString() !== cur.start_at
                   || new Date(b.end_at).toISOString() !== cur.end_at;

  const updRoles = Array.isArray(b.target_roles) ? b.target_roles : [];
  db.prepare(`
    UPDATE activities SET title=?, description=?, activity_type=?, category=?, instructor=?,
           start_at=?, end_at=?, register_deadline=?, capacity=?, location=?,
           format=?, target_roles=?, status=?, is_public=?
     WHERE id = ?
  `).run(
    String(b.title).trim(), String(b.description || '').trim(),
    b.activity_type, b.category, String(b.instructor || '').trim(),
    new Date(b.start_at).toISOString(), new Date(b.end_at).toISOString(),
    new Date(b.register_deadline).toISOString(),
    Number(b.capacity), String(b.location || '').trim(),
    String(b.format || ''), updRoles.join(','),
    b.status === 'closed' ? 'closed' : 'open',
    b.is_public === false || b.is_public === 0 ? 0 : 1,
    id
  );

  // Ngoại lệ #13 — sửa thời gian thì thông báo cho người đã đăng ký
  if (timeChanged) {
    const regs = db.prepare(
      `SELECT user_id FROM registrations WHERE activity_id = ? AND status IN ('pending','approved')`
    ).all(id);
    for (const r of regs)
      notify(r.user_id, 'Hoạt động thay đổi thời gian',
        `"${String(b.title).trim()}" đã được cập nhật thời gian. Vui lòng xem lại chi tiết.`, id);
  }
  json(res, 200, { ok: true, warn });
});

route('DELETE', /^\/api\/activities\/(\d+)$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const id = Number(m[1]);
  const a = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  if (!a) return json(res, 404, { error: 'Không tìm thấy hoạt động' });

  // Ngoại lệ #8 — có người đăng ký rồi thì chỉ cho Đóng, không cho xóa
  const c = db.prepare(
    `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND status IN ('pending','approved')`
  ).get(id).c;
  if (c > 0)
    return json(res, 409, { error: `Đã có ${c} người đăng ký — không thể xóa. Hãy dùng chức năng Đóng.` });

  db.prepare('DELETE FROM activities WHERE id = ?').run(id);
  json(res, 200, { ok: true });
});

route('POST', /^\/api\/activities\/(\d+)\/status$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const b = await readBody(req);
  const next = b.status === 'closed' ? 'closed' : 'open';
  const id = Number(m[1]);
  const a = db.prepare('SELECT * FROM activities WHERE id = ?').get(id);
  if (!a) return json(res, 404, { error: 'Không tìm thấy hoạt động' });

  // Ngoại lệ #7 — đóng chỉ chặn đăng ký mới, đăng ký cũ giữ nguyên
  db.prepare('UPDATE activities SET status = ? WHERE id = ?').run(next, id);
  json(res, 200, { ok: true, status: next });
});

// ---- S3/S4: đăng ký / hủy ----

route('POST', /^\/api\/activities\/(\d+)\/register$/, async (req, res, m) => {
  const u = requireAuth(req, res); if (!u) return;
  if (u.role === 'alc')
    return json(res, 403, { error: 'Bộ phận L&D không tham gia đăng ký học' });

  const id = Number(m[1]);
  const now = new Date();

  // Ngoại lệ #2 — transaction + đếm lại trong lock để tránh vượt chỗ khi tranh chấp
  try {
    db.exec('BEGIN IMMEDIATE');
    const a = db.prepare(ACT_SELECT + ' WHERE a.id = ?').get(id);
    if (!a) { db.exec('ROLLBACK'); return json(res, 404, { error: 'Không tìm thấy hoạt động' }); }

    // Kiểm LẠI ở server — UI đã ẩn nút nhưng vẫn phải chặn ở đây (DoD #3, F3.1, F3.2)
    const dup = db.prepare(
      `SELECT id FROM registrations WHERE activity_id = ? AND user_id = ? AND status IN ('pending','approved')`
    ).get(id, u.id);
    if (dup) { db.exec('ROLLBACK'); return json(res, 409, { error: 'Bạn đã đăng ký hoạt động này rồi' }); }

    if (timeState(a, now) === 'finished') { db.exec('ROLLBACK'); return json(res, 409, { error: 'Hoạt động đã kết thúc' }); }
    if (timeState(a, now) === 'ongoing')  { db.exec('ROLLBACK'); return json(res, 409, { error: 'Hoạt động đang diễn ra, không nhận đăng ký mới' }); }
    if (a.status === 'closed')            { db.exec('ROLLBACK'); return json(res, 409, { error: 'Hoạt động đã đóng đăng ký' }); }
    if (!a.is_public)                     { db.exec('ROLLBACK'); return json(res, 409, { error: 'Hoạt động chưa được công khai' }); }
    if (now > new Date(a.register_deadline)) { db.exec('ROLLBACK'); return json(res, 409, { error: 'Đã quá hạn đăng ký' }); }
    if (a.registered_count >= a.capacity) { db.exec('ROLLBACK'); return json(res, 409, { error: 'Hoạt động vừa hết chỗ' }); }

    // GĐ2 quyết định 4: bị từ chối rồi thì KHÔNG cho đăng ký lại khóa đó
    const old = db.prepare(
      'SELECT id, status FROM registrations WHERE activity_id = ? AND user_id = ?'
    ).get(id, u.id);
    if (old && old.status === 'rejected') {
      db.exec('ROLLBACK');
      return json(res, 409, { error: 'Đăng ký của bạn cho khóa này đã bị từ chối' });
    }

    // GĐ2: ghi 'pending' — chờ quản lý duyệt, KHÔNG auto-confirm như GĐ1
    if (old) {
      // từng hủy thì cho đăng ký lại
      db.prepare(`UPDATE registrations
                     SET status = 'pending', registered_at = ?,
                         reject_reason = '', reviewed_by = NULL,
                         reviewed_at = NULL, auto_rejected = 0
                   WHERE id = ?`)
        .run(now.toISOString(), old.id);
    } else {
      db.prepare(
        `INSERT INTO registrations (activity_id, user_id, status, registered_at)
         VALUES (?, ?, 'pending', ?)`
      ).run(id, u.id, now.toISOString());
    }
    db.exec('COMMIT');

    // Xác định ai sẽ duyệt đơn này
    const emp = db.prepare('SELECT manager_id FROM users WHERE id = ?').get(u.id);
    const reviewerLabel = emp.manager_id ? 'quản lý của bạn' : 'bộ phận L&D';

    notify(u.id, 'Đăng ký thành công',
      `Đơn đăng ký "${a.title}" đã được gửi tới ${reviewerLabel}. Trạng thái: Chờ phê duyệt.`, id);

    if (emp.manager_id) {
      notify(emp.manager_id, 'Có đơn chờ bạn duyệt',
        `${u.full_name} đăng ký "${a.title}". Hạn duyệt: ${fmtDeadline(a.register_deadline)}.`, id);
    } else {
      // Không có quản lý → ALC duyệt thay (quyết định 2)
      for (const x of db.prepare(`SELECT id FROM users WHERE role = 'alc'`).all()) {
        notify(x.id, 'Có đơn chờ duyệt',
          `${u.full_name} (chưa có quản lý) đăng ký "${a.title}".`, id);
      }
    }

    json(res, 201, {
      ok: true,
      status: 'pending',
      message: `Đăng ký thành công! Đơn đã gửi tới ${reviewerLabel}.`,
    });
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    // UNIQUE constraint — chốt cuối cùng của DoD #3
    if (String(e.message).includes('UNIQUE'))
      return json(res, 409, { error: 'Bạn đã đăng ký hoạt động này rồi' });
    throw e;
  }
});

route('POST', /^\/api\/activities\/(\d+)\/cancel$/, async (req, res, m) => {
  const u = requireAuth(req, res); if (!u) return;
  const id = Number(m[1]);
  const r = db.prepare(
    `SELECT id, status FROM registrations
      WHERE activity_id = ? AND user_id = ? AND status IN ('pending','approved')`
  ).get(id, u.id);
  if (!r) return json(res, 404, { error: 'Bạn chưa đăng ký hoạt động này' });

  // GĐ2: duyệt rồi thì không tự hủy được — phải báo quản lý hoặc ALC
  if (r.status === 'approved')
    return json(res, 409, {
      error: 'Đăng ký đã được duyệt, không thể tự hủy. Vui lòng liên hệ quản lý của bạn.',
    });

  db.prepare(`UPDATE registrations SET status = 'cancelled' WHERE id = ?`).run(r.id);

  const a = db.prepare('SELECT title, created_by FROM activities WHERE id = ?').get(id);
  const emp = db.prepare('SELECT manager_id FROM users WHERE id = ?').get(u.id);
  // Báo người đang phải duyệt đơn này, để đơn không treo trong danh sách của họ
  if (a && emp.manager_id)
    notify(emp.manager_id, 'Nhân viên đã rút đơn', `${u.full_name} đã hủy đăng ký "${a.title}".`, id);
  if (a) notify(a.created_by, 'Có người hủy đăng ký', `${u.full_name} đã hủy "${a.title}".`, id);

  json(res, 200, { ok: true });
});

// ---- S4: đăng ký của tôi (DoD #5 — chỉ trả về của chính mình) ----

route('GET', /^\/api\/my-registrations$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;

  // KHÔNG đọc user_id từ query/body — luôn lấy từ session
  const rows = db.prepare(`
    SELECT r.id AS reg_id, r.status AS reg_status, r.registered_at,
           r.reject_reason, r.auto_rejected, r.reviewed_at, a.*
      FROM registrations r
      JOIN activities a ON a.id = r.activity_id
     WHERE r.user_id = ? AND r.status IN ('pending','approved','rejected')
     ORDER BY a.start_at
  `).all(u.id);

  const items = rows.map((r) => ({
    ...r,
    time_state: timeState(r),
    registered_count: db.prepare(
      `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND status IN ('pending','approved')`
    ).get(r.id).c,
  }));

  json(res, 200, {
    items,
    summary: {
      total: items.length,
      // GĐ2: tách theo trạng thái duyệt trước, rồi mới theo thời gian
      pending:  items.filter((i) => i.reg_status === 'pending').length,
      rejected: items.filter((i) => i.reg_status === 'rejected').length,
      ongoing:  items.filter((i) => i.reg_status === 'approved' && i.time_state === 'ongoing').length,
      upcoming: items.filter((i) => i.reg_status === 'approved' && i.time_state === 'upcoming').length,
      finished: items.filter((i) => i.reg_status === 'approved' && i.time_state === 'finished').length,
    },
  });
});

// ════════════════════════════════════════════════════════════════
// GĐ2 — DUYỆT ĐĂNG KÝ
// ════════════════════════════════════════════════════════════════

/** Guard thứ 3: chỉ manager đã xác thực, hoặc ALC, mới duyệt được */
function requireReviewer(req, res) {
  const u = requireAuth(req, res);
  if (!u) return null;
  if (u.role !== 'manager' && u.role !== 'alc') {
    json(res, 403, { error: 'Chỉ quản lý được duyệt đăng ký' });
    return null;
  }
  if (u.role === 'manager' && !u.is_verified) {
    json(res, 403, { error: 'Vui lòng xác thực email trước khi duyệt đăng ký' });
    return null;
  }
  return u;
}

/**
 * Manager chỉ duyệt nhân viên team mình.
 * ALC duyệt nhân viên KHÔNG có người duyệt được (quyết định 2).
 *
 * "Không có người duyệt được" gồm 2 trường hợp, không chỉ 1:
 *   a) manager_id IS NULL — chưa khai quản lý
 *   b) manager_id trỏ tới người CHƯA xác thực email — người đó bị chặn duyệt
 *
 * Nếu chỉ xét (a), đơn ở trường hợp (b) sẽ treo: manager bị requireReviewer
 * chặn 403, mà ALC lại không thấy đơn → đơn nằm đó tới khi scheduler tự
 * từ chối. Đúng vấn đề mà GĐ2 phải giải, nên phải chặn ngay ở đây.
 *
 * Kiểm ở server — manager gọi API với user team khác vẫn bị chặn.
 */
const ALC_SCOPE_SQL =
  `(u.manager_id IS NULL
    OR u.manager_id IN (SELECT id FROM users WHERE role != 'manager' OR is_verified = 0))`;

function canReview(reviewer, employeeId) {
  const e = db.prepare(`
    SELECT us.manager_id, m.role AS manager_role, m.is_verified AS manager_verified
      FROM users us LEFT JOIN users m ON m.id = us.manager_id
     WHERE us.id = ?`).get(employeeId);
  if (!e) return false;

  if (reviewer.role !== 'alc') return e.manager_id === reviewer.id;
  return e.manager_id === null
      || e.manager_role !== 'manager'
      || !e.manager_verified;
}

/** Điều kiện lọc đơn theo vai trò người duyệt */
function reviewerScope(u) {
  return u.role === 'alc'
    ? { sql: ALC_SCOPE_SQL,      params: [] }
    : { sql: 'u.manager_id = ?', params: [u.id] };
}

const APPROVAL_SELECT = `
  SELECT r.id AS registration_id, r.status, r.registered_at,
         r.reject_reason, r.reviewed_at, r.auto_rejected,
         u.id AS employee_id, u.full_name, u.department, u.job_role, u.email,
         a.id AS activity_id, a.title, a.start_at, a.end_at,
         a.register_deadline, a.capacity, a.location,
         rb.full_name AS reviewed_by_name
    FROM registrations r
    JOIN users u      ON u.id = r.user_id
    JOIN activities a ON a.id = r.activity_id
    LEFT JOIN users rb ON rb.id = r.reviewed_by
`;

function decorateApproval(row, now = new Date()) {
  const deadline = new Date(row.register_deadline);
  const days = Math.ceil((deadline - now) / 864e5);
  return {
    ...row,
    deadline_in_days: days,
    is_urgent: days <= REMIND_BEFORE_DAYS && days >= 0,
    is_overdue: days < 0,
  };
}

// ---- Danh sách đơn chờ duyệt ----

route('GET', /^\/api\/approvals$/, async (req, res) => {
  const u = requireReviewer(req, res); if (!u) return;
  const url = new URL(req.url, 'http://x');
  const actId = url.searchParams.get('activity_id');

  const scope = reviewerScope(u);
  const extra = actId ? ' AND r.activity_id = ?' : '';
  const rows = db.prepare(
    APPROVAL_SELECT + ` WHERE r.status = 'pending' AND ${scope.sql}${extra}
     ORDER BY a.register_deadline, r.registered_at`
  ).all(...scope.params, ...(actId ? [Number(actId)] : []));

  const items = rows.map((r) => decorateApproval(r));
  json(res, 200, {
    role: u.role,
    items,
    total: items.length,
    urgent: items.filter((i) => i.is_urgent || i.is_overdue).length,
  });
});

// ---- Đơn đã xử lý ----

route('GET', /^\/api\/approvals\/history$/, async (req, res) => {
  const u = requireReviewer(req, res); if (!u) return;
  const url = new URL(req.url, 'http://x');
  const st = url.searchParams.get('status');
  const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 200);

  const scope = reviewerScope(u);
  const stFilter = ['approved', 'rejected'].includes(st)
    ? ' AND r.status = ?' : " AND r.status IN ('approved','rejected')";

  const rows = db.prepare(
    APPROVAL_SELECT + ` WHERE ${scope.sql}${stFilter}
     ORDER BY r.reviewed_at DESC LIMIT ?`
  ).all(...scope.params, ...(['approved', 'rejected'].includes(st) ? [st] : []), limit);

  json(res, 200, { role: u.role, items: rows.map((r) => decorateApproval(r)) });
});

/** Dùng chung cho approve và reject — kiểm tra giống nhau */
function loadReviewable(req, res, u, regId) {
  const r = db.prepare(
    `SELECT r.*, a.title, a.capacity FROM registrations r
       JOIN activities a ON a.id = r.activity_id WHERE r.id = ?`
  ).get(regId);

  if (!r) { json(res, 404, { error: 'Không tìm thấy đơn đăng ký' }); return null; }
  if (r.status !== 'pending') { json(res, 409, { error: 'Đơn này đã được xử lý rồi' }); return null; }
  if (!canReview(u, r.user_id)) {
    json(res, 403, {
      error: u.role === 'alc'
        ? 'Nhân viên này đã có quản lý — để quản lý của họ duyệt'
        : 'Bạn chỉ duyệt được đăng ký của nhân viên trong team mình',
    });
    return null;
  }
  return r;
}

// ---- Duyệt ----

route('POST', /^\/api\/registrations\/(\d+)\/approve$/, async (req, res, m) => {
  const u = requireReviewer(req, res); if (!u) return;
  const regId = Number(m[1]);
  const now = new Date();

  try {
    db.exec('BEGIN IMMEDIATE');
    const r = (() => {
      const x = db.prepare(
        `SELECT r.*, a.title, a.capacity FROM registrations r
           JOIN activities a ON a.id = r.activity_id WHERE r.id = ?`
      ).get(regId);
      return x;
    })();

    if (!r) { db.exec('ROLLBACK'); return json(res, 404, { error: 'Không tìm thấy đơn đăng ký' }); }
    if (r.status !== 'pending') { db.exec('ROLLBACK'); return json(res, 409, { error: 'Đơn này đã được xử lý rồi' }); }
    if (!canReview(u, r.user_id)) {
      db.exec('ROLLBACK');
      return json(res, 403, {
        error: u.role === 'alc'
          ? 'Nhân viên này đã có quản lý — để quản lý của họ duyệt'
          : 'Bạn chỉ duyệt được đăng ký của nhân viên trong team mình',
      });
    }

    // Đếm lại số người ĐÃ DUYỆT — duyệt quá capacity thì lớp vỡ
    const approved = db.prepare(
      `SELECT COUNT(*) AS c FROM registrations
        WHERE activity_id = ? AND status = 'approved'`
    ).get(r.activity_id).c;
    if (approved >= r.capacity) {
      db.exec('ROLLBACK');
      return json(res, 409, { error: 'Khóa học đã đủ người được duyệt' });
    }

    db.prepare(
      `UPDATE registrations SET status = 'approved', reviewed_by = ?, reviewed_at = ?
        WHERE id = ?`
    ).run(u.id, now.toISOString(), regId);
    db.exec('COMMIT');

    notify(r.user_id, 'Đăng ký của bạn đã được duyệt',
      `Bạn đã chính thức có tên trong lớp "${r.title}".`, r.activity_id);

    json(res, 200, { ok: true, status: 'approved' });
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
});

// ---- Từ chối ----

route('POST', /^\/api\/registrations\/(\d+)\/reject$/, async (req, res, m) => {
  const u = requireReviewer(req, res); if (!u) return;
  const b = await readBody(req);
  const regId = Number(m[1]);

  const r = loadReviewable(req, res, u, regId);
  if (!r) return;

  const reason = String(b.reason || '').trim().slice(0, 500);
  if (!reason) return json(res, 400, { error: 'Vui lòng nhập lý do từ chối' });

  db.prepare(
    `UPDATE registrations SET status = 'rejected', reject_reason = ?,
            reviewed_by = ?, reviewed_at = ?, auto_rejected = 0
      WHERE id = ?`
  ).run(reason, u.id, new Date().toISOString(), regId);

  notify(r.user_id, 'Đăng ký của bạn bị từ chối',
    `"${r.title}" — ${reason || 'Quản lý đã từ chối đơn đăng ký của bạn.'}`, r.activity_id);

  json(res, 200, { ok: true, status: 'rejected' });
});

// ---- Manager gỡ người lạ khỏi team ----

route('DELETE', /^\/api\/approvals\/team\/(\d+)$/, async (req, res, m) => {
  const u = requireReviewer(req, res); if (!u) return;
  if (u.role !== 'manager')
    return json(res, 403, { error: 'Chỉ quản lý mới gỡ được nhân viên khỏi team' });

  const empId = Number(m[1]);
  const e = db.prepare('SELECT id, full_name, manager_id FROM users WHERE id = ?').get(empId);
  if (!e) return json(res, 404, { error: 'Không tìm thấy nhân viên' });
  if (e.manager_id !== u.id)
    return json(res, 403, { error: 'Nhân viên này không thuộc team của bạn' });

  db.prepare('UPDATE users SET manager_id = NULL WHERE id = ?').run(empId);

  notify(empId, 'Quản lý đã gỡ liên kết',
    'Vui lòng cập nhật quản lý của bạn trong Cài đặt tài khoản. '
    + 'Trong lúc chờ, đơn đăng ký của bạn sẽ do bộ phận L&D duyệt.');

  json(res, 200, { ok: true });
});

// ---- S10: ALC quản lý quan hệ nhân viên ↔ quản lý ----
/**
 * Vì sao cần màn này: quản lý do người dùng TỰ KHAI (quyết định 1), nên sẽ có
 * người khai sai, người chưa khai, người có quản lý đã rời công ty. Những đơn
 * đó rơi về ALC duyệt — đúng theo quyết định 2, nhưng ALC phải thấy được ai
 * đang trong tình trạng nào để sửa, chứ không phải tự đoán.
 */

route('GET', /^\/api\/org$/, async (req, res) => {
  const u = requireALC(req, res); if (!u) return;

  const people = db.prepare(`
    SELECT us.id, us.email, us.full_name, us.department, us.job_role, us.role,
           us.manager_id, us.is_verified,
           m.full_name AS manager_name, m.is_verified AS manager_verified,
           (SELECT COUNT(*) FROM users t WHERE t.manager_id = us.id) AS team_size,
           (SELECT COUNT(*) FROM registrations r
             WHERE r.user_id = us.id AND r.status = 'pending')        AS pending_count
      FROM users us
      LEFT JOIN users m ON m.id = us.manager_id
     WHERE us.role != 'alc'
     ORDER BY us.role DESC, us.department, us.full_name
  `).all();

  // Ba việc ALC cần xử lý, tính sẵn để UI không phải lọc lại
  const managers = people.filter((p) => p.role === 'manager');
  json(res, 200, {
    items: people,
    summary: {
      total: people.length,
      managers: managers.length,
      unverified_managers: managers.filter((p) => !p.is_verified).length,
      no_manager: people.filter((p) => p.role === 'employee' && !p.manager_id).length,
      orphan: people.filter((p) => p.manager_id && !p.manager_verified).length,
    },
  });
});

/** ALC gán / đổi / bỏ quản lý của một nhân viên */
route('PATCH', /^\/api\/org\/(\d+)\/manager$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const b = await readBody(req);
  const empId = Number(m[1]);

  const e = db.prepare('SELECT id, full_name, role, manager_id FROM users WHERE id = ?').get(empId);
  if (!e)                   return json(res, 404, { error: 'Không tìm thấy người dùng' });
  if (e.role === 'alc')     return json(res, 400, { error: 'Tài khoản ALC không có quản lý' });

  let mgrId = null;
  if (b.manager_id !== null && b.manager_id !== '' && b.manager_id !== undefined) {
    mgrId = Number(b.manager_id);
    if (mgrId === empId) return json(res, 400, { error: 'Không thể tự làm quản lý của chính mình' });
    const mgr = db.prepare(
      `SELECT id FROM users WHERE id = ? AND role = 'manager' AND is_verified = 1`
    ).get(mgrId);
    if (!mgr) return json(res, 400, { error: 'Người được chọn không phải quản lý đã xác thực' });
  }

  if (mgrId === e.manager_id)
    return json(res, 200, { ok: true, unchanged: true, manager_id: mgrId });

  db.prepare('UPDATE users SET manager_id = ? WHERE id = ?').run(mgrId, empId);

  const mgrName = mgrId
    ? db.prepare('SELECT full_name FROM users WHERE id = ?').get(mgrId).full_name : null;
  notify(empId, 'Quản lý của bạn đã được cập nhật',
    mgrName
      ? `Bộ phận L&D đã đặt ${mgrName} làm quản lý duyệt đơn đăng ký của bạn.`
      : 'Bạn hiện không có quản lý — đơn đăng ký của bạn sẽ do bộ phận L&D duyệt.');

  json(res, 200, { ok: true, manager_id: mgrId, manager_name: mgrName });
});

// ---- Nguyện vọng đào tạo (NV đề xuất khóa muốn học) ----

route('GET', /^\/api\/wishes$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;

  // NV chỉ thấy nguyện vọng của mình; ALC thấy tất cả
  const rows = u.role === 'alc'
    ? db.prepare(`
        SELECT w.*, us.full_name, us.department, us.job_role,
               rb.full_name AS replied_by_name
          FROM wishes w
          JOIN users us ON us.id = w.user_id
          LEFT JOIN users rb ON rb.id = w.replied_by
         ORDER BY
           CASE w.status WHEN 'pending' THEN 0 WHEN 'noted' THEN 1
                         WHEN 'planned' THEN 2 ELSE 3 END,
           w.created_at DESC`).all()
    : db.prepare(`
        SELECT w.*, rb.full_name AS replied_by_name
          FROM wishes w LEFT JOIN users rb ON rb.id = w.replied_by
         WHERE w.user_id = ? ORDER BY w.created_at DESC`).all(u.id);

  const counts = u.role === 'alc'
    ? db.prepare(`SELECT status, COUNT(*) AS c FROM wishes GROUP BY status`).all()
        .reduce((o, r) => (o[r.status] = r.c, o), {})
    : null;

  json(res, 200, { items: rows, role: u.role, counts });
});

route('POST', /^\/api\/wishes$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  if (u.role !== 'employee')
    return json(res, 403, { error: 'Chỉ nhân viên gửi nguyện vọng đào tạo' });

  const b = await readBody(req);
  const topic = String(b.topic || '').trim();
  const cat = String(b.category || '');
  const reason = String(b.reason || '').trim();

  if (!topic)                      return json(res, 400, { error: 'Vui lòng nhập chủ đề muốn học' });
  if (topic.length > 200)          return json(res, 400, { error: 'Chủ đề tối đa 200 ký tự' });
  if (!CATEGORY_KEYS.includes(cat)) return json(res, 400, { error: 'Danh mục không hợp lệ' });

  const dup = db.prepare(
    `SELECT id FROM wishes WHERE user_id = ? AND lower(topic) = lower(?) AND status != 'done'`
  ).get(u.id, topic);
  if (dup) return json(res, 409, { error: 'Bạn đã gửi nguyện vọng này rồi' });

  const info = db.prepare(
    `INSERT INTO wishes (user_id, topic, category, reason, status, created_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  ).run(u.id, topic, cat, reason, new Date().toISOString());

  // Báo cho mọi ALC biết có nguyện vọng mới
  const alcs = db.prepare(`SELECT id FROM users WHERE role = 'alc'`).all();
  for (const a of alcs)
    notify(a.id, 'Nguyện vọng đào tạo mới',
      `${u.full_name} đề xuất khóa "${topic}".`);

  json(res, 201, { ok: true, id: info.lastInsertRowid });
});

route('DELETE', /^\/api\/wishes\/(\d+)$/, async (req, res, m) => {
  const u = requireAuth(req, res); if (!u) return;
  const id = Number(m[1]);

  // NV chỉ xóa được nguyện vọng của chính mình
  const w = db.prepare('SELECT user_id FROM wishes WHERE id = ?').get(id);
  if (!w) return json(res, 404, { error: 'Không tìm thấy nguyện vọng' });
  if (u.role !== 'alc' && w.user_id !== u.id)
    return json(res, 403, { error: 'Không thể xóa nguyện vọng của người khác' });

  db.prepare('DELETE FROM wishes WHERE id = ?').run(id);
  json(res, 200, { ok: true });
});

/** ALC trả lời nguyện vọng — đổi trạng thái kèm nội dung phản hồi */
const WISH_STATUS = ['pending', 'noted', 'planned', 'declined', 'done'];

route('POST', /^\/api\/wishes\/(\d+)\/reply$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const b = await readBody(req);
  const id = Number(m[1]);

  const w = db.prepare('SELECT user_id, topic, status FROM wishes WHERE id = ?').get(id);
  if (!w) return json(res, 404, { error: 'Không tìm thấy nguyện vọng' });

  const next = WISH_STATUS.includes(b.status) ? b.status : w.status;
  const reply = String(b.reply || '').trim();

  if (reply.length > 1000)
    return json(res, 400, { error: 'Nội dung trả lời tối đa 1000 ký tự' });
  // Từ chối thì bắt buộc giải thích lý do
  if (next === 'declined' && !reply)
    return json(res, 400, { error: 'Vui lòng nêu lý do khi từ chối nguyện vọng' });

  db.prepare(`
    UPDATE wishes SET status = ?, reply = ?, replied_by = ?, replied_at = ?
     WHERE id = ?
  `).run(next, reply, u.id, new Date().toISOString(), id);

  const LABEL = {
    pending:  'đang chờ xem xét',
    noted:    'đã được ghi nhận',
    planned:  'đã được đưa vào kế hoạch',
    declined: 'chưa được duyệt',
    done:     'đã có khóa học tương ứng',
  };
  notify(w.user_id, 'ALC đã trả lời nguyện vọng của bạn',
    `"${w.topic}" ${LABEL[next]}.` + (reply ? ` Phản hồi: ${reply}` : ''));

  json(res, 200, { ok: true, status: next });
});

// Giữ endpoint cũ cho tương thích — chỉ đổi trạng thái, không kèm phản hồi
route('POST', /^\/api\/wishes\/(\d+)\/status$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const b = await readBody(req);
  const id = Number(m[1]);

  const w = db.prepare('SELECT user_id, topic, status FROM wishes WHERE id = ?').get(id);
  if (!w) return json(res, 404, { error: 'Không tìm thấy nguyện vọng' });

  const next = WISH_STATUS.includes(b.status) ? b.status : w.status;
  db.prepare('UPDATE wishes SET status = ?, replied_by = ?, replied_at = ? WHERE id = ?')
    .run(next, u.id, new Date().toISOString(), id);

  const LABEL = { noted: 'đã được ghi nhận', planned: 'đã được đưa vào kế hoạch',
                  declined: 'chưa được duyệt', done: 'đã có khóa học tương ứng' };
  if (LABEL[next])
    notify(w.user_id, 'Nguyện vọng của bạn được cập nhật', `"${w.topic}" ${LABEL[next]}.`);

  json(res, 200, { ok: true, status: next });
});

// ---- S7: danh sách người đăng ký (ALC) ----

route('GET', /^\/api\/activities\/(\d+)\/registrations$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const id = Number(m[1]);
  const a = db.prepare(ACT_SELECT + ' WHERE a.id = ?').get(id);
  if (!a) return json(res, 404, { error: 'Không tìm thấy hoạt động' });

  const people = db.prepare(`
    SELECT u.full_name, u.email, u.department, u.job_role, r.registered_at, r.status
      FROM registrations r JOIN users u ON u.id = r.user_id
     WHERE r.activity_id = ? AND r.status IN ('pending','approved')
     ORDER BY r.registered_at
  `).all(id);

  json(res, 200, { activity: decorate(a, null), people });
});

route('GET', /^\/api\/activities\/(\d+)\/registrations\.csv$/, async (req, res, m) => {
  const u = requireALC(req, res); if (!u) return;
  const id = Number(m[1]);
  const a = db.prepare('SELECT title FROM activities WHERE id = ?').get(id);
  if (!a) return json(res, 404, { error: 'Không tìm thấy hoạt động' });

  const people = db.prepare(`
    SELECT u.full_name, u.email, u.department, u.job_role, r.registered_at
      FROM registrations r JOIN users u ON u.id = r.user_id
     WHERE r.activity_id = ? AND r.status IN ('pending','approved')
     ORDER BY r.registered_at
  `).all(id);

  const lines = [['STT', 'Ho ten', 'Email', 'Bo phan', 'Chuc danh', 'Trang thai', 'Thoi diem dang ky'].join(',')];
  people.forEach((p, i) => lines.push([
    i + 1, csvCell(p.full_name), csvCell(p.email), csvCell(p.department), csvCell(p.job_role),
    csvCell(p.status === 'approved' ? 'Da duyet' : 'Cho duyet'),
    csvCell(new Date(p.registered_at).toLocaleString('vi-VN')),
  ].join(',')));

  const body = '﻿' + lines.join('\n');   // BOM để Excel đọc đúng tiếng Việt
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="dang-ky-${id}.csv"`,
  });
  res.end(body);
});

// ---- Lịch kế hoạch đào tạo (nhúng trong màn quản lý hoạt động của ALC) ----

route('GET', /^\/api\/calendar$/, async (req, res) => {
  const u = requireALC(req, res); if (!u) return;
  const url = new URL(req.url, 'http://x');
  const year = Number(url.searchParams.get('year'))  || new Date().getFullYear();
  const month = Number(url.searchParams.get('month')) || new Date().getMonth() + 1;

  const from = new Date(year, month - 1, 1).toISOString();
  const to = new Date(year, month, 0, 23, 59, 59).toISOString();

  // Ngoại lệ #12 — lấy cả hoạt động trải qua tháng này, không chỉ bắt đầu trong tháng
  const list = db.prepare(ACT_SELECT + `
     WHERE NOT (a.end_at < ? OR a.start_at > ?)
     ORDER BY a.start_at
  `).all(from, to).map((a) => decorate(a, null));

  json(res, 200, { year, month, activities: list });
});

// ---- thông báo in-app (F3.4) ----

route('GET', /^\/api\/notifications$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  const items = db.prepare(`
    SELECT * FROM notifications WHERE user_id = ?
     ORDER BY created_at DESC LIMIT 30
  `).all(u.id);
  const unread = db.prepare(
    'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0'
  ).get(u.id).c;
  json(res, 200, { items, unread });
});

route('POST', /^\/api\/notifications\/read$/, async (req, res) => {
  const u = requireAuth(req, res); if (!u) return;
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(u.id);
  json(res, 200, { ok: true });
});

// ---------------------------------------------------------------- static

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/' || !path.extname(p)) p = '/index.html';

  const full = path.join(PUBLIC_DIR, path.normalize(p));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }

  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
}

// ---------------------------------------------------------------- server

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://x').pathname;

  if (pathname.startsWith('/api/')) {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = pathname.match(r.pattern);
      if (!m) continue;
      try {
        return await r.handler(req, res, m);
      } catch (e) {
        console.error('API error:', e);
        if (!res.headersSent) return json(res, 500, { error: 'Lỗi hệ thống: ' + e.message });
        return res.end();
      }
    }
    return json(res, 404, { error: 'Endpoint không tồn tại' });
  }

  serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`\n  ALC Academy`);
  console.log(`  http://localhost:${PORT}\n`);
  console.log(`  ALC:      alc@company.vn  / alc123456`);
  console.log(`  Quản lý:  quan@company.vn / nv123456`);
  console.log(`  Nhân viên: nv@company.vn  / nv123456\n`);

  // Quyết định 3 — nhắc trước 2 ngày, quá hạn tự từ chối. Chạy mỗi giờ.
  // NO_SCHEDULER=1 để test không bị job đổi dữ liệu giữa lúc kiểm.
  if (!process.env.NO_SCHEDULER) scheduler.start();
});
