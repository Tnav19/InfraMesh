import { test, expect } from "bun:test";
import { verifyInventory } from "./authorized-inventory.mjs";

test("read-only acceptance requires fresh explicitly authorized scoped inventory", async () => {
  const expected = { AWS: "one", Azure: "two", GCP: "three" };
  const timestamp = new Date().toISOString();
  const accounts = Object.entries(expected).map(([provider, id]) => ({
    id,
    provider,
    account: id,
    count: 1,
    status: "ready",
    authenticated: true,
    authorized_at: timestamp,
    inventory_at: timestamp,
    costs_at: timestamp,
    mock: false,
  }));
  const read = async (path) => {
    if (path === "cloud-accounts") return accounts;
    const account = accounts.find((x) => path.includes("id=" + x.id + "&"));
    return { items: [{ ...account, connection: account.id }], more: false };
  };
  expect(await verifyInventory(read, expected)).toEqual({
    AWS: 1,
    Azure: 1,
    GCP: 1,
  });
  const pair = { AWS: "one", Azure: "two" };
  expect(await verifyInventory(read, pair, Date.now(), true)).toEqual({
    AWS: 1,
    Azure: 1,
  });
  await expect(verifyInventory(read, pair)).rejects.toThrow("GCP");
  accounts[0].mock = true;
  await expect(verifyInventory(read, pair, Date.now(), true)).rejects.toThrow("authorization");
  await expect(verifyInventory(read, expected)).rejects.toThrow(
    "authorization",
  );
  accounts[0].mock = false;
  accounts[0].inventory_at = "2000-01-01";
  await expect(verifyInventory(read, expected)).rejects.toThrow("stale");
});
