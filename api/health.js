module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ ok: true, ai: !!process.env.ANTHROPIC_API_KEY, db: !!(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL), time: Date.now() }));
};
