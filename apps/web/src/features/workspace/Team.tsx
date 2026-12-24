"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

import { fields } from "@/lib/forms";
import { Directory, Mutate } from "./model";
export function Team({
  assignable,
  admin,
  owner,
  data,
  mutate,
}: {
  assignable: string[];
  admin: boolean;
  owner: boolean;
  data: Directory;
  mutate: Mutate;
}) {
  function roles(current = "Viewer") {
    return (
      <select
        className="h-10 min-w-0 max-w-full cursor-pointer rounded-lg border border-input bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:ring-2 focus:ring-ring/40"
        aria-label="Role"
        name="role"
        defaultValue={current}
      >
        {assignable.map((r) => (
          <option key={r}>{r}</option>
        ))}
      </select>
    );
  }
  return (
    <>
      {admin && (
        <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
          <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
            Invite a teammate
          </h2>
          <form
            className="flex flex-wrap items-center gap-3"
            onSubmit={(e) =>
              mutate(
                "/invitations",
                "POST",
                fields(e),
                "Invitation queued for delivery",
              )
            }
          >
            <Input
              className="h-10 w-auto min-w-32 flex-1 bg-white"
              type="email"
              name="email"
              placeholder="Work email"
              required
            />
            {roles()}
            <Button
              type="submit"
              className="cursor-pointer h-10 px-4 shadow-xs"
            >
              Send invitation
            </Button>
          </form>
        </Card>
      )}
      <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6">
        <h2 className="mr-auto text-base font-semibold tracking-tight sm:text-lg">
          Members
        </h2>
        {data.people.map((m) => (
          <section
            key={m.id}
            className="flex flex-wrap items-center gap-3 flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
          >
            <div>
              {m.name}
              <br />
              <span className="text-xs text-muted-foreground">{m.email}</span>
            </div>
            <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
              {m.role}
            </Badge>
            {admin && m.role !== "Owner" && (owner || m.role !== "Admin") && (
              <>
                <form
                  className="flex flex-wrap items-center gap-3"
                  key={m.role}
                  onSubmit={(e) =>
                    mutate("/members/" + m.id, "PATCH", fields(e))
                  }
                >
                  {roles(m.role)}
                  <Button
                    type="submit"
                    variant="ghost"
                    className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  >
                    Save role
                  </Button>
                </form>
                <Button
                  variant="ghost"
                  className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                  onClick={() =>
                    confirm("Remove " + m.name + "?") &&
                    mutate("/members/" + m.id, "DELETE")
                  }
                >
                  Remove
                </Button>
              </>
            )}
          </section>
        ))}
        {data.pending.map((m) => (
          <section
            className="flex flex-wrap items-center gap-3 flex w-full items-center justify-between gap-3 border-t border-border pt-4 text-left text-sm"
            key={m.email}
          >
            {m.email}
            <Badge className="ml-auto h-auto max-w-full bg-indigo-50 px-3 py-1 text-indigo-700">
              Pending · {m.role}
            </Badge>
            {(owner || m.role !== "Admin") && (
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                onClick={() =>
                  mutate("/invitations", "DELETE", {
                    email: m.email,
                  })
                }
              >
                Revoke
              </Button>
            )}
          </section>
        ))}
      </Card>
    </>
  );
}
