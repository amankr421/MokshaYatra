const { AsyncLocalStorage } = require('node:async_hooks');

const databaseContext = new AsyncLocalStorage();
const executionContext = new AsyncLocalStorage();

function database() {
  const db = databaseContext.getStore();
  if (!db) throw new Error('D1 database binding is unavailable.');
  return db;
}

function defer(task) {
  executionContext.getStore().waitUntil(task);
}

module.exports = { database, databaseContext, executionContext, defer };
