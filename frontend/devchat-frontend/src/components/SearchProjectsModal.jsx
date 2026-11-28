import { useState, useEffect } from "react";
import { Search, Compass, Globe, Lock } from "lucide-react";
import { getPublicProjects, joinPublicProject, sendJoinRequest } from "../services/api";
import { useToast } from "./Toast";
import Modal from "./Modal";

export default function SearchProjectsModal({ onClose, onJoin }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const toast = useToast();

  useEffect(() => {
    loadPublicProjects();
  }, []);

  async function loadPublicProjects() {
    setLoading(true);
    try {
      const data = await getPublicProjects();
      setProjects(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleJoin = async (projectId, isPublic) => {
    try {
      if (isPublic) {
        await joinPublicProject(projectId);
        toast.success("Joined project");
        onJoin?.();
        onClose?.();
      } else {
        await sendJoinRequest("project", projectId);
        toast.success("Join request sent");
      }
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Explore Projects"
      subtitle="Join public projects or request access to private ones."
      maxWidth="max-w-[500px]"
    >
      <div className="relative mb-4">
        <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          placeholder="Filter projects..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="input-field"
          style={{ paddingLeft: "2.25rem" }}
          autoFocus
        />
      </div>

      <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
        {loading ? (
          <div className="space-y-2.5">
            <div className="skeleton h-16 w-full" />
            <div className="skeleton h-16 w-full" />
            <div className="skeleton h-16 w-full" />
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="py-12 text-center">
            <div className="w-10 h-10 rounded-lg bg-paper-inset border border-paper-border text-ink-muted flex items-center justify-center mx-auto mb-3">
              <Compass className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-ink-primary">
              {searchQuery ? "No matching projects" : "No public projects available"}
            </div>
            <div className="text-xs text-ink-muted mt-1">
              {searchQuery
                ? "Try another search query."
                : "You have already joined all currently public projects."}
            </div>
          </div>
        ) : (
          filteredProjects.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-3 p-3 surface-card"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-ink-primary text-paper-bg font-mono font-bold text-xs flex items-center justify-center flex-shrink-0">
                  {p.name.substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink-primary truncate">{p.name}</div>
                  <div className="inline-flex items-center gap-1 font-mono text-[10px] mt-0.5 text-ink-muted">
                    {p.is_public ? (
                      <>
                        <Globe className="w-3 h-3 text-signal-green" />
                        <span>Public</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3 h-3 text-signal-amber" />
                        <span>Private</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleJoin(p.id, p.is_public)}
                className={p.is_public ? "btn-primary py-1.5 px-3.5 text-xs" : "btn-secondary py-1.5 px-3.5 text-xs"}
              >
                {p.is_public ? "Join" : "Request"}
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
