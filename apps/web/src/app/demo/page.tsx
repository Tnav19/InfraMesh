"use client";
import "@fontsource-variable/inter/index.css";
import { assetKey } from "@/features/demo/lifecycle";
import { Grid2X2, CheckCircle2 } from "lucide-react";
import { pageOf, catalog, titles, recipes } from "@/features/demo/catalog";
import { Explorer } from "@/features/demo/Explorer";
import { Plan } from "@/features/demo/Plans";
import { Storage, fixtures, Database, Shell } from "@/features/demo/DataTools";
import { Canvas, IaC } from "@/features/demo/Blueprint";
import { ServiceLabs } from "@/features/demo/ServiceLabs";
import { Workflow } from "@/features/demo/Workflow";
import { WorkspaceBar } from "@/features/demo/WorkspaceBar";
import { ApplicationCenter } from "@/features/demo/ApplicationCenter";
import { SqlSandbox } from "@/features/demo/SqlSandbox";
import { clearPractice } from "@/features/demo/vaultStore";
import { Scenarios } from "@/features/demo/Simulations";
import { Activity } from "lucide-react";
import { Access, Monitoring } from "@/features/demo/Operations";
import { Guide } from "@/features/demo/Guide";
import { Choice } from "@/features/demo/Choice";
import { Networks } from "@/features/demo/Networks";
import { Network } from "lucide-react";
import { Inventory } from "@/features/demo/Inventory";
import { Jump } from "@/features/demo/Jump";
import Link from "next/link";
import { CloudHome } from "@/features/demo/CloudHome";
import { Connections, Art } from "@/features/demo/ProviderArt";
import { Plus, Bell } from "lucide-react";
import { LabPage } from "@/features/demo/Lab";
import { useLab, tasks } from "@/features/demo/useLab";
import {
  Rocket,
  ClipboardCheck,
  DatabaseBackup,
  PiggyBank,
  Bot,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Layers,
  LayoutDashboard,
  Cloud,
  Boxes,
  ChartNoAxesCombined,
  ShieldCheck,
  Sparkles,
  FileText,
  Users,
  Folder,
  Download,
  CalendarDays,
  Menu,
  ArrowUpRight,
  Wallet,
  Leaf,
  ChevronRight,
  X,
} from "lucide-react";

