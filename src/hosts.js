const net = require('node:net');

// DNS rebinding needs a domain name, so bare IP addresses and listed names are safe.
function isAllowedHost(header = '', allowed = []) {
  const match = /^(\[[^\]]+\]|[^:[\]]+)(?::\d+)?$/.exec(header);
  if (!match) return false;
  const name = match[1].replace(/^\[|\]$/g, '').toLowerCase();
  return net.isIP(name) !== 0 || name === 'localhost' || allowed.includes(name);
}

module.exports = { isAllowedHost };
