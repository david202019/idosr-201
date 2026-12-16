'use strict';
// Point d'entrée serverless Vercel : même handler que `node server.js` en local.
module.exports = require('../server').handler;
