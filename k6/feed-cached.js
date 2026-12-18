/**
 * k6/feed-cached.js
 * Cache-hit focused load test — repeats a small fixed set of URLs so the
 * second+ requests always hit Redis instead of Prisma.
 *
 * Run (warm pass):  ./k6-bin run -e BASE_URL=http://localhost:3001 k6/feed-cached.js
 * Run (hot pass):   same command again immediately — all keys already cached
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const cachedLatency = new Trend('cached_latency', true);
const errorRate     = new Rate('error_rate');

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 50 },
    { duration: '5m',  target: 50 },
    { duration: '30s', target: 0  },
  ],
  thresholds: {
    cached_latency:  ['p(95)<1500'],
    error_rate:      ['rate<0.05'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Fixed small set — after the first hit each URL is cached for 60s
// so subsequent VUs get a cache hit every time
const URLS = [
  '/feed',
  '/feed?page=2',
  '/feed?category=PG',
  '/feed?category=FLAT',
  '/feed?category=ROOM',
  '/feed?gender=FEMALE',
  '/feed?minPrice=5000&maxPrice=15000',
  '/feed?category=PG&minPrice=5000&maxPrice=15000',
];

export default function () {
  const url = BASE_URL + URLS[Math.floor(Math.random() * URLS.length)];

  const res = http.get(url, {
    headers: { 'Accept': 'text/html' },
    tags: { name: 'cached-feed' },
  });

  cachedLatency.add(res.timings.duration);
  errorRate.add(res.status >= 400);

  check(res, {
    'status 200': (r) => r.status === 200,
    'has content': (r) => r.body && r.body.length > 0,
  });

  sleep(1);
}
