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
  const choose = async (area) => {
    await p.getByRole("combobox", { name: "Workspace tool" }).click();
    await p.getByRole("option", { name: area, exact: true }).click();
  };
  await click("Operations center");
  await click("Set up application");
  await click("Request approval");
  await click("Approve simulation");
  await click("Operations center");
  await click("Request migration copy");
  await click("Approve simulation");
  await click("Operations center");
  await click("Verify target");
  await click("Send 10% traffic");
  await see("Azure 10%");
  await click("Complete cutover");
  await see("Azure 100%");
  await click("Return to origin");
  await choose("Reliability");
  await click("Save checkpoint");
  await see("1 recovery points");
  await click("Inject timeout");
  await see("503");
  await click("Reset connection pool");
  await see("Checks passing");
  await choose("Chargeback");
  await see("checkout-api-copy");
  await choose("Events");
  await p.getByLabel("Order amount").fill("185");
  await click("Publish order");
  await click("Pause consumer");
  await click("Process next");
  await click("Process next");
  await click("Replay");
  await click("Resume consumer");
  await click("Process next");
  await see("Delivered total · $185");
  await choose("Model playground");
  await click("Train cost model");
  await click("Deploy local model");
  await see("Endpoint v1");
  await choose("Support");
  await p.getByLabel("Issue summary").fill("Demo timeout");
  await click("Create local ticket");
  await click("Escalate");
  await click("Close ticket");
  await choose("Activity");
  await see("Ticket #1 · Closed");
  await p.keyboard.press("Escape");
  await click("Resources");
  await see("checkout-api-copy");
  await open("Database studio");
  await click("Execute SQLite");
  await see("Ada | 124");
  await click("Transaction");
  await click("Execute SQLite");
  await see("1001 | 1 | 200");
  await see("1001 | 1 | 75");
  await open("Storage explorer");
  await click("Preview text");
  await see("1001,75");
  await p.getByLabel("New bucket name").fill("demo-archive");
  await click("Create bucket");
  await click("Remove empty bucket");
  await click("Resources");
  await p
    .getByRole("button", { name: /aws-acme-1\b/ })
    .first()
    .click();
  await click("Manage resource");
  await click("Attach data disk");
  await p.getByLabel("Machine command").fill("lsblk");
  await click("Run command");
  await see("vdb 64G");
  await click("Capture machine image");
  await click("Request VM clone");
  await click("Approve simulation");
  await click("Resources");
  await see("aws-acme-1-clone");
  await p.getByLabel("Search inventory").fill("clone");
  await click("Save search");
  await open("Auto scaling");
  await click("Apply scaling decision");
  await open("Kubernetes");
  await see("checkout/api-1-4");
  await open("Load balancing");
  await click("Publish local route");
  await click("Simulate 100 requests");
  await see("Blue 90 · Green 10");
  await p.getByRole("switch", { name: /green ·/ }).click();
  await click("Simulate 100 requests");
  await see("Blue 100 · Green 0");
  await open("Policy simulator");
  await see("Explicit deny");
  await p.getByLabel("Policy JSON").fill('{"allow":["Destroy"],"deny":[]}');
  await click("Save test policy");
  await click("Approvals");
  assert.ok(
    await p
      .getByRole("button", { name: "Remove migration target first" })
      .isDisabled(),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Migration, recovery, allocation, delivery, models and escalation passed",
  );
} finally {
  await browser.close();
}
