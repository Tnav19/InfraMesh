import { useRef } from "react";
import { ArrowRight, CircleHelp, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const paths = [
  [
    16,
    "Browse all services",
    "Try a virtual machine, local SQL query, deployment plan or recovery rehearsal.",
  ],
  [
    12,
    "Find savings",
    "Ask where to save, open a recommendation and review its cost impact.",
  ],
  [
    9,
    "Deploy an application",
    "Choose a provider and database. Request approval, then open Networking to test access.",
  ],
  [
    13,
    "Practice recovery",
    "Restore an isolated database copy and review the simulated result.",
  ],
  [
    11,
    "Set a spending alert",
    "Change the limit and see the updated warning on Overview.",
  ],
  [
    10,
    "Review changes",
    "Preview Sarah’s administrator role to approve, decline or roll back a change.",
  ],
] as const;
export function Guide({
  viewer,
  go,
}: {
  viewer: boolean;
  go: (page: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button
        aria-label="Demo guide"
        variant="ghost"
        className="ml-auto gap-1.5 rounded-full bg-secondary px-2 text-xs text-secondary-foreground hover:bg-muted sm:px-3"
        onClick={() => ref.current?.showModal()}
      >
        <CircleHelp />
        Demo guide
      </Button>
      <dialog
        ref={ref}
        className="m-auto max-h-[85dvh] w-[min(34rem,92vw)] rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/45 sm:p-6"
        aria-labelledby="demo-heading"
      >
        <div className="flex items-center justify-between">
          <h2 id="demo-heading" className="text-xl font-semibold">
            Explore InfraMesh
          </h2>
          <Button
            variant="ghost"
            aria-label="Close guide"
            onClick={() => ref.current?.close()}
          >
            <X />
          </Button>
        </div>
        <p className="my-3 leading-relaxed text-slate-600">
          Everything here uses sample data. No account is connected or billed.
          Changes stay in this browser until reset. Uploaded files clear on
          reload.
        </p>
        {viewer && (
          <p className="mb-3 rounded-xl bg-indigo-50 p-3 text-indigo-900">
            Orbit Labs is read only. Choose Acme Tech in the organization menu
            to try approvals and deployments.
          </p>
        )}
        {paths.map(([target, title, description]) => (
          <button
            key={target}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-3 text-left hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
            onClick={() => {
              ref.current?.close();
              go(target);
            }}
          >
            <span className="mr-auto grid gap-1">
              <strong>{title}</strong>
              <span className="leading-relaxed text-slate-600">
                {description}
              </span>
            </span>
            <ArrowRight size={17} className="shrink-0 text-indigo-600" />
          </button>
        ))}
        <p className="mt-3 border-t border-border pt-4 text-xs text-slate-500">
          The assistant uses guided answers. Sign in to manage your own
          organization and authorize cloud connections.
        </p>
      </dialog>
    </>
  );
}
