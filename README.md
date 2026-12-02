# ALC Academy — Hệ thống quản lý đào tạo nội bộ

Web app cho sprint GĐ1 + GĐ2, dựng theo `Sprint brief Giai đoạn 1.xlsx`, kết quả
phỏng vấn ALC và các quyết định nghiệp vụ chốt ngày 16/11/2026.

---

## Chạy

```bash
node server.js
```

Mở http://localhost:4321

**Không cần `npm install`** — zero dependency, chỉ dùng Node built-ins (`node:http`, `node:sqlite`, `node:crypto`, `node:test`). Yêu cầu **Node 22+** (vì `node:sqlite`). Máy này đang chạy Node 26.

Database SQLite tự tạo ở `data.db` lần chạy đầu, kèm dữ liệu mẫu. Muốn làm lại từ đầu:

```bash
rm -f data.db data.db-wal data.db-shm && node server.js
```

### Biến môi trường

| Biến | Mặc định | Dùng để |
|---|---|---|
| `PORT` | `4321` | Đổi cổng |
| `DB_PATH` | `./data.db` | Trỏ sang database khác (test dùng cái này) |
| `MAIL_MODE` | `console` | `console` in email ra terminal; `resend` gửi thật |
| `RESEND_API_KEY` | — | Khóa API khi `MAIL_MODE=resend` |
| `BASE_URL` | `http://localhost:4321` | Địa chỉ trong link xác thực gửi qua email |
| `NO_SCHEDULER` | — | Đặt `1` để tắt job nhắc hạn / tự từ chối |

---

## Chạy test

```bash
node --test "test/*.test.js"
```

**140 ca, chạy hết trong ~3 giây.** Mỗi file test dựng server thật trên cổng riêng và database riêng, gọi API qua HTTP rồi kiểm lại bằng truy vấn DB trực tiếp — không gọi hàm nội bộ, vì chỉ ẩn nút ở UI thì gọi thẳng API vẫn lọt.

| File | Ca | Nội dung |
|---|---:|---|
| `test/gd1-regression.test.js` | 45 | 5 DoD brief GĐ1 + phân quyền + 15 nhánh ngoại lệ — đảm bảo GĐ2 không phá GĐ1 |
| `test/gd2-duyet.test.js` | 29 | 8 tiêu chí DoD GĐ2, phân quyền 3 vai trò, chuyển trạng thái, giữ chỗ |
| `test/gd2-dangky-xacthuc.test.js` | 66 | Tự khai quản lý, xác thực email, scheduler, màn S10 |

---

## Tài khoản demo

| Vai trò | Email | Mật khẩu |
|---|---|---|
| **ALC (L&D)** | `alc@company.vn` | `alc123456` |
| **Quản lý** (đã xác thực) | `quan@company.vn` | `nv123456` |
| **Quản lý** (đã xác thực) | `thao@company.vn` | `nv123456` |
| **Quản lý** (CHƯA xác thực) | `hung@company.vn` | `nv123456` |
| **Nhân viên** | `nv@company.vn` | `nv123456` |

Nhân viên khác (cùng mật khẩu `nv123456`): `linh@` (Tester), `duc@` (PM), `hoa@` (BA), `tuan@` (BrSE), `mai@` (Designer — **cố tình không có quản lý** để thử nhánh ALC duyệt thay).

`hung@` để thử nhánh manager chưa xác thực email: không duyệt được đơn, không hiện trong dropdown chọn quản lý.

Tự đăng ký được ở màn S0 với **email `@company.vn`**, chọn vai trò Nhân viên hoặc Quản lý. Quyền ALC không tự đăng ký được.

---

## Màn hình

| ID | Màn hình | NV | Quản lý | ALC |
|---|---|:---:|:---:|:---:|
| S0 | Đăng nhập / Đăng ký (chọn vai trò + quản lý) | ✅ | ✅ | ✅ |
| S1 | Dashboard | ✅ | ✅ | ✅ |
| S2 | Danh sách hoạt động (NV/QL: card · ALC: bảng + lịch tháng) | ✅ | ✅ | ✅ |
| S3 | Chi tiết hoạt động + nút Đăng ký | ✅ | ✅ | 👁 |
| S4 | Đăng ký của tôi + biểu đồ lộ trình | ✅ | ✅ | — |
| S5 | Form tạo / sửa hoạt động | — | — | ✅ |
| S6 | Nguyện vọng đào tạo | ✅ | ✅ | ✅ |
| S7 | Chi tiết khóa + người đăng ký + xuất CSV | — | — | ✅ |
| **S8** | **Duyệt đăng ký** (chờ duyệt / đã xử lý) | — | ✅ | ✅ |
| S9 | Cài đặt tài khoản (NV đổi quản lý được) | ✅ | ✅ | ✅ |
| **S10** | **Nhân sự & quản lý** | — | — | ✅ |

