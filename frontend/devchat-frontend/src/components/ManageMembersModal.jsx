import { useState, useEffect, useCallback } from "react";
import { motion as Motion, useReducedMotion } from "framer-motion";
import { UserPlus, Check, X, Shield } from "lucide-react";
import { getRequests, respondToRequest, sendInvite, searchUsers } from "../services/api";
import { getAvatarUrl } from "../utils/avatar";
import { useToast } from "./Toast";
import Modal from "./Modal";
import { SPRING_SNAPPY } from "../utils/motion";

export default function ManageMembersModal({ targetType, targetId, title, getMembers, onClose }) {
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState("members");
  const [members, setMembers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  const [inviteUser, setInviteUser] = useState("");
  const [inviteStatus, setInviteStatus] = useState(null);
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "members") {
        const data = await getMembers(targetId);
        setMembers(Array.isArray(data) ? data : []);
      } else {
        const data = await getRequests(targetType, targetId);
        setRequests(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
      if (tab === "requests") setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [getMembers, tab, targetId, targetType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (inviteUser.trim().length < 2 || !showDropdown) {
      setSearchResults([]);
      return;
    }
    const delay = setTimeout(async () => {
      setIsSearching(true);
      try {
        const data = await searchUsers(inviteUser);
        setSearchResults(Array.isArray(data) ? data : []);
      } catch (e) {
        console.error(e);
      } finally {
        setIsSearching(false);
      }
    }, 280);
    return () => clearTimeout(delay);
  }, [inviteUser, showDropdown]);

  const handleAction = async (id, action) => {
    try {
      await respondToRequest(id, action);
      await loadData();
      toast.success(action === "approve" ? "Request approved" : "Request denied");
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleSendInvite = async (e) => {
    e.preventDefault();
    setInviteStatus(null);
    if (!inviteUser.trim()) return;
    try {
      await sendInvite(targetType, targetId, inviteUser.trim());
      setInviteStatus({ ok: true, text: `Invite sent to @${inviteUser.trim()}` });
      setInviteUser("");
      setShowDropdown(false);
    } catch (err) {
      setInviteStatus({ ok: false, text: err.message });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Manage ${title}`}
      subtitle={`${targetType === "room" ? "Channel" : "Project"} membership and access approvals`}
      maxWidth="max-w-[500px]"
    >
      {/* Segmented tabs */}
      <div className="grid grid-cols-2 p-1 rounded-lg bg-paper-inset border border-paper-border mb-4">
        {[
          { id: "members", label: "Members" },
          { id: "requests", label: "Join Requests" },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                active ? "text-ink-primary" : "text-ink-muted hover:text-ink-primary"
              }`}
            >
              {active && (
                <Motion.span
                  layoutId="manage-members-tab"
                  transition={reduceMotion ? { duration: 0.01 } : SPRING_SNAPPY}
                  className="absolute inset-0 rounded-md bg-paper-elevated border border-paper-border shadow-xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-2.5 py-4">
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
        </div>
      ) : tab === "members" ? (
        <div className="space-y-5">
          <form onSubmit={handleSendInvite} className="p-3.5 surface-card relative space-y-2.5">
            <label className="block text-xs font-semibold text-ink-secondary">
              Invite by username
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Type username..."
                value={inviteUser}
                onChange={(e) => {
                  setInviteUser(e.target.value);
                  setShowDropdown(true);
                  setInviteStatus(null);
                }}
                onFocus={() => setShowDropdown(true)}
                className="input-field"
              />
              <button type="submit" className="btn-primary px-3.5 text-xs flex-shrink-0">
                <UserPlus className="w-3.5 h-3.5" />
                Invite
              </button>
            </div>
            {inviteStatus && (
              <p className={`text-xs ${inviteStatus.ok ? "text-signal-green" : "text-signal-red"}`}>
                {inviteStatus.text}
              </p>
            )}

            {showDropdown && inviteUser.trim().length >= 2 && (
              <div className="absolute left-3.5 right-24 top-[78px] bg-paper-elevated border border-paper-border-hi rounded-lg shadow-lg z-20 max-h-48 overflow-y-auto divide-y divide-paper-border">
                {isSearching ? (
                  <div className="p-3 text-xs text-ink-muted text-center">Searching...</div>
                ) : searchResults.length === 0 ? (
                  <div className="p-3 text-xs text-ink-muted text-center">No matching users.</div>
                ) : (
                  searchResults.map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      className="w-full p-2.5 flex items-center gap-2.5 text-left hover:bg-paper-inset cursor-pointer"
                      onClick={() => {
                        setInviteUser(u.username);
                        setShowDropdown(false);
                      }}
                    >
                      <img
                        src={getAvatarUrl(u.username, u.gender, u.avatar_url)}
                        alt={u.username}
                        className="w-6 h-6 rounded-full border border-paper-border flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-ink-primary truncate">
                          {u.nickname || u.username}
                        </div>
                        <div className="font-mono text-[10px] text-ink-muted">@{u.username}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </form>

          <div>
            <h4 className="font-mono text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-2.5">
              Members ({members.length})
            </h4>
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between p-2 rounded-lg hover:bg-paper-inset transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getAvatarUrl(m.username, m.gender, m.avatar_url)}
                      alt={m.username}
                      className="w-8 h-8 rounded-full border border-paper-border bg-paper-surface flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink-primary flex items-center gap-2 truncate">
                        <span className="truncate">{m.nickname || m.username}</span>
                        {m.role === "admin" && (
                          <span className="inline-flex items-center gap-1 bg-cobalt-soft text-cobalt border border-cobalt-border text-[10px] font-mono px-1.5 py-0.5 rounded">
                            <Shield className="w-2.5 h-2.5" />
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-ink-muted truncate">@{m.username}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {requests.length === 0 ? (
            <div className="py-12 text-center text-xs text-ink-muted">
              No pending join requests (or admin permissions required).
            </div>
          ) : (
            requests.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between p-3 surface-card gap-3"
              >
                <div className="min-w-0">
                  <div className="font-mono text-sm font-medium text-ink-primary truncate">
                    @{req.username}
                  </div>
                  <div className="text-xs text-ink-muted">wants to join</div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAction(req.id, "approve")}
                    className="btn-primary py-1.5 px-3 text-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(req.id, "deny")}
                    className="btn-secondary py-1.5 px-3 text-xs text-signal-red"
                  >
                    <X className="w-3.5 h-3.5" />
                    Deny
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}
