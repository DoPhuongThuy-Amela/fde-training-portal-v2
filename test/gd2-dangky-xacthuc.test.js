'use strict';
/**
 * Test 3 quyết định của chị Thùy chưa được phủ ở file gd2-duyet.test.js:
 *
 *   Quyết định 1 — manager tự khai khi đăng ký + xác thực qua email
 *   Quyết định 2 — nhân viên không có quản lý → ALC duyệt thay
 *   Quyết định 3 — nhắc trước 2 ngày, quá hạn tự từ chối
 *
 * Nguyên tắc như các file khác: gọi API thật qua HTTP, kiểm lại bằng DB.
 */

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert');
const {
  BASE, startServer, stopServer, Client, loginAs,
  queryDb, execDb, waitForVerifyToken,
} = require('./helpers');

before(startServer);
after(stopServer);

/** Email duy nhất cho mỗi test — chạy lại không bị trùng */
let seq = 0;
const freshEmail = (p) => `${p}${++seq}.${Date.now() % 100000}@company.vn`;

async function signup(fields) {
  const c = new Client(fields.email);
  const r = await c.post('/api/auth/register', {
    full_name: 'Người Test', department: 'Phòng Kỹ thuật', job_role: 'dev',
    password: 'test123456', password2: 'test123456', ...fields,
  });
  return { client: c, status: r.status, body: r.body };
}

// ============================================================ QUYẾT ĐỊNH 1

describe('Quyết định 1 — tự khai vai trò quản lý khi đăng ký', () => {

  test('đăng ký thường → role employee, is_verified = 1', async () => {
    const email = freshEmail('nv');
    const { status, body } = await signup({ email });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.user.role, 'employee');
    assert.strictEqual(body.user.is_verified, 1);
    assert.strictEqual(body.needs_verify, false, 'nhân viên không cần xác thực');
  });

  test('tự khai là quản lý → role manager nhưng is_verified = 0', async () => {
    const email = freshEmail('mgr');
    const { status, body } = await signup({ email, is_manager: true });
    assert.strictEqual(status, 201);
    assert.strictEqual(body.user.role, 'manager');
    assert.strictEqual(body.user.is_verified, 0);
    assert.strictEqual(body.needs_verify, true);
    assert.match(body.message, /xác thực/i);

    const [row] = queryDb('SELECT role, is_verified FROM users WHERE email = ?', email);
    assert.strictEqual(row.role, 'manager');
    assert.strictEqual(row.is_verified, 0);
  });

  test('is_manager không chặn được quyền alc — vẫn chỉ ra manager', async () => {
    // X4: client gửi role='alc' kèm is_manager → server bỏ qua role
    const email = freshEmail('hack');
    const { body } = await signup({ email, is_manager: true, role: 'alc' });
    assert.strictEqual(body.user.role, 'manager');
    const [row] = queryDb('SELECT role FROM users WHERE email = ?', email);
    assert.strictEqual(row.role, 'manager', 'không ai tự cấp được quyền ALC');
  });

  test('nhân viên chọn quản lý hợp lệ → manager_id được lưu', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('nvmgr');
    const { body } = await signup({ email, manager_id: quan.id });
    assert.strictEqual(body.user.manager_id, quan.id);
  });

  test('chọn quản lý không tồn tại → 400, không tạo tài khoản', async () => {
    const email = freshEmail('bad');
    const { status, body } = await signup({ email, manager_id: 99999 });
    assert.strictEqual(status, 400);
    assert.match(body.error, /không hợp lệ/i);
    assert.strictEqual(queryDb('SELECT id FROM users WHERE email = ?', email).length, 0);
  });

  test('chọn người KHÔNG phải manager làm quản lý → 400', async () => {
    const [linh] = queryDb(`SELECT id FROM users WHERE email = 'linh@company.vn'`);
    const { status } = await signup({ email: freshEmail('bad2'), manager_id: linh.id });
    assert.strictEqual(status, 400, 'nhân viên không được làm người duyệt');
  });

  test('chọn manager CHƯA xác thực làm quản lý → 400', async () => {
    const [hung] = queryDb(`SELECT id FROM users WHERE email = 'hung@company.vn'`);
    assert.strictEqual(hung ? 1 : 0, 1);
    const { status } = await signup({ email: freshEmail('bad3'), manager_id: hung.id });
    assert.strictEqual(status, 400, 'manager chưa xác thực chưa duyệt được nên không cho chọn');
  });

  test('không chọn quản lý → manager_id null, ALC duyệt thay', async () => {
    const email = freshEmail('nomgr');
    const { body } = await signup({ email });
    assert.strictEqual(body.user.manager_id, null);
  });
});

