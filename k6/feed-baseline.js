import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

const feedLatency = new Trend('feed_latency', true);
const errorRate = new Rate('error_rate');

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 50 },
    { duration: '5m',  target: 50 },
    { duration: '30s', target: 0  },
  ],
  thresholds: {
    feed_latency:    ['p(95)<2000'],
    error_rate:      ['rate<0.05'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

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

  sleep(1);
}
