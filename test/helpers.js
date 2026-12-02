'use strict';
/**
 * Hạ tầng test — dựng server thật trên cổng riêng, DB riêng.
 *
 * Nguyên tắc:
 *   - Test gọi API THẬT qua HTTP, không gọi hàm trực tiếp.
 *     Lý do: tài liệu 06 yêu cầu kiểm phân quyền bằng cách gọi API,
 *     vì chỉ ẩn nút ở UI thì gọi API trực tiếp vẫn lọt.
 *   - Mỗi lần chạy dùng DB mới → test không phụ thuộc thứ tự.
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

/**
 * Mỗi FILE test chạy trong tiến trình riêng của node:test, nên phải có
 * cổng và DB riêng — nếu không hai file sẽ tranh nhau cổng 4399.
 * Dùng PID làm hậu tố: ổn định trong một tiến trình, khác nhau giữa các file.
 */
const TEST_PORT = 4400 + (process.pid % 500);
const TEST_DB = path.join(ROOT, `test-data-${process.pid}.db`);
const BASE = `http://localhost:${TEST_PORT}`;

let serverProc = null;

/** stdout của server — email ở chế độ console in vào đây */
const serverLog = [];

/**
 * Đợi và lấy token xác thực từ email vừa in ra stdout.
 * Dùng cho test luồng "manager tự khai → nhận link → bấm xác thực".
 */
async function waitForVerifyToken(email, timeoutMs = 3000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const text = serverLog.join('');
    // Lấy token của ĐÚNG email này: cắt log từ dòng "Đến: <email>" trở đi
    const at = text.lastIndexOf('Đến:      ' + email);
    if (at !== -1) {
      const m = text.slice(at).match(/token=([a-f0-9]{64})/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Không thấy link xác thực gửi tới ${email} sau ${timeoutMs}ms`);
}

/** Xóa DB test cũ để mỗi lần chạy là dữ liệu sạch */
function cleanDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = TEST_DB + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

/** Khởi động server test, đợi tới khi nhận request */
async function startServer() {
  cleanDb();
  serverProc = spawn('node', ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DB_PATH: TEST_DB,
      // Scheduler tắt: job chạy ngầm sẽ đổi trạng thái đơn giữa lúc test kiểm.
      // Test scheduler gọi runOnce() trực tiếp thay vì chờ interval.
      NO_SCHEDULER: '1',
      // Email in ra console, không gọi mạng
      MAIL_MODE: 'console',
      BASE_URL: BASE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProc.stderr.on('data', (d) => {
    const s = String(d);
    if (!s.includes('ExperimentalWarning')) process.stderr.write('[server] ' + s);
  });

  // MAIL_MODE=console in email ra stdout → test lấy được link xác thực thật
  serverLog.length = 0;
  serverProc.stdout.on('data', (d) => { serverLog.push(String(d)); });

  // đợi server sẵn sàng, tối đa 10 giây
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(BASE + '/api/meta');
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('Server test không khởi động được sau 10 giây');
}

function stopServer() {
  if (serverProc) {
    serverProc.kill('SIGKILL');
    serverProc = null;
  }
  cleanDb();
}

/**
 * Client giữ cookie riêng cho từng phiên.
 * Mỗi vai trò dùng một client → test được phân quyền chéo.
 */
class Client {
  constructor(label = '') {
    this.cookie = '';
    this.label = label;
  }

  async request(method, url, body) {
    const opt = { method, headers: {} };
    if (this.cookie) opt.headers.Cookie = this.cookie;
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    const res = await fetch(BASE + url, opt);

    const setCookie = res.headers.getSetCookie?.() || [];
    for (const c of setCookie) {
      const m = c.match(/^sid=([^;]*)/);
      if (m) this.cookie = m[1] ? `sid=${m[1]}` : '';
    }

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('json') ? await res.json() : await res.text();
    return { status: res.status, body: data };
  }

  get(url)          { return this.request('GET', url); }
  post(url, body)   { return this.request('POST', url, body ?? {}); }
  put(url, body)    { return this.request('PUT', url, body); }
  patch(url, body)  { return this.request('PATCH', url, body); }
  del(url)          { return this.request('DELETE', url); }

  async login(email, password) {
    const r = await this.post('/api/auth/login', { email, password });
    if (r.status !== 200) throw new Error(`Đăng nhập thất bại (${this.label}): ${JSON.stringify(r.body)}`);
    this.user = r.body.user;
    return r.body.user;
  }
}

/** Truy vấn DB test trực tiếp — để kiểm kết quả thật, không chỉ tin response */
function queryDb(sql, ...params) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(TEST_DB, { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function execDb(sql, ...params) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(TEST_DB);
  try {
    return db.prepare(sql).run(...params);
  } finally {
    db.close();
  }
}

/** Tài khoản có sẵn trong seed */
const ACCOUNTS = {
  alc:  { email: 'alc@company.vn', password: 'alc123456' },
  // 3 quản lý: quan@ và thao@ đã xác thực, hung@ CHƯA (test nhánh chặn)
  quan: { email: 'quan@company.vn', password: 'nv123456' },
  thao: { email: 'thao@company.vn', password: 'nv123456' },
  hung: { email: 'hung@company.vn', password: 'nv123456' },
  nv:   { email: 'nv@company.vn',  password: 'nv123456' },
  linh: { email: 'linh@company.vn', password: 'nv123456' },
  duc:  { email: 'duc@company.vn',  password: 'nv123456' },
  hoa:  { email: 'hoa@company.vn',  password: 'nv123456' },
  tuan: { email: 'tuan@company.vn', password: 'nv123456' },
  mai:  { email: 'mai@company.vn',  password: 'nv123456' },
};

async function loginAs(key) {
  const c = new Client(key);
  await c.login(ACCOUNTS[key].email, ACCOUNTS[key].password);
  return c;
}

module.exports = {
  BASE, TEST_DB, TEST_PORT,
  startServer, stopServer,
  Client, loginAs, ACCOUNTS,
  queryDb, execDb,
  serverLog, waitForVerifyToken,
};
