"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getStudioSupabase } from "@/lib/supabase-browser";

type Check = { label: string; ok: boolean; detail: string };

export default function CloudConnectionPanel() {
  const supabase = getStudioSupabase();
  const [email, setEmail] = useState("");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [checks, setChecks] = useState<Check[]>([]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUserEmail(session?.user.email ?? null);
      if (!session?.user) setChecks([]);
    });
    void supabase.auth.getUser().then(({ data: result, error }) => {
      if (!active) return;
      if (error) setMessage(error.message);
      setUserEmail(result.user?.email ?? null);
    }).catch((error: unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Could not read the cloud session.");
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [supabase]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { shouldCreateUser: false, emailRedirectTo: window.location.origin }
      });
      if (error) throw error;
      setMessage("If this is an existing owner account, a secure sign-in link has been sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not request a sign-in link.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUserEmail(null); setChecks([]); setMessage("Signed out of the private cloud workspace.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not sign out.");
    } finally { setBusy(false); }
  }

  async function runChecks() {
    if (!supabase) return;
    setChecking(true); setMessage("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in before checking private cloud access.");
      const [database, storage] = await Promise.all([
        supabase.from("projects").select("id", { head: true, count: "exact" }).limit(1),
        supabase.storage.from("lecture-video-private").list(auth.user.id, { limit: 1 })
      ]);
      const providerResponse = await fetch("/api/studio/diagnostics", { cache: "no-store" });
      const providerPayload = providerResponse.ok ? await providerResponse.json() : null;
      const providerChecks: Check[] = Array.isArray(providerPayload?.checks)
        ? providerPayload.checks.map((item: { label?: unknown; state?: unknown; detail?: unknown }) => ({
            label: typeof item.label === "string" ? item.label : "Server configuration",
            ok: item.state === "ready",
            detail: typeof item.detail === "string" ? item.detail : "No diagnostic detail was returned."
          }))
        : [{ label: "Server provider diagnostics", ok: false, detail: "Could not read /api/studio/diagnostics." }];
      setChecks([
        database.error
          ? { label: "Cloud database", ok: false, detail: database.error.message }
          : { label: "Owner-scoped project database", ok: true, detail: "Authenticated query succeeded." },
        storage.error
          ? { label: "Private media storage", ok: false, detail: storage.error.message }
          : { label: "Private media storage", ok: true, detail: "Owner-folder access succeeded; the bucket is private." },
        ...providerChecks
      ]);
      setMessage("Cloud and server configuration checks completed. No files were uploaded and no AI quota was consumed.");
    } catch (error) {
      setChecks([]);
      setMessage(error instanceof Error ? error.message : "Cloud checks failed.");
    } finally { setChecking(false); }
  }

  return <section className="settings-group" aria-labelledby="cloud-workspace-heading">
    <h3 id="cloud-workspace-heading">Private cloud workspace</h3>
    {!supabase ? <>
      <p className="field-hint">Cloud sign-in is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) to the target app's environment, then apply the independent Lecture Video Studio database migration.</p>
    </> : <>
      <p className="field-hint">{userEmail ? `Signed in as ${userEmail}` : "Owner account sign-in · public account creation is disabled."}</p>
      {userEmail ? <div className="settings-actions">
        <button type="button" disabled={busy || checking} onClick={() => void signOut()}>Sign out</button>
        <button type="button" disabled={busy || checking} onClick={() => void runChecks()}>{checking ? "Checking…" : "Check database & storage"}</button>
      </div> : <form onSubmit={signIn} className="settings-grid">
        <label>Owner email<input className="text-field" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="Existing owner account email" /></label>
        <button className="beautify-button" type="submit" disabled={busy || !email.trim()}>{busy ? "Sending…" : "Send secure sign-in link"}</button>
      </form>}
      {checks.map(check => <div className="settings-row" key={check.label}>
        <div><strong>{check.label}</strong><small>{check.detail}</small></div>
        <span className={check.ok ? "connected-chip" : "disconnected-chip"}>{check.ok ? "READY" : "NOT READY"}</span>
      </div>)}
    </>}
    {message && <p className="field-hint" role="status">{message}</p>}
    <p className="field-hint">Cloud project save, restore, deletion, source-document management, and bulk migration are available in the Project Library below. Live synchronization requires the separate Lecture Video Studio Supabase project, its SQL migration, and owner account to be provisioned and verified.</p>
  </section>;
}
