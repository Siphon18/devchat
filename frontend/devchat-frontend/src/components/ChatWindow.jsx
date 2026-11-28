import { useEffect, useState, useRef, useCallback } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import {
  PanelLeft,
  Hash,
  Lock,
  Trash2,
  Users,
  Shield,
  MessageSquare,
} from "lucide-react";
import { connectWebSocket, sendMessage } from "../services/websocket";
import MessageList from "./MessageList";
import CodeEditor from "./CodeEditor";
import ConfirmDialog from "./ConfirmDialog";
import { ThemeToggle } from "./ThemeToggle";
import { useToast } from "./Toast";
import {
  getMessages,
  clearRoomMessages,
  getRoomMembers,
  getRoomOnline,
  editMessage,
  deleteMessage,
  markRoomRead,
} from "../services/api";
import { getAvatarUrl } from "../utils/avatar";
import { EASE_OUT, fade } from "../utils/motion";

export default function ChatWindow({ room, user, sidebarOpen, toggleSidebar, onNewMessage }) {
  const username = user?.username;
  const toast = useToast();
  const reduceMotion = useReducedMotion();

  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [wsStatus, setWsStatus] = useState("connecting");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [deletingMsg, setDeletingMsg] = useState(false);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [typingUsers, setTypingUsers] = useState([]);
  const [editingMessage, setEditingMessage] = useState(null);
  const [replyingMessage, setReplyingMessage] = useState(null);
  const [prefillCode, setPrefillCode] = useState(null);
  const [showMembersDrawer, setShowMembersDrawer] = useState(() => window.innerWidth >= 1120);

  const typingTimers = useRef({});
  const scrollContainerRef = useRef(null);

  useEffect(() => {
    if (!room?.id) return undefined;
    setMessages([]);
    setMembers([]);
    setOnlineUsers([]);
    setShowClearConfirm(false);
    setDeleteTargetId(null);
    setTypingUsers([]);
    setEditingMessage(null);
    setReplyingMessage(null);
    setLoadingRoom(true);

    let cancelled = false;

    async function loadRoomData() {
      try {
        const [history, mems, onlineData] = await Promise.all([
          getMessages(room.id),
          getRoomMembers(room.id),
          getRoomOnline(room.id),
        ]);
        if (cancelled) return;
        setMessages(Array.isArray(history) ? history : []);
        setMembers(Array.isArray(mems) ? mems : []);
        setOnlineUsers(onlineData?.online || []);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load room data:", err);
          toast.error(err.message || "Could not load channel");
        }
      } finally {
        if (!cancelled) setLoadingRoom(false);
      }
    }
    loadRoomData();

    const connection = connectWebSocket(
      room.id,
      (data) => {
        if (data.type === "presence") {
          setOnlineUsers(data.online || []);
          return;
        }

        if (data.type === "typing") {
          const typer = data.username;
          if (typer === username) return;
          setTypingUsers((prev) => (prev.includes(typer) ? prev : [...prev, typer]));
          if (typingTimers.current[typer]) clearTimeout(typingTimers.current[typer]);
          typingTimers.current[typer] = setTimeout(() => {
            setTypingUsers((prev) => prev.filter((u) => u !== typer));
            delete typingTimers.current[typer];
          }, 3000);
          return;
        }

        if (data.message?.sender) {
          setTypingUsers((prev) => prev.filter((u) => u !== data.message.sender));
        }

        if (data.type === "message_update") {
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.message?.id === data.message?.id);
            if (idx !== -1) {
              const updated = [...prev];
              updated[idx] = { ...updated[idx], message: data.message };
              return updated;
            }
            return prev;
          });
          return;
        }

        if (data.type === "message_delete") {
          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.message?.id === data.message_id);
            if (idx !== -1) {
              const updated = [...prev];
              updated[idx] = {
                ...updated[idx],
                message: { ...updated[idx].message, is_deleted: true, content: "" },
              };
              return updated;
            }
            return prev;
          });
          return;
        }

        setMessages((prev) => {
          if (data.message?.id) {
            const idx = prev.findIndex((m) => m.message?.id === data.message.id);
            if (idx !== -1) {
              const updated = [...prev];
              updated[idx] = data;
              return updated;
            }
          }
          return [...prev, data];
        });

        if (onNewMessage && data.message?.sender !== username) {
          onNewMessage(room.id, room.project_id);
          markRoomRead(room.id).catch(() => {});
        }
      },
      setWsStatus
    );

    return () => {
      cancelled = true;
      connection.close();
      Object.values(typingTimers.current).forEach(clearTimeout);
      typingTimers.current = {};
    };
  }, [onNewMessage, room?.id, room?.project_id, username, toast]);

  const handleSend = useCallback(
    async (type, content, language = null, attachments = [], stdinText = "") => {
      if (editingMessage) {
        try {
          await editMessage(editingMessage.id, content);
          setEditingMessage(null);
        } catch (err) {
          toast.error(err.message || "Failed to edit message");
        }
      } else {
        const payload = { sender: username, type, language, content };
        if (stdinText) payload.stdin = stdinText;
        if (attachments?.length) payload.attachments = attachments;
        if (replyingMessage) {
          payload.reply_to_id = replyingMessage.id;
          setReplyingMessage(null);
        }
        const ok = sendMessage(payload);
        if (!ok) {
          toast.error("Connection lost — reconnecting...");
        }
      }
    },
    [editingMessage, replyingMessage, username, toast]
  );

  const confirmDeleteMessage = async () => {
    if (!deleteTargetId) return;
    setDeletingMsg(true);
    try {
      await deleteMessage(deleteTargetId);
      setDeleteTargetId(null);
    } catch (err) {
      toast.error(err.message || "Failed to delete message");
    } finally {
      setDeletingMsg(false);
    }
  };

  const handleClear = async () => {
    try {
      setClearing(true);
      await clearRoomMessages(room.id);
      setMessages([]);
      setShowClearConfirm(false);
      toast.success("Channel view cleared");
    } catch (err) {
      toast.error(err.message || "Failed to clear channel view");
      setShowClearConfirm(false);
    } finally {
      setClearing(false);
    }
  };

  const handleReuseCode = useCallback((content, language) => {
    setPrefillCode({ content, language });
  }, []);

  const roomDisplayName = room.name.toLowerCase().replace(/\s+/g, "-");
  const onlineMembers = members.filter((m) => onlineUsers.includes(m.username));
  const offlineMembers = members.filter((m) => !onlineUsers.includes(m.username));

  return (
    <div className="flex flex-col h-full bg-paper-bg text-ink-primary">
      {/* Top Workbench Header */}
      <header className="h-14 px-4 border-b border-paper-border bg-paper-surface flex items-center justify-between gap-3 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="btn-icon flex-shrink-0"
            title={sidebarOpen ? "Collapse sidebar (Ctrl+B)" : "Expand sidebar (Ctrl+B)"}
            aria-label="Toggle sidebar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {room.is_private ? (
              <Lock className="w-4 h-4 text-signal-amber flex-shrink-0" />
            ) : (
              <Hash className="w-4 h-4 text-ink-muted flex-shrink-0" />
            )}
            <h1 className="font-display font-bold text-sm text-ink-primary truncate">
              {roomDisplayName}
            </h1>
            {room.projectName && (
              <span className="hidden sm:inline-flex font-mono text-[11px] px-2 py-0.5 rounded bg-paper-inset border border-paper-border text-ink-secondary truncate max-w-[160px]">
                {room.projectName}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* WebSocket status indicator */}
          <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-paper-elevated border border-paper-border font-mono text-[11px] text-ink-secondary">
            <span
              className={`w-2 h-2 rounded-full ${
                wsStatus === "connected"
                  ? "bg-signal-green"
                  : wsStatus === "reconnecting" || wsStatus === "connecting"
                  ? "bg-signal-amber animate-pulse"
                  : "bg-signal-red"
              }`}
            />
            <span>
              {wsStatus === "connected"
                ? "Connected"
                : wsStatus === "reconnecting"
                ? "Reconnecting"
                : wsStatus === "connecting"
                ? "Connecting"
                : "Offline"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowMembersDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono text-[11px] cursor-pointer transition-[background-color,border-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:duration-[160ms] active:scale-[0.98] ${
              showMembersDrawer
                ? "bg-cobalt-soft border-cobalt-border text-cobalt"
                : "bg-paper-elevated border-paper-border text-ink-secondary hover:text-ink-primary"
            }`}
            title="Toggle members panel"
          >
            <Users className="w-3.5 h-3.5" />
            <span>{onlineUsers.length}</span>
          </button>

          <ThemeToggle />

          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="btn-icon hover:!text-signal-red"
            title="Clear my channel view"
            aria-label="Clear channel view"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split: Thread + Collapsible Members Rail */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Chat Thread & Composer */}
        <div className="flex-1 flex flex-col min-w-0">
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 flex flex-col"
          >
            {loadingRoom ? (
              <div className="space-y-4 py-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="skeleton w-8 h-8 rounded-full flex-shrink-0" />
                    <div className="space-y-2 flex-1 max-w-md">
                      <div className="skeleton h-3 w-28" />
                      <div className="skeleton h-12 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
                <div className="w-11 h-11 rounded-xl bg-paper-surface border border-paper-border text-ink-muted flex items-center justify-center mb-3">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="font-display font-bold text-base text-ink-primary">
                  No messages yet in #{roomDisplayName}
                </div>
                <p className="text-xs text-ink-muted mt-1 max-w-xs">
                  Send a message, attach a file, record a voice note, or click the code icon to run a snippet.
                </p>
              </div>
            ) : (
              <MessageList
                messages={messages}
                user={user}
                members={members}
                onlineUsers={onlineUsers}
                scrollContainerRef={scrollContainerRef}
                onEdit={(msg) => {
                  setEditingMessage(msg.message);
                  setReplyingMessage(null);
                }}
                onDelete={(msgId) => setDeleteTargetId(msgId)}
                onReply={(msg) => {
                  setReplyingMessage(msg.message);
                  setEditingMessage(null);
                }}
                onReuseCode={handleReuseCode}
              />
            )}
          </div>

          {/* Typing Bar */}
          <div className="px-4 sm:px-6 min-h-[24px] flex items-center">
            <AnimatePresence initial={false}>
              {typingUsers.length > 0 && (
                <Motion.div
                  key="typing-indicator"
                  variants={fade}
                  initial={reduceMotion ? false : "hidden"}
                  animate="visible"
                  exit="exit"
                  className="inline-flex items-center gap-2 py-1 text-xs text-ink-secondary"
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                  </span>
                  <span>
                    <strong className="text-ink-primary font-medium">{typingUsers.join(", ")}</strong>
                    {typingUsers.length === 1 ? " is typing" : " are typing"}
                  </span>
                </Motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Composer */}
          <div className="px-4 sm:px-6 pb-4 pt-1 flex-shrink-0">
            <CodeEditor
              onSend={handleSend}
              roomName={roomDisplayName}
              editingMessage={editingMessage}
              onCancelEdit={() => setEditingMessage(null)}
              replyingMessage={replyingMessage}
              onCancelReply={() => setReplyingMessage(null)}
              prefillCode={prefillCode}
              onClearPrefill={() => setPrefillCode(null)}
            />
          </div>
        </div>

        {/* Right Presence / Members Drawer */}
        {showMembersDrawer && (
          <aside
            aria-label="Channel members"
            className="hidden md:flex flex-col w-60 bg-paper-surface border-l border-paper-border overflow-hidden flex-shrink-0"
          >
            <Motion.div
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "translate3d(8px, 0, 0)" }}
              animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="w-60 flex flex-col h-full"
            >
              <div className="px-4 py-3 border-b border-paper-border flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Members ({members.length})
                </span>
                <span className="font-mono text-[11px] text-signal-green font-medium">
                  {onlineUsers.length} online
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {onlineMembers.length > 0 && (
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-1.5 px-1">
                      Online — {onlineMembers.length}
                    </div>
                    <div className="space-y-1">
                      {onlineMembers.map((m) => (
                        <MemberRow key={m.user_id} member={m} online />
                      ))}
                    </div>
                  </div>
                )}

                {offlineMembers.length > 0 && (
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-1.5 px-1">
                      Offline — {offlineMembers.length}
                    </div>
                    <div className="space-y-1">
                      {offlineMembers.map((m) => (
                        <MemberRow key={m.user_id} member={m} online={false} />
                      ))}
                    </div>
                  </div>
                )}

                {members.length === 0 && (
                  <div className="text-xs text-ink-muted px-1">
                    Members will appear here as they join.
                  </div>
                )}
              </div>
            </Motion.div>
          </aside>
        )}
      </div>

      {/* Confirm Clear View */}
      <ConfirmDialog
        open={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={handleClear}
        loading={clearing}
        title="Clear channel view?"
        description={`Earlier messages in #${roomDisplayName} will be hidden from your view. Other members will still see history.`}
        confirmLabel="Clear view"
        danger={false}
      />

      {/* Confirm Delete Message */}
      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDeleteMessage}
        loading={deletingMsg}
        title="Delete message?"
        description="This message and any attached files will be permanently deleted for everyone in the channel."
        confirmLabel="Delete"
        danger
      />
    </div>
  );
}

function MemberRow({ member, online }) {
  return (
    <div
      className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg ${
        online ? "text-ink-primary" : "text-ink-muted opacity-75"
      }`}
    >
      <div className="relative flex-shrink-0">
        <img
          src={getAvatarUrl(member.username, member.gender, member.avatar_url)}
          alt={member.username}
          className="w-7 h-7 rounded-full border border-paper-border bg-paper-elevated object-cover"
        />
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-paper-surface ${
            online ? "bg-signal-green" : "bg-paper-border-hi"
          }`}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium truncate flex items-center gap-1">
          <span className="truncate">{member.nickname || member.username}</span>
          {member.role === "admin" && <Shield className="w-3 h-3 text-cobalt flex-shrink-0" />}
        </div>
        <div className="font-mono text-[10px] text-ink-muted truncate">@{member.username}</div>
      </div>
    </div>
  );
}
