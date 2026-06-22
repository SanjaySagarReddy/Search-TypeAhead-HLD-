const pool = require('../db/pool');
const ring = require('../cache/hashRing');
const { getClient } = require('../cache/redisClients');

const buffer = new Map();
const BATCH_FLUSH_SIZE = Number(process.env.BATCH_FLUSH_SIZE) || 50;

/**
 * Decay formula explanation:
 * 
 * new_score = old_score * e^(-lambda * delta_t) + count_delta
 * 
 * where lambda = ln(2) / half_life = 0.693 / half_life_seconds
 * 
 * At DECAY_HALF_LIFE_SECONDS=60 (1 minute):
 * - A score of 1000 decays to 500 after 1 minute of no searches
 * - A score of 1000 decays to 250 after 2 minutes of no searches
 * - A fresh query with count_delta=1 starts scoring at 1.0
 * 
 * This means a trending query from 5 minutes ago scores near zero
 * against a query searched once right now. This differentiates the
 * basic mode (raw counts) from trending mode (decayed score).
 */

function record(queryText) {
  if (!queryText || typeof queryText !== 'string') return;
  const key = queryText.toLowerCase().trim();
  if (!key) return;
  buffer.set(key, (buffer.get(key) || 0) + 1);
  if (buffer.size >= BATCH_FLUSH_SIZE) {
    flush().catch(err => console.error('[batch] flush error during size trigger:', err));
  }
}

async function flush() {
  if (buffer.size === 0) return;
  const entries = [...buffer.entries()];
  buffer.clear();

  const halfLifeSeconds = Number(process.env.DECAY_HALF_LIFE_SECONDS) || 60;

  for (const [queryText, countDelta] of entries) {
    try {
      await pool.query(`
        INSERT INTO searches (query_text, search_count, decayed_score, last_searched_at)
        VALUES ($1, $2, $2, NOW())
        ON CONFLICT (query_text) DO UPDATE SET
          decayed_score    = searches.decayed_score
                             * EXP(-0.693 * EXTRACT(EPOCH FROM
                                 (NOW() - searches.last_searched_at)) / $3)
                             + $2,
          search_count     = searches.search_count + $2,
          last_searched_at = NOW()
      `, [queryText, countDelta, halfLifeSeconds]);
    } catch (err) {
      console.error(`[batch] failed to update query "${queryText}":`, err);
    }
  }

  // Invalidate affected cache keys in Redis
  for (const [queryText] of entries) {
    // For query "search engine", prefix invalidations: "s", "se", "sea", ..., "search engine"
    for (let i = 1; i <= queryText.length; i++) {
      const prefix = queryText.slice(0, i);
      for (const mode of ['basic', 'trending']) {
        const cacheKey = `suggest:${mode}:${prefix}`;
        const node = ring.getNode(cacheKey);
        try {
          await getClient(node).del(cacheKey);
        } catch (err) {
          console.error(`[batch] error invalidating cache key ${cacheKey} on node ${node}:`, err);
        }
      }
    }
    // Also invalidate global trending
    for (const mode of ['basic', 'trending']) {
      const globalKey = `suggest:${mode}:`;
      const node = ring.getNode(globalKey);
      try {
        await getClient(node).del(globalKey);
      } catch (err) {
        console.error(`[batch] error invalidating global key ${globalKey} on node ${node}:`, err);
      }
    }
  }

  console.log(`[batch] flushed ${entries.length} queries`);
}

let intervalId = null;
function startFlusher() {
  const intervalMs = Number(process.env.BATCH_FLUSH_INTERVAL_MS) || 5000;
  if (!intervalId) {
    intervalId = setInterval(() => {
      flush().catch(err => console.error('[batch] flush error during interval trigger:', err));
    }, intervalMs);
  }
}

module.exports = {
  record,
  flush,
  startFlusher,
  buffer
};
