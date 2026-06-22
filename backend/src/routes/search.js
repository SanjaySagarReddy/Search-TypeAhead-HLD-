const express = require('express');
const router = express.Router();
const writer = require('../batch/writer');

router.post('/', (req, res) => {
  try {
    const { query } = req.body;

    if (!query || typeof query !== 'string' || query.trim() === '') {
      return res.status(400).json({ error: 'query must be a non-empty string.' });
    }

    // Write-around: write to memory buffer, return immediately
    writer.record(query);

    return res.json({ message: 'Searched' });
  } catch (err) {
    console.error('[search-route] error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

module.exports = router;
