import { useEffect, useState, useRef, forwardRef, useImperativeHandle, useCallback } from "react";
import { AnimatePresence, motion as Motion, useReducedMotion } from "framer-motion";
import {
  Plus,
  Compass,
  FolderPlus,
  ChevronRight,
  Hash,
  Lock,
  Globe,
  Users,
  Inbox,
  Settings,
  LogOut,
  Trash2,
  UserCheck,
  Search,
  Check,
  X,
} from "lucide-react";
import {
  getProjects,
  getRooms,
  createProject,
  createRoom,
  deleteProject,
  deleteRoom,
  getRoomMembers,
  getProjectMembers,
  sendJoinRequest,
  getInviteCount,
  getUnreadCounts,
  markRoomRead,
  getAllUnreadCounts,
  toggleProjectVisibility,
  updateUserProfile,
  uploadAttachment,
} from "../services/api";
import { useAuth } from "../context/AuthContext";
import { getAvatarUrl, getPresetSeed } from "../utils/avatar";
import { AvatarPicker } from "./AvatarPicker";
import InboxModal from "./InboxModal";
import DirectoryModal from "./DirectoryModal";
import ManageMembersModal from "./ManageMembersModal";
import SearchProjectsModal from "./SearchProjectsModal";
import CommandPalette from "./CommandPalette";
import ConfirmDialog from "./ConfirmDialog";
import Modal from "./Modal";
import { ThemeToggle } from "./ThemeToggle";
import { useToast } from "./Toast";
import { fade, pickVariants, popoverScale } from "../utils/motion";

