const { HashRing } = require('../cache/hashRing');

function testConsistentHashing() {
  const totalKeys = 10000;
  const nodes3 = ['redis-0', 'redis-1', 'redis-2'];
  const nodes2 = ['redis-0', 'redis-1'];

  const ring3 = new HashRing(nodes3, 150);
  const ring2 = new HashRing(nodes2, 150);

  // 1. Distribute keys on the 3-node ring
  const keyToNodeMap = new Map();
  const counts3 = { 'redis-0': 0, 'redis-1': 0, 'redis-2': 0 };

  for (let i = 0; i < totalKeys; i++) {
    const key = `key-${i}`;
    const node = ring3.getNode(key);
    keyToNodeMap.set(key, node);
    counts3[node] = (counts3[node] || 0) + 1;
  }

  console.log('--- Consistent Hash Ring Verification ---');
  console.log(`Initial key distribution across 3 nodes (10,000 keys):`);
  console.log(`- redis-0: ${counts3['redis-0']} keys (${((counts3['redis-0'] / totalKeys) * 100).toFixed(2)}%)`);
  console.log(`- redis-1: ${counts3['redis-1']} keys (${((counts3['redis-1'] / totalKeys) * 100).toFixed(2)}%)`);
  console.log(`- redis-2: ${counts3['redis-2']} keys (${((counts3['redis-2'] / totalKeys) * 100).toFixed(2)}%)`);

  // 2. Simulate node removal (redis-2) and measure remapped keys on the 2-node ring
  let remappedCount = 0;
  for (let i = 0; i < totalKeys; i++) {
    const key = `key-${i}`;
    const oldNode = keyToNodeMap.get(key);
    const newNode = ring2.getNode(key);
    if (oldNode !== newNode) {
      remappedCount++;
    }
  }

  const percentage = (remappedCount / totalKeys) * 100;
  const pass = percentage < 40;
  const resultStatus = pass ? 'PASS' : 'FAIL';

  console.log(`\nRemapped ${remappedCount} / ${totalKeys} keys (${percentage.toFixed(2)}%) on node removal. Expected < 40%: ${resultStatus}`);

  if (!pass) {
    console.error('Assertion failed: Consistent hashing should remap less than 40% of the total keys.');
    process.exit(1);
  } else {
    console.log('Consistent hashing verification successful.');
  }
}

testConsistentHashing();
