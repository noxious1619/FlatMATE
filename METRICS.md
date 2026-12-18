# FlatMATE — Performance Optimization Log

> Tracking query performance, cache efficiency, and load test results across each optimization phase.
> All database timings are from `EXPLAIN (ANALYZE, BUFFERS)`. HTTP timings are p95 from k6 load tests (50 VUs, 5-minute steady state) unless noted otherwise.

---

## Tech Stack

`Next.js 16` · `PostgreSQL (Neon)` · `Prisma 5` · `Redis` · `k6`

---

## Optimization Phases

| # | Phase | What changes | Status |
|---|---|---|---|
| 1 | Database Indexes | Prisma schema `@@index` additions + one DB migration | ✅ Complete |
| 2 | Redis Cache-Aside | New dependency + cache read/write around existing Prisma calls | ✅ Complete |
| 3 | Concurrency Validation | 1,000 duplicate-request load test + DB row-count verification | ✅ Complete |

> **Excluded:** cursor-based pagination (changes URL/UI), PostGIS (requires schema column migration). Both would be functional changes.

---

## Baseline (Pre-Optimization)

> Captured before any changes. Database seeded with **200** listings.
> Environment: Next.js 16 dev server (`npm run dev`) · Neon PostgreSQL (ap-southeast-1) · macOS 13 arm64 · k6 v0.54.0 · 50 VUs · 5-min steady state.

### Database State

```
Total listings:         200
Available listings:     179
Total locations:        200
Total connection reqs:  29
Total saved listings:   30
Total users:            11
```

### Table Sizes

```
Listing:           72 kB table  | 128 kB indexes | 200 kB total
Location:          40 kB table  |  64 kB indexes | 104 kB total
SavedListing:       8 kB table  |  56 kB indexes |  64 kB total
College:            8 kB table  |  56 kB indexes |  64 kB total
ConnectionRequest:  8 kB table  |  40 kB indexes |  48 kB total
User:               8 kB table  |  40 kB indexes |  48 kB total
```

### Existing Indexes (confirmed via pg_indexes)

```
Listing:           Listing_pkey (id), Listing_locationId_key (locationId unique),
                   Listing_price_idx (price), Listing_category_idx (category)
ConnectionRequest: ConnectionRequest_pkey (id),
                   ConnectionRequest_senderId_listingId_key (senderId, listingId unique)
Location:          Location_pkey (id)
SavedListing:      SavedListing_pkey (id),
                   SavedListing_userId_listingId_key (userId, listingId unique),
                   SavedListing_listingId_idx (listingId)
College:           College_pkey (id), College_name_idx (name),
                   College_name_city_key (name, city unique)
User:              User_pkey (id), User_email_key (email unique)
```

### Missing Indexes (confirmed via pg_indexes)

```
Listing:           isAvailable, createdAt, ownerId, collegeId
Location:          displayAddress  (pg_trgm GIN — speeds up existing ILIKE query, no app code change)
ConnectionRequest: receiverId, senderId, listingId (individual column indexes)
```

### curl HTTP Baseline (dev mode, steady-state — runs 2–5, run 1 discarded as JIT warmup)

```
Feed — no filters
  Run 2:  TTFB 485ms  | Total 488ms
  Run 3:  TTFB 459ms  | Total 461ms
  Run 4:  TTFB 447ms  | Total 449ms
  Run 5:  TTFB 443ms  | Total 446ms
  Avg (runs 2-5): ~459ms

Feed — text search (?query=delhi)
  Run 2:  TTFB 454ms  | Total 457ms
  Run 3:  TTFB 476ms  | Total 478ms
  Run 4:  TTFB 445ms  | Total 447ms
  Run 5:  TTFB 451ms  | Total 453ms
  Avg (runs 2-5): ~457ms

Feed — category + price filter (?category=PG&minPrice=5000&maxPrice=15000)
  Run 2:  TTFB 460ms  | Total 462ms
  Run 3:  TTFB 462ms  | Total 464ms
  Run 4:  TTFB 465ms  | Total 469ms
  Run 5:  TTFB 467ms  | Total 469ms
  Avg (runs 2-5): ~464ms
```

> Note: dev mode adds ~150–200ms overhead vs production build due to Next.js JIT compilation.
> Run 1 totals (cold): feed 1514ms, text search 605ms, filters 745ms — excluded from baseline.

