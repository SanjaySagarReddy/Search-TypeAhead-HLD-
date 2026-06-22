const crypto = require('crypto');

class HashRing {
  constructor(nodes, virtualNodes = 150) {
    this.nodes = nodes;
    this.virtualNodes = virtualNodes;
    this.ring = [];
    this.buildRing();
  }

  buildRing() {
    this.ring = [];
    for (const node of this.nodes) {
      for (let i = 0; i < this.virtualNodes; i++) {
        const val = `${node}:${i}`;
        const hash = crypto.createHash('md5').update(val).digest('hex');
        // Convert first 8 hex characters to an unsigned 32-bit integer
        const position = parseInt(hash.slice(0, 8), 16);
        this.ring.push({ position, nodeName: node });
      }
    }
    // Sort by position ascending
    this.ring.sort((a, b) => a.position - b.position);
  }

  getNode(key) {
    if (this.ring.length === 0) return null;
    const hash = crypto.createHash('md5').update(key).digest('hex');
    const keyHash = parseInt(hash.slice(0, 8), 16);

    let low = 0;
    let high = this.ring.length - 1;
    let index = -1;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (this.ring[mid].position >= keyHash) {
        index = mid;
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }

    if (index === -1) {
      return this.ring[0].nodeName;
    }
    return this.ring[index].nodeName;
  }
}

const ring = new HashRing(['redis-0', 'redis-1', 'redis-2'], 150);

// Export class as well so verification tests can instantiate dynamic configurations
module.exports = ring;
module.exports.HashRing = HashRing;
