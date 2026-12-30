const db = require('../config/database');
const logger = require('../config/logger');

class SummaryRepository {
  /**
   * Resumen anual consolidado en 1 sola consulta SQL agrupada (antes: 61 consultas secuenciales).
   */
  async getAnnualSummary(yearId) {
    logger.debug(`[SummaryRepository] Generando resumen anual para el año ID ${yearId}`);

    const [rows] = await db.query(
      `SELECT
         m.id,
         m.month_number,
         m.month_name,
         COALESCE(inc.total_income, 0) AS total_income,
         COALESCE(sav.total_saving, 0) AS total_saving,
         COALESCE(bud.budget_total, 0) AS budget_total,
         COALESCE(bud.real_total, 0) AS real_total,
         COALESCE(bud.withdrawn_budget, 0) AS withdrawn_budget,
         COALESCE(ext.extra_total, 0) AS extra_total,
         COALESCE(ext.withdrawn_extra, 0) AS withdrawn_extra
       FROM months m
       LEFT JOIN (
         SELECT month_id, SUM(amount) AS total_income
         FROM incomes
         GROUP BY month_id
       ) inc ON inc.month_id = m.id
       LEFT JOIN (
         SELECT month_id, SUM(amount) AS total_saving
         FROM savings
         GROUP BY month_id
       ) sav ON sav.month_id = m.id
       LEFT JOIN (
         SELECT
           month_id,
           SUM(budget_amount) AS budget_total,
           SUM(COALESCE(real_amount, 0)) AS real_total,
           SUM(CASE WHEN LOWER(TRIM(payment_method)) = 'retiro de ahorros' THEN COALESCE(real_amount, 0) ELSE 0 END) AS withdrawn_budget
         FROM budget_expenses
         GROUP BY month_id
       ) bud ON bud.month_id = m.id
       LEFT JOIN (
         SELECT
           month_id,
           SUM(amount) AS extra_total,
           SUM(CASE WHEN LOWER(TRIM(payment_method)) = 'retiro de ahorros' THEN amount ELSE 0 END) AS withdrawn_extra
         FROM extra_expenses
         GROUP BY month_id
       ) ext ON ext.month_id = m.id
       WHERE m.year_id = ?
       ORDER BY m.month_number ASC`,
      [yearId]
    );

    return (rows || []).map((r) => {
      const totalIncome = parseFloat(r.total_income || 0);
      const totalSaving = parseFloat(r.total_saving || 0);
      const totalFixedBudget = parseFloat(r.budget_total || 0);
      const totalRealBudget = parseFloat(r.real_total || 0);
      const totalExtra = parseFloat(r.extra_total || 0);
      const savingsWithdrawn =
        parseFloat(r.withdrawn_budget || 0) + parseFloat(r.withdrawn_extra || 0);
      const totalExpenses = totalRealBudget + totalExtra;
      const remaining = totalIncome - (totalExpenses - savingsWithdrawn) - totalSaving;

      return {
        monthId: r.id,
        monthNumber: r.month_number,
        monthName: r.month_name,
        income: totalIncome,
        expenses: totalExpenses,
        savings: totalSaving,
        savingsWithdrawn,
        savingsNet: totalSaving - savingsWithdrawn,
        fixed: totalFixedBudget,
        remaining,
      };
    });
  }

