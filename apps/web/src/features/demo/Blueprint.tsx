import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pick, panel, input, download, type StudioProps } from "./Plans";
import { clouds } from "./useLab";

type Node = { name: string; parent: string; x: number; y: number };
const choices = [
  "Private network",
  "Load balancer",
  "Container service",
  "PostgreSQL",
  "Backup",
  "Cache",
];
const initial: Node[] = [
  { name: "Private network", parent: "", x: 50, y: 13 },
  { name: "Container service", parent: "Private network", x: 50, y: 48 },
  { name: "PostgreSQL", parent: "Container service", x: 50, y: 84 },
];
export function validateGraph(nodes: Node[]) {
  if (
    !nodes.some((n) => n.name === "Private network") ||
    !nodes.some((n) => n.name === "Container service")
  )
    return "Include a private network and a container service.";
  for (const node of nodes) {
    const seen = new Set<string>();
    let cur: Node | undefined = node;
    while (cur && cur.name !== "Private network") {
      if (seen.has(cur.name)) return "Circular dependency at " + cur.name;
      seen.add(cur.name);
      const parent: string = cur.parent;
      cur = nodes.find((n) => n.name === parent);
    }
    if (!cur) return node.name + " needs a path to the private network.";
    if (node.name === "Backup" && node.parent !== "PostgreSQL")
      return "Connect Backup to PostgreSQL.";
  }
  return "";
}
function doc(nodes: Node[], provider: string) {
  const key = (name: string) => name.toLowerCase().replaceAll(" ", "_");
  return {
    resource: {
      terraform_data: Object.fromEntries(
        nodes.map((n) => [
          key(n.name),
          {
            input: { provider, component: n.name },
            ...(n.parent
              ? { depends_on: ["terraform_data." + key(n.parent)] }
              : {}),
          },
        ]),
      ),
    },
  };
}
export function Canvas({ lab, go, title }: StudioProps) {
  const [nodes, set] = useState<Node[]>(() =>
      JSON.parse(lab.settings.diagram ?? JSON.stringify(initial)),
    ),
    [chosen, choose] = useState("Container service"),
    [provider, select] = useState(lab.settings.graphCloud ?? "AWS");
  const current = nodes.find((n) => n.name === chosen) ?? nodes[0];
  const error = validateGraph(nodes),
    configuration = doc(nodes, provider);
  function patch(name: string, p: Partial<Node>) {
    set(nodes.map((n) => (n.name === name ? { ...n, ...p } : n)));
  }
  function place(name: string, x: number, y: number) {
    if (!choices.includes(name)) return;
    choose(name);
    const pos = {
      x: Math.min(78, Math.max(22, x)),
      y: Math.min(92, Math.max(8, y)),
    };
    if (nodes.some((n) => n.name === name)) patch(name, pos);
    else
      set([
        ...nodes,
        {
          name,
          parent: name === "Backup" ? "PostgreSQL" : "Private network",
          ...pos,
        },
      ]);
  }
  const draft = {
    kind: "Provision" as const,
    cloud: clouds.indexOf(provider),
    name: "private-stack",
    service: title,
    cost: nodes.length * 18,
    detail: nodes
      .map((n) => n.name + (n.parent ? " via " + n.parent : ""))
      .join(" · "),
  };
  return (
    <Card className={panel}>
      <Pick
        name="Target cloud"
        value={provider}
        options={clouds}
        change={select}
      />
      <p className="text-sm">
        Drag components onto the canvas, or select a component and adjust its
        placement and upstream connection. Export uses local OpenTofu data
        resources.
      </p>
      <div className="flex flex-wrap gap-2">
        {choices.map((n, i) => (
          <Button
            variant="outline"
            key={n}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", n)}
            onClick={() =>
              nodes.some((v) => v.name === n)
                ? choose(n)
                : place(n, i % 2 ? 24 : 76, i * 11 + 20)
            }
          >
            {nodes.some((v) => v.name === n) ? "✓ " : "+ "}
            {n}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div
          role="group"
          aria-label="Topology canvas"
          className="relative min-h-96 overflow-hidden rounded-2xl border border-border bg-slate-50"
          style={{
            backgroundImage: "radial-gradient(#bfc7df 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            place(
              e.dataTransfer.getData("text/plain"),
              ((e.clientX - rect.left) / rect.width) * 100,
              ((e.clientY - rect.top) / rect.height) * 100,
            );
          }}
        >
          <svg className="absolute inset-0 size-full" aria-hidden="true">
            {nodes.map((n) => {
              const parent = nodes.find((v) => v.name === n.parent);
              return parent ? (
                <line
                  key={n.name}
                  x1={parent.x + "%"}
                  x2={n.x + "%"}
                  y1={parent.y + "%"}
                  y2={n.y + "%"}
                  stroke="#7569cf"
                  strokeWidth="2"
                  strokeDasharray="6 3"
                />
              ) : null;
            })}
          </svg>
          {nodes.map((n) => (
            <Button
              key={n.name}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", n.name)}
              style={{ left: n.x + "%", top: n.y + "%" }}
              className="absolute h-auto max-w-[43%] -translate-x-1/2 -translate-y-1/2 cursor-move whitespace-normal py-3"
              variant={n === current ? "default" : "outline"}
              onClick={() => choose(n.name)}
            >
              {n.name}
            </Button>
          ))}
        </div>
        <div className="grid content-start gap-4 text-sm">
          <strong>{current.name}</strong>
          {current.name !== "Private network" && (
            <Pick
              name="Depends on"
              value={current.parent}
              options={nodes
                .map((n) => n.name)
                .filter((n) => n !== current.name)}
              change={(parent) => patch(current.name, { parent })}
            />
          )}
          {(["x", "y"] as const).map((k) => (
            <label key={k} className="grid gap-2">
              {k === "x" ? "Horizontal" : "Vertical"} placement
              <input
                type="range"
                min={k === "x" ? 22 : 8}
                max={k === "x" ? 78 : 92}
                value={current[k]}
                onChange={(e) => patch(current.name, { [k]: +e.target.value })}
              />
            </label>
          ))}
          <Button
            variant="outline"
            disabled={current.name === "Private network"}
            onClick={() => {
              set(nodes.filter((n) => n !== current));
              choose("Private network");
            }}
          >
            Remove component
          </Button>
          <p role="status">{error || "✓ Connections verified"}</p>
          <Button
            disabled={!!error || lab.viewer}
            onClick={() =>
              lab.save(
                {
                  diagram: JSON.stringify(nodes),
                  graphCloud: provider,
                  tfDraft: JSON.stringify(configuration, null, 2),
                },
                "Saved architecture and generated Terraform JSON",
              )
            }
          >
            Save to workspace
          </Button>
          <Button
            variant="outline"
            disabled={!!error}
            onClick={() =>
              download(
                "architecture.tf.json",
                new Blob([JSON.stringify(configuration, null, 2)]),
              )
            }
          >
            Export .tf.json
          </Button>
          <Button
            disabled={!!error || lab.viewer}
            onClick={() => {
              lab.submit(draft);
              go(10);
            }}
          >
            {lab.exists(draft) ? "View existing plan" : "Request approval"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
export function IaC({ lab }: StudioProps) {
  const initialDoc = JSON.stringify(doc(initial, "AWS"), null, 2);
  const [code, type] = useState(lab.settings.tfDraft ?? initialDoc),
    [label, rename] = useState("private-service");
  const state = JSON.parse(lab.settings.tfState ?? "{}");
  let error = "",
    next: Record<string, unknown> = {};
  try {
    const data = JSON.parse(code);
    const resources = data.resource?.terraform_data;
    if (
      !resources ||
      Array.isArray(resources) ||
      typeof resources !== "object" ||
      Object.keys(data).length !== 1 ||
      Object.keys(data.resource).length !== 1
    )
      throw Error();
    const seen = new Set<string>();
    function visit(k: string, path: string[]) {
      if (
        path.includes(k) ||
        !Object.hasOwn(resources, k) ||
        !/^[a-z][a-z0-9_]*$/.test(k)
      )
        throw Error();
      if (seen.has(k)) return;
      const n = resources[k];
      if (
        !n?.input ||
        Object.keys(n).some((v) => !["input", "depends_on"].includes(v))
      )
        throw Error();
      for (const dep of n.depends_on ?? []) {
        if (!dep.startsWith("terraform_data.")) throw Error();
        visit(dep.slice(15), [...path, k]);
      }
      seen.add(k);
    }
    Object.keys(resources).forEach((k) => visit(k, []));
    next = resources;
  } catch {
    error =
      "Use valid terraform_data JSON with named inputs and acyclic dependencies.";
  }
  const diff = [...new Set([...Object.keys(next), ...Object.keys(state)])].map(
    (k) => [
      k,
      !Object.hasOwn(next, k)
        ? "Remove"
        : !Object.hasOwn(state, k)
          ? "Add"
          : JSON.stringify(next[k]) !== JSON.stringify(state[k])
            ? "Change"
            : "Unchanged",
    ],
  );
  return (
    <Card className={panel}>
      <b>Terraform JSON editor</b>
      <p className="text-sm">
        Local state comparison only. No provider plugins or executable scripts
        run.
      </p>
      <textarea
        className={input + " h-64"}
        value={code}
        aria-label="Terraform JSON"
        onChange={(e) => type(e.target.value)}
      />
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        diff.map(([k, v]) => (
          <div
            className="flex justify-between border-b border-border text-sm"
            key={k}
          >
            {k}
            <strong>{v}</strong>
          </div>
        ))
      )}
      <details>
        <summary>Inspect simulated state</summary>
        <pre className={input + " overflow-auto"}>
          {JSON.stringify(state, null, 2)}
        </pre>
      </details>
      <Input
        aria-label="Module name"
        value={label}
        maxLength={48}
        onChange={(e) => rename(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!!error || lab.viewer}
          onClick={() =>
            lab.save(
              { tfDraft: code, tfState: JSON.stringify(next) },
              "Applied local Terraform model",
            )
          }
        >
          Apply local plan
        </Button>
        <Button
          disabled={!!error || !label.trim() || lab.viewer}
          variant="outline"
          onClick={() =>
            lab.save(
              { ["module." + label]: code },
              "Published sample module " + label,
            )
          }
        >
          Save module
        </Button>
      </div>
      {Object.keys(lab.settings)
        .filter((k) => k.startsWith("module."))
        .map((k) => (
          <Button
            variant="secondary"
            key={k}
            onClick={() => type(lab.settings[k])}
          >
            Load {k.slice(7)}
          </Button>
        ))}
    </Card>
  );
}
