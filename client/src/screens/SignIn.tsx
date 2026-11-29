import { useState, type FormEvent, type ReactNode } from "react";
import { register } from "../api.js";

// Sign-in and register (F-01, F-07). Behaviour unchanged from Sprint 1; restyled per UI-specs.md v2.0.
export function SignIn({ busy, error, onSubmit, themeToggle }: { busy: boolean; error: string; onSubmit: (email: string, password: string) => Promise<void>; themeToggle?: ReactNode }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [message, setMessage] = useState(""); const [localError, setLocalError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLocalError(""); setMessage("");
    if (mode === "login") { await onSubmit(email, password); return; }
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[^A-Za-z0-9]/.test(password)) { setLocalError("Password must be at least 8 characters and include a capital letter and special character."); return; }
    try { await register(name, email, password); setMessage("Account created successfully. Please sign in."); setMode("login"); setName(""); setPassword(""); }
    catch (reason) { setLocalError(reason instanceof Error ? reason.message : "Unable to create your account."); }
  }
  return <main className="login-page">
    <section className="login-card" aria-labelledby="login-title">
      {themeToggle}
      <p className="eyebrow">PERSONAL MONEY</p>
      <h1 id="login-title">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
      <p className="text-secondary">{mode === "login" ? "Sign in to view your financial accounts." : "Create a normal user account to start tracking your money."}</p>
      {(error || localError) && <p className="notice notice-error" role="alert">{error || localError}</p>}
      {message && <p className="notice notice-success" role="status">{message}</p>}
      <form className="pm-form" onSubmit={(event) => void submit(event)}>
        {mode === "register" && <div><label className="form-label" htmlFor="name">Name</label><input className="form-control" id="name" type="text" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></div>}
        <div><label className="form-label" htmlFor="email">Email address</label><input className="form-control" id="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
        <div><label className="form-label" htmlFor="password">Password</label><input className="form-control" id="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required />
          {mode === "register" && <small className="text-secondary">Use at least 8 characters, including one capital letter and one special character.</small>}</div>
        <button className="btn btn-primary w-100 mt-2" type="submit" disabled={busy}>{mode === "login" ? (busy ? "Signing in…" : "Sign in") : "Create account"}</button>
      </form>
      <button className="btn btn-link w-100 mt-2" type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setLocalError(""); setMessage(""); }}>{mode === "login" ? "Create a new account" : "Back to sign in"}</button>
    </section>
  </main>;
}
