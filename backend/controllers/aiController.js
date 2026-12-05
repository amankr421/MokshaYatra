const { aiClient } = require('../services/aiServiceClient');
const { workersAi, answerWithWorkersAi } = require('../services/workersAi');

// Forwards a request body to the Python AI service and relays its
// response back, translating connection failures into a clean 503
// instead of letting axios's raw error (or a hang) reach the client.
async function proxyToAiService(path, req, res) {
  try {
    const response = await aiClient.post(path, req.body);
    res.status(response.status).json(response.data);
  } catch (err) {
    if (err.response && [400, 422].includes(err.response.status)) {
      return res.status(400).json({ success: false, message: 'Check your assistant request and try again.' });
    }
    console.error('AI request failed', { requestId: req.id, path, code: err.code, status: err.response?.status });
    return res.status(503).json({
      success: false,
      message: 'The AI assistant is currently unavailable. Please try again shortly.',
    });
  }
}

async function chat(req, res) {
  const binding = workersAi.getStore();
  if (!binding) return proxyToAiService('/api/chat', req, res);
  try {
    const answer = await answerWithWorkersAi(binding, req.body);
    if (!answer) return res.status(400).json({ success: false, message: 'Enter a question of up to 1,000 characters.' });
    return res.json(answer);
  } catch (error) {
    console.error('Workers AI request failed', { requestId: req.id, code: error.code });
    return res.status(503).json({ success: false, message: 'The live assistant is unavailable. Please try again shortly.' });
  }
}

async function recommend(req, res) {
  await proxyToAiService('/api/recommend', req, res);
}

module.exports = { chat, recommend };