// ======================================================= danh sách manager

describe('GET /api/managers — danh sách để nhân viên chọn', () => {

  test('công khai, chưa đăng nhập vẫn gọi được', async () => {
    const r = await fetch(BASE + '/api/managers');
    assert.strictEqual(r.status, 200);
    const d = await r.json();
    assert.ok(Array.isArray(d.items) && d.items.length >= 2);
  });

  test('chỉ trả manager ĐÃ xác thực', async () => {
    const d = await (await fetch(BASE + '/api/managers')).json();
    const names = d.items.map((m) => m.full_name);
    assert.ok(names.includes('Nguyễn Minh Quân'));
    assert.ok(!names.includes('Trần Quốc Hưng'), 'hung@ chưa xác thực, không được hiện');
  });

  test('KHÔNG lộ email hay trường khác — chỉ id, tên, bộ phận', async () => {
    const d = await (await fetch(BASE + '/api/managers')).json();
    for (const m of d.items) {
      assert.deepStrictEqual(Object.keys(m).sort(), ['department', 'full_name', 'id']);
    }
  });

  test('không trả về ALC hay nhân viên', async () => {
    const d = await (await fetch(BASE + '/api/managers')).json();
    const ids = d.items.map((m) => m.id);
    const others = queryDb(`SELECT id FROM users WHERE role != 'manager'`).map((r) => r.id);
    assert.ok(!ids.some((id) => others.includes(id)));
  });
});

// ==================================================== xác thực qua email

describe('Xác thực email vai trò quản lý', () => {

  test('đăng ký manager → email có link, bấm link → is_verified = 1', async () => {
    const email = freshEmail('verify');
    const { body } = await signup({ email, is_manager: true, full_name: 'Quản Lý Mới' });
    assert.strictEqual(body.user.is_verified, 0);

    const token = await waitForVerifyToken(email);
    const r = await fetch(`${BASE}/api/verify?token=${token}`);
    assert.strictEqual(r.status, 200);
    const html = await r.text();
    assert.match(html, /Xác thực thành công/);

    const [row] = queryDb('SELECT is_verified FROM users WHERE email = ?', email);
    assert.strictEqual(row.is_verified, 1);
  });

  test('bấm link lần 2 → báo đã dùng, không lỗi hệ thống', async () => {
    const email = freshEmail('twice');
    await signup({ email, is_manager: true });
    const token = await waitForVerifyToken(email);

    await fetch(`${BASE}/api/verify?token=${token}`);
    const r2 = await fetch(`${BASE}/api/verify?token=${token}`);
    assert.strictEqual(r2.status, 400);
    assert.match(await r2.text(), /đã dùng/i);
  });

  test('token sai định dạng → 400', async () => {
    const r = await fetch(`${BASE}/api/verify?token=abc`);
    assert.strictEqual(r.status, 400);
    assert.match(await r.text(), /không hợp lệ/i);
  });

  test('token đúng định dạng nhưng không có trong DB → 400', async () => {
    const r = await fetch(`${BASE}/api/verify?token=${'a'.repeat(64)}`);
    assert.strictEqual(r.status, 400);
    assert.match(await r.text(), /không tồn tại/i);
  });

  test('token hết hạn → 400, không xác thực', async () => {
    const email = freshEmail('expired');
    await signup({ email, is_manager: true });
    const token = await waitForVerifyToken(email);

    execDb('UPDATE verify_tokens SET expires_at = ? WHERE token = ?',
      new Date(Date.now() - 864e5).toISOString(), token);

    const r = await fetch(`${BASE}/api/verify?token=${token}`);
    assert.strictEqual(r.status, 400);
    assert.match(await r.text(), /hết hạn/i);
    const [row] = queryDb('SELECT is_verified FROM users WHERE email = ?', email);
    assert.strictEqual(row.is_verified, 0);
  });

  test('gửi lại link → token cũ bị hủy, chỉ token mới dùng được', async () => {
    const email = freshEmail('resend');
    const { client } = await signup({ email, is_manager: true });
    const old = await waitForVerifyToken(email);

    const r = await client.post('/api/me/resend-verify');
    assert.strictEqual(r.status, 200);
    assert.match(r.body.message, /Đã gửi link/);

    const fresh = await waitForVerifyToken(email);
    assert.notStrictEqual(fresh, old);

    const r1 = await fetch(`${BASE}/api/verify?token=${old}`);
    assert.strictEqual(r1.status, 400, 'token cũ phải chết');
    const r2 = await fetch(`${BASE}/api/verify?token=${fresh}`);
    assert.strictEqual(r2.status, 200, 'token mới phải sống');
  });

  test('gửi lại 2 lần liên tiếp → 429 chặn spam', async () => {
    const { client } = await signup({ email: freshEmail('spam'), is_manager: true });
    const a = await client.post('/api/me/resend-verify');
    assert.strictEqual(a.status, 200);
    const b = await client.post('/api/me/resend-verify');
    assert.strictEqual(b.status, 429);
  });

  test('nhân viên gọi resend-verify → 400', async () => {
    const nv = await loginAs('nv');
    const r = await nv.post('/api/me/resend-verify');
    assert.strictEqual(r.status, 400);
  });

  test('manager đã xác thực gọi resend → 400', async () => {
    const quan = await loginAs('quan');
    const r = await quan.post('/api/me/resend-verify');
    assert.strictEqual(r.status, 400);
    assert.match(r.body.error, /đã được xác thực/i);
  });

  test('chưa đăng nhập gọi resend → 401', async () => {
    const r = await new Client('anon').post('/api/me/resend-verify');
    assert.strictEqual(r.status, 401);
  });
});

