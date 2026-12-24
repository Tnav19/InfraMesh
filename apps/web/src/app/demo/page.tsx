"use client";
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

import { useState } from "react";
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
  Building2,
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
  const [projects, setProjects] = useState([
    ["E-commerce", "Internal tools"],
    ["Analytics"],
  ]);
  const names = ["Acme Tech", "Orbit Labs"];
  const rows = providers
    .map((name, i) => ({
      name,
      i,
      cost: (org ? [2120, 840, 620] : [6240, 3744, 2496])[i],
      count: (org ? [210, 73, 44] : [624, 386, 238])[i],
      accounts: (org ? [1, 1, 1] : [4, 2, 2])[i],
      saving: (org ? [240, 90, 60] : [840, 960, 540])[i],
    }))
    .filter((r) => provider < 0 || provider === r.i);
  const sum = (key: "cost" | "count" | "accounts" | "saving") =>
    rows.reduce((n, r) => n + r[key], 0);
  const days = daily.slice(-period),
    total = daily.reduce((a, b) => a + b),
    cost = (sum("cost") * days.reduce((a, b) => a + b)) / total;
  const inventory = rows.flatMap((r) =>
    Array.from({ length: r.count }, (_, i) => [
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
      projects[org][i % projects[org].length],
    ]),
  );
  const accounts = rows.flatMap((r) =>
    Array.from({ length: r.accounts }, (_, i) => [
      r.name,
      names[org] + " " + ["Production", "Staging", "Development", "Shared"][i],
      String(
        Math.floor(r.count / r.accounts) + (i < r.count % r.accounts ? 1 : 0),
      ),
      "Connected",
    ]),
  );
  function navigate(i: number) {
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
  const findings = rows.filter((r) => page !== 5 || r.i === 1);
  return (
    <div>
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-60 flex-col gap-1 overflow-y-auto bg-[#171a30] px-4 py-6 text-slate-300 lg:flex [&>strong]:mb-6 [&>strong]:px-2 [&>strong]:text-white [&>strong>svg]:text-indigo-300",
          menu ? "flex" : "hidden",
        )}
      >
        <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Layers size={29} />
          InfraMesh
        </strong>
        <label className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
          <Building2 size={19} />
          <select
            className="h-11 min-w-0 flex-1 cursor-pointer bg-transparent text-sm text-white [&>option]:text-slate-900"
            aria-label="Organization"
            value={org}
            onChange={(e) => {
              switchOrg(+e.target.value);
              filter(-1);
              navigate(0);
            }}
          >
            {names.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {pages.map((p, i) => {
          const Icon = icons[i];
          return (
            <div key={p}>
              {[0, 3, 7].includes(i) && (
                <small className="mt-5 mb-1 block px-3 text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                  {i === 0
                    ? "Workspace"
                    : i === 3
                      ? "Insights"
                      : "Organization"}
                </small>
              )}
              <Button
                variant="ghost"
                className={cn(
                  "cursor-pointer h-10 w-full justify-start gap-3 px-3 font-normal hover:bg-white/10 hover:text-white",
                  page === i
                    ? "bg-indigo-600 text-white hover:bg-indigo-500"
                    : "text-slate-300",
                )}
                onClick={() => navigate(i)}
              >
                <Icon size={18} />
                {p}
              </Button>
            </div>
          );
        })}
        <footer className="mt-auto flex items-center gap-3 px-3 pt-7 pb-3 text-sm text-slate-100 [&_span]:text-slate-400">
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
      </aside>
      {menu && (
        <Button
          variant="ghost"
          className="cursor-pointer fixed inset-0 z-30 h-full w-full rounded-none bg-slate-950/50 hover:bg-slate-950/50 lg:hidden"
          aria-label="Close navigation"
          onClick={() => toggle(false)}
        />
      )}
      <main className="min-h-screen lg:ml-60">
        <header className="flex min-h-16 flex-wrap items-center gap-3 border-b border-border bg-white px-[3.5%] py-3 text-sm text-slate-600">
          <Button
            variant="ghost"
            className="cursor-pointer size-9 lg:hidden"
            onClick={() => toggle(true)}
            aria-label="Menu"
          >
            <Menu />
          </Button>
          {names[org]} <ChevronRight size={15} /> {pages[page]}
          <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
            Demo data
          </Badge>
        </header>
        <article className="mx-auto flex max-w-[1500px] flex-col gap-5 px-4 py-6 sm:px-[3.5%] sm:py-8">
          <section className="flex flex-wrap items-center gap-3">
            <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
              {page === 0 ? "Cloud overview" : pages[page]}
            </h1>
            {page < 7 && (
              <>
                <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                  <Cloud size={16} />
                  <select
                    className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                    aria-label="Cloud provider"
                    value={provider}
                    onChange={(e) => filter(+e.target.value)}
                  >
                    <option value={-1}>All providers</option>
                    {providers.map((p, i) => (
                      <option value={i} key={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                {[0, 3, 6].includes(page) && (
                  <>
                    <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                      <CalendarDays size={16} />
                      <select
                        className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
                        aria-label="Period"
                        value={period}
                        onChange={(e) => setPeriod(+e.target.value)}
                      >
                        {[30, 14, 7].map((n) => (
                          <option key={n} value={n}>
                            Last {n} days
                          </option>
                        ))}
                      </select>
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
          {[0, 3, 6].includes(page) && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
                {metrics.map(([name, value, Icon, target], i) => (
                  <Button
                    variant="ghost"
                    className="cursor-pointer grid h-auto justify-items-start gap-2 rounded-2xl border border-border bg-white p-4 text-left shadow-xs hover:bg-indigo-50 sm:p-5 [&>div]:flex [&>div]:items-center [&>div]:gap-2 [&>div]:text-slate-600 [&>strong]:text-3xl"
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
                ))}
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
          {[0, 4, 5].includes(page) && (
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
                  No sample findings for this provider.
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
          {(page === 1 || page === 2 || page === 8) && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              <Input
                className="h-10 w-auto min-w-32 flex-1 bg-white"
                placeholder="Search records"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <Table>
                <TableHeader>
                  <TableRow>
                    {(page === 1
                      ? ["Provider", "Account", "Resources", "Status"]
                      : page === 2
                        ? ["Provider", "Resource", "Service", "Project"]
                        : ["Name", "Role"]
                    ).map((h) => (
                      <TableHead className="px-3 text-slate-600" key={h}>
                        {h}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(page === 1
                    ? accounts
                    : page === 2
                      ? inventory
                      : org
                        ? [
                            ["Naveen", "Viewer"],
                            ["Sarah", "Owner"],
                          ]
                        : [
                            ["Naveen", "Owner"],
                            ["John", "Admin"],
                            ["David", "Cloud Engineer"],
                            ["Sarah", "FinOps Analyst"],
                            ["Alex", "Security Analyst"],
                            ["Michael", "Viewer"],
                          ]
                  )
                    .filter((row) =>
                      row.join(" ").toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((row, i) => (
                      <TableRow key={i}>
                        {row.map((v, k) => (
                          <TableCell
                            className="px-3 py-3 whitespace-normal break-words"
                            key={k}
                          >
                            {v}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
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
                Demo projects reset on reload.
              </span>
            </Card>
          )}
          {detail >= 0 && (
            <dialog
              className="fixed inset-0 z-50 m-auto w-[min(420px,90vw)] space-y-4 rounded-xl bg-white p-6 shadow-[0_0_0_100vmax_#11152b66] [&>button:first-child]:float-right"
              open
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
        </article>
      </main>
    </div>
  );
}
