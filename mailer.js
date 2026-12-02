'use strict';
/**
 * Gửi email — quyết định 1 của chị Thùy (16/11): manager tự khai khi đăng ký,
 * hệ thống gửi link xác thực về mail để chặn người tự nhận là quản lý.
 *
 * Vì sao không dùng nodemailer: cả dự án zero-dependency. Ở đây gọi HTTP API
 * của nhà cung cấp (Resend / SendGrid) bằng fetch có sẵn trong Node — không
 * cần SMTP, không thêm package.
 *
 * Chưa cấu hình khóa API thì chạy chế độ console: in email ra terminal.
 * Dev và demo dùng được ngay, không ai phải tạo tài khoản email trước.
 */

const MODE = process.env.MAIL_MODE || (process.env.RESEND_API_KEY ? 'resend' : 'console');
const FROM = process.env.MAIL_FROM || 'ALC Academy <no-reply@company.vn>';
const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4321}`;

/** Hộp thư ảo — test đọc được email đã gửi mà không cần mạng */
const outbox = [];

async function sendEmail({ to, subject, text }) {
  const mail = { to, subject, text, sent_at: new Date().toISOString() };

  if (MODE === 'console') {
    outbox.push(mail);
    console.log('\n──────── EMAIL ────────');
    console.log('Đến:      ' + to);
    console.log('Tiêu đề:  ' + subject);
    console.log(text);
    console.log('───────────────────────\n');
    return { ok: true, mode: 'console' };
  }

  if (MODE === 'resend') {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: FROM, to: [to], subject, text }),
      });
      if (!r.ok) throw new Error(`Resend trả về ${r.status}: ${await r.text()}`);
      outbox.push(mail);
      return { ok: true, mode: 'resend' };
    } catch (e) {
      // Email lỗi KHÔNG được làm đổ cả request đăng ký — chỉ ghi log,
      // người dùng vẫn tạo được tài khoản và bấm "gửi lại link" sau.
      console.error('[mail] gửi thất bại:', e.message);
      return { ok: false, error: e.message };
    }
  }

  return { ok: false, error: `MAIL_MODE không hợp lệ: ${MODE}` };
}

/** Email xác thực vai trò quản lý */
function verifyManagerMail(user, token) {
  const link = `${BASE_URL}/api/verify?token=${token}`;
  return {
    to: user.email,
    subject: 'Xác thực vai trò quản lý — ALC Academy',
    text: [
      `Chào ${user.full_name},`,
      '',
      'Bạn vừa đăng ký ALC Academy với vai trò QUẢN LÝ.',
      'Quản lý có quyền duyệt đơn đăng ký khóa học của nhân viên trong nhóm,',
      'nên cần xác thực email trước khi dùng được quyền này.',
      '',
      'Bấm vào link dưới đây để xác thực:',
      link,
      '',
      `Link có hiệu lực 7 ngày. Nếu không phải bạn đăng ký, bỏ qua email này —`,
      'tài khoản sẽ không có quyền duyệt đơn.',
      '',
      '— ALC Academy',
    ].join('\n'),
  };
}

/** Email nhắc manager còn đơn chưa duyệt (quyết định 3) */
function remindApprovalMail(manager, items, daysLeft) {
  const lines = items.map((i) =>
    `  • ${i.employee_name} — "${i.activity_title}" (hạn ${i.deadline_text})`);
  return {
    to: manager.email,
    subject: `Còn ${items.length} đơn đăng ký chờ bạn duyệt`,
    text: [
      `Chào ${manager.full_name},`,
      '',
      `Bạn còn ${items.length} đơn đăng ký khóa học chưa xử lý.`,
      daysLeft <= 0
        ? 'Các đơn này ĐÃ QUÁ HẠN đăng ký và sẽ bị hệ thống tự từ chối.'
        : `Hạn đăng ký còn ${daysLeft} ngày. Quá hạn, hệ thống sẽ tự từ chối và`
          + ' nhân viên mất suất học.',
      '',
      ...lines,
      '',
      `Vào duyệt tại: ${BASE_URL}`,
      '',
      '— ALC Academy',
    ].join('\n'),
  };
}

module.exports = { sendEmail, verifyManagerMail, remindApprovalMail, outbox, MODE, BASE_URL };
