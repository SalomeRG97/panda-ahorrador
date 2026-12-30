const db = require('../config/database');

const ready = Promise.resolve();

class RecurrenceRepository {
  get ready() {
    return ready;
  }

  async create(userId, { category_id, concept, budget_amount, payment_method, frequency, start_date, end_date }, conn = db) {
    const [result] = await conn.query(
      `INSERT INTO expense_recurrences
        (user_id, category_id, concept, budget_amount, payment_method, frequency, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, category_id || null, concept, budget_amount, payment_method || '', frequency, start_date, end_date || null]
    );
    return result.insertId;
  }

  async getById(id, conn = db) {
    const [rows] = await conn.query('SELECT * FROM expense_recurrences WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async getAllForUser(userId, conn = db) {
    const [rows] = await conn.query('SELECT * FROM expense_recurrences WHERE user_id = ?', [userId]);
    return rows;
  }

  async getMonthsForUser(userId, conn = db) {
    const [rows] = await conn.query(
      `SELECT m.id, m.month_number, y.year
       FROM months m JOIN years y ON m.year_id = y.id
       WHERE y.user_id = ?`,
      [userId]
    );
    return rows;
  }

  async getMonthsForYear(yearId, conn = db) {
    const [rows] = await conn.query(
      `SELECT m.id, m.month_number, y.year
       FROM months m JOIN years y ON m.year_id = y.id
       WHERE y.id = ?`,
      [yearId]
    );
    return rows;
  }

  async getExistingDates(recurrenceId, monthId, conn = db) {
    const [rows] = await conn.query(
      'SELECT date FROM budget_expenses WHERE recurrence_id = ? AND month_id = ?',
      [recurrenceId, monthId]
    );
    return new Set(rows.map((r) => String(r.date).slice(0, 10)));
  }

  async getWeeksForMonth(monthId, conn = db) {
    const [rows] = await conn.query(
      'SELECT * FROM weeks WHERE month_id = ? ORDER BY week_number ASC',
      [monthId]
    );
    return rows || [];
  }

  async insertOccurrence(rule, monthId, weekId, date, realAmount = null, conn = db) {
    await conn.query(
      `INSERT INTO budget_expenses
        (month_id, week_id, category_id, date, concept, budget_amount, real_amount, payment_method, recurrence_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [monthId, weekId, rule.category_id, date, rule.concept, rule.budget_amount, realAmount ?? null, rule.payment_method || '', rule.id]
    );
  }

  async findWeekId(monthId, date, conn = db) {
    const [rows] = await conn.query(
      'SELECT id FROM weeks WHERE month_id = ? AND start_date <= ? AND end_date >= ? LIMIT 1',
      [monthId, date, date]
    );
    return rows[0] ? rows[0].id : null;
  }

  async getExpenseRecurrence(expenseId, conn = db) {
    const [rows] = await conn.query('SELECT recurrence_id, date FROM budget_expenses WHERE id = ?', [expenseId]);
    return rows[0] || null;
  }

  async deleteOccurrencesFrom(recurrenceId, fromDate, conn = db) {
    await conn.query('DELETE FROM budget_expenses WHERE recurrence_id = ? AND date >= ?', [recurrenceId, fromDate]);
  }

  async deleteUnpaidOccurrencesAfter(recurrenceId, afterDate, conn = db) {
    await conn.query(
      'DELETE FROM budget_expenses WHERE recurrence_id = ? AND date > ? AND real_amount IS NULL',
      [recurrenceId, afterDate]
    );
  }

  async deleteAllOccurrences(recurrenceId, conn = db) {
    await conn.query('DELETE FROM budget_expenses WHERE recurrence_id = ?', [recurrenceId]);
  }

  async updateAllOccurrences(recurrenceId, { category_id, concept, budget_amount, payment_method }, conn = db) {
    await conn.query(
      `UPDATE budget_expenses 
       SET category_id = ?, concept = ?, budget_amount = ?, payment_method = ?
       WHERE recurrence_id = ?`,
      [category_id, concept, budget_amount, payment_method || '', recurrenceId]
    );
  }

  async updateOccurrencesFrom(oldRecurrenceId, fromDate, newRecurrenceId, { category_id, concept, budget_amount, payment_method }, conn = db) {
    await conn.query(
      `UPDATE budget_expenses 
       SET recurrence_id = ?, category_id = ?, concept = ?, budget_amount = ?, payment_method = ?
       WHERE recurrence_id = ? AND date >= ?`,
      [newRecurrenceId, category_id, concept, budget_amount, payment_method || '', oldRecurrenceId, fromDate]
    );
  }

  async updateRule(id, { category_id, concept, budget_amount, payment_method, start_date }, conn = db) {
    if (start_date !== undefined) {
      await conn.query(
        `UPDATE expense_recurrences
         SET category_id = ?, concept = ?, budget_amount = ?, payment_method = ?, start_date = ?
         WHERE id = ?`,
        [category_id, concept, budget_amount, payment_method || '', start_date, id]
      );
      return;
    }
    await conn.query(
      `UPDATE expense_recurrences
       SET category_id = ?, concept = ?, budget_amount = ?, payment_method = ?
       WHERE id = ?`,
      [category_id, concept, budget_amount, payment_method || '', id]
    );
  }

  async setEndDate(id, endDate, conn = db) {
    await conn.query('UPDATE expense_recurrences SET end_date = ? WHERE id = ?', [endDate, id]);
  }

  async delete(id, conn = db) {
    await conn.query('DELETE FROM expense_recurrences WHERE id = ?', [id]);
  }
}

module.exports = new RecurrenceRepository();
