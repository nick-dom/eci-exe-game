const wrap = require('./_wrap'); const H = require('../lib/handlers');
module.exports = wrap(async (store, req, body, ip, q) => {
  switch(q.get('action')){
    case 'register': return H.register(store, body, ip);
    case 'login': return H.login(store, body, ip);
    case 'logout': return H.logout(store, req);
    case 'me': return H.me(store, req);
    default: throw new H.HttpError(404, 'ação desconhecida');
  }
}, ['GET', 'POST']);
