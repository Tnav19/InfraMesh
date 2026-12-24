"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { Folder, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import { fields } from "@/lib/forms";
import { Directory, Org, Project, Mutate } from "./model";
export function Projects({
  view,
  write,
  admin,
  edit,
  select,
  org,
  run,
  load,
  tell,
  navigate,
  mutate,
  data,
}: {
  view: number;
  write: boolean;
  admin: boolean;
  edit?: Project;
  select: (p?: Project) => void;
  org: Org;
  run: (fn: () => Promise<void>) => void;
  load: (id: string) => Promise<void>;
  tell: (s: string) => void;
  navigate: (i: number) => void;
  mutate: Mutate;
  data: Directory;
}) {
  const base = "orgs/" + org.id;
  return (
    <>
      {" "}
      {view === 1 && write && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
            {edit ? "Edit project" : "Create project"}
          </h2>
          <form
            className="flex flex-wrap items-center gap-3"
            key={edit?.id || org.id}
            onSubmit={(e) => {
              const body = fields(e);
              const form = e.currentTarget;
              run(async () => {
                await api(
                  base + "/projects" + (edit ? "/" + edit.id : ""),
                  edit ? "PATCH" : "POST",
                  body,
                );
                form.reset();
                await load(org.id);
                tell("Project saved");
              });
            }}
          >
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              name="name"
              required
              maxLength={100}
              placeholder="Project name"
              defaultValue={edit?.name}
            />
            <select
              className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
              name="environment"
              aria-label="Environment"
              defaultValue={edit?.environment}
            >
              <option>Development</option>
              <option>Staging</option>
              <option>Production</option>
            </select>
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              name="description"
              maxLength={2000}
              placeholder="Description"
              defaultValue={edit?.description}
            />
            <Button
              type="submit"
              className="cursor-pointer h-10 px-4 shadow-xs"
            >
              {edit ? "Save" : "Create"}
            </Button>
            {edit && (
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                type="button"
                onClick={() => select(undefined)}
              >
                Cancel
              </Button>
            )}
          </form>
        </Card>
      )}
      {view <= 1 && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <section className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
              Projects
            </h2>
            {view === 0 && (
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                onClick={() => navigate(1)}
              >
                View projects <ArrowRight size={16} />
              </Button>
            )}
          </section>
          {!data.projects.length && (
            <p className="text-sm leading-relaxed text-slate-600">
              No projects yet.
            </p>
          )}
          {data.projects.map((p) => (
            <section
              className="flex flex-wrap items-center gap-3 flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
              key={p.id}
            >
              <Folder size={18} />
              <div>
                {p.name}
                <br />
                <span className="text-xs text-muted-foreground">
                  {p.description}
                </span>
              </div>
              <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
                {p.environment}
              </Badge>
              {write && (
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  onClick={() => {
                    navigate(1);
                    select(p);
                  }}
                >
                  Edit
                </Button>
              )}
              {admin && (
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  onClick={() =>
                    confirm("Delete " + p.name + "?") &&
                    mutate("/projects/" + p.id, "DELETE")
                  }
                >
                  Delete
                </Button>
              )}
            </section>
          ))}
        </Card>
      )}
    </>
  );
}
