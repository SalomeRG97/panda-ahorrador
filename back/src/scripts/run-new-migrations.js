const pool = require('../config/database');
const { runStartupMigrations } = require('../config/startup-migrations');

async function main() {
  console.log('🔄 Ejecutando migraciones versionadas sobre MySQL...');
  try {
    await runStartupMigrations(pool);
    console.log('🎉 Migraciones versionadas completadas exitosamente.');
  } catch (error) {
    console.error('❌ Error ejecutando migraciones:', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
