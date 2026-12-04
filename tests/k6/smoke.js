import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.HESPERIA_BASE_URL || "http://127.0.0.1:3000";

export const options = {
  vus: 1,
  iterations: 2,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<3000"],
  },
};

export default function () {
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status is 200": (r) => r.status === 200,
    "health correlation header present": (r) =>
      Boolean(r.headers["X-Hesperia-Correlation-Id"]),
  });

  const bootRes = http.post(`${BASE_URL}/api/v1/session/bootstrap`, "{}", {
    headers: { "Content-Type": "application/json" },
  });
  check(bootRes, {
    "bootstrap status is 201": (r) => r.status === 201,
  });

  const wsRes = http.get(`${BASE_URL}/api/v1/workspace`);
  check(wsRes, {
    "workspace read is 200": (r) => r.status === 200,
  });

  sleep(0.5);
}