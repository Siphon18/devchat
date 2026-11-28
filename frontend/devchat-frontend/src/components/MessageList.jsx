import { useRef, useEffect, useState, useMemo, Fragment } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import {
  Reply,
  Pencil,
  Trash2,
  Copy,
  Check,
  Code2,
  Play,
  Pause,
  FileText,
  ExternalLink,
  Ban,
  ChevronDown,
  ChevronUp,
  ArrowDown,
  X,
} from "lucide-react";
import { getAvatarUrl } from "../utils/avatar";
import { getLanguageMeta } from "../config/languages";
import { highlightCode } from "../utils/highlight";
import { EASE_OUT, fade, fadeUp, lightboxPanel, pickVariants } from "../utils/motion";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function formatTime(timestamp) {
  if (!timestamp) return "";
  try {
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) return "";
    const diff = Date.now() - date.getTime();
    if (diff < MINUTE) return "just now";
    if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
    if (diff < DAY) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (diff < 2 * DAY) return `Yesterday ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function isSameUser(a, b) {
  return a?.message?.sender === b?.message?.sender;
}

function withinMinutes(a, b, mins = 5) {
  try {
    return Math.abs(new Date(a.message.timestamp) - new Date(b.message.timestamp)) < mins * 60000;
  } catch {
    return false;
  }
}

function getMessageAvatarUrl(sender, currentUser, members) {
  if (sender === currentUser?.username) {
    return getAvatarUrl(currentUser.username, currentUser.gender, currentUser.avatar_url);
  }
  const member = members.find((m) => m.username === sender);
  return getAvatarUrl(sender, member?.gender || null, member?.avatar_url || null);
}

function getDisplayName(sender, currentUser, members) {
  if (sender === currentUser?.username) {
    return currentUser.nickname || currentUser.username;
  }
  const member = members.find((m) => m.username === sender);
  return member?.nickname || sender;
}

function resolveUrl(url) {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  if (url.startsWith("/")) return `${API_BASE}${url}`;
  return `${API_BASE}/${url}`;
}

/**
 * Lightweight, safe inline markdown renderer (links, **bold**, *italic*, `code`).
 */
function FormattedText({ text }) {
  const parts = useMemo(() => {
    const tokens = [];
    const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s<]+)/g;
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({ type: "text", value: text.slice(lastIndex, match.index) });
      }
      const raw = match[0];
      if (raw.startsWith("`")) {
        tokens.push({ type: "code", value: raw.slice(1, -1) });
      } else if (raw.startsWith("**")) {
        tokens.push({ type: "bold", value: raw.slice(2, -2) });
      } else if (raw.startsWith("*")) {
        tokens.push({ type: "italic", value: raw.slice(1, -1) });
      } else {
        tokens.push({ type: "link", value: raw });
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      tokens.push({ type: "text", value: text.slice(lastIndex) });
    }
    return tokens;
  }, [text]);

  return (
    <>
      {parts.map((tok, i) => {
        if (tok.type === "code") {
          return (
            <code
              key={i}
              className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-paper-inset border border-paper-border text-ink-primary"
            >
              {tok.value}
            </code>
          );
        }
        if (tok.type === "bold") {
          return <strong key={i} className="font-semibold text-ink-primary">{tok.value}</strong>;
        }
        if (tok.type === "italic") {
          return <em key={i} className="italic">{tok.value}</em>;
        }
        if (tok.type === "link") {
          return (
            <a
              key={i}
              href={tok.value}
              target="_blank"
              rel="noreferrer noopener"
              className="text-cobalt underline decoration-cobalt/40 hover:decoration-cobalt break-all"
            >
              {tok.value}
            </a>
          );
        }
        return <Fragment key={i}>{tok.value}</Fragment>;
      })}
    </>
  );
}

