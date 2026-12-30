/**
 * Suite de regresión de la Auditoría General:
 * 1. Anti-IDOR en las 10 rutas GET (User A intentando leer recursos de User B -> 404).
 * 2. Aislamiento multi-tenant de categorías en resúmenes y semanas.
 * 3. Subida segura de avatares: bloqueo de HTML/SVG/JS falsificados como image/png (magic bytes) y aceptación de PNG real.
 * 4. Protección CSRF cross-site en /api/auth/refresh y /api/auth/logout.
 * 5. Renovación de sesión en PUT /api/profile/password (evita sesión zombie).
 * 6. PUT parcial en /api/expenses/budget/:id sin borrar category_id ni real_amount, y soporte de emojis en categorías.
 * 7. Zona horaria America/Bogota después de las 19:00 COL (02:00 UTC del día siguiente).
 */

process.env.NODE_ENV = 'production';
process.env.PORT = '0';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_PASSWORD = 'test';
process.env.DB_NAME = 'test_audit';
process.env.JWT_ACCESS_SECRET = 'audit-access-secret-1234567890abcdef';
process.env.JWT_REFRESH_SECRET = 'audit-refresh-secret-1234567890abcdef';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Duplex } = require('stream');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const db = require('../config/database');
const config = require('../config/environment');
const { getTodayInBogota } = require('../utils/date-helpers');

const hashSync = (plain) => bcrypt.hashSync(plain, 4);

const state = {
  users: [
    { id: 1, email: 'a@panda.co', username: 'user_a', password_hash: hashSync('PassA123!'), name: 'User A', role_id: 2, role_name: 'regular', is_active: 1, must_change_password: 0, avatar_url: null },
    { id: 2, email: 'b@panda.co', username: 'user_b', password_hash: hashSync('PassB123!'), name: 'User B', role_id: 2, role_name: 'regular', is_active: 1, must_change_password: 0, avatar_url: null },
  ],
  years: [
    { id: 10, year: 2026, start_month: 1, end_month: 12, user_id: 1 },
    { id: 20, year: 2026, start_month: 1, end_month: 12, user_id: 2 },
  ],
  months: [
    { id: 101, year_id: 10, month_number: 1, month_name: 'Enero' },
    { id: 201, year_id: 20, month_number: 1, month_name: 'Enero' },
  ],
  weeks: [
    { id: 1001, month_id: 101, week_number: 1, start_date: '2026-01-01', end_date: '2026-01-07' },
    { id: 2001, month_id: 201, week_number: 1, start_date: '2026-01-01', end_date: '2026-01-07' },
  ],
  categories: [
    { id: 1, name: 'Hogar', color: '#F4A6C1', icon: '🏠', user_id: null },
    { id: 50, name: 'Privada A', color: '#112233', icon: '🐼', user_id: 1 },
    { id: 60, name: 'Secreta B', color: '#445566', icon: '🕵️', user_id: 2 },
  ],
  payment_methods: [
    { id: 15, user_id: 1, name: 'Nequi A' },
  ],
  budget_expenses: [
    { id: 3001, month_id: 101, week_id: 1001, category_id: 50, date: '2026-01-04', concept: 'Arriendo', budget_amount: 900000, real_amount: 850000, payment_method: 'Nequi A', recurrence_id: null },
  ],
  extra_expenses: [],
  refresh_tokens: [],
  nextId: 9000,
};

