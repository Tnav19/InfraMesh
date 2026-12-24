import { useState, useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { Workspace, Directory } from "./model";

export function DirectoryPage({
  workspace,
  section,
  children,
}: {
  workspace: Workspace;
  section: "team" | "projects";
  children: (page: Directory) => ReactNode;
}) {
  const [offset, move] = useState(0);
  const [page, set] = useState<Directory>();
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    const url =
      "orgs/" +
      workspace.org?.id +
      "/directory?section=" +
      section +
      "&offset=" +
      offset;
    api<Directory>(url)
      .then((result) => {
        if (!active) return;
        if (
          offset &&
          !result.people.length &&
          !result.pending.length &&
          !result.projects.length
        ) {
          move(Math.max(0, offset - 50));
          return;
        }
        set(result);
        fail("");
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [workspace, section, offset]);
  if (error) return <p role="alert">{error}</p>;
  if (!page) return <p>Loading…</p>;
  const count =
    section === "team"
      ? Math.max(page.memberCount, page.pendingCount)
      : page.projectCount;
  return (
    <>
      {children(page)}
      {count > 50 && (
        <nav className="flex items-center gap-3" aria-label="Directory pages">
          <Button disabled={!offset} onClick={() => move(offset - 50)}>
            Previous
          </Button>
          <span>
            Page {offset / 50 + 1} of {Math.ceil(count / 50)}
          </span>
          <Button
            disabled={offset + 50 >= count}
            onClick={() => move(offset + 50)}
          >
            Next
          </Button>
        </nav>
      )}
    </>
  );
}
