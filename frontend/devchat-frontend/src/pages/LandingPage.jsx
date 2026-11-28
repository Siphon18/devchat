import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import {
  Play,
  Pause,
  Check,
  Terminal,
  Lock,
  Hash,
  Copy,
  MessageSquare,
  Mic,
  FolderKanban,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { BrandMark, BrandWordmark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { Button } from "../components/ui/Button";
import { LANGUAGES, STARTER_CODE } from "../config/languages";
import { highlightCode } from "../utils/highlight";
import { gsap, ScrollTrigger, useGSAP, attachMagnetic } from "../utils/gsap";
import { EASE_OUT, SPRING_SNAPPY } from "../utils/motion";

const DEMO_CHANNELS = [
  { id: "general", project: "Web App", name: "general", isPrivate: false },
  { id: "backend", project: "Web App", name: "backend", isPrivate: false },
  { id: "releases", project: "Web App", name: "releases", isPrivate: true },
];

const DEMO_SNIPPETS = [
  {
    id: "python",
    label: "Python",
    runtime: "0.03s",
    code: `def average_score(scores):
    if not scores:
        return 0
    return round(sum(scores) / len(scores), 1)

print("Average:", average_score([84, 91, 78, 95]))`,
    output: "Average: 87.0",
  },
  {
    id: "javascript",
    label: "JavaScript",
    runtime: "0.04s",
    code: `const tasks = ["API route", "Login form", "Tests"];
const done = tasks.map((t, i) => \`\${i + 1}. \${t}\`);
console.log(done.join(" | "));`,
    output: "1. API route | 2. Login form | 3. Tests",
  },
  {
    id: "go",
    label: "Go",
    runtime: "0.08s",
    code: `package main

import "fmt"

func main() {
    users := []string{"Priya", "Alex", "Maya"}
    fmt.Printf("%d members active\\n", len(users))
}`,
    output: "3 members active",
  },
  {
    id: "rust",
    label: "Rust",
    runtime: "0.12s",
    code: `fn main() {
    let items = [10, 20, 30];
    let total: i32 = items.iter().sum();
    println!("Total: {}", total);
}`,
    output: "Total: 60",
  },
];

const DEMO_MEMBERS = [
  { name: "Priya", handle: "priya", role: "Admin", online: true, color: "#1D4ED8" },
  { name: "Alex", handle: "alex", role: "Member", online: true, color: "#15803D" },
  { name: "Maya", handle: "maya", role: "Member", online: false, color: "#737782" },
];

const FEATURES = [
  {
    icon: MessageSquare,
    title: "Project Channels",
    description:
      "Organize conversations into projects with public channels for the whole team and private channels for smaller groups.",
  },
  {
    icon: Terminal,
    title: "Run Code in Chat",
    description:
      "Write Python, JavaScript, TypeScript, Java, C, C++, Go, or Rust in the message box and share the output with everyone in the room.",
  },
  {
    icon: Mic,
    title: "Voice Notes & Files",
    description:
      "Record quick voice messages straight from the chat bar, or drag and drop images and documents up to 15 MB.",
  },
  {
    icon: ShieldCheck,
    title: "Invites & Access Control",
    description:
      "Keep private projects closed by default, invite teammates by username, and approve or decline join requests from your inbox.",
  },
];

const STEPS = [
  {
    num: "1",
    title: "Create a project",
    description: "Set up a public or private project space for your class, team, or side project.",
  },
  {
    num: "2",
    title: "Open channels",
    description: "Add topic channels, invite teammates, and see who is currently online in each room.",
  },
  {
    num: "3",
    title: "Chat and run code",
    description: "Reply to messages, send voice notes, and run code snippets together in real time.",
  },
];

const WAVE_BARS = [26, 48, 70, 38, 84, 62, 44, 88, 72, 50, 80, 58, 36, 66, 84, 52, 42, 70, 54, 32];

export default function LandingPage() {
  const navigate = useNavigate();
  const { token } = useAuth();
  const reduceMotion = useReducedMotion();

  const pageRef = useRef(null);
  const ctaRef = useRef(null);

  const [activeChannelId, setActiveChannelId] = useState("general");
  const [activeLangId, setActiveLangId] = useState("python");
  const [execState, setExecState] = useState("done");
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [selectedRuntime, setSelectedRuntime] = useState(LANGUAGES[0]);
  const [copiedStarter, setCopiedStarter] = useState(false);

  const runTimerRef = useRef(null);
  const activeChannel = DEMO_CHANNELS.find((c) => c.id === activeChannelId) || DEMO_CHANNELS[0];
  const activeSnippet = DEMO_SNIPPETS.find((s) => s.id === activeLangId) || DEMO_SNIPPETS[0];

  useEffect(() => {
    return () => {
      if (runTimerRef.current) clearTimeout(runTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!voicePlaying) return undefined;
    const id = setInterval(() => {
      setVoiceProgress((p) => {
        if (p >= 100) {
          setVoicePlaying(false);
          return 0;
        }
        return p + 5;
      });
    }, 110);
    return () => clearInterval(id);
  }, [voicePlaying]);

  useEffect(() => {
    if (!ctaRef.current) return undefined;
    return attachMagnetic(ctaRef.current, 0.18);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.to(".nav-scroll-progress", {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: pageRef.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.15,
          },
        });

        gsap.from(".hero-reveal", {
          opacity: 0,
          y: 18,
          duration: 0.55,
          stagger: 0.08,
          ease: "power3.out",
          clearProps: "transform",
        });

        gsap.from(".feature-card", {
          opacity: 0,
          y: 20,
          duration: 0.45,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".features-grid",
            start: "top 92%",
            once: true,
          },
        });

        gsap.from(".step-card", {
          opacity: 0,
          y: 18,
          duration: 0.45,
          stagger: 0.1,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".steps-grid",
            start: "top 92%",
            once: true,
          },
        });

        gsap.from(".runtime-card", {
          opacity: 0,
          y: 16,
          duration: 0.4,
          stagger: { each: 0.04, from: "start", grid: "auto" },
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".runtime-grid",
            start: "top 92%",
            once: true,
          },
        });

        let cancelled = false;
        document.fonts?.ready?.then(() => {
          if (!cancelled) ScrollTrigger.refresh();
        });
        return () => {
          cancelled = true;
        };
      });

      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.from(".hero-reveal, .feature-card, .step-card, .runtime-card", {
          opacity: 0,
          duration: 0.2,
          ease: "power1.out",
          clearProps: "opacity",
        });
      });

      return () => mm.revert();
    },
    { scope: pageRef }
  );

  const handleRunDemo = (langId = activeLangId) => {
    if (runTimerRef.current) clearTimeout(runTimerRef.current);
    setActiveLangId(langId);
    setExecState("running");
    runTimerRef.current = setTimeout(() => {
      setExecState("done");
    }, 450);
  };

  const handleCopyStarter = async () => {
    try {
      await navigator.clipboard.writeText(STARTER_CODE[selectedRuntime.value] || "");
      setCopiedStarter(true);
      setTimeout(() => setCopiedStarter(false), 1500);
    } catch {
      // ignore clipboard error
    }
  };

  const snippetLines = activeSnippet.code.split("\n");
  const starterLines = (STARTER_CODE[selectedRuntime.value] || "").split("\n");

  return (
    <div ref={pageRef} className="min-h-screen bg-paper-bg text-ink-primary flex flex-col">
      {/* ── HEADER ── */}
      <header className="sticky top-0 z-50 bg-paper-bg/95 backdrop-blur-sm border-b border-paper-border">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" })}
            className="text-left cursor-pointer flex-shrink-0"
          >
            <BrandWordmark markClassName="h-8 w-8" textClassName="text-lg" />
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-ink-secondary">
            <a href="#preview-stage" className="hover:text-ink-primary transition-colors">
              Preview
            </a>
            <a href="#features" className="hover:text-ink-primary transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-ink-primary transition-colors">
              How it works
            </a>
            <a href="#languages" className="hover:text-ink-primary transition-colors">
              Languages
            </a>
          </nav>

          <div className="flex items-center gap-2 flex-shrink-0">
            <ThemeToggle />
            {token ? (
              <Button onClick={() => navigate("/app")}>Open DevChat</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => navigate("/login")}>
                  Sign in
                </Button>
                <Button onClick={() => navigate("/login?register=1")}>Get started</Button>
              </>
            )}
          </div>
        </div>
        <div
          className="nav-scroll-progress h-[2px] w-full bg-cobalt origin-left scale-x-0"
          aria-hidden="true"
        />
      </header>

      {/* ── HERO + STRUCTURED APP PREVIEW ── */}
      <section className="relative border-b border-paper-border bg-drafting-grid">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 lg:py-20 space-y-12">
          <div className="max-w-2xl space-y-5">
            <h1 className="hero-reveal font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] text-ink-primary">
              Team chat with a built-in code runner.
            </h1>

            <p className="hero-reveal text-base sm:text-lg text-ink-secondary leading-relaxed">
              Keep project discussions, runnable code snippets, voice notes, and shared files together in real-time channels.
            </p>

            <div className="hero-reveal flex flex-wrap items-center gap-3 pt-1">
              <Button
                ref={ctaRef}
                size="lg"
                onClick={() => navigate(token ? "/app" : "/login?register=1")}
              >
                {token ? "Open DevChat" : "Create an account"}
              </Button>
              {!token && (
                <Button size="lg" variant="secondary" onClick={() => navigate("/login")}>
                  Sign in
                </Button>
              )}
            </div>
          </div>

          {/* Structured 3-Column App Preview */}
          <div id="preview-stage" className="hero-reveal surface-elevated overflow-hidden">
            <div className="px-4 py-3 border-b border-paper-border bg-paper-surface flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BrandMark className="h-5 w-5" />
                <span className="font-display font-bold text-xs text-ink-primary">
                  {activeChannel.project}
                </span>
                <span className="text-ink-muted text-xs">/</span>
                <span className="font-mono text-xs font-medium text-ink-secondary">
                  #{activeChannel.name}
                </span>
              </div>
              <span className="font-mono text-[11px] text-ink-muted">
                8 languages
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 bg-paper-elevated">
              {/* Left Channels Column */}
              <div className="lg:col-span-3 min-w-0 border-b lg:border-b-0 lg:border-r border-paper-border bg-paper-surface p-3.5 space-y-2">
                <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Channels
                </div>
                <div className="space-y-1">
                  {DEMO_CHANNELS.map((ch) => {
                    const selected = ch.id === activeChannelId;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setActiveChannelId(ch.id)}
                        className={`relative w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left cursor-pointer ${
                          selected ? "text-cobalt font-semibold" : "text-ink-secondary hover:bg-paper-hover"
                        }`}
                      >
                        {selected && (
                          <Motion.span
                            layoutId="landing-channel-pill"
                            transition={reduceMotion ? { duration: 0.01 } : SPRING_SNAPPY}
                            className="absolute inset-0 rounded-lg bg-cobalt-soft border border-cobalt-border"
                          />
                        )}
                        <span className="relative z-10 flex items-center gap-2 min-w-0">
                          {ch.isPrivate ? (
                            <Lock className="w-3.5 h-3.5 text-signal-amber flex-shrink-0" />
                          ) : (
                            <Hash className="w-3.5 h-3.5 flex-shrink-0 opacity-70" />
                          )}
                          <span className="truncate">{ch.name}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Center Messages & Code Runner Column */}
              <div className="lg:col-span-6 min-w-0 p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-cobalt text-white font-mono text-xs font-semibold flex items-center justify-center flex-shrink-0">
                    PR
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="text-sm font-semibold text-ink-primary">Priya</span>
                      <span className="font-mono text-[11px] text-ink-muted">2:14 PM</span>
                    </div>
                    <p className="text-sm text-ink-secondary leading-relaxed">
                      {activeChannel.id === "releases"
                        ? "Only invited team members can open this private channel."
                        : "Can someone test this snippet before we merge?"}
                    </p>
                  </div>
                </div>

                {/* Code Card */}
                <div className="code-well overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-well-header border-b border-well-border flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 flex-wrap">
                      {DEMO_SNIPPETS.map((item) => {
                        const selected = item.id === activeLangId;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleRunDemo(item.id)}
                            className={`relative px-2.5 py-1 rounded font-mono text-[11px] font-medium cursor-pointer transition-colors ${
                              selected ? "text-white" : "text-well-muted hover:text-well-ink"
                            }`}
                          >
                            {selected && (
                              <Motion.span
                                layoutId="landing-lang-pill"
                                transition={reduceMotion ? { duration: 0.01 } : SPRING_SNAPPY}
                                className="absolute inset-0 rounded bg-cobalt"
                              />
                            )}
                            <span className="relative z-10">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRunDemo(activeLangId)}
                      disabled={execState === "running"}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-white/10 hover:bg-white/18 text-xs font-medium text-white cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      {execState === "running" ? "Running..." : "Run"}
                    </button>
                  </div>

                  <Motion.div
                    key={activeSnippet.id}
                    initial={reduceMotion ? false : { opacity: 0.25, filter: "blur(2px)" }}
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    transition={{ duration: 0.16, ease: EASE_OUT }}
                    className="flex text-[12px] leading-relaxed font-mono overflow-x-auto well-scroll"
                  >
                    <div className="py-3 pl-3 pr-2.5 text-right select-none text-well-muted/45 border-r border-well-border/60">
                      {snippetLines.map((_, idx) => (
                        <div key={idx}>{idx + 1}</div>
                      ))}
                    </div>
                    <pre className="py-3 px-3.5 flex-1">
                      <code
                        className="hljs"
                        dangerouslySetInnerHTML={{
                          __html: highlightCode(activeSnippet.code, activeSnippet.id),
                        }}
                      />
                    </pre>
                  </Motion.div>

                  <div className="px-3.5 py-2 border-t border-well-border bg-[#0C0D10] flex items-center justify-between gap-3 font-mono text-xs">
                    {execState === "running" ? (
                      <span className="text-amber-400">Running...</span>
                    ) : (
                      <span className="text-emerald-400 truncate inline-flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 flex-shrink-0" />
                        {activeSnippet.output}
                      </span>
                    )}
                    <span className="text-well-muted flex-shrink-0">
                      {execState === "running" ? "" : activeSnippet.runtime}
                    </span>
                  </div>
                </div>

                {/* Voice Message */}
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-signal-green text-white font-mono text-xs font-semibold flex items-center justify-center flex-shrink-0">
                    AL
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 mb-1.5">
                      <span className="text-sm font-semibold text-ink-primary">Alex</span>
                      <span className="font-mono text-[11px] text-ink-muted">2:15 PM</span>
                    </div>
                    <div className="inline-flex items-center gap-2.5 px-3 py-2 rounded-lg bg-paper-surface border border-paper-border">
                      <button
                        type="button"
                        onClick={() => setVoicePlaying((v) => !v)}
                        aria-label={voicePlaying ? "Pause voice note" : "Play voice note"}
                        className="w-7 h-7 rounded-md bg-cobalt text-white flex items-center justify-center flex-shrink-0 cursor-pointer hover:bg-cobalt-hover transition-colors"
                      >
                        {voicePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                      <div className="flex items-center gap-[3px] h-5" aria-hidden="true">
                        {WAVE_BARS.map((heightPct, idx) => {
                          const barPct = (idx / WAVE_BARS.length) * 100;
                          const active = barPct <= voiceProgress;
                          return (
                            <span
                              key={idx}
                              className={`w-[3px] rounded-full transition-colors ${
                                active ? "bg-cobalt" : "bg-paper-border-hi"
                              }`}
                              style={{ height: `${Math.max(24, heightPct)}%` }}
                            />
                          );
                        })}
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted">0:12</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Members Column */}
              <div className="lg:col-span-3 min-w-0 border-t lg:border-t-0 lg:border-l border-paper-border bg-paper-surface p-3.5 space-y-2.5">
                <div className="flex items-center justify-between px-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Members
                  </span>
                  <span className="font-mono text-[11px] text-signal-green font-medium">2 online</span>
                </div>

                <div className="space-y-1.5">
                  {DEMO_MEMBERS.map((m) => (
                    <div
                      key={m.handle}
                      className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg ${
                        m.online ? "text-ink-primary" : "text-ink-muted opacity-70"
                      }`}
                    >
                      <div className="relative flex-shrink-0">
                        <div
                          className="w-7 h-7 rounded-full font-mono text-[10px] font-bold text-white flex items-center justify-center"
                          style={{ backgroundColor: m.color }}
                        >
                          {m.name.substring(0, 2).toUpperCase()}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-paper-surface ${
                            m.online ? "bg-signal-green" : "bg-paper-border-hi"
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{m.name}</div>
                        <div className="font-mono text-[10px] text-ink-muted">
                          {m.role}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section id="features" className="py-16 lg:py-20 border-b border-paper-border bg-paper-surface">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-primary">
              Everything your team needs in one chat app
            </h2>
            <p className="text-sm sm:text-base text-ink-secondary">
              Built for teams, study groups, and developers who want messaging and code execution side by side.
            </p>
          </div>

          <div className="features-grid grid grid-cols-1 md:grid-cols-2 gap-5">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="feature-card surface-elevated p-6 flex items-start gap-4"
                >
                  <div className="w-10 h-10 rounded-lg bg-cobalt-soft border border-cobalt-border text-cobalt flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <h3 className="font-display font-bold text-base text-ink-primary">
                      {feat.title}
                    </h3>
                    <p className="text-sm text-ink-secondary leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="how-it-works" className="py-16 lg:py-20 border-b border-paper-border bg-paper-bg">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-10">
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-primary">
              How it works
            </h2>
            <p className="text-sm sm:text-base text-ink-secondary">
              Start a project, invite your teammates, and share runnable code in a minute.
            </p>
          </div>

          <div className="steps-grid grid grid-cols-1 md:grid-cols-3 gap-5">
            {STEPS.map((step) => (
              <div key={step.num} className="step-card surface-card p-6 space-y-3 bg-paper-elevated">
                <div className="w-8 h-8 rounded-lg bg-ink-primary text-paper-bg font-mono text-xs font-bold flex items-center justify-center">
                  {step.num}
                </div>
                <h3 className="font-display font-bold text-base text-ink-primary">
                  {step.title}
                </h3>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SUPPORTED LANGUAGES ── */}
      <section id="languages" className="py-16 lg:py-20 border-b border-paper-border bg-paper-surface">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-8">
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-primary">
              Supported languages
            </h2>
            <p className="text-sm sm:text-base text-ink-secondary">
              Click a language to preview its starter template inside the editor.
            </p>
          </div>

          <div className="runtime-grid grid grid-cols-2 sm:grid-cols-4 gap-3">
            {LANGUAGES.map((lang) => {
              const selected = selectedRuntime.value === lang.value;
              return (
                <button
                  key={lang.value}
                  type="button"
                  onClick={() => setSelectedRuntime(lang)}
                  className={`runtime-card interactive-card text-left p-4 rounded-xl border cursor-pointer ${
                    selected
                      ? "bg-paper-elevated border-cobalt ring-2 ring-cobalt/15"
                      : "bg-paper-bg border-paper-border"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <span
                      className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                        selected
                          ? "bg-cobalt text-white"
                          : "bg-paper-inset text-ink-primary border border-paper-border"
                      }`}
                    >
                      {lang.short}
                    </span>
                    <FolderKanban className="w-3.5 h-3.5 text-ink-muted" />
                  </div>
                  <div className="font-display font-bold text-sm text-ink-primary">{lang.label}</div>
                </button>
              );
            })}
          </div>

          <div className="code-well overflow-hidden">
            <div className="px-4 py-2.5 bg-well-header border-b border-well-border flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-white font-semibold">{selectedRuntime.label}</span>
                <span className="text-well-muted text-[11px] truncate">{selectedRuntime.runtimeHint}</span>
              </div>
              <button
                type="button"
                onClick={handleCopyStarter}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-well-ink text-[11px] cursor-pointer transition-colors"
              >
                {copiedStarter ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedStarter ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <div className="flex text-[12.5px] font-mono overflow-x-auto well-scroll">
              <div className="py-4 pl-3.5 pr-3 text-right select-none text-well-muted/45 border-r border-well-border/60">
                {starterLines.map((_, idx) => (
                  <div key={idx}>{idx + 1}</div>
                ))}
              </div>
              <pre className="py-4 px-4 flex-1">
                <code
                  className="hljs"
                  dangerouslySetInnerHTML={{
                    __html: highlightCode(STARTER_CODE[selectedRuntime.value], selectedRuntime.value),
                  }}
                />
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA BAND ── */}
      <section className="py-16 px-5 sm:px-8 bg-paper-bg border-b border-paper-border">
        <div className="max-w-6xl mx-auto rounded-2xl bg-[#141518] dark:bg-[#17191E] text-[#F4F3EE] border border-[#262930] dark:border-[#323744] p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Ready to try DevChat?
            </h2>
            <p className="text-sm text-[#A1A6B0] leading-relaxed">
              Sign up to create a project channel and run code snippets with your team.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 flex-shrink-0">
            {!token && (
              <Button
                size="lg"
                variant="secondary"
                onClick={() => navigate("/login")}
                className="bg-white/10 text-white border-white/20 hover:bg-white/15"
              >
                Sign in
              </Button>
            )}
            <Button
              size="lg"
              onClick={() => navigate(token ? "/app" : "/login?register=1")}
            >
              {token ? "Open DevChat" : "Create account"}
            </Button>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="mt-auto py-8 px-5 sm:px-8 bg-paper-surface">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-ink-muted">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-6 w-6" />
            <span className="font-semibold text-ink-primary">DevChat</span>
            <span>Real-time chat and code runner</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-ink-primary transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-ink-primary transition-colors">How it works</a>
            <button
              type="button"
              onClick={() => navigate(token ? "/app" : "/login")}
              className="hover:text-ink-primary transition-colors cursor-pointer"
            >
              {token ? "Open App" : "Sign in"}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
