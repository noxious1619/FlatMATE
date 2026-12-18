import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const status2xx = new Counter('responses_2xx');
const status4xx = new Counter('responses_4xx');
const status5xx = new Counter('responses_5xx');
const statusOther = new Counter('responses_other');

export const options = {
  vus: 1000,
  iterations: 1000,
  thresholds: {
    responses_5xx: ['count<1'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const LISTING_ID = __ENV.LISTING_ID;
const SESSION_COOKIE = __ENV.SESSION_COOKIE;

export function setup() {
  if (!LISTING_ID || !SESSION_COOKIE) {
    throw new Error('LISTING_ID and SESSION_COOKIE are required');
  }
}

export default function () {
  const res = http.post(
    `${BASE_URL}/api/request-contact`,
    JSON.stringify({ listingId: LISTING_ID }),
    {
      headers: {
        'Content-Type': 'application/json',
        Cookie: SESSION_COOKIE,
      },
    },
  );

  if (res.status >= 200 && res.status < 300) status2xx.add(1);
  else if (res.status >= 400 && res.status < 500) status4xx.add(1);
  else if (res.status >= 500) status5xx.add(1);
  else statusOther.add(1);

  check(res, {
    'not a 5xx': (response) => response.status < 500,
  });
}