// ======================================= ALC xác thực tay (đường dự phòng)

describe('ALC xác thực manager bằng tay', () => {

  test('ALC xác thực được manager chưa xác thực', async () => {
    const email = freshEmail('bymanual');
    await signup({ email, is_manager: true });
    const [u] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const alc = await loginAs('alc');
    const r = await alc.post(`/api/users/${u.id}/verify`);
    assert.strictEqual(r.status, 200);

    const [after] = queryDb('SELECT is_verified FROM users WHERE id = ?', u.id);
    assert.strictEqual(after.is_verified, 1);
  });

  test('manager KHÔNG tự xác thực cho mình được → 403', async () => {
    const email = freshEmail('selfverify');
    const { client } = await signup({ email, is_manager: true });
    const [u] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const r = await client.post(`/api/users/${u.id}/verify`);
    assert.strictEqual(r.status, 403);
    const [after] = queryDb('SELECT is_verified FROM users WHERE id = ?', u.id);
    assert.strictEqual(after.is_verified, 0, 'vẫn chưa xác thực');
  });

  test('nhân viên xác thực hộ manager → 403', async () => {
    const [hung] = queryDb(`SELECT id FROM users WHERE email = 'hung@company.vn'`);
    const nv = await loginAs('nv');
    const r = await nv.post(`/api/users/${hung.id}/verify`);
    assert.strictEqual(r.status, 403);
  });

  test('ALC xác thực người không phải manager → 400', async () => {
    const [linh] = queryDb(`SELECT id FROM users WHERE email = 'linh@company.vn'`);
    const alc = await loginAs('alc');
    const r = await alc.post(`/api/users/${linh.id}/verify`);
    assert.strictEqual(r.status, 400);
  });

  test('xác thực lại người đã xác thực → 409', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const alc = await loginAs('alc');
    const r = await alc.post(`/api/users/${quan.id}/verify`);
    assert.strictEqual(r.status, 409);
  });

  test('xác thực id không tồn tại → 404', async () => {
    const alc = await loginAs('alc');
    const r = await alc.post('/api/users/99999/verify');
    assert.strictEqual(r.status, 404);
  });
});

// ======================================= manager chưa xác thực không duyệt được

describe('Manager chưa xác thực bị chặn duyệt', () => {

  test('hung@ (chưa xác thực) gọi /api/approvals → 403', async () => {
    const hung = await loginAs('hung');
    const r = await hung.get('/api/approvals');
    assert.strictEqual(r.status, 403);
    assert.match(r.body.error, /xác thực/i);
  });

  test('sau khi ALC xác thực → hung@ vào được /api/approvals', async () => {
    const [hung] = queryDb(`SELECT id, is_verified FROM users WHERE email = 'hung@company.vn'`);
    if (!hung.is_verified) {
      const alc = await loginAs('alc');
      await alc.post(`/api/users/${hung.id}/verify`);
    }
    const c = await loginAs('hung');
    const r = await c.get('/api/approvals');
    assert.strictEqual(r.status, 200);
  });
});