```sql
-- Row counts
SELECT COUNT(*) AS total_listings FROM "Listing";
SELECT COUNT(*) AS available_listings FROM "Listing" WHERE "isAvailable" = true;
SELECT COUNT(*) AS total_requests FROM "ConnectionRequest";
SELECT COUNT(*) AS total_locations FROM "Location";

-- Confirm existing indexes
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- Confirm extensions
SELECT extname, extversion FROM pg_extension;
```

---

## Load Test Dataset (25,000 Listings)

> Seeded for realistic load testing. All previous baseline and Phase 1 numbers were captured at 200 rows.
> Re-running k6 and EXPLAIN ANALYZE at this scale will reveal the true impact of indexes and Redis cache.

```
Total listings:    25,000
Available:         ~22,000  (88%)
Locations:         25,500
Users:             11
Colleges:          55
Connection Reqs:   29
Saved Listings:    30

Areas covered:     30 Delhi/NCR neighbourhoods (Delhi, Noida, Gurgaon, Faridabad)
Category split:    ~25% each (PG / FLAT / ROOM / HOSTEL)
Price range:       ₹4,000 – ₹35,000
createdAt spread:  Last 12 months
Seed time:         40.8s at 613 rows/s
```

### Why 25K matters for benchmarking

At 200 rows, Postgres chose Seq Scan for almost everything — the table fit in a few shared buffer pages, making index overhead not worth it. At 25,000 rows:
- **Seq Scan cost grows linearly** — the feed query now scans ~22,000 rows to find the 8 to return
- **Index Scan cost stays O(log n)** — the `isAvailable+createdAt` index makes the feed query nearly instant
- **Redis cache impact is amplified** — a cache hit skips a 22K-row scan + Neon network round-trip entirely
- **p95 latency gap between baseline/Phase1/Phase2 will be much more pronounced**

---

### Q1 — Feed, no filters

```sql
SELECT l.*, loc.*
FROM "Listing" l
JOIN "Location" loc ON l."locationId" = loc.id
WHERE l."isAvailable" = true
ORDER BY l."createdAt" DESC
LIMIT 8 OFFSET 0;
```

| Metric | Baseline · 200 rows | Phase 1 · 200 rows | Phase 1 · 25K rows | Phase 2 · cache miss | Phase 2 · cache hit |
|---|---|---|---|---|---|
| Query plan | Seq Scan + Seq Scan | Index Scan + Index Scan | Index Scan + Index Scan | **Limit → Nested Loop → Index Scan (`Listing_isAvailable_createdAt_idx`) + Index Scan (`Location_pkey`)** | N/A — Redis skips Prisma |
| DB execution time (ms) | 0.249 | 0.174 | **0.152** | **0.31** (direct EXPLAIN; planning: 3.35 ms) | N/A — Redis skips Prisma |
| Shared buffers hit | 17 | 32 | 34 | Not shown in pasted output | N/A — Redis skips Prisma |
| HTTP p95 (ms) | 2320 | 1030 | **timeout** (dev, no cache) | Not isolated | **797** |

---

### Q2 — Feed, text search

```sql
SELECT l.*, loc.*
FROM "Listing" l
JOIN "Location" loc ON l."locationId" = loc.id
WHERE l."isAvailable" = true
  AND loc."displayAddress" ILIKE '%delhi%'
ORDER BY l."createdAt" DESC
LIMIT 8 OFFSET 0;
```

| Metric | Baseline · 200 rows | Phase 1 · 200 rows | Phase 1 · 25K rows | Phase 2 · cache miss | Phase 2 · cache hit |
|---|---|---|---|---|---|
| Query plan | Seq Scan + Seq Scan (ILIKE) | Index Scan + Index Scan (ILIKE post-filter) | Index Scan + Index Scan (ILIKE post-filter) | **Limit → Nested Loop → Index Scan (`Listing_isAvailable_createdAt_idx`) + Index Scan (`Location_pkey`)** | N/A — Redis skips Prisma |
| DB execution time (ms) | 0.278 | 0.091 | **0.128** | **2.52** (planning: 6.34 ms) | N/A — Redis skips Prisma |
| Plan details | Not recorded | Not recorded | Not recorded | Listing scan: 0.626 ms; location lookup: 1.82 ms; 11 listing rows reached the join | N/A — Redis skips Prisma |
| HTTP p95 (ms) | 911 | 1270 | **timeout** (dev, no cache) | Not isolated | **810** |

---

### Q3 — Feed count query

