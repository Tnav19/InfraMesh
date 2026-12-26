import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (
      u.protocol.startsWith("http") &&
      (u.hostname !== "localhost" || u.pathname.startsWith("/api/"))
    ) {
      errors.push(u.pathname);
      return r.abort();
    }
    return r.continue();
  });
  await p.goto("http://localhost:3000/demo", { timeout: 90000 });
  p.setDefaultTimeout(9000);
  const ready = () => p.locator("main[data-interactive=true]").waitFor();
  await ready();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const open = async (name) => {
    await click("All services");
    await click("Explore " + name);
  };
  const see = (t) => p.getByText(t, { exact: false }).first().waitFor();
  await click("Resources");
  await p
    .getByRole("button", { name: /aws-acme-1\b/ })
    .first()
    .click();
  await click("Manage resource");
  await click("Stop");
  await click("Create snapshot");
  await p.getByRole("tab", { name: "Backups" }).click();
  await click("Restore snapshot");
  const confirm = async (action) => {
    await p.getByLabel("Confirm resource name").fill("aws-acme-1");
    await click("Confirm " + action);
  };
  await confirm("restore");
  await click("Delete resource");
  await confirm("delete");
  await p.locator("summary").filter({ hasText: "Recently deleted" }).click();
  await click("Recover resource");
  await open("Kubernetes");
  const edit = (obj) => p.getByLabel("Sandbox JSON").fill(JSON.stringify(obj));
  await edit({ namespace: "shop", replicas: 13, image: "checkout:v1" });
  await click("Apply manifest");
  await see("Invalid input.");
  await edit({ namespace: "shop", replicas: 2, image: "checkout:v1" });
  await click("Apply manifest");
  await see("shop/api-1-2");
  await click("Restart pods");
  await see("shop/api-2-2");
  await open("Container registry");
  await edit({ image: "checkout:v2", base: "legacy" });
  await click("Scan image");
  await open("Source deployments");
  await click("Run pipeline");
  await see("Quarantined · Previous release retained");
  await open("Serverless functions");
  await click("Invoke function");
  await see("sum = 90");
  await click("Monitoring");
  await click("Open latency incident");
  await open("Incident response");
  await click("Take ownership");
  await p.getByLabel("Resolution notes").fill("Restored capacity");
  await click("Resolve incident");
  await see("Restored capacity");
  await open("Database studio");
  await p.getByText("Create sample table").click();
  await click("Import table");
  await p
    .getByLabel("SQL query")
    .fill("SELECT name FROM customers WHERE id = '2'");
  await click("Run query");
  await see("1 row ·");
  assert.equal(
    await p
      .locator("table")
      .last()
      .innerText()
      .then((t) => t.includes("Ada")),
    false,
  );
  await open("Infrastructure workspaces");
  await click("Apply local plan");
  await p.getByLabel("Terraform JSON").fill("{");
  assert.ok(
    await p.getByRole("button", { name: "Apply local plan" }).isDisabled(),
  );
  await click("Overview");
  await click("Deploy app");
  await click("Request approval");
  await click("Approve simulation");
  await click("Resources");
  await p.getByRole("button", { name: /checkout-api/ }).click();
  await click("Manage resource");
  await p.getByRole("tab", { name: "Configuration" }).click();
  await p.getByRole("switch", { name: "Deletion protection" }).click();
  await click("Approvals");
  assert.ok(
    await p.getByRole("button", { name: "Deletion protected" }).isDisabled(),
  );
  await p.reload();
  await ready();
  await open("Kubernetes");
  await see("shop/api-2-2");
  assert.deepEqual(errors, []);
  console.log(
    "Lifecycle, workloads, registry gates, incidents and persistence passed offline",
  );
} finally {
  await browser.close();
}
