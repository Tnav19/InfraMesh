"use client";
import { useState, useEffect } from "react";
import { KeyRound, Monitor, ShieldCheck, History, Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fields } from "@/lib/forms";

type Summary = {
  enabled: boolean;
  remaining: number;
  sessions: {
    id: string;
    device: string;
    created: string;
    last: string;
    method: string;
    current: boolean;
  }[];
  sso?: { issuer: string; subject: string }[];
  events: { event: string; created_at: string }[];
};
const root = "users/me";
const fetchSecurity = () => api<Summary>(root + "/security");
const panel =
  "min-w-0 gap-4 border border-border bg-white p-5 shadow-xs ring-0";
const heading = "flex items-center gap-2 text-lg font-semibold";
function CurrentPassword() {
  return (
    <label className="grid gap-2 text-sm font-medium">
      Current password
      <Input
        type="password"
        autoComplete="current-password"
        name="password"
        required
        maxLength={256}
      />
    </label>
  );
}
function Factor({ setup = false }: { setup?: boolean }) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      {setup
        ? "Six-digit authenticator code"
        : "Authenticator or recovery code"}
      <Input name="code" autoComplete="one-time-code" maxLength={20} required />
    </label>
  );
}

export function Security({
  email,
  signedOut,
}: {
  email: string;
  signedOut: () => void;
}) {
  const [data, set] = useState<Summary>(),
    [secret, show] = useState(""),
    [codes, save] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  useEffect(() => {
    let active = true;
    fetchSecurity()
      .then((v) => {
        if (active) set(v);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(task: () => Promise<void>, success: string) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      await task();
      if (success) {
        tell(success);
        set(await fetchSecurity());
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Operation failed");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          Account security
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          These settings apply to {email} across all organizations.
        </p>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {notice}
        </p>
      )}
      {!!codes.length && (
        <Card className="gap-4 border border-indigo-200 bg-indigo-50 p-5">
          <h2 className={heading}>Save your recovery codes</h2>
          <p className="text-sm">
            Each code works once. Save them in a safe place before leaving. You
            can’t view them again.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {codes.map((c) => (
              <code
                className="select-all rounded bg-white p-2 text-center"
                key={c}
              >
                {c}
              </code>
            ))}
          </div>
          <Button className="w-fit" onClick={() => save([])}>
            I saved my codes
          </Button>
        </Card>
      )}
      {!data && !error && <p>Loading security settings…</p>}
      {data && (
        <fieldset disabled={busy} className="grid min-w-0 gap-5 lg:grid-cols-2">
          <Card className={panel}>
            <h2 className={heading}>
              <ShieldCheck size={19} />
              Two-factor authentication
              <Badge className="ml-auto" variant="secondary">
                {data.enabled ? "Enabled" : "Off"}
              </Badge>
            </h2>
            <p className="text-sm text-muted-foreground">
              {data.enabled
                ? `Sign-in requires an authenticator code. You have ${data.remaining} recovery codes left.`
                : "Add a time-based code from your authenticator app. Changing MFA signs out your other devices."}
            </p>
            {secret && (
              <>
                <p className="text-sm">
                  Add a time-based account for {email} in your authenticator.
                  Enter this setup key and confirm within 10 minutes.
                </p>
                <code className="select-all break-all rounded-lg bg-slate-100 p-3 text-sm">
                  {secret}
                </code>
              </>
            )}
            <form
              className="grid gap-4"
              key={data.enabled ? "enabled" : secret ? "confirm" : "start"}
              onSubmit={(e) => {
                const body = fields(e);
                const action = data.enabled
                  ? "disable"
                  : secret
                    ? "enable"
                    : "enroll";
                void run(
                  async () => {
                    const r = await api<{ secret?: string; codes?: string[] }>(
                      root + "/mfa/" + action,
                      "POST",
                      body,
                    );
                    show(r.secret ?? "");
                    save(r.codes ?? []);
                  },
                  data.enabled
                    ? "Two-factor authentication disabled."
                    : secret
                      ? "Two-factor authentication enabled."
                      : "Confirm the setup key with your authenticator.",
                );
              }}
            >
              <CurrentPassword />
              {(secret || data.enabled) && <Factor setup={!!secret} />}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant={data.enabled ? "outline" : "default"}
                >
                  {data.enabled
                    ? "Disable MFA"
                    : secret
                      ? "Enable MFA"
                      : "Set up MFA"}
                </Button>
                {secret && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      show("");
                      tell("");
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </Card>
          <Card className={panel}>
            <h2 className={heading}>
              <KeyRound size={18} />
              Change password
            </h2>
            <p className="text-sm text-muted-foreground">
              Choose at least 10 characters. All devices will be signed out.
            </p>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                const body = fields(e);
                void run(async () => {
                  await api(root + "/password", "POST", body);
                  signedOut();
                }, "");
              }}
            >
              <CurrentPassword />
              <label className="grid gap-2 text-sm font-medium">
                New password
                <Input
                  type="password"
                  name="new_password"
                  autoComplete="new-password"
                  minLength={10}
                  maxLength={256}
                  required
                />
              </label>
              {data.enabled && <Factor />}
              <Button type="submit" className="w-fit">
                Update password
              </Button>
            </form>
          </Card>
          <Card className={panel + " lg:col-span-2"}>
            <section className="flex flex-wrap items-center justify-between gap-2">
              <h2 className={heading}>
                <Monitor size={18} />
                Active sessions
              </h2>
              <Button
                variant="outline"
                disabled={data.sessions.length < 2}
                onClick={() =>
                  void run(async () => {
                    await api(root + "/sessions", "DELETE");
                  }, "Other devices signed out.")
                }
              >
                Sign out other devices
              </Button>
            </section>
            {data.sessions.map((s) => (
              <section
                key={s.id}
                className="flex flex-wrap items-center gap-3 border-t pt-4"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <p className="break-words text-sm font-medium">{s.device}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {s.method} · Signed in{" "}
                    {new Date(s.created).toLocaleString()} · Last refresh{" "}
                    {new Date(s.last).toLocaleString()}
                  </p>
                </div>
                {s.current ? (
                  <Badge variant="secondary">This device</Badge>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() =>
                      void run(async () => {
                        await api(root + "/sessions/" + s.id, "DELETE");
                      }, "Session revoked.")
                    }
                  >
                    Revoke
                  </Button>
                )}
              </section>
            ))}
          </Card>
          <Card className={panel + " lg:col-span-2"}>
            <h2 className={heading}>
              <Download size={18} />
              Data export & SSO bindings
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Download a JSON copy of your profile, organizations, sessions,
                linked SSO identities, and security activity.
              </p>
              <Button
                variant="outline"
                onClick={() =>
                  void run(async () => {
                    const res = await fetch("/api/v1/users/me/export", {
                      credentials: "include",
                    });
                    if (!res.ok) throw new Error("Export failed");
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = "inframesh-account-export.json";
                    link.click();
                    URL.revokeObjectURL(url);
                  }, "Account export downloaded.")
                }
              >
                <Download size={15} />
                Export my data
              </Button>
            </div>
            {(data.sso?.length ?? 0) > 0 && (
              <form
                className="grid gap-3 border-t pt-4"
                onSubmit={(e) => {
                  const body = fields(e);
                  void run(async () => {
                    await api(root + "/sso", "DELETE", body);
                  }, "SSO identity unlinked.");
                }}
              >
                <p className="text-sm font-medium">Linked SSO identities</p>
                {data.sso?.map((s) => (
                  <p
                    key={s.issuer + s.subject}
                    className="break-all text-xs text-muted-foreground"
                  >
                    {s.issuer} · {s.subject}
                  </p>
                ))}
                <CurrentPassword />
                {data.enabled && <Factor />}
                <Button variant="outline" type="submit" className="w-fit">
                  Unlink SSO
                </Button>
              </form>
            )}
          </Card>
          <Card className={panel + " border-red-200 lg:col-span-2"}>
            <h2 className={heading + " text-red-700"}>
              <Trash2 size={18} />
              Delete account
            </h2>
            <p className="text-sm text-muted-foreground">
              Permanently removes your credentials, sessions, MFA secrets, and
              SSO links. Delete any organizations you own first. Organization
              audit logs retain anonymized entries.
            </p>
            <form
              className="grid max-w-md gap-3"
              onSubmit={(e) => {
                const body = fields(e);
                if (
                  !confirm(
                    "Permanently delete your InfraMesh account? This cannot be undone.",
                  )
                )
                  return;
                void run(async () => {
                  await api(root, "DELETE", body);
                  signedOut();
                }, "");
              }}
            >
              <CurrentPassword />
              {data.enabled && <Factor />}
              <Button variant="destructive" type="submit" className="w-fit">
                Delete my account
              </Button>
            </form>
          </Card>
          <Card className={panel + " lg:col-span-2"}>
            <h2 className={heading}>
              <History size={18} />
              Recent security activity
            </h2>
            {data.events.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No activity recorded yet.
              </p>
            )}
            {data.events.map((v, i) => (
              <div
                key={i}
                className="flex flex-wrap justify-between gap-2 border-t pt-3 text-sm"
              >
                {v.event}
                <time className="text-muted-foreground">
                  {new Date(v.created_at).toLocaleString()}
                </time>
              </div>
            ))}
          </Card>
        </fieldset>
      )}
    </>
  );
}
