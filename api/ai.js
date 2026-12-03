const wrap = require('./_wrap'); const H = require('../lib/handlers');
module.exports = wrap((store, req, body) => H.aiLine(store, req, body), ['POST']);
