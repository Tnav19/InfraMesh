import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const calls = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/v1/**", (r) => {
    calls.push(r.request().url());
    return r.abort();
  });
  page.setDefaultTimeout(15000);
  await page.goto("http://localhost:3000/demo", {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const choose = async (name, option) => {
    await page.getByRole("combobox", { name, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
  };
  const see = (text) =>
    page.getByText(text, { exact: false }).first().waitFor();
  await page.locator("main[data-interactive=true]").waitFor({ timeout: 90000 });
  await see("Save up to $2,340");
  assert.equal(await page.locator("select:visible").count(), 0);
  await click("Demo guide");
  await see("Everything here uses sample data");
  await page.keyboard.press("Escape");
  await click("Cloud accounts");
  await click("Inspect AWS Acme Tech Staging");
  await see("1–12 of 156");
  await choose("Service", "EC2");
  await see("1–12 of 52");
  await choose("Service", "All services");
  await choose("Cloud provider", "All providers");
  await see("1–12 of 1248");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Find a page or resource").fill("aws-acme-28");
  await page.keyboard.press("Enter");
  await see("Project · Internal tools");
  await click("Overview");
  await click("Ask assistant");
  await click("Where can I save?");
  await see("Azure has the largest");
  await click("Open recommendations");
  await page.getByRole("button", { name: /Optimize storage tiers/ }).click();
  await click("Request approval");
  await click("Approve simulation");
  await see("Monthly impact · -$960");
  await click("Overview");
  await see("Save up to $1,380");
  await click("Deploy app");
  await choose("Project", "Internal tools");
  await choose("Private network", "10.64.0.0/16");
  await choose("Target provider", "Google Cloud");
  await choose("Database", "Private PostgreSQL");
  await click("Request approval");
  await click("Approve simulation");
  await click("Resources");
  await see("checkout-api");
  await page.getByRole("button", { name: /checkout-api/ }).click();
  await see("Project · Internal tools");
  await click("Networking");
  await see("10.64.1.0/24");
  await choose("Active network", "orders-private · AWS");
  await see("10.10.1.0/24");
  await choose("TCP port", "443");
  await choose("TCP port", "8080");
  await see("Blocked");
  await choose("Traffic source", "Private client");
  await see("Allowed");
  await choose("Traffic destination", "Database");
  await see("Blocked");
  await choose("Traffic source", "Application identity");
  await see("Allowed");
  await click("Recovery");
  await click("Request recovery drill");
  await click("Decline");
  await click("Budgets");
  await page.getByLabel("Monthly limit in USD").fill("10000");
  await click("Save budget");
  await see("Over budget");
  await click("Monitoring");
  await page
    .getByRole("button", { name: "Acknowledge", exact: true })
    .first()
    .click();
  await see("Acknowledged");
  await click("Review access");
  await page.getByRole("button", { name: /Review public access/ }).click();
  await click("Request approval");
  await click("Approve simulation");
  await click("Monitoring");
  await see("Open alerts · 1");
  await click("Team");
  await choose("Team member", "David");
  await choose("New role", "Security Analyst");
  await click("Apply demo role");
  await see("David is now a Security Analyst");
  await choose("Organization", "Orbit Labs");
  await click("Approvals");
  await see("0 pending");
  await click("Deployments");
  assert.ok(await button("Viewer access").isDisabled());
  await choose("Organization", "Acme Tech");
  await click("Approvals");
  await page
    .getByText(/#\d+ · checkout-api/)
    .locator("../..")
    .getByRole("button", { name: "Roll back" })
    .click();
  await click("Resources");
  assert.equal(
    await page.getByText("checkout-api", { exact: true }).count(),
    0,
  );
  await click("Overview");
  await page.setViewportSize({ width: 375, height: 812 });
  await see("Cloud overview");
  await choose("Cloud provider", "Azure");
  const period = page.getByRole("combobox", { name: "Period" });
  await period.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await see("Last 7 days");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await click("Menu");
  await click("Assistant");
  await click("Check my budget");
  await see("The monthly limit is $10,000");
  assert.equal(calls.length, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Demo assistant, savings, deployment, recovery, budget, rollback, viewer isolation and mobile navigation passed",
  );
} finally {
  await browser.close();
}
