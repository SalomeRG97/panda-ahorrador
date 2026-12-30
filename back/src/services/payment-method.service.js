const repo = require('../repositories/payment-method.repository');
const logger = require('../config/logger');
const AppError = require('../utils/app-error');

const RESERVED_METHOD = 'retiro de ahorros';

class PaymentMethodService {
  async getAllForUser(userId) {
    return await repo.getAllForUser(userId);
  }

  async create(userId, name) {
    const cleanName = String(name).trim();
    if (cleanName.toLowerCase() === RESERVED_METHOD) {
      throw new AppError(400, '"Retiro de ahorros" es un medio reservado del sistema');
    }
    if (await repo.findByName(userId, cleanName)) {
      throw new AppError(409, 'Ya tienes un medio de pago con ese nombre');
    }
    const id = await repo.create(userId, cleanName);
    return { id, name: cleanName };
  }

  async update(id, userId, name) {
    const cleanName = String(name).trim();
    if (cleanName.toLowerCase() === RESERVED_METHOD) {
      throw new AppError(400, '"Retiro de ahorros" es un medio reservado del sistema');
    }
    const current = await repo.getById(id);
    if (!current || Number(current.user_id) !== Number(userId)) {
      throw new AppError(404, 'Medio de pago no encontrado');
    }
    const dup = await repo.findByName(userId, cleanName);
    if (dup && Number(dup.id) !== Number(id)) {
      throw new AppError(409, 'Ya tienes un medio de pago con ese nombre');
    }
    await repo.rename(id, userId, current.name, cleanName);
    return { id, name: cleanName };
  }

  async delete(id, userId) {
    const current = await repo.getById(id);
    if (!current || Number(current.user_id) !== Number(userId)) {
      throw new AppError(404, 'Medio de pago no encontrado');
    }
    await repo.delete(id);
    logger.info(`[PaymentMethodService] Medio de pago ${id} eliminado`);
    return true;
  }
}

module.exports = new PaymentMethodService();
