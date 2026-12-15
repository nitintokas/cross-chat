"use client";

import { Loader2, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, ReactNode, useState } from "react";
import { ApiError, apiPost } from "@/lib/api";

const USERNAME_RE = /^[A-Za-z0-9_]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 p-12 text-slate-100 lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.35),transparent_55%)]" />
        <div className="relative flex items-center gap-3 text-lg font-semibold">
          <span className="grid size-10 place-items-center rounded-xl bg-indigo-500">
            <MessagesSquare className="size-5" aria-hidden />
          </span>
          Cross Chat
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight">Conversations that stay organized.</h2>
          <p className="mt-4 text-slate-300">
            Channels for your teams, direct messages for the quick questions, and search to find anything again.
          </p>
        </div>
        <p className="relative text-sm text-slate-400">Secure sessions. Your email is never shown to other people.</p>
      </aside>
      <section className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 text-lg font-semibold text-slate-900 lg:hidden">
            <span className="grid size-9 place-items-center rounded-lg bg-indigo-600 text-white">
              <MessagesSquare className="size-4" aria-hidden />
            </span>
            Cross Chat
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>
        </div>
      </section>
    </main>
  );
}

function Field({ id, label, error, hint, ...input }: { id: string; label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`field ${error ? "field-error" : ""}`}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="btn-primary w-full">
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

function FormError({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const next: Record<string, string> = {};
    if (!username) next.username = "Enter your username.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      await apiPost("/auth/login", { username, password });
      router.push("/chat");
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Something went wrong");
      setPending(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to continue to your channels."
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-medium text-indigo-600 hover:text-indigo-700">
            Sign up
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <FormError message={formError} />}
        <Field id="username" label="Username" autoComplete="username" autoFocus error={errors.username} />
        <Field id="password" label="Password" type="password" autoComplete="current-password" error={errors.password} />
        <SubmitButton pending={pending}>Log in</SubmitButton>
      </form>
    </AuthShell>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get("username") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const next: Record<string, string> = {};
    if (!USERNAME_RE.test(username)) next.username = "Username must be 3 to 32 characters: letters, numbers, or underscores.";
    if (!EMAIL_RE.test(email)) next.email = "Enter a valid email address.";
    if (password.length < 8 || password.length > 128) next.password = "Password must be 8 to 128 characters.";
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      await apiPost("/auth/signup", { username, email, password });
      router.push("/chat");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrors({ [/email/i.test(error.message) ? "email" : "username"]: error.message });
      } else if (error instanceof ApiError && Object.keys(error.fieldErrors).length) {
        setErrors(error.fieldErrors);
      } else {
        setFormError(error instanceof ApiError ? error.message : "Something went wrong");
      }
      setPending(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Pick a username to start chatting."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-indigo-600 hover:text-indigo-700">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <FormError message={formError} />}
        <Field id="username" label="Username" autoComplete="username" autoFocus error={errors.username} hint="3 to 32 letters, numbers, or underscores." />
        <Field id="email" label="Email" type="email" autoComplete="email" error={errors.email} hint="Used for your account only. Never shown to others." />
        <Field id="password" label="Password" type="password" autoComplete="new-password" error={errors.password} hint="8 to 128 characters." />
        <SubmitButton pending={pending}>Create account</SubmitButton>
      </form>
    </AuthShell>
  );
}
