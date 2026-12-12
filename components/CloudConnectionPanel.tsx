import { useEffect, useState, type FormEvent } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { classifyFunctionProbeStatus, type CloudCheckState } from "@/lib/cloud/diagnostics";

type CheckRow = {
  label: string;
  state: CloudCheckState;
  detail: string;
};

function statusFromFunctionError(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("context" in error)) return undefined;
  const context = (error as { context?: unknown }).context;
  if (typeof Response !== "undefined" && context instanceof Response) return context.status;
  if (context && typeof context === "object" && "status" in context) {
    const status = Number((context as { status?: unknown }).status);
    return Number.isFinite(status) ? status : undefined;
  }
  return undefined;
}

async function probeProviderFunction(
  client: ReturnType<typeof createClient>,
  slug: string,
  body: Record<string, unknown>,
  label: string,
): Promise<CheckRow> {
  try {
    // These deliberately invalid, short payloads stop at server-side validation.
    // They confirm deployment and provider-secret presence without generating media or audio.
    const { error } = await client.functions.invoke(slug, { body });
    const status = error ? statusFromFunctionError(error) : undefined;
    const state = classifyFunctionProbeStatus(status);
    if (state === "ready") {
      return { label, state, detail: "Function responded and passed its provider-configuration check." };
    }
    if (state === "missing") {
      return { label, state, detail: status === 404 ? "Function is not deployed." : "Provider secret is missing or the function is unavailable." };
    }
    if (state === "blocked") {
      return { label, state, detail: "The request was not authorized. Check the signed-in session." };
    }
    return { label, state, detail: status ? `Unexpected HTTP response: ${status}.` : "Could not confirm the function response." };
  } catch {
    return { label, state: "error", detail: "Could not reach the function endpoint." };
  }
}

const stateLabels: Record<CloudCheckState, string> = {
  ready: "READY",
  missing: "NOT READY",
  blocked: "AUTH",
  error: "CHECK FAILED",
};

export function CloudConnectionPanel() {
  const configured = isSupabaseConfigured();
  const supabase = configured ? createClient() : null;
  const [email, setEmail] = useState("");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [checks, setChecks] = useState<CheckRow[]>([]);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    try {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        setUserEmail(session?.user.email ?? null);
        if (!session?.user) setChecks([]);
      });
      unsubscribe = () => data.subscription.unsubscribe();
      void supabase.auth.getUser().then(({ data: result, error }) => {
        if (!active) return;
        if (error) setMessage(error.message);
        setUserEmail(result.user?.email ?? null);
      }).catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Could not read the cloud session.");
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Supabase client is not configured.");
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [supabase]);

  const requestSignInLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address) return;
    if (!supabase) { setMessage("Configure Supabase before signing in."); return; }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
      setMessage("If this address belongs to the pre-created owner account, a secure sign-in link has been sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not request a sign-in link.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUserEmail(null);
      setChecks([]);
      setMessage("Signed out of the private cloud workspace.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  };

  const runDiagnostics = async () => {
    if (!supabase) return;
    setChecking(true);
    setMessage("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        setChecks([]);
        setMessage("Sign in with the provisioned owner account before testing private database and storage access.");
        return;
      }

      const [database, storage, analysis, director, voice] = await Promise.all([
        supabase.from("projects").select("id", { head: true, count: "exact" }).limit(1),
        supabase.storage.from("studio-files").list(authData.user.id, { limit: 1 }),
        probeProviderFunction(supabase, "lecture-analyze", { text: "x" }, "Gemini lecture analysis"),
        probeProviderFunction(supabase, "lecture-director", { text: "x" }, "Grok lecture director"),
        probeProviderFunction(supabase, "lecture-voice", { text: "" }, "Gemini narration"),
      ]);

      const next: CheckRow[] = [
        database.error
          ? { label: "Supabase database", state: "error", detail: database.error.message }
          : { label: "Supabase database", state: "ready", detail: "Owner-scoped project query succeeded." },
        storage.error
          ? { label: "Private studio-files bucket", state: "error", detail: storage.error.message }
          : { label: "Private studio-files bucket", state: "ready", detail: "Owner-folder access succeeded; the bucket remains private." },
        analysis,
        director,
        voice,
        { label: "Cloudflare image generation", state: "error", detail: "Not probed: a valid test would generate an image and may consume provider quota." },
      ];
      setChecks(next);
      setMessage("Diagnostics completed. A READY function result means its endpoint and required provider secret passed the pre-validation check; no media or audio was generated.");
    } catch (error) {
      setChecks([]);
      setMessage(error instanceof Error ? error.message : "Cloud diagnostics could not be completed.");
    } finally {
      setChecking(false);
    }
  };

  if (!configured) return <p className="settings-note">Supabase is not connected yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the hosting environment, then redeploy.</p>;

  return (
    <div>
      <div className="settings-row">
        <div>
          <strong>Private cloud account</strong>
          <small>{userEmail ? `Signed in as ${userEmail}` : "Owner account sign-in · public sign-up is disabled"}</small>
        </div>
        <span className={userEmail ? "connected-chip" : "disconnected-chip"}>{userEmail ? "SIGNED IN" : "SIGNED OUT"}</span>
      </div>

      {userEmail ? (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button className="subtle-button" type="button" disabled={busy || checking} onClick={() => void signOut()}>Sign out</button>
          <button className="primary-button" type="button" disabled={checking || busy} onClick={() => void runDiagnostics()}>{checking ? "Checking…" : "Run cloud checks"}</button>
        </div>
      ) : (
        <form onSubmit={requestSignInLink} style={{ marginTop: 12 }}>
          <label className="field-label" htmlFor="studio-owner-email">Owner email</label>
          <input
            id="studio-owner-email"
            className="field-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="Enter the pre-created owner email"
          />
          <button className="primary-button full" type="submit" disabled={busy || !email.trim()}>
            {busy ? "Sending…" : "Send secure sign-in link"}
          </button>
          <p className="settings-note">For privacy, this form cannot create accounts. Create the single owner account in Supabase Authentication first; only that existing account can receive a sign-in link.</p>
        </form>
      )}

      {message && <p className="settings-note" role="status">{message}</p>}

      {checks.length > 0 && (
        <div aria-label="Cloud diagnostics">
          {checks.map(check => (
            <div className="settings-row" key={check.label}>
              <div>
                <strong>{check.label}</strong>
                <small>{check.detail}</small>
              </div>
              <span className={check.state === "ready" ? "connected-chip" : "disconnected-chip"}>{stateLabels[check.state]}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
