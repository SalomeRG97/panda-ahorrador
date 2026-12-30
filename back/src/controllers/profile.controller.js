const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const authService = require('../services/auth.service');
const authController = require('./auth.controller');
const logger = require('../config/logger');
const AppError = require('../utils/app-error');

const AVATARS_DIR = path.join(__dirname, '../../uploads/avatars');

/**
 * Detecta el formato real de imagen inspeccionando sus magic bytes binarios.
 * Retorna la extensión segura o null si el contenido no corresponde a una imagen permitida.
 */
function detectSafeImageExtension(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return '.jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return '.png';
  }
  // GIF: GIF87a o GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return '.gif';
  }
  // WEBP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return '.webp';
  }

  return null;
}

class ProfileController {
  async getProfile(req, res, next) {
    try {
      logger.info('[ProfileController] GET /api/profile');
      const user = await authService.getProfile(req.user.id);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req, res, next) {
    try {
      const { name, email, username } = req.body;
      logger.info('[ProfileController] PUT /api/profile');
      const user = await authService.updateProfile(req.user.id, { name, email, username });
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req, res, next) {
    try {
      const { oldPassword, newPassword } = req.body;
      logger.info('[ProfileController] PUT /api/profile/password');
      const session = await authService.changePassword(
        req.user.id,
        oldPassword,
        newPassword,
        authController.getRequestMeta(req)
      );
      if (session?.refreshToken) {
        authController.setRefreshCookie(res, session.refreshToken);
      }
      res.json({
        success: true,
        message: 'Contraseña actualizada correctamente',
        data: session?.accessToken
          ? {
              user: session.user,
              accessToken: session.accessToken,
            }
          : undefined,
      });
    } catch (error) {
      next(error);
    }
  }

  async uploadAvatar(req, res, next) {
    try {
      logger.info('[ProfileController] POST /api/profile/avatar');

      if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
        return res.status(400).json({ success: false, message: 'No se envió ninguna imagen' });
      }

      const safeExt = detectSafeImageExtension(req.file.buffer);
      if (!safeExt) {
        throw new AppError(
          400,
          'El contenido del archivo no corresponde a una imagen válida (JPEG, PNG, GIF o WEBP)'
        );
      }

      await fs.promises.mkdir(AVATARS_DIR, { recursive: true });
      const randomSuffix = crypto.randomBytes(8).toString('hex');
      const filename = `avatar-${req.user.id}-${Date.now()}-${randomSuffix}${safeExt}`;
      const targetPath = path.join(AVATARS_DIR, filename);

      await fs.promises.writeFile(targetPath, req.file.buffer);

      const avatarUrl = `/uploads/avatars/${filename}`;
      const { user, previousAvatarUrl } = await authService.updateAvatar(req.user.id, avatarUrl);

      // Limpiar archivo anterior si era un avatar local distinto al nuevo
      if (
        typeof previousAvatarUrl === 'string' &&
        previousAvatarUrl.startsWith('/uploads/avatars/')
      ) {
        const oldBasename = path.basename(previousAvatarUrl);
        if (oldBasename && oldBasename !== filename) {
          const oldPath = path.join(AVATARS_DIR, oldBasename);
          fs.promises.unlink(oldPath).catch(() => {});
        }
      }

      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ProfileController();