const pages = [
  "Overview",
  "Cloud accounts",
  "Resources",
  "Cost analysis",
  "Recommendations",
  "Security",
  "Reports",
  "Projects",
  "Team",
  "Deployments",
  "Approvals",
  "Budgets",
  "Assistant",
  "Recovery",
  "Networking",
  "Monitoring",
  "All services",
  ...titles,
];
const icons = [
  LayoutDashboard,
  Cloud,
  Boxes,
  ChartNoAxesCombined,
  Sparkles,
  ShieldCheck,
  FileText,
  Folder,
  Users,
  Rocket,
  ClipboardCheck,
  PiggyBank,
  Bot,
  DatabaseBackup,
  Network,
  Activity,
  Grid2X2,
];
const providers = ["AWS", "Azure", "Google Cloud"];
const colors = ["#6554e9", "#26b9a5", "#ffb650"];
const daily = [
  35, 43, 38, 51, 55, 40, 36, 50, 54, 49, 64, 60, 42, 39, 55, 63, 58, 69, 75,
  53, 45, 66, 71, 62, 78, 73, 55, 51, 78, 84,
];
const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
export default function Home() {
  const [page, go] = useState(0),
    [org, switchOrg] = useState(0),
    [provider, filter] = useState(-1),
    [period, setPeriod] = useState(30),
    [menu, toggle] = useState(false),
    [detail, open] = useState(-1),
    [query, search] = useState("");
  const [files, setFiles] = useState(fixtures);
  const names = ["Acme Tech", "Orbit Labs"];
  const lab = useLab(!!org);
  const { projects, setProjects } = lab;
  const titleOfPage = pages[page];
  const openService = (i: number, target: number) => {
    filter(i);
    navigate(target);
  };
  const studio = { title: titleOfPage, lab, go: navigate };
  const [selected, setSelected] = useState("");
  const savings = (org ? [240, 90, 60] : [840, 960, 540]).map((v, i) =>
    lab.applied.some((c) => c.kind === "Optimize" && c.cloud === i) ? 0 : v,
  );
  const props = {
    lab,
    go: navigate,
    provider,
    spend: org ? 3580 : 12480,
    savings,
    projects: projects[org],
  };
  const deployed = lab.applied.filter(
    (c) =>
      c.kind === "Deploy" ||
      (c.service &&
        [
          "Virtual machines",
          "Kubernetes",
          "Source deployments",
          "AI planner",
          "Account onboarding",
          "Serverless functions",
          "Managed databases",
          "Architecture designer",
          "Container registry",
          "Load balancing",
        ].includes(c.service)),
  );
  const sources = providers
    .map((name, i) => ({
      name,
      i,
      cost: (org ? [2120, 840, 620] : [6240, 3744, 2496])[i],
      count:
        (org ? [210, 73, 44] : [624, 386, 238])[i] +
        deployed.filter((c) => c.cloud === i).length,
      accounts: (org ? [1, 1, 1] : [4, 2, 2])[i],
      saving: savings[i],
    }))
    .filter((r) => provider < 0 || provider === r.i);
  const [account, scopeAccount] = useState("");
  const accountName = (i: number) =>
    names[org] + " " + ["Production", "Staging", "Development", "Shared"][i];
  const inventory = sources
    .flatMap((r) => [
      ...deployed
        .filter((c) => c.cloud === r.i)
        .map((c) => [
          r.name,
          c.name,
          c.service ?? "Container",
          c.project ?? "",
          accountName(0),
          String(c.id),
        ]),
      ...Array.from(
        { length: r.count - deployed.filter((c) => c.cloud === r.i).length },
        (_, i) => [
          r.name,
          r.name.toLowerCase().replace(" ", "-") +
            "-" +
            (org ? "orbit" : "acme") +
            "-" +
            (i + 1),
          [
            ["EC2", "S3", "RDS"],
            ["VM", "Blob", "SQL"],
            ["Compute", "Storage", "Cloud SQL"],
          ][r.i][i % 3],
          projects[org][i % (org ? 1 : 2)],
          accountName(i % r.accounts),
        ],
      ),
    ])
    .filter((row) => lab.assets[assetKey(row)]?.state !== "Deleted");
  const rows = sources.map((r) => ({
    ...r,
    count: inventory.filter((row) => row[0] === r.name).length,
  }));
  const sum = (key: "cost" | "count" | "accounts" | "saving") =>
    rows.reduce((n, r) => n + r[key], 0);
  const days = daily.slice(-period),
    total = daily.reduce((a, b) => a + b),
    cost = (sum("cost") * days.reduce((a, b) => a + b)) / total;
  const accounts = rows.flatMap((r) =>
    Array.from({ length: r.accounts }, (_, i) => [
      r.name,
      accountName(i),
      String(
        inventory.filter(
          (row) => row[0] === r.name && row[4] === accountName(i),
        ).length,
      ),
      "Connected",
    ]),
  );
  const directory = (
    page === 1
      ? accounts
      : org
        ? [
            ["Naveen", "Viewer"],
            ["Sarah", "Owner"],
          ]
        : [
            ["Naveen", "Owner"],
            ["Sarah", "Admin"],
            ...Object.entries(lab.roles),
          ]
  ).filter((row) => row.join(" ").toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const change = () => {
      if (desktop.matches) toggle(false);
    };
    desktop.addEventListener("change", change);
    return () => desktop.removeEventListener("change", change);
  }, []);
  function navigate(i: number) {
    scopeAccount("");
    setSelected("");
    window.scrollTo(0, 0);
    if (page === 12 || i === 12) filter(-1);
    go(i);
    toggle(false);
    search("");
    open(-1);
  }
  function report() {
    const data = [
      "Organization,Provider,Days,Spend USD,Resources,Accounts,Monthly savings USD",
      ...rows.map((r) =>
        [
          names[org],
          r.name,
          period,
          ((cost * r.cost) / sum("cost")).toFixed(2),
          r.count,
          r.accounts,
          r.saving,
        ].join(","),
      ),
    ].join("\n");
    const a = document.createElement("a");
    a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(data);
    a.download = names[org] + "-cloud-report.csv";
    a.click();
  }
  const title = [
    "Rightsize underutilized instances",
    "Optimize storage tiers",
    "Remove unattached disks",
  ];
  const metrics = [
    ["Cloud spend", money(cost), Wallet, 3],
    ["Resources", sum("count").toLocaleString("en-US"), Boxes, 2],
    ["Cloud accounts", sum("accounts"), Cloud, 1],
    ["Potential savings", money(sum("saving")) + "/mo", Leaf, 4],
  ] as const;
  const findings = rows.filter((r) =>
    page === 5
      ? r.i === 1 && !lab.applied.some((c) => c.kind === "Secure")
      : r.saving > 0,
  );
  const proposal = {
    kind: page === 5 ? ("Secure" as const) : ("Optimize" as const),
    name: page === 5 ? "Restrict anonymous storage access" : tasks[detail],
    cloud: detail,
    cost: page === 5 ? 0 : -savings[detail],
    detail:
      page === 5
        ? "Azure Blob · Disable anonymous reads after access review"
        : [
            "EC2 · Reduce capacity after checking peak usage",
            "Azure Blob · Move infrequently read objects to cool storage",
            "Persistent disks · Snapshot before cleanup",
          ][detail],
  };
  const headings: Record<number, [string, string]> = {
    0: [
      "Good afternoon, Naveen",
      "Here is what is happening across your cloud environments.",
    ],
    1: [
      "Connect your cloud accounts",
      "One connection for each cloud account, subscription or project.",
    ],
    2: [
      "All your cloud resources",
      "Search by name, cloud, service, region, environment or tag.",
    ],
    16: [
      "What do you want to build?",
      "Compare equivalent cloud services and try their workflows with sample data.",
    ],
    9: [
      "Deploy an application",
      "Configure a private service and review costs before requesting approval.",
    ],
    10: [
      "Activity & approvals",
      "Review proposed changes and see what happened in your workspace.",
    ],
    15: [
      "Monitoring & logs",
      "Investigate performance, service health and open alerts.",
    ],
    3: [
      "Cost & usage",
      "Track spending trends and compare costs across cloud providers.",
    ],
  };
  const navigation = (
    <>
      {" "}
      <strong className="mb-5 flex items-center gap-2.5 px-1.5 text-[22px] tracking-tight text-white">
        <span className="grid size-9 place-items-center rounded-[10px] bg-[#7158f0]">
          <Layers size={24} />
        </span>
        <span className="grid leading-6">
          InfraMesh
          <span className="text-[9px] font-medium tracking-wide text-slate-300 uppercase leading-4">
            Multi-cloud workspace
          </span>
        </span>
      </strong>
      <div className="shrink-0">
        <Choice
          label="Organization"
          dark
          value={org}
          onChange={(i) => {
            switchOrg(+i);
            filter(-1);
            navigate(0);
          }}
          options={names.map((label, i) => ({
            value: i,
            label,
            hint: i ? "Viewer · Read only" : "Owner · Full demo access",
          }))}
        />
      </div>
      {[0, 1, catalog, 2, 9, 14, 15, 3, 11, 4, 8, 5, 13, 10, 12, 7, 6].map(
        (i) => {
          const p = pages[i];
          const Icon = icons[i];
          return (
            <div key={p}>
              {[0, 2, 8, 12].includes(i) && (
                <small className="mt-3 mb-1 block px-3 text-[10px] font-semibold text-slate-400 uppercase">
                  {i === 0
                    ? "Start"
                    : i === 2
                      ? "Manage"
                      : i === 8
                        ? "Protect"
                        : "Workspace"}
                </small>
              )}
              <Button
                variant="ghost"
                className={cn(
                  "cursor-pointer h-[34px] w-full justify-start gap-3 rounded-lg px-3 text-[13px] font-normal hover:bg-white/10 hover:text-white",
                  page === i
                    ? "bg-[#36315f] text-white font-semibold shadow-[inset_3px_0_#9f89ff] hover:bg-[#443e77]"
                    : "text-slate-300",
                )}
                onClick={() => navigate(i)}
                aria-current={page === i ? "page" : undefined}
              >
                <Icon size={18} />
                {p}
                {i === 10 && lab.pending.length > 0 && (
                  <Badge className="ml-auto bg-white text-indigo-700">
                    {lab.pending.length}
                  </Badge>
                )}
              </Button>
            </div>
          );
        },
      )}
      <footer className="mt-auto flex items-center gap-3 border-t border-white/10 px-3 pt-4 pb-1 text-sm text-slate-100 [&_span]:text-slate-400">
        <b className="grid size-9 place-items-center rounded-full bg-indigo-100 text-indigo-700">
          NV
        </b>
        <div>
          Naveen
          <br />
          <span className="text-xs text-muted-foreground">
            {org ? "Viewer" : "Owner"}
          </span>
        </div>
      </footer>
    </>
  );
  const rail =
    "w-[250px] flex-col gap-0.5 overflow-y-auto bg-[#142038] px-3.5 py-5 text-slate-300 [&>div]:shrink-0";
  return (
    <div className="font-[family-name:Inter_Variable,sans-serif]">
      <a
        href="#demo-heading-main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-background focus:p-3"
      >
        Skip to workspace
      </a>
      <nav
        aria-label="Workspace pages"
        className={cn(rail, "fixed inset-y-0 left-0 z-40 hidden lg:flex")}
      >
        {navigation}
      </nav>
      <Dialog open={menu} onOpenChange={toggle}>
        <DialogContent
          className={cn(
            rail,
            "top-0 left-0 flex h-dvh translate-x-0 translate-y-0 rounded-none sm:max-w-60",
          )}
        >
          <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
          {navigation}
        </DialogContent>
      </Dialog>{" "}
      <main
        ref={(node) => {
          if (node) node.dataset.interactive = "true";
        }}
        className={
          "min-h-screen [&_.border]:border-border [&_.border-b]:border-border [&_.border-t]:border-border [&_.divide-y>*]:border-border [&_[data-slot=card]]:shadow-none [&_[data-slot=card]]:ring-0 lg:ml-[250px] bg-[#f5f7fb] text-[#17243e] [--color-primary:#5945dc] [--color-border:#e0e7f2] [--color-muted-foreground:#506481] [--color-secondary:#edeaff] " +
          (lab.settings.dark === "on"
            ? "dark !bg-[#0d1629] !text-[#edf2ff] [--color-primary:#ab9eff]! [--color-primary-foreground:#121730] [--color-muted-foreground:#b5c3dc]! [--color-secondary:#312d55]! [--color-secondary-foreground:#dbd5ff] [--color-card:#18253c] [--color-card-foreground:#edf2ff] [--color-foreground:#edf2ff] [--color-muted:#23334d] [--color-border:#39485f]! [--color-input:#586985] [&_.text-inherit]:text-foreground [&_.bg-white]:bg-card [&_.bg-slate-50]:bg-muted [&_.bg-indigo-50]:bg-muted [&_.text-slate-600]:text-muted-foreground [&_.text-slate-500]:text-muted-foreground [&_.text-slate-900]:text-foreground [&_.text-indigo-700]:text-indigo-300 [&_.text-teal-700]:text-teal-300"
            : "")
        }
      >
        <header className="flex min-h-16 flex-wrap items-center gap-2 border-b border-border bg-white px-4 py-2 text-xs text-muted-foreground sm:px-7">
          <Button
            variant="ghost"
            className="cursor-pointer size-9 lg:hidden"
            onClick={() => toggle(true)}
            aria-label="Menu"
            aria-haspopup="dialog"
            aria-expanded={menu}
          >
            <Menu />
          </Button>
          <span className="mr-auto hidden sm:block">
            Workspace / {page === 0 ? "Home" : pages[page]}
          </span>
          <strong className="mr-auto sm:hidden">InfraMesh</strong>
          <Jump
            key={org}
            pages={pages}
            resources={inventory}
            go={(target, cloud, resource) => {
              navigate(target);
              if (cloud !== undefined) filter(cloud);
              setSelected(resource ?? "");
            }}
          />
          <span className="whitespace-nowrap rounded-md bg-orange-50 px-2.5 py-1 font-semibold text-amber-800">
            ● Demo data
          </span>
          <ApplicationCenter key={"center-" + org} {...studio} />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Review notifications"
            title="Review notifications"
            onClick={() => navigate(lab.pending.length ? 10 : 15)}
          >
            <Bell />
          </Button>
          <Guide
            viewer={lab.viewer}
            go={(target) => {
              filter(-1);
              navigate(target);
            }}
          />
          <Button
            variant="ghost"
            title="Reset demo"
            aria-label="Reset demo"
            onClick={() => {
              if (window.confirm("Reset demo changes and projects?")) {
                lab.reset();
                void clearPractice().catch(() =>
                  window.alert("Browser storage could not be cleared."),
                );
                setFiles(fixtures());
                switchOrg(0);
                filter(-1);
                setPeriod(30);
                navigate(0);
              }
            }}
          >
            <RotateCcw />
          </Button>
          <Link
            href="/"
            className="hidden items-center gap-2 border-l pl-3 font-semibold text-foreground xl:flex"
            title="Sign in to InfraMesh"
          >
            <span className="grid size-8 place-items-center rounded-full bg-secondary text-secondary-foreground">
              NT
            </span>
            Naveen
            <ChevronRight size={14} />
          </Link>
        </header>
        <article className="mx-auto flex max-w-[1550px] flex-col gap-4 px-4 pt-3 pb-10 sm:px-7">
          <section className="flex flex-wrap items-center gap-3 lg:min-h-[69px]">
            <div className="mr-auto">
              <h1
                id="demo-heading-main"
                tabIndex={-1}
                aria-live="polite"
                aria-label={page === 0 ? "Cloud overview" : pages[page]}
                className="text-[26px] font-bold leading-tight tracking-tight sm:text-[31px]"
              >
                {headings[page]?.[0] ?? pages[page]}
              </h1>
              {headings[page] && (
                <p className="mt-2 text-[13px] text-muted-foreground">
                  {page === 0 && (
                    <span className="sm:hidden">Cloud overview · </span>
                  )}
                  {headings[page][1]}
                </p>
              )}
            </div>
            {[0, 1, 2, 16].includes(page) && (
              <Button
                disabled={lab.viewer}
                className="h-9 min-w-40 rounded-lg text-xs font-semibold"
                onClick={() =>
                  navigate(
                    page === 1
                      ? pageOf("Account onboarding")
                      : page === catalog
                        ? pageOf("Virtual machines")
                        : catalog,
                  )
                }
              >
                <Plus />
                {page === 1
                  ? "Add connection"
                  : page === catalog
                    ? "Create VM"
                    : "Create resource"}
              </Button>
            )}
          </section>
          {page === 0 && (
            <CloudHome
              lab={lab}
              rows={rows}
              go={navigate}
              scope={filter}
              days={days}
              total={total}
              cost={cost}
            />
          )}
          <section className="flex flex-wrap items-center gap-2 empty:hidden">
            {page < 7 && (
              <>
                <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                  <Cloud size={16} />
                  <Choice
                    label="Cloud provider"
                    compact
                    value={provider}
                    onChange={(v) => {
                      filter(+v);
                      scopeAccount("");
                      setSelected("");
                    }}
                    options={[
                      { label: "All providers", value: -1 },
                      ...providers.map((label, i) => ({
                        value: i,
                        label,
                        color: colors[i],
                      })),
                    ]}
                  />
                </label>
                {[0, 3, 6].includes(page) && (
                  <>
                    <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                      <CalendarDays size={16} />
                      <Choice
                        label="Period"
                        compact
                        value={period}
                        onChange={(v) => setPeriod(+v)}
                        options={[30, 14, 7].map((n) => ({
                          value: n,
                          label: "Last " + n + " days",
                        }))}
                      />
                    </label>
                    <Button
                      className="cursor-pointer h-10 px-4 shadow-xs"
                      onClick={report}
                    >
                      <Download size={16} />
                      Export
                    </Button>
                  </>
                )}
              </>
            )}
          </section>
          {page === 1 && <Connections provider={provider} open={openService} />}
          {lab.storageError && (
            <p role="alert">
              Browser storage is unavailable. Changes may only last for this
              visit.
            </p>
          )}
          {lab.settings.alerts === "on" &&
            lab.settings.incident &&
            lab.settings.incident !== "Resolved" && (
              <Button
                variant="outline"
                onClick={() => navigate(pages.indexOf("Incident response"))}
              >
                Checkout incident · {lab.settings.incident}
              </Button>
            )}
          {page === catalog && (
            <Explorer
              launch={openService}
              pages={pages}
              lab={lab}
              go={navigate}
            />
          )}
          {page > catalog && (
            <div key={page + "-" + org} className="grid min-w-0 gap-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Button variant="outline" onClick={() => navigate(catalog)}>
                  Back to all services
                </Button>
                <CheckCircle2 className="text-teal-600" size={17} /> Demo only ·
                No cloud changes {lab.viewer && " · Read only"}
              </div>
              {titleOfPage === "Database studio" ? (
                <>
                  <Database lab={lab} />
                  {!lab.viewer && <SqlSandbox />}
                </>
              ) : titleOfPage === "Storage explorer" ? (
                <Storage
                  initialCloud={Math.max(0, provider)}
                  lab={lab}
                  files={org ? fixtures() : files}
                  setFiles={setFiles}
                />
              ) : titleOfPage === "Cloud shell" ? (
                <Shell {...studio} />
              ) : titleOfPage === "Architecture designer" ? (
                <Canvas {...studio} />
              ) : recipes.some((r) => r.title === titleOfPage) ||
                [
                  "Virtual machines",
                  "Kubernetes",
                  "Account onboarding",
                  "Source deployments",
                  "AI planner",
                ].includes(titleOfPage) ? (
                <Plan initialCloud={Math.max(0, provider)} {...studio} />
              ) : (
                <Scenarios {...studio} />
              )}
            </div>
          )}
          {page === 14 && <Networks lab={lab} go={navigate} />}
          {page === 15 && (
            <Monitoring
              lab={lab}
              spend={props.spend}
              go={(target) => {
                filter(-1);
                navigate(target);
              }}
            />
          )}
          {page === 8 && !org && <Access lab={lab} />}
          {page >= 9 && page < 14 && (
            <LabPage {...props} key={org + "-" + page} page={page} />
          )}
          {page === 6 && (
            <Card className="gap-4 p-6">
              <h2 className="font-semibold">
                Cloud spend report · {period} days
              </h2>
              {rows.map((r) => (
                <div
                  className="flex flex-wrap justify-between gap-2 border-t pt-3 text-sm"
                  key={r.i}
                >
                  <strong>{r.name}</strong>
                  <span>{r.count} resources</span>
                  <span>{money((cost * r.cost) / sum("cost"))} spent</span>
                  <span className="text-emerald-700">
                    {money(r.saving)}/mo potential savings
                  </span>
                </div>
              ))}
              <p className="text-sm text-slate-600">
                Export downloads the selected providers and period as CSV.
              </p>
            </Card>
          )}
          {page === 3 && (
            <Card className="p-5">
              <h2 className="font-semibold">Daily spend comparison</h2>
              {rows.map((r) => (
                <div
                  key={r.i}
                  className="grid grid-cols-2 gap-3 border-t pt-3 text-sm sm:grid-cols-4"
                >
                  <b>{r.name}</b>
                  <span>
                    {money((cost * r.cost) / sum("cost") / period)}/day
                  </span>
                  <span>
                    {money(((cost * r.cost) / sum("cost") / period) * 30)}{" "}
                    projected over 30 days
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => {
                      filter(r.i);
                      navigate(4);
                    }}
                  >
                    Find savings
                  </Button>
                </div>
              ))}
            </Card>
          )}
          {page === 3 && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
                {lab.widgets.map((i, position) => {
                  const [name, value, Icon, target] = metrics[i];
                  return (
                    <Button
                      draggable={!lab.viewer}
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          "application/x-inframesh-widget",
                          String(position),
                        )
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const from = e.dataTransfer.getData(
                          "application/x-inframesh-widget",
                        );
                        if (from) lab.moveWidget(Number(from), position);
                      }}
                      variant="ghost"
                      className="cursor-pointer grid h-auto min-w-0 justify-items-start gap-2 rounded-2xl border border-border bg-white p-3 text-left whitespace-normal shadow-xs hover:bg-indigo-50 sm:p-5 [&>div]:flex [&>div]:items-center [&>div]:gap-2 [&>div]:text-slate-600 [&>div>svg]:hidden sm:[&>div>svg]:block sm:[&>strong]:text-3xl"
                      key={name}
                      onClick={() => navigate(target)}
                    >
                      <div>
                        <i className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-primary">
                          <Icon size={18} />
                        </i>
                        {name}
                        <ArrowUpRight size={15} />
                      </div>
                      <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                        {value}
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {
                          [
                            "Selected period",
                            "Across all projects",
                            "Connected",
                            "Estimated monthly",
                          ][i]
                        }
                      </span>
                    </Button>
                  );
                })}
              </div>
              <div className="grid gap-5 xl:grid-cols-[1.8fr_1fr]">
                <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
                  <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                    Daily cloud spend
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    USD · Sep {31 - period} – 30, 2026
                  </span>
                  <div className="relative mt-6 ml-12 flex h-48 items-end gap-[1%]">
                    {[100, 75, 50, 25, 0].map((n) => (
                      <small
                        className="absolute -left-12 translate-y-1/2 text-xs text-slate-500"
                        key={n}
                        style={{ bottom: n + "%" }}
                      >
                        {money((n * sum("cost")) / total)}
                      </small>
                    ))}
                    {days.map((d, j) => (
                      <div
                        key={j}
                        className="group relative flex flex-1 flex-col-reverse"
                        tabIndex={0}
                        style={{ height: d + "%" }}
                      >
                        {rows.map((r) => (
                          <div
                            key={r.i}
                            style={{
                              height: (r.cost / sum("cost")) * 100 + "%",
                              background: colors[r.i],
                            }}
                          />
                        ))}
                        <b className="absolute bottom-full z-10 mb-1 hidden rounded-md bg-slate-900 p-2 text-xs whitespace-nowrap text-white group-hover:block group-focus:block group-[:nth-last-child(-n+6)]:right-0">
                          Sep {31 - period + j} ·{" "}
                          {money((d * sum("cost")) / total)}
                        </b>
                        {(j % Math.ceil(period / 6) === 0 ||
                          j === period - 1) && (
                          <span className="absolute top-full mt-2 text-[10px] whitespace-nowrap text-slate-500 sm:text-xs">
                            {31 - period + j}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <section className="flex flex-wrap items-center gap-3 mt-6 justify-center gap-5">
                    {rows.map((r) => (
                      <span className="text-xs text-muted-foreground" key={r.i}>
                        <u
                          className="mr-1 inline-block size-2.5 rounded-sm"
                          style={{ background: colors[r.i] }}
                        />
                        {r.name}
                      </span>
                    ))}
                  </section>
                </Card>
                <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
                  <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                    Spend by provider
                  </h2>
                  <div
                    className="mx-auto grid size-40 place-items-center rounded-full [&>div]:grid [&>div]:size-[118px] [&>div]:place-content-center [&>div]:rounded-full [&>div]:bg-white [&>div]:text-center"
                    style={{
                      background:
                        provider >= 0
                          ? colors[provider]
                          : "conic-gradient(" +
                            colors[0] +
                            " 0 " +
                            (rows[0].cost / sum("cost")) * 100 +
                            "%, " +
                            colors[1] +
                            " 0 " +
                            (1 - rows[2].cost / sum("cost")) * 100 +
                            "%, " +
                            colors[2] +
                            " 0)",
                    }}
                  >
                    <div>
                      <span className="text-xs text-muted-foreground">
                        Total spend
                      </span>
                      <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                        {money(cost)}
                      </strong>
                    </div>
                  </div>
                  {rows.map((r) => (
                    <Button
                      variant="ghost"
                      className="cursor-pointer h-auto justify-start [&>b]:ml-auto flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
                      key={r.i}
                      onClick={() => filter(r.i)}
                    >
                      <u
                        className="mr-1 inline-block size-2.5 rounded-sm"
                        style={{ background: colors[r.i] }}
                      />
                      {r.name}
                      <b>{money((cost * r.cost) / sum("cost"))}</b>
                      <span className="text-xs text-muted-foreground">
                        {Math.round((100 * r.cost) / sum("cost"))}%
                      </span>
                    </Button>
                  ))}
                </Card>
              </div>
            </>
          )}
          {[4, 5].includes(page) && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              <section className="flex flex-wrap items-center gap-3">
                <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                  {page === 5 ? "Security findings" : "Recommendations"}
                </h2>
                {!page && (
                  <Button
                    variant="ghost"
                    className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                    onClick={() => navigate(4)}
                  >
                    View all <ChevronRight size={15} />
                  </Button>
                )}
              </section>
              {!findings.length && (
                <p className="text-sm leading-relaxed text-slate-600">
                  No open findings for the selected providers.
                </p>
              )}
              {findings.map((r) => (
                <Button
                  variant="ghost"
                  className="cursor-pointer h-auto w-full justify-start border-t border-border py-4 text-left whitespace-normal [&>b]:ml-auto [&>b]:text-emerald-700"
                  key={r.i}
                  onClick={() => open(r.i)}
                >
                  <i className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-primary">
                    <Sparkles size={18} />
                  </i>
                  {page === 5
                    ? "Review public access on storage accounts"
                    : title[r.i]}
                  <span className="text-xs text-muted-foreground">
                    {r.name}
                  </span>
                  <b>{page === 5 ? "Review" : money(r.saving) + "/mo"}</b>
                  <ChevronRight size={16} />
                </Button>
              ))}
            </Card>
          )}
          {page === 2 && (
            <>
              {account && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="secondary">
                    {providers[provider]} · {account}
                  </Badge>
                  <Button variant="link" onClick={() => scopeAccount("")}>
                    Show all accounts
                  </Button>
                </div>
              )}
              <Inventory
                key={org + "-" + provider + "-" + selected + account}
                selected={selected}
                lab={lab}
                rows={
                  account
                    ? inventory.filter((r) => r[4] === account)
                    : inventory
                }
                open={(cloud, target) => {
                  filter(cloud);
                  navigate(target);
                }}
              />
            </>
          )}
          {(page === 1 || page === 8) && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              <p className="text-sm text-slate-600">
                {page === 1
                  ? "Select an account to inspect its inventory. These sample connections never access a live cloud."
                  : "Acme Tech lets you preview the owner and reviewer workflow. Switch to Orbit Labs to explore read-only access."}
              </p>
              <Input
                className="h-10 w-auto min-w-32 flex-1 bg-white"
                placeholder="Search records"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <Table>
                <TableHeader className="bg-muted">
                  <TableRow>
                    {(page === 1
                      ? ["Provider", "Account", "Resources", "Status"]
                      : ["Name", "Role"]
                    ).map((h) => (
                      <TableHead
                        className="px-3 text-xs font-semibold text-muted-foreground"
                        key={h}
                      >
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {directory.map((row, i) => (
                    <TableRow key={i}>
                      {row.map((v, k) => (
                        <TableCell
                          className="px-3 py-3 whitespace-normal break-words"
                          key={k}
                        >
                          {page === 1 && k === 0 ? (
                            <div className="flex items-center gap-3 font-semibold">
                              <Art i={providers.indexOf(v)} size={32} />
                              {v}
                            </div>
                          ) : page === 1 && k === 3 ? (
                            <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">
                              ● {v}
                            </span>
                          ) : page === 1 && k === 1 ? (
                            <Button
                              variant="link"
                              className="h-auto px-0 whitespace-normal text-left"
                              aria-label={"Inspect " + row[0] + " " + v}
                              onClick={() => {
                                navigate(2);
                                filter(providers.indexOf(row[0]));
                                scopeAccount(v);
                              }}
                            >
                              {v}
                              <ChevronRight />
                            </Button>
                          ) : (
                            v
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {!directory.length && (
                <p role="status" className="text-sm text-muted-foreground">
                  No matching records. Try a different search.
                </p>
              )}
            </Card>
          )}
          {page === 7 && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              {!org && (
                <form
                  className="flex flex-wrap items-center gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const name = query.trim();
                    if (name && !projects[org].includes(name)) {
                      setProjects([[...projects[0], name], projects[1]]);
                      search("");
                    }
                  }}
                >
                  <Input
                    className="h-10 w-auto min-w-32 flex-1 bg-white"
                    required
                    placeholder="New project name"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <Button
                    type="submit"
                    className="cursor-pointer h-10 px-4 shadow-xs"
                  >
                    Create project
                  </Button>
                </form>
              )}
              {projects[org].map((n) => (
                <p className="text-sm leading-relaxed text-slate-600" key={n}>
                  {n}
                </p>
              ))}
              <span className="text-xs text-muted-foreground">
                Demo projects stay in this browser until you reset the demo.
              </span>
            </Card>
          )}
          {detail >= 0 && (
            <dialog
              className="fixed inset-0 z-50 m-auto w-[min(420px,90vw)] space-y-4 rounded-xl bg-white p-6 shadow-[0_0_0_100vmax_#11152b66] [&>button:first-child]:float-right"
              aria-label="Recommendation details"
              ref={(dialog) => {
                if (dialog && !dialog.open) dialog.showModal();
              }}
              onCancel={() => open(-1)}
            >
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                aria-label="Close"
                onClick={() => open(-1)}
              >
                <X />
              </Button>
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                {providers[detail]} ·{" "}
                {page === 5 ? "Storage access" : title[detail]}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {page === 5
                  ? "Review anonymous access and confirm that public containers are intentional."
                  : [
                      "Compare peak CPU and memory usage over 30 days before selecting smaller EC2 instances.",
                      "Review access frequency and retrieval fees before moving blobs to a cooler tier.",
                      "Confirm ownership and snapshot requirements before retiring idle persistent disks.",
                    ][detail]}
              </p>
              <Button
                disabled={lab.viewer}
                onClick={() => {
                  if (!lab.exists(proposal)) lab.submit(proposal);
                  navigate(10);
                }}
              >
                {lab.viewer
                  ? "Viewer access"
                  : lab.exists(proposal)
                    ? "View request"
                    : "Request approval"}
              </Button>
              <Button
                variant="outline"
                className="cursor-pointer h-10 px-4 shadow-xs"
                onClick={() => {
                  filter(detail);
                  navigate(2);
                }}
              >
                Browse inventory
              </Button>
            </dialog>
          )}
          {titleOfPage === "Infrastructure workspaces" && <IaC {...studio} />}
          <Workflow key={"workflow-" + org + "-" + page} {...studio} />
          <ServiceLabs key={"services-" + org + "-" + page} {...studio} />
          <WorkspaceBar key={"bar-" + org} pages={pages} {...studio} />
        </article>
      </main>
    </div>
  );
}
