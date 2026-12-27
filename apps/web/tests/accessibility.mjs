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
  await p.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const issues = [];
  async function audit(name) {
    await p.waitForTimeout(320);
    const violations = await p.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes.length,
        v.nodes
          .slice(0, 3)
          .map((n) => [n.html.slice(-130), n.failureSummary.slice(0, 155)]),
      ]),
    );
    if (violations.length) {
      console.log(name, JSON.stringify(violations));
      issues.push(name);
    }
  }
  await audit("Overview");
  await p.getByRole("link", { name: "Skip to workspace" }).press("Enter");
  assert.equal(
    await p.evaluate(() => document.activeElement.id),
    "demo-heading-main",
  );
  await p.keyboard.press("Control+k");
  await p.getByLabel("Find a page or resource").fill("Resources");
  await p.getByRole("status").filter({ hasText: "Resources, 1 of" }).waitFor();
  await p.keyboard.press("Escape");
  for (const name of ["Resources", "Monitoring", "All services"]) {
    await click(name);
    await audit(name);
  }
  await click("Operations center");
  await audit("Dialog");
  await p.keyboard.press("Escape");
  await click("Overview");
  await click("Customize workspace");
  await p.getByRole("switch", { name: "Dark theme" }).click();
  await p.keyboard.press("Escape");
  await audit("Dark");
  await p.setViewportSize({ width: 375, height: 812 });
  const menu = p.getByRole("button", { name: "Menu", exact: true });
  await menu.press("Enter");
  await audit("Mobile navigation");
  const dialog = p.getByRole("dialog", { name: "Workspace navigation" });
  for (let i = 0; i < 24; i++) {
    await p.keyboard.press("Tab");
    assert.ok(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
      "Focus escaped the mobile navigation",
    );
  }
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await p.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "Menu",
    null,
    { timeout: 3000 },
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(issues, []);
  console.log("Accessibility checks passed");
} finally {
  await browser.close();
}
