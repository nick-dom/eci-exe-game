const { getStore } = require('../lib/store');
const { readJson, send, ip, handler } = require('../lib/http');
const { HttpError } = require('../lib/handlers');
/** envolve um handler "(store, req, body, ip)" com parse, erros e resposta JSON */
module.exports = (fn, methods) => handler(async (req, res) => {
  if(!methods.includes(req.method)) throw new HttpError(405, 'método não permitido');
  const body = req.method === 'GET' ? {} : await readJson(req);
  send(res, 200, await fn(getStore(), req, body, ip(req), new URL(req.url, 'http://x').searchParams));
});