const RoomSidebar = forwardRef(function RoomSidebar(
  { isOpen, onRoomSelect, onClose, username, gender, activeRoomId, requestedRoomId },
  ref
) {
  const [projects, setProjects] = useState([]);
  const [rooms, setRooms] = useState({});
  const [expandedProject, setExpandedProject] = useState(null);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newRoomName, setNewRoomName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [isProjectPublic, setIsProjectPublic] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  const [inviteCount, setInviteCount] = useState(0);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [projectUnreadCounts, setProjectUnreadCounts] = useState({});

  // Modal & dialog states
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showInbox, setShowInbox] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [showSearchProjects, setShowSearchProjects] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [manageTarget, setManageTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const activeRoomIdRef = useRef(activeRoomId);
  const didResolveInitialRoom = useRef(false);
  const projectInputRef = useRef(null);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    if (!isCreatingProject) return undefined;
    const id = requestAnimationFrame(() => projectInputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [isCreatingProject]);

  const loadProjects = useCallback(async () => {
    try {
      const data = await getProjects();
      if (Array.isArray(data)) {
        setProjects(data);
        return data;
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  }, []);

  useEffect(() => {
    loadProjects();
    const closeMenu = () => setContextMenu(null);
    document.addEventListener("click", closeMenu);
    return () => document.removeEventListener("click", closeMenu);
  }, [loadProjects]);

  // Global Ctrl/Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Load rooms for all projects when Command Palette opens
  useEffect(() => {
    if (!showCommandPalette || projects.length === 0) return;
    projects.forEach((p) => {
      if (!rooms[p.id]) {
        getRooms(p.id)
          .then((list) => {
            if (Array.isArray(list)) {
              setRooms((prev) => ({ ...prev, [p.id]: list }));
            }
          })
          .catch(() => {});
      }
    });
  }, [showCommandPalette, projects, rooms]);

  // Resolve requestedRoomId (deep-link or last visited room) once projects arrive
  useEffect(() => {
    if (didResolveInitialRoom.current || !requestedRoomId || activeRoomId || projects.length === 0) {
      return;
    }
    didResolveInitialRoom.current = true;
    (async () => {
      for (const proj of projects) {
        try {
          const list = rooms[proj.id] || (await getRooms(proj.id));
          if (Array.isArray(list)) {
            setRooms((prev) => ({ ...prev, [proj.id]: list }));
            const found = list.find((r) => String(r.id) === String(requestedRoomId));
            if (found) {
              setExpandedProject(proj.id);
              onRoomSelect({ ...found, projectName: proj.name });
              return;
            }
          }
        } catch {
          // ignore
        }
      }
    })();
  }, [requestedRoomId, activeRoomId, projects, rooms, onRoomSelect]);

  // Poll invite count & unread counts
  useEffect(() => {
    const fetchGlobalData = async () => {
      try {
        const [inviteData, unreadData] = await Promise.all([
          getInviteCount(),
          getAllUnreadCounts(),
        ]);
        setInviteCount(inviteData?.count || 0);
        if (unreadData && unreadData.rooms) {
          const currentActive = activeRoomIdRef.current;
          if (currentActive) {
            delete unreadData.rooms[currentActive];
            delete unreadData.rooms[String(currentActive)];
          }
          setUnreadCounts(unreadData.rooms);
          setProjectUnreadCounts(unreadData.projects || {});
        }
      } catch (e) {
        console.error("fetchGlobalData error:", e);
      }
    };
    fetchGlobalData();
    const interval = setInterval(fetchGlobalData, 30000);
    return () => clearInterval(interval);
  }, []);

  useImperativeHandle(ref, () => ({
    incrementUnread: (roomId, projectId) => {
      if (String(activeRoomIdRef.current) !== String(roomId)) {
        setUnreadCounts((prev) => ({
          ...prev,
          [roomId]: (prev[roomId] || 0) + 1,
        }));
        if (projectId) {
          setProjectUnreadCounts((prev) => ({
            ...prev,
            [projectId]: (prev[projectId] || 0) + 1,
          }));
        }
      }
    },
    openCommandPalette: () => setShowCommandPalette(true),
  }));

  const toggleProject = async (projectId) => {
    if (expandedProject === projectId) {
      setExpandedProject(null);
      return;
    }
    setExpandedProject(projectId);
    if (!rooms[projectId]) {
      try {
        const r = await getRooms(projectId);
        if (Array.isArray(r)) setRooms((p) => ({ ...p, [projectId]: r }));
      } catch (e) {
        console.error(e);
      }
    }
    try {
      const counts = await getUnreadCounts(projectId);
      if (counts && typeof counts === "object") {
        setUnreadCounts((prev) => ({ ...prev, ...counts }));
      }
    } catch {
      // silent
    }
    setIsCreatingRoom(false);
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    try {
      const created = await createProject(newProjectName.trim(), isProjectPublic);
      setNewProjectName("");
      setIsCreatingProject(false);
      setIsProjectPublic(false);
      await loadProjects();
      if (created?.id) setExpandedProject(created.id);
      toast.success("Project created");
    } catch (err) {
      toast.error(err.message || "Failed to create project");
    }
  };

  const handleCreateRoom = async (projectId) => {
    if (!newRoomName.trim()) return;
    try {
      await createRoom({ name: newRoomName.trim(), project_id: projectId, is_private: isPrivate });
      setNewRoomName("");
      setIsPrivate(false);
      setIsCreatingRoom(false);
      const updated = await getRooms(projectId);
      if (Array.isArray(updated)) setRooms((p) => ({ ...p, [projectId]: updated }));
      toast.success("Channel created");
    } catch (err) {
      toast.error(err.message || "Failed to create channel");
    }
  };

  const handleContextMenu = (e, type, item) => {
    e.preventDefault();
    const menuWidth = 224;
    const menuHeight = 200;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    const originY = e.clientY > window.innerHeight - menuHeight - 8 ? "bottom" : "top";
    const originX = e.clientX > window.innerWidth - menuWidth - 8 ? "right" : "left";
    setContextMenu({
      x,
      y,
      origin: `${originY} ${originX}`,
      type,
      id: item.id,
      name: item.name,
      projectId: item.project_id,
      is_public: item.is_public,
      owner_id: item.owner_id,
    });
  };

  const handleToggleVisibility = async () => {
    if (!contextMenu || contextMenu.type !== "project") return;
    const targetProject = projects.find((p) => p.id === contextMenu.id);
    if (!targetProject || !user || targetProject.owner_id !== user.id) {
      toast.error("Only the project owner can change visibility.");
      setContextMenu(null);
      return;
    }
    try {
      await toggleProjectVisibility(contextMenu.id);
      await loadProjects();
      toast.success("Project visibility updated");
    } catch (e) {
      toast.error(e.message);
    }
    setContextMenu(null);
  };

  const requestDeleteFromMenu = () => {
    if (!contextMenu) return;
    const projectId = contextMenu.type === "project" ? contextMenu.id : contextMenu.projectId;
    const targetProject = projects.find((p) => p.id === projectId);
    if (targetProject && user && targetProject.owner_id !== user.id) {
      toast.error("Only the project owner can delete projects or channels.");
      setContextMenu(null);
      return;
    }
    setDeleteTarget(contextMenu);
    setContextMenu(null);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === "project") {
        await deleteProject(deleteTarget.id);
        await loadProjects();
        if (expandedProject === deleteTarget.id) setExpandedProject(null);
        toast.success("Project deleted");
      } else {
        await deleteRoom(deleteTarget.id);
        const updated = await getRooms(deleteTarget.projectId);
        if (Array.isArray(updated)) {
          setRooms((p) => ({ ...p, [deleteTarget.projectId]: updated }));
        }
        toast.success("Channel deleted");
      }
      setDeleteTarget(null);
    } catch (e) {
      toast.error(e.message || "Delete failed");
    } finally {
      setDeleting(false);
    }
  };

  const handleRoomSelect = useCallback(
    async (room, projectName) => {
      onRoomSelect({ ...room, projectName });
      if (window.innerWidth < 768) onClose?.();
      try {
        await markRoomRead(room.id);
        setUnreadCounts((prev) => {
          const next = { ...prev };
          delete next[String(room.id)];
          return next;
        });
        if (room.project_id) {
          setProjectUnreadCounts((prev) => {
            const diff = unreadCounts[room.id] || unreadCounts[String(room.id)] || 0;
            const next = { ...prev };
            if (next[room.project_id]) {
              next[room.project_id] = Math.max(0, next[room.project_id] - diff);
            }
            return next;
          });
        }
      } catch {
        // silent
      }
    },
    [onRoomSelect, onClose, unreadCounts]
  );

  const handleRequestJoin = async () => {
    if (!contextMenu) return;
    try {
      await sendJoinRequest(contextMenu.type, contextMenu.id);
      toast.success(`Join request sent for ${contextMenu.name}`);
    } catch (e) {
      toast.error(e.message);
    }
    setContextMenu(null);
  };

  return (
    <>
      {/* Mobile overlay backdrop */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <Motion.div
            className="fixed inset-0 bg-[#141518]/40 z-30 md:hidden"
            onClick={() => onClose?.()}
            variants={pickVariants(fade, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
          />
        )}
      </AnimatePresence>

      <aside
        aria-label="Projects and channels"
        inert={!isOpen}
        className={`flex-shrink-0 flex flex-col h-full w-72 bg-paper-surface border-r border-paper-border overflow-hidden fixed inset-y-0 left-0 z-40 ${
          reduceMotion ? "" : "transition-transform duration-[220ms] ease-[cubic-bezier(0.32,0.72,0,1)]"
        } ${
          isOpen
            ? "[transform:translate3d(0,0,0)] md:relative"
            : "[transform:translate3d(-100%,0,0)] pointer-events-none md:hidden"
        }`}
      >
        <div className="w-72 flex flex-col h-full">
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-paper-border space-y-2.5 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-sm text-ink-primary tracking-tight">
                  Projects
                </h2>
                <p className="text-[11px] text-ink-muted">Channels and members</p>
              </div>
              <div className="flex items-center gap-1">
                <ThemeToggle />
                <button
                  type="button"
                  onClick={() => setIsCreatingProject((v) => !v)}
                  className="btn-icon"
                  title="New project"
                  aria-label="Create project"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                className="flex-1 flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-paper-elevated border border-paper-border text-xs text-ink-muted hover:text-ink-primary hover:border-paper-border-hi cursor-pointer transition-[background-color,border-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:duration-[160ms] active:scale-[0.98]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5" />
                  <span>Jump...</span>
                </span>
                <kbd className="font-mono text-[10px] px-1 rounded bg-paper-inset border border-paper-border">
                  Ctrl+K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setShowSearchProjects(true)}
                className="px-2.5 py-1.5 rounded-lg bg-paper-elevated border border-paper-border text-xs font-medium text-ink-secondary hover:text-ink-primary hover:border-paper-border-hi cursor-pointer transition-[background-color,border-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:duration-[160ms] active:scale-[0.98] inline-flex items-center gap-1"
                title="Explore public projects"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explore</span>
              </button>
            </div>
          </div>

          {/* Inline Project Creator */}
          <div
            className={`accordion-grid bg-paper-elevated ${
              isCreatingProject ? "border-b border-paper-border" : ""
            }`}
            data-open={isCreatingProject}
            inert={!isCreatingProject}
            aria-hidden={!isCreatingProject}
          >
            <div className="accordion-inner">
              <div className="p-3 space-y-2">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-cobalt bg-paper-surface">
                  <FolderPlus className="w-3.5 h-3.5 text-cobalt flex-shrink-0" />
                  <input
                    ref={projectInputRef}
                    className="flex-1 bg-transparent text-xs text-ink-primary placeholder-ink-muted focus:outline-none"
                    placeholder="Project name..."
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleCreateProject();
                      if (e.key === "Escape") setIsCreatingProject(false);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <button
                    type="button"
                    onClick={() => setIsProjectPublic((v) => !v)}
                    className="inline-flex items-center gap-1.5 cursor-pointer hover:text-ink-primary"
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                        isProjectPublic ? "bg-cobalt border-cobalt text-white" : "border-paper-border-hi bg-paper-elevated"
                      }`}
                    >
                      {isProjectPublic && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span>Public project</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateProject}
                    className="font-mono text-[11px] font-semibold text-cobalt hover:underline cursor-pointer"
                  >
                    Create
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Projects list */}
          <div className="flex-1 overflow-y-auto py-2.5 px-2 space-y-1">
            {projects.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-center px-4">
                <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mb-3">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <p className="text-xs font-semibold text-ink-primary mb-1">No projects yet</p>
                <p className="text-[11px] text-ink-muted mb-3">Create a workspace or explore public ones.</p>
                <button
                  type="button"
                  onClick={() => setIsCreatingProject(true)}
                  className="btn-primary text-xs py-1.5 px-3"
                >
                  New project
                </button>
              </div>
            ) : (
              projects.map((p) => (
                <ProjectItem
                  key={p.id}
                  project={p}
                  isExpanded={expandedProject === p.id}
                  rooms={rooms[p.id] || []}
                  isCreatingRoom={isCreatingRoom === p.id}
                  newRoomName={newRoomName}
                  isPrivate={isPrivate}
                  activeRoomId={activeRoomId}
                  onToggle={() => toggleProject(p.id)}
                  onCreateRoomToggle={() => {
                    if (p.owner_id !== user?.id) {
                      toast.error("Only the project owner can create new channels.");
                      return;
                    }
                    setIsCreatingRoom(isCreatingRoom === p.id ? false : p.id);
                  }}
                  onRoomNameChange={(v) => setNewRoomName(v)}
                  onPrivateToggle={() => setIsPrivate((v) => !v)}
                  onCreateRoom={() => handleCreateRoom(p.id)}
                  onCancelRoom={() => setIsCreatingRoom(false)}
                  onRoomSelect={(room) => handleRoomSelect(room, p.name)}
                  onContextMenu={handleContextMenu}
                  unreadCounts={unreadCounts}
                  projectUnreadCount={projectUnreadCounts[p.id] || 0}
                />
              ))
            )}
          </div>

          {/* Footer User Bar */}
          <div className="flex-shrink-0 p-2.5 border-t border-paper-border bg-paper-elevated">
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-paper-surface border border-paper-border">
              <div className="relative flex-shrink-0">
                <img
                  src={getAvatarUrl(username, gender, user?.avatar_url)}
                  alt={username}
                  className="w-8 h-8 rounded-full border border-paper-border bg-paper-elevated object-cover"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-signal-green border-2 border-paper-surface" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-ink-primary truncate">
                  {user?.nickname || username}
                </div>
                <div className="font-mono text-[10px] text-ink-muted truncate">@{username}</div>
              </div>

              <div className="flex items-center gap-0.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDirectory(true)}
                  className="btn-icon !w-7 !h-7"
                  title="User directory"
                  aria-label="User directory"
                >
                  <Users className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowInbox(true)}
                  className="btn-icon !w-7 !h-7 relative"
                  title="Inbox & requests"
                  aria-label="Inbox"
                >
                  <Inbox className="w-3.5 h-3.5" />
                  {inviteCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-cobalt text-white font-mono text-[9px] font-bold flex items-center justify-center">
                      {inviteCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="btn-icon !w-7 !h-7"
                  title="Profile settings"
                  aria-label="Profile settings"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="btn-icon !w-7 !h-7 hover:!text-signal-red"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Modals */}
      {showInbox && (
        <InboxModal
          onClose={() => setShowInbox(false)}
          onChange={async () => {
            await loadProjects();
            const data = await getInviteCount().catch(() => ({ count: 0 }));
            setInviteCount(data?.count || 0);
          }}
        />
      )}
      {showDirectory && <DirectoryModal onClose={() => setShowDirectory(false)} />}
      {showSearchProjects && (
        <SearchProjectsModal onClose={() => setShowSearchProjects(false)} onJoin={loadProjects} />
      )}
      {manageTarget && (
        <ManageMembersModal
          targetType={manageTarget.type}
          targetId={manageTarget.id}
          title={manageTarget.name}
          getMembers={(id) => (manageTarget.type === "room" ? getRoomMembers(id) : getProjectMembers(id))}
          onClose={() => setManageTarget(null)}
        />
      )}
      {showProfileModal && (
        <ProfileSettingsModal
          user={user}
          onClose={() => setShowProfileModal(false)}
          onUpdate={(updated) => setUser(updated)}
        />
      )}

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        projects={projects}
        roomsByProject={rooms}
        onSelectRoom={handleRoomSelect}
        onOpenExplore={() => setShowSearchProjects(true)}
        onOpenDirectory={() => setShowDirectory(true)}
        onOpenInbox={() => setShowInbox(true)}
        onOpenProfile={() => setShowProfileModal(true)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title={`Delete ${deleteTarget?.type === "project" ? "project" : "channel"}?`}
        description={`"${deleteTarget?.name || ""}" and all of its messages and attachments will be permanently removed.`}
        confirmLabel="Delete"
      />

      {/* Viewport-clamped Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <Motion.div
            variants={pickVariants(popoverScale, reduceMotion)}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{
              top: contextMenu.y,
              left: contextMenu.x,
              transformOrigin: contextMenu.origin || "top left",
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed modal-panel w-56 z-[180] py-1.5"
          >
            <button
              type="button"
              onClick={() => {
                setManageTarget({
                  type: contextMenu.type,
                  id: contextMenu.id,
                  name: contextMenu.name,
                });
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-paper-inset hover:text-ink-primary flex items-center gap-2 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Manage members
            </button>

            <button
              type="button"
              onClick={handleRequestJoin}
              className="w-full text-left px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-paper-inset hover:text-ink-primary flex items-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Request to join
            </button>

            {contextMenu.type === "project" &&
              user &&
              projects.find((p) => p.id === contextMenu.id)?.owner_id === user.id && (
                <button
                  type="button"
                  onClick={handleToggleVisibility}
                  className="w-full text-left px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-paper-inset hover:text-ink-primary flex items-center gap-2 cursor-pointer"
                >
                  {contextMenu.is_public ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  {contextMenu.is_public ? "Make private" : "Make public"}
                </button>
              )}

            <div className="h-px bg-paper-border my-1 mx-2" />

            <button
              type="button"
              onClick={requestDeleteFromMenu}
              className="w-full text-left px-3 py-2 text-xs font-medium text-signal-red hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete {contextMenu.type === "project" ? "project" : "channel"}
            </button>
          </Motion.div>
        )}
      </AnimatePresence>
    </>
  );
});

export default RoomSidebar;

function ProjectItem({
  project,
  isExpanded,
  rooms,
  isCreatingRoom,
  newRoomName,
  isPrivate,
  activeRoomId,
  onToggle,
  onCreateRoomToggle,
  onRoomNameChange,
  onPrivateToggle,
  onCreateRoom,
  onCancelRoom,
  onRoomSelect,
  onContextMenu,
  unreadCounts,
  projectUnreadCount,
}) {
  const initials = project.name.substring(0, 2).toUpperCase();

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        onContextMenu={(e) => onContextMenu(e, "project", project)}
        className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-left cursor-pointer transition-[background-color,border-color,color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:duration-[160ms] active:scale-[0.98] ${
          isExpanded
            ? "bg-paper-elevated border border-paper-border text-ink-primary"
            : "border border-transparent text-ink-secondary hover:bg-paper-hover hover:text-ink-primary"
        }`}
      >
        <div
          className={`w-7 h-7 rounded-md font-mono font-bold text-[11px] flex items-center justify-center relative flex-shrink-0 transition-colors ${
            isExpanded ? "bg-cobalt text-white" : "bg-paper-inset text-ink-primary border border-paper-border"
          }`}
        >
          {initials}
          {projectUnreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-cobalt text-white font-mono text-[9px] font-bold flex items-center justify-center border border-paper-surface">
              {projectUnreadCount > 99 ? "99+" : projectUnreadCount}
            </span>
          )}
        </div>
        <span className="flex-1 text-xs font-semibold truncate">{project.name}</span>
        <ChevronRight
          className={`w-3.5 h-3.5 text-ink-muted flex-shrink-0 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
            isExpanded ? "rotate-90" : ""
          }`}
        />
      </button>

      <div
        className="accordion-grid"
        data-open={isExpanded}
        inert={!isExpanded}
        aria-hidden={!isExpanded}
      >
        <div className="accordion-inner">
          <div className="pl-4 pr-1 py-1.5 space-y-0.5 border-l border-paper-border ml-5 mt-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCreateRoomToggle();
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium text-ink-muted hover:text-ink-primary hover:bg-paper-hover cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add channel</span>
            </button>

            {isCreatingRoom && (
              <div className="py-1">
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-paper-elevated border border-cobalt">
                  <button
                    type="button"
                    onClick={onPrivateToggle}
                    title={isPrivate ? "Private channel" : "Public channel"}
                    className="text-ink-secondary hover:text-ink-primary cursor-pointer"
                  >
                    {isPrivate ? (
                      <Lock className="w-3 h-3 text-signal-amber" />
                    ) : (
                      <Hash className="w-3 h-3" />
                    )}
                  </button>
                  <input
                    autoFocus
                    className="flex-1 text-xs bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none min-w-0"
                    placeholder={isPrivate ? "private-channel" : "new-channel"}
                    value={newRoomName}
                    onChange={(e) =>
                      onRoomNameChange(e.target.value.toLowerCase().replace(/\s+/g, "-"))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onCreateRoom();
                      if (e.key === "Escape") onCancelRoom();
                    }}
                  />
                  <button
                    type="button"
                    onClick={onCancelRoom}
                    className="text-ink-muted hover:text-ink-primary cursor-pointer"
                    aria-label="Cancel channel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {rooms.map((r) => {
              const isActive = String(activeRoomId) === String(r.id);
              const unread = unreadCounts[String(r.id)];
              return (
                <button
                  type="button"
                  key={r.id}
                  onClick={() => onRoomSelect(r)}
                  onContextMenu={(e) => onContextMenu(e, "room", r)}
                  className={`relative w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-left cursor-pointer transition-colors duration-150 border ${
                    isActive
                      ? "bg-cobalt-soft border-cobalt-border text-cobalt font-semibold"
                      : "border-transparent text-ink-secondary hover:text-ink-primary hover:bg-paper-hover"
                  }`}
                >
                  <span className="flex items-center gap-1.5 flex-1 min-w-0">
                    {r.is_private ? (
                      <Lock className="w-3 h-3 text-signal-amber flex-shrink-0" />
                    ) : (
                      <Hash className="w-3 h-3 flex-shrink-0 opacity-70" />
                    )}
                    <span className={`truncate ${unread ? "font-bold text-ink-primary" : ""}`}>
                      {r.name.toLowerCase().replace(/\s+/g, "-")}
                    </span>
                  </span>
                  {unread > 0 && (
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-cobalt text-white">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}

            {rooms.length === 0 && !isCreatingRoom && (
              <div className="px-2 py-1 text-[11px] text-ink-muted">No channels yet</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileSettingsModal({ user, onClose, onUpdate }) {
  const [nickname, setNickname] = useState(user?.nickname || "");
  const [gender, setGender] = useState(user?.gender || "neutral");
  const [presetIndex, setPresetIndex] = useState(0);
  const [shuffleRound, setShuffleRound] = useState(0);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [customUrlOverride, setCustomUrlOverride] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const activeCustomUrl =
    photoPreviewUrl ||
    (customUrlOverride !== undefined ? customUrlOverride : user?.avatar_url || "");

  const handlePhotoSelect = (file) => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setCustomUrlOverride(undefined);
  };

  const handleClearCustom = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl("");
    setCustomUrlOverride("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      let nextAvatarUrl = activeCustomUrl && !photoFile
        ? activeCustomUrl
        : getAvatarUrl(getPresetSeed(user?.username, presetIndex, shuffleRound), gender);

      if (photoFile) {
        const uploaded = await uploadAttachment(photoFile);
        if (uploaded?.url) nextAvatarUrl = uploaded.url;
      }

      const updatedUser = await updateUserProfile({
        nickname: nickname.trim(),
        avatar_url: nextAvatarUrl,
        gender,
      });
      onUpdate(updatedUser);
      toast.success("Profile updated");
      onClose();
    } catch (err) {
      setError(err.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Profile Settings"
      subtitle="Update your display name, avatar preset, or photo."
      maxWidth="max-w-[420px]"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <AvatarPicker
          usernameSeed={user?.username}
          label={nickname.trim() || `@${user?.username}`}
          gender={gender}
          onGenderChange={setGender}
          presetIndex={presetIndex}
          onPresetIndexChange={setPresetIndex}
          shuffleRound={shuffleRound}
          onShuffle={() => setShuffleRound((r) => r + 1)}
          customAvatarUrl={activeCustomUrl}
          onPhotoSelect={handlePhotoSelect}
          onClearCustom={handleClearCustom}
          onError={setError}
        />

        <div>
          <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
            Display Name
          </label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={user?.username}
            maxLength={60}
            className="input-field"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
            Username
          </label>
          <input
            type="text"
            value={user?.username || ""}
            disabled
            className="input-field bg-paper-inset text-ink-muted cursor-not-allowed"
          />
        </div>

        {error && <p className="text-signal-red text-xs">{error}</p>}

        <div className="flex gap-2.5 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
