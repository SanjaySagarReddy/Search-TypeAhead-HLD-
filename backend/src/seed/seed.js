require('dotenv').config();
const pool = require('../db/pool');
const ring = require('../cache/hashRing');
const { getClient } = require('../cache/redisClients');

const queries = [
  'apple', 'mango', 'banana', 'apricot', 'avocado',
  'search engine', 'searching', 'searched', 'search bar',
  'the quick', 'the last', 'the office',
  'javascript', 'java', 'jquery',
  'python', 'pytorch', 'pylint',
  'node.js', 'nodejs', 'nodemon',
  'react', 'redux', 'redis',
  'database', 'data science', 'dark mode',
  'football', 'food delivery', 'forum',
  'github', 'gitlab', 'google',
  'netflix', 'next.js', 'nginx',
  'typescript', 'tailwind', 'terminal',
  'ubuntu', 'unity', 'url shortener',
  'video streaming', 'visual studio', 'vim'
];

async function seed() {
  console.log('[seed] Starting database seeding...');
  
  // Step 1: Create Schema (Ensuring exact text_pattern_ops index specification)
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS searches (
        query_text        TEXT PRIMARY KEY,
        search_count      INT DEFAULT 1,
        decayed_score     FLOAT DEFAULT 1.0,
        last_searched_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_prefix
        ON searches (query_text text_pattern_ops);
    `);
    console.log('[seed] Created database schema and pattern operator index successfully.');
  } catch (err) {
    console.error('[seed] Error creating table or index:', err);
    process.exit(1);
  }

  // Step 2: Seed Rows
  for (const q of queries) {
    const searchCount = Math.floor(Math.random() * (10000 - 100 + 1)) + 100;
    const decayedScore = searchCount; // Equal to search count initially
    try {
      await pool.query(`
        INSERT INTO searches (query_text, search_count, decayed_score, last_searched_at)
        VALUES ($1, $2, $3, NOW() - (random() * interval '48 hours'))
        ON CONFLICT (query_text) DO NOTHING;
      `, [q, searchCount, decayedScore]);
    } catch (err) {
      console.error(`[seed] Failed to insert seed row "${q}":`, err);
    }
  }
  console.log('[seed] Seeded all query rows into database.');

  // Step 3: Cache Warm-up
  // Extract unique first letters from seed terms
  const firstLetters = [...new Set(queries.map(q => q[0].toLowerCase()))].sort();
  const ttl = Number(process.env.CACHE_TTL) || 60;

  console.log(`[seed] Warming up cache for unique first letters: ${firstLetters.join(', ')}`);

  for (const letter of firstLetters) {
    const matchPattern = `${letter}%`;
    
    for (const mode of ['basic', 'trending']) {
      let dbQuery = '';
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

      try {
        const { rows } = await pool.query(dbQuery, [matchPattern]);
        const suggestions = rows.map(r => ({
          query: r.query,
          score: Number(r.score)
        }));

        const cacheKey = `suggest:${mode}:${letter}`;
        const node = ring.getNode(cacheKey);
        const client = getClient(node);

        await client.setex(cacheKey, ttl, JSON.stringify(suggestions));
        console.log(`[warmup] Wrote "${cacheKey}" to Redis node "${node}"`);
      } catch (err) {
        console.error(`[warmup] Error warming up "${letter}" in mode "${mode}":`, err);
      }
    }
  }

  console.log('[seed] Cache warmup completed.');
  
  // Close database pool and redis clients to exit cleanly
  await pool.end();
  const { clients } = require('../cache/redisClients');
  for (const client of Object.values(clients)) {
    client.disconnect();
  }
  console.log('[seed] Seeding process complete. Exiting.');
}

seed();
