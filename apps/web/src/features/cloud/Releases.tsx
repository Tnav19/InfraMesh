"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type Workload = {
  artifact: string;
  port: number;
  network: number;
  database: string;
  replicas: number;
  backup_days: number;
};
type Revision = {
  id: string;
  created_at: string;
  status: string;
  action: string;
  plan: { workload?: Workload };
  evidence?: { revision: number; count: number; verified: boolean };
};
export function deployment(kind: string) {
  return kind === "container" || kind === "function";
}
export function workload(v: Record<string, FormDataEntryValue>): Workload {
  return {
    artifact: String(v.artifact),
    port: Number(v.port),
    network: Number(v.network),
    database: String(v.database),
    replicas: Number(v.replicas),
    backup_days: Number(v.backup_days),
  };
}
export function WorkloadFields({
  base,
  initial,
  reserved = [],
}: {
  base?: number;
  initial?: Workload;
  reserved?: number[];
}) {
  const [range, setRange] = useState(() =>
    String(
      initial?.network ??
        Array.from({ length: 256 }, (_, i) => (i + 32) % 256).find(
          (n) => !reserved.includes(n),
        ) ??
        "",
    ),
  );
  const [port, setPort] = useState(String(initial?.port ?? 8080));
  const conflict = !initial && reserved.includes(Number(range));
  const [scale, setScale] = useState(initial?.replicas ?? 1),
    [db, setDb] = useState(initial?.database ?? "none");
  return (
    <fieldset className="col-span-full grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
      <legend className="px-2 font-semibold">Private deployment</legend>
      <label className="col-span-full">
        Artifact pinned by SHA-256
        <Input
          name="artifact"
          placeholder="registry.example/team/app@sha256:…"
          required
          maxLength={252}
          defaultValue={initial?.artifact}
        />
      </label>
      <label>
        Private network · 10.x.0.0/16
        <Input
          name="network"
          value={range}
          onChange={(e) => setRange(e.target.value)}
          aria-invalid={conflict}
          ref={(el) => {
            el?.setCustomValidity(
              conflict ? "This private range is already reserved." : "",
            );
          }}
          readOnly={!!initial}
          type="number"
          min={0}
          max={255}
          required
        />
      </label>
      <label>
        Internal port
        <Input
          type="number"
          name="port"
          min={1024}
          max={65535}
          value={port}
          onChange={(e) => setPort(e.target.value)}
          required
        />
      </label>
      <label>
        Maximum replicas
        <Input
          name="replicas"
          type="number"
          min={1}
          max={20}
          value={scale || ""}
          onChange={(e) => setScale(Number(e.target.value))}
          required
        />
      </label>
      <label>
        Database
        <select
          className="w-full rounded-md border p-2"
          name="database"
          value={db}
          onChange={(e) => setDb(e.target.value)}
        >
          {["none", "postgres"]
            .filter((k) => !initial || k === initial.database)
            .map((k) => (
              <option key={k}>{k}</option>
            ))}
        </select>
      </label>
      <label>
        Backup retention in days
        <Input
          type="number"
          name="backup_days"
          min={7}
          max={35}
          defaultValue={initial?.backup_days ?? 14}
          required
        />
      </label>
      <div
        className="col-span-full rounded-md bg-muted p-3 text-sm"
        aria-live="polite"
      >
        {conflict ? (
          <p role="alert">
            This network is already reserved on this connection.
          </p>
        ) : (
          range &&
          Number.isInteger(Number(range)) &&
          Number(range) >= 0 &&
          Number(range) <= 255 && (
            <>
              <strong>Private network · 10.{Number(range)}.0.0/16</strong>
              <p>
                Subnets 10.{Number(range)}.1.0/24 and 10.{Number(range)}.2.0/24
              </p>
              <p>Internal TCP port {port || "—"} · No public ingress</p>
              {db === "postgres" && <p>Private PostgreSQL · TCP 5432</p>}
            </>
          )
        )}
      </div>
      {base !== undefined && (
        <strong className="col-span-full">
          Estimated monthly cost $
          {((base * scale + (db === "postgres" ? 4500 : 0)) / 100).toFixed(2)}{" "}
          before usage
        </strong>
      )}
    </fieldset>
  );
}

export function Releases({
  base,
  id,
  change,
  request,
}: {
  base: string;
  id: string;
  change: boolean;
  request: (path: string, method: string, body?: unknown) => void;
}) {
  const [rows, set] = useState<Revision[]>(),
    [error, fail] = useState("");
  const path = "/resources/" + id;
  const applied =
    rows?.filter((r) => r.status === "succeeded" && r.plan.workload) ?? [];
  function propose(w: Workload) {
    request(path + "/actions", "POST", { action: "release", workload: w });
  }
  return (
    <div className="w-full space-y-3">
      <Button
        variant="outline"
        onClick={async () => {
          try {
            set(await api<Revision[]>(base + path + "/releases"));
            fail("");
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      >
        Load release history
      </Button>
      {error && <p role="alert">{error}</p>}
      {applied[0] && change && (
        <form
          key={applied[0].id}
          onSubmit={(e) => {
            e.preventDefault();
            propose(
              workload(Object.fromEntries(new FormData(e.currentTarget))),
            );
          }}
        >
          <WorkloadFields initial={applied[0].plan.workload} />
          <Button type="submit" className="mt-2">
            Request deployment update
          </Button>
        </form>
      )}
      {rows?.map((r) => (
        <div key={r.id} className="space-y-1 border-t pt-2">
          <strong>
            {r.action} · {r.status}
          </strong>{" "}
          · {new Date(r.created_at).toLocaleString()}
          {r.evidence && (
            <p>
              Checkpoint {r.evidence.revision} · {r.evidence.count} resources ·{" "}
              {r.evidence.verified ? "Verified" : "Unverified"}
            </p>
          )}
          {r.plan.workload && (
            <p className="break-all">
              {r.plan.workload.artifact} · {r.plan.workload.replicas} replicas
            </p>
          )}
          {change &&
            r.status === "succeeded" &&
            r.id !== applied[0]?.id &&
            r.plan.workload && (
              <Button
                variant="outline"
                onClick={() => propose(r.plan.workload!)}
              >
                Request rollback to this revision
              </Button>
            )}
        </div>
      ))}
    </div>
  );
}