---

## GĐ2 — bốn quyết định nghiệp vụ

Phỏng vấn ALC cho thấy bước thiếu là **phê duyệt đăng ký**: ALC đang báo tay cho 4 nhóm, và người bị từ chối hay bị quên nhất — vì người được duyệt còn được thêm vào group chat, còn người bị từ chối không để lại dấu vết nào.

| # | Câu hỏi | Quyết định | Code ở đâu |
|---|---|---|---|
| 1 | `manager_id` lấy từ đâu? | **Tự khai khi đăng ký**, manager phải xác thực email | `POST /api/auth/register`, `mailer.js`, `GET /api/verify` |
| 2 | Nhân viên không có quản lý? | **ALC duyệt thay** | `canReview()`, `reviewerScope()` trong `server.js` |
| 3 | Manager quên duyệt? | **Nhắc trước 2 ngày, quá hạn tự từ chối** | `scheduler.js` |
| 4 | Bị từ chối rồi đăng ký lại? | **Không cho** | `POST /api/activities/:id/register` |

### Trạng thái đăng ký

```
Đăng ký  →  "Đăng ký thành công!"  →  Chờ phê duyệt  →  Đã đăng ký
                                            │
                                            ├─ Quản lý từ chối  → Bị từ chối (kèm lý do)
                                            ├─ Quá hạn          → Bị từ chối (tự động)
                                            └─ NV tự rút        → Đã hủy
```

Đơn **chờ duyệt cũng giữ chỗ** — tránh cảnh duyệt xong mới biết thừa người.
Rút đơn chỉ được khi còn `Chờ phê duyệt`; đã duyệt rồi thì phải báo quản lý.

### Ai duyệt đơn của ai

```
Nhân viên có quản lý ĐÃ xác thực    →  quản lý đó duyệt
Nhân viên không khai quản lý        →  ALC duyệt
Nhân viên có quản lý CHƯA xác thực  →  ALC duyệt   ← nếu bỏ sót nhánh này, đơn treo
```

Nhánh thứ 3 là lỗ hổng phát hiện khi code: manager chưa xác thực bị chặn 403, mà ALC lại lọc theo `manager_id IS NULL` nên không thấy đơn — đơn nằm đó tới khi scheduler tự từ chối, đúng cái GĐ2 phải giải. Đã sửa trong `ALC_SCOPE_SQL`.

---

## Cấu trúc

```
fde-training-portal/
├── server.js          API + phân quyền + static (~1250 dòng)
├── db.js              Schema SQLite + seed dữ liệu mẫu
├── migrations.js      Đổi schema có đánh số bản, chạy đúng một lần
├── mailer.js          Gửi email qua HTTP API, mặc định in ra console
├── scheduler.js       Job mỗi giờ: nhắc hạn + tự từ chối quá hạn
├── data.db            Tự sinh, không commit
├── test/
│   ├── helpers.js     Dựng server test, Client giữ cookie, truy vấn DB
│   └── *.test.js      140 ca
└── public/
    ├── index.html     Shell
    ├── style.css      Design system
    ├── icons.js       48 icon line-art tự dựng
    ├── app.js         State, router, API client, layout
    └── screens.js     S0 → S10
```

### Vì sao có `migrations.js`

GĐ1 dùng `CREATE TABLE IF NOT EXISTS` nên thêm **bảng** thì tự chạy, nhưng thêm **cột** hoặc đổi **CHECK** phải ALTER tay. SQLite lại không ALTER được CHECK → phải tạo bảng mới, copy dữ liệu, đổi tên. Bảng `schema_version` ghi lại bản nào đã chạy, mỗi migration chạy đúng một lần.

Migration v1 đã kiểm trên cả database trống lẫn database dựng theo đúng hình dạng GĐ1. Dữ liệu cũ `status = 'registered'` được chuyển thành `'approved'`.

### Vì sao email không dùng nodemailer

Cả dự án zero-dependency. `mailer.js` gọi HTTP API của nhà cung cấp (Resend) bằng `fetch` có sẵn trong Node — không cần SMTP, không thêm package. Chưa cấu hình khóa API thì chạy chế độ `console`: in email ra terminal, demo được ngay.

---

## Phân quyền

Kiểm ở **server trên từng route**, không chỉ ẩn menu ở UI:

- `requireAuth()` — chưa đăng nhập → 401
- `requireALC()` — NV hoặc quản lý gọi route ALC → 403
- `requireReviewer()` — chỉ ALC, hoặc **manager đã xác thực email**, mới duyệt được
- `canReview()` — manager A không chạm được đơn của team B → 403
- `/api/my-registrations` **không đọc `user_id` từ client**, luôn lấy từ session
- `PATCH /api/me` **bỏ qua field `role`** — không ai tự nâng quyền
- `POST /api/auth/register` chỉ nhận `employee` / `manager`, **không bao giờ `alc`**
- `GET /api/managers` công khai nhưng chỉ trả `id`, `full_name`, `department` — không lộ email

