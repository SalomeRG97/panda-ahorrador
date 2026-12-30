const logger = require('./logger');
const { calculateWeeksForMonth } = require('../utils/date-helpers');

const IGNORABLE_DDL_CODES = new Set([
  'ER_DUP_FIELDNAME',
  'ER_DUP_KEYNAME',
  'ER_CANT_DROP_FIELD_OR_KEY',
  'ER_FK_DUP_NAME',
]);

const TRANSIENT_DB_CODES = new Set([
  'ER_TOO_MANY_USER_CONNECTIONS',
  'ER_CON_COUNT_ERROR',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function queryWithRetry(db, sql, params = [], maxAttempts = 6, baseDelayMs = 1500) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await db.query(sql, params);
    } catch (err) {
      lastError = err;
      const isTransient =
        TRANSIENT_DB_CODES.has(err?.code) ||
        err?.errno === 1226 ||
        err?.errno === 1040 ||
        /max_user_connections|Too many connections|ETIMEDOUT|ECONNRESET/i.test(err?.message || '');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }

      const waitMs = attempt * baseDelayMs;
      logger.warn(
        `[Migrations] Conexión ocupada en CleverCloud (${err.code || err.message}). Reintentando en ${waitMs}ms (${attempt}/${maxAttempts})...`
      );
      await sleep(waitMs);
    }
  }
  throw lastError;
}

async function execIdempotentDdl(db, sql, baseDelayMs = 1500) {
  try {
    await queryWithRetry(db, sql, [], 6, baseDelayMs);
  } catch (err) {
    if (IGNORABLE_DDL_CODES.has(err?.code)) {
      return;
    }
    throw err;
  }
}

async function columnExists(db, tableName, columnName, baseDelayMs = 1500) {
  const [rows] = await queryWithRetry(
    db,
    `SELECT COUNT(*) AS c
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName],
    6,
    baseDelayMs
  );
  return Number(rows?.[0]?.c || 0) > 0;
}

async function indexExists(db, tableName, indexName, baseDelayMs = 1500) {
  const [rows] = await queryWithRetry(
    db,
    `SELECT COUNT(*) AS c
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [tableName, indexName],
    6,
    baseDelayMs
  );
  return Number(rows?.[0]?.c || 0) > 0;
}

/**
 * Ejecuta de manera secuencial, atómica por sentencia e idempotente todas las
 * migraciones versionadas usando el pool compartido (1 conexión activa a la vez,
 * respetando el límite estricto de 5 conexiones de CleverCloud durante deploys en Render).
 */
