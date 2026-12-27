"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { useState, useEffect } from "react";
import {
  Layers,
  Folder,
  Users,
  Building2,
  LogOut,
  Menu,
  LayoutDashboard,
  Plus,
} from "lucide-react";

import { SignIn } from "../auth/SignIn";
import { Security } from "../auth/Security";
import Billing from "../billing/Billing";
import { ShieldCheck, CreditCard } from "lucide-react";
import CloudWorkspace from "../cloud/CloudWorkspace";
import ControlPlane from "../cloud/ControlPlane";
import { SlidersHorizontal } from "lucide-react";
import FinOps from "../finops/FinOps";
import Assistant from "../assistant/Assistant";
import { Sparkles, ClipboardCheck } from "lucide-react";
import { Cloud, Boxes, ChartColumn } from "lucide-react";

import { api } from "@/lib/api";
import { fields } from "@/lib/forms";
import { workspace, Workspace, Project, Org } from "./model";
import { Projects } from "./Projects";
import { Team } from "./Team";
import { DirectoryPage } from "./DirectoryPage";
const views = [
  "Overview",
  "Projects",
  "Team",
  "Organization",
  "Cloud accounts",
  "Resources",
  "Cost analysis",
  "AI assistant",
  "Approvals",
];
const symbols = [
  LayoutDashboard,
  Folder,
  Users,
  Building2,
  Cloud,
  Boxes,
  ChartColumn,
  Sparkles,
  ClipboardCheck,
];
export default function Page() {
  const [data, set] = useState<Workspace>(),
    [busy, wait] = useState(true),
    [message, tell] = useState(""),
    [view, go] = useState(0),
    [edit, select] = useState<Project>(),
    [menu, toggle] = useState(false),
    [invite, join] = useState(""),
    [reset, setReset] = useState(""),
    [challenge, setChallenge] = useState(""),
    [verify, code] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const cloudReturn = location.hash === "#cloud-accounts";
    if (params.has("invite"))
      localStorage.setItem("invitation", params.get("invite")!);
    const v = params.get("verify");
    const recovery = params.get("reset");
    const query = new URLSearchParams(location.search);
    const callback =
      query.has("state") && (query.has("code") || query.has("error"));
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      if (cloudReturn) go(4);
      if (location.hash || callback)
        history.replaceState(history.state, "", location.pathname);
      join(localStorage.getItem("invitation") || "");
      if (recovery) {
        setReset(recovery);
        wait(false);
        return;
      }
      if (v) {
        code(v);
        wait(false);
        return;
      }
      try {
        if (callback) {
          if (query.has("error"))
            throw new Error("Single sign-on was cancelled or denied.");
          const response = await api<{ challenge?: string }>(
            "auth/sso/exchange",
            "POST",
            { state: query.get("state"), code: query.get("code") },
          );
          if (response.challenge) {
            setChallenge(response.challenge);
            return;
          }
        }
        const result = await workspace(localStorage.getItem("org") || "");
        if (active) set(result);
      } catch (e) {
        if (active && e instanceof Error && e.message !== "Please sign in")
          tell(e.message);
      } finally {
        if (active) wait(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const org = data?.org,
    base = "orgs/" + org?.id,
    owner = !!org?.permissions.owner,
    admin = !!org?.permissions.admin,
    write = !!org?.permissions.write;
  function navigate(i: number) {
    go(i);
    select(undefined);
    toggle(false);
    tell("");
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    tell("");
    try {
      await fn();
    } catch (e) {
      const m = e instanceof Error ? e.message : "Request failed";
      if (m === "Please sign in") set(undefined);
      tell(m);
    } finally {
      wait(false);
    }
  }
  async function load(id?: string) {
    const result = await workspace(id);
    set(result);
    select(undefined);
    localStorage.setItem("org", result.org?.id || "");
  }
  function mutate(
    path: string,
    method: string,
    body?: unknown,
    notice = "Changes saved",
  ) {
    run(async () => {
      await api(base + path, method, body);
      await load(org?.id);
      tell(notice);
    });
  }
  const status = message && (
    <p
      className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
      role="status"
    >
      {message}
    </p>
  );
  const brand = (
    <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
      <Layers size={29} />
      InfraMesh
    </strong>
  );
  if (!data)
    return (
      <SignIn
        brand={brand}
        status={status}
        busy={busy}
        verify={verify}
        reset={reset}
        setReset={setReset}
        challenge={challenge}
        setChallenge={setChallenge}
        code={code}
        invite={invite}
        run={run}
        tell={tell}
        onAuthenticated={async () => {
          await load(localStorage.getItem("org") || "");
          navigate(0);
        }}
      />
    );
  const create = (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(e) => {
        const body = fields(e);
        run(async () => {
          const r = await api<Org>("organizations", "POST", body);
          await load(r.id);
          navigate(0);
        });
      }}
    >
      <Input
        className="h-10 w-auto min-w-32 flex-1 bg-white"
        required
        maxLength={100}
        name="name"
        placeholder="Organization name"
      />
      <Button type="submit" className="cursor-pointer h-10 px-4 shadow-xs">
        <Plus size={16} />
        Create organization
      </Button>
    </form>
  );
  return (
    <div
      className="min-h-dvh aria-busy:[&_button]:pointer-events-none"
      aria-busy={busy}
    >
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-60 flex-col gap-1 overflow-y-auto bg-[#171a30] px-4 py-6 text-slate-300 lg:flex [&>strong]:mb-6 [&>strong]:px-2 [&>strong]:text-white [&>strong>svg]:text-indigo-300",
          menu ? "flex" : "hidden",
        )}
      >
        {brand}
        {org && (
          <label className="flex items-center gap-2 rounded-xl bg-white/10 px-3">
            <Building2 size={18} />
            <select
              className="h-11 min-w-0 flex-1 cursor-pointer bg-transparent text-sm text-white [&>option]:text-slate-900"
              aria-label="Switch organization"
              value={org.id}
              onChange={(e) => {
                const id = e.target.value;
                run(async () => {
                  await load(id);
                  navigate(0);
                });
              }}
            >
              {data.orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <small className="mt-5 mb-1 block px-3 text-[10px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
          Workspace
        </small>
        {org &&
          views.map((v, i) => {
            if (i === 6 && !org.permissions.finance) return null;
            const Icon = symbols[i];
            return (
              <Button
                variant="ghost"
                key={v}
                className={cn(
                  "cursor-pointer h-10 w-full justify-start gap-3 px-3 font-normal hover:bg-white/10 hover:text-white",
                  view === i
                    ? "bg-indigo-600 text-white hover:bg-indigo-500"
                    : "text-slate-300",
                )}
                onClick={() => navigate(i)}
              >
                <Icon size={17} />
                {v}
              </Button>
            );
          })}
        {org && (
          <Button
            variant="ghost"
            className={cn(
              "h-10 w-full justify-start gap-3 px-3 font-normal text-white hover:bg-white/10 hover:text-white",
              view === 11 && "bg-indigo-600",
            )}
            onClick={() => navigate(11)}
          >
            <SlidersHorizontal size={17} />
            Control plane
          </Button>
        )}
        {org && (
          <Button
            variant="ghost"
            className={cn(
              "h-10 w-full justify-start gap-3 px-3 font-normal text-white hover:bg-white/10 hover:text-white",
              view === 10 && "bg-indigo-600",
            )}
            onClick={() => navigate(10)}
          >
            <CreditCard size={17} />
            Billing & setup
          </Button>
        )}
        <Button
          variant="ghost"
          className={cn(
            "h-10 w-full justify-start gap-3 px-3 font-normal text-white hover:bg-white/10 hover:text-white",
            view === 9 && "bg-indigo-600",
          )}
          onClick={() => navigate(9)}
        >
          <ShieldCheck size={17} />
          Account security
        </Button>
        <footer className="mt-auto flex items-center gap-3 px-3 pt-7 pb-3 text-sm text-slate-100 [&_span]:text-slate-400">
          <b className="grid size-9 place-items-center rounded-full bg-indigo-100 text-indigo-700">
            {data.me.name[0]}
          </b>
          <div>
            {data.me.name}
            <br />
            <span className="text-xs text-muted-foreground">{org?.role}</span>
          </div>
        </footer>
        <Button
          variant="ghost"
          className="cursor-pointer h-10 w-full justify-start gap-3 px-3 font-normal hover:bg-white/10 hover:text-white"
          onClick={() =>
            run(async () => {
              await api("auth/logout", "POST");
              set(undefined);
              navigate(0);
            })
          }
        >
          <LogOut size={16} />
          Sign out
        </Button>
      </aside>
      {menu && (
        <Button
          variant="ghost"
          className="cursor-pointer fixed inset-0 z-30 h-full w-full rounded-none bg-slate-950/50 hover:bg-slate-950/50 lg:hidden"
          onClick={() => toggle(false)}
          aria-label="Close"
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
          {org?.name || "Getting started"}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {org?.sandbox && (
              <Badge className="h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
                Development · Mock data
              </Badge>
            )}
            <Badge className="h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
              {data.me.email}
            </Badge>
          </div>
        </header>
        <article className="mx-auto flex max-w-[1500px] flex-col gap-5 px-4 py-6 sm:px-[3.5%] sm:py-8">
          {status}
          {invite && (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                Organization invitation
              </h2>
              <section className="flex flex-wrap items-center gap-3">
                <Button
                  className="cursor-pointer h-10 px-4 shadow-xs"
                  onClick={() =>
                    run(async () => {
                      const r = await api<Org>("invitations/accept", "POST", {
                        token: invite,
                      });
                      localStorage.removeItem("invitation");
                      join("");
                      await load(r.id);
                      navigate(0);
                    })
                  }
                >
                  Accept invitation
                </Button>
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  onClick={() => {
                    join("");
                    localStorage.removeItem("invitation");
                  }}
                >
                  Dismiss
                </Button>
              </section>
            </Card>
          )}
          {view === 11 && org ? (
            <ControlPlane
              key={org.id}
              org={org}
              orgs={data.orgs}
              switchTo={(id) =>
                run(async () => {
                  await load(id);
                  navigate(11);
                })
              }
            />
          ) : view === 9 ? (
            <Security
              key={data.me.id}
              email={data.me.email}
              signedOut={() => {
                set(undefined);
                navigate(0);
                tell("Password updated. Sign in again.");
              }}
            />
          ) : !org ? (
            <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
              <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
                Create your first organization
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                Invite colleagues and group projects by environment.
              </p>
              {create}
            </Card>
          ) : view === 10 && org ? (
            <>
              <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
                Billing & setup
              </h1>
              <Billing
                key={org.id}
                org={org.id}
                owner={owner}
                api={api}
                navigate={navigate}
              />
            </>
          ) : (
            <>
              <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
                {view === 0 ? "Workspace overview" : views[view]}
              </h1>
              {view === 0 && (
                <div className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
                  {[data.projectCount, data.memberCount, data.orgs.length].map(
                    (n, i) => {
                      const Icon = symbols[i + 1];
                      return (
                        <Button
                          variant="ghost"
                          className="cursor-pointer grid h-auto justify-items-start gap-2 rounded-2xl border border-border bg-white p-4 text-left shadow-xs hover:bg-indigo-50 sm:p-5 [&>div]:flex [&>div]:items-center [&>div]:gap-2 [&>div]:text-slate-600 [&>strong]:text-3xl"
                          key={i}
                          onClick={() => navigate(i + 1)}
                        >
                          <div>
                            <i className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-primary">
                              <Icon size={18} />
                            </i>
                            {
                              ["Projects", "Team members", "My organizations"][
                                i
                              ]
                            }
                          </div>
                          <strong className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                            {n}
                          </strong>
                        </Button>
                      );
                    },
                  )}
                </div>
              )}
              {view === 6 && <FinOps key={org.id} org={org.id} api={api} />}
              {view >= 7 && (
                <Assistant
                  key={org.id + view}
                  org={org}
                  api={api}
                  projects={data.projects}
                  approvals={view === 8}
                  navigate={navigate}
                />
              )}
              {(view === 0 || view === 4 || view === 5) && (
                <CloudWorkspace
                  key={org.id + view}
                  org={org}
                  view={view}
                  navigate={navigate}
                  api={api}
                />
              )}

              {view === 0 && (
                <Projects
                  view={view}
                  write={write}
                  admin={admin}
                  edit={edit}
                  select={select}
                  org={org}
                  run={run}
                  load={load}
                  tell={tell}
                  navigate={navigate}
                  mutate={mutate}
                  data={data}
                />
              )}
              {view === 1 && (
                <DirectoryPage key={org.id} workspace={data} section="projects">
                  {(page) => (
                    <Projects
                      view={view}
                      write={write}
                      admin={admin}
                      edit={edit}
                      select={select}
                      org={org}
                      run={run}
                      load={load}
                      tell={tell}
                      navigate={navigate}
                      mutate={mutate}
                      data={page}
                    />
                  )}
                </DirectoryPage>
              )}
              {view === 2 && (
                <DirectoryPage key={org.id} workspace={data} section="team">
                  {(page) => (
                    <Team
                      assignable={org.permissions.assignable}
                      data={page}
                      admin={admin}
                      owner={owner}
                      mutate={mutate}
                    />
                  )}
                </DirectoryPage>
              )}
              {view === 3 && (
                <>
                  <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
                    <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                      {org.name}
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-600">
                      Your role is {org.role}.
                    </p>
                    {owner && (
                      <form
                        className="flex flex-wrap items-center gap-3"
                        onSubmit={(e) => mutate("", "PATCH", fields(e))}
                      >
                        <Input
                          className="h-10 w-auto min-w-32 flex-1 bg-white"
                          name="name"
                          required
                          maxLength={100}
                          defaultValue={org.name}
                        />
                        <Button
                          type="submit"
                          className="cursor-pointer h-10 px-4 shadow-xs"
                        >
                          Rename
                        </Button>
                        <Button
                          variant="ghost"
                          className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                          type="button"
                          onClick={() => {
                            if (
                              prompt(
                                "This deletes all projects and memberships. Type the organization name to confirm.",
                              ) === org.name
                            )
                              run(async () => {
                                await api(base, "DELETE");
                                await load();
                                navigate(0);
                              });
                          }}
                        >
                          Delete organization
                        </Button>
                      </form>
                    )}
                  </Card>
                  <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
                    <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                      New organization
                    </h2>
                    {create}
                  </Card>
                </>
              )}
            </>
          )}
        </article>
      </main>
    </div>
  );
}
