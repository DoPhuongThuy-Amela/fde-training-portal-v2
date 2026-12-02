'use strict';
/**
 * GĐ3 — Kịch bản bổ sung bao phủ các hạng mục chưa được kiểm trong 3 file trước:
 *   Meta API · Dashboard S1 · Chi tiết hoạt động S3 · Calendar ALC
 *   Nguyện vọng CRUD đầy đủ · Cài đặt tài khoản S9 · Quản lý hoạt động S5/S7
 *   My registrations structure · Hủy đơn edge cases · Thông báo cấu trúc
 *
 * Chạy: node --test "test/*.test.js"
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const h = require('./helpers');

let alc, nv, quan, duc, hoa, mai;

before(async () => {
  await h.startServer();
  [alc, nv, quan, duc, hoa, mai] = await Promise.all(
    ['alc', 'nv', 'quan', 'duc', 'hoa', 'mai'].map(h.loginAs)
  );
});

after(() => h.stopServer());

// ════════════════════════════════════════════ META API

describe('Meta API', () => {

  test('GET /api/meta không cần đăng nhập → 200', async () => {
    const r = await fetch(`${h.BASE}/api/meta`);
    assert.strictEqual(r.status, 200);
    const d = await r.json();
    assert.ok(Array.isArray(d.categories) && d.categories.length === 5, '5 danh mục');
    assert.ok(Array.isArray(d.job_roles) && d.job_roles.length >= 7, 'ít nhất 7 chức danh');
  });

  test('categories gồm đúng 5 mục chuẩn', async () => {
    const d = await (await fetch(`${h.BASE}/api/meta`)).json();
    for (const c of ['frontend', 'backend', 'devops', 'softskills', 'ai']) {
      assert.ok(d.categories.includes(c), `thiếu danh mục ${c}`);
    }
  });
});

// ════════════════════════════════════════════ DASHBOARD (S1)

describe('Dashboard (S1)', () => {

  test('NV: role đúng, có stats 4 con số', async () => {
    const r = await nv.get('/api/dashboard');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.role, 'employee');
    for (const k of ['my_pending', 'my_approved', 'my_ongoing', 'my_finished']) {
      assert.strictEqual(typeof r.body.stats[k], 'number', `thiếu stats.${k}`);
    }
  });

  test('NV: upcoming chỉ có khóa can_register = true', async () => {
    const r = await nv.get('/api/dashboard');
    assert.ok(Array.isArray(r.body.upcoming), 'upcoming phải là mảng');
    assert.ok(r.body.upcoming.every((a) => a.can_register),
      'dashboard.upcoming chỉ hiện khóa đăng ký được');
  });

  test('Manager đã xác thực: có pending_approvals', async () => {
    const r = await quan.get('/api/dashboard');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.role, 'manager');
    assert.strictEqual(typeof r.body.pending_approvals, 'number',
      'quản lý đã xác thực phải thấy số đơn chờ duyệt');
  });

  test('ALC: role=alc, có stats.total_activities, stats.total_registrations, whats_new', async () => {
    const r = await alc.get('/api/dashboard');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.role, 'alc');
    for (const k of ['total_activities', 'open_activities', 'total_registrations', 'nearly_full']) {
      assert.strictEqual(typeof r.body.stats[k], 'number', `thiếu stats.${k}`);
    }
    assert.ok(Array.isArray(r.body.whats_new), 'whats_new phải là mảng');
    assert.strictEqual(typeof r.body.pending_approvals, 'number');
  });

  test('chưa đăng nhập → 401', async () => {
    const r = await new h.Client('anon').get('/api/dashboard');
    assert.strictEqual(r.status, 401);
  });
});

// ════════════════════════════════════════════ CHI TIẾT HOẠT ĐỘNG (S3)

describe('Chi tiết hoạt động (S3)', () => {

  test('GET /api/activities/:id → 200, đủ trường cần thiết', async () => {
    const list = await nv.get('/api/activities');
    const a0 = list.body.activities[0];
    assert.ok(a0, 'seed phải có ít nhất 1 hoạt động');

    const r = await nv.get(`/api/activities/${a0.id}`);
    assert.strictEqual(r.status, 200);
    const a = r.body.activity;
    for (const f of ['id', 'title', 'description', 'category', 'capacity',
                     'registered_count', 'seats_left', 'start_at', 'end_at',
                     'register_deadline', 'is_public', 'status', 'time_state']) {
      assert.ok(f in a, `chi tiết hoạt động thiếu trường ${f}`);
    }
  });

  test('ID không tồn tại → 404', async () => {
    const r = await nv.get('/api/activities/999999');
    assert.strictEqual(r.status, 404);
  });

  test('response kèm theo role của người gọi', async () => {
    const list = await alc.get('/api/activities');
    const a0 = list.body.activities[0];
    const r = await alc.get(`/api/activities/${a0.id}`);
    assert.strictEqual(r.body.role, 'alc');
  });

  test('chưa đăng nhập → 401', async () => {
    const r = await new h.Client('anon').get('/api/activities/1');
    assert.strictEqual(r.status, 401);
  });
});

// ════════════════════════════════════════════ CALENDAR — ALC

describe('Calendar (ALC — S2 lịch tháng)', () => {

  test('ALC gọi /api/calendar → 200, có year, month, activities', async () => {
    const r = await alc.get('/api/calendar');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(typeof r.body.year, 'number');
    assert.strictEqual(typeof r.body.month, 'number');
    assert.ok(Array.isArray(r.body.activities));
  });

  test('?year=2050&month=1 → tháng trống, trả mảng rỗng', async () => {
    const r = await alc.get('/api/calendar?year=2050&month=1');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.year, 2050);
    assert.strictEqual(r.body.month, 1);
    assert.strictEqual(r.body.activities.length, 0, 'tháng 1/2050 không có khóa nào');
  });

  test('hoạt động tạo trong tháng 6/2027 xuất hiện đúng lịch', async () => {
    const start = new Date('2027-06-10T09:00:00.000Z');
    const create = await alc.post('/api/activities', {
      title: `Calendar-test-${Date.now()}`, description: 'test',
      activity_type: 'internal', category: 'frontend', instructor: 'GV',
      start_at: start.toISOString().slice(0, 16),
      end_at:   new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 5 * 864e5).toISOString().slice(0, 16),
      capacity: 10, location: 'TP.HCM', status: 'open', is_public: true,
    });
    assert.strictEqual(create.status, 201);
    const actId = create.body.id;

    const r = await alc.get('/api/calendar?year=2027&month=6');
    assert.ok(r.body.activities.some((a) => a.id === actId),
      'khóa vừa tạo phải xuất hiện trong lịch tháng 6/2027');

    await alc.del(`/api/activities/${actId}`);
  });

  test('NV gọi /api/calendar → 403', async () => {
    const r = await nv.get('/api/calendar');
    assert.strictEqual(r.status, 403);
  });

  test('Manager gọi /api/calendar → 403', async () => {
    const r = await quan.get('/api/calendar');
    assert.strictEqual(r.status, 403);
  });
});

// ════════════════════════════════════════════ NGUYỆN VỌNG — CRUD đầy đủ

describe('Nguyện vọng đào tạo — CRUD đầy đủ (S6)', () => {

  test('NV xóa nguyện vọng CỦA MÌNH → 200, bản ghi biến mất khỏi DB', async () => {
    const w = await duc.post('/api/wishes', {
      topic: `Xóa được ${Date.now()}`, category: 'ai', reason: 'tự xóa',
    });
    assert.strictEqual(w.status, 201);

    const del = await duc.del(`/api/wishes/${w.body.id}`);
    assert.strictEqual(del.status, 200);

    const rows = h.queryDb('SELECT id FROM wishes WHERE id = ?', w.body.id);
    assert.strictEqual(rows.length, 0, 'bản ghi phải biến mất khỏi DB');
  });

  test('xóa nguyện vọng không tồn tại → 404', async () => {
    const r = await duc.del('/api/wishes/999999');
    assert.strictEqual(r.status, 404);
  });

  test('NV chỉ thấy nguyện vọng của chính mình', async () => {
    // hoa gửi 1 nguyện vọng
    await hoa.post('/api/wishes', {
      topic: `Hoa riêng ${Date.now()}`, category: 'softskills',
    });

    // duc lấy danh sách — không được thấy của hoa
    const r = await duc.get('/api/wishes');
    assert.strictEqual(r.status, 200);
    // Kiểm bằng DB: tất cả wish duc thấy phải thuộc duc
    for (const w of r.body.items) {
      const [row] = h.queryDb('SELECT user_id FROM wishes WHERE id = ?', w.id);
      assert.strictEqual(row.user_id, duc.user.id,
        'duc không được thấy nguyện vọng của người khác');
    }
  });

  test('ALC thấy nhiều hơn NV (thấy tất cả)', async () => {
    const rAlc = await alc.get('/api/wishes');
    const rNv  = await nv.get('/api/wishes');
    assert.ok(rAlc.body.items.length >= rNv.body.items.length,
      'ALC phải thấy ít nhất nhiều bằng NV');
  });

  test('ALC thấy full_name và department của người gửi', async () => {
    const r = await alc.get('/api/wishes');
    if (r.body.items.length) {
      assert.ok('full_name' in r.body.items[0], 'ALC phải thấy tên người gửi');
      assert.ok('department' in r.body.items[0], 'ALC phải thấy bộ phận');
    }
  });

  test('ALC có counts theo trạng thái', async () => {
    const r = await alc.get('/api/wishes');
    assert.ok(r.body.counts !== null, 'ALC phải có counts');
    assert.strictEqual(typeof r.body.counts.pending, 'number');
  });

  test('NV gọi POST reply → 403 (chỉ ALC mới reply)', async () => {
    const w = await hoa.post('/api/wishes', {
      topic: `NV reply ${Date.now()}`, category: 'backend',
    });
    const r = await hoa.post(`/api/wishes/${w.body.id}/reply`, {
      status: 'noted', reply: 'hack',
    });
    assert.strictEqual(r.status, 403);
  });

  test('ALC xóa nguyện vọng của NV → 200', async () => {
    const w = await hoa.post('/api/wishes', {
      topic: `ALC-xoa ${Date.now()}`, category: 'ai',
    });
    assert.strictEqual(w.status, 201);
    const del = await alc.del(`/api/wishes/${w.body.id}`);
    assert.strictEqual(del.status, 200);
  });

  test('reply "planned" → NV nhận thông báo', async () => {
    const w = await hoa.post('/api/wishes', {
      topic: `Planned ${Date.now()}`, category: 'devops',
    });
    const before = (await hoa.get('/api/notifications')).body.unread;

    await alc.post(`/api/wishes/${w.body.id}/reply`, {
      status: 'planned', reply: 'Sẽ tổ chức Q4',
    });

    const after = (await hoa.get('/api/notifications')).body.unread;
    assert.ok(after > before, 'hoa phải nhận thông báo khi ALC cập nhật nguyện vọng');
  });

  test('wish được reply "done" → GET trả status=done', async () => {
    const w = await mai.post('/api/wishes', {
      topic: `Done ${Date.now()}`, category: 'softskills',
    });
    await alc.post(`/api/wishes/${w.body.id}/reply`, {
      status: 'done', reply: 'Đã có khóa tương ứng',
    });

    const r = await mai.get('/api/wishes');
    const found = r.body.items.find((x) => x.id === w.body.id);
    assert.strictEqual(found.status, 'done');
    assert.strictEqual(found.reply, 'Đã có khóa tương ứng');
  });
});

// ════════════════════════════════════════════ CÀI ĐẶT TÀI KHOẢN (S9)

describe('Cài đặt tài khoản (S9)', () => {

  test('PATCH /api/me: đổi tên → 200, DB cập nhật', async () => {
    const newName = `Duc Mới ${Date.now()}`;
    const r = await duc.patch('/api/me', { full_name: newName });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.full_name, newName);

    const [row] = h.queryDb('SELECT full_name FROM users WHERE id = ?', duc.user.id);
    assert.strictEqual(row.full_name, newName);
  });

  test('PATCH /api/me: đổi job_role hợp lệ → cập nhật', async () => {
    const r = await duc.patch('/api/me', { full_name: duc.user.full_name, job_role: 'tester' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.job_role, 'tester');
  });

  test('PATCH /api/me: gửi kèm role=alc → server bỏ qua, vẫn employee', async () => {
    const r = await hoa.patch('/api/me', { full_name: hoa.user.full_name, role: 'alc' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.role, 'employee', 'server bỏ qua field role');
  });

  test('POST /api/me/password: đổi thành công → đăng nhập lại bằng mật khẩu mới được', async () => {
    const c = new h.Client('pwtest');
    const email = `pwtest.${Date.now()}@company.vn`;
    await c.post('/api/auth/register', {
      full_name: 'PwTest', email, department: 'Test',
      password: 'old123456', password2: 'old123456',
    });

    const r = await c.post('/api/me/password', {
      current: 'old123456', next: 'new789012', next2: 'new789012',
    });
    assert.strictEqual(r.status, 200);

    // Đăng nhập được bằng mật khẩu mới
    const login = await new h.Client('new').request('POST', '/api/auth/login',
      { email, password: 'new789012' });
    assert.strictEqual(login.status, 200, 'phải đăng nhập được bằng mật khẩu mới');

    // Mật khẩu cũ không còn hợp lệ
    const oldLogin = await new h.Client('old').request('POST', '/api/auth/login',
      { email, password: 'old123456' });
    assert.strictEqual(oldLogin.status, 401, 'mật khẩu cũ không còn hợp lệ');
  });

  test('POST /api/me/password: mật khẩu mới < 6 ký tự → 400', async () => {
    const r = await hoa.post('/api/me/password', {
      current: 'nv123456', next: 'abc', next2: 'abc',
    });
    assert.strictEqual(r.status, 400);
    assert.match(r.body.error, /6 ký tự/i);
  });

  test('chưa đăng nhập PATCH /api/me → 401', async () => {
    const r = await new h.Client('anon').patch('/api/me', { full_name: 'X' });
    assert.strictEqual(r.status, 401);
  });
});

// ════════════════════════════════════════════ QUẢN LÝ HOẠT ĐỘNG (S5/S7)

describe('Quản lý hoạt động — luồng thành công (S5/S7)', () => {

  let testActId;

  function makeActivity(overrides = {}) {
    const start = new Date(Date.now() + 40 * 864e5);
    return {
      title: `Test act ${Date.now()}`,
      description: 'Test description',
      activity_type: 'internal',
      category: 'backend',
      instructor: 'Giảng viên A',
      start_at: start.toISOString().slice(0, 16),
      end_at: new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 3 * 864e5).toISOString().slice(0, 16),
      capacity: 20,
      location: 'Phòng họp A',
      status: 'open',
      is_public: true,
      ...overrides,
    };
  }

  test('ALC tạo khóa mới → 201, DB có bản ghi', async () => {
    const r = await alc.post('/api/activities', makeActivity({ title: 'Khóa tạo mới test' }));
    assert.strictEqual(r.status, 201);
    assert.strictEqual(typeof r.body.id, 'number');
    testActId = r.body.id;

    const [row] = h.queryDb('SELECT title, capacity FROM activities WHERE id = ?', testActId);
    assert.strictEqual(row.title, 'Khóa tạo mới test');
    assert.strictEqual(row.capacity, 20);
  });

  test('ALC sửa khóa → 200, DB cập nhật tên và số chỗ', async () => {
    assert.ok(testActId);
    const updated = makeActivity({ title: 'Khóa đã sửa', capacity: 15 });
    const r = await alc.put(`/api/activities/${testActId}`, updated);
    assert.strictEqual(r.status, 200);

    const [row] = h.queryDb('SELECT title, capacity FROM activities WHERE id = ?', testActId);
    assert.strictEqual(row.title, 'Khóa đã sửa');
    assert.strictEqual(row.capacity, 15);
  });

  test('ALC đóng khóa → status=closed, NV không đăng ký được', async () => {
    assert.ok(testActId);
    const r = await alc.post(`/api/activities/${testActId}/status`, { status: 'closed' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.status, 'closed');

    const reg = await nv.post(`/api/activities/${testActId}/register`);
    assert.strictEqual(reg.status, 409);
    assert.match(reg.body.error, /đóng/i);
  });

  test('ALC mở lại khóa → status=open', async () => {
    assert.ok(testActId);
    const r = await alc.post(`/api/activities/${testActId}/status`, { status: 'open' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.status, 'open');
  });

  test('ALC xem danh sách người đăng ký → đủ trường', async () => {
    assert.ok(testActId);
    // nv đăng ký vào khóa mở lại
    const reg = await nv.post(`/api/activities/${testActId}/register`);
    assert.strictEqual(reg.status, 201, 'nv phải đăng ký được');

    const r = await alc.get(`/api/activities/${testActId}/registrations`);
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.people.length >= 1);
    for (const f of ['full_name', 'email', 'department']) {
      assert.ok(f in r.body.people[0], `danh sách đăng ký thiếu trường ${f}`);
    }
  });

  test('ALC xóa khóa không có người đăng ký (pending/approved) → 200', async () => {
    // Tạo khóa sạch, không ai đăng ký
    const create = await alc.post('/api/activities', makeActivity({ title: 'Xóa được' }));
    assert.strictEqual(create.status, 201);
    const id = create.body.id;

    const del = await alc.del(`/api/activities/${id}`);
    assert.strictEqual(del.status, 200);

    const rows = h.queryDb('SELECT id FROM activities WHERE id = ?', id);
    assert.strictEqual(rows.length, 0, 'khóa phải biến mất khỏi DB');
  });

  test('PUT khóa không tồn tại → 404', async () => {
    const r = await alc.put('/api/activities/999999', makeActivity());
    assert.strictEqual(r.status, 404);
  });

  test('NV tạo hoạt động → 403', async () => {
    const r = await nv.post('/api/activities', makeActivity());
    assert.strictEqual(r.status, 403);
  });
});

// ════════════════════════════════════════════ HỦY ĐƠN — EDGE CASES

describe('Hủy đơn — các trường hợp đặc biệt', () => {

  test('hủy đơn ĐÃ ĐƯỢC DUYỆT → 409', async () => {
    // mai không có quản lý → ALC duyệt được
    const list = await mai.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    assert.ok(target, 'cần ít nhất 1 khóa đăng ký được');

    const reg = await mai.post(`/api/activities/${target.id}/register`);
    assert.strictEqual(reg.status, 201);

    // Dùng execDb để set approved trực tiếp — tránh vướng phân quyền ALC
    h.execDb(
      `UPDATE registrations SET status='approved', reviewed_by=1, reviewed_at=?
        WHERE activity_id=? AND user_id=? AND status='pending'`,
      new Date().toISOString(), target.id, mai.user.id
    );

    const cancel = await mai.post(`/api/activities/${target.id}/cancel`);
    assert.strictEqual(cancel.status, 409);
    assert.match(cancel.body.error, /đã được duyệt/i);
  });

  test('hủy khi chưa đăng ký → 404', async () => {
    // Tạo tài khoản mới để chắc chắn chưa có đơn nào
    const c = new h.Client('fresh-cancel');
    await c.post('/api/auth/register', {
      full_name: 'Fresh Cancel', email: `fresh.cancel.${Date.now()}@company.vn`,
      department: 'Test', password: 'abc123', password2: 'abc123',
    });

    // Dùng activity 1 (seed) — user mới chắc chắn chưa đăng ký
    const r = await c.post('/api/activities/1/cancel');
    assert.strictEqual(r.status, 404);
  });
});

// ════════════════════════════════════════════ MY REGISTRATIONS — CẤU TRÚC

describe('Đăng ký của tôi — cấu trúc response (S4)', () => {

  test('có summary với đủ 6 trường', async () => {
    const r = await nv.get('/api/my-registrations');
    assert.strictEqual(r.status, 200);
    for (const k of ['total', 'pending', 'rejected', 'ongoing', 'upcoming', 'finished']) {
      assert.strictEqual(typeof r.body.summary[k], 'number', `thiếu summary.${k}`);
    }
  });

  test('summary.total = số items', async () => {
    const r = await nv.get('/api/my-registrations');
    assert.strictEqual(r.body.summary.total, r.body.items.length);
  });

  test('mỗi item có reg_status và registered_at', async () => {
    const r = await nv.get('/api/my-registrations');
    if (r.body.items.length) {
      assert.ok('reg_status' in r.body.items[0], 'cần trường reg_status');
      assert.ok('registered_at' in r.body.items[0], 'cần trường registered_at');
    }
  });

  test('chỉ trả pending/approved/rejected — không lộ cancelled', async () => {
    // Cho duc đăng ký rồi hủy
    const list = await duc.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    if (!target) return;

    await duc.post(`/api/activities/${target.id}/register`);
    await duc.post(`/api/activities/${target.id}/cancel`);

    const r = await duc.get('/api/my-registrations');
    assert.ok(!r.body.items.some((i) => i.reg_status === 'cancelled'),
      'đơn đã hủy không xuất hiện trong my-registrations');
  });
});

// ════════════════════════════════════════════ THÔNG BÁO

describe('Thông báo in-app — cấu trúc đầy đủ', () => {

  test('GET /api/notifications: có items array và unread count', async () => {
    const r = await nv.get('/api/notifications');
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.body.items));
    assert.strictEqual(typeof r.body.unread, 'number');
  });

  test('mỗi thông báo có title, content, is_read, created_at', async () => {
    // Trigger 1 thông báo bằng đăng ký mới
    const list = await hoa.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    if (!target) return;
    await hoa.post(`/api/activities/${target.id}/register`);

    const r = await hoa.get('/api/notifications');
    assert.strictEqual(r.status, 200);
    if (r.body.items.length) {
      const n = r.body.items[0];
      for (const f of ['title', 'content', 'is_read', 'created_at']) {
        assert.ok(f in n, `thông báo thiếu trường ${f}`);
      }
    }
  });

  test('POST /api/notifications/read đánh dấu hết → unread = 0', async () => {
    // Đảm bảo có ít nhất 1 thông báo chưa đọc (đăng ký sẽ tạo 1 thông báo)
    const list = await duc.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    if (target) await duc.post(`/api/activities/${target.id}/register`);

    await duc.post('/api/notifications/read');
    const r = await duc.get('/api/notifications');
    assert.strictEqual(r.body.unread, 0, 'sau khi đánh dấu đọc hết thì unread = 0');
  });

  test('chưa đăng nhập → 401', async () => {
    const r = await new h.Client('anon').get('/api/notifications');
    assert.strictEqual(r.status, 401);
  });
});
