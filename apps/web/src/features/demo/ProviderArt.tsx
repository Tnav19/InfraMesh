import Image from "next/image";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Link2, LockKeyhole, ChevronRight } from "lucide-react";
import { clouds } from "./useLab";
import { Choice } from "./Choice";
import { pageOf } from "./catalog";
export const brand = ["Amazon Web Services", "Microsoft Azure", "Google Cloud"];
export const palette = ["#ff941d", "#2396ed", "#20ad70"];
const prefix = ["aws", "azure", "gcp"];
const matrix = [
  [
    "Compute",
    "Run virtual servers",
    "Virtual machines",
    ["EC2", "Virtual Machines", "Compute Engine"],
    ["ec2", "vm", "compute"],
  ],
  [
    "Storage",
    "Store files and objects",
    "Storage explorer",
    ["S3", "Blob Storage", "Cloud Storage"],
    ["s3", "storage", "storage"],
  ],
  [
    "Databases",
    "Managed relational data",
    "Managed databases",
    ["RDS", "Azure SQL", "Cloud SQL"],
    ["rds", "sql", "sql"],
  ],
  [
    "Containers",
    "Run Kubernetes clusters",
    "Kubernetes",
    ["EKS", "AKS", "GKE"],
    ["eks", "aks", "gke"],
  ],
  [
    "App & serverless",
    "Deploy without servers",
    "Serverless functions",
    ["Lambda", "Functions", "Cloud Run functions"],
    ["lambda", "functions", "run"],
  ],
  [
    "AI & machine learning",
    "Build model-powered apps",
    "Model endpoints",
    ["Bedrock", "Azure OpenAI", "Vertex AI"],
    ["ai", "ai", "ai"],
  ],
] as const;
export function Art({
  i,
  service = "logo",
  size = 32,
}: {
  i: number;
  service?: string;
  size?: number;
}) {
  return (
    <Image
      unoptimized
      aria-hidden="true"
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 object-contain"
      src={"/kit/" + prefix[i] + "-" + service + ".svg"}
    />
  );
}
export function ResourceIcon({ i, type }: { i: number; type: string }) {
  const idx = [
    ["EC2", "VM", "Compute", "Virtual machines"],
    ["S3", "Blob", "Storage"],
    ["RDS", "SQL", "Cloud SQL", "Managed databases"],
    ["Kubernetes"],
    ["Container", "Serverless functions", "Source deployments"],
  ].findIndex((t) => t.includes(type));
  return <Art i={i} service={idx < 0 ? "logo" : matrix[idx][4][i]} />;
}
export function Matrix({
  open,
  query,
}: {
  open: (i: number, id: number) => void;
  query: string;
}) {
  const [filter, change] = useState("-1");
  const shown = clouds
    .map((_, i) => i)
    .filter((i) => filter === "-1" || i === +filter);
  const grid = shown.length === 3 ? "md:grid-cols-4" : "md:grid-cols-2";
  const rows = matrix.filter((r) =>
    r.flat().join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (!rows.length && !query) return null;
  return (
    <section aria-label="Compare provider services" className="grid gap-2.5">
      <div className={"grid items-center gap-2 px-4 " + grid}>
        <Choice
          label="Compare providers"
          value={filter}
          compact
          onChange={change}
          options={[
            { label: "All providers", value: -1 },
            ...clouds.map((label, i) => ({ label, value: i })),
          ]}
        />
        {shown.map((i) => (
          <strong key={i} className="hidden items-center gap-3 text-sm md:flex">
            <Art i={i} />
            {clouds[i]}
          </strong>
        ))}
      </div>
      {rows.map(([category, desc, title, names, icons]) => (
        <div
          key={category}
          className={
            "grid items-center gap-2 rounded-2xl border bg-card p-3 md:min-h-[90px] " +
            grid
          }
        >
          <div className="px-2">
            <h3 className="text-[15px] font-semibold">{category}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{desc}</p>
          </div>
          {shown.map((i) => (
            <button
              type="button"
              key={i}
              onClick={() => open(i, pageOf(title))}
              className="flex h-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Art i={i} service={icons[i]} size={40} />
              <span className="grid gap-2 text-[13px] font-semibold">
                <span>{names[i]}</span>
                <span
                  className={
                    "w-fit rounded-md px-2 py-1 text-[11px] " +
                    (title === "Model endpoints"
                      ? "bg-orange-50 text-orange-800"
                      : "bg-secondary text-secondary-foreground")
                  }
                >
                  {title === "Model endpoints"
                    ? "● Plan preview"
                    : "● Interactive demo"}
                </span>
              </span>
              <ChevronRight className="ml-auto md:hidden" size={15} />
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}
export function Connections({
  open,
  provider,
}: {
  open: (i: number, id: number) => void;
  provider: number;
}) {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        {brand.map((name, i) =>
          provider < 0 || provider === i ? (
            <Card key={name} className="gap-2 border p-5 shadow-none ring-0">
              <Art i={i} size={52} />
              <h2 className="text-xl font-semibold">{name}</h2>
              <p className="text-sm text-muted-foreground">
                {
                  [
                    "AWS accounts",
                    "Azure subscriptions",
                    "Google Cloud projects",
                  ][i]
                }
              </p>
              <p className="text-xs text-muted-foreground">
                {
                  [
                    "Cross-account IAM role",
                    "Microsoft Entra service principal",
                    "Workload Identity Federation",
                  ][i]
                }
              </p>
              <span className="mb-5 mt-2 w-fit rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
                ● Read-only discovery
              </span>
              <Button
                className="mt-auto"
                onClick={() => open(i, pageOf("Account onboarding"))}
              >
                <Link2 />
                Connect {clouds[i]}
              </Button>
            </Card>
          ) : null,
        )}
      </div>
      <div className="flex items-center gap-3 rounded-xl bg-secondary p-4 text-sm text-secondary-foreground">
        <LockKeyhole size={19} />
        Practice onboarding with sample identifiers. No credentials or live
        accounts are used.
      </div>
    </>
  );
}
