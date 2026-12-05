const MAX_BYTES = 100 * 1024;

module.exports = async function requestBody(req, res, next) {
  const type = req.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (!['application/json', 'application/x-www-form-urlencoded'].includes(type)) return next();
  if (Number(req.get('Content-Length')) > MAX_BYTES) return res.status(413).json({ message: 'Request body is too large.' });
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > MAX_BYTES) return res.status(413).json({ message: 'Request body is too large.' });
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    req.body = body ? (type === 'application/json' ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body))) : {};
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ message: 'Invalid request body.' });
    return next();
  } catch {
    return res.status(400).json({ message: 'Invalid request body.' });
  }
};

// Express 4 eagerly reads these middleware factories from its body-parser dependency.
module.exports.json = () => module.exports;
module.exports.urlencoded = () => module.exports;
