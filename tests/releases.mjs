import assert from "node:assert/strict";

export async function testReleases({
  a,
  b,
  org,
  other,
  dashboard,
  change,
  review,
  wait,
}) {
  const choices = await a.call(org + "/planner", "POST", {
    message: "Deploy a container application on GCP",
    finops: true,
  });
  assert.equal(choices.finops.tool, "costs");
  assert.equal(choices.finops.scope.provider, "GCP");
  assert.ok(
    choices.options.some((o) => o.kind === "container" && o.provider === "GCP"),
  );
  const target = choices.options.find((o) => o.provider === "GCP");
  const { response } = await a.call(org + "/agents/chat", "POST", {
    agent: "finops",
    message: "Compare " + target.provider + " costs over 30 days",
  });
  assert.equal(response.tool, "costs");
  assert.equal(response.scope.provider, target.provider);
  assert.equal(response.scope.days, 30);
  for (const [provider, kind, region] of [
    ["GCP", "container", "us-central1"],
    ["Azure", "function", "eastus"],
    ["AWS", "container", "us-east-1"],
  ]) {
    const account = dashboard.accounts.find((c) => c.provider === provider);
    await a.call(org + "/cloud-accounts/" + account.id + "/access", "PATCH", {
      mode: "provisioning",
      regions: [region],
      max_resources: 15,
      max_cents: 50000,
    });
    const workload = {
      artifact: "registry.invalid/demo@sha256:" + "f".repeat(64),
      replicas: 1,
      network: 22,
      port: 8080,
      database: "postgres",
      backup_days: 14,
    };
    const plan = {
      kind,
      region,
      name: "production-app",
      connection_id: account.id,
      profile: "standard",
      workload,
    };
    await change(
      "",
      { ...plan, workload: { ...workload, artifact: "image:latest" } },
      400,
    );
    const op = await change("", plan);
    await change("", { ...plan, name: "duplicate-range" }, 409);
    const path = "/" + op.resource_id;
    const history = () => a.call(org + "/resources" + path + "/releases");
    const first = (await history())[0];
    assert.equal(first.plan.assessments.security.public_ingress, false);
    assert.equal(first.plan.assessments.network.subnets.length, 2);
    await review(op, a, 403);
    await review(op);
    await wait(op);
    assert.equal((await history())[0].evidence.count, 10);
    assert.deepEqual(
      await b.call(other + "/resources" + path + "/releases"),
      [],
    );
    await change(
      path + "/actions",
      { action: "release", workload: { ...workload, network: 12 } },
      400,
    );
    for (const replicas of [2, 1]) {
      const next = await change(path + "/actions", {
        action: "release",
        workload: { ...workload, replicas },
      });
      await review(next);
      await wait(next);
    }
    assert.equal((await history())[0].evidence.revision, 3);
    const remove = await change(
      path,
      undefined,
      200,
      crypto.randomUUID(),
      "DELETE",
    );
    await review(remove);
    await wait(remove);
    assert.equal((await history())[0].evidence.count, 0);
  }
  console.log(
    "Three-provider offline release, state, rollback, destruction and approval tests passed",
  );
}
