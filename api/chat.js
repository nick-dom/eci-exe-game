const wrap = require('./_wrap'); const H = require('../lib/handlers');
module.exports = wrap((store, req, body) => H.chat(store, req, body), ['POST']);
