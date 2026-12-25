"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
type Entry = {
  id: string;
  name: string;
  state: string;
  region: string;
  service: string;
  control_id?: string;
  native_id?: string;
  drift?: string;
  observed_kind?: string;
  observed_state?: string;
  kind: string;
  adopted_by?: string;
  imported?: { name: string; kind: string; state: string; service: string };
};
type Props = {
  base: string;
  account: string;
  revision: number;
  admin: boolean;
  operate: boolean;
  request: (path: string, method: string, body: unknown) => void;
};
export default function Imports({
  base,
  account,
  revision,
  admin,
  operate,
  request,
}: Props) {
  const [mode, toggle] = useState(false),
    [query, type] = useState(""),
    [offset, move] = useState(0),
    [page, set] = useState<{ items: Entry[]; more: boolean }>(),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false),
    [update, bump] = useState(0);
  const url = base + "/cloud-accounts/" + account + "/imports";
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<{ items: Entry[]; more: boolean }>(
        (mode ? url + "?" : base + "/resources?id=" + account + "&") +
          "offset=" +
          offset +
          "&q=" +
          encodeURIComponent(query),
      )
        .then((p) => {
          if (active) set(p);
        })
        .catch((e) => {
          if (active) tell(e.message);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [base, account, mode, query, offset, url, revision, update]);
  async function change(row?: Entry) {
    wait(true);
    try {
      if (row?.drift) {
        await api(base + "/imports/" + row.id, "PATCH", {
          name: row.name,
          kind: row.observed_kind,
          state: row.observed_state,
        });
        tell("Accepted the current inventory snapshot.");
      } else {
        const result = await api<{ imported: number }>(
          url,
          "POST",
          row
            ? {
                all: false,
                resource_id: row.id,
                service: row.service,
                region: row.region,
              }
            : { all: true },
        );
        tell(
          "Imported " +
            result.imported +
            " resources. No provider changes were made.",
        );
      }
      bump((n) => n + 1);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Card className="gap-4 border p-5 text-sm shadow-xs ring-0">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">
          Existing infrastructure
        </h2>
        {["Discovered", "Imported"].map((label, i) => (
          <Button
            key={label}
            variant={mode === !!i ? "default" : "outline"}
            onClick={() => {
              toggle(!!i);
              move(0);
              type("");
              set(undefined);
              tell("");
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <p>
        Import records ownership and tracks changes. Only eligible VMs support
        approved power operations. All other imported resources are
        observation-only.
      </p>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-44 flex-1"
          aria-label="Search inventory"
          placeholder="Search by name or native ID"
          value={query}
          onChange={(e) => {
            type(e.target.value);
            move(0);
            set(undefined);
          }}
        />
        {!mode && admin && !query && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void change()}
          >
            Import next 500 in account
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {!page ? (
        <p>Loading inventory…</p>
      ) : !page.items.length ? (
        <p>No matching resources.</p>
      ) : (
        <div className="max-h-96 overflow-auto">
          {page.items.map((r) => (
            <div
              key={[r.id, r.service, r.region].join("/")}
              className="flex flex-wrap items-center gap-3 border-t py-3"
            >
              <div className="min-w-48 flex-1 break-all">
                <strong>{r.name || r.imported?.name || r.id}</strong> ·{" "}
                {r.service || r.imported?.service} · {r.region} · {r.state}
                <p className="text-xs text-slate-500">{r.native_id || r.id}</p>
                {r.drift && (
                  <details>
                    <summary
                      className={
                        r.drift === "matched"
                          ? "text-emerald-700"
                          : "text-amber-800"
                      }
                    >
                      {r.drift}
                    </summary>
                    Imported by {r.adopted_by}
                    <p>
                      Baseline · {r.imported?.name} · {r.imported?.kind} ·{" "}
                      {r.imported?.state}
                    </p>
                    <p>
                      Latest · {r.name} · {r.observed_kind} · {r.observed_state}
                    </p>
                  </details>
                )}
              </div>
              {!mode &&
                (r.control_id ? (
                  <span>Tracked</span>
                ) : (
                  admin && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void change(r)}
                    >
                      Import
                    </Button>
                  )
                ))}
              {mode && admin && r.drift === "changed" && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void change(r)}
                >
                  Accept observed state
                </Button>
              )}
              {mode &&
                operate &&
                r.drift === "matched" &&
                r.kind === "vm" &&
                ["running", "stopped"].includes(r.state) && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      request("/resources/" + r.id + "/actions", "POST", {
                        action: r.state === "running" ? "stop" : "start",
                      })
                    }
                  >
                    Request {r.state === "running" ? "stop" : "start"}
                  </Button>
                )}
              {mode && admin && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Release local tracking? This leaves the cloud resource intact.",
                      )
                    )
                      return;
                    wait(true);
                    try {
                      await api(base + "/imports/" + r.id, "DELETE");
                      tell("Released local tracking.");
                      bump((n) => n + 1);
                    } catch (e) {
                      tell((e as Error).message);
                    } finally {
                      wait(false);
                    }
                  }}
                >
                  Release tracking
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          disabled={!offset}
          onClick={() => {
            move(offset - 50);
            set(undefined);
          }}
        >
          Previous
        </Button>
        Page {offset / 50 + 1}
        <Button
          variant="outline"
          disabled={!page?.more}
          onClick={() => {
            move(offset + 50);
            set(undefined);
          }}
        >
          Next
        </Button>
      </div>
    </Card>
  );
}
