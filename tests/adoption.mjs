import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export async function testAdoption({
  a,
  b,
  org,
  other,
  dashboard,
  change,
  review,
  wait,
}) {
  const scope = dashboard.accounts.find((x) => x.provider === "Azure");
  const id = scope.id,
    tenant = org.split("/")[1];
  for (const value of [id, tenant]) assert.match(value, /^[0-9a-f-]{36}$/);
  const sql = (input) =>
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
      { input },
    );
  const url = org + "/cloud-accounts/" + id + "/imports";
  const vm = (await a.call(org + "/resources?id=" + id)).items.find(
    (x) =>
      x.service === "virtualMachines" && x.region === "eastus" && !x.control_id,
  );
  assert.ok(vm);
  const spec = {
    all: false,
    resource_id: vm.id,
    region: vm.region,
    service: vm.service,
  };
  await b.call(other + "/cloud-accounts/" + id + "/imports", "POST", spec, 404);
  assert.equal((await a.call(url, "POST", spec)).imported, 1);
  assert.equal((await a.call(url, "POST", spec)).imported, 0);
  const imported = (await a.call(url)).items[0];
  assert.equal(imported.native_id, vm.id);
  assert.equal(imported.drift, "matched");
  const path = "/" + imported.id;
  await change(path, undefined, 409, crypto.randomUUID(), "DELETE");
  const stop = await change(path + "/actions", { action: "stop" });
  await review(stop);
  await wait(stop);
  const result = await a.call(org + "/resources" + path);
  assert.equal(result.state, "stopped");
  assert.equal(result.native_id, vm.id);
  sql(`UPDATE cloud_resources SET name='renamed' WHERE connection_id='${id}' AND resource_id=(SELECT native_id FROM managed_resources WHERE id='${imported.id}');
 INSERT INTO cloud_resources(org_id,connection_id,provider,account,region,service,category,resource_id,name,kind,state)
 SELECT org_id,id,provider,account,'eastus','queues','Messaging','test-'||n,'queue-'||n,'Queue','available' FROM cloud_connections CROSS JOIN generate_series(1,500)n WHERE id='${id}';`);
  const observed = (await a.call(url)).items[0];
  assert.equal(observed.drift, "changed");
  await change(path + "/actions", { action: "start" }, 409);
  const accept = org + "/imports/" + imported.id;
  await a.call(
    accept,
    "PATCH",
    { name: vm.name, kind: vm.kind, state: vm.state },
    409,
  );
  await a.call(accept, "PATCH", {
    name: "renamed",
    kind: vm.kind,
    state: vm.state,
  });
  assert.equal((await a.call(url)).items[0].drift, "matched");
  assert.equal((await a.call(url, "POST", { all: true })).imported, 500);
  assert.equal((await a.call(url + "?offset=500")).items.length, 1);
  await a.call(accept, "DELETE");
  assert.equal((await a.call(url + "?offset=500")).items.length, 0);
  assert.equal((await a.call(url, "POST", spec)).imported, 1);
  assert.equal(
    (await b.call(other + "/cloud-accounts/" + id + "/imports")).items.length,
    0,
  );
  console.log(
    "500-resource import, cross-tenant isolation, VM power, identity retention and drift reconciliation passed",
  );
}
