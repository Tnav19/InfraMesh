"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Discovery = {
  provider: "Azure" | "AWS";
  ticket: string;
  choices: { id: string; name: string }[];
};

export default function CloudReturn() {
  const started = useRef(false);
  const [org, setOrg] = useState("");
  const [data, setData] = useState<Discovery>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [regions, setRegions] = useState("us-east-1");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(location.hash.slice(1));
      history.replaceState(null, "", location.pathname);
      const state = params.get("state") || "";
      const id = state.split(".")[0];
      if (params.has("error") || !/^[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(state)) {
        setError(
          "Sign-in was cancelled or the return link is invalid. Restart from Cloud accounts.",
        );
        return;
      }
      setOrg(id);
      api<Discovery>(`orgs/${id}/onboarding/discover`, "POST", {
        state,
        code: params.get("code"),
        account: params.get("account"),
      })
        .then(setData)
        .catch((e) => setError(e.message));
    });
  }, []);
  async function save(account: string) {
    setBusy(true);
    setError("");
    try {
      await api(`orgs/${org}/onboarding/finish`, "POST", {
        ticket: data?.ticket,
        account,
        regions:
          data?.provider === "AWS"
            ? regions.split(",").map((r) => r.trim())
            : [],
      });
      localStorage.setItem("org", org);
      location.replace("/#cloud-accounts");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-2xl px-5 py-16">
      <Card className="gap-5 p-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          InfraMesh · Cloud accounts
        </p>
        <h1 className="text-2xl font-semibold">
          {data
            ? "Review " + data.provider + " connection"
            : error
              ? "Connection interrupted"
              : "Discovering accounts…"}
        </h1>
        {data && (
          <>
            <p className="text-sm text-muted-foreground">
              Choose one account for organization {org}. The connection stays
              pending until you select Authorize and sync.{" "}
              {data.provider === "AWS" &&
                "The worker verifies the stack’s account and role during the first sync."}
            </p>
            {data.provider === "AWS" && (
              <label className="space-y-2">
                AWS regions, separated by commas
                <Input
                  value={regions}
                  onChange={(e) => setRegions(e.target.value)}
                />
              </label>
            )}
            {!data.choices.length && (
              <p>
                No enabled subscriptions matched this organization’s allowed
                Azure accounts. Check the signed-in directory and subscription
                permissions.
              </p>
            )}
            {data.choices.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
              >
                <div className="min-w-0 break-all">
                  <strong>{item.name}</strong>
                  <p className="font-mono text-xs">{item.id}</p>
                </div>
                <Button disabled={busy} onClick={() => save(item.id)}>
                  Add account
                </Button>
              </div>
            ))}
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Link className="text-sm underline" href="/#cloud-accounts">
          Back to Cloud accounts
        </Link>
      </Card>
    </main>
  );
}
