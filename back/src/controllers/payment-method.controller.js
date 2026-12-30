const paymentMethodService = require('../services/payment-method.service');

class PaymentMethodController {
  async getAll(req, res, next) {
    try {
      const userId = req.effectiveUserId || req.user.id;
      const data = await paymentMethodService.getAllForUser(userId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      const userId = req.effectiveUserId || req.user.id;
      const { name } = req.body;
      const created = await paymentMethodService.create(userId, name);
      res.status(201).json({ success: true, data: created });
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      const id = Number(req.params.id);
      const userId = req.effectiveUserId || req.user.id;
      const { name } = req.body;
      const updated = await paymentMethodService.update(id, userId, name);
      res.json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  }

  async delete(req, res, next) {
    try {
      const id = Number(req.params.id);
      const userId = req.effectiveUserId || req.user.id;
      await paymentMethodService.delete(id, userId);
      res.json({ success: true, message: 'Medio de pago eliminado' });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PaymentMethodController();