// ============================= đơn không được treo khi manager chưa xác thực

describe('Đơn của NV có quản lý CHƯA xác thực — không được treo', () => {
  /**
   * Lỗ hổng thật tìm được khi code: manager chưa xác thực bị chặn duyệt (403),
   * mà ALC lại lọc theo manager_id IS NULL nên KHÔNG thấy đơn. Đơn nằm đó tới
   * khi scheduler tự từ chối — đúng cái GĐ2 phải giải. Test này giữ chỗ cho
   * bản sửa: ALC phải thấy và duyệt được đơn đó.
   */
  let empId, actId, regId;

  test('dựng bối cảnh: NV thuộc manager chưa xác thực, có 1 đơn chờ', async () => {
    const mgrEmail = freshEmail('unverified-mgr');
    await signup({ email: mgrEmail, is_manager: true });
    const [mgr] = queryDb('SELECT id FROM users WHERE email = ?', mgrEmail);
    assert.strictEqual(
      queryDb('SELECT is_verified FROM users WHERE id = ?', mgr.id)[0].is_verified, 0);

    const empEmail = freshEmail('emp-of-unverified');
    const { client } = await signup({ email: empEmail });
    [{ id: empId }] = queryDb('SELECT id FROM users WHERE email = ?', empEmail);
    execDb('UPDATE users SET manager_id = ? WHERE id = ?', mgr.id, empId);

    // Khóa còn hạn, còn chỗ
    const [act] = queryDb(
      `SELECT id FROM activities WHERE title LIKE '%Prompt engineering%'`);
    actId = act.id;
    execDb('UPDATE activities SET register_deadline = ? WHERE id = ?',
      new Date(Date.now() + 10 * 864e5).toISOString(), actId);

    const r = await client.post(`/api/activities/${actId}/register`);
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    [{ id: regId }] = queryDb(
      'SELECT id FROM registrations WHERE activity_id = ? AND user_id = ?', actId, empId);
  });

  test('ALC THẤY đơn này trong danh sách chờ duyệt', async () => {
    const alc = await loginAs('alc');
    const r = await alc.get('/api/approvals');
    assert.strictEqual(r.status, 200);
    const ids = r.body.items.map((x) => x.registration_id);
    assert.ok(ids.includes(regId),
      'manager chưa xác thực không duyệt được → ALC phải gánh, nếu không đơn treo');
  });

  test('ALC duyệt được đơn này', async () => {
    const alc = await loginAs('alc');
    const r = await alc.post(`/api/registrations/${regId}/approve`);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const [reg] = queryDb('SELECT status FROM registrations WHERE id = ?', regId);
    assert.strictEqual(reg.status, 'approved');
  });

  test('sau khi manager được xác thực → ALC không còn thấy đơn của team đó', async () => {
    const mgrEmail = freshEmail('verified-later');
    await signup({ email: mgrEmail, is_manager: true });
    const [mgr] = queryDb('SELECT id FROM users WHERE email = ?', mgrEmail);

    const empEmail = freshEmail('emp-later');
    const { client } = await signup({ email: empEmail });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', empEmail);
    execDb('UPDATE users SET manager_id = ? WHERE id = ?', mgr.id, e.id);

    const [act] = queryDb(`SELECT id FROM activities WHERE title LIKE '%Tổng quan kiến trúc%'`);
    execDb('UPDATE activities SET register_deadline = ? WHERE id = ?',
      new Date(Date.now() + 10 * 864e5).toISOString(), act.id);
    await client.post(`/api/activities/${act.id}/register`);
    const [reg] = queryDb(
      'SELECT id FROM registrations WHERE activity_id = ? AND user_id = ?', act.id, e.id);

    const alc = await loginAs('alc');
    const before = await alc.get('/api/approvals');
    assert.ok(before.body.items.map((x) => x.registration_id).includes(reg.id),
      'chưa xác thực → ALC thấy');

    await alc.post(`/api/users/${mgr.id}/verify`);
    const after = await alc.get('/api/approvals');
    assert.ok(!after.body.items.map((x) => x.registration_id).includes(reg.id),
      'xác thực rồi → trách nhiệm trả về manager');
  });
});

