import { expect, test } from "bun:test";
import {
  transition,
  template,
  monthly,
  assetKey,
} from "../src/features/demo/lifecycle";
const initial = template(["AWS", "sample", "EC2", "team"], "us-east-1");
const apply = (state, type, input = {}) =>
  transition(state, { type, ...input }, "2026-01-01");
test("stopped resize, checkpoint, rollback and exact restore", () => {
  expect(() => apply(initial, "Configure", { patch: { units: 8 } })).toThrow();
  const stopped = apply(initial, "Stop");
  const snap = apply(stopped, "Snapshot");
  const larger = apply(snap, "Configure", { patch: { units: 8 } });
  expect(() => apply(apply(larger, "Start"), "Rollback")).toThrow();
  expect(() =>
    apply(apply(larger, "Start"), "Restore", { index: 0 }),
  ).toThrow();
  expect(monthly(apply(larger, "Start"))).toBe(monthly(initial) * 4);
  expect(apply(larger, "Rollback").config.units).toBe(2);
  expect(apply(larger, "Restore", { index: 0 }).config.units).toBe(2);
  expect(() => apply(larger, "Restore", { index: 99 })).toThrow();
  expect(initial.events.length).toBe(1);
});
test("protected and running resources resist deletion, archived resources can only recover", () => {
  expect(() => apply(initial, "Delete")).toThrow();
  const stopped = apply(initial, "Stop");
  expect(() =>
    apply(
      apply(stopped, "Configure", { patch: { protected: true } }),
      "Delete",
    ),
  ).toThrow();
  const gone = apply(stopped, "Delete");
  for (const action of ["Start", "Delete", "Rollback", "Snapshot", "Restart"])
    expect(() => apply(gone, action)).toThrow();
  expect(apply(gone, "Recover").state).toBe("Stopped");
});
test("limits, purging and resource keys", () => {
  let state = apply(initial, "Configure", { patch: { retention: 7 } });
  for (let i = 0; i < 10; i++) state = apply(state, "Snapshot");
  expect(state.points.length).toBe(7);
  expect(apply(state, "Expire", { index: 2 }).points.length).toBe(6);
  expect(() =>
    apply(state, "Configure", { patch: { replicas: 21 } }),
  ).toThrow();
  expect(assetKey(["AWS", "a", "VM"])).not.toBe(assetKey(["Azure", "a", "VM"]));
});
