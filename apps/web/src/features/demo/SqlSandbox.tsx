import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { input, panel } from "./Plans";
const example =
  "SELECT c.name, SUM(o.total) AS spend FROM customers c JOIN orders o ON c.id = o.customer_id GROUP BY c.name ORDER BY spend DESC;";
export function SqlSandbox() {
  const [sql, edit] = useState(example),
    [busy, wait] = useState(false),
    [text, show] = useState(""),
    [error, warn] = useState("");
  const worker = useRef<Worker | null>(null),
    timer = useRef<number>(0);
  useEffect(
    () => () => {
      worker.current?.terminate();
      window.clearTimeout(timer.current);
    },
    [],
  );
  function reset(reason: string) {
    worker.current?.terminate();
    worker.current = null;
    window.clearTimeout(timer.current);
    wait(false);
    show("");
    warn(reason);
  }
  function run(command: string | { save: boolean } = sql) {
    if (busy) return;
    if (!worker.current) {
      const db = new Worker(new URL("./sqlite.worker.ts", import.meta.url), {
        type: "module",
      });

      db.onmessage = (e) => {
        if (e.data.reset) {
          reset("");
          return;
        }
        window.clearTimeout(timer.current);
        wait(false);
        show(e.data.text || "");
        warn(e.data.error || "");
      };
      db.onerror = () => reset("Unable to load SQLite. Reset and retry.");
      worker.current = db;
    }
    wait(true);
    warn("");
    show("");
    timer.current = window.setTimeout(
      () => reset("Query timed out. The practice database was reset."),
      8000,
    );
    worker.current.postMessage(command);
  }
  return (
    <Card className={panel}>
      <h2 className="font-semibold">SQLite practice database</h2>
      <p className="text-sm text-muted-foreground">
        Independent in-memory database with customers and orders. Save a
        checkpoint before leaving to reopen your tables. Use a checkpoint only
        after committing transactions. Use sample values only. Results limited
        to 100 rows.
      </p>
      <div className="flex flex-wrap gap-2">
        {Object.entries({
          "Join and group": example,
          Transaction:
            "BEGIN; UPDATE orders SET total=200 WHERE id=1001; SELECT * FROM orders; ROLLBACK; SELECT * FROM orders;",
          "Index and plan":
            "CREATE INDEX IF NOT EXISTS customer_idx ON orders(customer_id); EXPLAIN QUERY PLAN SELECT * FROM orders WHERE customer_id=2;",
          "Browse schema": "SELECT name,sql FROM sqlite_schema;",
        }).map(([k, v]) => (
          <Button key={k} variant="outline" onClick={() => edit(v)}>
            {k}
          </Button>
        ))}
      </div>
      <textarea
        maxLength={6000}
        className={input}
        aria-label="Practice SQL"
        value={sql}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !sql.trim()} onClick={() => run()}>
          {busy ? "Running…" : "Execute SQLite"}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => run({ save: true })}
        >
          Save SQLite checkpoint
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => run({ save: false })}
        >
          Reset database
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {text && (
        <pre
          role="status"
          className="overflow-auto rounded-xl bg-muted p-4 text-sm"
        >
          {text}
        </pre>
      )}
    </Card>
  );
}
