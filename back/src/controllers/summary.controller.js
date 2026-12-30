const summaryService = require('../services/summary.service');
const logger = require('../config/logger');

class SummaryController {
  async getAnnualSummary(req, res, next) {
    try {
      const { yearId } = req.params;
      const userId = req.resourceOwnerId || req.effectiveUserId || req.user.id;
      logger.info(`[SummaryController] GET /api/summary/year/${yearId} (userId: ${userId})`);
      const summary = await summaryService.getAnnualDashboardSummary(yearId, userId);
      res.json({ success: true, data: summary });
    } catch (error) {
      next(error);
    }
  }

  async getCategoryCharts(req, res, next) {
    try {
      const { yearId } = req.params;
      const userId = req.resourceOwnerId || req.effectiveUserId || req.user.id;
      logger.info(`[SummaryController] GET /api/summary/year/${yearId}/categories (userId: ${userId})`);
      const chartData = await summaryService.getAnnualCategoryChartData(yearId, userId);
      res.json({ success: true, data: chartData });
    } catch (error) {
      next(error);
    }
  }

  async getMonthWeeklyCategoryBreakdown(req, res, next) {
    try {
      const { monthId } = req.params;
      const userId = req.resourceOwnerId || req.effectiveUserId || req.user.id;
      logger.info(`[SummaryController] GET /api/summary/month/${monthId}/categories-weekly (userId: ${userId})`);
      const breakdown = await summaryService.getMonthCategoryWeeklyBreakdown(monthId, userId);
      res.json({ success: true, data: breakdown });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new SummaryController();
