const db = require('../config/database');
const repo = require('../repositories/recurrence.repository');
const expenseRepository = require('../repositories/expense.repository');
const ownershipRepository = require('../repositories/ownership.repository');
const expenseService = require('./expense.service');
const logger = require('../config/logger');
const AppError = require('../utils/app-error');

const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const toStr = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * Fechas (YYYY-MM-DD) en las que la regla cae dentro del mes dado.
 * Mensual/anual: si el día no existe en ese mes (ej. 31), se usa el último día.
 */
function occurrencesInMonth(rule, year, month) {
  const start = String(rule.start_date).slice(0, 10);
  const end = rule.end_date ? String(rule.end_date).slice(0, 10) : null;
  const firstDay = `${year}-${pad(month)}-01`;
  const lastDay = `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;
  const dates = [];

  const push = (d) => {
    if (d >= start && (!end || d <= end) && d >= firstDay && d <= lastDay) dates.push(d);
  };

  const startDate = parse(start);

  switch (rule.frequency) {
    case 'daily':
    case 'weekly':
    case 'biweekly': {
      const step = rule.frequency === 'daily' ? 1 : rule.frequency === 'weekly' ? 7 : 14;
      const first = parse(firstDay);
      const last = parse(lastDay);
      let cursor = startDate;
      if (cursor < first) {
        const diffDays = Math.floor((first.getTime() - cursor.getTime()) / DAY_MS);
        cursor = new Date(cursor.getTime() + Math.floor(diffDays / step) * step * DAY_MS);
        while (cursor < first) cursor = new Date(cursor.getTime() + step * DAY_MS);
      }
      while (cursor <= last) {
        push(toStr(cursor));
        cursor = new Date(cursor.getTime() + step * DAY_MS);
      }
      break;
    }
    case 'monthly': {
      const day = Math.min(startDate.getUTCDate(), daysInMonth(year, month));
      push(`${year}-${pad(month)}-${pad(day)}`);
      break;
    }
    case 'yearly': {
      if (month === startDate.getUTCMonth() + 1) {
        const day = Math.min(startDate.getUTCDate(), daysInMonth(year, month));
        push(`${year}-${pad(month)}-${pad(day)}`);
      }
      break;
    }
    default:
      break;
  }
  return dates;
}

class RecurrenceService {
  async materializeForMonth(rule, monthRow, options = {}, conn = db) {
    const dates = occurrencesInMonth(rule, monthRow.year, monthRow.month_number);
    if (!dates.length) return 0;

    const existing = await repo.getExistingDates(rule.id, monthRow.id, conn);
    const pendingDates = dates.filter((d) => !existing.has(d));
    if (!pendingDates.length) return 0;

    const weeks = pendingDates.length > 1 ? await repo.getWeeksForMonth(monthRow.id, conn) : [];
    let created = 0;

    for (const date of pendingDates) {
      let weekId = null;
      if (weeks.length > 0) {
        const matched = weeks.find(
          (w) => String(w.start_date).slice(0, 10) <= date && String(w.end_date).slice(0, 10) >= date
        );
        weekId = matched ? matched.id : null;
      } else {
        weekId = await repo.findWeekId(monthRow.id, date, conn);
      }

      const isInitialOccurrence =
        options.initialDate && options.initialRealAmount !== undefined && date === options.initialDate;
      const realAmt = isInitialOccurrence ? options.initialRealAmount : null;

      await repo.insertOccurrence(rule, monthRow.id, weekId, date, realAmt, conn);
      created++;
    }
    return created;
  }

  /** Crea la regla y genera los gastos en todos los meses ya creados del usuario dentro de una transacción. */
  async createSeries(userId, data) {
    const frequency = data.recurrence?.frequency;
    const recurrence = data.recurrence;
    const startDate = String(data.date).slice(0, 10);
    const endDate = recurrence?.end_date ? String(recurrence.end_date).slice(0, 10) : null;

    if (data.month_id != null) {
      await expenseService.assertDateInMonth(startDate, data.month_id);
    }

    await expenseService.assertValidCategoryForUser(data.category_id, userId);
    const resolvedPm = await expenseService._resolvePaymentMethodInput(data, userId);

    return await db.withTransaction(async (conn) => {
      const ruleId = await repo.create(
        userId,
        {
          category_id: data.category_id,
          concept: data.concept,
          budget_amount: data.budget_amount,
          payment_method: resolvedPm !== undefined ? resolvedPm : '',
          frequency,
          start_date: startDate,
          end_date: endDate,
        },
        conn
      );
      const rule =
        (await repo.getById(ruleId, conn)) || {
          id: ruleId,
          user_id: userId,
          category_id: data.category_id,
          concept: data.concept,
          budget_amount: data.budget_amount,
          payment_method: resolvedPm !== undefined ? resolvedPm : '',
          frequency,
          start_date: startDate,
          end_date: endDate,
        };

      const months = await repo.getMonthsForUser(userId, conn);
      let total = 0;
      for (const m of months) {
        total += await this.materializeForMonth(
          rule,
          m,
          { initialDate: startDate, initialRealAmount: data.real_amount ?? null },
          conn
        );
      }
      logger.info(`[RecurrenceService] Serie ${ruleId} (${frequency}) creó ${total} gastos`);
      return { ruleId, created: total };
    });
  }

  /** Al crear un año nuevo, aplica las series activas del usuario a sus meses. */
  async materializeForYear(userId, yearId, conn = db) {
    const rules = await repo.getAllForUser(userId, conn);
    if (!rules.length) return;
    const months = await repo.getMonthsForYear(yearId, conn);
    let total = 0;
    for (const rule of rules) {
      for (const m of months) total += await this.materializeForMonth(rule, m, {}, conn);
    }
    logger.info(`[RecurrenceService] Año ${yearId}: ${total} gastos recurrentes generados`);
  }

  async deleteSeriesFromExpense(userId, expenseId) {
    return await this.deleteBudgetWithScope(userId, expenseId, 'future');
  }

  /**
   * Elimina un gasto presupuestado respetando el alcance elegido:
   * - 'single': Borra solo este gasto puntual.
   * - 'future': Borra este gasto y las ocurrencias futuras (conservando las pasadas).
   * - 'all': Borra toda la serie (todas las ocurrencias pasadas y futuras) y la regla recurrente.
   */
  async deleteBudgetWithScope(userId, expenseId, scope = 'single') {
    const exp = await expenseRepository.getBudgetExpenseById(expenseId);
    if (!exp) {
      throw new AppError(404, 'Gasto presupuestado no encontrado');
    }

    const ownerId = await ownershipRepository.getBudgetExpenseOwnerId(expenseId);
    if (!ownerId || (userId != null && Number(ownerId) !== Number(userId))) {
      throw new AppError(404, 'Gasto presupuestado no encontrado');
    }

    if (!exp.recurrence_id || scope === 'single') {
      logger.info(`[RecurrenceService] Eliminando gasto individual ID ${expenseId}`);
      await expenseService.deleteBudgetExpense(expenseId, ownerId);
      return true;
    }

    if (scope === 'all') {
      logger.info(`[RecurrenceService] Eliminando toda la serie recurrente ID ${exp.recurrence_id}`);
      const rule = await repo.getById(exp.recurrence_id);
      if (rule && Number(rule.user_id) === Number(ownerId)) {
        await db.withTransaction(async (conn) => {
          await repo.deleteAllOccurrences(exp.recurrence_id, conn);
          await repo.delete(exp.recurrence_id, conn);
        });
      } else {
        await expenseService.deleteBudgetExpense(expenseId, ownerId);
      }
      return true;
    }

    if (scope === 'future') {
      logger.info(`[RecurrenceService] Eliminando ocurrencias futuras de serie ID ${exp.recurrence_id} desde ${exp.date}`);
      return await this.deleteSeriesFrom(ownerId, exp.recurrence_id, exp.date);
    }

    await expenseService.deleteBudgetExpense(expenseId, ownerId);
    return true;
  }

  /** Elimina esta ocurrencia y las siguientes; las anteriores se conservan. */
  async deleteSeriesFrom(userId, recurrenceId, fromDate) {
    const rule = await repo.getById(recurrenceId);
    if (!rule || Number(rule.user_id) !== Number(userId)) {
      throw new AppError(404, 'Serie no encontrada');
    }
    const from = String(fromDate).slice(0, 10);
    await db.withTransaction(async (conn) => {
      await repo.deleteOccurrencesFrom(recurrenceId, from, conn);
      if (String(rule.start_date).slice(0, 10) >= from) {
        await repo.delete(recurrenceId, conn);
      } else {
        const prev = parse(from);
        prev.setUTCDate(prev.getUTCDate() - 1);
        await repo.setEndDate(recurrenceId, toStr(prev), conn);
      }
    });
    return true;
  }

  /**
   * Actualiza un gasto presupuestado respetando el alcance elegido:
   * - 'single': Actualiza solo este gasto puntual.
   * - 'future': Actualiza este y los gastos futuros (conservando montos reales individuales).
   * - 'all': Actualiza todas las ocurrencias de la serie (conservando montos reales individuales).
   */
  async updateBudgetWithScope(userId, expenseId, data, scope = 'single') {
    const exp = await expenseRepository.getBudgetExpenseById(expenseId);
    if (!exp) {
      throw new AppError(404, 'Gasto presupuestado no encontrado');
    }

    const ownerId = await ownershipRepository.getBudgetExpenseOwnerId(expenseId);
    if (!ownerId || (userId != null && Number(ownerId) !== Number(userId))) {
      throw new AppError(404, 'Gasto presupuestado no encontrado');
    }

    if (!exp.recurrence_id || scope === 'single') {
      logger.info(`[RecurrenceService] Actualizando gasto individual ID ${expenseId}`);
      return await expenseService.updateBudgetExpense(expenseId, data, ownerId);
    }

    const rule = await repo.getById(exp.recurrence_id);
    if (!rule || Number(rule.user_id) !== Number(ownerId)) {
      return await expenseService.updateBudgetExpense(expenseId, data, ownerId);
    }

    // Actualizar primero la ocurrencia editada (valida categoría, medio de pago y fecha-mes)
    await expenseService.updateBudgetExpense(expenseId, data, ownerId);

    const resolvedPm = await expenseService._resolvePaymentMethodInput(
      data,
      ownerId,
      rule.payment_method
    );

    const oldDateStr = String(exp.date).slice(0, 10);
    const newDateStr = data.date ? String(data.date).slice(0, 10) : oldDateStr;
    const dateChanged = newDateStr !== oldDateStr;

    const updatePayload = {
      category_id: data.category_id !== undefined ? data.category_id : rule.category_id,
      concept: data.concept !== undefined ? data.concept : rule.concept,
      budget_amount: data.budget_amount !== undefined ? data.budget_amount : rule.budget_amount,
      payment_method: resolvedPm !== undefined ? resolvedPm : rule.payment_method,
    };

    if (scope === 'all') {
      logger.info(`[RecurrenceService] Actualizando toda la serie recurrente ID ${rule.id}`);
      await db.withTransaction(async (conn) => {
        let updatedStartDate = undefined;
        if (dateChanged && (rule.frequency === 'monthly' || rule.frequency === 'yearly')) {
          const origStart = String(rule.start_date).slice(0, 10);
          const newDay = newDateStr.slice(8, 10);
          updatedStartDate = `${origStart.slice(0, 8)}${newDay}`;
        }
        await repo.updateRule(
          rule.id,
          updatedStartDate ? { ...updatePayload, start_date: updatedStartDate } : updatePayload,
          conn
        );
        await repo.updateAllOccurrences(rule.id, updatePayload, conn);

        if (dateChanged) {
          await repo.deleteUnpaidOccurrencesAfter(rule.id, newDateStr, conn);
          const refreshedRule = (await repo.getById(rule.id, conn)) || {
            ...rule,
            ...updatePayload,
            ...(updatedStartDate ? { start_date: updatedStartDate } : {}),
          };
          const months = await repo.getMonthsForUser(ownerId, conn);
          for (const m of months) {
            await this.materializeForMonth(refreshedRule, m, {}, conn);
          }
        }
      });
      return true;
    }

    if (scope === 'future') {
      const fromDate = oldDateStr;
      const effectiveStart = newDateStr;
      const ruleStartDate = String(rule.start_date).slice(0, 10);
      logger.info(`[RecurrenceService] Actualizando serie ID ${rule.id} desde fecha ${fromDate}`);

      await db.withTransaction(async (conn) => {
        const minBound = effectiveStart < fromDate ? effectiveStart : fromDate;

        if (fromDate <= ruleStartDate) {
          await repo.updateRule(
            rule.id,
            dateChanged ? { ...updatePayload, start_date: effectiveStart } : updatePayload,
            conn
          );
          await repo.updateOccurrencesFrom(rule.id, minBound, rule.id, updatePayload, conn);
          if (dateChanged) {
            await repo.deleteUnpaidOccurrencesAfter(rule.id, effectiveStart, conn);
            const refreshedRule = (await repo.getById(rule.id, conn)) || {
              ...rule,
              ...updatePayload,
              start_date: effectiveStart,
            };
            const months = await repo.getMonthsForUser(ownerId, conn);
            for (const m of months) {
              await this.materializeForMonth(refreshedRule, m, {}, conn);
            }
          }
        } else {
          const cutBase = minBound;
          const prev = parse(cutBase);
          prev.setUTCDate(prev.getUTCDate() - 1);
          await repo.setEndDate(rule.id, toStr(prev), conn);

          const newRuleId = await repo.create(
            ownerId,
            {
              category_id: updatePayload.category_id,
              concept: updatePayload.concept,
              budget_amount: updatePayload.budget_amount,
              payment_method: updatePayload.payment_method,
              frequency: rule.frequency,
              start_date: effectiveStart,
              end_date: rule.end_date,
            },
            conn
          );

          await repo.updateOccurrencesFrom(rule.id, minBound, newRuleId, updatePayload, conn);

          if (dateChanged) {
            await repo.deleteUnpaidOccurrencesAfter(newRuleId, effectiveStart, conn);
            const newRule = (await repo.getById(newRuleId, conn)) || {
              id: newRuleId,
              user_id: ownerId,
              ...updatePayload,
              frequency: rule.frequency,
              start_date: effectiveStart,
              end_date: rule.end_date,
            };
            const months = await repo.getMonthsForUser(ownerId, conn);
            for (const m of months) {
              await this.materializeForMonth(newRule, m, {}, conn);
            }
          }
        }
      });
      return true;
    }

    return true;
  }
}

module.exports = new RecurrenceService();
module.exports.occurrencesInMonth = occurrencesInMonth;
