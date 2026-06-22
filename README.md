# ScaleAhead — High Performance Search Typeahead System

An end-to-end typeahead search suggestion system utilizing Node.js, Express, PostgreSQL, and three separate Redis cache instances connected using a consistent hashing ring.

---

## 1. Tech Stack

- **Backend:** Node.js 20 + Express
- **Frontend:** React 18 + Vite
- **Database:** PostgreSQL 16 (using `pg.Pool` for connection pooling)
- **Caching Layer:** Redis 7 (3 separate instances)
- **Consistent Hashing:** Custom implementation using MD5 mapping to a uint32 space with 150 virtual nodes per physical node.
- **Containerization:** Docker Compose

---

## 2. Folder Structure

```
/
├── docker-compose.yml
├── README.md
├── backend/
│   ├── package.json
│   ├── .env
│   └── src/
│       ├── server.js
│       ├── db/
│       │   └── pool.js
│       ├── cache/
│       │   ├── hashRing.js
│       │   └── redisClients.js
│       ├── batch/
│       │   └── writer.js
│       ├── routes/
│       │   ├── suggest.js
│       │   ├── search.js
│       │   └── debug.js
│       ├── seed/
│       │   └── seed.js
│       └── test/
│           └── consistentHashTest.js
└── frontend/
    ├── package.json
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css
        └── components/
            ├── SearchBox.jsx
            └── Suggestions.jsx
```

---

## 3. Architecture details

### 🌀 Consistent Hashing Ring
- Traditional modular hashing (`hash(key) % N`) remaps $\sim 66\%$ of keys on a node change.
- Our Consistent Hash Ring generates 150 virtual nodes per physical instance using `MD5("nodeName:i")`.
- Keys are mapped to the first node whose virtual position is $\ge \text{keyHash}$. If none is found, it wraps around.
- On node removal, only $\sim 33\%$ of the keys are remapped. Run the test script to verify:
  ```bash
  node backend/src/test/consistentHashTest.js
  ```

### ⚡ Caching Lifecycle
- **Write-Around:** `POST /search` records search terms directly into an in-memory buffer on the backend and returns `< 5ms`.
- **Batch Flusher:** Every 5 seconds (or at buffer size 50), queries are batched and written to PostgreSQL using UPSERTs.
- **Decayed Score:** Popularity is evaluated exponentially:
  $$\text{new\_score} = \text{old\_score} \times e^{-\lambda \Delta t} + \text{count\_delta}$$
  $$\lambda = \frac{0.693}{\text{half\_life\_seconds}}$$
- **Cache-Aside:** `GET /suggest` checks the consistent hash ring for the owning Redis node, returning suggestions on a hit. On a miss, it fetches from PostgreSQL and writes to Redis with a 60s TTL.
- **Targeted Invalidation:** During flushes, all cache key variations representing the prefix tree of flushed queries are explicitly deleted from their corresponding Redis node.

### ⚙️ Auto-determined Mode Selection
The UI contains no mode toggles, presenting a clean Google-like search bar:
- **Prefix < 3 characters:** Served internally in **Trending** mode, sorting recommendations by decayed score.
- **Prefix >= 3 characters:** Served internally in **Basic** mode, sorting by raw search count.

---

## 4. How to Start the Project

### Prerequisites
- Docker Desktop must be running.

### Startup Order
1. **Start Postgres and Redis containers:**
   ```bash
   docker compose up -d
   ```
2. **Setup Backend:**
   ```bash
   cd backend
   npm install
   ```
3. **Database Seeding and Cache Warmup:**
   ```bash
   node src/seed/seed.js
   ```
4. **Boot Backend API Server (on Port 3001):**
   ```bash
   npm start
   ```
5. **Setup & Start Frontend (on Port 5173):**
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```
