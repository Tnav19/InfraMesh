import initSqlJs from "sql.js";
import { store } from "./vaultStore";

const database = initSqlJs({
  locateFile: () => new URL("sql.js/dist/sql-wasm.wasm", import.meta.url).href,
}).then(async (SQL) => {
  const saved = await store<Uint8Array>("sqlite").catch(() => undefined);
  if (saved?.length) return new SQL.Database(saved);
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT); INSERT INTO customers VALUES(1,'Ada'),(2,'Sam'); CREATE TABLE orders(id INTEGER PRIMARY KEY, customer_id INTEGER, total REAL); INSERT INTO orders VALUES(1001,1,75),(1002,2,120),(1003,1,49); PRAGMA max_page_count=1024;",
  );
  return db;
});
self.onmessage = async ({ data }: { data: string | { save: boolean } }) => {
  try {
    const db = await database;
    if (typeof data !== "string") {
      await store("sqlite", data.save ? db.export() : new Uint8Array());
      self.postMessage({
        text: data.save ? "Saved local checkpoint" : "Checkpoint removed",
        reset: !data.save,
      });
      return;
    }
    const start = performance.now();
    const output: string[] = [];
    let remaining = 100;
    for (const stmt of db.iterateStatements(data)) {
      const fields = stmt.getColumnNames();
      if (fields.length) output.push(fields.join(" | "));
      while (stmt.step()) {
        if (!remaining--) throw Error("Result exceeds 100 rows. Use LIMIT.");
        output.push(
          stmt
            .get()
            .map((value) =>
              value === null ? "NULL" : String(value).slice(0, 160),
            )
            .join(" | "),
        );
      }
      if (!fields.length) output.push("Statement completed");
    }
    self.postMessage({
      text:
        output.join("\n") +
        "\n" +
        (performance.now() - start).toFixed(2) +
        " ms",
    });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
