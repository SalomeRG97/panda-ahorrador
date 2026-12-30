const authService = require('../services/auth.service');
const logger = require('../config/logger');

class AdminController {
  async getAllUsers(req, res, next) {
    try {
      logger.info('[AdminController] GET /api/admin/users');
      const users = await authService.getAllUsers();
      res.json({ success: true, data: users });
    } catch (error) {
      next(error);
    }
  }

  async createUser(req, res, next) {
    try {
      const { email, username, name, role, password, isActive } = req.body;
      logger.info(`[AdminController] POST /api/admin/users -> ${logger.maskEmail(email)} (${role})`);
      const user = await authService.adminCreateUser(email, username, name, role, password, isActive);
      res.status(201).json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async updateUser(req, res, next) {
    try {
      const { id } = req.params;
      logger.info(`[AdminController] PUT /api/admin/users/${id}`);
      const user = await authService.adminUpdateUser(parseInt(id, 10), req.body, req.user?.id);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async deleteUser(req, res, next) {
    try {
      const { id } = req.params;
      logger.info(`[AdminController] DELETE /api/admin/users/${id}`);
      await authService.adminDeleteUser(parseInt(id, 10), req.user?.id);
      res.json({ success: true, message: 'Usuario desactivado' });
    } catch (error) {
      next(error);
    }
  }

  async toggleStatus(req, res, next) {
    try {
      const { id } = req.params;
      const { isActive } = req.body;
      logger.info(`[AdminController] PUT /api/admin/users/${id}/status -> active: ${isActive}`);
      const user = await authService.toggleUserStatus(parseInt(id, 10), isActive, req.user?.id);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async getRoles(req, res, next) {
    try {
      logger.info('[AdminController] GET /api/admin/roles');
      const roles = await authService.getAllRoles();
      res.json({ success: true, data: roles });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AdminController();
