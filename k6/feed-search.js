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
    search_latency: ['p(95)<3000'],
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
