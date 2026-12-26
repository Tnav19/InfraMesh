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
  const sw = async (name) =>
    p.getByRole("switch", { name, exact: true }).click();
  const disabled = async (name) =>
    assert.ok(
      await p.getByRole("button", { name, exact: true }).isDisabled(),
      name,
    );
  await choose("Compute fleet");
  await click("Hibernate");
  await see("Hibernated ·");
  await click("Power on");
  await click("Create volume");
  await click("Mount volume");
  await disabled("Delete free volume");
  await choose("Object vault");
  await p.getByLabel("Vault file").setInputFiles({
    name: "sample.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("sample"),
  });
  await click("Fail next part");
  await click("Upload parts");
  await see("Part failed");
  await click("Upload parts");
  await see("Stored orders/sample.txt");
  await click("Lock backup");
  await see("immutable/sample.txt");
  await disabled("Expire object");
  await click("Restore copy");
  await see("restored/sample.txt");
  await choose("Database cluster");
  await disabled("Promote replica");
  await sw("High availability");
  await click("Promote replica");
  await see("analyst@west.demo.invalid");
  await click("Write version");
  await click("Migrate document");
  await choose("Network routes");
  await click("Append rule");
  await click("Trace packet");
  await see("Missing Public IP");
  await sw("Public IP");
  await sw("Internet gateway");
  await click("Trace packet");
  await see("443 · Allow");
  await choose("DNS and edge");
  await click("Add DNS record");
  await click("Issue sample certificate");
  await click("Test edge");
  await see("200 · blue");
  await choose("Chart release");
  await click("Install sample chart");
  await click("Start autoscaler");
  await see("3 pods");
  await click("Stop autoscaler");
  await choose("Function runtime");
  await click("Test trigger");
  await see("1 throttled");
  await choose("Access review");
  await disabled("Request session");
  for (const name of ["Verified SSO", "Second factor", "Managed device"])
    await sw(name);
  await click("Request session");
  await disabled("Security approval");
  await click("Manager approval");
  await click("Security approval");
  await see("Privileged session active");
  await click("Contain account");
  await see("Denied by organization");
  await choose("Uptime");
  await click("Record probe");
  await click("Escalate alert");
  await see("Paged");
  await choose("Scenario billing");
  await click("Reserve 730 hours");
  await see("730 reserved hours");
  await choose("Release pipeline");
  await click("Authorize sample repository");
  await sw("Bind mock secret reference");
  await click("Open pull request");
  await click("Approve pull request");
  await click("Build artifact");
  await click("Promote to production preview");
  await see("Production preview updated");
  await choose("Configuration drift");
  await click("Reconcile count");
  await see("In sync");
  await choose("Agent desk");
  await p.getByLabel("Agent question").fill("budget");
  await click("Ask specialist");
  await see("Monthly budget");
  await choose("Recovery planner");
  await click("Begin restore");
  await disabled("Traffic ready");
  for (const stage of ["Storage", "Database", "Service", "Traffic"])
    await click(stage + " ready");
  await see("Traffic restored");
  await choose("Event workflows");
  await click("POST event");
  await click("Run workflow");
  await see("NEW ORDER");
  await choose("Model playground");
  await click("Train cost model");
  await choose("Model registry");
  await click("Register current fit");
  await click("Serve v1");
  await see("Active endpoint · v1");
  await choose("Provider services");
  await click("Request quota increase");
  await click("Approve quota");
  await click("Simulate purchase");
  await see("Subscribed");
  await p.keyboard.press("Escape");
  await open("Database studio");
  await p
    .getByLabel("Practice SQL")
    .fill("CREATE TABLE tests(id INTEGER); INSERT INTO tests VALUES(777)");
  await click("Execute SQLite");
  await see("Statement completed");
  await click("Save SQLite checkpoint");
  await see("Saved local checkpoint");
  await p.reload();
  await ready();
  await open("Database studio");
  await p.getByLabel("Practice SQL").fill("SELECT * FROM tests");
  await click("Execute SQLite");
  await see("777");
  await click("Operations center");
  await choose("Object vault");
  await see("orders/sample.txt");
  await p.setViewportSize({ width: 390, height: 844 });
  const dlg = p.getByRole("dialog");
  assert.ok(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await p.keyboard.press("Escape");
  await click("Pin page");
  await click("Customize workspace");
  await p.getByLabel("Dashboard name").fill("Team operations");
  await click("Save dashboard");
  await see("Team operations");
  await click("Visit pinned Database studio");
  await p.setViewportSize({ width: 1440, height: 960 });
  await p.getByRole("combobox", { name: "Organization" }).click();
  await p.getByRole("option", { name: "Orbit Labs" }).click();
  await click("Operations center");
  await choose("Object vault");
  await see("No saved vault files");
  assert.equal(
    await p.getByText("orders/sample.txt", { exact: false }).count(),
    0,
  );
  await p.keyboard.press("Escape");
  assert.deepEqual(errors, []);
  console.log(
    "17 operations labs, guardrails, persistence and phone dialog passed",
  );
} finally {
  await browser.close();
}