---

## Kết quả kiểm thử

### 5 tiêu chí DoD brief GĐ1

| Tiêu chí | Kết quả |
|---|:---:|
| NV đăng nhập được, xem được danh sách hoạt động | ✅ |
| NV đăng ký được, trạng thái hiện đúng | ✅ |
| Không đăng ký hai lần cùng một hoạt động | ✅ |
| ALC đăng nhập được, xem được danh sách người đăng ký | ✅ |
| NV chỉ thấy đăng ký của mình | ✅ |

### 8 tiêu chí DoD GĐ2

| Tiêu chí | Kết quả |
|---|:---:|
| NV đăng ký → trạng thái `Chờ phê duyệt`, người duyệt nhận thông báo | ✅ |
| Quản lý duyệt → NV thành `Đã đăng ký` và nhận thông báo | ✅ |
| Quản lý từ chối → NV nhận thông báo kèm lý do | ✅ |
| Quản lý A không duyệt được đơn team B | ✅ |
| NV không có quản lý → ALC duyệt thay | ✅ |
| Bị từ chối rồi không đăng ký lại được | ✅ |
| Đơn chờ duyệt vẫn giữ chỗ | ✅ |
| **150 request đồng thời không vượt số chỗ** | ✅ |

### Nhánh ngoại lệ

Race condition (6 người tranh 3 chỗ), NV gọi route ALC, ALC giảm số chỗ dưới số đã đăng ký, xóa hoạt động đã có người đăng ký, email ngoài tên miền, tự đăng ký kèm `role: "alc"`, sửa thời gian hoạt động đã có người, token xác thực hết hạn / dùng lại, gửi lại link quá nhanh (429), tự chọn mình làm quản lý — **tất cả có ca test riêng**.

---

## Giao diện

Bán Tối Giản Công Nghệ: nền vàng nhạt `#FDF8E7` + dot grid xám mờ, màu chủ đạo đen / trắng / xanh lá đậm `#1B4D2E`. Logo 4 khối vuông. Icon line-art tự dựng, nét 1.9. Grid system chia khối cho 5 danh mục: Frontend, Backend, DevOps, Soft Skills, AI Skill.

Font dùng system stack (`-apple-system` / `Segoe UI` / `Helvetica Neue`) — không quá mảnh, hiển thị tiếng Việt tốt, không phải tải font ngoài.

---

## Giới hạn

**Không build** (v2 bổ sung): waitlist · tự kiểm tra điều kiện tham gia · e-learning · app mobile riêng · đồng bộ HR system · đa ngôn ngữ · chấm điểm/chứng chỉ · kéo-thả trên lịch.

**Không build** (brief GĐ1 ghi "Ngoài scope", GĐ2 chỉ mở phần duyệt): tracking tiến độ học · báo cáo thống kê.

Hai loại khóa (trong công ty / nhân viên mới) **chỉ khác nhãn và màu**, luồng xử lý giống nhau. Form tạo khóa đã bỏ lựa chọn này.

**Chưa production-ready:** session lưu trong RAM (restart là mất), chưa có HTTPS, chưa có rate limit toàn cục, chưa có CSRF token. Scheduler chạy trong cùng tiến trình server — chạy nhiều instance sẽ nhắc trùng. Đủ để demo và nghiệm thu DoD.

---

## Quy tắc nghiệp vụ

| Quy tắc | Chi tiết |
|---|---|
| **Đang diễn ra = chỉ xem** | Hoạt động đã bắt đầu không nhận đăng ký mới. Chặn ở cả UI và server |
| **Đơn chờ giữ chỗ** | `pending` và `approved` đều tính vào số chỗ đã dùng |
| **Rút đơn** | Chỉ khi còn `Chờ phê duyệt`. Đã duyệt rồi thì phải báo quản lý |
| **Từ chối không cần lý do** | ALC yêu cầu để trống được, nhưng UI khuyến khích ghi |
| **Nhắc một lần mỗi khóa** | `activities.reminded_at` chặn nhắc trùng, dù job chạy mỗi giờ |
| **Không tự duyệt thay** | Quá hạn thì **từ chối**, không approve — duyệt là quyết định nhân sự |
| **Công khai / không công khai** | ALC bật tắt ở form S5. Người đã đăng ký vẫn giữ nguyên |
| **Cuối tuần không xếp lịch** | Lịch bắt đầu từ Thứ 2; ô T7/CN tô xám |
| **Chức danh** | Dev, Tester/QA, BrSE, PM, BA, Designer, DevOps, Khác |
