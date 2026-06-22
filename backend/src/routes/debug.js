const express = require('express');
const router = express.Router();
const ring = require('../cache/hashRing');
const { getClient } = require('../cache/redisClients');

const nodePorts = {
  'redis-0': 6379,
  'redis-1': 6380,
  'redis-2': 6381
};

router.get('/debug', async (req, res) => {
  try {
    const { prefix } = req.query;
    const mode = req.query.mode || 'trending';

    if (prefix === undefined) {
      return res.status(400).json({ error: 'prefix query param is required.' });
    }

    const trimmedPrefix = prefix.toLowerCase().trim();
    const cacheKey = `suggest:${mode}:${trimmedPrefix}`;
    const node = ring.getNode(cacheKey);
    const client = getClient(node);

    let cachedSuggestions = null;
    let ttlRemaining = -2; // Redis TTL returns -2 if key does not exist
    let hit = false;

    try {
      const val = await client.get(cacheKey);
      if (val !== null) {
        cachedSuggestions = JSON.parse(val);
        ttlRemaining = await client.ttl(cacheKey);
        hit = true;
      }
    } catch (redisErr) {
      console.error(`[debug-route] Redis error on node ${node}:`, redisErr);
      return res.status(500).json({ error: `Redis error on ${node}: ${redisErr.message}` });
    }

    return res.json({
      prefix: trimmedPrefix,
      mode,
      cacheKey,
      node,
      nodePort: nodePorts[node] || null,
      hit,
      cachedSuggestions,
      ttlRemaining
    });
  } catch (err) {
    console.error('[debug-route] error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

module.exports = router;
