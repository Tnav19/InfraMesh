import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Pick, panel, input, download, type StudioProps } from "./Plans";
import { clouds } from "./useLab";

export type ObjectFile = {
  name: string;
  file: Blob;
  version: number;
  bucket: string;
};
export function fixtures(): ObjectFile[] {
  return ["AWS / assets", "Azure / media", "Google Cloud / analytics"].map(
    (bucket) => ({
      bucket,
      name: "orders.csv",
      version: 1,
      file: new Blob(["id,total\\n1001,75\\n1002,120".replaceAll("\\n", "\n")]),
    }),
  );
}
function FilePreview({ item }: { item: ObjectFile }) {
  const [text, set] = useState("");
  useEffect(() => {
    let active = true;
    item.file
      .slice(0, 16384)
      .text()
      .then((value) => {
        if (active) set(value);
      });
    return () => {
      active = false;
    };
  }, [item]);
  return (
    <div className="w-full min-w-0 rounded-xl bg-muted p-3">
      <p>Text preview · First 16 KB</p>
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all">
        {text}
      </pre>
    </div>
  );
}
export function Storage({
  initialCloud = 0,
  lab,
  files,
  setFiles,
}: {
  initialCloud?: number;
  lab: StudioProps["lab"];
  files: ObjectFile[];
  setFiles: (f: ObjectFile[]) => void;
}) {
  const extra: string[] = JSON.parse(lab.settings.buckets || "[]");
  const buckets = [
    "AWS / assets",
    "Azure / media",
    "Google Cloud / analytics",
    ...extra,
  ];
  const [newName, rename] = useState(""),
    [preview, inspect] = useState<ObjectFile>(),
    [selected, mark] = useState<ObjectFile[]>([]);
  const [bucket, select] = useState(buckets[initialCloud]),
    [folder, setFolder] = useState(""),
    [query, search] = useState(""),
    [message, tell] = useState("");
  function add(file: Blob, name: string, moving?: ObjectFile) {
    if (lab.viewer) return;
    if (
      file.size > 5 * 1024 * 1024 ||
      files.reduce((n, x) => n + x.file.size, 0) + (moving ? 0 : file.size) >
        20 * 1024 * 1024
    ) {
      tell("Choose a file under 5 MB. This tab has a 20 MB limit.");
      return;
    }
    const version =
      Math.max(
        0,
        ...files
          .filter((x) => x.name === name && x.bucket === bucket)
          .map((x) => x.version),
      ) + 1;
    setFiles([
      { file, name, version, bucket },
      ...files.filter((x) => x !== moving),
    ]);
    tell(name + " · Version " + version + " stored in this tab.");
    search("");
  }
  const visible = files.filter(
    (x) =>
      x.bucket === bucket && x.name.toLowerCase().includes(query.toLowerCase()),
  );
  const chosen = visible.filter((x) => selected.includes(x));
  const [confirm, ask] = useState(false);
  const target = bucket.split(" / ")[0] + " / " + newName;
  return (
    <Card className={panel}>
      <Pick
        name="Bucket"
        value={bucket}
        options={buckets}
        change={(v) => {
          select(v);
          inspect(undefined);
          mark([]);
          setFolder("");
          tell("");
          search("");
        }}
      />
      {!lab.viewer && (
        <div className="flex flex-wrap gap-2">
          <Input
            className="max-w-xs"
            aria-label="New bucket name"
            placeholder="New bucket on selected provider"
            maxLength={48}
            value={newName}
            onChange={(e) => rename(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={
              !/^[a-z][a-z0-9-]{2,47}$/.test(newName) ||
              buckets.includes(target)
            }
            onClick={() => {
              lab.save(
                { buckets: JSON.stringify([...extra, target]) },
                "Created " + target,
              );
              select(target);
              rename("");
              search("");
              mark([]);
              inspect(undefined);
            }}
          >
            Create bucket
          </Button>
          {extra.includes(bucket) && (
            <Button
              variant="outline"
              disabled={files.some((x) => x.bucket === bucket)}
              onClick={() => {
                lab.save(
                  {
                    buckets: JSON.stringify(extra.filter((x) => x !== bucket)),
                  },
                  "Removed " + bucket,
                );
                select(buckets[0]);
              }}
            >
              Remove empty bucket
            </Button>
          )}
        </div>
      )}
      <Input
        aria-label="Destination folder"
        placeholder="Destination folder, e.g. archive"
        maxLength={40}
        value={folder}
        onChange={(e) =>
          setFolder(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ""))
        }
      />
      <label
        className="grid cursor-pointer justify-items-center gap-3 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-5 text-center text-sm"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files[0];
          if (file) add(file, file.name);
        }}
      >
        <b>Drop a sample file or choose one</b>Local memory only · 5 MB per file
        · Files clear on reload
        <input
          className="max-w-full text-xs"
          type="file"
          disabled={lab.viewer}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) add(file, file.name);
            e.target.value = "";
          }}
        />
      </label>
      <span role="status">{message}</span>
      <Input
        placeholder="Filter files"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {!lab.viewer && visible.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              mark(chosen.length === visible.length ? [] : visible)
            }
          >
            {chosen.length === visible.length
              ? "Clear selection"
              : "Select visible"}
          </Button>
          <Button
            variant="outline"
            disabled={!chosen.length}
            onClick={() => ask(true)}
          >
            Remove selected ({chosen.length})
          </Button>
          <Dialog open={confirm} onOpenChange={ask}>
            <DialogContent>
              <DialogTitle>Remove {chosen.length} versions?</DialogTitle>
              <DialogDescription>
                These files will be removed from this tab. Other versions remain
                available.
              </DialogDescription>
              <Button
                variant="destructive"
                onClick={() => {
                  setFiles(files.filter((x) => !chosen.includes(x)));
                  mark([]);
                  inspect(undefined);
                  ask(false);
                }}
              >
                Confirm removal
              </Button>
            </DialogContent>
          </Dialog>
        </div>
      )}
      {!visible.length && <p>No files in this view.</p>}
      {visible.map((x) => (
        <div
          key={x.name + "-" + x.version}
          className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm"
        >
          {!lab.viewer && (
            <Switch
              aria-label={"Select " + x.name + " v" + x.version}
              checked={selected.includes(x)}
              onCheckedChange={(v) =>
                mark(v ? [...selected, x] : selected.filter((f) => f !== x))
              }
            />
          )}
          <div className="mr-auto break-all">
            <b>{x.name}</b>
            <p>
              Version {x.version} · {x.file.size} bytes
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => inspect(preview === x ? undefined : x)}
          >
            {preview === x ? "Hide preview" : "Preview text"}
          </Button>
          {preview === x && <FilePreview item={x} />}
          <Button variant="outline" onClick={() => download(x.name, x.file)}>
            Download
          </Button>
          {!lab.viewer && (
            <>
              <Button
                variant="outline"
                onClick={() => add(x.file, "copy-" + x.name)}
              >
                Copy
              </Button>
              {files.some(
                (f) =>
                  f.bucket === bucket &&
                  f.name === x.name &&
                  f.version > x.version,
              ) && (
                <Button variant="outline" onClick={() => add(x.file, x.name)}>
                  Restore as latest
                </Button>
              )}
              <Button
                variant="outline"
                disabled={
                  (x.name.split("/").length > 1 ? x.name.split("/")[0] : "") ===
                  folder
                }
                onClick={() =>
                  add(
                    x.file,
                    (folder ? folder + "/" : "") + x.name.split("/").at(-1),
                    x,
                  )
                }
              >
                Move to {folder || "root"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setFiles(files.filter((f) => f !== x));
                  tell("Removed " + x.name + " version " + x.version);
                }}
              >
                Delete version
              </Button>
            </>
          )}
        </div>
      ))}
    </Card>
  );
}

