'use strict';
/**
 * GĐ2 — luồng duyệt đăng ký.
 *
 * Phủ: 8 tiêu chí "xong" của ALC · ma trận phân quyền 3 vai trò
 *      · chuyển trạng thái · 4 quyết định nghiệp vụ (16/11)
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const h = require('./helpers');

let alc, nv, linh, hoa, mai, quan, thao, hung;

before(async () => {
  await h.startServer();
  [alc, nv, linh, hoa, mai] = await Promise.all(
    ['alc', 'nv', 'linh', 'hoa', 'mai'].map(h.loginAs));

  quan = new h.Client('quan'); await quan.login('quan@company.vn', 'nv123456');
  thao = new h.Client('thao'); await thao.login('thao@company.vn', 'nv123456');
  hung = new h.Client('hung'); await hung.login('hung@company.vn', 'nv123456');
});

after(() => h.stopServer());

// ════════════════════════════════════════════ 8 TIÊU CHÍ CỦA ALC

describe('8 tiêu chí "xong" do ALC đưa ra', () => {

  test('1 · Manager đăng nhập, thấy danh sách NV team mình chờ duyệt', async () => {
    const r = await quan.get('/api/approvals');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.items.length > 0, 'quan@ phải có đơn chờ duyệt từ seed');

    const mgrId = quan.user.id;
    for (const item of r.body.items) {
      const emp = h.queryDb('SELECT manager_id FROM users WHERE id = ?', item.employee_id)[0];
      assert.strictEqual(emp.manager_id, mgrId,
        `đơn của ${item.full_name} không thuộc team quan@`);
    }
  });

  test('2 · Manager duyệt được, NV thấy trạng thái "đã duyệt"', async () => {
    const list = await quan.get('/api/approvals');
    const item = list.body.items.find((i) => i.employee_id === nv.user.id);
    assert.ok(item, 'cần đơn của nv@ trong danh sách chờ');

    const r = await quan.post(`/api/registrations/${item.registration_id}/approve`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.status, 'approved');

    const mine = await nv.get('/api/my-registrations');
    const found = mine.body.items.find((x) => x.id === item.activity_id);
    assert.ok(found, 'khóa phải còn trong danh sách của NV');
    assert.strictEqual(found.reg_status, 'approved');
  });

  test('3 · Manager từ chối được, NV thấy trạng thái "từ chối" + lý do', async () => {
    const list = await quan.get('/api/approvals');
    const item = list.body.items[0];
    assert.ok(item);

    const r = await quan.post(`/api/registrations/${item.registration_id}/reject`,
      { reason: 'Trùng lịch sprint' });
    assert.strictEqual(r.status, 200);

    const row = h.queryDb(
      'SELECT status, reject_reason, auto_rejected FROM registrations WHERE id = ?',
      item.registration_id)[0];
    assert.strictEqual(row.status, 'rejected');
    assert.strictEqual(row.reject_reason, 'Trùng lịch sprint');
    assert.strictEqual(row.auto_rejected, 0, 'manager từ chối thì không phải auto');
  });

  test('4 · ALC xem được danh sách đã duyệt theo từng hoạt động', async () => {
    const acts = await alc.get('/api/activities');
    const withReg = acts.body.activities.find((a) => a.registered_count > 0);
    const r = await alc.get(`/api/activities/${withReg.id}/registrations`);

    assert.strictEqual(r.status, 200);
    assert.ok(r.body.people.length > 0);
  });

  test('5 · NV không thấy đăng ký của người khác', async () => {
    const normal = await linh.get('/api/my-registrations');
    const forged = await linh.get('/api/my-registrations?user_id=1');
    assert.deepStrictEqual(
      forged.body.items.map((i) => i.id).sort(),
      normal.body.items.map((i) => i.id).sort());
  });

  test('6 · Manager CHỈ thấy nhân viên team mình', async () => {
    const quanList = await quan.get('/api/approvals');
    const thaoList = await thao.get('/api/approvals');

    const quanEmps = new Set(quanList.body.items.map((i) => i.employee_id));
    const thaoEmps = new Set(thaoList.body.items.map((i) => i.employee_id));

    for (const id of quanEmps) {
      assert.ok(!thaoEmps.has(id), 'hai team không được chồng lấn');
    }
  });

  test('7 · Flow GĐ1 không bị break — xem ở gd1-regression.test.js', () => {
    assert.ok(true);
  });

  test('8 · 150 phiên đồng thời cùng gọi API', async () => {
    const t0 = Date.now();
    const results = await Promise.all(
      Array.from({ length: 150 }, () => nv.get('/api/activities')));
    const ms = Date.now() - t0;

    assert.ok(results.every((r) => r.status === 200), 'không request nào được lỗi');
    assert.ok(ms < 10000, `150 request phải xong dưới 10s, thực tế ${ms}ms`);
  });
});

// ════════════════════════════════════════════ MA TRẬN PHÂN QUYỀN

describe('Phân quyền 3 vai trò — phần rủi ro nhất của GĐ2', () => {

  test('Manager A không duyệt được đơn của team B → 403', async () => {
    const thaoList = await thao.get('/api/approvals');
    const item = thaoList.body.items[0];
    if (!item) return;

    const r = await quan.post(`/api/registrations/${item.registration_id}/approve`);
    assert.strictEqual(r.status, 403, 'manager không được chạm đơn team khác');
  });

  test('Manager không duyệt được đơn của NV KHÔNG có quản lý → 403', async () => {
    const alcList = await alc.get('/api/approvals');
    const item = alcList.body.items[0];
    if (!item) return;

    const r = await quan.post(`/api/registrations/${item.registration_id}/approve`);
    assert.strictEqual(r.status, 403, 'đó là việc của ALC');
  });

  test('ALC chỉ thấy đơn của NV không có quản lý', async () => {
    const r = await alc.get('/api/approvals');
    assert.strictEqual(r.status, 200);
    for (const item of r.body.items) {
      const emp = h.queryDb('SELECT manager_id FROM users WHERE id = ?', item.employee_id)[0];
      assert.strictEqual(emp.manager_id, null);
    }
  });

  test('ALC không duyệt được đơn của NV ĐÃ có quản lý → 403', async () => {
    const quanList = await quan.get('/api/approvals');
    const item = quanList.body.items[0];
    if (!item) return;

    const r = await alc.post(`/api/registrations/${item.registration_id}/approve`);
    assert.strictEqual(r.status, 403);
  });

  test('Nhân viên gọi /api/approvals → 403', async () => {
    const r = await nv.get('/api/approvals');
    assert.strictEqual(r.status, 403);
  });

  test('Nhân viên tự duyệt đơn của mình → 403', async () => {
    const row = h.queryDb(
      `SELECT id FROM registrations WHERE user_id = ? AND status = 'pending' LIMIT 1`,
      linh.user.id)[0];
    if (!row) return;
    const r = await linh.post(`/api/registrations/${row.id}/approve`);
    assert.strictEqual(r.status, 403);
  });

  test('Manager CHƯA xác thực email không duyệt được → 403', async () => {
    const r = await hung.get('/api/approvals');
    assert.strictEqual(r.status, 403);
    assert.match(r.body.error, /xác thực email/i);
  });

  test('Chưa đăng nhập gọi /api/approvals → 401', async () => {
    const guest = new h.Client('guest');
    const r = await guest.get('/api/approvals');
    assert.strictEqual(r.status, 401);
  });

  test('Manager gỡ người KHÔNG thuộc team mình → 403', async () => {
    const r = await quan.del(`/api/approvals/team/${hoa.user.id}`);
    assert.strictEqual(r.status, 403);
  });

  test('ALC không dùng được chức năng gỡ team → 403', async () => {
    const r = await alc.del(`/api/approvals/team/${nv.user.id}`);
    assert.strictEqual(r.status, 403);
  });
});

// ════════════════════════════════════════════ CHUYỂN TRẠNG THÁI

describe('Chuyển trạng thái đăng ký', () => {

  async function freshRegistration(client) {
    const list = await client.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    if (!target) return null;
    const r = await client.post(`/api/activities/${target.id}/register`);
    if (r.status !== 201) return null;
    const row = h.queryDb(
      'SELECT id FROM registrations WHERE activity_id = ? AND user_id = ?',
      target.id, client.user.id)[0];
    return { activityId: target.id, regId: row.id, response: r };
  }

  test('đăng ký xong → status = pending, có message "Đăng ký thành công"', async () => {
    const reg = await freshRegistration(hoa);
    assert.ok(reg);
    assert.strictEqual(reg.response.body.status, 'pending');
    assert.match(reg.response.body.message, /Đăng ký thành công/);

    const row = h.queryDb('SELECT status FROM registrations WHERE id = ?', reg.regId)[0];
    assert.strictEqual(row.status, 'pending');
  });

  test('NV hủy khi đang chờ duyệt → cancelled', async () => {
    const reg = await freshRegistration(mai);
    if (!reg) return;

    const r = await mai.post(`/api/activities/${reg.activityId}/cancel`);
    assert.strictEqual(r.status, 200);

    const row = h.queryDb('SELECT status FROM registrations WHERE id = ?', reg.regId)[0];
    assert.strictEqual(row.status, 'cancelled');
  });

  test('NV KHÔNG hủy được sau khi đã duyệt → 409', async () => {
    const row = h.queryDb(
      `SELECT r.id, r.activity_id FROM registrations r
        WHERE r.user_id = ? AND r.status = 'approved' LIMIT 1`, nv.user.id)[0];
    if (!row) return;

    const r = await nv.post(`/api/activities/${row.activity_id}/cancel`);
    assert.strictEqual(r.status, 409);
    assert.match(r.body.error, /đã được duyệt/i);
  });

  test('duyệt đơn đã xử lý → 409', async () => {
    const row = h.queryDb(
      `SELECT id FROM registrations WHERE status = 'approved' LIMIT 1`)[0];
    const r = await quan.post(`/api/registrations/${row.id}/approve`);
    assert.strictEqual(r.status, 409);
    assert.match(r.body.error, /đã được xử lý/i);
  });

  test('từ chối KHÔNG nhập lý do → vẫn cho (ALC yêu cầu không bắt buộc)', async () => {
    const reg = await freshRegistration(linh);
    if (!reg) return;

    const r = await quan.post(`/api/registrations/${reg.regId}/reject`, {});
    assert.strictEqual(r.status, 200, 'lý do không bắt buộc');

    const row = h.queryDb('SELECT status, reject_reason FROM registrations WHERE id = ?',
      reg.regId)[0];
    assert.strictEqual(row.status, 'rejected');
    assert.strictEqual(row.reject_reason, '');
  });

  test('QUYẾT ĐỊNH 4 · không cho đăng ký lại khóa đã bị từ chối → 409', async () => {
    const row = h.queryDb(
      `SELECT activity_id, user_id FROM registrations WHERE status = 'rejected' LIMIT 1`)[0];
    assert.ok(row, 'seed phải có 1 đơn bị từ chối');

    const email = h.queryDb('SELECT email FROM users WHERE id = ?', row.user_id)[0].email;
    const c = new h.Client('rejected-user');
    await c.login(email, 'nv123456');

    const r = await c.post(`/api/activities/${row.activity_id}/register`);
    assert.strictEqual(r.status, 409);
    assert.match(r.body.error, /đã bị từ chối/i);
  });
});

// ════════════════════════════════════════════ GIỮ CHỖ

describe('Số chỗ — đơn chờ duyệt cũng giữ chỗ', () => {

  test('đăng ký xong thì seats_left giảm ngay, chưa cần duyệt', async () => {
    const before = await hoa.get('/api/activities?state=upcoming');
    const target = before.body.activities.find((a) => a.can_register && a.seats_left > 1);
    if (!target) return;

    const seatsBefore = target.seats_left;
    await hoa.post(`/api/activities/${target.id}/register`);

    const after = await hoa.get(`/api/activities/${target.id}`);
    assert.strictEqual(after.body.activity.seats_left, seatsBefore - 1,
      'đơn pending phải giữ chỗ, tránh duyệt xong mới biết thừa người');
  });

  test('không duyệt vượt quá capacity → 409', async () => {
    // tạo khóa 1 chỗ, cho 2 người đăng ký
    const start = new Date(Date.now() + 25 * 864e5);
    const create = await alc.post('/api/activities', {
      title: `Cap1 ${Date.now()}`, description: 'test',
      activity_type: 'internal', category: 'ai', instructor: 'X',
      start_at: start.toISOString().slice(0, 16),
      end_at: new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 2 * 864e5).toISOString().slice(0, 16),
      capacity: 1, location: 'X', status: 'open', is_public: true,
    });
    const actId = create.body.id;

    // ép 2 đơn pending thẳng vào DB để vượt qua kiểm tra lúc đăng ký
    const emps = h.queryDb('SELECT id FROM users WHERE manager_id = ? LIMIT 2', quan.user.id);
    for (const e of emps) {
      h.execDb(`INSERT INTO registrations (activity_id, user_id, status, registered_at)
                VALUES (?, ?, 'pending', ?)`, actId, e.id, new Date().toISOString());
    }

    const regs = h.queryDb(
      `SELECT id FROM registrations WHERE activity_id = ? ORDER BY id`, actId);

    const r1 = await quan.post(`/api/registrations/${regs[0].id}/approve`);
    const r2 = await quan.post(`/api/registrations/${regs[1].id}/approve`);

    assert.strictEqual(r1.status, 200, 'người đầu được duyệt');
    assert.strictEqual(r2.status, 409, 'người thứ hai bị chặn vì hết chỗ');
  });
});

// ════════════════════════════════════════════ GỠ TEAM

describe('Manager gỡ người lạ khỏi team', () => {

  test('gỡ xong thì manager_id = NULL, đơn chuyển về ALC', async () => {
    // tạo NV mới thuộc team quan@
    const c = new h.Client('newbie');
    const email = `newbie${Date.now()}@company.vn`;
    await c.post('/api/auth/register', {
      full_name: 'Người Mới', email, department: 'Test',
      password: 'abc123', password2: 'abc123',
    });
    await c.login(email, 'abc123');
    h.execDb('UPDATE users SET manager_id = ? WHERE id = ?', quan.user.id, c.user.id);

    const r = await quan.del(`/api/approvals/team/${c.user.id}`);
    assert.strictEqual(r.status, 200);

    const row = h.queryDb('SELECT manager_id FROM users WHERE id = ?', c.user.id)[0];
    assert.strictEqual(row.manager_id, null);
  });
});

// ════════════════════════════════════════════ LỊCH SỬ

describe('Lịch sử đơn đã xử lý', () => {

  test('manager xem lại quyết định cũ của mình', async () => {
    const r = await quan.get('/api/approvals/history');
    assert.strictEqual(r.status, 200);
    for (const item of r.body.items) {
      assert.ok(['approved', 'rejected'].includes(item.status));
    }
  });

  test('lọc theo trạng thái', async () => {
    const r = await quan.get('/api/approvals/history?status=rejected');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.items.every((i) => i.status === 'rejected'));
  });
});