async function runStartupMigrations(db, options = {}) {
  const baseDelayMs = Number(options.retryDelayMs ?? 1500);
  const q = (sql, params = []) => queryWithRetry(db, sql, params, 6, baseDelayMs);
  const ddl = (sql) => execIdempotentDdl(db, sql, baseDelayMs);
  const hasCol = (t, c) => columnExists(db, t, c, baseDelayMs);
  const hasIdx = (t, i) => indexExists(db, t, i, baseDelayMs);

  await q(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );

  const [appliedRows] = await q('SELECT filename FROM schema_migrations');
  const applied = new Set((appliedRows || []).map((r) => r.filename));

  const markApplied = async (key) => {
    await q('INSERT IGNORE INTO schema_migrations (filename) VALUES (?)', [key]);
    applied.add(key);
  };

  // 1. Medio de pago en gastos
  if (!applied.has('legacy:add-payment-method.sql')) {
    if (!(await hasCol('budget_expenses', 'payment_method'))) {
      await ddl(
        "ALTER TABLE budget_expenses ADD COLUMN payment_method VARCHAR(100) DEFAULT '' AFTER real_amount"
      );
    }
    if (!(await hasCol('extra_expenses', 'payment_method'))) {
      await ddl(
        "ALTER TABLE extra_expenses ADD COLUMN payment_method VARCHAR(100) DEFAULT '' AFTER amount"
      );
    }
    await markApplied('legacy:add-payment-method.sql');
  }

  // 2. Categorías personalizadas por usuario
  if (!applied.has('legacy:user-categories-migration.sql')) {
    if (!(await hasCol('categories', 'user_id'))) {
      await ddl('ALTER TABLE categories ADD COLUMN user_id INT DEFAULT NULL');
    }
    if (await hasIdx('categories', 'name')) {
      await ddl('ALTER TABLE categories DROP INDEX `name`');
    }
    if (!(await hasIdx('categories', 'uq_cat_name_user'))) {
      await ddl('ALTER TABLE categories ADD UNIQUE KEY uq_cat_name_user (name, user_id)');
    }
    await markApplied('legacy:user-categories-migration.sql');
  }

  // 3. Clave única compuesta (user_id, year) en years
  if (!applied.has('legacy:fix-years-unique.sql')) {
    const [legacyYearIdx] = await q(
      `SELECT INDEX_NAME
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'years'
         AND COLUMN_NAME = 'year'
         AND NON_UNIQUE = 0
         AND INDEX_NAME NOT IN ('PRIMARY', 'uq_user_year')
       LIMIT 1`
    );
    const oldIdxName = legacyYearIdx?.[0]?.INDEX_NAME;
    if (oldIdxName && /^[a-zA-Z0-9_]+$/.test(oldIdxName)) {
      await ddl(`ALTER TABLE years DROP INDEX \`${oldIdxName}\``);
    }
    if (!(await hasIdx('years', 'uq_user_year'))) {
      await ddl('ALTER TABLE years ADD UNIQUE KEY uq_user_year (user_id, year)');
    }
    await markApplied('legacy:fix-years-unique.sql');
  }

  // 4. Migración 001: Tabla refresh_tokens
  if (!applied.has('001-refresh-tokens.sql')) {
    await ddl(
      `CREATE TABLE IF NOT EXISTS refresh_tokens (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        family_id CHAR(36) NOT NULL,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        user_agent VARCHAR(255) DEFAULT NULL,
        ip VARCHAR(45) DEFAULT NULL,
        INDEX idx_refresh_tokens_user_id (user_id),
        INDEX idx_refresh_tokens_family_id (family_id),
        CONSTRAINT fk_refresh_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await markApplied('001-refresh-tokens.sql');
  }

  // 5. Migración 002: Columna must_change_password en users
  if (!applied.has('002-must-change-password.sql')) {
    if (!(await hasCol('users', 'must_change_password'))) {
      await ddl(
        'ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE AFTER is_active'
      );
    }
    await markApplied('002-must-change-password.sql');
  }

  // 6. Migración 003: Tablas payment_methods y expense_recurrences, longitudes VARCHAR y real_amount NULL
  if (!applied.has('003-integrity-and-nullable-real-amount.sql')) {
    logger.info('[Migrations] Aplicando migración 003 (integridad y real_amount nullable)...');
    await ddl(
      `CREATE TABLE IF NOT EXISTS payment_methods (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_user_payment_method (user_id, name),
        CONSTRAINT fk_payment_methods_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await ddl('ALTER TABLE payment_methods MODIFY COLUMN name VARCHAR(100) NOT NULL');

    await ddl(
      `CREATE TABLE IF NOT EXISTS expense_recurrences (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        category_id INT NULL,
        concept VARCHAR(255) NOT NULL,
        budget_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        payment_method VARCHAR(100) DEFAULT '',
        frequency VARCHAR(20) NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_recurrences_user (user_id),
        CONSTRAINT fk_recurrences_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_recurrences_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    await ddl("ALTER TABLE expense_recurrences MODIFY COLUMN payment_method VARCHAR(100) DEFAULT ''");

    await ddl('ALTER TABLE users MODIFY COLUMN name VARCHAR(150) NOT NULL');

    await ddl(
      `ALTER TABLE budget_expenses
         MODIFY COLUMN real_amount DECIMAL(12,2) NULL DEFAULT NULL,
         MODIFY COLUMN category_id INT NULL,
         MODIFY COLUMN payment_method VARCHAR(100) DEFAULT ''`
    );

    await ddl(
      `ALTER TABLE extra_expenses
         MODIFY COLUMN category_id INT NULL,
         MODIFY COLUMN payment_method VARCHAR(100) DEFAULT ''`
    );

    await markApplied('003-integrity-and-nullable-real-amount.sql');
    logger.info('[Migrations] Migración 003 completada.');
  }

  // 7. Asegurar columna recurrence_id e índice de expiración de refresh_tokens (siempre verificados si falta registro)
  if (!applied.has('003b-recurrence-and-token-indexes')) {
    if (!(await hasCol('budget_expenses', 'recurrence_id'))) {
      await ddl(
        'ALTER TABLE budget_expenses ADD COLUMN recurrence_id INT NULL, ADD INDEX idx_be_recurrence (recurrence_id)'
      );
    }
    if (!(await hasIdx('refresh_tokens', 'idx_refresh_tokens_expires_at'))) {
      await ddl('ALTER TABLE refresh_tokens ADD INDEX idx_refresh_tokens_expires_at (expires_at)');
    }
    await markApplied('003b-recurrence-and-token-indexes');
  }

  // 8. Normalización única de antiguos gastos presupuestados pendientes (real_amount = 0 -> NULL)
  if (!applied.has('data:nullable-real-amount-backfill')) {
    await q('UPDATE budget_expenses SET real_amount = NULL WHERE real_amount = 0');
    await markApplied('data:nullable-real-amount-backfill');
    logger.info('[Migrations] Backfill único real_amount = NULL aplicado sobre gastos pendientes previos.');
  }

  // 9. Re-alineación única de semanas (Domingo a Sábado)
  if (!applied.has('data:weeks-sunday-to-saturday-v1')) {
    const [months] = await q(
      'SELECT m.id, m.month_number, y.year FROM months m JOIN years y ON m.year_id = y.id'
    );
    for (const m of months) {
      const newWeeks = calculateWeeksForMonth(m.year, m.month_number);
      const [existingWeeks] = await q(
        'SELECT * FROM weeks WHERE month_id = ? ORDER BY week_number ASC',
        [m.id]
      );
      for (const w of newWeeks) {
        const match = existingWeeks.find((ex) => ex.week_number === w.week_number);
        if (match) {
          await q('UPDATE weeks SET start_date = ?, end_date = ? WHERE id = ?', [
            w.start_date,
            w.end_date,
            match.id,
          ]);
        } else {
          await q(
            'INSERT INTO weeks (month_id, week_number, start_date, end_date) VALUES (?, ?, ?, ?)',
            [m.id, w.week_number, w.start_date, w.end_date]
          );
        }
      }
    }
    await markApplied('data:weeks-sunday-to-saturday-v1');
    logger.info('[Migrations] Semanas alineadas (Domingo a Sábado).');
  }
}

module.exports = {
  runStartupMigrations,
};
