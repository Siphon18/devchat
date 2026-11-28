import { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Check,
} from "lucide-react";
import { BrandWordmark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { AvatarPicker } from "../components/AvatarPicker";
import { getAvatarUrl, getPresetSeed } from "../utils/avatar";
import {
  getApiBase,
  loginWithPassword,
  registerAccount,
  uploadAttachment,
  updateUserProfile,
} from "../services/api";
import { gsap, useGSAP } from "../utils/gsap";
import { EASE_OUT, EASE_DRAWER, SPRING_SNAPPY } from "../utils/motion";

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

export default function LoginPage() {
  const { user, setUser, token, login, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const reduceMotion = useReducedMotion();
  const containerRef = useRef(null);
  const redirectTimerRef = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".login-left-stagger", {
          opacity: 0,
          y: 18,
          duration: 0.45,
          stagger: 0.08,
          ease: "power3.out",
        });
        gsap.from(".login-card-anim", {
          opacity: 0,
          y: 20,
          scale: 0.98,
          duration: 0.5,
          ease: "power3.out",
        });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.from(".login-left-stagger, .login-card-anim", {
          opacity: 0,
          duration: 0.2,
          ease: "power1.out",
        });
      });
      return () => mm.revert();
    },
    { scope: containerRef }
  );

  const isOAuthOnboarding =
    searchParams.get("onboarding") === "oauth" && Boolean(token || authLoading);

  const [isRegistering, setIsRegistering] = useState(searchParams.get("register") === "1");
  const [signupStep, setSignupStep] = useState(1); // 1: email+pass, 2: profile+avatar, 3: success
  const [stepDir, setStepDir] = useState(1);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usernameDraft, setUsernameDraft] = useState(null);
  const [gender, setGender] = useState("neutral");
  const [presetIndex, setPresetIndex] = useState(0);
  const [shuffleRound, setShuffleRound] = useState(0);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [customUrlOverride, setCustomUrlOverride] = useState(undefined); // undefined => inherit OAuth photo if present
  const [createdProfile, setCreatedProfile] = useState(null);

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    setIsRegistering(searchParams.get("register") === "1");
    setSignupStep(1);
    setError("");
    setFieldErrors({});
  }, [searchParams]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  // Derive editable profile values cleanly so OAuth user data seeds defaults without effect setState
  const username = usernameDraft !== null ? usernameDraft : (isOAuthOnboarding ? user?.username || "" : "");
  const providerAvatarUrl = isOAuthOnboarding ? user?.avatar_url || null : null;
  const activeCustomAvatarUrl =
    photoPreviewUrl ||
    (customUrlOverride !== undefined ? customUrlOverride : providerAvatarUrl || "");

  const selectedDiceBearUrl = getAvatarUrl(
    getPresetSeed(username, presetIndex, shuffleRound),
    gender
  );

  const validateCredentialsStep = () => {
    const errs = {};
    if (!email.trim()) errs.email = "Email is required";
    else if (!email.includes("@") || !email.split("@")[1]?.includes(".")) {
      errs.email = "Enter a valid email address";
    }
    if (!password) errs.password = "Password is required";
    else if (password.length < 6) errs.password = "Min 6 characters";
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateSignIn = () => {
    const errs = {};
    if (!username.trim()) errs.username = "Username is required";
    if (!password) errs.password = "Password is required";
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateProfileStep = () => {
    const errs = {};
    const clean = username.trim();
    if (!clean) errs.username = "Username is required";
    else if (clean.length < 3) errs.username = "Min 3 characters";
    else if (clean.length > 50) errs.username = "Max 50 characters";
    else if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
      errs.username = "Letters, numbers, and underscores only";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handlePhotoSelect = (file) => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setCustomUrlOverride(undefined);
  };

  const handleClearCustomAvatar = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl("");
    setCustomUrlOverride("");
  };

  const handleSelectProviderAvatar = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl("");
    setCustomUrlOverride(providerAvatarUrl || "");
  };

  const handleContinueToProfile = (e) => {
    e.preventDefault();
    setError("");
    if (!validateCredentialsStep()) return;
    setStepDir(1);
    setSignupStep(2);
  };

  const handleBackToCredentials = () => {
    setError("");
    setFieldErrors({});
    setStepDir(-1);
    setSignupStep(1);
  };

  const handleSignInSubmit = async (e) => {
    e.preventDefault();
    if (!validateSignIn()) return;
    setError("");
    setLoading(true);
    try {
      const data = await loginWithPassword(username.trim(), password);
      login(data.access_token);
      navigate("/app");
    } catch (err) {
      setError(err.message || "Sign in failed");
    } finally {
      setLoading(false);
    }
  };

  const finishWithCelebration = (cleanUser, previewUrl) => {
    setCreatedProfile({ username: cleanUser, preview: previewUrl });
    setStepDir(1);
    setSignupStep(3);
    redirectTimerRef.current = setTimeout(() => {
      navigate("/app");
    }, 1500);
  };

  const handleCreateAccountSubmit = async (e) => {
    e.preventDefault();
    if (!validateProfileStep()) return;
    setError("");
    setLoading(true);

    const cleanUser = username.trim();

    try {
      if (isOAuthOnboarding) {
        let finalAvatarUrl = activeCustomAvatarUrl && !photoFile
          ? activeCustomAvatarUrl
          : selectedDiceBearUrl;

        if (photoFile) {
          const uploaded = await uploadAttachment(photoFile);
          if (uploaded?.url) finalAvatarUrl = uploaded.url;
        }

        const updated = await updateUserProfile({
          username: cleanUser,
          avatar_url: finalAvatarUrl,
          gender,
        });

        if (updated?.access_token) {
          login(updated.access_token);
        } else if (updated) {
          setUser(updated);
        }

        finishWithCelebration(
          updated?.username || cleanUser,
          photoPreviewUrl || getAvatarUrl(cleanUser, gender, finalAvatarUrl)
        );
        return;
      }

      const fallbackAvatar = photoFile ? null : selectedDiceBearUrl;
      await registerAccount({
        username: cleanUser,
        email: email.trim(),
        password,
        gender,
        avatar_url: fallbackAvatar,
      });

      const tokenData = await loginWithPassword(cleanUser, password);
      let finalAvatar = fallbackAvatar;

      if (photoFile) {
        localStorage.setItem("token", tokenData.access_token);
        try {
          const uploaded = await uploadAttachment(photoFile);
          if (uploaded?.url) {
            await updateUserProfile({ avatar_url: uploaded.url });
            finalAvatar = uploaded.url;
          }
        } catch {
          finalAvatar = selectedDiceBearUrl;
        }
      }

      login(tokenData.access_token);
      finishWithCelebration(
        cleanUser,
        photoPreviewUrl || getAvatarUrl(cleanUser, gender, finalAvatar)
      );
    } catch (err) {
      setError(err.message || "Could not complete profile setup");
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (registerNext) => {
    setIsRegistering(registerNext);
    setSignupStep(1);
    setStepDir(1);
    setError("");
    setFieldErrors({});
    navigate(registerNext ? "/login?register=1" : "/login", { replace: true });
  };

  const startOAuth = (provider) => {
    localStorage.setItem("oauth_provider", provider);
    const origin = encodeURIComponent(window.location.origin);
    window.location.href = `${getApiBase()}/oauth/${provider}?redirect_origin=${origin}`;
  };

  const stepVariants = {
    enter: (direction) =>
      reduceMotion
        ? { opacity: 0 }
        : { opacity: 0, transform: `translate3d(${direction > 0 ? 22 : -22}px, 0, 0)` },
    center: {
      opacity: 1,
      transform: reduceMotion ? "none" : "translate3d(0, 0, 0)",
      transition: { duration: reduceMotion ? 0.14 : 0.24, ease: EASE_DRAWER },
    },
    exit: (direction) =>
      reduceMotion
        ? { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }
        : {
            opacity: 0,
            transform: `translate3d(${direction > 0 ? -22 : 22}px, 0, 0)`,
            transition: { duration: 0.16, ease: EASE_OUT },
          },
  };

  let activeCardKey = "signin";
  if (signupStep === 3) {
    activeCardKey = "signup-success";
  } else if (isOAuthOnboarding) {
    activeCardKey = user ? "signup-step-2" : "oauth-loading";
  } else if (isRegistering) {
    activeCardKey = signupStep === 2 ? "signup-step-2" : "signup-step-1";
  }

  return (
    <div ref={containerRef} className="min-h-screen w-full bg-paper-bg text-ink-primary grid grid-cols-1 lg:grid-cols-12">
      {/* ── LEFT SPECIFICATION PANEL ── */}
      <div className="hidden lg:flex lg:col-span-5 bg-[#141518] text-[#F4F3EE] p-12 flex-col justify-between border-r border-[#262930] relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage: "radial-gradient(circle, #ffffff 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
          aria-hidden="true"
        />
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="login-left-stagger inline-flex items-center gap-2 text-xs font-mono text-[#989DA8] hover:text-white transition-colors cursor-pointer mb-12"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to overview
          </button>

          <div className="login-left-stagger">
            <BrandWordmark markClassName="h-9 w-9" textClassName="text-xl" dark />
          </div>

          <h2 className="login-left-stagger font-display text-3xl font-bold tracking-tight leading-tight mt-10 mb-4">
            Chat with your team and run code together.
          </h2>
          <p className="login-left-stagger text-sm text-[#A1A6B0] leading-relaxed max-w-sm">
            Keep project discussions, code snippets, voice messages, and shared files in one place.
          </p>

          <ul className="login-left-stagger mt-8 space-y-3 text-sm text-[#D4D6DC]">
            <li className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-[#60A5FA] flex-shrink-0" />
              <span>Public and private project channels</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-[#60A5FA] flex-shrink-0" />
              <span>Run code in 8 programming languages</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-[#60A5FA] flex-shrink-0" />
              <span>Voice notes, replies, and file uploads</span>
            </li>
          </ul>
        </div>

        <div className="login-left-stagger relative z-10 pt-6 border-t border-[#262930]">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="text-xs font-medium text-[#93C5FD] hover:text-white cursor-pointer transition-colors"
          >
            Back to overview
          </button>
        </div>
      </div>

      {/* ── RIGHT FORM PANEL ── */}
      <div className="lg:col-span-7 bg-drafting-grid flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-8 min-h-screen overflow-y-auto relative">
        <div className="hidden lg:block fixed top-5 right-6 z-20">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-[420px] my-auto">
          <div className="flex items-center justify-between mb-4 lg:hidden">
            <BrandWordmark markClassName="h-8 w-8" textClassName="text-lg" />
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <button
                type="button"
                onClick={() => navigate("/")}
                className="btn-ghost text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            </div>
          </div>

          <div className="login-card-anim surface-elevated p-5 sm:p-7 overflow-hidden">
            {/* Segmented mode switcher (only shown for Sign in & Signup Step 1) */}
            {!isOAuthOnboarding && (!isRegistering || signupStep === 1) && (
              <div className="grid grid-cols-2 p-1 rounded-lg bg-paper-inset border border-paper-border mb-5">
                {[
                  { id: false, label: "Sign in" },
                  { id: true, label: "Create account" },
                ].map((m) => {
                  const active = isRegistering === m.id;
                  return (
                    <button
                      key={String(m.id)}
                      type="button"
                      onClick={() => switchMode(m.id)}
                      className={`relative py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                        active ? "text-ink-primary" : "text-ink-muted hover:text-ink-primary"
                      }`}
                    >
                      {active && (
                        <Motion.span
                          layoutId="auth-mode-pill"
                          transition={reduceMotion ? { duration: 0.01 } : SPRING_SNAPPY}
                          className="absolute inset-0 rounded-md bg-paper-elevated border border-paper-border shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <AnimatePresence mode="wait" custom={stepDir}>
              {/* ── OAUTH USER LOADING ── */}
              {activeCardKey === "oauth-loading" && (
                <Motion.div
                  key="oauth-loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="py-12 flex flex-col items-center gap-3 text-center"
                >
                  <Loader2 className="w-6 h-6 animate-spin text-cobalt" />
                  <p className="text-xs font-mono text-ink-secondary">
                    Preparing your profile setup...
                  </p>
                </Motion.div>
              )}

              {/* ── VIEW A: SIGN IN ── */}
              {activeCardKey === "signin" && (
                <Motion.div
                  key="signin"
                  custom={stepDir}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <div className="mb-5">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                      Sign in to DevChat
                    </h1>
                    <p className="text-xs text-ink-secondary mt-1">
                      Sign in with your username and password, or use GitHub or Google.
                    </p>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <Motion.div
                        initial={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
                        exit={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className="mb-4 flex items-start gap-2.5 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 rounded-lg px-3.5 py-2.5 text-signal-red text-xs"
                      >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </Motion.div>
                    )}
                  </AnimatePresence>

                  <form onSubmit={handleSignInSubmit} className="space-y-4">
                    <div>
                      <label htmlFor="signin-username" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                        Username
                      </label>
                      <input
                        id="signin-username"
                        name="username"
                        type="text"
                        value={username}
                        onChange={(e) => {
                          setUsernameDraft(e.target.value);
                          setFieldErrors((fe) => ({ ...fe, username: "" }));
                        }}
                        placeholder="your_username"
                        autoComplete="username"
                        className={`input-field ${fieldErrors.username ? "error" : ""}`}
                      />
                      {fieldErrors.username && (
                        <p className="text-signal-red text-xs mt-1">{fieldErrors.username}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="signin-password" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="signin-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setFieldErrors((fe) => ({ ...fe, password: "" }));
                          }}
                          placeholder="Your password"
                          autoComplete="current-password"
                          className={`input-field pr-10 ${fieldErrors.password ? "error" : ""}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary p-1 cursor-pointer"
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p className="text-signal-red text-xs mt-1">{fieldErrors.password}</p>
                      )}
                    </div>

                    <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-1">
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Signing in...
                        </>
                      ) : (
                        "Sign in"
                      )}
                    </button>
                  </form>

                  <div className="flex items-center gap-3 my-4">
                    <div className="flex-1 h-px bg-paper-border" />
                    <span className="text-[11px] font-mono text-ink-muted uppercase">or continue with</span>
                    <div className="flex-1 h-px bg-paper-border" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button type="button" onClick={() => startOAuth("github")} className="btn-secondary py-2 text-xs">
                      <GitHubIcon />
                      GitHub
                    </button>
                    <button type="button" onClick={() => startOAuth("google")} className="btn-secondary py-2 text-xs">
                      <GoogleIcon />
                      Google
                    </button>
                  </div>
                </Motion.div>
              )}

              {/* ── VIEW B: SIGNUP STEP 1 (EMAIL + PASSWORD) ── */}
              {activeCardKey === "signup-step-1" && (
                <Motion.div
                  key="signup-step-1"
                  custom={stepDir}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <div className="mb-4">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-mono text-[11px] font-medium text-cobalt">
                        Step 1 of 2
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-6 rounded-full bg-cobalt" />
                        <span className="h-1.5 w-6 rounded-full bg-paper-border" />
                      </div>
                    </div>
                    <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                      Create your account
                    </h1>
                    <p className="text-xs text-ink-secondary mt-1">
                      Enter your email and choose a password first.
                    </p>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <Motion.div
                        initial={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
                        exit={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className="mb-4 flex items-start gap-2.5 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 rounded-lg px-3.5 py-2.5 text-signal-red text-xs"
                      >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </Motion.div>
                    )}
                  </AnimatePresence>

                  <form onSubmit={handleContinueToProfile} className="space-y-4">
                    <div>
                      <label htmlFor="signup-email" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                        Email
                      </label>
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setFieldErrors((fe) => ({ ...fe, email: "" }));
                        }}
                        placeholder="you@company.com"
                        autoComplete="email"
                        className={`input-field ${fieldErrors.email ? "error" : ""}`}
                      />
                      {fieldErrors.email && (
                        <p className="text-signal-red text-xs mt-1">{fieldErrors.email}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="signup-password" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="signup-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setFieldErrors((fe) => ({ ...fe, password: "" }));
                          }}
                          placeholder="Min 6 characters"
                          autoComplete="new-password"
                          className={`input-field pr-10 ${fieldErrors.password ? "error" : ""}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary p-1 cursor-pointer"
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p className="text-signal-red text-xs mt-1">{fieldErrors.password}</p>
                      )}
                    </div>

                    <button type="submit" className="btn-primary w-full py-2.5 mt-1">
                      <span>Continue</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  <div className="flex items-center gap-3 my-4">
                    <div className="flex-1 h-px bg-paper-border" />
                    <span className="text-[11px] font-mono text-ink-muted uppercase">or continue with</span>
                    <div className="flex-1 h-px bg-paper-border" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button type="button" onClick={() => startOAuth("github")} className="btn-secondary py-2 text-xs">
                      <GitHubIcon />
                      GitHub
                    </button>
                    <button type="button" onClick={() => startOAuth("google")} className="btn-secondary py-2 text-xs">
                      <GoogleIcon />
                      Google
                    </button>
                  </div>
                </Motion.div>
              )}

              {/* ── VIEW C: STEP 2 (USERNAME + AVATAR + PHOTO) — EMAIL SIGNUP OR OAUTH ONBOARDING ── */}
              {activeCardKey === "signup-step-2" && (
                <Motion.div
                  key="signup-step-2"
                  custom={stepDir}
                  variants={stepVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  <div className="flex items-center justify-between gap-2 mb-4">
                    {isOAuthOnboarding ? (
                      <button
                        type="button"
                        onClick={() => navigate("/app", { replace: true })}
                        className="text-xs font-medium text-ink-muted hover:text-ink-primary cursor-pointer transition-colors"
                      >
                        Skip for now
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleBackToCredentials}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary cursor-pointer transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Back
                      </button>
                    )}

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-medium text-cobalt">
                        {isOAuthOnboarding ? "Finish profile" : "Step 2 of 2"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-6 rounded-full bg-cobalt" />
                        <span className="h-1.5 w-6 rounded-full bg-cobalt" />
                      </div>
                    </div>
                  </div>

                  <div className="mb-4">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                      Set up your profile
                    </h1>
                    <p className="text-xs text-ink-secondary mt-1">
                      Choose a username and pick an avatar or upload your photo.
                    </p>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <Motion.div
                        initial={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
                        exit={{ opacity: 0, transform: reduceMotion ? "none" : "translate3d(0, -4px, 0)" }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className="mb-4 flex items-start justify-between gap-2.5 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 rounded-lg px-3.5 py-2.5 text-signal-red text-xs"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                          <span>{error}</span>
                        </div>
                        {!isOAuthOnboarding && error.toLowerCase().includes("email") && (
                          <button
                            type="button"
                            onClick={handleBackToCredentials}
                            className="font-semibold underline flex-shrink-0 cursor-pointer"
                          >
                            Edit email
                          </button>
                        )}
                      </Motion.div>
                    )}
                  </AnimatePresence>

                  <form onSubmit={handleCreateAccountSubmit} className="space-y-4">
                    <AvatarPicker
                      usernameSeed={username}
                      gender={gender}
                      onGenderChange={setGender}
                      presetIndex={presetIndex}
                      onPresetIndexChange={setPresetIndex}
                      shuffleRound={shuffleRound}
                      onShuffle={() => setShuffleRound((r) => r + 1)}
                      customAvatarUrl={activeCustomAvatarUrl}
                      onPhotoSelect={handlePhotoSelect}
                      onClearCustom={handleClearCustomAvatar}
                      providerAvatarUrl={providerAvatarUrl}
                      onSelectProviderAvatar={handleSelectProviderAvatar}
                      onError={setError}
                    />

                    <div>
                      <label htmlFor="signup-username" className="block text-xs font-semibold text-ink-secondary mb-1.5">
                        Username
                      </label>
                      <input
                        id="signup-username"
                        name="username"
                        type="text"
                        value={username}
                        onChange={(e) => {
                          setUsernameDraft(e.target.value);
                          setFieldErrors((fe) => ({ ...fe, username: "" }));
                        }}
                        placeholder="your_username"
                        autoComplete="username"
                        className={`input-field ${fieldErrors.username ? "error" : ""}`}
                      />
                      {fieldErrors.username ? (
                        <p className="text-signal-red text-xs mt-1">{fieldErrors.username}</p>
                      ) : (
                        <p className="text-[11px] text-ink-muted mt-1">
                          3–50 characters, letters, numbers, and underscores.
                        </p>
                      )}
                    </div>

                    <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {isOAuthOnboarding ? "Saving profile..." : "Creating account..."}
                        </>
                      ) : isOAuthOnboarding ? (
                        "Save profile & continue"
                      ) : (
                        "Create account"
                      )}
                    </button>
                  </form>
                </Motion.div>
              )}

              {/* ── VIEW D: ANIMATED ACCOUNT CREATED CELEBRATION ── */}
              {activeCardKey === "signup-success" && (
                <Motion.div
                  key="signup-success"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "scale(0.94)" }}
                  animate={{ opacity: 1, transform: reduceMotion ? "none" : "scale(1)" }}
                  transition={{ duration: reduceMotion ? 0.16 : 0.28, ease: EASE_OUT }}
                  className="py-6 text-center space-y-5"
                >
                  <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
                    <svg viewBox="0 0 80 80" className="w-20 h-20" aria-hidden="true">
                      <Motion.circle
                        cx="40"
                        cy="40"
                        r="36"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3.5"
                        className="text-cobalt"
                        initial={{ pathLength: reduceMotion ? 1 : 0, opacity: 0.4 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{ duration: reduceMotion ? 0.12 : 0.42, ease: EASE_OUT }}
                      />
                      <Motion.path
                        d="M25 41.5 L35.5 51.5 L55 30.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="text-signal-green"
                        initial={{ pathLength: reduceMotion ? 1 : 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          duration: reduceMotion ? 0.12 : 0.34,
                          delay: reduceMotion ? 0 : 0.18,
                          ease: EASE_OUT,
                        }}
                      />
                    </svg>
                  </div>

                  {createdProfile && (
                    <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-paper-surface border border-paper-border">
                      <img
                        src={createdProfile.preview}
                        alt={createdProfile.username}
                        className="w-6 h-6 rounded-full object-cover border border-paper-border"
                      />
                      <span className="font-mono text-xs font-medium text-ink-primary">
                        @{createdProfile.username}
                      </span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
                      {isOAuthOnboarding ? "Profile ready" : "Account created"}
                    </h1>
                    <p className="text-xs text-ink-secondary">
                      Your profile is set up. Opening your DevChat workspace...
                    </p>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-paper-inset overflow-hidden">
                    <Motion.div
                      className="h-full w-full bg-cobalt origin-left"
                      initial={{ transform: reduceMotion ? "scaleX(1)" : "scaleX(0)" }}
                      animate={{ transform: "scaleX(1)" }}
                      transition={{ duration: reduceMotion ? 0.2 : 1.35, ease: "linear" }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
                      navigate("/app");
                    }}
                    className="btn-secondary w-full py-2 text-xs"
                  >
                    Open DevChat now
                  </button>
                </Motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
