const express = require('express');
const router = express.Router();
const multer = require('multer');
const profileController = require('../controllers/profile.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rate-limit.middleware');
const { validate } = require('../middlewares/validate.middleware');
const { updateProfileSchema, changePasswordSchema } = require('../validators/profile.validator');
const AppError = require('../utils/app-error');

// Subida en memoria (máx 2MB) para validar magic bytes reales antes de tocar disco
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new AppError(400, 'Solo se permiten imágenes (JPEG, PNG, GIF, WEBP)'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 2 * 1024 * 1024 } // 2MB
});

router.use(authenticate);

router.get('/', (req, res, next) => profileController.getProfile(req, res, next));
router.put('/', validate({ body: updateProfileSchema }), (req, res, next) => profileController.updateProfile(req, res, next));
router.put('/password', validate({ body: changePasswordSchema }), (req, res, next) => profileController.changePassword(req, res, next));
router.post('/avatar', uploadLimiter, upload.single('avatar'), (req, res, next) => profileController.uploadAvatar(req, res, next));

module.exports = router;
