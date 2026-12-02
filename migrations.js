'use strict';
/**
 * Cơ chế migration đơn giản — tài liệu 03 mục 10.
 *
 * Vì sao cần: GĐ1 dùng CREATE TABLE IF NOT EXISTS nên thêm BẢNG thì tự chạy,
 * nhưng thêm CỘT hoặc đổi CHECK phải ALTER tay. Không có cơ chế này thì
 * mỗi lần đổi schema lại phải nhớ chạy lệnh gì, dễ sót.
 *
 * Cách hoạt động: bảng schema_version lưu số bản đã chạy.
 * Mỗi migration chạy đúng một lần, theo thứ tự.
 */

function currentVersion(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_version (
    version    INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_version').get();
  return row.v || 0;
}

/** Cột đã tồn tại chưa — tránh lỗi khi chạy lại trên DB đã migrate */
function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all()
    .some((c) => c.name === column);
}

const MIGRATIONS = [
  {
    version: 1,
    name: 'GĐ2 — vai trò manager, trạng thái duyệt, xác thực email',
    up(db) {
      // ---- users: thêm manager_id, is_verified, mở rộng role ----
      // SQLite không ALTER được CHECK → tạo bảng mới rồi copy
      db.exec(`
        CREATE TABLE users_new (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          email         TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          full_name     TEXT NOT NULL,
          department    TEXT NOT NULL DEFAULT '',
          job_role      TEXT NOT NULL DEFAULT 'other',
          role          TEXT NOT NULL DEFAULT 'employee'
                        CHECK (role IN ('employee','manager','alc')),
          manager_id    INTEGER REFERENCES users(id),
          is_verified   INTEGER NOT NULL DEFAULT 1,
          created_at    TEXT NOT NULL
        );

        INSERT INTO users_new (id, email, password_hash, full_name, department,
                               job_role, role, manager_id, is_verified, created_at)
        SELECT id, email, password_hash, full_name, department,
               job_role, role, NULL, 1, created_at
          FROM users;

        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);

      // ---- registrations: thêm 4 cột, mở rộng status ----
      db.exec(`
        CREATE TABLE registrations_new (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          activity_id   INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
          user_id       INTEGER NOT NULL REFERENCES users(id),
          status        TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','approved','rejected','cancelled')),
          reject_reason TEXT NOT NULL DEFAULT '',
          reviewed_by   INTEGER REFERENCES users(id),
          reviewed_at   TEXT,
          auto_rejected INTEGER NOT NULL DEFAULT 0,
          registered_at TEXT NOT NULL,
          UNIQUE (activity_id, user_id)
        );

        -- Dữ liệu GĐ1: 'registered' coi như đã được duyệt
        INSERT INTO registrations_new (id, activity_id, user_id, status,
                                       reject_reason, reviewed_by, reviewed_at,
                                       auto_rejected, registered_at)
        SELECT id, activity_id, user_id,
               CASE status WHEN 'registered' THEN 'approved' ELSE status END,
               '', NULL, NULL, 0, registered_at
          FROM registrations;

        DROP TABLE registrations;
        ALTER TABLE registrations_new RENAME TO registrations;
      `);

      // ---- activities: chống nhắc trùng ----
      if (!hasColumn(db, 'activities', 'reminded_at')) {
        db.exec(`ALTER TABLE activities ADD COLUMN reminded_at TEXT`);
      }

      // ---- bảng mới: token xác thực vai trò quản lý ----
      db.exec(`
        CREATE TABLE IF NOT EXISTS verify_tokens (
          token      TEXT PRIMARY KEY,
          user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          purpose    TEXT NOT NULL DEFAULT 'manager_role',
          expires_at TEXT NOT NULL,
          used_at    TEXT,
          created_at TEXT NOT NULL
        );
      `);

      // ---- chỉ mục ----
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_reg_activity  ON registrations(activity_id);
        CREATE INDEX IF NOT EXISTS idx_reg_user      ON registrations(user_id);
        CREATE INDEX IF NOT EXISTS idx_reg_status    ON registrations(status, activity_id);
        CREATE INDEX IF NOT EXISTS idx_user_manager  ON users(manager_id);
        CREATE INDEX IF NOT EXISTS idx_user_role     ON users(role, is_verified);
        CREATE INDEX IF NOT EXISTS idx_token_user    ON verify_tokens(user_id);
      `);
    },
  },
  {
    version: 2,
    name: 'v2 — UNIQUE constraint wishes(user_id, topic)',
    up(db) {
      db.exec(`
        CREATE TABLE wishes_new (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id       INTEGER NOT NULL REFERENCES users(id),
          topic         TEXT NOT NULL,
          category      TEXT NOT NULL,
          reason        TEXT NOT NULL DEFAULT '',
          status        TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','noted','planned','declined','done')),
          reply         TEXT NOT NULL DEFAULT '',
          replied_by    INTEGER REFERENCES users(id),
          replied_at    TEXT,
          created_at    TEXT NOT NULL,
          UNIQUE (user_id, topic)
        );

        INSERT OR IGNORE INTO wishes_new SELECT * FROM wishes;
        DROP TABLE wishes;
        ALTER TABLE wishes_new RENAME TO wishes;
      `);
      db.exec(`CREATE INDEX IF NOT EXISTS idx_wish_user ON wishes(user_id)`);
    },
  },
  {
    version: 3,
    name: 'v3 — activities: thêm cột format và target_roles',
    up(db) {
      if (!hasColumn(db, 'activities', 'format')) {
        db.exec(`ALTER TABLE activities ADD COLUMN format TEXT NOT NULL DEFAULT ''`);
      }
      if (!hasColumn(db, 'activities', 'target_roles')) {
        db.exec(`ALTER TABLE activities ADD COLUMN target_roles TEXT NOT NULL DEFAULT ''`);
      }
    },
  },
];

function runMigrations(db) {
  const from = currentVersion(db);
  const pending = MIGRATIONS.filter((m) => m.version > from);
  if (!pending.length) return { from, to: from, applied: [] };

  const applied = [];
  for (const m of pending) {
    // FK phải tắt khi DROP/RENAME bảng, nếu không SQLite từ chối
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      m.up(db);
      db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)')
        .run(m.version, new Date().toISOString());
      db.exec('COMMIT');
      applied.push(`v${m.version}: ${m.name}`);
    } catch (e) {
      db.exec('ROLLBACK');
      throw new Error(`Migration v${m.version} thất bại: ${e.message}`);
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  }
  return { from, to: currentVersion(db), applied };
}

module.exports = { runMigrations, currentVersion, MIGRATIONS };
