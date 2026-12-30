const yearRepository = require('../repositories/year.repository');
const monthRepository = require('../repositories/month.repository');
const weekRepository = require('../repositories/week.repository');
const challengeRepository = require('../repositories/challenge.repository');
const { getTodayInBogota } = require('../utils/date-helpers');
const logger = require('../config/logger');

class ShortcutsService {
  async getTodayShortcuts(userId) {
    const { todayStr, year: currentYearNum, month: currentMonthNum } = getTodayInBogota();

    logger.info(`[ShortcutsService] Obteniendo accesos directos para hoy (${todayStr}) usuario ID: ${userId}`);

    const userYears = await yearRepository.getAll(userId);
    const currentYearRecord =
      userYears.find((y) => Number(y.year) === currentYearNum) ||
      (userYears.length > 0 ? userYears[0] : null);

    const result = {
      todayStr,
      currentYearNum,
      currentMonthNum,
      year: null,
      month: null,
      week: null,
      challenge: null,
    };

    if (currentYearRecord) {
      result.year = {
        id: currentYearRecord.id,
        year: currentYearRecord.year,
        start_month: currentYearRecord.start_month,
        end_month: currentYearRecord.end_month,
      };

      const months = await monthRepository.getByYearId(currentYearRecord.id);
      const isExactYear = Number(currentYearRecord.year) === currentYearNum;
      const currentMonthRecord = isExactYear
        ? months.find((m) => Number(m.month_number) === currentMonthNum) || null
        : months.length > 0
          ? months[0]
          : null;

      if (currentMonthRecord) {
        result.month = {
          id: currentMonthRecord.id,
          month_number: currentMonthRecord.month_number,
          month_name: currentMonthRecord.month_name,
          year_id: currentMonthRecord.year_id,
        };

        const weeks = await weekRepository.getByMonthId(currentMonthRecord.id);
        if (weeks && weeks.length > 0) {
          const currentWeek =
            weeks.find((w) => String(w.start_date).slice(0, 10) <= todayStr && String(w.end_date).slice(0, 10) >= todayStr) ||
            weeks[0];
          result.week = {
            id: currentWeek.id,
            week_number: currentWeek.week_number,
            start_date: currentWeek.start_date,
            end_date: currentWeek.end_date,
          };
        }

        const challengeData = await challengeRepository.getMonthChallenge(currentMonthRecord.id);
        if (challengeData) {
          result.challenge = {
            month_challenge_id: challengeData.month_challenge_id,
            id: challengeData.id,
            title: challengeData.title,
            description: challengeData.description,
            icon: challengeData.icon,
          };
        }
      }
    }

    return result;
  }
}

module.exports = new ShortcutsService();
