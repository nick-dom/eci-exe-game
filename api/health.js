const { config, isConfigured } = require('../lib/ai-adapter');
module.exports = (req, res) => {
  const c = config();
  res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ ok: true, ai: isConfigured(), aiProvider: c.key ? c.provider : null, db: !!(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL), time: Date.now() }));
};
