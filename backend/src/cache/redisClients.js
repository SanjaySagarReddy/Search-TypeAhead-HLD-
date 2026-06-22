const Redis = require('ioredis');

const clients = {
  'redis-0': new Redis(process.env.REDIS_0),
  'redis-1': new Redis(process.env.REDIS_1),
  'redis-2': new Redis(process.env.REDIS_2),
};

function getClient(nodeName) {
  return clients[nodeName];
}

module.exports = { getClient, clients };
