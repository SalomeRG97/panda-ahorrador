const mysql = require('mysql2/promise');
const config = require('./environment');
const logger = require('./logger');

const connectionLimit = config.db.connectionLimit || 4;

/** @type {any} */
const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit,
  maxIdle: Math.min(2, connectionLimit),
  idleTimeout: 30000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 10000,
  queueLimit: 30,
  dateStrings: true,
  decimalNumbers: true,
});

const originalPoolQuery = pool.query;

/**
 * Ejecuta un bloque asíncrono dentro de una transacción SQL (BEGIN / COMMIT / ROLLBACK),
 * garantizando liberar la conexión al pool limitado de CleverCloud.
 * Si `pool.query` fue reemplazado por un stub en memoria durante pruebas unitarias,
 * delega transparentemente a `pool`.
 */
pool.withTransaction = async (fn) => {
  if (pool.query !== originalPoolQuery) {
    return await fn(pool);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {
      // Ignorar error secundario en rollback
    }
    throw err;
  } finally {
    conn.release();
  }
};

logger.info('[Database] Pool de conexiones MySQL inicializado hacia CleverCloud.');

module.exports = pool;
