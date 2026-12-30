const app = require('./app');
const config = require('./config/environment');
const logger = require('./config/logger');
const pool = require('./config/database');
const { runStartupMigrations } = require('./config/startup-migrations');

let server = null;
let isShuttingDown = false;

const closeDatabaseAndExit = async (exitCode) => {
  try {
    await pool.end();
    logger.info('[Database] Pool de conexiones MySQL cerrado correctamente.');
    process.exit(exitCode);
  } catch (dbErr) {
    logger.error(`[Database] Error al cerrar el pool de conexiones: ${dbErr.message}`);
    process.exit(1);
  }
};

const gracefulShutdown = (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info(`[Server] Señal ${signal} recibida. Cerrando servidor HTTP...`);

  const forceExitTimer = setTimeout(() => {
    logger.error('[Server] Tiempo de cierre agotado (10s). Forzando salida.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  if (!server) {
    clearTimeout(forceExitTimer);
    closeDatabaseAndExit(signal === 'uncaughtException' ? 1 : 0);
    return;
  }

  server.close(async (err) => {
    if (err) {
      logger.error(`[Server] Error al cerrar el servidor HTTP: ${err.message}`);
    } else {
      logger.info('[Server] Servidor HTTP cerrado.');
    }
    clearTimeout(forceExitTimer);
    await closeDatabaseAndExit(err || signal === 'uncaughtException' ? 1 : 0);
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error(
    `[Server] Promesa rechazada no manejada: ${
      reason instanceof Error ? reason.stack || reason.message : reason
    }`
  );
});
process.on('uncaughtException', (err) => {
  logger.error(`[Server] Excepción no capturada: ${err.stack || err.message}`);
  gracefulShutdown('uncaughtException');
});

async function bootstrap() {
  try {
    logger.info('[Migrations] Verificando migraciones versionadas de base de datos...');
    await runStartupMigrations(pool);
    logger.info('[Migrations] Esquema de base de datos verificado y al día.');

    server = app.listen(config.port, '0.0.0.0', () => {
      logger.info('===========================================================');
      logger.info(`🌸 熊猫理财 El panda ahorrador - Backend API corriendo en puerto ${config.port}`);
      logger.info(`🗄️ Base de datos: MySQL CleverCloud (${config.db.database})`);
      logger.info('🔐 Autenticación: JWT habilitado');
      logger.info('===========================================================');
    });
  } catch (err) {
    logger.error(`[Server] Fallo crítico durante el arranque/migración: ${err.stack || err.message}`);
    await closeDatabaseAndExit(1);
  }
}

bootstrap();

module.exports = {
  getServer: () => server,
};
