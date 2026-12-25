import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export async function testControl(a, b, source, other) {
  const org =
    "orgs/" +
    (await a.call("organizations", "POST", { name: "Control testing" })).id;
  const tenant = org.split("/")[1];
  assert.match(tenant, /^[0-9a-f-]{36}$/);
  assert.match(source, /^orgs\/[0-9a-f-]{36}$/);
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.test.yaml",
      "exec",
      "-T",
      "db",
      "psql",
      "-U",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    {
      input: `UPDATE organizations SET sandbox=true WHERE id='${tenant}';
 INSERT INTO memberships(org_id,user_id,role) SELECT '${tenant}',user_id,role FROM memberships WHERE org_id='${source.split("/")[1]}' AND role='Admin';`,
    },
  );
  const { id } = await a.call(org + "/connections/mock", "POST", {
    provider: "AWS",
    name: "aws-control",
  });
  const access = org + "/cloud-accounts/" + id + "/access";
  const policy = {
    mode: "provisioning",
    regions: ["us-east-1"],
    max_resources: 4,
    max_cents: 5140,
  };
  const change = (
    path,
    body,
    status = 200,
    key = crypto.randomUUID(),
    method = "POST",
  ) =>
    a.call(org + "/resources" + path, method, body, status, undefined, {
      "Idempotency-Key": key,
    });
  const plan = {
    connection_id: id,
    region: "us-east-1",
    kind: "vm",
    name: "demo-vm",
    profile: "t3.micro",
  };
  await change("", plan, 403);
  await a.call(access, "PATCH", policy);
  const key = crypto.randomUUID();
  const vm = await change("", plan, 200, key);
  assert.deepEqual(await change("", plan, 200, key), vm);
  await change("", { ...plan, name: "other" }, 409, key);
  await change("", { ...plan, name: "large", profile: "t3.large" }, 409);
  const review = (op, user = b, status = 200) =>
    user.call(
      org + "/operations/" + op.id,
      "PATCH",
      { decision: "approve" },
      status,
    );
  await review(vm, a, 403);
  await b.call(other + "/operations/" + vm.id, "GET", undefined, 404);
  async function wait(op, expected = "succeeded") {
    for (let i = 0; i < 60; i++) {
      const row = await a.call(org + "/operations/" + op.id);
      if (!["queued", "running"].includes(row.status)) {
        assert.equal(row.status, expected, row.result);
        return;
      }
      await Bun.sleep(1000);
    }
    assert.fail("Worker timeout");
  }
  const ops = [vm];
  for (const [kind, profile] of [
    ["network", "private"],
    ["database", "db.t3.micro"],
    ["storage", "standard"],
  ]) {
    ops.push(
      await change("", { ...plan, kind, name: "demo-" + kind, profile }),
    );
  }
  await change("", { ...plan, name: "extra" }, 409);
  for (const op of ops) await review(op);
  await Promise.all(ops.map((op) => wait(op)));
  const path = "/" + vm.resource_id;
  const rule = org + "/resources" + path + "/rule";
  const schedule = { threshold: 1, interval_hours: 1, protect: true };
  await a.call(rule, "PATCH", schedule);
  await change(path, undefined, 409, crypto.randomUUID(), "DELETE");
  const center = org + "/operations-center";
  let point;
  for (let i = 0; i < 55; i++) {
    const status = await a.call(center);
    point = status.points.find((p) => p.resource_id === vm.resource_id);
    if (point) {
      assert.ok(
        status.metrics.some((m) => m.metric === "simulated_cpu_percent"),
      );
      assert.ok(status.alerts.some((f) => f.reason.includes("CPU")));
      break;
    }
    await Bun.sleep(1000);
  }
  assert.ok(point, "Scheduled backup missing");
  assert.equal((await b.call(other + "/operations-center")).points.length, 0);
  await a.call(rule, "PATCH", { ...schedule, protect: false });
  const stop = await change(path + "/actions", { action: "stop" });
  await review(stop);
  await wait(stop);
  assert.equal((await a.call(org + "/resources" + path)).state, "stopped");
  const stale = await change(path + "/actions", { action: "start" });
  await a.call(access, "PATCH", { ...policy, mode: "read-only" });
  await review(stale);
  await wait(stale, "failed");
  await a.call(access, "PATCH", policy);
  for (const [suffix, payload, method] of [
    ["/actions", { action: "resize", profile: "t3.medium" }, "POST"],
    ["", { tags: { environment: "development" } }, "PATCH"],
    ["", undefined, "DELETE"],
  ]) {
    const op = await change(
      path + suffix,
      payload,
      200,
      crypto.randomUUID(),
      method,
    );
    await review(op);
    await wait(op);
  }
  const deleted = await a.call(org + "/resources" + path);
  assert.equal(deleted.state, "deleted");
  assert.equal(deleted.profile, "t3.medium");
  assert.equal(deleted.tags.environment, "development");
  for (const [provider, region] of [
    ["Azure", "eastus"],
    ["GCP", "us-central1"],
  ]) {
    const scope = await a.call(org + "/connections/mock", "POST", {
      provider,
      name: provider + " control",
    });
    await a.call(org + "/cloud-accounts/" + scope.id + "/access", "PATCH", {
      ...policy,
      regions: [region],
    });
    const op = await change("", {
      connection_id: scope.id,
      kind: "storage",
      profile: "standard",
      name: "storage-test",
      region,
    });
    await review(op);
    await wait(op);
  }
  const dashboard = await a.call(org + "/control");
  assert.equal(dashboard.resources.length, 5);
  assert.equal(dashboard.live_enabled, false);
  const prompt = { message: "Create a virtual machine on GCP" };
  const { options } = await a.call(org + "/planner", "POST", prompt);
  assert.ok(
    options.length &&
      options.every((o) => o.kind === "vm" && o.provider === "GCP"),
  );
  await a.call(org + "/planner", "POST", { message: "Delete everything" }, 400);
  const { connection_id, region, kind, profile } = options[0];
  const restore = {
    connection_id,
    region,
    kind,
    profile,
    name: "dr-replica",
    stack: true,
    recovery_point: point.id,
  };
  await change("", { ...restore, recovery_point: crypto.randomUUID() }, 404);
  const recovery = await change("", restore);
  await review(recovery);
  await wait(recovery);
  const stack = (await a.call(center)).stacks[0];
  assert.equal(stack.status, "succeeded");
  assert.equal(
    stack.document.resource.terraform_data.inframesh.input.recovery_point,
    point.id,
  );
  assert.equal(stack.drift, false);
  await (
    await import("./adoption.mjs")
  ).testAdoption({ a, b, org, other, dashboard, change, review, wait });
  await (
    await import("./services.mjs")
  ).testServices({ a, b, org, other, dashboard, change, review, wait, policy });
  await (
    await import("./releases.mjs")
  ).testReleases({ a, b, org, other, dashboard, change, review, wait });
  assert.equal((await b.call(other + "/operations-center")).stacks.length, 0);
  console.log(
    "Monitoring, alerts, governance, AI planning, configuration recovery and stack isolation passed",
  );
  console.log(
    "Control plane permissions, quotas, idempotency, approval, mock execution and revocation passed",
  );
}
