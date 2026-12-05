module.exports = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1
  ? require('../d1/rateLimits')
  : require('./nodeRateLimiters');
