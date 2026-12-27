import { Badge } from "@/components/ui/badge";
import { date, type Account } from "./model";

export function SyncHistory({ account }: { account: Account }) {
  const { next_sync, retrying, sync_history: runs } = account;
  return (
    <>
      {next_sync && (
        <p className="text-sm text-muted-foreground">
          {retrying ? "Automatic retry" : "Next scheduled sync"} ·{" "}
          {date(next_sync)}
        </p>
      )}
      {!!runs?.length && (
        <details className="rounded-lg border px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium focus-visible:outline-ring">
            Sync history ({runs.length})
          </summary>
          <ol className="mt-3 divide-y">
            {runs.map((run) => (
              <li key={run.finished} className="space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      run.status === "failed" ? "destructive" : "secondary"
                    }
                  >
                    {run.status}
                  </Badge>
                  <time dateTime={run.finished}>{date(run.finished)}</time>
                </div>
                <p className="text-muted-foreground">
                  {run.resources === null
                    ? "Inventory unchanged"
                    : run.resources.toLocaleString() + " resources discovered"}
                  {" · "}
                  {run.billing_updated ? "Costs updated" : "Costs unchanged"}
                </p>
                {!!run.issues.length && (
                  <p>Issues with {run.issues.join(", ")}</p>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
