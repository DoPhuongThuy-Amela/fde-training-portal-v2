# Changelog — fde-training-portal v2

> Tổng hợp các bug được Sơn report và các điểm cải thiện đã thực hiện trong version 2.
> Ngày cập nhật: 2026-12-02

---

## Cross-test Report — Nguyễn Vũ Trạc Sơn (18–19/11/2026)

> File gốc: `[Nguyễn Vũ Trạc Sơn] Bug report Cross test GĐ2.xlsx`  
> 8 kịch bản kiểm thử: **2 Pass · 6 Fail**. Kết quả xử lý từng lỗi:

| Mã lỗi | Mô tả ngắn | Trạng thái |
|--------|------------|------------|
| BUG-THUY-01 | S3 hiển thị "Đã đăng ký" thay vì "Chờ duyệt" khi đơn `pending` | ✅ Đã sửa |
| BUG-THUY-02 | Nút "Hủy" vẫn hiện khi đơn đã được duyệt (`approved`) | ✅ Đã sửa |
| BUG-THUY-03 | S3 hiển thị "Đã đăng ký" thay vì "Bị từ chối" khi đơn `rejected` | ✅ Đã sửa |
| BUG-THUY-04 | S7 không phân biệt được đơn "Chờ duyệt" và "Đã duyệt" trong bảng | ✅ Đã sửa |
| BUG-THUY-05 | Nhân viên tự đổi quản lý của mình qua API | ✅ Đã sửa |
| BUG-THUY-06 | Quản lý thấy nút đăng ký nhưng server không cho phép | ✅ Đã sửa |

---

### BUG-THUY-01 · S3: hiển thị sai trạng thái khi đơn "Chờ duyệt"

**Lỗi:** Màn chi tiết khóa học (S3) hiện "Đã đăng ký" thay vì "Chờ duyệt" khi đơn ở trạng thái `pending`.

**Sửa:** Nút trạng thái trên S3 hiển thị đúng theo `my_registration.status`:
- `pending` → `Chờ duyệt` (icon đồng hồ cát, nút disabled)
- `approved` → `Đã được duyệt` (icon check, xanh, disabled)
- `rejected` → `Bị từ chối` (icon X, đỏ, disabled)

---

### BUG-THUY-02 · S3: nút "Hủy đăng ký" vẫn hiện sau khi đơn được duyệt

**Lỗi:** Nút "Hủy đăng ký" xuất hiện ngay cả khi đơn đã ở trạng thái `approved`, gây nhầm lẫn và có thể hủy nhầm đơn đã duyệt.

**Sửa:** Nút hủy chỉ hiện khi đơn đang `pending` **và** khóa học chưa kết thúc:
```js
const cancelBtn = rs === 'pending' && a.time_state !== 'finished' ? '...' : '';
```

---

### BUG-THUY-03 · S3: hiển thị sai trạng thái khi đơn bị từ chối

**Lỗi:** S3 vẫn hiển thị "Đã đăng ký" khi đơn ở trạng thái `rejected`, không cho nhân viên biết đơn đã bị từ chối.

**Sửa:** Cùng với BUG-THUY-01 — logic phân nhánh theo `status`. Khi `rejected`, màn S3 hiển thị thêm:
- Nút "Bị từ chối" (đỏ, disabled)
- Card "Đăng ký của bạn" có dòng **Lý do từ chối** nếu reviewer có ghi lý do

---

### BUG-THUY-04 · S7: bảng danh sách đăng ký không phân biệt trạng thái

