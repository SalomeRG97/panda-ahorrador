const authService = require('../services/auth.service');
const config = require('../config/environment');
const logger = require('../config/logger');
const AppError = require('../utils/app-error');

const REFRESH_COOKIE_NAME = 'refreshToken';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

function getRefreshCookieOptions() {
  const isProd = config.nodeEnv === 'production';
  const configuredSameSite = (process.env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const sameSite =
    configuredSameSite === 'lax' || configuredSameSite === 'strict' || configuredSameSite === 'none'
      ? configuredSameSite
      : isProd
        ? 'none'
        : 'lax';
  return {
    httpOnly: true,
    secure: isProd || sameSite === 'none',
    sameSite,
    path: '/api/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, getRefreshCookieOptions());
}

function clearRefreshCookie(res) {
  const { maxAge, ...clearOpts } = getRefreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE_NAME, clearOpts);
}

function getRequestMeta(req) {
  return {
    userAgent: req.headers?.['user-agent'] || null,
    ip: req.ip || req.socket?.remoteAddress || null,
  };
}

/**
 * Protección anti-CSRF para endpoints autenticados por cookie (SameSite=None):
 * - Si viene Origin, debe pertenecer a allowedOrigins.
 * - Si no viene Origin pero sí Referer, su origin debe pertenecer a allowedOrigins.
 * - Si el navegador marca Sec-Fetch-Site: cross-site y no envió ni Origin permitido
 *   ni cabecera personalizada X-Requested-With (que fuerza preflight CORS), se rechaza con 403.
 */
function assertTrustedCookieOrigin(req) {
  const isAllowedOrigin = req.app?.locals?.isAllowedOrigin;
  if (typeof isAllowedOrigin !== 'function') return;

  const origin = req.headers?.origin;
  if (origin) {
    if (!isAllowedOrigin(origin, req)) {
      throw new AppError(403, 'Origen no autorizado para operación de sesión', 'CSRF_ORIGIN_DENIED');
    }
    return;
  }

  const referer = req.headers?.referer;
  if (referer) {
    let refererOrigin = '';
    try {
      refererOrigin = new URL(referer).origin;
    } catch (_) {
      refererOrigin = '';
    }
    if (!isAllowedOrigin(refererOrigin, req)) {
      throw new AppError(403, 'Referer no autorizado para operación de sesión', 'CSRF_REFERER_DENIED');
    }
    return;
  }

  const secFetchSite = String(req.headers?.['sec-fetch-site'] || '').toLowerCase();
  const hasCustomHeader = Boolean(req.headers?.['x-requested-with']);
  if (secFetchSite === 'cross-site' && !hasCustomHeader) {
    throw new AppError(403, 'Petición cross-site bloqueada por protección CSRF', 'CSRF_BLOCKED');
  }
}

class AuthController {
  async register(req, res, next) {
    try {
      const { email, username, password, name } = req.body;
      logger.info(`[AuthController] POST /api/auth/register -> ${logger.maskEmail(email)}`);
      const result = await authService.register(email, username, password, name, getRequestMeta(req));
      setRefreshCookie(res, result.refreshToken);
      res.status(201).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      logger.info(`[AuthController] POST /api/auth/login -> ${logger.maskEmail(email)}`);
      const result = await authService.login(email, password, getRequestMeta(req));
      setRefreshCookie(res, result.refreshToken);
      res.json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          mustChangePassword: Boolean(result.mustChangePassword ?? result.user?.mustChangePassword),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async refresh(req, res, next) {
    try {
      assertTrustedCookieOrigin(req);
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      logger.info('[AuthController] POST /api/auth/refresh');
      const result = await authService.refreshToken(refreshToken, getRequestMeta(req));
      setRefreshCookie(res, result.refreshToken);
      res.json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          mustChangePassword: Boolean(result.mustChangePassword ?? result.user?.mustChangePassword),
        },
      });
    } catch (error) {
      clearRefreshCookie(res);
      next(error);
    }
  }

  async logout(req, res, next) {
    try {
      assertTrustedCookieOrigin(req);
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      logger.info('[AuthController] POST /api/auth/logout');
      await authService.logout(refreshToken);
      clearRefreshCookie(res);
      res.json({
        success: true,
        message: 'Sesión cerrada correctamente',
      });
    } catch (error) {
      clearRefreshCookie(res);
      next(error);
    }
  }

  async logoutAll(req, res, next) {
    try {
      logger.info(`[AuthController] POST /api/auth/logout-all -> User ID ${req.user.id}`);
      await authService.logoutAll(req.user.id);
      clearRefreshCookie(res);
      res.json({
        success: true,
        message: 'Sesiones cerradas en todos los dispositivos',
      });
    } catch (error) {
      next(error);
    }
  }

  async getMe(req, res, next) {
    try {
      logger.info(`[AuthController] GET /api/auth/me -> User ID ${req.user.id}`);
      const user = await authService.getProfile(req.user.id);
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  }
}

const controller = new AuthController();
controller.REFRESH_COOKIE_NAME = REFRESH_COOKIE_NAME;
controller.getRefreshCookieOptions = getRefreshCookieOptions;
controller.setRefreshCookie = setRefreshCookie;
controller.clearRefreshCookie = clearRefreshCookie;
controller.getRequestMeta = getRequestMeta;

module.exports = controller;
