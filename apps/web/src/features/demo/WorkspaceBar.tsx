import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Pin, Settings2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Pick, type StudioProps } from "./Plans";
import { clouds } from "./useLab";
type Dashboard = { name: string; metrics: string[] };
export function WorkspaceBar({
  lab,
  go,
  title,
  pages,
}: StudioProps & { pages: string[] }) {
  const [open, toggle] = useState(false),
    [name, rename] = useState(""),
    [selected, pick] = useState<string[]>(["Budget"]);
  const s = lab.settings,
    tabs: string[] = JSON.parse(s.pinnedPages || "[]"),
    boards: Dashboard[] = JSON.parse(s.boards || "[]");
  const current = boards.find((b) => b.name === s.board);
  const locale = s.locale || "en-US";
  const spanish = locale === "es-ES";
  const format = (n: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  const metrics: Record<string, string> = {
    Budget: format(lab.budget),
    Pending: String(lab.pending.length),
    Approved: String(lab.applied.length),
    Incident: s.incident || "None",
    ...Object.fromEntries(
      clouds.map((c, i) => [
        c,
        format(
          lab.applied
            .filter((a) => a.cloud === i)
            .reduce((n, a) => n + a.cost, 0),
        ),
      ]),
    ),
  };
  const pinned = tabs.includes(title);
  const help =
    title === "Resources"
      ? "Select a row, choose Manage resource and stop it before resizing."
      : title === "Approvals"
        ? "Check the project and estimated cost before approving. Remove migration targets before their source."
        : title === "Database studio"
          ? "Use a SQLite checkpoint to preserve your practice tables across reloads."
          : title === "Storage explorer"
            ? "Files here are temporary. Use Operations center → Object vault for persistent sample files."
            : "Open Operations center to try guided exercises. Preview plans require a decision in Approvals. Use only non-sensitive sample values.";
  return (
    <>
      <nav
        aria-label="Workspace shortcuts"
        className="flex flex-wrap items-center gap-2"
      >
        <Button
          size="sm"
          variant="ghost"
          disabled={lab.viewer || (!pinned && tabs.length >= 8)}
          onClick={() =>
            lab.save({
              pinnedPages: JSON.stringify(
                pinned ? tabs.filter((t) => t !== title) : [...tabs, title],
              ),
            })
          }
        >
          <Pin />
          {pinned
            ? spanish
              ? "Desfijar"
              : "Unpin page"
            : spanish
              ? "Fijar"
              : "Pin page"}
        </Button>
        {tabs.map((t) => (
          <Button
            size="sm"
            key={t}
            aria-label={"Visit pinned " + t}
            aria-current={t === title ? "page" : undefined}
            variant={t === title ? "secondary" : "outline"}
            onClick={() => go(pages.indexOf(t))}
          >
            {t}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => toggle(true)}>
          <Settings2 />
          {spanish ? "Personalizar" : "Customize workspace"}
        </Button>
        {s.notify === "on" && lab.pending.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => go(10)}>
            {lab.pending.length} pending reviews
          </Button>
        )}
      </nav>
      {current && title === "Overview" && (
        <section
          aria-label={current.name}
          className="rounded-xl border bg-card p-4"
        >
          <strong>{current.name}</strong>
          <div className="mt-2 flex flex-wrap gap-5">
            {current.metrics.map((k) => (
              <div key={k} className="grid gap-1">
                <span className="text-xs text-muted-foreground">{k}</span>
                <b>{metrics[k]}</b>
              </div>
            ))}
          </div>
        </section>
      )}
      <Dialog open={open} onOpenChange={toggle}>
        <DialogContent
          className={
            "max-h-[90dvh] overflow-auto " +
            (s.dark === "on" ? "dark bg-background text-foreground" : "")
          }
        >
          <DialogTitle>Workspace settings · {title}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
          <Pick
            name="Dashboard locale"
            options={["en-US", "en-IN", "es-ES", "de-DE"]}
            value={locale}
            change={(locale) => lab.save({ locale })}
          />
          {Object.entries({
            notify: "Approval notifications",
            alerts: "Incident reminders",
            dark: "Dark theme",
          }).map(([key, label]) => (
            <label className="flex items-center gap-3 text-sm" key={key}>
              <Switch
                disabled={lab.viewer}
                checked={s[key] === "on"}
                onCheckedChange={(v) => lab.save({ [key]: v ? "on" : "off" })}
              />
              {label}
            </label>
          ))}
          <strong>Custom overview</strong>
          <p className="text-sm">
            Provider totals show monthly impact of approved changes.
          </p>
          {boards.length > 0 && (
            <Pick
              name="Active dashboard"
              value={s.board || "Default"}
              options={["Default", ...boards.map((b) => b.name)]}
              change={(board) => lab.save({ board })}
            />
          )}
          <Input
            aria-label="Dashboard name"
            placeholder="Dashboard name"
            maxLength={36}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2 text-sm">
            {Object.keys(metrics).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <Switch
                  checked={selected.includes(k)}
                  onCheckedChange={(v) =>
                    pick(v ? [...selected, k] : selected.filter((x) => x !== k))
                  }
                />
                {k}
              </label>
            ))}
          </div>
          <Button
            disabled={
              lab.viewer ||
              !selected.length ||
              !name.trim() ||
              name.trim() === "Default"
            }
            onClick={() => {
              const board = name.trim();
              lab.save({
                boards: JSON.stringify(
                  [
                    { name: board, metrics: selected },
                    ...boards.filter((b) => b.name !== board),
                  ].slice(0, 8),
                ),
                board,
              });
              toggle(false);
              go(0);
            }}
          >
            Save dashboard
          </Button>
          {current && (
            <Button
              disabled={lab.viewer}
              variant="outline"
              onClick={() =>
                lab.save({
                  board: "Default",
                  boards: JSON.stringify(boards.filter((b) => b !== current)),
                })
              }
            >
              Remove dashboard
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