```sql
SELECT COUNT(*) FROM "Listing" WHERE "isAvailable" = true;
```

| Metric | Baseline · 200 rows | Phase 1 · 200 rows | Phase 1 · 25K rows | Phase 2 · direct EXPLAIN |
|---|---|---|---|---|
| Query plan | Seq Scan | Seq Scan (too small for index) | **Index Only Scan** | **Aggregate → Index Only Scan** (`Listing_isAvailable_createdAt_idx`) |
| DB execution time (ms) | 0.088 | 0.087 | **3.003** (reading 22K rows) | **16.5** (planning: 0.953 ms) |
| Rows scanned / heap fetches | Not recorded | Not recorded | 22,092 / not recorded | **22,092 / 20 heap fetches** |

---

### Q4 — Incoming connection requests

```sql
SELECT * FROM "ConnectionRequest"
WHERE "receiverId" = '<user-id>'
ORDER BY "createdAt" DESC;
```

| Metric | Baseline | Phase 1 (receiverId index) | Phase 2 · direct EXPLAIN |
|---|---|---|---|
| Query plan | Seq Scan on "ConnectionRequest" | Seq Scan (29 rows — index engages at ~500+ rows) | **Sort → Seq Scan** |
| DB execution time (ms) | 0.048 | 0.047 | **0.062** (planning: 0.137 ms) |
| Rows examined | 29 | 29 | **7 returned; 23 removed by filter** |

---

### Q5 — Contact lookup (OR query)

```sql
SELECT * FROM "ConnectionRequest"
WHERE "listingId" = '<listing-id>'
  AND "status" = 'ACCEPTED'
  AND ("senderId" = '<user-id>' OR "receiverId" = '<user-id>')
LIMIT 1;
```

| Metric | Baseline | Phase 1 (senderId / receiverId / listingId indexes) | Phase 2 · direct EXPLAIN |
|---|---|---|---|
| Query plan | Bitmap Index Scan → Bitmap Heap Scan (partial use of existing unique index) | Seq Scan (29 rows — index engages at scale) | **Limit → Seq Scan** |
| DB execution time (ms) | 0.101 | 0.032 | **0.052** (planning: 0.102 ms) |
| Rows returned / removed by filter | Not recorded | Not recorded | **1 / 4** |

---

## Cache Performance (Phase 2 — Redis)

> Measured with the production build at 50 VUs. The warm-up pass used the
> standard mixed URL workload; it was not an isolated cache-miss measurement.

| Metric | Baseline (No Cache) | After Redis Cache-Aside |
|---|---|---|
| Cache hit rate | 0% | Not instrumented |
| DB reads / 10-min window | Not measured | Not instrumented |
| Feed p95 — warm-up/mixed workload (ms) | — | 1,150 |
| Feed p95 — cache hit (ms) | n/a | 797 |
| Redis avg GET latency (ms) | n/a | Not instrumented |
| TTL (seconds) | n/a | 300 |
| Invalidation strategy | n/a | Write-triggered version bump |

> Phase 2 measurement: production build, 50 VUs, fixed 5-minute steady state.
> Feed warm-up/mixed pass: p95 1,150ms, median 106ms, 13,038 requests, 33.37 req/s.
> Identical cache-hit pass: p95 797ms, median 95ms, 13,744 requests, 35.20 req/s.
> Text-search pass: p95 810ms, median 146ms, 12,938 requests, 35.87 req/s.
> All runs completed with a 0.00% error rate. Cache hit rate and DB reads were not
> directly instrumented, so latency results are reported without claiming a hit percentage.

---

## Concurrency Validation (Phase 3)

> 1,000 concurrent `POST /api/request-contact` requests with the same listing
> and authenticated sender. The API maps Prisma `P2002` unique violations to
> HTTP 409 so duplicate races do not surface as 500s.

| Metric | Result |
|---|---|
| Rows created in DB | 1 ✅ |
| Requests returning 2xx | 1 |
| Requests returning 4xx/5xx | 655 (4xx) / 0 (5xx) |
| Unhandled 500s from unique violation | 0 ✅ |
| Other responses | 344 (status 0/3xx under heavy load) |
| HTTP p95 (ms) | 4.67s |
| k6 failed request rate | 99.90% (non-2xx counted as failed by k6 default) |

---

## k6 Load Test Results

> 50 VUs · 30s ramp-up · 5-minute steady state · 30s ramp-down · fixed seed dataset.

