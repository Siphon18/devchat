import { useState, useEffect } from "react";
import { Search, Users } from "lucide-react";
import { searchUsers } from "../services/api";
import { getAvatarUrl } from "../utils/avatar";
import Modal from "./Modal";

export default function DirectoryModal({ onClose }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const delay = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await searchUsers(query);
        setResults(Array.isArray(data) ? data : []);
      } catch (e) {
        console.error(e);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(delay);
  }, [query]);

  return (
    <Modal
      open
      onClose={onClose}
      title="User Directory"
      subtitle="Look up teammates by username or display nickname."
      maxWidth="max-w-[460px]"
    >
      <div className="relative mb-4">
        <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search username or nickname..."
          className="input-field"
          style={{ paddingLeft: "2.25rem" }}
          autoFocus
        />
      </div>

      <div className="min-h-[220px] max-h-[380px] overflow-y-auto space-y-2 pr-1">
        {searching ? (
          <div className="space-y-2.5 py-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 p-2.5 surface-card">
                <div className="skeleton w-9 h-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-28" />
                  <div className="skeleton h-3 w-40" />
                </div>
              </div>
            ))}
          </div>
        ) : query.trim().length < 2 ? (
          <div className="py-12 text-center">
            <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mx-auto mb-3">
              <Search className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-ink-primary">Search members</div>
            <div className="text-xs text-ink-muted mt-1">Type at least 2 characters to filter users.</div>
          </div>
        ) : results.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mx-auto mb-3">
              <Users className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-ink-primary">No users found</div>
            <div className="text-xs text-ink-muted mt-1">Try a different handle or nickname.</div>
          </div>
        ) : (
          results.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-3 p-2.5 surface-card hover:bg-paper-inset transition-colors"
            >
              <div className="w-9 h-9 rounded-full overflow-hidden border border-paper-border bg-paper-elevated flex-shrink-0">
                <img
                  src={getAvatarUrl(u.username, u.gender, u.avatar_url)}
                  alt={u.username}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-ink-primary truncate">
                  {u.nickname || u.username}
                </div>
                <div className="font-mono text-xs text-ink-muted truncate">@{u.username}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
