import { Matrix } from "./ProviderArt";
import { useState } from "react";
import { CheckCircle2, Star, ArrowUpRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Choice } from "./Choice";
import { core, coreOrder, tools, recipes, catalog } from "./catalog";
import { type Lab } from "./useLab";

export function Explorer({
  launch,
  lab,
  go,
  pages,
}: {
  lab: Lab;
  launch: (i: number, id: number) => void;
  go: (id: number) => void;
  pages: string[];
}) {
  const [query, search] = useState(""),
    [group, filter] = useState("All categories");
  const list = [
    ...coreOrder.map((id, i) => ({
      id,
      title: pages[id],
      hint: core[i],
      category: "Workspace",
      preview: false,
    })),
    ...tools.map(([title, hint, category], i) => ({
      title,
      hint,
      category,
      id: catalog + 1 + i,
      preview: false,
    })),
    ...recipes.map((r, i) => ({
      id: catalog + 1 + tools.length + i,
      title: r.title,
      category: r.group,
      hint: r.native.join(" · "),
      preview: true,
    })),
  ];
  const visible = list.filter(
    (t) =>
      (group === "All categories" ||
        group === t.category ||
        (group === "Favorites" && lab.pinned.includes(t.title))) &&
      [t.title, t.hint, t.category]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function open(t: (typeof list)[number]) {
    lab.visit(t.title);
    go(t.id);
  }
  return (
    <>
      <Card className="border p-3 shadow-none ring-0">
        <div className="flex flex-wrap items-center gap-2">
          <Search size={18} />
          <Input
            aria-label="Search all services"
            className="min-w-40 flex-1"
            placeholder="Search by task, product or provider service"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <Choice
            compact
            label="Category"
            value={group}
            onChange={filter}
            options={[
              "All categories",
              "Favorites",
              ...new Set(list.map((t) => t.category)),
            ].map((label) => ({ label, value: label }))}
          />
        </div>
        {!!lab.recent.length && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            Recently opened
            {lab.recent.map((title) => (
              <Button
                variant="secondary"
                size="sm"
                key={title}
                onClick={() => go(pages.indexOf(title))}
              >
                {title}
              </Button>
            ))}
          </div>
        )}
      </Card>
      {group === "All categories" && <Matrix query={query} open={launch} />}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <h2 className="font-semibold">All {list.length} demo experiences</h2>
        <span className="text-xs text-muted-foreground">
          Plan previews use sample pricing and local approvals.
        </span>
      </div>
      <div
        className={
          lab.compact
            ? "grid gap-2"
            : "grid gap-3 md:grid-cols-2 xl:grid-cols-3"
        }
      >
        {visible.map((t) => (
          <div
            key={t.id}
            className="flex items-start rounded-xl border border-border bg-white p-2 shadow-xs transition-colors hover:border-indigo-300"
          >
            <div className="relative flex min-w-0 flex-1 items-start gap-2 rounded-lg p-2 focus-within:ring-2 focus-within:ring-ring">
              <CheckCircle2 className="mt-1 shrink-0 text-teal-600" size={17} />
              <div className="grid gap-1">
                <span
                  id={"category-" + t.id}
                  className="text-xs font-medium text-indigo-700"
                >
                  {t.category} · {t.preview ? "Plan preview" : "Interactive"}
                </span>
                <button
                  aria-label={"Explore " + t.title}
                  aria-describedby={
                    "category-" + t.id + (lab.compact ? "" : " hint-" + t.id)
                  }
                  className="cursor-pointer text-left text-sm font-semibold after:absolute after:inset-0"
                  onClick={() => open(t)}
                >
                  {t.title} <ArrowUpRight size={14} className="inline" />
                </button>
                {!lab.compact && (
                  <span
                    id={"hint-" + t.id}
                    className="text-xs leading-relaxed text-slate-500"
                  >
                    {t.hint}
                  </span>
                )}
              </div>
            </div>{" "}
            {!lab.viewer && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Favorite " + t.title}
                aria-pressed={lab.pinned.includes(t.title)}
                onClick={() => lab.bookmark(t.title)}
              >
                <Star
                  className={
                    lab.pinned.includes(t.title)
                      ? "fill-amber-400 text-amber-500"
                      : "text-slate-400"
                  }
                />
              </Button>
            )}
          </div>
        ))}
        {!visible.length && (
          <p className="text-sm">
            No matches. Try another category or favorite a service first.
          </p>
        )}
      </div>
    </>
  );
}
