// Centralized error handler. Distinguishes Mongoose validation/cast errors
// (client's fault -> 400) from unexpected errors (server's fault -> 500),
// and never leaks stack traces or internal details to the response.
function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, next) {
  if (!err.statusCode || err.statusCode >= 500) {
    console.error('Request failed', { requestId: req.id, name: err.name, code: err.code });
  }

  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map((e) => e.message).join(', ');
    return res.status(400).json({ success: false, message });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Invalid ${err.path}` });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ success: false, message: `Duplicate value for ${field}` });
  }

  res.status(err.statusCode || 500).json({
    success: false,
    message: err.expose ? err.message : 'Something went wrong on our end.',
    requestId: req.id,
  });
}

module.exports = { notFound, errorHandler };