const tables: Record<string, Record<string, string>[]> = {
  orders: [
    { id: "1001", region: "Mumbai", total: "75", status: "paid" },
    { id: "1002", region: "London", total: "120", status: "pending" },
    { id: "1003", region: "Mumbai", total: "49", status: "paid" },
  ],
  products: [
    { id: "1", name: "Basic", price: "25" },
    { id: "2", name: "Pro", price: "75" },
  ],
};
export function queryRows(sql: string, source = tables) {
  const match = sql
    .trim()
    .match(
      /^select\s+(\*|count\(\*\)|\w+(?:\s*,\s*\w+)*)\s+from\s+(\w+)(?:\s+where\s+(\w+)\s*=\s*'([^']*)')?(?:\s+limit\s+(\d+))?;?$/i,
    );
  if (!match)
    throw Error(
      "Use SELECT on orders or products. Only column lists, COUNT(*), equality filters and LIMIT are supported.",
    );
  const [, projection, table, filter, value, count] = match;
  if (!Object.hasOwn(source, table.toLowerCase()))
    throw Error("Unknown table. Choose a table above.");
  const rows = source[table.toLowerCase()];
  const names = Object.keys(rows[0]);
  const data = filter
    ? rows.filter((row) => row[filter.toLowerCase()] === value)
    : rows;
  const aggregate = projection.toLowerCase() === "count(*)";
  const fields =
    projection === "*" ? names : projection.toLowerCase().split(/\s*,\s*/);
  if (
    (filter && !names.includes(filter.toLowerCase())) ||
    (!aggregate && fields.some((f) => !names.includes(f)))
  )
    throw Error("Unknown column. Check the schema above.");
  return aggregate
    ? [["count"], [String(data.length)]]
    : [
        fields,
        ...data
          .slice(0, count === undefined ? 100 : +count)
          .map((row) => fields.map((k) => row[k])),
      ];
}
export function Database({ lab }: { lab: StudioProps["lab"] }) {
  const source: typeof tables = {
    ...tables,
    ...JSON.parse(lab.settings.tables || "{}"),
  };
  const [name, rename] = useState("customers"),
    [csv, change] = useState("id,name\n1,Ada\n2,Sam"),
    [elapsed, time] = useState("");
  function create() {
    const [headers, ...lines] = csv.trim().split(/\r?\n/);
    const fields = headers.split(",");
    const valid = (v: string) =>
      /^[a-z][a-z0-9_]{0,24}$/.test(v) && !Object.hasOwn(Object.prototype, v);
    if (
      !valid(name) ||
      Object.hasOwn(source, name) ||
      !fields.every(valid) ||
      new Set(fields).size !== fields.length ||
      !lines.length ||
      lines.length > 100 ||
      lines.some((line) => line.split(",").length !== fields.length)
    ) {
      fail(
        "Choose unique lowercase names and 1–100 rows with matching column counts.",
      );
      return;
    }
    const rows = lines.map((line) =>
      Object.fromEntries(line.split(",").map((v, i) => [fields[i], v])),
    );
    lab.save(
      {
        tables: JSON.stringify({
          ...JSON.parse(lab.settings.tables || "{}"),
          [name]: rows,
        }),
      },
      "Imported table " + name,
    );
    type("SELECT * FROM " + name + ";");
    fail("");
    show([fields, ...lines.map((line) => line.split(","))]);
    time("");
  }
  const [sql, type] = useState("SELECT * FROM orders;"),
    [data, show] = useState(() => queryRows(sql)),
    [error, fail] = useState("");
  return (
    <Card className={panel}>
      <strong>SQL editor · Sample store</strong>
      <p className="text-sm">
        Read-only local data. Choose a table to load a query.
      </p>
      {!lab.viewer && (
        <details>
          <summary className="cursor-pointer">Create sample table</summary>
          <div className="grid gap-2 py-3">
            <Input
              aria-label="Table name"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <p>
              Use simple comma-separated sample values without quoting. Saved in
              this browser.
            </p>
            <textarea
              aria-label="Table rows"
              className={input}
              maxLength={4096}
              value={csv}
              onChange={(e) => change(e.target.value)}
            />
            <Button onClick={create}>Import table</Button>
          </div>
        </details>
      )}
      {Object.entries(source).map(([name, rows]) => (
        <button
          className="cursor-pointer rounded-lg bg-slate-50 p-3 text-left text-sm hover:bg-indigo-50"
          key={name}
          onClick={() => type("SELECT * FROM " + name + ";")}
        >
          <b>{name}</b> · {Object.keys(rows[0]).join(", ")}
        </button>
      ))}
      <textarea
        aria-label="SQL query"
        value={sql}
        className={input}
        onChange={(e) => type(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            try {
              const start = performance.now();
              const result = queryRows(sql, source);
              show(result);
              time(
                result.length -
                  1 +
                  (result.length === 2 ? " row · " : " rows · ") +
                  (performance.now() - start).toFixed(2) +
                  " ms",
              );
              fail("");
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          Run query
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            type("SELECT id, total FROM orders WHERE status = 'paid' LIMIT 2;")
          }
        >
          Load paid orders example
        </Button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="overflow-auto">
          <p>{elapsed}</p>
          <table className="w-full text-left text-sm">
            <tbody>
              {data.map((row, i) => (
                <tr className="border-b border-border first:font-bold" key={i}>
                  {row.map((v, j) => (
                    <td className="p-3" key={j}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p role="status">{data.length - 1} rows returned</p>
        </div>
      )}
    </Card>
  );
}
export function Shell({ lab }: StudioProps) {
  const [directory, cd] = useState("/"),
    [cursor, seek] = useState(0);
  const manifest =
    lab.settings["runtime.Kubernetes"] &&
    JSON.parse(lab.settings["runtime.Kubernetes"]);
  const [history, write] = useState<string[]>([]),
    [cloud, pick] = useState(clouds[0]);
  const commands: Record<string, string> = {
    help: "whoami · pwd · cd logs · cd / · ls · status · kubectl get pods · logs · clear",
    pwd: directory,
    "cd logs": "/logs",
    "cd /": "/",
    whoami: lab.viewer ? "Orbit Labs / Viewer" : "Acme Tech / Owner",
    ls:
      directory === "/logs"
        ? "access.log · errors.log"
        : [
            "web-01",
            "orders-db",
            ...lab.applied
              .filter((c) => clouds[c.cloud] === cloud)
              .map((c) => c.name),
          ].join("\n"),
    status: "web-01 running · orders-db available",
    "kubectl get pods": manifest
      ? Array.from(
          { length: manifest.replicas },
          (_, i) =>
            manifest.namespace +
            "/api-" +
            lab.settings["runtime.Kubernetes.revision"] +
            "-" +
            (i + 1) +
            (i < Number(lab.settings.nodes || 2) * 3
              ? "   1/1   Running"
              : "   0/1   Pending"),
        ).join("\n") || "No pods"
      : "sample-api-1    1/1   Running\nsample-api-2    1/1   Running",
    logs: "[sample] GET /health 200 12ms\n[sample] GET /orders 503 1200ms",
  };
  return (
    <Card className={panel}>
      <Pick
        name="Terminal context"
        options={clouds}
        value={cloud}
        change={(v) => {
          pick(v);
          cd("/");
          seek(0);
          write([]);
        }}
      />
      <p className="text-sm">
        Read-only shell simulator. No SSH connection. Enter help for commands.
        Never enter credentials.
      </p>
      <pre className={input + " min-h-52 whitespace-pre-wrap break-all"}>
        {cloud} demo $ help{"\n"}
        {commands.help}
        {"\n"}
        {history.join("\n")}
      </pre>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const cmd = String(new FormData(e.currentTarget).get("cmd")).trim();
          if (cmd === "cd logs" || cmd === "cd /") cd(commands[cmd]);
          seek(0);
          write(
            cmd === "clear"
              ? []
              : [
                  ...history,
                  "$ " + cmd,
                  Object.hasOwn(commands, cmd)
                    ? commands[cmd]
                    : "Unknown demo command. Type help.",
                ].slice(-20),
          );
          e.currentTarget.reset();
        }}
      >
        <Input
          name="cmd"
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const commands = history.filter((v) => v.startsWith("$ "));
            const next = Math.max(
              0,
              Math.min(
                commands.length,
                cursor + (e.key === "ArrowUp" ? 1 : -1),
              ),
            );
            seek(next);
            e.currentTarget.value = next
              ? commands[commands.length - next].slice(2)
              : "";
          }}
          aria-label="Command"
          required
          maxLength={100}
          autoComplete="off"
          placeholder="kubectl get pods"
        />
        <Button type="submit">Run</Button>
      </form>
    </Card>
  );
}
