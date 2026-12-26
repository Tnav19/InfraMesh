import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { download, Pick } from "./Plans";
import { Box, Row, Grid, useBench, type Props } from "./bench";
import { loadVault, saveVault, fingerprint, type Stored } from "./vaultStore";

function Preview({ item }: { item: Stored }) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(item.file);
    const timer = window.setTimeout(() => set(u), 0);
    return () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(u);
    };
  }, [item]);
  if (!url) return null;
  if (item.file.type === "application/pdf")
    return (
      <iframe
        title="PDF preview"
        sandbox=""
        className="h-64 w-full"
        src={url}
      />
    );
  if (/^image\/(png|jpeg|gif|webp)$/.test(item.file.type))
    return (
      <div
        role="img"
        aria-label={item.name}
        className="h-48 bg-contain bg-center bg-no-repeat"
        style={{ backgroundImage: "url(" + url + ")" }}
      />
    );
  return null;
}
export function Vault({ lab }: Props) {
  return lab.viewer ? (
    <p>Read only · No saved vault files in this organization.</p>
  ) : (
    <OwnerVault lab={lab} />
  );
}
function OwnerVault({ lab }: Props) {
  const b = useBench(lab, "Vault");
  const [items, set] = useState<Stored[]>([]),
    [selection, pick] = useState(""),
    [file, choose] = useState<File>(),
    [progress, step] = useState(0),
    [busy, wait] = useState(false),
    [loaded, ready] = useState(false),
    [fail, toggle] = useState(false);
  const [link, issue] = useState<{ id: string; until: number; name: string }>();
  useEffect(() => {
    let mounted = true;
    loadVault()
      .then((rows) => {
        if (mounted) {
          set(rows || []);
          ready(true);
        }
      })
      .catch(() => ready(false));
    return () => {
      mounted = false;
    };
  }, []);
  const item = items.find((x) => x.name === selection) || items[0];
  async function commit(rows: Stored[], msg: string) {
    if (lab.viewer || !loaded) return;
    if (
      rows.reduce((sum, r) => sum + r.file.size, 0) > 20 * 1024 * 1024 ||
      rows.length > 50
    ) {
      b.report("Vault limit · 20 MB or 50 objects");
      return;
    }
    wait(true);
    try {
      await saveVault(rows);
      set(rows);
      b.save(msg);
    } catch {
      b.report("Browser storage unavailable");
    } finally {
      wait(false);
    }
  }
  async function upload() {
    if (!file || file.size > 5 * 1024 * 1024 || !file.size)
      return b.report("Choose a nonempty sample under 5 MB.");
    const name =
      b.get("Folder", "orders").replace(/[^a-z0-9_-]/gi, "") + "/" + file.name;
    if (items.some((x) => x.name === name))
      return b.report("Choose a different folder or filename.");
    wait(true);
    step(0);
    try {
      const chunks: Blob[] = [];
      for (let i = 0; i < file.size; i += 262144) {
        await new Promise((r) => setTimeout(r, 50));
        if (fail) {
          toggle(false);
          return b.report("Part failed. Retry the upload.");
        }
        chunks.push(file.slice(i, i + 262144));
        step(Math.min(100, Math.ceil(((i + 262144) * 100) / file.size)));
      }
      const blob = new Blob(chunks, { type: file.type });
      await commit(
        [
          ...items,
          {
            name,
            file: blob,
            created: new Date().getTime(),
            hash: await fingerprint(blob),
            tier: "Hot",
            hold: false,
            kind: b.get("Storage kind", "File"),
          },
        ],
        "Stored " + name,
      );
      pick(name);
    } catch {
      b.report("Unable to verify sample");
    } finally {
      wait(false);
    }
  }
  async function copy(path: string) {
    if (!item || (await fingerprint(item.file)) !== item.hash)
      return b.report("Integrity check failed");
    const name = path + "/" + item.name.split("/").at(-1);
    if (items.some((x) => x.name === name))
      return b.report("Destination exists. Use another target.");
    const start = new Date().getTime();
    pick(name);
    const dest = {
      ...item,
      name,
      created: new Date().getTime(),
      hold: path === "immutable",
      file: item.file.slice(0, item.file.size, item.file.type),
    };
    if ((await fingerprint(dest.file)) !== item.hash)
      return b.report("Copy failed");
    await commit(
      [...items, dest],
      "Verified " +
        name +
        " · " +
        Math.ceil(new Date().getTime() - start) +
        " ms copy · source age " +
        Math.ceil((new Date().getTime() - item.created) / 1000) +
        "s",
    );
  }
  const locked = item?.name.startsWith("immutable/");
  const update = (patch: Partial<Stored>) =>
    commit(
      items.map((x) => (x === item ? { ...x, ...patch } : x)),
      "Policy applied",
    );
  return (
    <>
      <Box title="Persistent vault · IndexedDB">
        <p>
          Sample files only. Local to this browser, cleared by Reset demo.
          Holds, tiers and replicas are simulations. Vault writes use AES-GCM.
          The same browser stores the practice key. Never upload sensitive
          files.
        </p>
        <Grid>
          {b.field("Folder", "orders")}
          {b.pick("Storage kind", ["File", "Block"])}
        </Grid>
        <Input
          aria-label="Vault file"
          type="file"
          onChange={(e) => choose(e.target.files?.[0])}
        />
        <Row>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => toggle(!fail)}
          >
            {fail ? "Failure armed" : "Fail next part"}
          </Button>
          {b.action("Upload parts", upload, !loaded || busy || !file)}
          <progress aria-label="Upload progress" max={100} value={progress} />
        </Row>
        {["File", "Block"].map((k) => (
          <span key={k}>
            {k} ·{" "}
            {items
              .filter((x) => x.kind === k)
              .reduce((n, x) => n + x.file.size, 0)}{" "}
            bytes
          </span>
        ))}
        {Array.from(new Set(items.map((x) => x.name.split("/")[0]))).map(
          (dir) => (
            <details key={dir}>
              <summary className="cursor-pointer">{dir}/</summary>
              {items
                .filter((x) => x.name.startsWith(dir + "/"))
                .map((x) => (
                  <Button
                    key={x.name}
                    variant="ghost"
                    onClick={() => pick(x.name)}
                  >
                    {x.name.slice(dir.length + 1)}
                  </Button>
                ))}
            </details>
          ),
        )}
        {b.feedback}
      </Box>
      {item && (
        <Box
          title={
            item.name +
            " · " +
            item.tier +
            " · " +
            (item.hold ? "Held" : "Unlocked")
          }
        >
          <Preview key={item.name} item={item} />
          <Row>
            {b.action(
              "Change tier",
              () => update({ tier: item.tier === "Hot" ? "Archive" : "Hot" }),
              busy || locked,
            )}
            {b.action(
              item.hold ? "Release hold" : "Legal hold",
              () => update({ hold: !item.hold }),
              locked || busy,
            )}
            {b.action(
              "Expire object",
              () =>
                commit(
                  items.filter((x) => x !== item),
                  "Expired " + item.name,
                ),
              busy || item.hold,
            )}
            {b.action("Lock backup", () => copy("immutable"), busy || locked)}
            {b.action("Restore copy", () => copy("restored"), !locked || busy)}
          </Row>
          <Pick
            name="Replica destination"
            value={b.get("target", "AWS")}
            options={["AWS", "Azure", "GCP"]}
            change={(v) => b.set("target", v)}
          />
          <Row>
            {b.action(
              "Replicate and verify",
              () => copy(b.get("target", "AWS")),
              busy,
            )}
            {b.action("Create 60s local link", () =>
              issue({
                id: crypto.randomUUID(),
                until: new Date().getTime() + 60000,
                name: item.name,
              }),
            )}
            {link && link.name === item.name && (
              <Button
                variant="outline"
                onClick={() =>
                  new Date().getTime() < link.until
                    ? download(item.name, item.file)
                    : b.report("Link expired")
                }
              >
                Download · {link.id.slice(0, 8)}
              </Button>
            )}
          </Row>
        </Box>
      )}
    </>
  );
}
