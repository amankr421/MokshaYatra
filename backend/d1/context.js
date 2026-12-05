const { AsyncLocalStorage } = require('node:async_hooks');

const databaseContext = new AsyncLocalStorage();

function database() {
  const db = databaseContext.getStore();
  if (!db) throw new Error('D1 database binding is unavailable.');
  return db;
}

module.exports = { database, databaseContext };