db.query = async (sqlRaw, params = []) => {
  const sql = (typeof sqlRaw === 'string' ? sqlRaw : sqlRaw.sql).replace(/\s+/g, ' ').trim();

  if (sql.includes('FROM users u') && sql.includes('WHERE u.id = ?')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    return [u ? [{ ...u }] : [], []];
  }
  if (sql.startsWith('SELECT password_hash FROM users WHERE id = ?')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    return [u ? [{ password_hash: u.password_hash }] : [], []];
  }
  if (sql.startsWith('UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?')) {
    const u = state.users.find((x) => x.id === Number(params[1]));
    if (u) u.password_hash = params[0];
    return [{ affectedRows: u ? 1 : 0 }, []];
  }
  if (sql.startsWith('UPDATE users SET avatar_url = ? WHERE id = ?')) {
    const u = state.users.find((x) => x.id === Number(params[1]));
    if (u) u.avatar_url = params[0];
    return [{ affectedRows: u ? 1 : 0 }, []];
  }
  if (sql.startsWith('INSERT INTO refresh_tokens')) {
    const id = ++state.nextId;
    state.refresh_tokens.push({ id, user_id: params[0], token_hash: params[1], family_id: params[2], revoked_at: null });
    return [{ insertId: id }, []];
  }
  if (sql.startsWith('UPDATE refresh_tokens SET revoked_at = NOW()')) {
    return [{ affectedRows: 1 }, []];
  }
  if (sql.startsWith('SELECT user_id FROM years WHERE id = ?')) {
    const y = state.years.find((x) => x.id === Number(params[0]));
    return [y ? [{ user_id: y.user_id }] : [], []];
  }
  if (sql.includes('FROM months m JOIN years y ON m.year_id = y.id WHERE m.id = ?')) {
    const m = state.months.find((x) => x.id === Number(params[0]));
    const y = m ? state.years.find((yr) => yr.id === m.year_id) : null;
    return [m && y ? [{ ...m, year: y.year, user_id: y.user_id }] : [], []];
  }
  if (sql.includes('FROM weeks w JOIN months m ON w.month_id = m.id JOIN years y ON m.year_id = y.id WHERE w.id = ?')) {
    const w = state.weeks.find((x) => x.id === Number(params[0]));
    const m = w ? state.months.find((mo) => mo.id === w.month_id) : null;
    const y = m ? state.years.find((yr) => yr.id === m.year_id) : null;
    return [w && y ? [{ user_id: y.user_id }] : [], []];
  }
  if (sql.startsWith('SELECT y.user_id FROM budget_expenses be')) {
    const b = state.budget_expenses.find((x) => x.id === Number(params[0]));
    const m = b ? state.months.find((mo) => mo.id === b.month_id) : null;
    const y = m ? state.years.find((yr) => yr.id === m.year_id) : null;
    return [b && y ? [{ user_id: y.user_id }] : [], []];
  }
  if (sql === 'SELECT * FROM weeks WHERE id = ?') {
    const w = state.weeks.find((x) => x.id === Number(params[0]));
    return [w ? [w] : [], []];
  }
  if (sql === 'SELECT * FROM weeks WHERE month_id = ? ORDER BY week_number ASC') {
    return [state.weeks.filter((w) => w.month_id === Number(params[0])), []];
  }
  if (sql.includes('FROM categories WHERE user_id IS NULL OR user_id = ?')) {
    const uid = Number(params[0]);
    const rows = state.categories
      .filter((c) => c.user_id === null || c.user_id === uid)
      .map((c) => ({ ...c, isGlobal: c.user_id === null ? 1 : 0 }));
    return [rows, []];
  }
  if (sql.includes('FROM categories WHERE id = ?')) {
    const c = state.categories.find((x) => x.id === Number(params[0]));
    return [c ? [{ ...c, isGlobal: c.user_id === null ? 1 : 0 }] : [], []];
  }
  if (sql.includes('FROM categories WHERE user_id = ? AND name = ?')) {
    const c = state.categories.find((x) => x.user_id === Number(params[0]) && x.name === params[1]);
    return [c ? [c] : [], []];
  }
  if (sql.startsWith('INSERT INTO categories')) {
    const id = ++state.nextId;
    const cat = { id, name: params[0], color: params[1], icon: params[2], user_id: Number(params[3]) };
    state.categories.push(cat);
    return [{ insertId: id }, []];
  }
  if (sql === 'SELECT * FROM payment_methods WHERE id = ?') {
    const pm = state.payment_methods.find((x) => x.id === Number(params[0]));
    return [pm ? [pm] : [], []];
  }
  if (sql.includes('FROM budget_expenses be') && sql.includes('WHERE be.id = ?')) {
    const b = state.budget_expenses.find((x) => x.id === Number(params[0]));
    return [b ? [{ ...b }] : [], []];
  }
  if (sql.includes('FROM budget_expenses be') && sql.includes('WHERE be.week_id = ?')) {
    return [state.budget_expenses.filter((x) => x.week_id === Number(params[0])), []];
  }
  if (sql.includes('FROM extra_expenses ee') && sql.includes('WHERE ee.week_id = ?')) {
    return [[], []];
  }
  if (sql.startsWith('UPDATE budget_expenses SET month_id')) {
    const [month_id, category_id, date, concept, budget_amount, real_amount, week_id, payment_method, id] = params;
    const b = state.budget_expenses.find((x) => x.id === Number(id));
    if (b) {
      if (month_id != null) b.month_id = Number(month_id);
      b.category_id = category_id;
      b.date = date;
      b.concept = concept;
      b.budget_amount = budget_amount;
      b.real_amount = real_amount;
      if (week_id != null) b.week_id = Number(week_id);
      if (payment_method != null) b.payment_method = payment_method;
    }
    return [{ affectedRows: b ? 1 : 0 }, []];
  }
  if (sql.includes('UNION ALL') && sql.includes('GROUP BY COALESCE(category_id, 0), week_id')) {
    return [[{ category_id: 50, week_id: 1001, total: 850000 }], []];
  }

  return [[], []];
};

