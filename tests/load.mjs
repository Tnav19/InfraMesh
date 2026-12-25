// Bound to the disposable Compose stack by client.mjs.
import assert from "node:assert/strict";
import { client } from "./client.mjs";
const tenants = [];
for (let i = 0; i < 4; i++) {
  const c = client();
  await c.start();
  const org =
    "orgs/" +
    (await c.call("organizations", "POST", { name: "Load tenant " + i })).id;
  tenants.push({ c, org, i });
}
const samples = [];
const start = performance.now();
await Promise.all(
  Array.from({ length: 16 }, async (_, lane) => {
    const { c, org, i } = tenants[lane % 4];
    for (let j = 0; j < 32; j++) {
      const tick = performance.now();
      if (j % 8 === 0) {
        await c.call(org + "/projects", "POST", {
          name: "Tenant " + i + " project " + lane + "-" + j,
          environment: "Development",
        });
      } else if (j % 8 === 1) {
        await c.call(
          tenants[(i + 1) % 4].org + "/directory?section=projects",
          "GET",
          undefined,
          403,
        );
      } else {
        const { projects } = await c.call(org + "/directory?section=projects");
        assert.ok(
          projects.every((p) => p.name.startsWith("Tenant " + i + " ")),
        );
      }
      samples.push(performance.now() - tick);
    }
  }),
);
const elapsed = performance.now() - start;
for (const { c, org } of tenants) {
  const page = await c.call(org + "/directory?section=projects");
  assert.equal(page.projectCount, 16);
  assert.equal(new Set(page.projects.map((p) => p.id)).size, 16);
}
samples.sort((a, b) => a - b);
const percentile = (p) => Math.ceil(samples[Math.ceil(p * samples.length) - 1]);
console.log(
  "Local load",
  JSON.stringify({
    requests: samples.length,
    concurrency: 16,
    tenants: 4,
    rps: Math.round((samples.length * 1000) / elapsed),
    p50ms: percentile(0.5),
    p95ms: percentile(0.95),
    p99ms: percentile(0.99),
  }),
);
assert.equal(samples.length, 512);
assert.ok(percentile(0.95) < 5000, "Local directory p95 exceeded five seconds");
