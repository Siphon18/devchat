import { useState, useRef, useCallback, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useParams } from "react-router-dom";
import { motion as Motion, useReducedMotion } from "framer-motion";
import ChatWindow from "./components/ChatWindow";
import RoomSidebar from "./components/RoomSidebar";
import LoginPage from "./pages/LoginPage";
import OAuthCallback from "./pages/OAuthCallback";
import LandingPage from "./pages/LandingPage";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./components/Toast";
import { getAvatarUrl } from "./utils/avatar";
import { BrandMark } from "./components/BrandMark";
import { ThemeToggle } from "./components/ThemeToggle";
import { EASE_OUT } from "./utils/motion";

function ProtectedRoute({ children }) {
  const { token, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

function ChatLayout() {
  const { roomId: routeRoomId } = useParams();
  const navigate = useNavigate();
  const [selectedRoom, setSelectedRoom] = useState(null);
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const sidebarRef = useRef(null);

  const handleRoomSelect = useCallback(
    (room) => {
      setSelectedRoom(room);
      if (room?.id) {
        localStorage.setItem("devchat_last_room_id", String(room.id));
        if (String(routeRoomId || "") !== String(room.id)) {
          navigate(`/app/room/${room.id}`, { replace: true });
        }
      }
    },
    [navigate, routeRoomId]
  );

  const handleNewMessage = useCallback((roomId, projectId) => {
    if (sidebarRef.current?.incrementUnread) {
      sidebarRef.current.incrementUnread(roomId, projectId);
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  if (!user) return <PageLoader />;

  const targetRoomId = routeRoomId || (!selectedRoom ? localStorage.getItem("devchat_last_room_id") : null);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-paper-bg text-ink-primary font-sans">
      <RoomSidebar
        ref={sidebarRef}
        isOpen={sidebarOpen}
        onRoomSelect={handleRoomSelect}
        onClose={closeSidebar}
        username={user.username}
        gender={user.gender}
        activeRoomId={selectedRoom?.id}
        requestedRoomId={targetRoomId}
      />

      <main className="flex-1 flex flex-col min-w-0 bg-paper-bg relative">
        {selectedRoom ? (
          <ChatWindow
            room={selectedRoom}
            user={user}
            sidebarOpen={sidebarOpen}
            toggleSidebar={toggleSidebar}
            onNewMessage={handleNewMessage}
          />
        ) : (
          <WelcomeScreen
            user={user}
            sidebarOpen={sidebarOpen}
            toggleSidebar={toggleSidebar}
            onOpenCommandPalette={() => sidebarRef.current?.openCommandPalette?.()}
          />
        )}
      </main>
    </div>
  );
}

const WELCOME_CARDS = [
  {
    title: "Project channels",
    description: "Public and private rooms for your team.",
  },
  {
    title: "Code runner",
    description: "Run Python, JS, TS, Go, Rust, Java, C, and C++ in chat.",
  },
  {
    title: "Voice & files",
    description: "Record voice notes or attach images and documents.",
  },
];

function WelcomeScreen({ user, sidebarOpen, toggleSidebar, onOpenCommandPalette }) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="flex-1 flex flex-col relative overflow-hidden bg-paper-bg">
      <div className="h-14 px-4 border-b border-paper-border flex items-center justify-between bg-paper-surface">
        <button
          onClick={toggleSidebar}
          className="btn-icon"
          title={sidebarOpen ? "Close sidebar (Ctrl+B)" : "Open sidebar (Ctrl+B)"}
          aria-label="Toggle sidebar"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="font-mono text-xs text-ink-muted hover:text-ink-primary px-2.5 py-1 rounded-md border border-paper-border bg-paper-elevated cursor-pointer transition-colors"
          >
            Ctrl+K to switch channels
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <Motion.div
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "translate3d(0, 8px, 0)" }}
          animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
          transition={{ duration: reduceMotion ? 0.16 : 0.22, ease: EASE_OUT }}
          className="flex flex-col items-center"
        >
          <div className="w-20 h-20 rounded-xl overflow-hidden border border-paper-border bg-paper-surface mb-5">
            <img src={getAvatarUrl(user.username, user.gender, user.avatar_url)} alt={user.username} className="w-full h-full object-cover" />
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-primary mb-2">
            Welcome, {user.nickname || user.username}
          </h2>
          <p className="text-ink-secondary max-w-md text-sm leading-relaxed mb-6">
            Pick a channel from the sidebar to start chatting, or create a new project.
          </p>
        </Motion.div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl w-full text-left">
          {WELCOME_CARDS.map((card, idx) => (
            <Motion.div
              key={card.title}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, transform: "translate3d(0, 8px, 0)" }}
              animate={{ opacity: 1, transform: reduceMotion ? "none" : "translate3d(0, 0, 0)" }}
              transition={{
                duration: reduceMotion ? 0.16 : 0.2,
                delay: reduceMotion ? 0 : 0.08 + idx * 0.05,
                ease: EASE_OUT,
              }}
              className="surface-card p-3.5"
            >
              <div className="text-xs font-semibold text-ink-primary mb-1">{card.title}</div>
              <div className="text-xs text-ink-secondary">{card.description}</div>
            </Motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PageLoader() {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-paper-bg text-ink-primary">
      <div className="flex flex-col items-center gap-3">
        <BrandMark className="h-11 w-11" />
        <div className="font-mono text-xs text-ink-muted tracking-wide">Loading workspace...</div>
      </div>
    </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <Router>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/oauth/callback" element={<OAuthCallback />} />
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <ChatLayout />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/app/room/:roomId"
                element={
                  <ProtectedRoute>
                    <ChatLayout />
                  </ProtectedRoute>
                }
              />
              <Route path="/*" element={<Navigate to="/" replace />} />
            </Routes>
          </Router>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
