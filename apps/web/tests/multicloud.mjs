import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const creds = Object.fromEntries(
  readFileSync("../../.env.sandbox", "utf8")
    .trim()
    .split(/\r?\n/)
    .map((s) => s.split("=")),
);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(25000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto("http://localhost:3000");
  await page.getByPlaceholder("Work email").fill(creds.EMAIL);
  await page
    .getByPlaceholder("Password", { exact: false })
    .fill(creds.PASSWORD);
  await click("Sign in");
  await page.getByText("Development · Mock data").waitFor();
  await click("Cloud accounts");
  for (const provider of ["aws", "azure", "gcp"])
    await page
      .locator("h2")
      .filter({ hasText: provider + "-dev-sandbox" })
      .first()
      .waitFor();
  assert.equal(await page.getByPlaceholder("Tenant ID").count(), 0);
  await click("Resources");
  await page.locator("tbody tr").first().waitFor();
  assert.equal(await page.locator("tbody tr").count(), 39);
  await page.getByLabel("Category", { exact: true }).selectOption("Compute");
  await page.waitForFunction(
    () => document.querySelectorAll("tbody tr").length === 18,
  );
  await page.getByLabel("Provider", { exact: true }).selectOption("GCP");
  await page.waitForFunction(
    () => document.querySelectorAll("tbody tr").length === 6,
  );
  await click("Cost analysis");
  await page.getByText("Provider comparison", { exact: true }).waitFor();
  const toNumber = (s) => Number(s.replace(/[$,]/g, ""));
  const totals = (await page.locator(".compare strong").allTextContents()).map(
    toNumber,
  );
  assert.equal(totals.length, 3);
  assert.ok(totals.every((n) => n > 0));
  const total = toNumber(
    await page.locator(".finance .panel > strong").first().textContent(),
  );
  assert.ok(Math.abs(totals.reduce((a, b) => a + b, 0) - total) < 0.01);
  await page.getByLabel("Provider", { exact: true }).selectOption("Azure");
  assert.equal(
    toNumber(
      await page.locator(".finance .panel > strong").first().textContent(),
    ),
    totals[1],
  );
  await page.getByLabel("Provider", { exact: true }).selectOption("");
  await page.screenshot({ path: "../../target/dev-comparison.png" });
  await click("AI assistant");
  await click("Summarize cloud inventory");
  await page
    .getByText("I found 39 resources", { exact: false })
    .last()
    .waitFor();
  await click("FinOps agent");
  await click("Compare cloud costs over 30 days");
  await page
    .getByText("Spend across all providers was $" + total.toFixed(2), {
      exact: false,
    })
    .last()
    .waitFor();
  await page.screenshot({ path: "../../target/agent-finops.png" });
  await click("Sign out");
  console.log(
    "Three mock providers, inventory filters, comparison and totals passed",
  );
} finally {
  await browser.close();
}
