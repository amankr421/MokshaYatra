const axios = require('axios');

// Single point of contact for the Python AI service (RAG + ML +
// chatbot router — Phases 6-8). Backend acts as a proxy so the browser
// never talks to the AI service directly and never needs to know its
// URL/port — also means only ONE origin (this backend) needs to be in
// anyone's CORS allowlist, and auth/rate-limiting can be added here later
// without touching the Python service.
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

const aiClient = axios.create({
  baseURL: AI_SERVICE_URL,
  timeout: 16000,
  maxContentLength: 64 * 1024,
  maxRedirects: 0,
  headers: process.env.AI_INTERNAL_TOKEN ? { 'X-Internal-AI-Token': process.env.AI_INTERNAL_TOKEN } : undefined,
});

module.exports = { aiClient, AI_SERVICE_URL };
