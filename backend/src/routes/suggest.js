const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const ring = require('../cache/hashRing');
const { getClient } = require('../cache/redisClients');

router.get('/', async (req, res) => {
  try {
    const rawQ = req.query.q || '';
    const q = rawQ.toLowerCase().trim();
    const mode = req.query.mode === 'basic' ? 'basic' : 'trending';

    const cacheKey = `suggest:${mode}:${q}`;
    const node = ring.getNode(cacheKey);
    const client = getClient(node);
    const ttl = Number(process.env.CACHE_TTL) || 60;

    let cachedVal = null;
    try {
      cachedVal = await client.get(cacheKey);
    } catch (redisErr) {
      console.error(`[redis-error] failed to read from ${node}:`, redisErr);
      // Fallback to database below on error
    }

    if (cachedVal) {
      console.log(`CACHE HIT [${node}] ${cacheKey}`);
      return res.json({
        query: q,
        mode,
        source: 'cache',
        node,
        suggestions: JSON.parse(cachedVal)
      });
    }

    console.log(`CACHE MISS [${node}] ${cacheKey}`);

    let dbQuery = '';
    let dbParams = [];

    if (q === '') {
      // Empty prefix (global trending/popular)
      dbQuery = `
        SELECT query_text AS query, decayed_score AS score
        FROM searches
        ORDER BY decayed_score DESC
        LIMIT 10;
      `;
    } else {
      const matchPattern = `${q}%`;
      dbParams = [matchPattern];
      if (mode === 'basic') {
        dbQuery = `
          SELECT query_text AS query, CAST(search_count AS FLOAT) AS score
          FROM searches
          WHERE query_text LIKE $1
          ORDER BY search_count DESC
          LIMIT 10;
        `;
      } else {
        dbQuery = `
          SELECT query_text AS query, decayed_score AS score
          FROM searches
          WHERE query_text LIKE $1
          ORDER BY decayed_score DESC
          LIMIT 10;
        `;
      }
    }

    const { rows } = await pool.query(dbQuery, dbParams);

    // Format scores to floats/numbers
    const suggestions = rows.map(r => ({
      query: r.query,
      score: Number(r.score)
    }));

    // Cache the result
    try {
      await client.setex(cacheKey, ttl, JSON.stringify(suggestions));
    } catch (redisErr) {
      console.error(`[redis-error] failed to write to ${node}:`, redisErr);
    }

    return res.json({
      query: q,
      mode,
      source: 'db',
      node,
      suggestions
    });
  } catch (err) {
    console.error('[suggest-route] error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

module.exports = router;