export default function MessageList({
  messages,
  user,
  members = [],
  onlineUsers = [],
  scrollContainerRef,
  onEdit,
  onDelete,
  onReply,
  onReuseCode,
}) {
  const bottomRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const [lightboxImage, setLightboxImage] = useState(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [initialIds] = useState(() => new Set(messages.map((m) => m.message?.id).filter(Boolean)));
  const prevLenRef = useRef(0);

  // Smart scroll: snap on initial load, smooth only if already near bottom
  useEffect(() => {
    const container = scrollContainerRef?.current;
    const prevLen = prevLenRef.current;
    prevLenRef.current = messages.length;

    if (!container) {
      bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
      return;
    }

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;

    let rafId = 0;
    if (prevLen === 0 || distanceFromBottom < 180) {
      bottomRef.current?.scrollIntoView({
        behavior: prevLen === 0 || reduceMotion ? "auto" : "smooth",
      });
      rafId = requestAnimationFrame(() => setShowJumpToLatest(false));
    } else if (messages.length > prevLen) {
      rafId = requestAnimationFrame(() => setShowJumpToLatest(true));
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [messages.length, scrollContainerRef, reduceMotion]);

  useEffect(() => {
    const container = scrollContainerRef?.current;
    if (!container) return undefined;
    const onScroll = () => {
      const dist = container.scrollHeight - container.scrollTop - container.clientHeight;
      if (dist < 140) setShowJumpToLatest(false);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [scrollContainerRef]);

  return (
    <>
      <div className="flex flex-col gap-0.5 pb-2">
        {messages.map((msg, i) => {
          const isUser = msg.message.sender === user?.username;
          const prev = messages[i - 1];
          const isGrouped = prev && isSameUser(prev, msg) && withinMinutes(prev, msg);
          const isNew = !initialIds.has(msg.message.id);
          return (
            <MessageBubble
              key={msg.message.id}
              msg={msg}
              isUser={isUser}
              isGrouped={isGrouped}
              isNew={isNew}
              reduceMotion={reduceMotion}
              currentUser={user}
              members={members}
              isOnline={onlineUsers.includes(msg.message.sender)}
              onEdit={onEdit}
              onDelete={onDelete}
              onReply={onReply}
              onReuseCode={onReuseCode}
              onPreviewImage={setLightboxImage}
            />
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Floating jump-to-latest pill */}
      <AnimatePresence>
        {showJumpToLatest && (
          <Motion.button
            type="button"
            variants={pickVariants(fadeUp, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => {
              bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
              setShowJumpToLatest(false);
            }}
            className="sticky bottom-3 self-center z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-ink-primary text-paper-bg text-xs font-medium shadow-lg cursor-pointer hover:opacity-95"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            Jump to latest
          </Motion.button>
        )}
      </AnimatePresence>

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <Motion.div
            variants={pickVariants(fade, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 bg-[#141518]/80 backdrop-blur-[2px] z-[250] flex items-center justify-center p-4"
          >
            <Motion.div
              variants={pickVariants(lightboxPanel, reduceMotion)}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] flex flex-col bg-paper-elevated rounded-xl border border-paper-border-hi overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-2.5 border-b border-paper-border flex items-center justify-between gap-4 bg-paper-surface">
                <span className="font-mono text-xs text-ink-primary truncate">
                  {lightboxImage.name}
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={lightboxImage.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost text-xs py-1 px-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    className="btn-icon"
                    aria-label="Close image preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                className="max-h-[80vh] w-auto object-contain bg-[#111214]"
              />
            </Motion.div>
          </Motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function MessageBubble({
  msg,
  isUser,
  isGrouped,
  isNew,
  reduceMotion,
  currentUser,
  members,
  isOnline,
  onEdit,
  onDelete,
  onReply,
  onReuseCode,
  onPreviewImage,
}) {
  const avatarUrl = getMessageAvatarUrl(msg.message.sender, currentUser, members);
  const displayName = getDisplayName(msg.message.sender, currentUser, members);

  return (
    <Motion.div
      className={`message-row group/row flex gap-3 px-2 py-1 rounded-lg hover:bg-paper-inset/60 transition-colors w-full ${
        isUser ? "flex-row-reverse" : "flex-row"
      } ${isGrouped ? "mt-0" : "mt-3"}`}
      variants={pickVariants(fadeUp, reduceMotion)}
      initial={isNew ? "hidden" : false}
      animate="visible"
    >
      {!isUser && (
        <div className="flex-shrink-0 w-9 self-end">
          {!isGrouped && (
            <div className="relative">
              <img
                src={avatarUrl}
                alt={displayName}
                className="w-8 h-8 rounded-full border border-paper-border bg-paper-elevated object-cover"
              />
              {isOnline && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-signal-green border-2 border-paper-bg" />
              )}
            </div>
          )}
        </div>
      )}

      <div className={`flex flex-col max-w-[90%] sm:max-w-[78%] relative ${isUser ? "items-end" : "items-start"}`}>
        {!isGrouped && (
          <div className="flex items-baseline gap-2 mb-1">
            {!isUser && (
              <span className="text-xs font-semibold text-ink-primary">{displayName}</span>
            )}
            <span className="font-mono text-[11px] text-ink-muted flex items-center gap-1.5">
              {formatTime(msg.message.timestamp)}
              {msg.message.is_edited && !msg.message.is_deleted && (
                <span className="text-[10px] px-1 py-0.5 rounded bg-paper-inset border border-paper-border">
                  edited
                </span>
              )}
            </span>
          </div>
        )}

        {msg.message.reply_to && !msg.message.is_deleted && (
          <div
            className={`flex items-center gap-1.5 mb-1 text-xs max-w-full px-2.5 py-1 rounded-md bg-paper-inset border border-paper-border ${
              isUser ? "self-end" : "self-start"
            }`}
          >
            <Reply className="w-3 h-3 text-cobalt flex-shrink-0" />
            <span className="font-semibold text-ink-primary flex-shrink-0">
              {msg.message.reply_to.sender}
            </span>
            <span className="text-ink-muted truncate max-w-[260px]">
              {msg.message.reply_to.content || "Attachment"}
            </span>
          </div>
        )}

        <div className={`relative flex items-center w-full ${isUser ? "justify-end" : "justify-start"}`}>
          {!msg.message.is_deleted && (
            <div className={`message-actions ${isUser ? "!right-auto !left-2" : ""}`}>
              <button type="button" onClick={() => onReply(msg)} title="Reply" aria-label="Reply">
                <Reply className="w-3.5 h-3.5" />
              </button>
              {isUser && (
                <>
                  <button type="button" onClick={() => onEdit(msg)} title="Edit" aria-label="Edit">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(msg.message.id)}
                    className="danger"
                    title="Delete"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}

          {msg.message.is_deleted ? (
            <div className="px-3.5 py-2 rounded-lg border border-paper-border bg-paper-surface text-xs italic text-ink-muted inline-flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5" />
              This message was deleted.
            </div>
          ) : msg.message.type === "code" ? (
            <CodeMessage msg={msg} onReuseCode={onReuseCode} onPreviewImage={onPreviewImage} />
          ) : (
            <TextMessage msg={msg} isUser={isUser} onPreviewImage={onPreviewImage} />
          )}
        </div>
      </div>
    </Motion.div>
  );
}

function TextMessage({ msg, isUser, onPreviewImage }) {
  const attachments = msg.message.attachments || [];
  return (
    <div
      className={`rounded-xl overflow-hidden max-w-full border ${
        isUser
          ? "bg-cobalt-soft border-cobalt-border text-ink-primary"
          : "bg-paper-elevated border-paper-border text-ink-primary"
      }`}
    >
      {msg.message.content && (
        <div className="px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">
          <FormattedText text={msg.message.content} />
        </div>
      )}
      {attachments.length > 0 && (
        <AttachmentBlock attachments={attachments} onPreviewImage={onPreviewImage} />
      )}
    </div>
  );
}

function CodeMessage({ msg, onReuseCode, onPreviewImage }) {
  const [copied, setCopied] = useState(false);
  const reduceMotion = useReducedMotion();
  const attachments = msg.message.attachments || [];
  const languageMeta = getLanguageMeta(msg.message.language);
  const lines = (msg.message.content || "").split("\n");
  const highlighted = useMemo(
    () => highlightCode(msg.message.content, msg.message.language || "python"),
    [msg.message.content, msg.message.language]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(msg.message.content || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="code-well w-full overflow-hidden shadow-sm">
      <div className="px-3.5 py-2 bg-well-header border-b border-well-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-white/10 text-white">
            {languageMeta.short}
          </span>
          <span className="font-mono text-xs text-well-ink truncate">{languageMeta.label}</span>
          <span className="font-mono text-[10px] text-well-muted">
            {lines.length}L
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {msg.execution?.status && (
            <span
              className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded transition-colors duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                msg.execution.status === "running"
                  ? "bg-amber-500/15 text-amber-300"
                  : msg.execution.status === "success"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-red-500/15 text-red-300"
              }`}
            >
              {msg.execution.status === "running"
                ? "Running"
                : msg.execution.status === "success"
                ? "Done"
                : "Error"}
            </span>
          )}
          {onReuseCode && (
            <button
              type="button"
              onClick={() => onReuseCode(msg.message.content, msg.message.language)}
              className="p-1 rounded hover:bg-white/10 text-well-muted hover:text-white cursor-pointer transition-[background-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95"
              title="Load into code editor"
              aria-label="Load into code editor"
            >
              <Code2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="p-1 rounded hover:bg-white/10 text-well-muted hover:text-white cursor-pointer transition-[background-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95"
            title="Copy code"
            aria-label="Copy code"
          >
            <Motion.span
              key={copied ? "check" : "copy"}
              initial={reduceMotion ? false : { opacity: 0, transform: "scale(0.85)" }}
              animate={{ opacity: 1, transform: reduceMotion ? "none" : "scale(1)" }}
              transition={{ duration: 0.14, ease: EASE_OUT }}
              className="inline-flex items-center justify-center"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </Motion.span>
          </button>
        </div>
      </div>

      <div className="flex text-[12.5px] leading-relaxed font-mono overflow-x-auto well-scroll">
        <div
          aria-hidden="true"
          className="py-3 pl-3 pr-2.5 text-right select-none text-well-muted/45 border-r border-well-border/60"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <pre className="py-3 px-4 flex-1">
          <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
        </pre>
      </div>

      {msg.execution && <ExecutionBlock execution={msg.execution} />}
      {attachments.length > 0 && (
        <div className="bg-paper-elevated pt-2">
          <AttachmentBlock attachments={attachments} onPreviewImage={onPreviewImage} />
        </div>
      )}
    </div>
  );
}

function ExecutionBlock({ execution }) {
  const [collapsed, setCollapsed] = useState(false);
  const reduceMotion = useReducedMotion();
  const [animateOutput] = useState(() => execution?.status === "running");
  if (!execution) return null;

  const outputText = execution.status === "error" ? execution.stderr || "Unknown error" : execution.stdout || "";
  const lineCount = outputText ? outputText.split("\n").length : 0;
  const isLong = lineCount > 14;

  const outputBody = outputText ? (
    <pre
      className={`whitespace-pre-wrap break-words leading-relaxed overflow-x-auto well-scroll ${
        collapsed ? "max-h-24 overflow-hidden" : ""
      }`}
    >
      {outputText}
    </pre>
  ) : (
    <span className="text-[11px] text-well-muted italic">Finished with empty output.</span>
  );

  return (
    <div
      className={`border-t border-well-border px-4 py-2.5 font-mono text-xs transition-colors duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        execution.status === "running"
          ? "bg-amber-950/25 text-amber-300"
          : execution.status === "error"
          ? "bg-red-950/25 text-red-300"
          : "bg-[#0C0D10] text-emerald-300"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              execution.status === "running"
                ? "bg-amber-400 animate-pulse"
                : execution.status === "error"
                ? "bg-red-400"
                : "bg-emerald-400"
            }`}
          />
          <span className="uppercase text-[10px] tracking-wider font-semibold">
            {execution.status === "running"
              ? "Running..."
              : execution.status === "error"
              ? "Error"
              : "Output"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-well-muted text-[11px]">
          {execution.runtime && <span>{execution.runtime}</span>}
          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 text-well-muted hover:text-white cursor-pointer"
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{collapsed ? "Expand" : "Collapse"}</span>
            </button>
          )}
        </div>
      </div>

      {execution.status !== "running" && (
        animateOutput && !reduceMotion ? (
          <Motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
          >
            {outputBody}
          </Motion.div>
        ) : (
          outputBody
        )
      )}
    </div>
  );
}

function AttachmentBlock({ attachments, onPreviewImage }) {
  return (
    <div className="px-3 pb-3 pt-1 space-y-2">
      {attachments.map((att, idx) => {
        const url = resolveUrl(att.url);
        const isImage = att.content_type?.startsWith("image/");
        const isAudio = att.content_type?.startsWith("audio/");

        if (isImage) {
          return (
            <button
              type="button"
              key={`${att.url}-${idx}`}
              onClick={() => onPreviewImage?.({ url, name: att.file_name })}
              className="group/img block rounded-lg overflow-hidden border border-paper-border hover:border-cobalt transition-colors cursor-pointer bg-paper-inset"
            >
              <img
                src={url}
                alt={att.file_name}
                className="max-h-72 w-full object-cover transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:[@media(hover:hover)]:group-hover/img:scale-[1.01]"
              />
            </button>
          );
        }

        if (isAudio) {
          return <VoicePlayer key={`${att.url}-${idx}`} url={url} fileName={att.file_name} />;
        }

        return (
          <a
            key={`${att.url}-${idx}`}
            href={url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 rounded-lg border border-paper-border bg-paper-surface p-2.5 hover:border-cobalt transition-colors"
          >
            <FileText className="w-4 h-4 text-cobalt flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-ink-primary truncate">{att.file_name}</div>
              <div className="font-mono text-[10px] text-ink-muted">
                {(att.file_size / 1024).toFixed(1)} KB
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
          </a>
        );
      })}
    </div>
  );
}

function VoicePlayer({ url, fileName }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [rate, setRate] = useState(1);

  const bars = useMemo(() => {
    const out = [];
    let seed = 0;
    for (let i = 0; i < (url || "").length; i++) seed = (seed * 31 + url.charCodeAt(i)) % 997;
    for (let i = 0; i < 28; i++) {
      seed = (seed * 73 + 19) % 100;
      out.push(24 + (seed % 72));
    }
    return out;
  }, [url]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const seekTo = (e) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = pct * duration;
    setCurrentTime(el.currentTime);
  };

  const formatSecs = (s) => {
    const valid = Number.isFinite(s) ? Math.floor(s) : 0;
    return `${Math.floor(valid / 60)}:${String(valid % 60).padStart(2, "0")}`;
  };

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-paper-surface border border-paper-border min-w-[230px] max-w-xs">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? `Pause ${fileName}` : `Play ${fileName}`}
        className="w-7 h-7 rounded-md bg-cobalt text-white flex items-center justify-center flex-shrink-0 cursor-pointer hover:bg-cobalt-hover transition-colors"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>

      <div
        onClick={seekTo}
        role="slider"
        aria-label="Audio progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
        className="flex-1 flex items-center gap-[2.5px] h-6 cursor-pointer"
      >
        {bars.map((h, i) => {
          const barPct = (i / bars.length) * 100;
          const active = barPct <= progressPct;
          return (
            <span
              key={i}
              className={`flex-1 rounded-full transition-colors ${
                active ? "bg-cobalt" : "bg-paper-border-hi"
              }`}
              style={{ height: `${h}%` }}
            />
          );
        })}
      </div>

      <span className="font-mono text-[10px] text-ink-muted flex-shrink-0">
        {formatSecs(playing ? currentTime : duration)}
      </span>

      <button
        type="button"
        onClick={cycleRate}
        className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-paper-inset border border-paper-border text-ink-secondary hover:text-ink-primary cursor-pointer"
        title="Playback speed"
      >
        {rate}x
      </button>
    </div>
  );
}
