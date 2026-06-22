require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const pool    = require('./db/pool');
const { clients } = require('./cache/redisClients');
const writer  = require('./batch/writer');

const app     = express();

app.use(cors());
app.use(express.json());

app.use('/suggest', require('./routes/suggest'));
app.use('/search',  require('./routes/search'));
app.use('/cache',   require('./routes/debug'));

async function startServer() {
  console.log('[startup] Starting health checks...');

  // 1. PostgreSQL Connection and Idempotent Migrations
  try {
    const client = await pool.connect();
    console.log('[startup] DB connection successful. Running migrations...');
    
    // Create searches table
    await client.query(`
      CREATE TABLE IF NOT EXISTS searches (
        query_text        TEXT PRIMARY KEY,
        search_count      INT DEFAULT 1,
        decayed_score     FLOAT DEFAULT 1.0,
        last_searched_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Create prefix pattern operator index for fast LIKE 'prefix%' queries
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_prefix
        ON searches (query_text text_pattern_ops);
    `);

    client.release();
    console.log('[startup] Database schema verification successful.');
  } catch (err) {
    console.error('[startup] Critical: PostgreSQL database check failed:', err);
    process.exit(1);
  }

  // 2. Redis Node Health Check (Ping all three instances)
  for (const [nodeName, client] of Object.entries(clients)) {
    try {
      const pingVal = await client.ping();
      if (pingVal !== 'PONG') {
        throw new Error(`Unexpected ping response: ${pingVal}`);
      }
      console.log(`[startup] Redis node "${nodeName}" is online.`);
    } catch (err) {
      console.error(`[startup] Critical: Redis node "${nodeName}" is unreachable:`, err.message);
      process.exit(1);
    }
  }

  // Start the batch flusher
  writer.startFlusher();

  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => console.log(`API running on :${PORT}`));
}

startServer();