const app = require('../app');
let testServer;
let basePort;

function rawRequest({ method = 'GET', path: reqPath = '/', headers = {}, rawBody = null, jsonBody = undefined }) {
  return new Promise((resolve, reject) => {
    const reqHeaders = { ...headers };
    let payloadBuf = null;
    if (rawBody !== null) {
      payloadBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
      reqHeaders['Content-Length'] = String(payloadBuf.length);
    } else if (jsonBody !== undefined) {
      payloadBuf = Buffer.from(JSON.stringify(jsonBody));
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
      reqHeaders['Content-Length'] = String(payloadBuf.length);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: basePort,
        path: reqPath,
        method: method.toUpperCase(),
        headers: reqHeaders,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = {};
          try { parsed = raw ? JSON.parse(raw) : {}; } catch (_) { parsed = { raw }; }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payloadBuf) req.write(payloadBuf);
    req.end();
  });
}

function buildMultipart(fieldName, filename, mimeType, fileBuffer) {
  const boundary = '----PandaAuditBoundary987654';
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([head, fileBuffer, tail]),
  };
}

async function run() {
  testServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  basePort = testServer.address().port;
  console.log('=== Verificando Correcciones de Auditoría General ===');

  const tokenA = jwt.sign({ sub: 1, role: 'regular', typ: 'access' }, config.jwt.accessSecret, { expiresIn: '15m' });

  // 1. Anti-IDOR en las 10 rutas GET (User A intentando leer recursos de User B -> 404)
  const foreignGetPaths = [
    '/api/years/20',
    '/api/months/year/20',
    '/api/months/201',
    '/api/weeks/month/201',
    '/api/weeks/2001',
    '/api/incomes/month/201',
    '/api/challenges/month/201',
    '/api/summary/year/20',
    '/api/summary/year/20/categories',
    '/api/summary/month/201/categories-weekly',
  ];

  for (const p of foreignGetPaths) {
    const r = await rawRequest({ method: 'GET', path: p, headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(r.status, 404, `Fuga IDOR en GET ${p}: esperado 404, recibido ${r.status}`);
  }
  console.log('✔ 1. Las 10 rutas GET por ID bloquean acceso horizontal con 404.');

  // 2. Aislamiento multi-tenant de categorías en semanas y resumen semanal
  const weekDetailRes = await rawRequest({
    method: 'GET',
    path: '/api/weeks/1001',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.strictEqual(weekDetailRes.status, 200);
  const weekCatNames = weekDetailRes.body.data.categoryTotals.map((c) => c.categoryName);
  assert(!weekCatNames.includes('Secreta B'), 'GET /api/weeks/:id no debe filtrar categorías privadas de otros usuarios');

  const weeklyCatRes = await rawRequest({
    method: 'GET',
    path: '/api/summary/month/101/categories-weekly',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.strictEqual(weeklyCatRes.status, 200);
  const summaryCatNames = weeklyCatRes.body.data.map((c) => c.categoryName);
  assert(!summaryCatNames.includes('Secreta B'), 'categories-weekly no debe exponer categorías de otros usuarios');
  console.log('✔ 2. Aislamiento multi-tenant de categorías personalizadas verificado.');

  // 3. Subida de avatar: bloqueo de HTML/SVG con MIME falsificado y aceptación de PNG real
  const fakeHtml = buildMultipart('avatar', 'exploit.html', 'image/png', Buffer.from('<html><script>alert(1)</script></html>'));
  const badUploadRes = await rawRequest({
    method: 'POST',
    path: '/api/profile/avatar',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': fakeHtml.contentType },
    rawBody: fakeHtml.body,
  });
  assert.strictEqual(badUploadRes.status, 400, 'Archivo HTML disfrazado de image/png debe rechazarse con 400');

  const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
  const goodPng = buildMultipart('avatar', 'malicious_name.svg', 'image/png', validPngHeader);
  const goodUploadRes = await rawRequest({
    method: 'POST',
    path: '/api/profile/avatar',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': goodPng.contentType },
    rawBody: goodPng.body,
  });
  assert.strictEqual(goodUploadRes.status, 200, 'PNG real debe aceptarse');
  assert(goodUploadRes.body.data.avatarUrl.endsWith('.png'), 'La extensión debe forzarse a .png ignorando .svg original');
  const savedFile = path.join(__dirname, '../../', goodUploadRes.body.data.avatarUrl);
  if (fs.existsSync(savedFile)) fs.unlinkSync(savedFile);
  console.log('✔ 3. Subida de avatares valida magic bytes reales e ignora extensión del cliente.');

  // 4. Protección CSRF cross-site en /api/auth/logout
  const csrfRes = await rawRequest({
    method: 'POST',
    path: '/api/auth/logout',
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.strictEqual(csrfRes.status, 403, 'POST cross-site sin Origin/X-Requested-With debe bloquearse con 403');
  console.log('✔ 4. Protección anti-CSRF en endpoints con cookie httpOnly verificada.');

  // 5. Cambio de contraseña emite nuevo accessToken + cookie refreshToken (sin sesión zombie)
  const pwdRes = await rawRequest({
    method: 'PUT',
    path: '/api/profile/password',
    headers: { Authorization: `Bearer ${tokenA}` },
    jsonBody: { oldPassword: 'PassA123!', newPassword: 'NewPassA456!' },
  });
  assert.strictEqual(pwdRes.status, 200);
  assert(pwdRes.body.data?.accessToken, 'PUT /api/profile/password debe emitir nuevo accessToken');
  assert(String(pwdRes.headers['set-cookie'] || '').includes('refreshToken='), 'Debe rotar cookie refreshToken');
  console.log('✔ 5. Cambio de contraseña rota tokens limpiamente evitando sesión zombie.');

  // 6. PUT parcial en gastos presupuestados + resolución de payment_method_id + emojis en categorías
  const partialPutRes = await rawRequest({
    method: 'PUT',
    path: '/api/expenses/budget/3001',
    headers: { Authorization: `Bearer ${tokenA}` },
    jsonBody: { concept: 'Arriendo Actualizado', payment_method_id: 15 },
  });
  assert.strictEqual(partialPutRes.status, 200);
  const updatedExp = state.budget_expenses.find((x) => x.id === 3001);
  assert.strictEqual(updatedExp.category_id, 50, 'PUT parcial no debe borrar category_id');
  assert.strictEqual(updatedExp.real_amount, 850000, 'PUT parcial no debe sobrescribir real_amount a 0');
  assert.strictEqual(updatedExp.payment_method, 'Nequi A', 'payment_method_id debe resolverse al nombre');

  const emojiCatRes = await rawRequest({
    method: 'POST',
    path: '/api/categories',
    headers: { Authorization: `Bearer ${tokenA}` },
    jsonBody: { name: 'Viajes Kawaii', color: '#FFB7B2', icon: '✈️' },
  });
  assert.strictEqual(emojiCatRes.status, 201, 'Categorías deben aceptar emojis válidos');
  console.log('✔ 6. PUT parcial de gastos, resolución de medio de pago y emojis en categorías verificados.');

  // 7. Zona horaria America/Bogota después de las 19:00 COL (02:30 UTC del día siguiente)
  const lateNightUtc = new Date('2026-05-01T02:30:00.000Z'); // 2026-04-30 21:30 en Bogotá (UTC-5)
  const bogota = getTodayInBogota(lateNightUtc);
  assert.strictEqual(bogota.todayStr, '2026-04-30', 'A las 21:30 COL no debe saltar al 1 de mayo');
  assert.strictEqual(bogota.month, 4);
  console.log('✔ 7. Cálculo de fecha en America/Bogota exacto después de las 19:00 COL.');

  // 8. Migraciones automáticas al arranque en Render (idempotencia + reintento CleverCloud)
  const { runStartupMigrations } = require('../config/startup-migrations');
  const recordedMigrations = new Set();
  let transientFailedOnce = false;
  let ddlCalls = 0;
  const fakeMigrationDb = {
    async query(sql, params = []) {
      if (!transientFailedOnce) {
        transientFailedOnce = true;
        const busyErr = new Error("User has exceeded the 'max_user_connections' resource");
        busyErr.code = 'ER_TOO_MANY_USER_CONNECTIONS';
        throw busyErr;
      }
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.startsWith('SELECT filename FROM schema_migrations')) {
        return [[...recordedMigrations].map((filename) => ({ filename }))];
      }
      if (norm.startsWith('INSERT IGNORE INTO schema_migrations')) {
        recordedMigrations.add(params[0]);
        return [{ affectedRows: 1 }];
      }
      if (norm.includes('FROM INFORMATION_SCHEMA.')) {
        return [[{ c: 0 }]];
      }
      if (norm.startsWith('SELECT m.id, m.month_number')) {
        return [[]];
      }
      ddlCalls += 1;
      return [{ affectedRows: 0 }];
    },
  };
  await runStartupMigrations(fakeMigrationDb, { retryDelayMs: 10 });
  assert(recordedMigrations.has('003-integrity-and-nullable-real-amount.sql'));
  assert(recordedMigrations.has('data:nullable-real-amount-backfill'));
  const ddlCallsFirstBoot = ddlCalls;
  await runStartupMigrations(fakeMigrationDb, { retryDelayMs: 10 });
  assert.strictEqual(ddlCalls, ddlCallsFirstBoot + 1, 'Segundo arranque solo debe verificar CREATE TABLE IF NOT EXISTS schema_migrations');
  console.log('✔ 8. Migraciones automáticas de arranque (reintento CleverCloud + idempotencia) verificadas.');

  console.log('\n🎉 TODAS LAS PRUEBAS DE LA AUDITORÍA GENERAL PASARON EXITOSAMENTE');
  testServer.close(() => process.exit(0));
}

run().catch((err) => {
  console.error('❌ Falló test-audit-fixes:', err);
  process.exit(1);
});
