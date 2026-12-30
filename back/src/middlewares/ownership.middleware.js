const authRepository = require('../repositories/auth.repository');
const { getUserWithCache } = require('./auth.middleware');
const logger = require('../config/logger');

function parseViewAsParam(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) return NaN;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : NaN;
}

/**
 * Middleware para verificar propiedad de datos.
 * - Admin: acceso total (valida que el usuario viewAs exista)
 * - Regular: solo sus propios datos (via user_id en years)
 * - Viewer: solo datos de usuarios que le compartieron (query param ?viewAs=userId)
 *
 * Resuelve el userId efectivo y lo adjunta como req.effectiveUserId
 */
const resolveOwnership = async (req, res, next) => {
  try {
    const { role, id: userId } = req.user;
    const viewAs = parseViewAsParam(req.query?.viewAs);

    if (Number.isNaN(viewAs)) {
      return res.status(400).json({
        success: false,
        message: 'Datos inválidos',
        errors: [{ field: 'viewAs', message: 'viewAs debe ser un entero positivo' }],
      });
    }

    if (role === 'admin') {
      if (viewAs && Number(viewAs) !== Number(userId)) {
        const targetUser = await getUserWithCache(viewAs);
        if (!targetUser) {
          return res.status(404).json({
            success: false,
            message: 'Usuario indicado en viewAs no encontrado',
          });
        }
        req.effectiveUserId = Number(viewAs);
        req.isViewingOther = true;
      } else {
        req.effectiveUserId = Number(userId);
      }
      return next();
    }

    if (role === 'viewer') {
      if (!viewAs) {
        const shares = await authRepository.findSharesByViewer(userId);
        if (shares.length === 0) {
          return res.status(403).json({
            success: false,
            message: 'No tienes acceso a ningún dato. Pide a un usuario Regular que comparta contigo.',
          });
        }
        req.effectiveUserId = shares[0].owner_id;
        req.availableOwners = shares.map((s) => s.owner_id);
        req.isViewer = true;
        return next();
      }

      const hasAccess = await authRepository.shareExists(viewAs, userId);
      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          message: 'No tienes acceso a los datos de este usuario',
        });
      }

      req.effectiveUserId = viewAs;
      req.isViewer = true;
      return next();
    }

    // Regular: solo sus propios datos
    req.effectiveUserId = userId;
    next();
  } catch (error) {
    logger.error(`[Ownership] Error verificando propiedad: ${error.message}`);
    next(error);
  }
};

module.exports = { resolveOwnership };