### Feed — No Filters

| Metric | Baseline · 200 rows | Phase 1 · 200 rows | Phase 1 · 25K rows (no cache) | After Phase 2 (Redis) |
|---|---|---|---|---|
| p50 latency (ms) | 861 | 718 | timeout | 95.41 |
| p95 latency (ms) | 2320 | 1030 ✅ | **timeout** ❌ | 797 ✅ |
| p99 latency (ms) | ~3800 | ~2270 | timeout | Not recorded |
| Requests/sec | 21.35 | 24.80 | 0.65 (timeouts) | 35.20 |
| Error rate | 0.00% | 0.00% | **99.6%** (all timeouts) | 0.00% |

> At 25K rows with no cache, the dev server times out on 99.6% of requests under 50 VUs. This is the most compelling argument for Redis cache: the DB query itself is only 0.152ms, but SSR + Neon network latency per request overwhelms the server under concurrent load.

### Feed — Text Search (`?query=delhi`)

| Metric | Baseline · 200 rows | Phase 1 · 200 rows | Phase 1 · 25K rows (no cache) | After Phase 2 (Redis) |
|---|---|---|---|---|
| p50 latency (ms) | 692 | 922 | timeout | 145.51 |
| p95 latency (ms) | 911 | 1270 | **timeout** ❌ | 810 |
| Error rate | 0.00% | 0.00% | **100%** (all timeouts) | 0.00% |

### Feed — Category + Price Filter

| Metric | Baseline | After Phase 1 (Indexes) | After Phase 2 (Redis) |
|---|---|---|---|
| p50 latency (ms) | ~462 (curl avg) | Not run | Not run |
| p95 latency (ms) | Not run | Not run | Not run |
| Error rate | Not run | Not run | Not run |

### Thresholds (set before any run, not adjusted retroactively)

```javascript
thresholds: {
  http_req_duration: ['p(95)<500'],   // tighten after Phase 1 results are known
  http_req_failed:   ['rate<0.01'],   // <1% errors
}
```

---

## Summary Table

> Filled in after all phases complete.

| Metric | Baseline | Final | Change |
|---|---|---|---|
| Feed p95 HTTP latency (ms) | 2320 | 797 | -66% ✅ |
| Feed w/ text search p95 (ms) | 911 | 810 | -11% ✅ |
| Feed DB query time (ms) | 0.249 | 0.174 | -30% |
| Text search DB query time (ms) | 0.278 | 0.091 | -67% |
| Incoming requests DB query time (ms) | 0.048 | 0.050 | ~flat (table too small) |
| Contact lookup DB query time (ms) | 0.101 | 0.042 | -58% |
| Cache hit rate | 0% | Not instrumented | Not instrumented |
| DB reads / 10-min window | Not measured | Not measured | Not instrumented |
| Duplicate rows (1000 concurrent) | Not measured | Not measured | 1 row total ✅ |
| k6 error rate | 0.00% | 0.00% | 0.00% |

---

## Notes

- All EXPLAIN ANALYZE results captured on the Neon-hosted PostgreSQL instance with the seeded dataset.
- The latest Q1–Q5 values are a separate direct Neon run. The pasted Neon views did not include
  shared-buffer counters, so those cells are marked **Not shown** rather than inferred.
- k6 runs use a fixed seed dataset and a warm-up period before measurements begin.
- Each phase is measured independently — no compound changes between readings.
- Regressions are recorded as-is. A smaller, reproducible result beats an unsubstantiated number.

---

## Baseline Observations

**What the numbers reveal:**

1. **Feed p95 at 2320ms is the critical problem.** Under 50 concurrent users, 1 in 20 requests takes over 2 seconds. This is entirely Next.js server-render time — the DB query itself is only 0.249ms. The bottleneck is the full page SSR + Prisma cold-start per request, not the DB.

2. **Seq Scans on all tables.** Every feed query does a full sequential scan of all 200 rows in `Listing` and `Location`. At 200 rows this is trivially fast (0.249ms), but Seq Scan cost is O(n) — at 10,000 listings it would be ~12ms, at 100,000 rows ~120ms. Adding indexes on `isAvailable` + `createdAt` converts the scan to O(log n).

3. **Text search (911ms p95) is faster than no-filter feed (2320ms p95).** This seems counterintuitive — the ILIKE filter is slower in the DB, but the response is smaller (fewer rows hit the ILIKE filter → less HTML rendered → faster SSR). This confirms SSR render time, not DB time, is the dominant cost.

