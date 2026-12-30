const weekService = require('../services/week.service');
const logger = require('../config/logger');

class WeekController {
  async getByMonth(req, res, next) {
    try {
      const { monthId } = req.params;
      logger.info(`[WeekController] GET /api/weeks/month/${monthId}`);
      const weeks = await weekService.getWeeksByMonth(monthId);
      res.json({ success: true, data: weeks });
    } catch (error) {
      next(error);
    }
  }

  async getDetail(req, res, next) {
    try {
      const { id } = req.params;
      const userId = req.resourceOwnerId || req.effectiveUserId || req.user.id;
      logger.info(`[WeekController] GET /api/weeks/${id} (userId: ${userId})`);
      const detail = await weekService.getWeekDetail(id, userId);
      res.json({ success: true, data: detail });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new WeekController();