**Lỗi (Checklist Gate 2 item #4):** Màn S7 (ALC xem danh sách đăng ký theo khóa) hiển thị cả đơn `pending` và `approved` trong cùng một bảng mà không có cột trạng thái, không thể lọc riêng.

**Sửa:**
- Bảng S7 đã có cột **Trạng thái** hiển thị badge `Chờ duyệt` / `Đã duyệt` cho từng dòng.
- Thêm 3 nút filter nhanh trong toolbar: **Tất cả · Chờ duyệt · Đã duyệt** — lọc kết hợp với ô tìm kiếm văn bản.
- File CSV export cũng có cột Trạng thái tương ứng.

---

### BUG-THUY-05 · Nhân viên tự đổi quản lý qua API

**Lỗi:** Endpoint `PATCH /api/me` cho phép nhân viên truyền `manager_id` và tự gán quản lý cho mình, bỏ qua quy trình phân công chính thức.

**Sửa:** Bỏ toàn bộ logic cho phép employee tự gán `manager_id` trong `PATCH /api/me`. Field `manager_id` trong request body bị bỏ qua hoàn toàn — giá trị hiện tại của người dùng được giữ nguyên. Việc thay đổi quản lý phải thực hiện qua ALC bằng endpoint riêng.

---

### BUG-THUY-06 · Quản lý thấy nút đăng ký nhưng bị chặn ở server

**Lỗi (phiên bản cũ):** UI hiển thị nút "Đăng ký" cho quản lý, nhưng server chặn không cho đăng ký → quản lý nhấn nút rồi thấy lỗi.

**Sửa:** Server hiện chỉ chặn ALC (`role === 'alc'`) khỏi đăng ký học; quản lý được phép đăng ký bình thường. NAV của role `manager` có cả S2 (Hoạt động) và S4 (Đăng ký của tôi) — UI và server nhất quán.

---

## Bug Fixes (nội bộ)

### BUG-01 · Không hủy đăng ký được khi đơn đang "Chờ phê duyệt"

**Mô tả:** Nhân viên đã đăng ký khóa học (đơn ở trạng thái `pending` — chờ quản lý duyệt) không thể hủy đăng ký. Nút "Hủy đăng ký" không xuất hiện hoặc không hoạt động cho đơn `pending`.

**Nguyên nhân:** Logic hiển thị nút hủy chỉ cho phép trạng thái `registered`; đơn `pending` bị bỏ sót.

**Sửa:** Cho phép hủy đơn ở cả hai trạng thái `registered` và `pending`. Khi hủy đơn `pending`, hệ thống cập nhật trạng thái thành `cancelled` và thông báo cho người dùng bằng toast.

---

### BUG-02 · Popup xác nhận hủy đăng ký không hiện tên khóa học

**Mô tả:** Popup hỏi xác nhận khi hủy đăng ký không nhắc tên khóa học, gây nhầm lẫn khi người dùng có nhiều đăng ký.

**Sửa:** Popup xác nhận hiển thị đúng tên khóa học trong câu hỏi:  
*"Bạn muốn hủy đăng ký khóa «[Tên khóa học]»?"*

---

## Cải thiện (Improvements)

### IMP-01 · Màn tạo khóa học (S5) — Danh mục mới

**Yêu cầu (Sơn):** Thêm hai danh mục vào dropdown khi tạo khóa:

| Key | Nhãn hiển thị | Mô tả |
|-----|---------------|-------|
| `process` | Quy trình | Quy trình, workflow, vận hành |
| `other` | Khác | Chủ đề khác |

**Thực hiện:**
- Thêm vào `CATEGORY_KEYS` trong `db.js` và `CATEGORIES` trong `icons.js`.
- Icon cho `process`: route · Icon cho `other`: grid.
- Calendar legend cập nhật màu tương ứng.

---

### IMP-02 · Màn tạo khóa học (S5) — Địa điểm thành dropdown

**Yêu cầu (Sơn):** Trường Địa điểm đổi từ ô nhập tự do sang dropdown cố định.

**Các lựa chọn:**

| Giá trị | Hiển thị |
|---------|----------|
| *(trống)* | — Chưa xác định — |
| `Thấu` | Thấu |
| `Hợp` | Hợp |
| `Tinh` | Tinh |
| `Vượng` | Vượng |

**Thực hiện:** Thay `<input type="text">` bằng `<select>` trong form S5. Màn chi tiết S3 hiển thị giá trị được chọn.

---

### IMP-03 · Màn tạo khóa học (S5) — Thêm trường Hình thức

**Yêu cầu (Sơn):** Thêm trường chọn hình thức tổ chức khóa học.

**Các lựa chọn:**

| Key | Nhãn |
|-----|------|
| *(trống)* | Chưa xác định |
| `online` | Online |
| `in-person` | Trực tiếp |
| `hybrid` | Kết hợp |

**Thực hiện:**
- Thêm cột `format TEXT NOT NULL DEFAULT ''` vào bảng `activities` qua migration v3.
- Validate server: từ chối giá trị ngoài danh sách.
- Hiển thị ở màn chi tiết S3 trong phần thông tin khóa.

---

### IMP-04 · Màn tạo khóa học (S5) — Thêm trường Vị trí (Dành cho)

**Yêu cầu (Sơn):** Thêm multi-select checkbox chọn vị trí/chức danh mà khóa học hướng đến. Để trống = dành cho tất cả.

**Các lựa chọn:**  
BOD · AL · PM · Developer · Tester · BrSE · Comtor · ALC · HR · Marketing · Sale · Account

**Thực hiện:**
- Thêm cột `target_roles TEXT NOT NULL DEFAULT ''` vào `activities` (lưu dạng chuỗi phân cách bởi dấu phẩy, ví dụ: `"pm,developer,tester"`).
- Giao diện: checkbox dạng pill có thể chọn nhiều, tự động bỏ chọn khi click lại.
- Validate server: từ chối vai trò không hợp lệ.
- Hiển thị ở màn chi tiết S3: `"Dành cho: PM, Developer, Tester"` (trống = hiển thị "Tất cả").

---

### IMP-05 · Màn tạo khóa học (S5) — Rich Text Editor cho Mô tả

**Yêu cầu (Sơn):** Phần mô tả khóa học hỗ trợ định dạng văn bản phong phú: upload ảnh, gắn link, in đậm/nghiêng/gạch chân, danh sách.

**Thực hiện:**
- Tích hợp **Quill.js v1.3.7** (CDN, không cần build).
- Toolbar: `H2 / H3 · Bold · Italic · Underline · Danh sách có số · Danh sách gạch đầu dòng · Link · Ảnh · Xoá định dạng`.
- Ảnh được upload dưới dạng base64 (không cần endpoint riêng).
- Nội dung lưu dạng HTML trong cột `description`.
- Màn chi tiết S3 render HTML với class `.ql-view` (có style riêng cho heading, paragraph, list, link, image).
- Validate: báo lỗi nếu nội dung trống hoặc chỉ có `<p><br></p>`.

---

### IMP-06 · Màn Nhân sự & quản lý (S10) — Thêm thanh tìm kiếm

**Yêu cầu (Sơn):** Màn S10 thiếu chỗ tìm kiếm nhân sự.

**Thực hiện:**
- Thêm thanh tìm kiếm ngay giữa hàng stat-tile và bảng danh sách.
- Lọc theo: Tên · Email · Phòng ban · Chức danh.
- Lọc client-side theo thời gian thực (`oninput`), cập nhật số đếm bên cạnh.
- Tương thích với tất cả filter tile đang chọn (Tổng, Quản lý, Chưa xác thực email, …).

---

## Migration DB (v3)

Áp dụng tự động khi khởi động server lần đầu sau cập nhật:

```sql
ALTER TABLE activities ADD COLUMN format      TEXT NOT NULL DEFAULT '';
ALTER TABLE activities ADD COLUMN target_roles TEXT NOT NULL DEFAULT '';
```

Dữ liệu cũ không bị ảnh hưởng — cả hai cột mặc định rỗng.
