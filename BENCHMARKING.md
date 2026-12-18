# FlatMATE — Benchmarking Guide

How to capture baseline metrics, run EXPLAIN ANALYZE queries, and execute k6 load tests.
Follow this top to bottom before touching any optimization code.

---

## Part 1 — Database Metrics (Neon Console)

You don't need any local tooling for this. All SQL runs directly in the Neon dashboard.

### Step 1 — Open the Neon SQL Editor

1. Go to [console.neon.tech](https://console.neon.tech)
2. Select your project → your database
3. Click **SQL Editor** in the left sidebar

---

### Step 2 — Capture row counts (paste and run as one block)

```sql
SELECT
  (SELECT COUNT(*) FROM "Listing")                              AS total_listings,
  (SELECT COUNT(*) FROM "Listing" WHERE "isAvailable" = true)  AS available_listings,
  (SELECT COUNT(*) FROM "Location")                            AS total_locations,
  (SELECT COUNT(*) FROM "ConnectionRequest")                   AS total_requests,
  (SELECT COUNT(*) FROM "SavedListing")                        AS total_saves,
  (SELECT COUNT(*) FROM "User")                                AS total_users;
```

Copy the result row into the **Baseline → Database State** section of `METRICS.md`.

---

### Step 3 — Confirm what indexes exist right now

```sql
SELECT
  t.relname   AS table_name,
  i.relname   AS index_name,
  ix.indisunique AS is_unique,
  array_to_string(array_agg(a.attname ORDER BY a.attnum), ', ') AS columns
FROM
  pg_class t
  JOIN pg_index ix ON t.oid = ix.indrelid
  JOIN pg_class i  ON i.oid = ix.indexrelid
  JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
WHERE
  t.relkind = 'r'
  AND t.relname IN ('Listing', 'Location', 'ConnectionRequest', 'SavedListing', 'College', 'User')
GROUP BY t.relname, i.relname, ix.indisunique
ORDER BY t.relname, i.relname;
```

This confirms exactly what Prisma has already migrated. Cross-check against METRICS.md baseline.

---

### Step 4 — Run EXPLAIN ANALYZE for each query

Run each block separately. Record the output (copy the full plan text) somewhere — a Notion page, a local `.txt` file, or just a comment in METRICS.md.

The two key numbers to pull out of each plan:
- **`actual time=X..Y`** — Y is the execution time in ms for that node
- **`Planning Time: X ms`** and **`Execution Time: X ms`** at the bottom — use Execution Time for METRICS.md

---

#### Q1 — Feed, no filters

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT l.id, l.title, l.price, l."isAvailable", l."createdAt", loc."displayAddress"
FROM "Listing" l
JOIN "Location" loc ON l."locationId" = loc.id
WHERE l."isAvailable" = true
ORDER BY l."createdAt" DESC
LIMIT 8 OFFSET 0;
```

What to look for: does the top node say `Seq Scan on "Listing"` or `Index Scan`?
Expected baseline: **Seq Scan** (no index on isAvailable or createdAt yet).

---

#### Q2 — Feed count (runs on every page load alongside Q1)

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT COUNT(*) FROM "Listing" WHERE "isAvailable" = true;
```

Expected baseline: **Seq Scan**.

---

#### Q3 — Feed, text search

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT l.id, l.title, l.price, loc."displayAddress"
FROM "Listing" l
JOIN "Location" loc ON l."locationId" = loc.id
WHERE l."isAvailable" = true
  AND loc."displayAddress" ILIKE '%delhi%'
ORDER BY l."createdAt" DESC
LIMIT 8 OFFSET 0;
```

What to look for: `Filter: (("displayAddress")::text ~~* '%delhi%'::text)` with a Seq Scan on Location.
This is the slowest query at scale — ILIKE with a leading wildcard can never use a B-tree index.

---

#### Q4 — Incoming connection requests

```sql
-- Replace the string with any real user ID from your DB
-- Run this first to get a real receiverId:
SELECT id FROM "User" LIMIT 1;

-- Then run:
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT cr.id, cr.status, cr."createdAt"
FROM "ConnectionRequest" cr
WHERE cr."receiverId" = '<paste-user-id-here>'
ORDER BY cr."createdAt" DESC;
```

Expected baseline: **Seq Scan on "ConnectionRequest"** (no index on receiverId).

---

#### Q5 — Contact lookup (OR query)

```sql
-- Get a real listingId first:
SELECT id FROM "Listing" WHERE "isAvailable" = true LIMIT 1;

EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT cr.id, cr."senderId", cr."receiverId", cr.status
FROM "ConnectionRequest" cr
WHERE cr."listingId" = '<paste-listing-id-here>'
  AND cr.status = 'ACCEPTED'
  AND (cr."senderId" = '<paste-user-id-here>' OR cr."receiverId" = '<paste-user-id-here>')
LIMIT 1;
```

Expected baseline: **Seq Scan** (OR conditions with no individual column indexes).

---

### Step 5 — Check table sizes (useful for context in report)

```sql
SELECT
  relname AS table_name,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  pg_size_pretty(pg_relation_size(relid))       AS table_size,
  pg_size_pretty(pg_total_relation_size(relid) - pg_relation_size(relid)) AS index_size
FROM pg_catalog.pg_statio_user_tables
WHERE relname IN ('Listing', 'Location', 'ConnectionRequest', 'SavedListing', 'User')
ORDER BY pg_total_relation_size(relid) DESC;
```

---

## Part 2 — HTTP Response Time (Quick baseline before k6)

Before setting up k6, get a rough HTTP baseline using `curl` from your terminal.
Make sure your dev server is running (`npm run dev`) first.

### Feed — no filters

```bash
# Run 5 times, note the time_total each run
curl -o /dev/null -s -w "DNS: %{time_namelookup}s | Connect: %{time_connect}s | TTFB: %{time_starttransfer}s | Total: %{time_total}s\n" \
  "http://localhost:3000/feed"
```

### Feed — with text search

```bash
curl -o /dev/null -s -w "DNS: %{time_namelookup}s | TTFB: %{time_starttransfer}s | Total: %{time_total}s\n" \
  "http://localhost:3000/feed?query=delhi"
```

### Feed — with filters

```bash
curl -o /dev/null -s -w "DNS: %{time_namelookup}s | TTFB: %{time_starttransfer}s | Total: %{time_total}s\n" \
  "http://localhost:3000/feed?category=PG&minPrice=5000&maxPrice=15000"
```

Record `time_total` (wall clock) and `time_starttransfer` (TTFB — closest to server processing time) in METRICS.md.

> Note: Next.js dev mode is slower than production due to JIT compilation. If you want production-accurate numbers, run `npm run build && npm run start` before the curl commands and k6 tests.

---

## Part 3 — k6 Load Tests

### Install k6

```bash
brew install k6
```

Verify:
```bash
k6 version
```

---

### Create the test scripts

Create a `k6/` folder in the project root. Do **not** commit any `.env` values into these scripts.

```bash
mkdir -p k6
```

---

#### Script 1 — Feed baseline (`k6/feed-baseline.js`)

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const feedLatency = new Trend('feed_latency', true);
const errorRate = new Rate('error_rate');

export const options = {
  stages: [
    { duration: '30s', target: 10 },   // ramp up to 10 VUs
    { duration: '30s', target: 50 },   // ramp up to 50 VUs
    { duration: '5m',  target: 50 },   // hold 50 VUs for 5 minutes
    { duration: '30s', target: 0  },   // ramp down
  ],
  thresholds: {
    feed_latency:              ['p(95)<2000'],  // set loose for baseline — tighten after
    error_rate:                ['rate<0.05'],
    http_req_failed:           ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Scenarios rotated across VUs to simulate real browse patterns
const scenarios = [
  '/feed',
  '/feed?query=delhi',
  '/feed?category=PG',
  '/feed?minPrice=5000&maxPrice=15000',
  '/feed?category=FLAT&furnished=FURNISHED',
  '/feed?gender=FEMALE&ac=true',
  '/feed?query=delhi&category=PG&minPrice=5000',
  '/feed?page=2',
];

export default function () {
  const url = BASE_URL + scenarios[Math.floor(Math.random() * scenarios.length)];

  const res = http.get(url, {
    headers: { 'Accept': 'text/html' },
    tags: { name: 'feed' },
  });

  feedLatency.add(res.timings.duration);
  errorRate.add(res.status >= 400);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'response has content': (r) => r.body && r.body.length > 0,
  });

  sleep(1); // 1 second think time between requests per VU
}
```

---

#### Script 2 — Text search specifically (`k6/feed-search.js`)

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const searchLatency = new Trend('search_latency', true);
const errorRate = new Rate('error_rate');

export const options = {
  stages: [
    { duration: '30s', target: 50 },
    { duration: '5m',  target: 50 },
    { duration: '30s', target: 0  },
  ],
  thresholds: {
    search_latency: ['p(95)<3000'],  // loose for baseline
    error_rate:     ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

const searchTerms = ['delhi', 'lajpat', 'dwarka', 'rohini', 'noida', 'gurgaon', 'saket'];

export default function () {
  const term = searchTerms[Math.floor(Math.random() * searchTerms.length)];
  const res = http.get(`${BASE_URL}/feed?query=${term}`, {
    tags: { name: 'text-search' },
  });

  searchLatency.add(res.timings.duration);
  errorRate.add(res.status >= 400);

  check(res, { 'status 200': (r) => r.status === 200 });
  sleep(1);
}
```

---

#### Script 3 — Concurrency / duplicate request test (`k6/concurrency-test.js`)

```javascript
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

// Counts by response code
const status200 = new Counter('responses_200');
const status409 = new Counter('responses_409');
const status500 = new Counter('responses_500');
const statusOther = new Counter('responses_other');

export const options = {
  // 1000 VUs all fire at once, each sends exactly 1 request
  vus: 1000,
  iterations: 1000,
  thresholds: {
    responses_500: ['count<1'],  // zero 500s is the pass condition
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Both values are fixed — every VU sends the same (senderId, listingId) pair
// Replace these with real IDs from your seeded database before running
const LISTING_ID = __ENV.LISTING_ID;
const SESSION_COOKIE = __ENV.SESSION_COOKIE;

export default function () {
  const res = http.post(
    `${BASE_URL}/api/request-contact`,
    JSON.stringify({ listingId: LISTING_ID }),
    {
      headers: {
        'Content-Type': 'application/json',
        'Cookie': SESSION_COOKIE,
      },
    }
  );

  if (res.status === 200 || res.status === 201) status200.add(1);
  else if (res.status === 409) status409.add(1);
  else if (res.status === 500) status500.add(1);
  else statusOther.add(1);

  check(res, {
    'not a 500': (r) => r.status !== 500,
  });
}
```

---

### Run the tests

Make sure the app is running first:

```bash
# In one terminal (production build gives accurate numbers):
npm run build && npm run start

# In another terminal:
```

#### Run feed baseline

```bash
k6 run k6/feed-baseline.js
```

With a custom base URL (e.g. deployed app):

```bash
k6 run -e BASE_URL=https://your-deployed-url.vercel.app k6/feed-baseline.js
```

#### Run text search test

```bash
k6 run k6/feed-search.js
```

#### Run concurrency test

First get real IDs from the Neon SQL editor:

```sql
-- Pick a user who is NOT the listing owner (so the request would be valid)
SELECT u.id AS sender_id, l.id AS listing_id
FROM "User" u
CROSS JOIN LATERAL (
  SELECT id FROM "Listing" WHERE "ownerId" != u.id AND "isAvailable" = true LIMIT 1
) l
LIMIT 1;
```

Then run:

```bash
k6 run \
  -e BASE_URL=http://localhost:3000 \
  -e LISTING_ID=<paste-listing-id> \
  -e SESSION_COOKIE='<next-auth cookie header value>' \
  k6/concurrency-test.js
```

`SESSION_COOKIE` must belong to a user who does not own the selected listing.
The API derives `senderId` from that authenticated session; `SENDER_ID` is not
accepted from the request body.

---

### Reading k6 output

After each run, k6 prints a summary. Here's what to copy into METRICS.md:

```
     http_req_duration..............: avg=XXX  min=XXX  med=XXX  max=XXX  p(90)=XXX p(95)=XXX
     http_req_failed................: X.XX%   ✓ X       ✗ X
     iterations.....................: X       X/s
```

The columns you want for METRICS.md:
- **p(95)** from `http_req_duration` → your p95 latency
- **rate** from `http_req_failed` → your error rate
- **X/s** from `iterations` → requests/sec

For the concurrency test, look at the custom counters:
```
     responses_200..................: X
     responses_409..................: X
     responses_500..................: X   ← this should be 0
```

---

## Part 4 — What to Record After Each Phase

After each optimization phase, rerun the same queries and tests without changing any parameters.

**After Phase 1 (indexes):**
1. Rerun all 5 EXPLAIN ANALYZE queries in Neon — look for `Seq Scan` → `Index Scan`
2. Rerun `k6/feed-baseline.js` and `k6/feed-search.js`
3. Fill in the "After Phase 1" column in METRICS.md

**After Phase 2 (Redis):**
1. Rerun `k6/feed-baseline.js` twice — first run warms the cache, second run shows cache-hit performance
2. Set `CACHE_METRICS=true` and record `[cache] GET` hit/miss and latency logs
3. Fill in the "After Phase 2" column in METRICS.md

**After Phase 3 (concurrency validation):**
1. Run `k6/concurrency-test.js`
2. Count rows in DB: `SELECT COUNT(*) FROM "ConnectionRequest" WHERE "senderId" = '<id>' AND "listingId" = '<id>';` — should be 1
3. Fill in the concurrency table in METRICS.md

---

## Checklist

```
[x] Row counts captured from Neon SQL editor
[x] Index audit query run and results saved
[x] Table sizes recorded
[x] Q1 EXPLAIN ANALYZE run and Execution Time noted  → 0.249ms, Seq Scan
[x] Q2 EXPLAIN ANALYZE run and Execution Time noted  → 0.088ms, Seq Scan
[x] Q3 EXPLAIN ANALYZE run and Execution Time noted  → 0.278ms, Seq Scan
[x] Q4 EXPLAIN ANALYZE run and Execution Time noted  → 0.048ms, Seq Scan
[x] Q5 EXPLAIN ANALYZE run and Execution Time noted  → 0.101ms, Bitmap Index Scan (partial)
[x] curl baseline HTTP times recorded (dev mode)     → ~459ms avg TTFB
[x] k6 installed (k6 v0.54.0)
[x] k6/feed-baseline.js run, p95 and error rate noted → p95 2320ms, 0% errors ❌ threshold crossed
[x] k6/feed-search.js run, p95 and error rate noted  → p95 911ms, 0% errors ✅
[x] All baseline columns in METRICS.md filled in
[x] Baseline observations written
[x] Ready to start Phase 1

[x] Phase 1 — indexes applied to Neon (CREATE INDEX CONCURRENTLY)
[x] Phase 1 — pg_trgm extension enabled + GIN index on Location.displayAddress
[x] Phase 1 — EXPLAIN ANALYZE rerun on all 5 queries
[x] Phase 1 — k6/feed-baseline.js rerun → p95 1030ms ✅ (was 2320ms, -55%)
[x] Phase 1 — k6/feed-search.js rerun  → p95 1270ms (was 911ms, HTTP regression — not DB related)
[x] Phase 1 — After Phase 1 columns filled in METRICS.md
[x] Phase 1 observations written
[x] Phase 2 — Redis cache-aside benchmark completed
[x] Phase 2 — feed warm-up run → p95 1150ms, 0% errors
[x] Phase 2 — feed cache-hit run → p95 797ms, 0% errors
[x] Phase 2 — text-search run → p95 810ms, 0% errors
[x] Phase 3 — concurrency test completed with 1,000 authenticated requests
[x] Phase 3 — exactly 1 database row persisted for the sender/listing pair
[x] Phase 3 — 1 successful request, 655 4xx responses, 0 5xx responses
[x] Phase 3 — k6 p95 4.67s; no unhandled 500 responses
[x] Phase 3 — concurrency results filled in METRICS.md
```

---

## Phase 1 — Database Indexes

### What to add

These are the exact `@@index` additions needed in the Prisma schema. No app code changes required.

**`prisma/schema/listing.prisma`** — add to the `Listing` model:
```prisma
@@index([isAvailable, createdAt(sort: Desc)])  // covers the feed ORDER BY + WHERE
@@index([ownerId])                              // covers "my listings" queries
@@index([collegeId])                           // covers college-filtered feed
```

**`prisma/schema/connectionRequest.prisma`** — add to the `ConnectionRequest` model:
```prisma
@@index([receiverId])   // covers Q4 — incoming requests inbox
@@index([senderId])     // covers sent requests lookup
@@index([listingId])    // covers Q5 — listing-specific contact lookup
```

**`prisma/schema/listing.prisma`** — enable pg_trgm for ILIKE text search on `Location`:
```sql
-- Run once in Neon SQL Editor (not a Prisma migration):
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Location_displayAddress_trgm_idx"
  ON "Location" USING GIN ("displayAddress" gin_trgm_ops);
```

### How to apply

```bash
# 1. Edit the Prisma schema files as above
# 2. Create and apply the migration
npx prisma migrate dev --name add_feed_and_request_indexes

# 3. Verify indexes landed
npx prisma studio
# or run the index audit SQL from Part 1 Step 3 again in Neon
```

### How to verify improvement

After migrating, rerun all 5 EXPLAIN ANALYZE queries from Part 1 Step 4.
Look for these changes:

| Query | Before | Expected After |
|---|---|---|
| Q1 Feed | Seq Scan on Listing | Index Scan using isAvailable+createdAt index |
| Q2 Count | Seq Scan on Listing | Index Only Scan |
| Q3 Text search | Seq Scan on Location | Bitmap Index Scan using GIN trgm index |
| Q4 Inbox | Seq Scan on ConnectionRequest | Index Scan using receiverId index |
| Q5 Contact lookup | Bitmap Heap Scan (partial) | Index Scan using listingId index |

Then rerun k6:
```bash
./k6-bin run k6/feed-baseline.js
./k6-bin run k6/feed-search.js
```

Fill in the "After Phase 1" columns in METRICS.md.
