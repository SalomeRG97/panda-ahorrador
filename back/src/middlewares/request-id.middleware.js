const crypto = require('crypto');

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

function sanitizeRequestId(incoming) {
  if (typeof incoming === 'string') {
    const trimmed = incoming.trim();
    if (SAFE_REQUEST_ID_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
}

const requestId = (req, res, next) => {
  const id = sanitizeRequestId(req.headers['x-request-id']);
  req.id = id;
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};

requestId.sanitizeRequestId = sanitizeRequestId;
module.exports = requestId;

