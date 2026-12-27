import { useEffect, useRef, useState } from "react";
import { Search, X, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clouds } from "./useLab";

type Props = {
  pages: string[];
  resources: string[][];
  go: (target: number, provider?: number, resource?: string) => void;
};

export function Jump({ pages, resources, go }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, query] = useState("");
  const [cursor, select] = useState(0);
  function open() {
    if (document.querySelector("dialog[open], [role=dialog][data-open]"))
      return;
    query("");
    select(0);
    dialog.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const term = text.trim().toLowerCase();
  const links = pages.flatMap((name, target) =>
    name.toLowerCase().includes(term)
      ? [{ name, target, scope: "Workspace", provider: -1 }]
      : [],
  );
  if (term)
    links.push(
      ...resources
        .filter((r) => r.join(" ").toLowerCase().includes(term))
        .slice(0, 8)
        .map(([name, id, service]) => ({
          name: id,
          target: 2,
          provider: clouds.indexOf(name),
          scope: name + " · " + service,
        })),
    );
  function follow(index: number) {
    const item = links[index];
    if (!item) return;
    dialog.current?.close();
    if (item.provider >= 0) go(item.target, item.provider, item.name);
    else go(item.target);
  }
  return (
    <>
      <div className="relative hidden text-slate-600 md:block">
        <Button
          className="w-64 xl:w-[322px] justify-start gap-2 pr-14 text-xs text-inherit bg-muted shadow-none"
          variant="outline"
          onClick={open}
          aria-keyshortcuts="Control+k Meta+k"
          aria-label="Search workspace"
        >
          <Search />
          Search workspace
        </Button>
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs"
        >
          Ctrl K
        </kbd>
      </div>
      <dialog
        ref={dialog}
        aria-label="Search workspace"
        className="m-auto w-[min(540px,92vw)] rounded-2xl p-4 shadow-xl backdrop:bg-slate-950/40"
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label="Find a page or resource"
            placeholder="Find a page or resource"
            ref={input}
            value={text}
            onChange={(e) => {
              query(e.target.value);
              select(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") follow(cursor);
              if (
                links.length &&
                (e.key === "ArrowDown" || e.key === "ArrowUp")
              ) {
                e.preventDefault();
                const next =
                  (cursor + (e.key === "ArrowDown" ? 1 : -1) + links.length) %
                  links.length;
                select(next);
                dialog.current
                  ?.querySelectorAll("[data-hit]")
                  [next]?.scrollIntoView({ block: "nearest" });
              }
            }}
          />
          <Button
            variant="ghost"
            aria-label="Close search"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        <div className="sr-only" role="status">
          {links[cursor]
            ? links[cursor].name + ", " + (cursor + 1) + " of " + links.length
            : "No results"}
        </div>
        <div className="mt-3 grid max-h-[54vh] gap-1 overflow-y-auto">
          {links.map(({ name, scope }, i) => (
            <button
              type="button"
              key={i}
              data-hit=""
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 aria-current:bg-indigo-50 aria-current:text-indigo-700"
              aria-current={cursor === i}
              onClick={() => follow(i)}
            >
              <ArrowUpRight size={16} />
              <span className="mr-auto break-all">{name}</span>
              <span className="text-xs text-slate-500">{scope}</span>
            </button>
          ))}
          {!links.length && (
            <p className="p-4 text-slate-500">
              No matching pages or resources in this view.
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}
