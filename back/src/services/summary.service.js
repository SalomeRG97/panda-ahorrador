const summaryRepository = require('../repositories/summary.repository');
const yearRepository = require('../repositories/year.repository');
const monthRepository = require('../repositories/month.repository');
const logger = require('../config/logger');

class SummaryService {
  async getAnnualDashboardSummary(yearId, userId) {
    logger.info(`[SummaryService] Obteniendo resumen de dashboard para el año ID ${yearId}`);
    const monthSummaries = await summaryRepository.getAnnualSummary(yearId);

    // Saldo acumulado de años anteriores (alcancía histórica previa al inicio de este año)
    let savingsBalanceBeforeYear = 0;
    const yearObj = await yearRepository.getById(yearId);
    if (yearObj && (userId || yearObj.user_id)) {
      const prev = await monthRepository.getSavingsAccumulatedBeforeMonth(
        userId || yearObj.user_id,
        yearObj.year,
        yearObj.start_month || 1
      );
      savingsBalanceBeforeYear = prev.balanceBefore;
    }

    // Totales del año
    const totals = monthSummaries.reduce(
      (acc, m) => {
        acc.income += m.income;
        acc.expenses += m.expenses;
        acc.savings += m.savings;
        acc.savingsWithdrawn += (m.savingsWithdrawn || 0);
        acc.savingsNet += (m.savingsNet !== undefined ? m.savingsNet : (m.savings - (m.savingsWithdrawn || 0)));
        acc.fixed += m.fixed;
        acc.remaining += m.remaining;
        return acc;
      },
      { income: 0, expenses: 0, savings: 0, savingsWithdrawn: 0, savingsNet: 0, fixed: 0, remaining: 0 }
    );

    return {
      totals: {
        ...totals,
        savingsBalanceBeforeYear,
        savingsAccumulatedEnd: savingsBalanceBeforeYear + totals.savingsNet,
      },
      months: monthSummaries
    };
  }

  async getAnnualCategoryChartData(yearId, userId) {
    logger.info(`[SummaryService] Obteniendo datos para gráfico anual por categorías del año ID ${yearId}`);
    const rows = await summaryRepository.getCategoryExpensesByYear(yearId, userId);

    const categoriesMap = {};

    rows.forEach(r => {
      if (!categoriesMap[r.category_id]) {
        categoriesMap[r.category_id] = {
          categoryId: Number(r.category_id),
          categoryName: r.category_name,
          categoryColor: r.category_color,
          monthlyData: Array(12).fill(0)
        };
      }
      categoriesMap[r.category_id].monthlyData[r.month_number - 1] = parseFloat(r.total_spent || 0);
    });

    return Object.values(categoriesMap);
  }

  async getMonthCategoryWeeklyBreakdown(monthId, userId) {
    return await summaryRepository.getMonthCategoryWeeklyBreakdown(monthId, userId);
  }
}

module.exports = new SummaryService();
