// Ensures every test file has a valid strong JWT_SECRET before server.js's
// boot-time check runs (Phase 11) — otherwise the app would process.exit(1)
// the moment it's required. Uses an obviously-fake local Mongo URI since
// no real DB is reachable in this test environment (see README for what
// that does and doesn't let us test).
process.env.JWT_SECRET = 'test-secret-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
process.env.MONGODB_URI = 'mongodb://localhost:27017/mokshayatra_test';
process.env.PORT = '0'; // unused since server.js won't app.listen() under require.main check
process.env.AI_SERVICE_URL = 'http://localhost:8000'; // deliberately not running for most tests — see ai-proxy tests
process.env.DB_BUFFER_TIMEOUT_MS = '500'; // fail fast in tests — no real MongoDB is ever reachable here
process.env.PUBLIC_CUSTOMER_ACCOUNTS = 'true';
process.env.AI_ENABLED = 'true';
process.env.ADMIN_TOTP_SECRET = '';
process.env.ADMIN_EMAIL = '';

// Belt-and-suspenders: also set it directly in case a test file requires
// mongoose before config/db.js does (order shouldn't matter either way).
const mongoose = require('mongoose');
mongoose.set('bufferTimeoutMS', 500);
