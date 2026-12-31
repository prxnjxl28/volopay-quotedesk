const { send } = require('../lib/http');
module.exports = (req, res) => send(res, 200, { ok: true, app: 'quotedesk', aiInsideApp: false });
