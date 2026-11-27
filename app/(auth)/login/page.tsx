"use client";
import { useI18n, LanguageSelect } from "@/lib/i18n/provider";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { createClient, isConfigured } from "@/lib/supabase/client";
export default function Login() {
  const { t } = useI18n();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const { error } = await createClient().auth.signInWithOtp({
        email: String(form.get("email")),
        options: { emailRedirectTo: `${location.origin}/auth/callback` },
      });
      if (error) throw error;
      setMessage(t.sent);
    } catch (error) {
      setMessage(t.loginError);
      void error;
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <Link href="/" className="brand">
        Study Buddy
      </Link>
      <LanguageSelect />
      <div className="login-card">
        <h1>{t.loginTitle}</h1>
        <p>{t.loginBody}</p>
        <form onSubmit={submit}>
          <label htmlFor="email">{t.email}</label>
          <input
            id="email"
            name="email"
            type="email"
            required
            placeholder={t.emailPlaceholder}
            autoComplete="email"
          />
          <button className="primary" disabled={busy || !isConfigured()}>
            {busy ? t.sending : t.send}
          </button>
        </form>
        <p role="status">{message || (!isConfigured() ? t.setup : t.secure)}</p>
        <Link href="/dashboard">{t.explore}</Link>
      </div>
    </main>
  );
}
