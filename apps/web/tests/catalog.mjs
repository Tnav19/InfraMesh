import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/api/v1/**", (r) => {
    errors.push(r.request().url());
    return r.abort();
  });
  page.setDefaultTimeout(12000);
  await page.goto("http://localhost:3000/demo", { timeout: 90000 });
  await page.locator("main[data-interactive=true]").waitFor({ timeout: 60000 });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const see = (text) =>
    page.getByText(text, { exact: false }).first().waitFor();
  const open = async (name) => {
    await click("All services");
    await click("Explore " + name);
  };
  await click("All services");
  const names = await page
    .locator("button[aria-label^='Explore ']")
    .evaluateAll((nodes) => nodes.map((n) => n.ariaLabel.slice(8)));
  assert.equal(names.length, 61);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) {
    await click("Explore " + name);
    await page
      .getByRole("heading", {
        level: 1,
        name: name === "Overview" ? "Cloud overview" : name,
        exact: true,
      })
      .waitFor();
    if (name !== "Overview")
      assert.ok(
        await page
          .locator("article")
          .innerText()
          .then((v) => v.length > 60),
        name,
      );
    if (
      await page
        .getByRole("button", { name: "Export plan", exact: true })
        .count()
    ) {
      await click("Request approval");
      await click("Decline");
      await see("Declined");
    }
    await click("All services");
  }
  console.log(
    names.length + " distinct catalog views opened and plan forms submitted",
  );
  await click("Favorite Virtual machines");
  await click("Explore Virtual machines");
  await click("Request approval");
  await click("Approve simulation");
  await page.reload();
  await page.locator("main[data-interactive=true]").waitFor();
  await click("Resources");
  await see("checkout-prod");
  await open("Cloud shell");
  await page.getByLabel("Command", { exact: true }).fill("ls");
  await click("Run");
  await see("checkout-prod");
  await open("Database studio");
  await click("Load paid orders example");
  await click("Run query");
  await see("2 rows returned");
  await page.getByLabel("SQL query").fill("DELETE FROM orders");
  await click("Run query");
  await see("Use SELECT");
  await open("Storage explorer");
  await page.locator("input[type=file]").setInputFiles({
    name: "sample.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("demo"),
  });
  await see("sample.txt");
  await page.getByRole("button", { name: "Copy", exact: true }).first().click();
  await see("copy-sample.txt");
  await open("Policy simulator");
  await see("Allowed by sample role");
  await page.getByRole("combobox", { name: "Requested action" }).click();
  await page.getByRole("option", { name: "Manage access" }).click();
  await see("Denied");
  await open("Recovery runbook");
  for (const name of [
    "Select a verified snapshot",
    "Replicate to a standby",
    "Restore the VM and data",
    "Verify health and checksums",
    "Switch private DNS",
    "Fail back to primary",
  ])
    await click(name);
  await see("Elapsed 12 min");
  await open("Workspace settings");
  const other = await page.context().newPage();
  await other.goto("http://localhost:3000/demo");
  await other.locator("main[data-interactive=true]").waitFor();
  await other
    .getByRole("button", { name: "All services", exact: true })
    .click();
  await other
    .getByRole("button", { name: "Explore Workspace settings", exact: true })
    .click();
  await page.getByLabel("Workspace note").fill("Sample handoff");
  await click("Add note");
  await see("Sample handoff");
  await other.getByText("Sample handoff", { exact: true }).waitFor();
  await other.close();
  await page.setViewportSize({ width: 375, height: 812 });
  for (const name of [
    "All services",
    "Virtual machines",
    "Storage explorer",
    "Database studio",
    "Architecture designer",
    "AI planner",
    "Workspace settings",
  ]) {
    await click("Menu");
    await click("All services");
    if (name !== "All services") await click("Explore " + name);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name,
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Persistence, local shell, SQL, files, policy, recovery and mobile checks passed",
  );
} finally {
  await browser.close();
}