  /**
   * Desglose anual por categoría aislado estrictamente por propietario (categorías globales + propias)
   * e incluyendo gastos sin categoría ('Sin Categorizar').
   */
  async getCategoryExpensesByYear(yearId, userId) {
    logger.debug(`[SummaryRepository] Generando desglose anual por categoría para año ID ${yearId}`);

    let ownerId = userId;
    if (!ownerId) {
      const [[yearRow]] = await db.query('SELECT user_id FROM years WHERE id = ?', [yearId]);
      ownerId = yearRow?.user_id || 0;
    }

    const [rows] = await db.query(
      `SELECT
         m.month_number,
         m.month_name,
         c.id AS category_id,
         c.name AS category_name,
         c.color AS category_color,
         (
           COALESCE(bud.total_real, 0) + COALESCE(ext.total_extra, 0)
         ) AS total_spent
       FROM months m
       CROSS JOIN categories c
       LEFT JOIN (
         SELECT month_id, category_id, SUM(COALESCE(real_amount, 0)) AS total_real
         FROM budget_expenses
         GROUP BY month_id, category_id
       ) bud ON bud.month_id = m.id AND bud.category_id = c.id
       LEFT JOIN (
         SELECT month_id, category_id, SUM(amount) AS total_extra
         FROM extra_expenses
         GROUP BY month_id, category_id
       ) ext ON ext.month_id = m.id AND ext.category_id = c.id
       WHERE m.year_id = ?
         AND (c.user_id IS NULL OR c.user_id = ?)
       ORDER BY m.month_number ASC, c.id ASC`,
      [yearId, ownerId]
    );

    // Gastos sin categoría (category_id IS NULL o categoría eliminada)
    const [uncatRows] = await db.query(
      `SELECT
         m.month_number,
         m.month_name,
         0 AS category_id,
         'Sin Categorizar' AS category_name,
         '#CBD5E1' AS category_color,
         (
           COALESCE((SELECT SUM(COALESCE(be.real_amount, 0)) FROM budget_expenses be WHERE be.month_id = m.id AND be.category_id IS NULL), 0) +
           COALESCE((SELECT SUM(ee.amount) FROM extra_expenses ee WHERE ee.month_id = m.id AND ee.category_id IS NULL), 0)
         ) AS total_spent
       FROM months m
       WHERE m.year_id = ?
       ORDER BY m.month_number ASC`,
      [yearId]
    );

    const hasUncat = (uncatRows || []).some((r) => parseFloat(r.total_spent || 0) > 0);
    return hasUncat ? [...(rows || []), ...uncatRows] : rows || [];
  }

  /**
   * Desglose mensual por categoría y semana en 3 consultas agregadas (antes: 200+ consultas N+1)
   * y filtrado estrictamente a categorías globales + propias del usuario.
   */
  async getMonthCategoryWeeklyBreakdown(monthId, userId) {
    logger.debug(`[SummaryRepository] Generando desglose mensual por categoría y semana para mes ID ${monthId}`);

    let ownerId = userId;
    if (!ownerId) {
      const [[ownerRow]] = await db.query(
        'SELECT y.user_id FROM months m JOIN years y ON m.year_id = y.id WHERE m.id = ?',
        [monthId]
      );
      ownerId = ownerRow?.user_id || 0;
    }

    const [categories] = await db.query(
      'SELECT * FROM categories WHERE user_id IS NULL OR user_id = ? ORDER BY (user_id IS NULL) DESC, id ASC',
      [ownerId]
    );
    const [weeks] = await db.query(
      'SELECT * FROM weeks WHERE month_id = ? ORDER BY week_number ASC',
      [monthId]
    );
    const [totalsRows] = await db.query(
      `SELECT
         COALESCE(category_id, 0) AS category_id,
         week_id,
         SUM(spent) AS total
       FROM (
         SELECT category_id, week_id, COALESCE(real_amount, 0) AS spent
         FROM budget_expenses
         WHERE month_id = ?
         UNION ALL
         SELECT category_id, week_id, amount AS spent
         FROM extra_expenses
         WHERE month_id = ?
       ) t
       GROUP BY COALESCE(category_id, 0), week_id`,
      [monthId, monthId]
    );

    const validCatIds = new Set((categories || []).map((c) => Number(c.id)));
    const matrix = new Map();
    let hasUncategorized = false;

    for (const row of totalsRows || []) {
      const rawCatId = Number(row.category_id || 0);
      const effectiveCatId = validCatIds.has(rawCatId) ? rawCatId : 0;
      const amt = parseFloat(row.total || 0);
      if (effectiveCatId === 0 && amt > 0) {
        hasUncategorized = true;
      }
      const key = `${effectiveCatId}:${row.week_id}`;
      matrix.set(key, (matrix.get(key) || 0) + amt);
    }

    const catList = [...(categories || [])];
    if (hasUncategorized) {
      catList.push({
        id: 0,
        name: 'Sin Categorizar',
        color: '#CBD5E1',
        icon: '🏷️',
      });
    }

    return catList.map((cat) => {
      let monthTotal = 0;
      const catWeeks = (weeks || []).map((w) => {
        const weekTotal = matrix.get(`${Number(cat.id)}:${w.id}`) || 0;
        monthTotal += weekTotal;
        return {
          weekId: w.id,
          weekNumber: w.week_number,
          total: weekTotal,
        };
      });

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        categoryColor: cat.color,
        categoryIcon: cat.icon,
        weeks: catWeeks,
        monthTotal,
      };
    });
  }
}

module.exports = new SummaryRepository();
