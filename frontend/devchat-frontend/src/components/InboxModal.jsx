import { useEffect, useState } from "react";
import { motion as Motion, useReducedMotion } from "framer-motion";
import { Mail, ClipboardList, Check, X } from "lucide-react";
import { getInvites, respondToInvite, getIncomingRequests, respondToRequest } from "../services/api";
import { useToast } from "./Toast";
import Modal from "./Modal";
import { SPRING_SNAPPY } from "../utils/motion";

export default function InboxModal({ onClose, onChange }) {
  const [invites, setInvites] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("invites");
  const toast = useToast();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    try {
      const [inv, req] = await Promise.all([getInvites(), getIncomingRequests()]);
      setInvites(Array.isArray(inv) ? inv : []);
      setRequests(Array.isArray(req) ? req : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  const handleInviteAction = async (id, action) => {
    try {
      await respondToInvite(id, action);
      await loadAll();
      if (onChange) onChange();
      toast.success(action === "accept" ? "Invite accepted" : "Invite declined");
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleRequestAction = async (id, action) => {
    try {
      await respondToRequest(id, action);
      await loadAll();
      if (onChange) onChange();
      toast.success(action === "approve" ? "Request approved" : "Request denied");
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Inbox"
      subtitle="Pending channel invites and incoming access requests."
      maxWidth="max-w-[450px]"
    >
      {/* Segmented tabs */}
      <div className="grid grid-cols-2 p-1 rounded-lg bg-paper-inset border border-paper-border mb-4">
        {[
          { id: "invites", label: "Invites", count: invites.length },
          { id: "requests", label: "Requests", count: requests.length },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                active ? "text-ink-primary" : "text-ink-muted hover:text-ink-primary"
              }`}
            >
              {active && (
                <Motion.span
                  layoutId="inbox-tab-pill"
                  transition={reduceMotion ? { duration: 0.01 } : SPRING_SNAPPY}
                  className="absolute inset-0 rounded-md bg-paper-elevated border border-paper-border shadow-xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
              {item.count > 0 && (
                <span className="relative z-10 font-mono text-[10px] px-1.5 py-0.5 rounded bg-cobalt-soft text-cobalt">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-2.5 py-2">
          <div className="skeleton h-20 w-full" />
          <div className="skeleton h-20 w-full" />
        </div>
      ) : tab === "invites" ? (
        invites.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mx-auto mb-3">
              <Mail className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-ink-primary">No pending invites</div>
            <div className="text-xs text-ink-muted mt-1">
              Invites to projects or private rooms will appear here.
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
            {invites.map((inv) => (
              <div key={inv.id} className="p-3.5 surface-card space-y-3">
                <p className="text-sm text-ink-secondary leading-snug">
                  <span className="font-semibold text-ink-primary">@{inv.inviter_name}</span> invited you to{" "}
                  {inv.target_type}{" "}
                  <span className="font-mono font-semibold text-ink-primary">{inv.target_name}</span>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleInviteAction(inv.id, "accept")}
                    className="btn-primary flex-1 py-1.5 text-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInviteAction(inv.id, "decline")}
                    className="btn-secondary flex-1 py-1.5 text-xs text-signal-red"
                  >
                    <X className="w-3.5 h-3.5" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : requests.length === 0 ? (
        <div className="py-12 text-center">
          <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mx-auto mb-3">
            <ClipboardList className="w-4 h-4" />
          </div>
          <div className="text-sm font-semibold text-ink-primary">No pending requests</div>
          <div className="text-xs text-ink-muted mt-1">
            Incoming requests for your rooms and projects appear here.
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
          {requests.map((req) => (
            <div key={req.id} className="p-3.5 surface-card space-y-3">
              <p className="text-sm text-ink-secondary leading-snug">
                <span className="font-semibold text-ink-primary">@{req.username}</span> requested access to{" "}
                {req.target_type}{" "}
                <span className="font-mono font-semibold text-ink-primary">{req.target_name}</span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleRequestAction(req.id, "approve")}
                  className="btn-primary flex-1 py-1.5 text-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestAction(req.id, "deny")}
                  className="btn-secondary flex-1 py-1.5 text-xs text-signal-red"
                >
                  <X className="w-3.5 h-3.5" />
                  Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
