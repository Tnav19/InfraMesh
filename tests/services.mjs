import assert from "node:assert/strict";

export async function testServices({
  a,
  b,
  org,
  other,
  dashboard,
  change,
  review,
  wait,
  policy,
}) {
  const source = dashboard.resources.find((r) => r.name === "demo-storage");
  const target = dashboard.resources.find((r) => r.name === "storage-test");
  const center = () => a.call(org + "/services");
  const request = (
    r,
    action,
    extra = {},
    status = 200,
    key = crypto.randomUUID(),
  ) => change("/" + r.id + "/services", { action, ...extra }, status, key);
  async function apply(r, action, extra) {
    const op = await request(r, action, extra);
    await review(op);
    await wait(op);
    return op;
  }
  const path = org + "/resources/" + source.id + "/events";
  await a.call(path, "POST", {
    event: "request-failed",
    severity: "error",
    duration_ms: 425,
  });
  await a.call(path, "POST", { event: "token=secret", severity: "warn" }, 400);
  const key = crypto.randomUUID();
  const backup = await request(source, "backup", {}, 200, key);
  assert.deepEqual(await request(source, "backup", {}, 200, key), backup);
  await review(backup, a, 403);
  await review(backup);
  await wait(backup);
  const opts = { archive: backup.id };
  await request(target, "failover", { archive: crypto.randomUUID() }, 404);
  await apply(target, "failover", opts);
  const status = await center();
  assert.equal(status.routes[0].active_id, target.id);
  assert.equal(status.receipts[0].reference, status.receipts[1].reference);
  assert.equal(status.events[0].event, "request-failed");
  assert.ok(status.compliance.some((c) => c.id === source.id && c.backup));
  await request(target, "restore", opts, 409);
  await apply(target, "failback", opts);
  assert.equal((await center()).routes.length, 0);
  const access = org + "/cloud-accounts/" + source.connection_id + "/access";
  const principal = (await b.call("users/me")).id;
  await request(source, "grant-reader", { principal }, 403);
  await a.call(access, "PATCH", { ...policy, mode: "governance" });
  await apply(source, "grant-reader", { principal });
  assert.equal((await center()).bindings[0].principal, principal);
  await apply(source, "revoke-reader", { principal });
  assert.equal((await center()).bindings.length, 0);
  const invoice = await a.call(org + "/statements", "POST", {
    month: "2020-01",
    partner: "Partner",
    markup_bps: 500,
    fixed_cents: 950,
  });
  const decision = org + "/statements/" + invoice.id;
  await a.call(decision, "PATCH", { decision: "issued" }, 403);
  await b.call(decision, "PATCH", { decision: "issued" });
  const bill = (await center()).statements[0];
  assert.equal(bill.total_cents, 950);
  assert.equal(bill.status, "issued");
  const isolated = await b.call(other + "/services");
  for (const type of ["statements", "events", "bindings", "receipts", "routes"])
    assert.deepEqual(isolated[type], []);
  console.log(
    "Data backup, failover, failback, governance, log ingestion and tenant billing passed",
  );
}
