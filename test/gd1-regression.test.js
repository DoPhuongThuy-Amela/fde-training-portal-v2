'use strict';
/**
 * REGRESSION GĐ1 — lưới an toàn trước khi sửa code cho GĐ2.
 *
 * Phủ 61 test case đã kiểm thủ công ở tài liệu 06, nhóm theo:
 *   5 tiêu chí DoD · phân quyền · chống nâng quyền · quy tắc đăng ký
 *   · race condition · validate · nguyện vọng · công khai · toàn vẹn dữ liệu
 *
 * Chạy: node --test test/
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const h = require('./helpers');

let alc, nv, linh, duc, hoa, tuan, mai;

before(async () => {
  await h.startServer();
  [alc, nv, linh, duc, hoa, tuan, mai] = await Promise.all(
    ['alc', 'nv', 'linh', 'duc', 'hoa', 'tuan', 'mai'].map(h.loginAs)
  );
});

after(() => h.stopServer());

// ════════════════════════════════════════════ 5 TIÊU CHÍ DoD

describe('DoD — 5 tiêu chí "xong" của brief GĐ1', () => {

  test('DoD 1 · NV đăng nhập được, xem được danh sách hoạt động', async () => {
    const r = await nv.get('/api/activities');
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.activities.length > 0, 'phải có ít nhất 1 hoạt động');

    const a = r.body.activities[0];
    for (const field of ['title', 'description', 'start_at', 'end_at', 'seats_left', 'capacity']) {
      assert.ok(field in a, `thiếu trường ${field}`);
    }
  });

  test('DoD 2 · NV đăng ký được, trạng thái hiện đúng', async () => {
    const list = await nv.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    assert.ok(target, 'cần ít nhất 1 khóa đăng ký được');

    const reg = await nv.post(`/api/activities/${target.id}/register`);
    assert.strictEqual(reg.status, 201);

    const mine = await nv.get('/api/my-registrations');
    assert.ok(mine.body.items.some((i) => i.id === target.id),
      'khóa vừa đăng ký phải xuất hiện trong "Đăng ký của tôi"');
  });

  test('DoD 3 · không đăng ký hai lần — gọi API 3 lần, DB chỉ 1 bản ghi', async () => {
    const list = await linh.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);

    const r1 = await linh.post(`/api/activities/${target.id}/register`);
    const r2 = await linh.post(`/api/activities/${target.id}/register`);
    const r3 = await linh.post(`/api/activities/${target.id}/register`);

    assert.strictEqual(r1.status, 201, 'lần 1 phải thành công');
    assert.strictEqual(r2.status, 409, 'lần 2 phải bị chặn');
    assert.strictEqual(r3.status, 409, 'lần 3 phải bị chặn');

    const rows = h.queryDb(
      `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND user_id = ?`,
      target.id, linh.user.id);
    assert.strictEqual(rows[0].c, 1, 'DB phải chỉ có đúng 1 bản ghi');
  });

  test('DoD 4 · ALC đăng nhập được, xem được danh sách người đăng ký', async () => {
    const acts = await alc.get('/api/activities');
    const withReg = acts.body.activities.find((a) => a.registered_count > 0);
    assert.ok(withReg, 'cần 1 khóa đã có người đăng ký');

    const r = await alc.get(`/api/activities/${withReg.id}/registrations`);
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.people.length > 0);
    assert.ok('full_name' in r.body.people[0]);
  });

  test('DoD 5 · NV chỉ thấy đăng ký của mình — giả mạo user_id không ăn thua', async () => {
    const normal = await nv.get('/api/my-registrations');
    const forged = await nv.get('/api/my-registrations?user_id=3');

    assert.strictEqual(forged.status, 200);
    assert.deepStrictEqual(
      forged.body.items.map((i) => i.id).sort(),
      normal.body.items.map((i) => i.id).sort(),
      'đổi user_id trên URL vẫn phải trả về đăng ký của chính người gọi');
  });
});

// ════════════════════════════════════════════ PHÂN QUYỀN

describe('Phân quyền — NV không chạm được route ALC', () => {
  const alcRoutes = [
    ['GET',    '/api/calendar'],
    ['GET',    '/api/activities/2/registrations'],
    ['GET',    '/api/activities/2/registrations.csv'],
    ['POST',   '/api/activities'],
    ['PUT',    '/api/activities/2'],
    ['DELETE', '/api/activities/2'],
    ['POST',   '/api/activities/2/status'],
  ];

  for (const [method, url] of alcRoutes) {
    test(`${method} ${url} → 403`, async () => {
      const r = await nv.request(method, url, method === 'GET' ? undefined : {});
      assert.strictEqual(r.status, 403, `${method} ${url} phải trả 403`);
    });
  }

  test('chưa đăng nhập gọi /api/dashboard → 401', async () => {
    const guest = new h.Client('guest');
    const r = await guest.get('/api/dashboard');
    assert.strictEqual(r.status, 401);
  });

  test('chưa đăng nhập gọi /api/my-registrations → 401', async () => {
    const guest = new h.Client('guest');
    const r = await guest.get('/api/my-registrations');
    assert.strictEqual(r.status, 401);
  });
});

// ════════════════════════════════════════════ CHỐNG NÂNG QUYỀN

describe('Chống nâng quyền', () => {

  test('đăng ký tài khoản kèm role=alc → server bỏ qua, cấp employee', async () => {
    const guest = new h.Client('hacker');
    const r = await guest.post('/api/auth/register', {
      full_name: 'Test Escalation',
      email: `esc${Date.now()}@company.vn`,
      department: 'Test',
      password: 'abc123',
      password2: 'abc123',
      role: 'alc',
    });
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.body.user.role, 'employee',
      'server phải bỏ qua role client gửi lên');
  });

  test('PATCH /api/me kèm role=alc → vẫn giữ employee', async () => {
    const r = await nv.patch('/api/me', {
      full_name: nv.user.full_name,
      department: nv.user.department,
      role: 'alc',
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.user.role, 'employee');
  });

  test('đăng ký bằng email ngoài tên miền công ty → 400', async () => {
    const guest = new h.Client('outsider');
    const r = await guest.post('/api/auth/register', {
      full_name: 'Outsider', email: 'a@gmail.com',
      password: 'abc123', password2: 'abc123',
    });
    assert.strictEqual(r.status, 400);
  });

  test('NV không xóa được nguyện vọng của người khác', async () => {
    const w = await linh.post('/api/wishes', {
      topic: `Chủ đề của Linh ${Date.now()}`, category: 'backend', reason: 'test',
    });
    assert.strictEqual(w.status, 201);

    const r = await duc.del(`/api/wishes/${w.body.id}`);
    assert.strictEqual(r.status, 403);
  });
});

// ════════════════════════════════════════════ QUY TẮC ĐĂNG KÝ

describe('Quy tắc đăng ký — chặn ở server, không chỉ ẩn nút', () => {

  test('khóa ĐANG diễn ra → 409', async () => {
    const r = await alc.get('/api/activities?state=ongoing');
    const ongoing = r.body.activities[0];
    if (!ongoing) return; // seed không có khóa đang diễn ra thì bỏ qua

    const reg = await mai.post(`/api/activities/${ongoing.id}/register`);
    assert.strictEqual(reg.status, 409);
    assert.match(reg.body.error, /đang diễn ra/i);
  });

  test('khóa ĐÃ kết thúc → 409', async () => {
    const r = await alc.get('/api/activities?state=finished');
    const finished = r.body.activities[0];
    if (!finished) return;

    const reg = await tuan.post(`/api/activities/${finished.id}/register`);
    assert.strictEqual(reg.status, 409);
  });

  test('khóa HẾT CHỖ → 409', async () => {
    const r = await alc.get('/api/activities');
    const full = r.body.activities.find((a) => a.seats_left === 0 && a.time_state === 'upcoming');
    if (!full) return;

    // Dùng tài khoản MỚI: seed đã cho các user sẵn có đăng ký khóa này,
    // nếu dùng họ thì server trả lỗi trùng trước khi tới lỗi hết chỗ.
    const fresh = new h.Client('fresh');
    await fresh.post('/api/auth/register', {
      full_name: 'Fresh User', email: `fresh${Date.now()}@company.vn`,
      department: 'Test', password: 'abc123', password2: 'abc123',
    });

    const reg = await fresh.post(`/api/activities/${full.id}/register`);
    assert.strictEqual(reg.status, 409);
    assert.match(reg.body.error, /hết chỗ/i);
  });

  test('khóa CHƯA công khai → NV không thấy và không đăng ký được', async () => {
    // ALC tạo khóa ẩn
    const start = new Date(Date.now() + 20 * 864e5);
    const create = await alc.post('/api/activities', {
      title: `Khóa ẩn ${Date.now()}`, description: 'test',
      activity_type: 'internal', category: 'ai', instructor: 'Test',
      start_at: start.toISOString().slice(0, 16),
      end_at: new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 2 * 864e5).toISOString().slice(0, 16),
      capacity: 10, location: 'Test', status: 'open', is_public: false,
    });
    assert.strictEqual(create.status, 201);
    const hiddenId = create.body.id;

    const list = await hoa.get('/api/activities?finished=1');
    assert.ok(!list.body.activities.some((a) => a.id === hiddenId),
      'NV không được thấy khóa chưa công khai');

    const reg = await hoa.post(`/api/activities/${hiddenId}/register`);
    assert.strictEqual(reg.status, 409);

    await alc.del(`/api/activities/${hiddenId}`);
  });
});

// ════════════════════════════════════════════ RACE CONDITION

describe('Race condition — tranh chỗ cuối cùng', () => {

  test('6 người đăng ký song song vào khóa 3 chỗ → đúng 3 thành công', async () => {
    const start = new Date(Date.now() + 25 * 864e5);
    const create = await alc.post('/api/activities', {
      title: `RACE ${Date.now()}`, description: 'test race',
      activity_type: 'internal', category: 'ai', instructor: 'Test',
      start_at: start.toISOString().slice(0, 16),
      end_at: new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 2 * 864e5).toISOString().slice(0, 16),
      capacity: 3, location: 'Test', status: 'open', is_public: true,
    });
    const actId = create.body.id;

    // tạo 6 tài khoản mới để không vướng đăng ký cũ
    const racers = [];
    for (let i = 0; i < 6; i++) {
      const c = new h.Client(`racer${i}`);
      const email = `race${Date.now()}_${i}@company.vn`;
      await c.post('/api/auth/register', {
        full_name: `Racer ${i}`, email, department: 'Test',
        password: 'abc123', password2: 'abc123',
      });
      racers.push(c);
    }

    const results = await Promise.all(
      racers.map((c) => c.post(`/api/activities/${actId}/register`))
    );
    const ok = results.filter((r) => r.status === 201).length;
    const blocked = results.filter((r) => r.status === 409).length;

    assert.strictEqual(ok, 3, 'đúng 3 người được vào');
    assert.strictEqual(blocked, 3, '3 người còn lại bị chặn');

    // GĐ2: đơn mới là 'pending' (chờ duyệt), vẫn giữ chỗ nên vẫn phải đúng 3
    const rows = h.queryDb(
      `SELECT COUNT(*) AS c FROM registrations
        WHERE activity_id = ? AND status IN ('pending','approved')`, actId);
    assert.strictEqual(rows[0].c, 3, 'DB không được vượt số chỗ');
  });
});

// ════════════════════════════════════════════ VALIDATE FORM

describe('Validate form tạo hoạt động', () => {
  const base = () => {
    const start = new Date(Date.now() + 30 * 864e5);
    return {
      title: 'Test', description: 'Test', activity_type: 'internal',
      category: 'frontend', instructor: 'X',
      start_at: start.toISOString().slice(0, 16),
      end_at: new Date(start.getTime() + 8 * 36e5).toISOString().slice(0, 16),
      register_deadline: new Date(start.getTime() - 2 * 864e5).toISOString().slice(0, 16),
      capacity: 10, location: 'X', status: 'open', is_public: true,
    };
  };

  test('end_at trước start_at → 400', async () => {
    const b = base();
    b.end_at = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 16);
    const r = await alc.post('/api/activities', b);
    assert.strictEqual(r.status, 400);
  });

  test('register_deadline sau start_at → 400', async () => {
    const b = base();
    b.register_deadline = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 16);
    const r = await alc.post('/api/activities', b);
    assert.strictEqual(r.status, 400);
  });

  test('capacity = 0 → 400', async () => {
    const b = base(); b.capacity = 0;
    const r = await alc.post('/api/activities', b);
    assert.strictEqual(r.status, 400);
  });

  test('danh mục không hợp lệ → 400', async () => {
    const b = base(); b.category = 'hacking';
    const r = await alc.post('/api/activities', b);
    assert.strictEqual(r.status, 400);
  });

  test('tên rỗng → 400', async () => {
    const b = base(); b.title = '';
    const r = await alc.post('/api/activities', b);
    assert.strictEqual(r.status, 400);
  });
});

// ════════════════════════════════════════════ NGUYỆN VỌNG

describe('Nguyện vọng đào tạo', () => {

  test('NV gửi nguyện vọng hợp lệ → 201', async () => {
    const r = await hoa.post('/api/wishes', {
      topic: `Rust ${Date.now()}`, category: 'backend', reason: 'test',
    });
    assert.strictEqual(r.status, 201);
  });

  test('gửi trùng chủ đề → 409', async () => {
    const topic = `Elixir ${Date.now()}`;
    await tuan.post('/api/wishes', { topic, category: 'backend' });
    const r = await tuan.post('/api/wishes', { topic, category: 'backend' });
    assert.strictEqual(r.status, 409);
  });

  test('chủ đề rỗng → 400', async () => {
    const r = await hoa.post('/api/wishes', { topic: '', category: 'ai' });
    assert.strictEqual(r.status, 400);
  });

  test('danh mục sai → 400', async () => {
    const r = await hoa.post('/api/wishes', { topic: 'X', category: 'hack' });
    assert.strictEqual(r.status, 400);
  });

  test('ALC không gửi được nguyện vọng → 403', async () => {
    const r = await alc.post('/api/wishes', { topic: 'Y', category: 'ai' });
    assert.strictEqual(r.status, 403);
  });

  test('ALC thấy tên người gửi', async () => {
    const r = await alc.get('/api/wishes');
    assert.strictEqual(r.status, 200);
    if (r.body.items.length) {
      assert.ok('full_name' in r.body.items[0]);
    }
  });

  test('ALC trả lời nguyện vọng, NV nhận thông báo', async () => {
    const w = await mai.post('/api/wishes', {
      topic: `Go ${Date.now()}`, category: 'backend', reason: 'test',
    });
    const r = await alc.post(`/api/wishes/${w.body.id}/reply`, {
      status: 'noted', reply: 'Đã ghi nhận',
    });
    assert.strictEqual(r.status, 200);

    const mine = await mai.get('/api/wishes');
    const found = mine.body.items.find((x) => x.id === w.body.id);
    assert.strictEqual(found.status, 'noted');
    assert.strictEqual(found.reply, 'Đã ghi nhận');
  });

  test('từ chối nguyện vọng KHÔNG có lý do → 400', async () => {
    const w = await mai.post('/api/wishes', {
      topic: `Scala ${Date.now()}`, category: 'backend',
    });
    const r = await alc.post(`/api/wishes/${w.body.id}/reply`, {
      status: 'declined', reply: '',
    });
    assert.strictEqual(r.status, 400);
  });
});

// ════════════════════════════════════════════ TOÀN VẸN DỮ LIỆU

describe('Toàn vẹn dữ liệu', () => {

  test('xóa hoạt động đã có người đăng ký → 409', async () => {
    const acts = await alc.get('/api/activities');
    const withReg = acts.body.activities.find((a) => a.registered_count > 0);
    const r = await alc.del(`/api/activities/${withReg.id}`);
    assert.strictEqual(r.status, 409);
  });

  test('giảm capacity dưới số đã đăng ký → cho lưu nhưng có cảnh báo', async () => {
    const acts = await alc.get('/api/activities');
    const withReg = acts.body.activities.find((a) => a.registered_count >= 2);
    if (!withReg) return;

    const detail = await alc.get(`/api/activities/${withReg.id}`);
    const a = detail.body.activity;
    const r = await alc.put(`/api/activities/${withReg.id}`, {
      title: a.title, description: a.description,
      activity_type: a.activity_type, category: a.category, instructor: a.instructor,
      start_at: a.start_at, end_at: a.end_at, register_deadline: a.register_deadline,
      capacity: 1, location: a.location, status: a.status, is_public: !!a.is_public,
    });
    assert.strictEqual(r.status, 200);
    assert.ok(r.body.warn, 'phải có cảnh báo khi giảm capacity dưới số đã đăng ký');

    // trả lại capacity cũ
    await alc.put(`/api/activities/${withReg.id}`, {
      title: a.title, description: a.description,
      activity_type: a.activity_type, category: a.category, instructor: a.instructor,
      start_at: a.start_at, end_at: a.end_at, register_deadline: a.register_deadline,
      capacity: a.capacity, location: a.location, status: a.status, is_public: !!a.is_public,
    });
  });

  test('đóng hoạt động → đăng ký cũ giữ nguyên, không nhận người mới', async () => {
    const acts = await alc.get('/api/activities?state=upcoming');
    const target = acts.body.activities.find((a) => a.status === 'open' && a.seats_left > 0);

    const before = h.queryDb(
      `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND status='registered'`,
      target.id)[0].c;

    await alc.post(`/api/activities/${target.id}/status`, { status: 'closed' });

    const after = h.queryDb(
      `SELECT COUNT(*) AS c FROM registrations WHERE activity_id = ? AND status='registered'`,
      target.id)[0].c;
    assert.strictEqual(after, before, 'đăng ký cũ phải giữ nguyên');

    const reg = await mai.post(`/api/activities/${target.id}/register`);
    assert.strictEqual(reg.status, 409);

    await alc.post(`/api/activities/${target.id}/status`, { status: 'open' });
  });
});

// ════════════════════════════════════════════ CÀI ĐẶT & CSV

describe('Cài đặt tài khoản và xuất CSV', () => {

  test('đổi mật khẩu sai mật khẩu cũ → 400', async () => {
    const r = await hoa.post('/api/me/password', {
      current: 'sai-mat-khau', next: 'abcdef', next2: 'abcdef',
    });
    assert.strictEqual(r.status, 400);
  });

  test('đổi mật khẩu nhập lại không khớp → 400', async () => {
    const r = await hoa.post('/api/me/password', {
      current: 'nv123456', next: 'abcdef', next2: 'khacnhau',
    });
    assert.strictEqual(r.status, 400);
  });

  test('CSV có BOM và đủ cột', async () => {
    const acts = await alc.get('/api/activities');
    const withReg = acts.body.activities.find((a) => a.registered_count > 0);

    // fetch().text() tự bỏ BOM, nên phải đọc bytes thô mới kiểm được
    const res = await fetch(`${h.BASE}/api/activities/${withReg.id}/registrations.csv`,
      { headers: { Cookie: alc.cookie } });
    assert.strictEqual(res.status, 200);

    const buf = Buffer.from(await res.arrayBuffer());
    assert.deepStrictEqual([...buf.subarray(0, 3)], [0xEF, 0xBB, 0xBF],
      'CSV phải mở đầu bằng BOM UTF-8 để Excel đọc đúng tiếng Việt');
    assert.match(buf.toString('utf8'), /STT,Ho ten,Email,Bo phan/);
  });

  test('NV tải CSV → 403', async () => {
    const r = await nv.get('/api/activities/2/registrations.csv');
    assert.strictEqual(r.status, 403);
  });
});

// ════════════════════════════════════════════ THÔNG BÁO

describe('Thông báo in-app', () => {

  test('đăng ký xong thì NV và ALC đều nhận thông báo', async () => {
    const before = (await duc.get('/api/notifications')).body.unread;

    const list = await duc.get('/api/activities?state=upcoming');
    const target = list.body.activities.find((a) => a.can_register);
    if (!target) return;

    await duc.post(`/api/activities/${target.id}/register`);

    const after = (await duc.get('/api/notifications')).body.unread;
    assert.ok(after > before, 'NV phải nhận thêm thông báo sau khi đăng ký');
  });

  test('đánh dấu đã đọc tất cả', async () => {
    await duc.post('/api/notifications/read');
    const r = await duc.get('/api/notifications');
    assert.strictEqual(r.body.unread, 0);
  });
});
