require('dotenv').config({ quiet: true });
const { MongoClient } = require('mongodb');

async function ping() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not configured.');
    process.exitCode = 1;
    return;
  }
  let client;
  try {
    client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 });
    await client.db().command({ ping: 1 });
    console.log('MongoDB ping passed.');
  } catch (error) {
    console.error('MongoDB ping failed.', { name: error.name, code: error.code });
    process.exitCode = 1;
  } finally {
    await client?.close();
  }
}

ping();
