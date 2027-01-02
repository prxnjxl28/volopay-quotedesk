const { handleHealth } = require('../lib/http');
module.exports = (req, res) => handleHealth(req, res);
