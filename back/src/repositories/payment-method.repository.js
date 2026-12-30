const db = require('../config/database');
const logger = require('../config/logger');

class PaymentMethodRepository {
  async getAllForUser(userId) {
    const [rows] = await db.query(
      'SELECT id, name FROM payment_methods WHERE user_id = ? ORDER BY id ASC',
      [userId]
    );
    return rows;
  }

  async getById(id) {
    const [rows] = await db.query('SELECT * FROM payment_methods WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByName(userId, name) {
    const [rows] = await db.query(
      'SELECT * FROM payment_methods WHERE user_id = ? AND name = ?',
      [userId, name]
    );
    return rows[0] || null;
  }

  async create(userId, name) {
    logger.info(`[PaymentMethodRepository] Creando medio de pago "${name}" para usuario ${userId}`);
    const [result] = await db.query(
      'INSERT INTO payment_methods (user_id, name) VALUES (?, ?)',
      [userId, name]
    );
    return result.insertId;
  }

  // Renombra el medio de pago y actualiza atómicamente gastos y series recurrentes del usuario
  async rename(id, userId, oldName, newName) {
    logger.info(`[PaymentMethodRepository] Renombrando medio de pago ${id}: "${oldName}" -> "${newName}"`);
    await db.withTransaction(async (conn) => {
      await conn.query('UPDATE payment_methods SET name = ? WHERE id = ?', [newName, id]);
      await this.renameInExpenses(userId, oldName, newName, conn);
      await conn.query(
        'UPDATE expense_recurrences SET payment_method = ? WHERE user_id = ? AND payment_method = ?',
        [newName, userId, oldName]
      );
    });
  }

  async renameInExpenses(userId, oldName, newName, conn = db) {
    for (const table of ['budget_expenses', 'extra_expenses']) {
      await conn.query(
        `UPDATE ${table} e
         JOIN months m ON e.month_id = m.id
         JOIN years y ON m.year_id = y.id
         SET e.payment_method = ?
         WHERE y.user_id = ? AND e.payment_method = ?`,
        [newName, userId, oldName]
      );
    }
  }

  // Los gastos existentes conservan su texto; solo se quita de la lista
  async delete(id) {
    logger.info(`[PaymentMethodRepository] Eliminando medio de pago ${id}`);
    await db.query('DELETE FROM payment_methods WHERE id = ?', [id]);
    return true;
  }
}

module.exports = new PaymentMethodRepository();
