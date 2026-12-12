import http from "k6/http";
import { check, fail, sleep } from "k6";
import { Trend } from "k6/metrics";

const BASE_URL = __ENV.HESPERIA_BASE_URL || "http://127.0.0.1:3000";

const epHealthDuration = new Trend("ep_health_duration", true);
const epWorkspaceDuration = new Trend("ep_workspace_duration", true);
const epReportsDuration = new Trend("ep_reports_duration", true);
const epTelemetryCreateDuration = new Trend(
  "ep_telemetry_create_duration",
  true
);
const epTelemetryReplayDuration = new Trend(
  "ep_telemetry_replay_duration",
  true
);

export const options = {
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
  scenarios: {
    read_workload: {
      executor: "constant-vus",
      vus: 8,
      duration: "15s",
      exec: "readFlow",
    },
    write_and_replay: {
      executor: "constant-vus",
      vus: 6,
      duration: "15s",
      exec: "writeAndReplayFlow",
    },
    burst_traffic: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "4s", target: 6 },
        { duration: "7s", target: 6 },
        { duration: "4s", target: 0 },
      ],
      exec: "burstFlow",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<5000", "p(99)<8000"],
    checks: ["rate==1.0"],
    ep_health_duration: ["p(95)<3000"],
    ep_workspace_duration: ["p(95)<5000"],
    ep_reports_duration: ["p(95)<5000"],
    ep_telemetry_create_duration: ["p(95)<5000"],
    ep_telemetry_replay_duration: ["p(95)<5000"],
  },
};

export function setup() {
  const poolSize = 6;
  const sessions = [];

  for (let i = 0; i < poolSize; i += 1) {
    const bootRes = http.post(`${BASE_URL}/api/v1/session/bootstrap`, "{}", {
      headers: { "Content-Type": "application/json" },
    });
    if (bootRes.status !== 201) {
      fail(`Bootstrap failed in setup (${i}): HTTP ${bootRes.status}`);
    }

    const sessionCookie = bootRes.cookies?.hesperia_session?.[0]?.value;
    if (!sessionCookie) {
      fail(`Missing hesperia_session cookie in setup (${i}).`);
    }

    const wsRes = http.get(`${BASE_URL}/api/v1/workspace`, {
      headers: { Cookie: `hesperia_session=${sessionCookie}` },
    });
    if (wsRes.status !== 200) {
      fail(`Workspace snapshot failed in setup (${i}): HTTP ${wsRes.status}`);
    }

    const telemetryPointId = wsRes.json()?.data?.telemetryPoints?.[0]?.id;
    if (!telemetryPointId) {
      fail(`Missing telemetryPointId in setup (${i}).`);
    }

    sessions.push({ sessionCookie, telemetryPointId });
  }

  return { sessions };
}

function pickSession(data) {
  return data.sessions[(__VU - 1) % data.sessions.length];
}

export function readFlow(data) {
  const sess = pickSession(data);
  const headers = { Cookie: `hesperia_session=${sess.sessionCookie}` };

  const healthRes = http.get(`${BASE_URL}/api/health`);
  epHealthDuration.add(healthRes.timings.duration);
  check(healthRes, {
    "GET /api/health is 200": (r) => r.status === 200,
  });

  const wsRes = http.get(`${BASE_URL}/api/v1/workspace`, { headers });
  epWorkspaceDuration.add(wsRes.timings.duration);
  check(wsRes, {
    "GET /api/v1/workspace is 200": (r) => r.status === 200,
  });

  const repRes = http.get(`${BASE_URL}/api/v1/reports/overview`, { headers });
  epReportsDuration.add(repRes.timings.duration);
  check(repRes, {
    "GET /api/v1/reports/overview is 200": (r) => r.status === 200,
  });

  sleep(0.1);
}

export function writeAndReplayFlow(data) {
  const sess = pickSession(data);
  const idempKey = `k6-load-${__VU}-${__ITER}-${Date.now()}`;
  const payload = JSON.stringify({
    telemetryPointId: sess.telemetryPointId,
    value: "3.100000",
    unit: "mm/s",
    quality: "NORMAL",
    sourceRef: `K6-VU-${__VU}-IT-${__ITER}`,
  });
  const headers = {
    "Content-Type": "application/json",
    Cookie: `hesperia_session=${sess.sessionCookie}`,
    "Idempotency-Key": idempKey,
  };

  const createRes = http.post(`${BASE_URL}/api/v1/telemetry`, payload, {
    headers,
  });
  epTelemetryCreateDuration.add(createRes.timings.duration);
  const createBody = createRes.json();
  check(createRes, {
    "POST /api/v1/telemetry is 201": (r) => r.status === 201,
    "initial telemetry write is not replayed": () =>
      createBody?.meta?.replayedIdempotency !== true,
  });

  const replayRes = http.post(`${BASE_URL}/api/v1/telemetry`, payload, {
    headers,
  });
  epTelemetryReplayDuration.add(replayRes.timings.duration);
  const replayBody = replayRes.json();
  check(replayRes, {
    "POST /api/v1/telemetry replay is 201": (r) => r.status === 201,
    "idempotent replay flag is true": () =>
      replayBody?.meta?.replayedIdempotency === true,
  });

  sleep(0.1);
}

export function burstFlow(data) {
  const sess = pickSession(data);
  const headers = { Cookie: `hesperia_session=${sess.sessionCookie}` };

  const healthRes = http.get(`${BASE_URL}/api/health`);
  epHealthDuration.add(healthRes.timings.duration);
  check(healthRes, {
    "burst GET /api/health is 200": (r) => r.status === 200,
  });

  const wsRes = http.get(`${BASE_URL}/api/v1/workspace`, { headers });
  epWorkspaceDuration.add(wsRes.timings.duration);
  check(wsRes, {
    "burst GET /api/v1/workspace is 200": (r) => r.status === 200,
  });

  sleep(0.05);
}
