import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.HESPERIA_BASE_URL || "http://127.0.0.1:3000";

export const options = {
  vus: 3,
  iterations: 6,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<5000"],
  },
};

export default function () {
  const bootRes = http.post(`${BASE_URL}/api/v1/session/bootstrap`, "{}", {
    headers: { "Content-Type": "application/json" },
  });
  check(bootRes, {
    "isolated workspace bootstrapped (201)": (r) => r.status === 201,
  });

  const wsRes = http.get(`${BASE_URL}/api/v1/workspace`);
  const wsBody = wsRes.json();
  const pointId = wsBody?.data?.telemetryPoints?.[0]?.id;

  check(wsRes, {
    "workspace snapshot loaded (200)": (r) => r.status === 200,
    "telemetry point available": () => Boolean(pointId),
  });

  if (pointId) {
    const telRes = http.post(
      `${BASE_URL}/api/v1/telemetry`,
      JSON.stringify({
        telemetryPointId: pointId,
        value: "3.100000",
        unit: "mm/s",
        quality: "NORMAL",
        sourceRef: `K6-VU-${__VU}-IT-${__ITER}`,
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `k6-${__VU}-${__ITER}-${Date.now()}`,
        },
      }
    );
    check(telRes, {
      "telemetry recorded (201)": (r) => r.status === 201,
    });
  }

  sleep(0.5);
}