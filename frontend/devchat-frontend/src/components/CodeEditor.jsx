import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import {
  Code2,
  Paperclip,
  Mic,
  Send,
  X,
  Terminal,
  Reply,
  Pencil,
  FileText,
  Play,
} from "lucide-react";
import { sendTypingEvent } from "../services/websocket";
import { uploadAttachment } from "../services/api";
import { DEFAULT_LANGUAGE, getLanguageMeta, LANGUAGES, STARTER_CODE } from "../config/languages";
import { useToast } from "./Toast";
import { pickVariants, popoverScale } from "../utils/motion";

const MonacoEditor = lazy(() => import("@monaco-editor/react"));
const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const ACCEPTED_FILES = [
  "image/*",
  "audio/*",
  ".pdf",
  ".txt",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
].join(",");

export default function CodeEditor({
  onSend,
  roomName,
  editingMessage,
  onCancelEdit,
  replyingMessage,
  onCancelReply,
  prefillCode,
  onClearPrefill,
}) {
  const toast = useToast();
  const reduceMotion = useReducedMotion();

  const [text, setText] = useState("");
  const [code, setCode] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [stdin, setStdin] = useState("");
  const [showStdin, setShowStdin] = useState(false);

  const [recorderOpen, setRecorderOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordError, setRecordError] = useState("");
  const [recordActionLoading, setRecordActionLoading] = useState(false);

  const languageMeta = getLanguageMeta(language);

  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const chunksRef = useRef([]);
  const stopActionRef = useRef("cancel");
  const recordMimeRef = useRef("audio/webm");
  const rafRef = useRef(0);
  const visualizerCanvasRef = useRef(null);
  const smoothDataRef = useRef(new Float32Array(128));
  const vizFrameRef = useRef(0);
  const particlesRef = useRef([]);

  useEffect(() => {
    if (editingMessage) {
      setAttachments([]);
      if (editingMessage.type === "code") {
        setIsExpanded(true);
        setCode(editingMessage.content);
        setLanguage(editingMessage.language || DEFAULT_LANGUAGE);
      } else {
        setIsExpanded(false);
        setText(editingMessage.content);
      }
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setText("");
      setCode("");
      setIsExpanded(false);
    }
  }, [editingMessage]);

  useEffect(() => {
    if (prefillCode?.content) {
      setIsExpanded(true);
      setLanguage(prefillCode.language || DEFAULT_LANGUAGE);
      setCode(prefillCode.content);
      onClearPrefill?.();
    }
  }, [prefillCode, onClearPrefill]);

  useEffect(() => {
    if (replyingMessage) setTimeout(() => inputRef.current?.focus(), 50);
  }, [replyingMessage]);

  useEffect(() => {
    if (!recording) return undefined;
    const id = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => () => cleanupRecorder(), []);

  const toggleEditor = () => {
    setIsExpanded((v) => !v);
    if (!isExpanded) {
      setText("");
      if (!code.trim()) {
        setCode(STARTER_CODE[language] || STARTER_CODE[DEFAULT_LANGUAGE]);
      }
    }
  };

  const handleLanguageChange = (nextLanguage) => {
    setLanguage((previousLanguage) => {
      const previousStarter = STARTER_CODE[previousLanguage];
      if (!code.trim() || code === previousStarter) {
        setCode(STARTER_CODE[nextLanguage] || "");
      }
      return nextLanguage;
    });
  };

  const triggerSend = async (type, content, lang = null, files = [], stdinText = "") => {
    setSending(true);
    try {
      await onSend(type, content, lang, files, stdinText);
    } finally {
      setTimeout(() => setSending(false), 300);
    }
  };

  const handleSendText = async () => {
    const content = text.trim();
    if (!content && attachments.length === 0) return;
    await triggerSend("text", content, null, attachments);
    setText("");
    setAttachments([]);
  };

  const handleSendCode = async () => {
    const content = code.trim();
    if (!content) return;
    await triggerSend("code", content, language, attachments, stdin);
    setCode("");
    setStdin("");
    setShowStdin(false);
    setIsExpanded(false);
    setAttachments([]);
  };

  const processFiles = async (filesList) => {
    const files = Array.from(filesList || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const f of files) {
        const u = await uploadAttachment(f);
        uploaded.push(u);
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (e) {
      toast.error(e.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const onDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const onDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const onDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const onDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDragActive(false);
    await processFiles(e.dataTransfer.files);
  };

  const drawVisualizer = () => {
    const canvas = visualizerCanvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const centerY = H / 2;

    const roundedBar = (rx, ry, rw, rh, rr) => {
      if (rh < 0.5) return;
      const cr = Math.min(rr, rw / 2, Math.abs(rh) / 2);
      ctx.beginPath();
      ctx.moveTo(rx + cr, ry);
      ctx.lineTo(rx + rw - cr, ry);
      ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + cr);
      ctx.lineTo(rx + rw, ry + rh - cr);
      ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - cr, ry + rh);
      ctx.lineTo(rx + cr, ry + rh);
      ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - cr);
      ctx.lineTo(rx, ry + cr);
      ctx.quadraticCurveTo(rx, ry, rx + cr, ry);
      ctx.closePath();
      ctx.fill();
    };

    ctx.clearRect(0, 0, W, H);
    vizFrameRef.current += 1;

    const freq = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(freq);

    const smooth = smoothDataRef.current;
    const bars = 64;
    const step = Math.max(1, Math.floor(freq.length / bars));

    let avgVol = 0;
    for (let i = 0; i < bars; i++) {
      const raw = freq[i * step] / 255;
      smooth[i] = smooth[i] * 0.72 + raw * 0.28;
      avgVol += smooth[i];
    }
    avgVol /= bars;

    const gap = 3;
    const barW = Math.max(2.5, (W - (bars - 1) * gap) / bars);
    const maxBarH = centerY - 4;

    for (let i = 0; i < bars; i++) {
      const v = smooth[i];
      const barH = Math.max(2, v * maxBarH);
      const x = i * (barW + gap);
      ctx.fillStyle = v > 0.2 ? `rgba(59, 130, 246, ${(0.65 + v * 0.35).toFixed(2)})` : "rgba(148, 163, 184, 0.45)";
      roundedBar(x, centerY - barH, barW, barH, barW / 2);
      ctx.fillStyle = v > 0.2 ? `rgba(59, 130, 246, ${(0.45 + v * 0.3).toFixed(2)})` : "rgba(148, 163, 184, 0.3)";
      roundedBar(x, centerY, barW, barH, barW / 2);
    }

    ctx.fillStyle = `rgba(96, 165, 250, ${(0.3 + avgVol * 0.5).toFixed(2)})`;
    ctx.fillRect(0, centerY - 0.5, W, 1);

    rafRef.current = requestAnimationFrame(drawVisualizer);
  };

  const pickRecorderMimeType = () => {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  };

  const cleanupRecorder = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    vizFrameRef.current = 0;
    smoothDataRef.current = new Float32Array(128);
    particlesRef.current = [];

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    mediaRecorderRef.current = null;
    recordMimeRef.current = "audio/webm";
    chunksRef.current = [];
    setRecording(false);
    setRecordSeconds(0);
  };

  const openRecorder = async () => {
    setRecorderOpen(true);
    setRecordError("");
    setRecordActionLoading(false);
    setRecordSeconds(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickRecorderMimeType();
      recordMimeRef.current = mimeType || "audio/webm";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const action = stopActionRef.current;
        const recordedType = chunksRef.current?.[0]?.type || recordMimeRef.current || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        cleanupRecorder();

        if (action !== "send" || blob.size === 0) {
          setRecorderOpen(false);
          return;
        }

        setRecordActionLoading(true);
        try {
          const ext = recordedType.includes("ogg")
            ? "ogg"
            : recordedType.includes("mp4")
            ? "m4a"
            : "webm";
          const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: recordedType });
          const att = await uploadAttachment(file);
          await triggerSend("text", "", null, [att]);
        } catch (e) {
          toast.error(e.message || "Voice note failed");
        } finally {
          setRecordActionLoading(false);
          setRecorderOpen(false);
        }
      };

      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      analyserRef.current = analyser;

      recorder.start(250);
      setRecording(true);
      drawVisualizer();
    } catch {
      setRecordError("Microphone permission denied or unavailable.");
    }
  };

  const stopRecorder = (action) => {
    stopActionRef.current = action;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecorder();
      setRecorderOpen(false);
    }
  };

  const hasTextModeContent = text.trim().length > 0 || attachments.length > 0;
  const activeContext = editingMessage || replyingMessage;

  return (
    <div
      className="relative"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Voice Recorder Popover */}
      <AnimatePresence>
        {recorderOpen && (
          <Motion.div
            variants={pickVariants(popoverScale, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ transformOrigin: "bottom right" }}
            className="absolute left-0 right-0 bottom-full mb-3 z-[220]"
          >
            <div className="modal-panel p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-cobalt-soft border border-cobalt-border text-cobalt flex items-center justify-center relative">
                    {recording && (
                      <span className="w-2 h-2 rounded-full bg-signal-red animate-pulse absolute -top-0.5 -right-0.5" />
                    )}
                    <Mic className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-ink-primary">Voice Note</div>
                    <div className="text-[11px] text-ink-muted">
                      {recording ? "Recording audio..." : "Preparing microphone..."}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs text-ink-primary font-medium">
                  {String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:
                  {String(recordSeconds % 60).padStart(2, "0")}
                </span>
              </div>

              <div className="rounded-lg bg-well-bg border border-well-border p-2 overflow-hidden">
                <canvas ref={visualizerCanvasRef} width={600} height={84} className="w-full h-20" />
              </div>

              {recordError && <p className="text-signal-red text-xs mt-2">{recordError}</p>}

              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => stopRecorder("cancel")}
                  disabled={recordActionLoading}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => stopRecorder("send")}
                  disabled={!recording || recordActionLoading}
                  className="btn-primary text-xs py-1.5 px-4"
                >
                  {recordActionLoading ? "Sending..." : "Send voice note"}
                </button>
              </div>
            </div>
          </Motion.div>
        )}
      </AnimatePresence>

      {/* Main Composer Box */}
      <div
        className={`rounded-xl bg-paper-elevated border transition-colors ${
          dragActive ? "border-cobalt ring-2 ring-cobalt/20" : "border-paper-border-hi"
        }`}
      >
        <div
          className={`accordion-grid ${activeContext ? "border-b border-paper-border" : ""}`}
          data-open={Boolean(activeContext)}
          inert={!activeContext}
          aria-hidden={!activeContext}
        >
          <div className="accordion-inner">
            <div className="px-3.5 py-2 bg-paper-surface rounded-t-xl flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {editingMessage ? (
                  <>
                    <Pencil className="w-3.5 h-3.5 text-cobalt flex-shrink-0" />
                    <span className="font-semibold text-ink-primary">Editing message</span>
                  </>
                ) : replyingMessage ? (
                  <>
                    <Reply className="w-3.5 h-3.5 text-cobalt flex-shrink-0" />
                    <span className="font-semibold text-ink-primary flex-shrink-0">
                      Replying to {replyingMessage.sender}
                    </span>
                    <span className="text-ink-muted truncate">{replyingMessage.content}</span>
                  </>
                ) : (
                  <span aria-hidden="true">&nbsp;</span>
                )}
              </div>
              <button
                type="button"
                onClick={editingMessage ? onCancelEdit : onCancelReply}
                className="btn-icon !w-6 !h-6"
                aria-label="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div
          className={`accordion-grid ${isExpanded ? "border-b border-paper-border" : ""}`}
          data-open={isExpanded}
          inert={!isExpanded}
          aria-hidden={!isExpanded}
        >
          <div className="accordion-inner">
            <div className="code-well rounded-none rounded-t-xl border-0 border-b border-well-border">
                {/* Code Toolbar */}
                <div className="px-3 py-2 bg-well-header border-b border-well-border flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    {LANGUAGES.map((l) => {
                      const active = language === l.value;
                      return (
                        <button
                          type="button"
                          key={l.value}
                          onClick={() => handleLanguageChange(l.value)}
                          title={l.label}
                          className={`relative px-2 py-1 rounded font-mono text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
                            active ? "bg-cobalt text-white" : "text-well-muted hover:text-well-ink"
                          }`}
                        >
                          <span>{l.short}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] text-well-muted">
                      {code.split("\n").length}L
                    </span>
                    <button
                      type="button"
                      onClick={toggleEditor}
                      className="text-well-muted hover:text-white p-1 rounded cursor-pointer"
                      aria-label="Collapse code editor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Lazy Monaco Editor */}
                <div className="border-b border-well-border">
                  <Suspense
                    fallback={
                      <div className="h-[180px] bg-well-bg p-4 font-mono text-xs text-well-muted flex items-center">
                        Loading editor...
                      </div>
                    }
                  >
                    <MonacoEditor
                      height="180px"
                      language={languageMeta.monacoLang || DEFAULT_LANGUAGE}
                      theme="vs-dark"
                      value={code}
                      onChange={(v) => setCode(v || "")}
                      options={{
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        fontSize: 13,
                        lineNumbers: "on",
                        padding: { top: 10, bottom: 10 },
                        fontFamily: "'IBM Plex Mono', monospace",
                        renderLineHighlight: "gutter",
                        scrollbar: { verticalScrollbarSize: 5 },
                        overviewRulerLanes: 0,
                        automaticLayout: true,
                        wordWrap: "on",
                      }}
                    />
                  </Suspense>
                </div>

                {/* Dynamic runtime hint + Stdin toggle */}
                <div className="px-3 py-1.5 bg-[#15171C] flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowStdin((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[11px] cursor-pointer transition-colors ${
                      showStdin
                        ? "bg-cobalt text-white"
                        : "bg-white/5 text-well-muted hover:text-white"
                    }`}
                  >
                    <Terminal className="w-3 h-3" />
                    <span>stdin</span>
                    {stdin && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                  </button>
                  <span className="font-mono text-[11px] text-well-muted truncate">
                    {languageMeta.runtimeHint}
                  </span>
                </div>

                {showStdin && (
                  <div className="px-3 py-2 bg-[#0C0D10] border-t border-well-border">
                    <label className="block font-mono text-[10px] text-well-muted uppercase mb-1">
                      Standard input (one line per read)
                    </label>
                    <textarea
                      value={stdin}
                      onChange={(e) => setStdin(e.target.value)}
                      placeholder={"Alice\n25"}
                      rows={2}
                      className="w-full bg-well-bg text-xs text-well-ink font-mono rounded-md px-2.5 py-1.5 border border-well-border focus:border-cobalt focus:outline-none resize-none"
                    />
                  </div>
                )}
              </div>
          </div>
        </div>

        {/* Pending Attachment Chips */}
        {attachments.length > 0 && (
          <div className="px-3 pt-2.5 flex flex-wrap gap-2 border-b border-paper-border pb-2">
            {attachments.map((att, idx) => {
              const isImg = att.content_type?.startsWith("image/");
              const thumbUrl = att.url?.startsWith("/") ? `${API_BASE}${att.url}` : att.url;
              return (
                <div
                  key={`${att.url}-${idx}`}
                  className="inline-flex items-center gap-2 px-2 py-1 rounded-lg bg-paper-surface border border-paper-border text-xs max-w-[240px]"
                >
                  {isImg ? (
                    <img
                      src={thumbUrl}
                      alt={att.file_name}
                      className="w-5 h-5 rounded object-cover flex-shrink-0 border border-paper-border"
                    />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-cobalt flex-shrink-0" />
                  )}
                  <span className="truncate text-ink-primary">{att.file_name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-ink-muted hover:text-ink-primary cursor-pointer"
                    aria-label="Remove attachment"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {dragActive && (
          <div className="px-3 pt-2">
            <div className="rounded-lg border border-cobalt-border bg-cobalt-soft text-cobalt text-xs px-3 py-1.5 font-medium">
              Drop files to attach to message.
            </div>
          </div>
        )}

        {/* Composer Bottom Controls */}
        <div className="flex items-center gap-2 px-2.5 py-2">
          <button
            type="button"
            onClick={toggleEditor}
            title="Toggle code editor"
            aria-label="Toggle code editor"
            className={`btn-icon ${
              isExpanded ? "!bg-cobalt-soft !text-cobalt !border-cobalt-border" : ""
            }`}
          >
            <Code2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || Boolean(editingMessage)}
            title="Attach file"
            aria-label="Attach file"
            className="btn-icon"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILES}
            onChange={(e) => processFiles(e.target.files)}
            className="hidden"
          />

          {!isExpanded ? (
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                sendTypingEvent();
              }}
              placeholder={
                uploading
                  ? "Uploading attachment..."
                  : dragActive
                  ? "Drop files here..."
                  : `Message #${roomName || "channel"}`
              }
              className="flex-1 bg-transparent text-sm text-ink-primary placeholder-ink-muted focus:outline-none min-w-0"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendText();
                }
              }}
            />
          ) : (
            <div className="flex-1 flex items-center gap-2 min-w-0 text-xs font-mono text-ink-muted">
              <span className="px-2 py-0.5 rounded bg-paper-inset border border-paper-border text-ink-primary font-semibold">
                {languageMeta.label}
              </span>
              <span className="truncate">Press Run to execute in room</span>
            </div>
          )}

          {isExpanded ? (
            <button
              type="button"
              onClick={handleSendCode}
              disabled={!code.trim() || uploading || sending}
              className="btn-primary py-1.5 px-3.5 text-xs flex-shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {sending ? "Sending" : editingMessage ? "Save" : "Run"}
            </button>
          ) : !editingMessage && !hasTextModeContent ? (
            <button
              type="button"
              onClick={openRecorder}
              disabled={uploading || recorderOpen}
              title="Record voice note"
              aria-label="Record voice note"
              className="w-8 h-8 rounded-lg bg-paper-inset border border-paper-border text-ink-primary hover:border-cobalt hover:text-cobalt flex items-center justify-center flex-shrink-0 cursor-pointer transition-colors disabled:opacity-40"
            >
              <Mic className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSendText}
              disabled={uploading || (!text.trim() && attachments.length === 0)}
              aria-label="Send message"
              className="btn-primary !p-0 w-8 h-8 flex-shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