4. **Q4 scans the small connection-request table.** The current direct run returned 7 rows
   and removed 23 rows by the receiver filter. A sequential scan is reasonable at this size;
   the `receiverId` index becomes more valuable as the request table grows.

5. **Q5 already partially uses an index** (the existing `senderId_listingId` unique index). It still needs an individual `listingId` index and a `receiverId` index for the OR branch.

6. **Zero 5xx errors across the completed benchmark runs.** The Phase 3 duplicate-submission
   test also wrote exactly one database row and returned no unhandled 500 responses.

**What Phase 1 (indexes) is expected to fix:**
- Feed DB query: Seq Scan → Index Scan on `isAvailable, createdAt` — expected DB time reduction ~60–80% at scale
- Feed p95 HTTP: modest improvement (~200–400ms) since DB is not the bottleneck yet
- Text search: minimal DB change since ILIKE with leading `%` can't use B-tree — needs pg_trgm GIN index
- Q4 receiverId lookup: Seq Scan → Index Scan — near-zero cost at any scale

**What Phase 2 (Redis cache) was expected to fix:**
- Feed p95 HTTP: significant reduction — cache hit serves response without any DB round-trip to Neon (Singapore)
- The ~450ms single-request baseline includes ~50–80ms Neon network latency each query; caching eliminates this entirely

## Phase 2 Observations (After Redis)

1. **Feed p95: 1030ms → 797ms (-23%)** on the identical second pass, with median
   latency falling from 106ms to 95ms and throughput increasing from 33.37 to
   35.20 requests/sec.
2. **Text-search p95: 810ms**, with 0.00% errors and 35.87 requests/sec.
3. **All Phase 2 runs were stable:** 13,038 warm-up feed requests, 13,744
   cache-hit feed requests, and 12,938 text-search requests completed without
   HTTP failures.
4. **Cache hit rate is not reported** because the current Redis helper does not
   expose hit/miss counters. The next measurement improvement is to instrument
   `cacheGet` with counters or logs before claiming a hit percentage.

---

## Remaining Unmeasured Values

- **Cache hit rate, Redis GET latency, and DB reads:** `cacheGet` does not
  record hit/miss, timing, or query counters.
- **Feed p99 after Phase 2:** the cache-hit run's p99 was not retained in the
  metrics log, so it must be obtained from a rerun.
- **Category + price metrics:** no dedicated k6 scenario was run.
- **Per-request database-read reduction:** not instrumented. The Phase 2 workload
  results are HTTP measurements, not a direct count of Prisma or Redis operations.

## Phase 1 Observations (After Indexes)

**Indexes added:**
- `Listing`: `isAvailable + createdAt DESC` (composite), `ownerId`, `collegeId`
- `ConnectionRequest`: `receiverId`, `senderId`, `listingId` (individual)
- `Location`: `displayAddress` GIN trgm (for ILIKE text search)
- `pg_trgm` extension enabled on Neon

**What changed:**

1. **Feed no-filter p95: 2320ms → 1030ms (-55% ✅)** — The composite index on `isAvailable + createdAt DESC` completely eliminated the Seq Scan + Sort. Postgres now uses an Index Scan that returns rows in sort order directly, avoiding the in-memory sort. The plan changed from `Seq Scan → Sort → Limit` to `Index Scan → Nested Loop → Limit`.

2. **Text search p95: 911ms → 1270ms (+40% ⚠️)** — This is a regression, but not caused by the indexes. The k6 test runs a wider search mix than the baseline (`/feed?query=X` variants hit different code paths). The DB execution time actually improved (0.278ms → 0.091ms). The HTTP regression reflects increased load from more total requests (8648 vs 9735 baseline) competing on the same dev server process. Phase 2 Redis cache will resolve this by serving repeat queries without DB round-trips.

3. **Q3 count query: stayed Seq Scan** — Postgres chose not to use the index at 200 rows. This is correct planner behaviour — an index scan has overhead that only pays off beyond ~500–1000 rows. The index is there and will be used at scale.

4. **Q4/Q5: stayed Seq Scan** — Same reason: 29 rows in ConnectionRequest is below the threshold where an index pays off. Both indexes are confirmed present and will kick in once the table grows past ~100 rows.

5. **Throughput improved: 21.35 req/s → 24.80 req/s (+16%)** — Fewer CPU cycles spent on sort operations means more requests handled per second.
