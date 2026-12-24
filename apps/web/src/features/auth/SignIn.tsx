"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { fields } from "@/lib/forms";
type Props = {
  reset: string;
  setReset: (value: string) => void;
  challenge: string;
  setChallenge: (value: string) => void;
  brand: ReactNode;
  status: ReactNode;
  busy: boolean;
  verify: string;
  code: (token: string) => void;
  invite: string;
  run: (fn: () => Promise<void>) => void;
  tell: (message: string) => void;
  onAuthenticated: () => Promise<void>;
};
export function SignIn({
  reset,
  setReset,
  challenge,
  setChallenge,
  brand,
  status,
  busy,
  verify,
  code,
  invite,
  run,
  tell,
  onAuthenticated,
}: Props) {
  const [register, signup] = useState(false);
  const [email, address] = useState("");
  const [forgot, setForgot] = useState(false);
  const [sso, setSso] = useState(false);
  useEffect(() => {
    api<{ enabled: boolean }>("auth/sso")
      .then((r) => setSso(r.enabled))
      .catch(() => setSso(false));
  }, []);

  return (
    <div className="grid min-h-dvh place-items-center bg-radial-[at_20%_10%] from-indigo-100 via-slate-50 to-indigo-50 p-4">
      <Card className="panel min-w-0 gap-4 overflow-x-auto rounded-2xl border border-border bg-white p-4 shadow-xs ring-0 sm:p-6 w-full max-w-[420px] gap-5 sm:p-9 [&>strong]:mb-4 [&>strong>svg]:text-primary">
        {brand}
        {busy ? (
          <p className="text-sm leading-relaxed text-slate-600">Connecting…</p>
        ) : challenge || forgot || reset ? (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              const body = fields(e);
              run(async () => {
                if (challenge) {
                  await api("auth/mfa", "POST", { ...body, challenge });
                  setChallenge("");
                  await onAuthenticated();
                } else if (reset) {
                  await api("auth/reset", "POST", { ...body, token: reset });
                  setReset("");
                  tell("Password updated. Sign in again.");
                } else {
                  await api("auth/forgot", "POST", body);
                  setForgot(false);
                  tell(
                    "If your email is verified, a reset link will arrive shortly. It expires in 15 minutes.",
                  );
                }
              });
            }}
          >
            <h1 className="text-2xl font-semibold">
              {challenge
                ? "Verify your sign-in"
                : reset
                  ? "Choose a new password"
                  : "Reset your password"}
            </h1>
            {challenge ? (
              <>
                <p className="text-sm text-muted-foreground">
                  Enter your six-digit authenticator code or a single-use
                  recovery code. This request expires after five minutes or five
                  attempts.
                </p>
                <Input
                  name="code"
                  aria-label="Verification code"
                  autoComplete="one-time-code"
                  required
                />
              </>
            ) : reset ? (
              <Input
                name="password"
                type="password"
                aria-label="New password"
                placeholder="New password (10+ characters)"
                autoComplete="new-password"
                minLength={10}
                maxLength={256}
                required
              />
            ) : (
              <Input
                name="email"
                type="email"
                aria-label="Recovery email"
                placeholder="Work email"
                defaultValue={email}
                required
              />
            )}
            <Button type="submit">
              {challenge
                ? "Verify sign-in"
                : reset
                  ? "Save new password"
                  : "Send reset link"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setChallenge("");
                setForgot(false);
                setReset("");
                tell("");
              }}
            >
              Back to sign in
            </Button>
          </form>
        ) : verify ? (
          <>
            <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
              Confirm your email
            </h1>
            <Button
              className="cursor-pointer h-10 px-4 shadow-xs"
              onClick={() =>
                run(async () => {
                  await api("auth/verify", "POST", { token: verify });
                  code("");
                  tell("Email verified. Sign in to continue.");
                })
              }
            >
              Verify email
            </Button>
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() => code("")}
            >
              Back to sign in
            </Button>
          </>
        ) : (
          <>
            <h1 className="mr-auto text-2xl font-semibold tracking-tight sm:text-[28px]">
              {register ? "Create an account" : "Welcome back"}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              {invite
                ? "Use the email address from your invitation."
                : "Manage your projects and team in one place."}
            </p>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                const body = fields(e);
                run(async () => {
                  const result = await api<{ challenge?: string }>(
                    register ? "auth/register" : "auth/login",
                    "POST",
                    body,
                  );
                  if (result.challenge) {
                    setChallenge(result.challenge);
                    return;
                  }
                  if (register) {
                    signup(false);
                    tell(
                      "Check your email for a verification link. It expires in 24 hours.",
                    );
                  } else {
                    await onAuthenticated();
                  }
                });
              }}
            >
              {register && (
                <Input
                  className="h-11 w-full"
                  name="name"
                  required
                  placeholder="Full name"
                  maxLength={80}
                />
              )}
              <Input
                className="h-11 w-full"
                type="email"
                required
                name="email"
                placeholder="Work email"
                value={email}
                onChange={(e) => address(e.target.value)}
              />
              <Input
                className="h-11 w-full"
                type="password"
                name="password"
                required
                minLength={10}
                placeholder="Password (10+ characters)"
                autoComplete={register ? "new-password" : "current-password"}
              />
              <Button
                type="submit"
                className="cursor-pointer h-10 px-4 shadow-xs"
              >
                {register ? "Create account" : "Sign in"}
                <ArrowRight size={17} />
              </Button>
            </form>
            {!register && (
              <Button
                variant="link"
                onClick={() => {
                  setForgot(true);
                  tell("");
                }}
              >
                Forgot password?
              </Button>
            )}
            {!register && sso && (
              <Button
                variant="outline"
                onClick={() =>
                  run(async () => {
                    const result = await api<{ url: string }>(
                      "auth/sso",
                      "POST",
                    );
                    location.assign(result.url);
                  })
                }
              >
                Continue with single sign-on
              </Button>
            )}
            <Button
              variant="ghost"
              className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
              onClick={() => {
                signup(!register);
                tell("");
              }}
            >
              {register
                ? "Already registered? Sign in"
                : "New to InfraMesh? Create an account"}
            </Button>
            {!register && email && (
              <Button
                variant="ghost"
                className="cursor-pointer text-primary hover:bg-indigo-50 hover:text-indigo-800"
                onClick={() =>
                  run(async () => {
                    await api("auth/resend", "POST", { email });
                    tell(
                      "Check your inbox if your account needs verification.",
                    );
                  })
                }
              >
                Resend verification email
              </Button>
            )}
          </>
        )}
        {status}
      </Card>
    </div>
  );
}
