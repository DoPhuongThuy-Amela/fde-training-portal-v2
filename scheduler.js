'use strict';
/**
 * Việc chạy theo giờ — quyết định 3 của chị Thùy (16/11):
 *   "Nhắc manager trước 2 ngày, quá hạn thì tự động từ chối."
 *
 * Hai việc:
 *   1. remindPending()  — đơn còn chờ, hạn đăng ký còn ≤ 2 ngày → nhắc manager
 *                         (in-app + email). Mỗi khóa nhắc 1 lần, chống spam
 *                         bằng cột activities.reminded_at.
 *   2. autoRejectExpired() — đơn còn chờ mà hạn đăng ký đã qua → tự từ chối,
 *                            nhả chỗ cho người khác, thông báo cả 2 phía.
 *
 * Vì sao auto-reject chứ không auto-approve: duyệt thay manager là quyết định
 * nhân sự, hệ thống không được tự làm. Từ chối thì nhân viên còn biết mà hỏi lại,
 * và chỗ trống được nhả ra thay vì bị giữ bởi một đơn không ai xử lý.
 *
 * Vì sao chạy mỗi giờ chứ không mỗi ngày: hạn đăng ký là mốc giờ cụ thể, chạy
 * ngày 1 lần thì đơn quá hạn có thể treo thêm gần 24 tiếng.
 */

const { db, REMIND_BEFORE_DAYS } = require('./db');
const { sendEmail, remindApprovalMail } = require('./mailer');

const HOUR = 60 * 60 * 1000;

function nowIso() { return new Date().toISOString(); }

