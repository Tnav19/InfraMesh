// Operator-triggered, read-only acceptance test. Never included in the isolated suite.
import assert from "node:assert/strict";
const providers = ["AWS", "Azure", "GCP"];

export async function verifyInventory(read, expected, now = Date.now(), awsAzureOnly = false) {
  const connections = await read("cloud-accounts");
  const counts = {};
  for (const provider of awsAzureOnly ? ["AWS", "Azure"] : providers) {
    const account = connections.find(
      (row) => row.id === expected[provider] && row.provider === provider,
    );
    assert.ok(
      account && !account.mock && account.authorized_at,
      provider + " missing explicit authorization",
    );
    assert.ok(
      account.status === "ready" && account.authenticated,
      provider + " discovery not ready",
    );
    for (const key of ["inventory_at", "costs_at"]) {
      const age = now - Date.parse(account[key]);
      assert.ok(age >= 0 && age < 86400000, provider + " stale " + key);
    }
    let more = true,
      offset = 0;
    const seen = new Set();
    while (more) {
      const page = await read(
        "resources?id=" + encodeURIComponent(account.id) + "&offset=" + offset,
      );
      assert.ok(
        page.items.length <= 50 && (!page.more || page.items.length === 50),
      );
      for (const resource of page.items) {
        assert.ok(
          resource.connection === account.id &&
            resource.provider === provider &&
            resource.account === account.account,
          "Unexpected account scope",
        );
        const key = JSON.stringify([
          resource.service,
          resource.region,
          resource.id,
        ]);
        assert.ok(!seen.has(key), "Duplicate inventory identity");
        seen.add(key);
      }
      offset += page.items.length;
      more = page.more;
    }
    assert.ok(
      seen.size > 0 && seen.size >= account.count,
      provider + " incomplete inventory",
    );
    counts[provider] = seen.size;
  }
  return counts;
}

if (import.meta.main) {
  const env = process.env;
  assert.ok(
    env.INFRAMESH_LIVE_CHECK === "authorized-read-only",
    "Explicit live acceptance opt-in required",
  );
  const origin = new URL(env.INFRAMESH_TEST_ORIGIN);
  assert.ok(
    origin.protocol === "https:" && origin.href === origin.origin + "/",
    "An HTTPS origin is required",
  );
  const org = env.INFRAMESH_TEST_ORG;
  assert.match(org, /^[a-f0-9-]{36}$/);
  const expected = JSON.parse(env.INFRAMESH_TEST_CONNECTIONS);
  const awsAzureOnly = process.argv.includes("--aws-azure");
  for (const provider of awsAzureOnly ? ["AWS", "Azure"] : providers)
    assert.match(expected[provider], /^[a-f0-9-]{36}$/);
  const token = env.INFRAMESH_TEST_ACCESS;
  assert.ok(
    token && /^[a-zA-Z0-9_.-]+$/.test(token),
    "Inject a temporary InfraMesh test session through a secret store",
  );
  const read = async (path) => {
    const r = await fetch(origin.origin + "/api/v1/orgs/" + org + "/" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: { "X-InfraMesh": "1", Cookie: "im_access=" + token },
    });
    assert.ok(r.ok, "Read returned " + r.status);
    return r.json();
  };
  console.log(await verifyInventory(read, expected, Date.now(), awsAzureOnly));
}
