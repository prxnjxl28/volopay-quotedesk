const { handleQuote } = require('../../lib/http');
module.exports = (req, res) => handleQuote(req, res, req.query.id);