function fmt(iso) {
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const insNotif = () => db.prepare(
  `INSERT INTO notifications (user_id, title, content, is_read, related_activity_id, created_at)
   VALUES (?, ?, ?, 0, ?, ?)`
);

/**
 * Ai duyệt đơn này: quản lý của nhân viên, hoặc toàn bộ ALC nếu không có quản lý
 * (quyết định 2). Trả về mảng user rows.
 */
function reviewersFor(employeeId) {
  const e = db.prepare('SELECT manager_id FROM users WHERE id = ?').get(employeeId);
  if (e && e.manager_id) {
    const m = db.prepare(
      `SELECT id, email, full_name FROM users
        WHERE id = ? AND role = 'manager' AND is_verified = 1`
    ).get(e.manager_id);
    if (m) return [m];
  }
  return db.prepare(`SELECT id, email, full_name FROM users WHERE role = 'alc'`).all();
}

// ---------------------------------------------------------------- 1. nhắc hạn

function remindPending(now = new Date()) {
  const limit = new Date(now.getTime() + REMIND_BEFORE_DAYS * 864e5).toISOString();

  // Đơn chờ, hạn đăng ký trong khoảng [bây giờ, bây giờ + 2 ngày],
  // và khóa chưa từng được nhắc.
  const rows = db.prepare(
    `SELECT r.id, r.user_id, a.id AS activity_id, a.title, a.register_deadline,
            u.full_name AS employee_name
       FROM registrations r
       JOIN activities a ON a.id = r.activity_id
       JOIN users u      ON u.id = r.user_id
      WHERE r.status = 'pending'
        AND a.register_deadline > ?
        AND a.register_deadline <= ?
        AND a.reminded_at IS NULL
      ORDER BY a.register_deadline`
  ).all(now.toISOString(), limit);

  if (!rows.length) return { reminded: 0, mails: 0, activities: [] };

  // Gom theo người duyệt — một manager có 3 đơn thì nhận 1 email, không phải 3
  const byReviewer = new Map();
  for (const r of rows) {
    for (const rev of reviewersFor(r.user_id)) {
      if (!byReviewer.has(rev.id)) byReviewer.set(rev.id, { reviewer: rev, items: [] });
      byReviewer.get(rev.id).items.push({
        employee_name: r.employee_name,
        activity_title: r.title,
        activity_id: r.activity_id,
        deadline_text: fmt(r.register_deadline),
      });
    }
  }

  const ins = insNotif();
  const mails = [];
  for (const { reviewer, items } of byReviewer.values()) {
    const first = items[0];
    ins.run(reviewer.id, `Còn ${items.length} đơn chờ bạn duyệt`,
      items.length === 1
        ? `${first.employee_name} đăng ký "${first.activity_title}". `
          + `Hạn đăng ký ${first.deadline_text} — quá hạn hệ thống sẽ tự từ chối.`
        : `${items.length} đơn sắp hết hạn đăng ký. `
          + 'Quá hạn hệ thống sẽ tự từ chối và nhân viên mất suất học.',
      first.activity_id, nowIso());

    mails.push(remindApprovalMail(reviewer, items, REMIND_BEFORE_DAYS));
  }

  // Đánh dấu đã nhắc — theo khóa, không theo đơn
  const actIds = [...new Set(rows.map((r) => r.activity_id))];
  const mark = db.prepare('UPDATE activities SET reminded_at = ? WHERE id = ?');
  for (const id of actIds) mark.run(nowIso(), id);

  // Email gửi sau khi DB đã xong — mạng chậm không giữ transaction
  for (const m of mails) sendEmail(m);

  return { reminded: rows.length, mails: mails.length, activities: actIds };
}

// ---------------------------------------------------------- 2. tự từ chối

function autoRejectExpired(now = new Date()) {
  const rows = db.prepare(
    `SELECT r.id, r.user_id, a.id AS activity_id, a.title, a.register_deadline,
            u.full_name AS employee_name
       FROM registrations r
       JOIN activities a ON a.id = r.activity_id
       JOIN users u      ON u.id = r.user_id
      WHERE r.status = 'pending'
        AND a.register_deadline <= ?`
  ).all(now.toISOString());

  if (!rows.length) return { rejected: 0 };

  const REASON = 'Quá hạn đăng ký — chưa được quản lý phê duyệt kịp';
  const upd = db.prepare(
    `UPDATE registrations
        SET status = 'rejected', reject_reason = ?, auto_rejected = 1, reviewed_at = ?
      WHERE id = ? AND status = 'pending'`
  );
  const ins = insNotif();
  const ts = nowIso();

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const r of rows) {
      upd.run(REASON, ts, r.id);
      // Nhân viên: biết vì sao mất suất
      ins.run(r.user_id, 'Đăng ký bị từ chối do quá hạn',
        `"${r.title}" đã hết hạn đăng ký (${fmt(r.register_deadline)}) `
        + 'mà đơn chưa được phê duyệt. Liên hệ quản lý nếu bạn vẫn muốn tham gia.',
        r.activity_id, ts);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  // Người duyệt: biết mình đã bỏ sót — đây chính là vấn đề ALC đang gặp
  const byReviewer = new Map();
  for (const r of rows) {
    for (const rev of reviewersFor(r.user_id)) {
      if (!byReviewer.has(rev.id)) byReviewer.set(rev.id, { reviewer: rev, items: [] });
      byReviewer.get(rev.id).items.push(r);
    }
  }
  for (const { reviewer, items } of byReviewer.values()) {
    ins.run(reviewer.id, `${items.length} đơn đã bị tự từ chối do quá hạn`,
      items.map((i) => `${i.employee_name} — "${i.title}"`).join('; ')
      + '. Các đơn này quá hạn đăng ký khi chưa được xử lý.',
      items[0].activity_id, ts);
  }

  return { rejected: rows.length, reviewers_notified: byReviewer.size };
}

// ---------------------------------------------------------------- vòng chạy

function runOnce(now = new Date()) {
  const out = { at: now.toISOString() };
  try { out.remind = remindPending(now); }
  catch (e) { out.remind_error = e.message; console.error('[scheduler] nhắc hạn lỗi:', e.message); }
  try { out.autoReject = autoRejectExpired(now); }
  catch (e) { out.reject_error = e.message; console.error('[scheduler] tự từ chối lỗi:', e.message); }
  return out;
}

let timer = null;

function start({ intervalMs = HOUR, runNow = true } = {}) {
  if (timer) return timer;
  if (runNow) {
    const r = runOnce();
    if (r.remind?.reminded || r.autoReject?.rejected) {
      console.log(`[scheduler] nhắc ${r.remind.reminded} đơn, `
        + `tự từ chối ${r.autoReject.rejected} đơn`);
    }
  }
  timer = setInterval(runOnce, intervalMs);
  timer.unref?.();   // không giữ process sống khi test kết thúc
  return timer;
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { start, stop, runOnce, remindPending, autoRejectExpired, reviewersFor };
