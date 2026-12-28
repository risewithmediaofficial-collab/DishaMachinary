const NodeCache = require('node-cache');

const cache = new NodeCache({ stdTTL: 300, checkperiod: 60 });

module.exports = {
  get: (key) => cache.get(key),
  set: (key, val, ttl) => (ttl ? cache.set(key, val, ttl) : cache.set(key, val)),
  del: (key) => cache.del(key),
  flushPrefix: (prefix) => {
    const keys = cache.keys().filter((k) => k.startsWith(prefix));
    if (keys.length) cache.del(keys);
  },
  flushAll: () => cache.flushAll(),
};