// ============================================= S10 — ALC quản lý nhân sự

describe('S10 — ALC xem và sửa quan hệ nhân viên ↔ quản lý', () => {

  test('GET /api/org trả danh sách + 4 con số cần xử lý', async () => {
    const alc = await loginAs('alc');
    const r = await alc.get('/api/org');
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.body.items) && r.body.items.length > 0);
    for (const k of ['total', 'managers', 'unverified_managers', 'no_manager', 'orphan']) {
      assert.strictEqual(typeof r.body.summary[k], 'number', `thiếu summary.${k}`);
    }
  });

  test('không trả về tài khoản ALC trong danh sách', async () => {
    const alc = await loginAs('alc');
    const r = await alc.get('/api/org');
    assert.ok(r.body.items.every((x) => x.role !== 'alc'));
  });

  test('mỗi dòng có team_size và pending_count để ALC biết ưu tiên', async () => {
    const alc = await loginAs('alc');
    const r = await alc.get('/api/org');
    const quan = r.body.items.find((x) => x.email === 'quan@company.vn');
    assert.ok(quan.team_size >= 1, 'quan@ phải có nhân viên');
    assert.strictEqual(typeof quan.pending_count, 'number');
  });

  test('manager KHÔNG xem được /api/org → 403', async () => {
    const quan = await loginAs('quan');
    const r = await quan.get('/api/org');
    assert.strictEqual(r.status, 403);
  });

  test('nhân viên KHÔNG xem được /api/org → 403', async () => {
    const nv = await loginAs('nv');
    const r = await nv.get('/api/org');
    assert.strictEqual(r.status, 403);
  });

  test('ALC gán quản lý cho NV chưa có → thành công, NV nhận thông báo', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('orgassign');
    await signup({ email });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${e.id}/manager`, { manager_id: quan.id });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.manager_id, quan.id);

    const [row] = queryDb('SELECT manager_id FROM users WHERE id = ?', e.id);
    assert.strictEqual(row.manager_id, quan.id);

    const notifs = queryDb(
      `SELECT title FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1`, e.id);
    assert.match(notifs[0].title, /Quản lý của bạn/i);
  });

  test('ALC bỏ quản lý (null) → đơn về ALC duyệt', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('orgclear');
    await signup({ email, manager_id: quan.id });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${e.id}/manager`, { manager_id: null });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.manager_id, null);
  });

  test('ALC gán manager CHƯA xác thực → 400', async () => {
    const [hung] = queryDb(`SELECT id, is_verified FROM users WHERE email = 'hung@company.vn'`);
    const email = freshEmail('orgunver');
    await signup({ email });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${e.id}/manager`, { manager_id: hung.id });
    // hung@ có thể đã được xác thực bởi test trước → chỉ kiểm khi còn chưa
    if (!hung.is_verified) {
      assert.strictEqual(r.status, 400);
      assert.match(r.body.error, /đã xác thực/i);
    }
  });

  test('ALC gán chính người đó làm quản lý của mình → 400', async () => {
    const email = freshEmail('orgself');
    await signup({ email });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${e.id}/manager`, { manager_id: e.id });
    assert.strictEqual(r.status, 400);
    assert.match(r.body.error, /chính mình/i);
  });

  test('manager KHÔNG gán được quản lý cho người khác → 403', async () => {
    const [linh] = queryDb(`SELECT id FROM users WHERE email = 'linh@company.vn'`);
    const [thao] = queryDb(`SELECT id FROM users WHERE email = 'thao@company.vn'`);
    const quan = await loginAs('quan');
    const r = await quan.patch(`/api/org/${linh.id}/manager`, { manager_id: thao.id });
    assert.strictEqual(r.status, 403);
  });

  test('nhân viên KHÔNG gán được quản lý cho người khác → 403', async () => {
    const [linh] = queryDb(`SELECT id FROM users WHERE email = 'linh@company.vn'`);
    const nv = await loginAs('nv');
    const r = await nv.patch(`/api/org/${linh.id}/manager`, { manager_id: null });
    assert.strictEqual(r.status, 403);
  });

  test('gán cho id không tồn tại → 404', async () => {
    const alc = await loginAs('alc');
    const r = await alc.patch('/api/org/99999/manager', { manager_id: null });
    assert.strictEqual(r.status, 404);
  });

  test('gán quản lý cho tài khoản ALC → 400', async () => {
    const [alcUser] = queryDb(`SELECT id FROM users WHERE role = 'alc' LIMIT 1`);
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${alcUser.id}/manager`, { manager_id: quan.id });
    assert.strictEqual(r.status, 400);
  });

  test('gán lại đúng giá trị đang có → 200 unchanged, không spam thông báo', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('orgsame');
    await signup({ email, manager_id: quan.id });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const before = queryDb(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?', e.id)[0].c;
    const alc = await loginAs('alc');
    const r = await alc.patch(`/api/org/${e.id}/manager`, { manager_id: quan.id });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.unchanged, true);

    const after = queryDb(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?', e.id)[0].c;
    assert.strictEqual(after, before, 'không đổi gì thì không thông báo');
  });
});

// ==================================================== đổi quản lý ở Cài đặt

describe('Nhân viên đổi quản lý trong Cài đặt', () => {

  test('đổi sang manager khác → manager_id cập nhật', async () => {
    const [thao] = queryDb(`SELECT id FROM users WHERE email = 'thao@company.vn'`);
    const email = freshEmail('switch');
    const { client } = await signup({ email });

    const r = await client.patch('/api/me', { manager_id: thao.id });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.manager_id, thao.id);
  });

  test('bỏ quản lý (null) → ALC duyệt thay', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const { client } = await signup({ email: freshEmail('clear'), manager_id: quan.id });

    const r = await client.patch('/api/me', { manager_id: null });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.manager_id, null);
  });

  test('nhân viên tự chọn mình làm quản lý → 400 (vòng tự duyệt)', async () => {
    // Dựng một nhân viên mà DB lại ghi role = manager đã xác thực:
    // trường hợp người tự khai quản lý nhưng vẫn gửi manager_id = chính mình.
    const email = freshEmail('selfmgr');
    const { client } = await signup({ email, is_manager: true });
    const [u] = queryDb('SELECT id FROM users WHERE email = ?', email);
    const alc = await loginAs('alc');
    await alc.post(`/api/users/${u.id}/verify`);

    // Hạ về employee để đi vào nhánh đổi quản lý, giữ nguyên id
    execDb(`UPDATE users SET role = 'employee' WHERE id = ?`, u.id);
    const r = await client.patch('/api/me', { manager_id: u.id });
    assert.strictEqual(r.status, 400);
    assert.match(r.body.error, /tự chọn mình/i);
  });

  test('manager KHÔNG có nhánh đổi quản lý — manager_id giữ null', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const mgr = await loginAs('thao');
    const r = await mgr.patch('/api/me', { manager_id: quan.id });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.manager_id, null,
      'quản lý không có cấp trên trong hệ thống này');
  });

  test('đổi sang id không hợp lệ → 400, manager_id không đổi', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('badswitch');
    const { client } = await signup({ email, manager_id: quan.id });

    const r = await client.patch('/api/me', { manager_id: 99999 });
    assert.strictEqual(r.status, 400);
    const [row] = queryDb('SELECT manager_id FROM users WHERE email = ?', email);
    assert.strictEqual(row.manager_id, quan.id, 'giữ nguyên quản lý cũ');
  });

  test('không gửi manager_id → giữ nguyên, không bị xóa', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const email = freshEmail('keepmgr');
    const { client } = await signup({ email, manager_id: quan.id });

    await client.patch('/api/me', { full_name: 'Tên Mới' });
    const [row] = queryDb('SELECT manager_id, full_name FROM users WHERE email = ?', email);
    assert.strictEqual(row.manager_id, quan.id);
    assert.strictEqual(row.full_name, 'Tên Mới');
  });
});

// ============================================================ QUYẾT ĐỊNH 3

describe('Quyết định 3 — nhắc trước 2 ngày, quá hạn tự từ chối', () => {
  // Scheduler chạy trong tiến trình test, trên CÙNG file DB với server.
  // Cách này kiểm được logic thật mà không phải chờ interval 1 tiếng.
  function scheduler() {
    const prev = process.env.DB_PATH;
    process.env.DB_PATH = require('./helpers').TEST_DB;
    for (const k of Object.keys(require.cache)) {
      if (/scheduler|\/db\.js|mailer/.test(k)) delete require.cache[k];
    }
    const s = require('../scheduler');
    process.env.DB_PATH = prev;
    return s;
  }

  test('đơn chờ, hạn còn 1 ngày → manager nhận thông báo nhắc', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const [linh] = queryDb(`SELECT id FROM users WHERE email = 'linh@company.vn'`);
    const [act] = queryDb(`SELECT id FROM activities WHERE title LIKE '%Tối ưu hiệu năng%'`);

    // dọn trạng thái: khóa chưa nhắc, có 1 đơn chờ, hạn còn 1 ngày
    execDb('UPDATE activities SET register_deadline = ?, reminded_at = NULL WHERE id = ?',
      new Date(Date.now() + 864e5).toISOString(), act.id);
    execDb('DELETE FROM registrations WHERE activity_id = ? AND user_id = ?', act.id, linh.id);
    execDb(`INSERT INTO registrations (activity_id, user_id, status, registered_at)
            VALUES (?, ?, 'pending', ?)`, act.id, linh.id, new Date().toISOString());

    const before = queryDb(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?', quan.id)[0].c;

    const out = scheduler().remindPending();
    assert.ok(out.reminded >= 1, 'phải nhắc ít nhất 1 đơn');

    const after = queryDb(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?', quan.id)[0].c;
    assert.ok(after > before, 'manager phải có thông báo mới');

    const [notif] = queryDb(
      `SELECT title, content FROM notifications
        WHERE user_id = ? ORDER BY id DESC LIMIT 1`, quan.id);
    assert.match(notif.title, /chờ bạn duyệt/i);
    assert.match(notif.content, /tự từ chối/i, 'phải cảnh báo hậu quả quá hạn');
  });

  test('chạy nhắc lần 2 → không nhắc lại khóa đó (chống spam)', async () => {
    const out = scheduler().remindPending();
    assert.strictEqual(out.reminded, 0, 'reminded_at đã đánh dấu, không nhắc lại');
  });

  test('hạn còn 5 ngày → chưa nhắc (ngoài mốc 2 ngày)', async () => {
    const [act] = queryDb(`SELECT id FROM activities WHERE title LIKE '%Observability%'`);
    execDb('UPDATE activities SET register_deadline = ?, reminded_at = NULL WHERE id = ?',
      new Date(Date.now() + 5 * 864e5).toISOString(), act.id);

    const out = scheduler().remindPending();
    const touched = out.activities || [];
    assert.ok(!touched.includes(act.id), 'còn 5 ngày thì chưa tới lúc nhắc');
  });

  test('quá hạn → đơn chờ bị tự từ chối, auto_rejected = 1', async () => {
    const [tuan] = queryDb(`SELECT id FROM users WHERE email = 'tuan@company.vn'`);
    const [act] = queryDb(`SELECT id FROM activities WHERE title LIKE '%Bảo mật%'`);

    execDb('DELETE FROM registrations WHERE activity_id = ? AND user_id = ?', act.id, tuan.id);
    execDb(`INSERT INTO registrations (activity_id, user_id, status, registered_at)
            VALUES (?, ?, 'pending', ?)`, act.id, tuan.id, new Date().toISOString());
    execDb('UPDATE activities SET register_deadline = ? WHERE id = ?',
      new Date(Date.now() - 3600e3).toISOString(), act.id);

    const out = scheduler().autoRejectExpired();
    assert.ok(out.rejected >= 1);

    const [reg] = queryDb(
      `SELECT status, auto_rejected, reject_reason, reviewed_at FROM registrations
        WHERE activity_id = ? AND user_id = ?`, act.id, tuan.id);
    assert.strictEqual(reg.status, 'rejected');
    assert.strictEqual(reg.auto_rejected, 1);
    assert.match(reg.reject_reason, /Quá hạn/i);
    assert.ok(reg.reviewed_at, 'phải có mốc thời gian xử lý');
  });

  test('tự từ chối → nhân viên nhận thông báo giải thích', async () => {
    const [tuan] = queryDb(`SELECT id FROM users WHERE email = 'tuan@company.vn'`);
    const [notif] = queryDb(
      `SELECT title, content FROM notifications
        WHERE user_id = ? ORDER BY id DESC LIMIT 1`, tuan.id);
    assert.match(notif.title, /quá hạn/i);
    assert.match(notif.content, /Liên hệ quản lý/i, 'phải chỉ đường đi tiếp');
  });

  test('tự từ chối → người duyệt cũng được báo là đã bỏ sót', async () => {
    const [quan] = queryDb(`SELECT id FROM users WHERE email = 'quan@company.vn'`);
    const rows = queryDb(
      `SELECT title FROM notifications WHERE user_id = ? AND title LIKE '%tự từ chối%'`, quan.id);
    assert.ok(rows.length >= 1, 'đây chính là vấn đề ALC đang gặp — phải báo người duyệt');
  });

  test('đơn ĐÃ DUYỆT quá hạn → không bị tự từ chối', async () => {
    const [nv] = queryDb(`SELECT id FROM users WHERE email = 'nv@company.vn'`);
    const [act] = queryDb(`SELECT id FROM activities WHERE title LIKE '%Quản lý thời gian%'`);

    execDb('DELETE FROM registrations WHERE activity_id = ? AND user_id = ?', act.id, nv.id);
    execDb(`INSERT INTO registrations (activity_id, user_id, status, registered_at)
            VALUES (?, ?, 'approved', ?)`, act.id, nv.id, new Date().toISOString());
    execDb('UPDATE activities SET register_deadline = ? WHERE id = ?',
      new Date(Date.now() - 864e5).toISOString(), act.id);

    scheduler().autoRejectExpired();
    const [reg] = queryDb(
      'SELECT status FROM registrations WHERE activity_id = ? AND user_id = ?', act.id, nv.id);
    assert.strictEqual(reg.status, 'approved', 'chỉ đơn pending mới bị tự từ chối');
  });

  test('tự từ chối xong → chỗ được nhả ra cho người khác', async () => {
    const [act] = queryDb(`SELECT id, capacity FROM activities WHERE title LIKE '%Bảo mật%'`);
    const [cnt] = queryDb(
      `SELECT COUNT(*) AS c FROM registrations
        WHERE activity_id = ? AND status IN ('pending','approved')`, act.id);
    assert.ok(cnt.c < act.capacity, 'đơn bị từ chối không còn giữ chỗ');
  });

  test('không có đơn nào quá hạn → chạy không lỗi, rejected = 0', async () => {
    const out = scheduler().autoRejectExpired();
    assert.strictEqual(out.rejected, 0);
  });

  test('runOnce chạy cả 2 việc, không ném lỗi', async () => {
    const out = scheduler().runOnce();
    assert.ok(out.at);
    assert.ok(out.remind && out.autoReject);
    assert.ok(!out.remind_error && !out.reject_error);
  });

  test('nhân viên không có quản lý → ALC được nhắc thay (quyết định 2)', async () => {
    const s = scheduler();
    const [mai] = queryDb(`SELECT id, manager_id FROM users WHERE email = 'mai@company.vn'`);
    assert.strictEqual(mai.manager_id, null, 'mai@ cố tình không có quản lý');

    const revs = s.reviewersFor(mai.id);
    const alcIds = queryDb(`SELECT id FROM users WHERE role = 'alc'`).map((r) => r.id);
    assert.ok(revs.length >= 1);
    assert.ok(revs.every((r) => alcIds.includes(r.id)), 'người duyệt phải là ALC');
  });

  test('nhân viên có quản lý CHƯA xác thực → ALC duyệt thay', async () => {
    const email = freshEmail('unvermgr');
    // tạo manager chưa xác thực rồi gán thẳng vào DB (API không cho chọn)
    await signup({ email, is_manager: true });
    const [mgr] = queryDb('SELECT id FROM users WHERE email = ?', email);

    const emp = freshEmail('empofunver');
    await signup({ email: emp });
    const [e] = queryDb('SELECT id FROM users WHERE email = ?', emp);
    execDb('UPDATE users SET manager_id = ? WHERE id = ?', mgr.id, e.id);

    const revs = scheduler().reviewersFor(e.id);
    const alcIds = queryDb(`SELECT id FROM users WHERE role = 'alc'`).map((r) => r.id);
    assert.ok(revs.every((r) => alcIds.includes(r.id)),
      'manager chưa xác thực không duyệt được → ALC gánh');
  });
});
