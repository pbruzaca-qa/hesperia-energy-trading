import http from "k6/http";
import { check, fail } from "k6";

const BASE_URL = __ENV.HESPERIA_BASE_URL || "http://127.0.0.1:3000";

http.setResponseCallback(http.expectedStatuses(200, 201, 409, 422));

export const options = {
  vus: 5,
  iterations: 15,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<5000"],
    checks: ["rate==1.0"],
  },
};

export function setup() {
  const bootRes = http.post(`${BASE_URL}/api/v1/session/bootstrap`, "{}", {
    headers: { "Content-Type": "application/json" },
  });
  if (bootRes.status !== 201) {
    fail(`Failed to bootstrap contention workspace: HTTP ${bootRes.status}`);
  }

  const sessionCookie = bootRes.cookies?.hesperia_session?.[0]?.value;
  if (!sessionCookie) {
    fail("Missing hesperia_session cookie from bootstrap response.");
  }

  const authHeaders = {
    "Content-Type": "application/json",
    Cookie: `hesperia_session=${sessionCookie}`,
  };

  const wsRes = http.get(`${BASE_URL}/api/v1/workspace`, {
    headers: authHeaders,
  });
  if (wsRes.status !== 200) {
    fail(`Failed to load workspace snapshot: HTTP ${wsRes.status}`);
  }

  const wsData = wsRes.json()?.data;
  const opsActor = wsData?.actors?.find((a) => a.employeeCode === "ACT-OPS-01");
  const adminActor = wsData?.actors?.find(
    (a) => a.employeeCode === "ACT-ADM-01"
  );
  const oilContract = wsData?.contracts?.find(
    (c) => c.contractNumber === "CTR-OIL-SELL-01"
  );
  const oilTank = wsData?.oilTanks?.[0];
  const simulatedNowMs = Date.parse(wsData?.workspace?.simulatedNow);

  if (
    !opsActor ||
    !adminActor ||
    !oilContract ||
    !oilTank ||
    Number.isNaN(simulatedNowMs)
  ) {
    fail("Missing baseline entities for k6 schedule contention setup.");
  }

  const wStart = new Date(simulatedNowMs + 24 * 3600 * 1000).toISOString();
  const wEnd = new Date(simulatedNowMs + 30 * 3600 * 1000).toISOString();

  const tradeRes = http.post(
    `${BASE_URL}/api/v1/trading/trades`,
    JSON.stringify({
      contractId: oilContract.id,
      quantity: "1000.0000",
      deliveryWindowStart: wStart,
      deliveryWindowEnd: wEnd,
    }),
    { headers: authHeaders }
  );
  if (tradeRes.status < 200 || tradeRes.status >= 300) {
    fail(`Failed to create trade in setup: HTTP ${tradeRes.status}`);
  }
  const tradeId = tradeRes.json()?.data?.trade?.id;

  const toAdminRes = http.post(
    `${BASE_URL}/api/v1/session/actor`,
    JSON.stringify({ actorId: adminActor.id }),
    { headers: authHeaders }
  );
  if (toAdminRes.status !== 200) {
    fail(`Failed to switch to ACT-ADM-01 in setup: HTTP ${toAdminRes.status}`);
  }

  const approveRes = http.post(
    `${BASE_URL}/api/v1/trading/trades/${tradeId}/review`,
    JSON.stringify({ decision: "APPROVE", expectedVersion: 1 }),
    { headers: authHeaders }
  );
  if (approveRes.status !== 200) {
    fail(`Failed to approve trade in setup: HTTP ${approveRes.status}`);
  }

  const toOpsRes = http.post(
    `${BASE_URL}/api/v1/session/actor`,
    JSON.stringify({ actorId: opsActor.id }),
    { headers: authHeaders }
  );
  if (toOpsRes.status !== 200) {
    fail(`Failed to switch back to ACT-OPS-01 in setup: HTTP ${toOpsRes.status}`);
  }

  return {
    sessionCookie,
    tradeId,
    oilTankId: oilTank.id,
  };
}

export default function (data) {
  const res = http.post(
    `${BASE_URL}/api/v1/schedules`,
    JSON.stringify({
      tradeId: data.tradeId,
      sourceEntityType: "OIL_TANK",
      sourceEntityId: data.oilTankId,
      scheduledQuantity: "300.0000",
      expectedTradeVersion: 2,
    }),
    {
      headers: {
        "Content-Type": "application/json",
        Cookie: `hesperia_session=${data.sessionCookie}`,
        "Idempotency-Key": `k6-sched-${__VU}-${__ITER}-${Date.now()}`,
      },
    }
  );

  check(res, {
    "no 5xx errors under SELECT FOR UPDATE contention": (r) => r.status < 500,
    "clean allocation (201) or optimistic/domain guard (409/422)": (r) =>
      r.status === 201 || r.status === 409 || r.status === 422,
  });
}