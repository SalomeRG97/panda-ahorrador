const db = require('../config/database');
const yearRepository = require('../repositories/year.repository');
const monthRepository = require('../repositories/month.repository');
const weekRepository = require('../repositories/week.repository');
const challengeRepository = require('../repositories/challenge.repository');
const ownershipRepository = require('../repositories/ownership.repository');
const { getMonthName, getDaysInMonth, calculateWeeksForMonth } = require('../utils/date-helpers');
const recurrenceService = require('./recurrence.service');
const logger = require('../config/logger');
const AppError = require('../utils/app-error');

class YearService {
  async getAllYears(userId) {
    logger.info(`[YearService] Obteniendo todos los años para usuario ID: ${userId}`);
    return await yearRepository.getAll(userId);
  }

  async getYearById(id) {
    logger.info(`[YearService] Buscando año por ID: ${id}`);
    const yearObj = await yearRepository.getById(id);
    if (!yearObj) {
      throw new AppError(404, 'Año no encontrado');
    }
    const months = await monthRepository.getByYearId(id);
    return { ...yearObj, months };
  }

  async createYear(year, startMonth, userId) {
    logger.info(`[YearService] Creando nuevo año ${year} iniciando en el mes ${startMonth} para usuario ID: ${userId}`);

    const existingYears = await yearRepository.getAll(userId);
    if (existingYears.some(y => Number(y.year) === Number(year))) {
      throw new AppError(400, `El año ${year} ya ha sido creado previamente`);
    }

    return await db.withTransaction(async (conn) => {
      const yearId = await yearRepository.create(year, startMonth, 12, userId, conn);
      const createdMonths = [];

      for (let m = parseInt(startMonth, 10); m <= 12; m++) {
        const monthName = getMonthName(m);
        const monthId = await monthRepository.create(yearId, m, monthName, conn);

        const weeks = calculateWeeksForMonth(year, m);
        for (const w of weeks) {
          await weekRepository.create(monthId, w.week_number, w.start_date, w.end_date, conn);
        }

        const randomChallenge = await challengeRepository.getRandomChallenge(conn);
        if (randomChallenge) {
          const monthChallengeId = await challengeRepository.assignChallengeToMonth(monthId, randomChallenge.id, conn);
          const daysInMonth = getDaysInMonth(year, m);
          await challengeRepository.initializeProgress(monthChallengeId, daysInMonth, conn);
        }

        createdMonths.push({ id: monthId, month_number: m, month_name: monthName });
      }

      // Materializar gastos recurrentes existentes en la misma transacción
      await recurrenceService.materializeForYear(userId, yearId, conn);

      logger.info(`[YearService] Año ${year} creado exitosamente con ${createdMonths.length} meses inicializados`);
      return { id: yearId, year, start_month: startMonth, end_month: 12, months: createdMonths };
    });
  }

  async deleteYear(id, userId) {
    logger.info(`[YearService] Eliminando año ID: ${id}`);
    const ownerId = await ownershipRepository.getYearOwnerId(id);
    if (!ownerId || (userId != null && Number(ownerId) !== Number(userId))) {
      throw new AppError(404, 'Año no encontrado');
    }
    return await yearRepository.delete(id, ownerId);
  }
}

module.exports = new YearService();
