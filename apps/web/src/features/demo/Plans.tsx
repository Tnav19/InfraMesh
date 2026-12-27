import { Art, ResourceIcon } from "./ProviderArt";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Choice } from "./Choice";
import { type Recipe, recipes } from "./catalog";
import { type Lab, clouds, currency, regions } from "./useLab";

export type StudioProps = {
  lab: Lab;
  go: (page: number) => void;
  title: string;
};
export const panel = "min-w-0 gap-4 border border-border p-5 shadow-xs ring-0";
export const stack = "grid gap-4 text-sm md:grid-cols-2";
export const input =
  "min-h-32 w-full rounded-xl border border-input bg-slate-950 p-4 font-mono text-sm text-teal-200";
export function Pick({
  name,
  options,
  value,
  change,
}: {
  name: string;
  options: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      {name}
      <Choice
        label={name}
        value={value}
        onChange={change}
        options={options.map((label) => ({ label, value: label }))}
      />
    </label>
  );
}
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Plan({
  lab,
  go,
  title,
  initialCloud = 0,
}: StudioProps & { initialCloud?: number }) {
  const [cloud, setCloud] = useState(initialCloud),
    [name, rename] = useState("checkout-prod"),
    [project, pick] = useState(lab.projects[lab.viewer ? 1 : 0][0]);
  const [custom, edit] = useState<Record<string, string>>({});
  const [request, ask] = useState(
    "Deploy a private app with PostgreSQL under $150 per month",
  );
  const [units, scale] = useState(2);
  const ai = title === "AI planner";
  const [location, locate] = useState(0);
  const locations = [
    regions[cloud],
    ["ap-south-1", "centralindia", "asia-south1"][cloud],
    ["eu-west-1", "westeurope", "europe-west1"][cloud],
  ];
  const recipe: Recipe =
    recipes.find((r) => r.title === title) ??
    ((
      {
        "Virtual machines": {
          native: ["EC2", "Virtual Machines", "Compute Engine"],
          base: 30,
          fields: {
            Image: ["Ubuntu 24.04", "Windows Server", "RHEL", "Custom image"],
            Size: ["2 vCPU · 8 GB", "4 vCPU · 16 GB", "8 vCPU · 32 GB"],
            Disk: ["64 GB SSD", "128 GB SSD", "256 GB SSD"],
            Network: ["Private A", "Private B"],
            Zone: ["Automatic", "Zone 1", "Zone 2"],
            Firewall: ["Private HTTPS", "Internal services", "Bastion only"],
            Monitoring: ["Standard", "Detailed"],
            Access: ["Managed identity", "SSH key", "Bastion"],
            Backup: ["Daily", "Weekly"],
            Purchase: ["On demand", "Spot", "Reserved"],
          },
        },
        Kubernetes: {
          native: ["EKS", "AKS", "GKE"],
          base: 55,
          fields: {
            Pool: ["General purpose", "Compute optimized", "Spot"],
            Namespace: ["production", "staging"],
            Image: ["checkout:v1", "checkout:v2"],
            Secret: ["Managed identity", "Vault reference"],
            Ingress: ["Internal", "Private gateway"],
          },
        },
        "Source deployments": {
          native: ["Fargate", "Container Apps", "Cloud Run"],
          base: 24,
          fields: {
            Repository: ["GitHub · demo/checkout", "GitLab · demo/payments"],
            Branch: ["main", "staging"],
            Build: ["Dockerfile", "Buildpack"],
            Release: ["Canary 10%", "Blue-green", "Rolling"],
            Environment: ["Preview", "Production"],
            Health: ["Pass", "Fail readiness check"],
          },
        },
        "Account onboarding": {
          native: [
            "Cross-account IAM",
            "Entra federation",
            "Workload Identity",
          ],
          base: 0,
          fields: {
            Account: ["Development sandbox", "Staging sandbox"],
            Permissions: ["Reader", "Missing inventory access"],
            Import: ["VM inventory", "Storage inventory", "Database inventory"],
          },
        },
        "AI planner": {
          native: ["Fargate", "Container Apps", "Cloud Run"],
          base: 24,
          fields: {
            Availability: ["Single zone", "Multi zone"],
            Backup: ["Daily", "Hourly"],
          },
        },
      } as Record<string, Omit<Recipe, "group" | "title">>
    )[title] as Recipe);
  const fields = Object.fromEntries(
    Object.entries(recipe.fields).map(([key, opts]) => [
      key,
      custom[key] ?? opts[0],
    ]),
  );
  const k8s = title === "Kubernetes",
    source = title === "Source deployments",
    vm = title === "Virtual machines";
  const replicas = k8s || source || ai ? units : 1;
  const budget = Number(
    request.match(/(?:\$|under |below |budget )\s*(\d+)/i)?.[1] ?? 150,
  );
  const sql = ai && /postgres|database|sql/i.test(request);
  const factor = vm
    ? (Number(fields.Size.split(" ")[0]) / 2) *
      (fields.Purchase === "Spot"
        ? 0.45
        : fields.Purchase === "Reserved"
          ? 0.7
          : 1)
    : 1;
  const estimates = [1.2, 1.1, 1].map((m) =>
    Math.round(
      recipe.base * replicas * m * factor +
        (sql ? 45 : 0) +
        (fields.Availability === "Multi zone" ? 30 : 0),
    ),
  );
  const cost = estimates[cloud];
  const detail = [
    recipe.native[cloud],
    locations[location],
    ...Object.entries(fields).map(([k, v]) => k + " · " + v),
    ...(source || k8s || ai ? [replicas + " replicas"] : []),
    ...(sql ? ["Private PostgreSQL"] : []),
  ].join(" / ");
  const draft = {
    name: name.trim(),
    kind: "Provision" as const,
    cloud,
    cost,
    detail,
    project,
    region: locations[location],
    service: title,
  };
  const blocked =
    fields.Permissions === "Missing inventory access"
      ? "Grant inventory read access to validate this sample account."
      : fields.Health === "Fail readiness check"
        ? "Readiness failed. Traffic stays on the previous release."
        : ai && cost > budget
          ? "This plan exceeds your limit. Reduce replicas or change the budget."
          : null;
  const existing = lab.exists(draft);
  const applied = lab.applied.find(
    (c) => c.service === title && c.cloud === cloud && c.name === draft.name,
  );
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1.85fr_1fr]">
      <ol className="grid grid-cols-3 gap-2 xl:col-span-2">
        {["Choose service", "Configure", "Review & deploy"].map((v, i) => (
          <li
            key={v}
            aria-current={i === 1 ? "step" : undefined}
            className="flex items-center gap-2 text-xs sm:text-sm"
          >
            <span
              className={
                "grid size-8 shrink-0 place-items-center rounded-full border font-semibold " +
                (i === 2 ? "bg-card" : "bg-primary text-primary-foreground")
              }
            >
              {i === 0 ? "✓" : i + 1}
            </span>
            <span className="grid">
              <b>{v}</b>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {[title, "Provider & settings", "Plan and approval"][i]}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <Card className={panel}>
        <h2 className="text-base font-semibold">
          {vm
            ? "Machine configuration"
            : recipe.native[cloud] + " · " + locations[location]}
        </h2>
        {vm && (
          <div className="grid gap-2 sm:grid-cols-3">
            {clouds.map((c, i) => (
              <button
                key={c}
                onClick={() => setCloud(i)}
                aria-pressed={cloud === i}
                className="flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-left aria-pressed:bg-secondary aria-pressed:ring-2 aria-pressed:ring-primary"
              >
                <ResourceIcon i={i} type={title} />
                <span className="grid text-[13px]">
                  <strong>{recipe.native[i]}</strong>
                  <span className="text-xs text-muted-foreground">{c}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {ai && (
          <>
            <label className="grid gap-2">
              Describe a container deployment
              <Input
                aria-label="Deployment request"
                value={request}
                maxLength={220}
                onChange={(e) => ask(e.target.value)}
              />
            </label>
            <p className="text-sm text-slate-600">
              Local rules recognize PostgreSQL, a dollar limit and provider
              names. Adjust the proposed configuration before approval.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                const index = clouds.findIndex((c) =>
                  request.toLowerCase().includes(c.toLowerCase()),
                );
                setCloud(index < 0 ? 2 : index);
                scale(
                  Math.min(
                    10,
                    Math.max(
                      1,
                      Number(request.match(/(\d+) replicas/i)?.[1] ?? 2),
                    ),
                  ),
                );
              }}
            >
              Suggest configuration
            </Button>
          </>
        )}
        <form
          className={stack}
          onSubmit={(e) => {
            e.preventDefault();
            if (blocked || lab.viewer) return;
            if (!existing) lab.submit(draft);
            go(10);
          }}
        >
          <label className="grid gap-1.5">
            Request name
            <Input
              required
              pattern={"[a-z][a-z0-9\\x2d]{1,39}"}
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <Pick
            name="Provider"
            options={clouds}
            value={clouds[cloud]}
            change={(v) => setCloud(clouds.indexOf(v))}
          />
          <Pick
            name="Project"
            options={lab.projects[lab.viewer ? 1 : 0]}
            value={project}
            change={pick}
          />
          <Pick
            name="Region"
            options={locations}
            value={locations[location]}
            change={(v) => locate(locations.indexOf(v))}
          />
          {Object.entries(recipe.fields).map(([key, options]) => (
            <Pick
              key={key}
              name={key}
              options={options}
              value={fields[key]}
              change={(v) => edit({ ...custom, [key]: v })}
            />
          ))}
          {(source || k8s || ai) && (
            <label className="grid gap-2">
              Replicas · {units}
              <input
                type="range"
                min={1}
                max={10}
                value={units}
                onChange={(e) => scale(+e.target.value)}
              />
            </label>
          )}
          <Button
            type="submit"
            disabled={lab.viewer || !!blocked}
            className="md:col-span-2"
          >
            {lab.viewer
              ? "Viewer access"
              : existing
                ? "View approval"
                : "Request approval"}
          </Button>
        </form>
      </Card>
      <Card className={panel}>
        <h2 className="text-base font-semibold">Cost preview</h2>
        <div className="flex items-center gap-3">
          <Art i={cloud} size={44} />
          <div>
            <b>{recipe.native[cloud]}</b>
            <p className="text-xs text-muted-foreground">
              {project} · {locations[location]}
            </p>
          </div>
        </div>
        <div className="grid gap-2 border-y border-border py-4">
          <span className="text-xs text-muted-foreground">
            Estimated monthly total
          </span>
          <strong className="text-[30px]">{currency(cost)}</strong>
        </div>
        <p className="text-sm leading-relaxed text-slate-600">{detail}</p>
        {source && (
          <ol className="grid gap-2 text-sm">
            <li>✓ Sample checkout and image build</li>
            <li>✓ Test suite</li>
            <li>
              {blocked ? "✕ Rollback triggered" : "✓ Readiness check passed"}
            </li>
          </ol>
        )}
        {k8s && (
          <div className="grid gap-1 text-xs">
            {Array.from({ length: units }, (_, i) => (
              <code key={i}>
                {fields.Namespace}/pod-{i + 1} · {fields.Image} ·{" "}
                {applied ? "See approved revision" : "Planned"}
              </code>
            ))}
          </div>
        )}
        {ai && (
          <p>
            Security · Private ingress
            <br />
            FinOps · {currency(budget)} limit
            <br />
            Operations · {fields.Backup} backups
          </p>
        )}
        {blocked && (
          <p
            role="alert"
            className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          >
            {blocked}
          </p>
        )}
        <div className="grid gap-1.5 rounded-lg bg-muted p-3 text-xs">
          <strong>Safety checks</strong>
          <span>
            {blocked
              ? "Requires attention"
              : existing
                ? "Existing request"
                : "Ready for review"}{" "}
            · Demo only
          </span>
          <span>Approval required before simulation</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Illustrative monthly estimate. Provider access and live prices are
          disabled.
        </p>
        {clouds.map((c, i) => (
          <Button
            key={c}
            variant={cloud === i ? "secondary" : "outline"}
            onClick={() => setCloud(i)}
            className="justify-between"
          >
            {c}
            <b>{currency(estimates[i])}</b>
          </Button>
        ))}
        {applied && (
          <div className="rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
            <strong>Approved simulation #{applied.id}</strong>
            <p>{applied.detail}</p>
          </div>
        )}
        <Button
          variant="outline"
          onClick={() =>
            download(
              "demo-plan.json",
              new Blob([JSON.stringify(draft, null, 2)], {
                type: "application/json",
              }),
            )
          }
        >
          Export plan
        </Button>
      </Card>
    </div>
  );
}
