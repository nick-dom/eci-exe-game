const wrap = require('./_wrap'); const H = require('../lib/handlers');
module.exports = wrap((store, req, body) => H.sync(store, req, body), ['POST']);
