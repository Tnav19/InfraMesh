import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  for (const provider of ["AWS", "Azure"]) {
    const org = randomUUID();
    const state = org + "." + "a".repeat(64);
    const account = provider === "AWS" ? "123456789012" : randomUUID();
    const page = await browser.newPage();
    const calls = [];
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== "http://127.0.0.1:3000") return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (!url.pathname.startsWith("/api/v1/orgs/" + org + "/onboarding/"))
        return route.fulfill({ status: 401, json: {} });
      calls.push([url.pathname.split("/").at(-1), req.postDataJSON()]);
      return route.fulfill({
        json: {
          provider,
          ticket: "fixture",
          choices: [{ id: account, name: "Pilot" }],
        },
      });
    });
    const params = provider === "AWS" ? "account=" + account : "code=fixture";
    await page.goto(
      "http://127.0.0.1:3000/cloud-return#state=" + state + "&" + params,
      { timeout: 90000 },
    );
    await page.getByText(account, { exact: true }).waitFor();
    assert.equal(new URL(page.url()).hash, "");
    await page.getByRole("button", { name: "Add account" }).click();
    await page.waitForURL((url) => url.pathname === "/");
    assert.deepEqual(calls, [
      [
        "discover",
        {
          state,
          account: provider === "AWS" ? account : null,
          code: provider === "Azure" ? "fixture" : null,
        },
      ],
      [
        "finish",
        {
          ticket: "fixture",
          account,
          regions: provider === "AWS" ? ["us-east-1"] : [],
        },
      ],
    ]);
    console.log(provider, "callback passed");
    await page.close();
  }
} finally {
  await browser.close();
}
