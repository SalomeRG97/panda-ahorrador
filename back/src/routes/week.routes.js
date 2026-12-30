const express = require('express');
const router = express.Router();
const weekController = require('../controllers/week.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { resolveOwnership } = require('../middlewares/ownership.middleware');
const { assertOwnership } = require('../middlewares/resource-ownership.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { idParamSchema, monthIdParamSchema, viewAsQuerySchema } = require('../validators/week.validator');

router.get(
  '/month/:monthId',
  authenticate,
  validate({ params: monthIdParamSchema, query: viewAsQuerySchema }),
  resolveOwnership,
  assertOwnership('month', (req) => req.params.monthId),
  (req, res, next) => weekController.getByMonth(req, res, next)
);
router.get(
  '/:id',
  authenticate,
  validate({ params: idParamSchema, query: viewAsQuerySchema }),
  resolveOwnership,
  assertOwnership('week', (req) => req.params.id),
  (req, res, next) => weekController.getDetail(req, res, next)
);

module.exports = router;
