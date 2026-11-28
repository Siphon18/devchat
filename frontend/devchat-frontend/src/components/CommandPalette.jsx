import { useState, useMemo } from "react";
import { Search, Hash, Lock, Compass, Users, Inbox, Settings, SunMoon } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import Modal from "./Modal";

export default function CommandPalette({
  open,
  onClose,
  projects = [],
  roomsByProject = {},
  onSelectRoom,
  onOpenExplore,
  onOpenDirectory,
  onOpenInbox,
  onOpenProfile,
}) {
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const handleClose = () => {
    setQuery("");
    setActiveIndex(0);
    onClose?.();
  };

  const items = useMemo(() => {
    const channelItems = [];
    for (const proj of projects) {
      const projRooms = roomsByProject[proj.id] || [];
      for (const room of projRooms) {
        channelItems.push({
          id: `room-${room.id}`,
          kind: "channel",
          label: `#${room.name.toLowerCase().replace(/\s+/g, "-")}`,
          meta: proj.name,
          isPrivate: room.is_private,
          action: () => onSelectRoom(room, proj.name),
        });
      }
    }

    const actionItems = [
      { id: "act-explore", kind: "action", label: "Explore public projects", meta: "Discovery", icon: Compass, action: onOpenExplore },
      { id: "act-directory", kind: "action", label: "Open user directory", meta: "Search members", icon: Users, action: onOpenDirectory },
      { id: "act-inbox", kind: "action", label: "Open inbox & requests", meta: "Invites", icon: Inbox, action: onOpenInbox },
      { id: "act-profile", kind: "action", label: "Profile settings", meta: "Nickname", icon: Settings, action: onOpenProfile },
      {
        id: "act-theme",
        kind: "action",
        label: isDark ? "Switch to light mode" : "Switch to dark mode",
        meta: "Theme",
        icon: SunMoon,
        action: toggleTheme,
      },
    ];

    const all = [...channelItems, ...actionItems];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q)
    );
  }, [projects, roomsByProject, query, isDark, toggleTheme, onSelectRoom, onOpenExplore, onOpenDirectory, onOpenInbox, onOpenProfile]);

  const safeActiveIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  const handleKeyDown = (e) => {
    if (items.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = items[safeActiveIndex];
      if (chosen) {
        chosen.action?.();
        handleClose();
      }
    }
  };

  return (
    <Modal open={open} onClose={handleClose} maxWidth="max-w-[520px]" noPadding instant>
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-paper-border bg-paper-surface">
        <Search className="w-4 h-4 text-ink-muted flex-shrink-0" />
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Jump to channel or action..."
          className="flex-1 bg-transparent text-sm text-ink-primary placeholder-ink-muted focus:outline-none"
        />
        <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper-inset border border-paper-border text-ink-muted">
          ESC
        </kbd>
      </div>

      <div className="max-h-[340px] overflow-y-auto p-2 space-y-0.5">
        {items.length === 0 ? (
          <div className="py-10 text-center text-xs text-ink-muted">
            No matching channels or actions.
          </div>
        ) : (
          items.map((item, idx) => {
            const Icon = item.icon;
            const selected = idx === safeActiveIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.action?.();
                  handleClose();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left cursor-pointer ${
                  selected
                    ? "bg-cobalt-soft text-cobalt border border-cobalt-border"
                    : "text-ink-primary hover:bg-paper-inset border border-transparent"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.kind === "channel" ? (
                    item.isPrivate ? (
                      <Lock className="w-3.5 h-3.5 text-signal-amber flex-shrink-0" />
                    ) : (
                      <Hash className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
                    )
                  ) : (
                    Icon && <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                  )}
                  <span className="text-sm font-medium truncate">{item.label}</span>
                </div>
                <span className="font-mono text-[11px] text-ink-muted flex-shrink-0">
                  {item.meta}
                </span>
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}
