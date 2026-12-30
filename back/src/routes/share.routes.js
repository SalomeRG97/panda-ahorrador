const express = require('express');
const router = express.Router();
const shareController = require('../controllers/share.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { shareLimiter } = require('../middlewares/rate-limit.middleware');
const { shareBodySchema, viewerIdParamSchema } = require('../validators/share.validator');

router.use(authenticate);

// Regular puede compartir con viewers
router.post('/', shareLimiter, authorize('regular', 'admin'), validate({ body: shareBodySchema }), (req, res, next) => shareController.shareData(req, res, next));
router.delete('/:viewerId', authorize('regular', 'admin'), validate({ params: viewerIdParamSchema }), (req, res, next) => shareController.removeShare(req, res, next));
router.get('/my-viewers', authorize('regular', 'admin'), (req, res, next) => shareController.getMyViewers(req, res, next));

// Viewer puede ver quién le compartió
router.get('/shared-with-me', authorize('viewer', 'admin'), (req, res, next) => shareController.getSharedWithMe(req, res, next));

module.exports = router;
