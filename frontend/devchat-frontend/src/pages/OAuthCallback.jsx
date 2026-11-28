import { useEffect, useState, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { BrandMark } from "../components/BrandMark";
import { completeOAuthCallback } from "../services/api";

function extractProviderFromState(state) {
  if (!state || !state.includes(".")) return "";
  try {
    const raw = state.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = raw.padEnd(raw.length + ((4 - (raw.length % 4)) % 4), "=");
    const parsed = JSON.parse(atob(padded));
    return typeof parsed?.provider === "string" ? parsed.provider : "";
  } catch {
    return "";
  }
}

export default function OAuthCallback() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState("");
  const processed = useRef(false);

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const provider = localStorage.getItem("oauth_provider") || extractProviderFromState(state);
  const missingParamsError = !code || !provider ? "Missing authorization code or provider metadata." : "";

  useEffect(() => {
    if (processed.current || !code || !provider) return;

    processed.current = true;

    (async () => {
      try {
        const data = await completeOAuthCallback(provider, { code, state });
        localStorage.removeItem("oauth_provider");
        login(data.access_token);
        if (data.is_new) {
          navigate("/login?onboarding=oauth", { replace: true });
        } else {
          navigate("/app", { replace: true });
        }
      } catch (err) {
        processed.current = false;
        setError(err.message || "OAuth sign-in failed");
      }
    })();
  }, [code, state, provider, login, navigate]);

  const activeError = error || missingParamsError;

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-paper-bg text-ink-primary px-4">
      <div className="surface-elevated p-8 w-full max-w-sm text-center">
        {activeError ? (
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 text-signal-red flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="font-display text-lg font-bold">Authentication failed</div>
            <p className="text-ink-secondary text-sm">{activeError}</p>
            <button onClick={() => navigate("/login")} className="btn-secondary w-full mt-2">
              <ArrowLeft className="w-4 h-4" />
              Back to sign in
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <BrandMark className="h-11 w-11" />
            <div className="flex items-center gap-2 font-mono text-xs text-ink-secondary">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cobalt" />
              <span>Completing OAuth sign-in...</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
