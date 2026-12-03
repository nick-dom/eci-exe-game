const wrap = require('./_wrap'); const H = require('../lib/handlers');
module.exports = wrap(async (store, req, body, ip, q) => {
  switch(q.get('action')){
    case 'export': return H.exportData(store, req);
    case 'delete': return H.deleteAccount(store, req, body);
    case 'recover': return H.recover(store, req);
    case 'sessions': return H.sessions(store, req);
    case 'revoke': return H.revokeSessionById(store, req, body);
    default: throw new H.HttpError(404, 'ação desconhecida');
  }
}, ['GET', 'POST']);
