"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Card } from "@/components/ui/card";

import { useEffect, useState, useRef } from "react";
import { Send, Sparkles, ChartColumn, Clock, ChevronRight } from "lucide-react";

import { Props, Turn, errorText } from "./model";
import { Draft } from "./Draft";
import { Queue } from "./Queue";
export default function Assistant(props: Props) {
  const { org, api, approvals, navigate } = props;
  const { admin, finance, write } = org.permissions;
  const compute = org.sandbox && write;
  const [agent, choose] = useState("cloud"),
    [turns, set] = useState<Turn[]>([]),
    [prompt, type] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [revision, refresh] = useState(0),
    [draft, edit] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const path = "orgs/" + org.id + "/agents/chat";
  useEffect(() => {
    if (approvals) return;
    let active = true;
    api<Turn[]>(path + "?agent=" + agent)
      .then((rows) => {
        if (active) {
          set(rows);
          wait(false);
        }
      })
      .catch((e) => {
        if (active) {
          fail(errorText(e));
          wait(false);
        }
      });
    return () => {
      active = false;
    };
  }, [api, agent, path, approvals, revision]);
  useEffect(() => {
    const node = end.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [turns, draft]);
  if (approvals) return <Queue props={props} admin={admin} />;
  const fin = agent === "finops";
  const examples = fin
    ? [
        "Compare cloud costs over 30 days",
        "Show spend by project",
        "Check budget alerts",
        "Review idle resources",
        "Propose a budget",
      ]
    : [
        "Summarize cloud inventory",
        "Check sync health",
        "Show Azure resources",
        ...(compute ? ["Stop a sandbox instance"] : []),
      ];
  async function ask(message: string) {
    if (!message.trim() || busy) return;
    wait(true);
    fail("");
    edit("");
    try {
      await api(path, "POST", { agent, message });
      type("");
      refresh((n) => n + 1);
    } catch (e) {
      fail(errorText(e));
      wait(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-wrap items-center gap-3 gap-2 [&>button:last-child]:ml-auto">
        {["cloud", ...(finance ? ["finops"] : [])].map((v) => (
          <Button
            variant="outline"
            className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
            key={v}
            disabled={busy}
            aria-pressed={agent === v}
            onClick={() => {
              if (v !== agent) {
                wait(true);
                set([]);
                edit("");
                fail("");
                choose(v);
              }
            }}
          >
            {v === "cloud" ? <Sparkles size={16} /> : <ChartColumn size={16} />}
            {v === "cloud" ? "Cloud assistant" : "FinOps agent"}
          </Button>
        ))}
        <Button
          variant="outline"
          className="cursor-pointer h-9 aria-pressed:border-indigo-300 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
          onClick={() => navigate(8)}
        >
          Review requests <ChevronRight size={15} />
        </Button>
      </section>
      <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6 sm:h-[max(500px,calc(100dvh-245px))]">
        <section className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
            {fin ? "Spend and optimization" : "Multi-cloud workspace"}
          </h2>
          <span className="text-xs text-muted-foreground">
            {org.sandbox ? "Rig · mock" : "Rig · authorized tools"}
          </span>
          {!!turns.length && (
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              disabled={busy}
              onClick={async () => {
                if (
                  confirm(
                    "Clear this conversation? Approval records are retained.",
                  )
                ) {
                  try {
                    await api(path + "?agent=" + agent, "DELETE");
                    set([]);
                    edit("");
                  } catch (e) {
                    fail(errorText(e));
                  }
                }
              }}
            >
              Clear chat
            </Button>
          )}
        </section>
        <div
          className="min-h-52 flex-1 overflow-y-auto border-y border-border py-5 pr-2"
          ref={end}
        >
          {!turns.length && (
            <div className="mx-auto my-12 max-w-md space-y-3 text-center [&>svg]:mx-auto [&>svg]:size-14 [&>svg]:rounded-2xl [&>svg]:bg-indigo-50 [&>svg]:p-3 [&>svg]:text-primary">
              <Sparkles />
              <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
                {fin
                  ? "Where is your cloud budget going?"
                  : "What would you like to check?"}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {fin
                  ? "Compare provider costs, inspect project allocations or draft a budget."
                  : "Check inventory and sync status across AWS, Azure and Google Cloud."}
              </p>
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id}>
              <div className="mt-4 mb-3 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-5 py-3 text-white">
                {t.question}
              </div>
              <div className="max-w-3xl space-y-2 rounded-2xl rounded-bl-sm bg-slate-50 px-5 py-4 [&>span]:font-medium [&>span]:text-primary">
                <span className="text-xs text-muted-foreground">
                  {t.model} · {t.tool.replaceAll("_", " ")}
                </span>
                <p className="text-sm leading-relaxed text-slate-600">
                  {t.message}
                </p>
                {t.lines.map((line, i) => (
                  <div
                    className="border-t border-slate-200 pt-2 text-sm"
                    key={i}
                  >
                    {line}
                  </div>
                ))}
                {t.draft && (
                  <Button
                    className="cursor-pointer h-10 px-4 shadow-xs"
                    onClick={() => edit(t.draft!)}
                  >
                    Prepare request
                  </Button>
                )}
              </div>
            </div>
          ))}
          {draft && <Draft kind={draft} props={props} close={() => edit("")} />}
          {busy && (
            <p className="text-sm leading-relaxed text-slate-600">
              Checking authorized data…
            </p>
          )}
        </div>
        {error && (
          <p
            className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
            role="alert"
          >
            {error}
          </p>
        )}
        <section className="flex flex-wrap items-center gap-3 gap-2">
          {examples.map((q) => (
            <Button
              variant="outline"
              className="cursor-pointer h-8 text-xs text-primary"
              key={q}
              disabled={busy}
              onClick={() => ask(q)}
            >
              {q}
            </Button>
          ))}
        </section>
        <form
          className="flex flex-wrap items-center gap-3 flex-nowrap"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(prompt);
          }}
        >
          <Input
            className="h-10 w-auto min-w-32 flex-1 bg-white"
            aria-label="Ask assistant"
            maxLength={1500}
            value={prompt}
            onChange={(e) => type(e.target.value)}
            placeholder={
              fin
                ? "Ask about costs or budgets…"
                : "Ask about your cloud accounts…"
            }
          />
          <Button
            type="submit"
            className="cursor-pointer h-10 px-4 shadow-xs"
            disabled={busy || !prompt.trim()}
          >
            <Send size={16} />
            Send
          </Button>
        </form>
        <span className="text-xs text-muted-foreground">
          <Clock size={12} /> Answers use saved snapshots. Never paste
          credentials. Changes require a separate reviewer.
        </span>
      </Card>
    </div>
  );
}
