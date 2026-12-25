import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  headless: true,
});
try {
  const context = await browser.newContext();
  // Keep test writes away from the development API even when sharing the Next.js UI.
  await context.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/operations/stream")) return route.abort();
    const response = await route.fetch({
      url: "http://127.0.0.1:58081" + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const email = randomUUID() + "@example.com",
    password = randomUUID();
  await page.goto("http://localhost:3000", { waitUntil: "domcontentloaded" });
  await page.getByText("New to InfraMesh?", { exact: false }).click();
  await page.getByPlaceholder("Full name").fill("UI test");
  async function credentials(tab) {
    await tab.getByPlaceholder("Work email").fill(email);
    await tab.getByPlaceholder("Password", { exact: false }).fill(password);
  }
  await credentials(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByText("Check your email", { exact: false }).waitFor();
  const mail = "http://127.0.0.1:58025/api/v1/";
  let link;
  for (let i = 0; i < 20 && !link; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const m = (await (await fetch(mail + "messages")).json()).messages.find(
      (m) => m.To[0].Address === email,
    );
    if (m)
      link = (await (await fetch(mail + "message/" + m.ID)).json()).Text.match(
        /http[^\s]+#verify=[a-f0-9]+/,
      )[0];
  }
  if (!link) throw Error("Verification email missing");
  const tab = await context.newPage();
  tab.setDefaultTimeout(60000);
  await tab.goto(link, { waitUntil: "domcontentloaded" });
  const click = (name) =>
    tab.getByRole("button", { name, exact: true }).click();
  await click("Verify email");
  await credentials(tab);
  await click("Sign in");
  await tab.getByPlaceholder("Organization name").fill("Browser test");
  await click("Create organization");
  await click("View projects");
  await tab.getByPlaceholder("Project name").fill("First deployment");
  await click("Create");
  await tab.getByText("Project saved").waitFor();
  await tab.reload();
  await tab.getByText("First deployment").waitFor();
  if (process.env.TEST_AWS === "1") {
    await click("Control plane");
    await click("Application events");
    await tab.getByText("No application events received.").waitFor();
    await click("Reseller billing");
    await tab.getByRole("button", {name:"Draft statement"}).waitFor();
    await click("Recovery and IAM");
    await tab.getByText("Sandbox simulation uses", {exact:false}).or(tab.getByText("Requires a configured service executor",{exact:false})).waitFor();
    await click("Client portfolio");
    await click("Refresh client portfolio");
    await tab.getByRole("button",{name:"Open client"}).first().waitFor();
    await click("Monitoring");
    await tab.getByText("Add a connection in Cloud accounts to begin.").waitFor();
    await click("Cloud accounts");
    const marker = "UI-" + randomUUID();
    await tab.getByPlaceholder("Account name").fill(marker);
    await tab
      .getByLabel("Role ARN")
      .fill("arn:aws:iam::123456789012:role/Test");
    await click("Generate external ID");
    const href = await tab
      .getByText("Download CloudFormation template")
      .getAttribute("href");
    const policy = JSON.parse(decodeURIComponent(href.split(",")[1])).Resources
      .ReadOnlyRole.Properties;
    assert.equal(
      policy.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals[
        "sts:ExternalId"
      ],
      await tab.locator(".aws details code").textContent(),
    );
    execFileSync(
      "docker",
      [
        "compose",
        "-f",
        "compose.test.yaml",
        "run",
        "--rm",
        "--no-deps",
        "worker",
        "python",
        "-c",
        `
import sys,os,psycopg
from test_sync import run,dict_row
with psycopg.connect(os.environ["DATABASE_URL"],row_factory=dict_row) as db:
    job=db.execute("UPDATE cloud_connections SET lease=gen_random_uuid() WHERE name=%s AND account='123456789012' AND status='pending' RETURNING *",(sys.argv[1],)).fetchone()
    run(db,job)
`,
        marker,
      ],
      { cwd: "../.." },
    );
    await click("Resources");
    await tab.getByText("t3.small", { exact: true }).waitFor();
    await tab.getByText("test-bucket").waitFor();
    await tab.getByText("db.t3.small").waitFor();
    await click("Control plane");
    await tab.getByText("Existing infrastructure", { exact: true }).waitFor();
    await tab.getByLabel("Resource type").selectOption("container");
    await tab.getByPlaceholder("registry.example/team/app@sha256:…").waitFor();
    await tab.locator('input[name="network"]').fill("73");
    await tab.getByText("Subnets 10.73.1.0/24 and 10.73.2.0/24").waitFor();
    await tab.getByRole("button", { name: "Import", exact: true }).first().waitFor();
    await click("Imported");
    await tab.getByText("No matching resources.", { exact: true }).waitFor();
    await click("AI assistant");
    await click("Summarize cloud inventory");
    await tab.getByText("I found 11 resources", { exact: false }).waitFor();
    await click("FinOps agent");
    await click("Compare cloud costs over 30 days");
    await tab
      .getByText("Spend across all providers was $42.25", { exact: false })
      .waitFor();
    await click("Propose a budget");
    await click("Prepare request");
    await tab.getByLabel("USD per month").fill("250");
    await tab
      .getByPlaceholder("Why is this change needed?")
      .fill("Test the approval flow");
    await click("Submit for approval");
    await tab
      .getByText("Waiting for a different administrator", { exact: false })
      .waitFor();
    assert.equal(
      await tab.getByRole("button", { name: "Approve", exact: true }).count(),
      0,
    );
    await tab.getByPlaceholder("Decision reason").fill("No longer needed");
    await click("Cancel request");
    await tab
      .locator('.review [data-slot="badge"]')
      .filter({ hasText: "cancelled" })
      .waitFor();
    await click("Audit log");
    await tab.getByRole("cell", { name: "cancelled" }).waitFor();
    console.log(
      "Assistant, FinOps, private budget proposal, cancellation and audit UI passed",
    );
    await click("Cost analysis");
    await tab
      .locator(".finance .panel > strong")
      .filter({ hasText: "$42.25" })
      .waitFor();
    await click("Resource review");
    await tab.getByText("3 candidates for review").waitFor();
    await click("Allocation");
    const allocation = tab.getByLabel("Default for " + marker);
    await allocation.selectOption({ label: "First deployment" });
    await tab.waitForFunction(() =>
      Boolean(document.querySelector(".finance select")?.value),
    );
    await click("Budgets");
    await tab
      .getByLabel("Budget scope")
      .selectOption({ label: "First deployment" });
    await tab.getByPlaceholder("Limit in USD").fill("50");
    await click("Save budget");
    await tab.getByText("Alert at 80%", { exact: false }).waitFor();
    await click("Reports");
    await click("Subscribe");
    await tab
      .getByRole("button", { name: "Unsubscribe", exact: true })
      .waitFor();
    const expected = ["InfraMesh weekly cloud report"];
    if (new Date().getUTCDate() > 1)
      expected.push("InfraMesh cloud budget alert");
    for (let i = 0; i < 85; i++) {
      const messages = (
        await (await fetch(mail + "messages")).json()
      ).messages.filter((m) => m.To[0].Address === email);
      if (expected.every((s) => messages.some((m) => m.Subject === s))) break;
      if (i === 84)
        throw Error(
          "Missing scheduled mail: " + messages.map((m) => m.Subject).join(","),
        );
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    console.log(
      "Resource review, allocation, budgets and scheduled mail passed",
    );
    console.log(
      "AWS onboarding, template, SDK fixtures, inventory and spend passed",
    );
  }
  await click("Organization");
  tab.once("dialog", (d) => d.accept("Browser test"));
  await click("Delete organization");
  await tab.getByPlaceholder("Organization name").waitFor();
  await click("Account security");
  await tab.getByText("This device",{exact:true}).waitFor();
  await tab.getByRole("button",{name:"Set up MFA"}).waitFor();
  await tab.getByText("Recent security activity").waitFor();
  await click("Sign out");
  await tab.getByText("Welcome back").waitFor();
  await click("Forgot password?");
  await tab.getByLabel("Recovery email").fill(email);
  await click("Send reset link");
  await tab.getByText("If your email is verified",{exact:false}).waitFor();
  console.log(
    "Browser signup, email verification, login, organization, project persistence and logout passed",
  );
} finally {
  await browser.close();
}
