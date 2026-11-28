let activeConnection = null;

function getWebSocketUrl(roomId) {
  const apiUrl = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
  const wsUrl = apiUrl.replace(/^http/, "ws");
  return `${wsUrl}/ws/${roomId}`;
}

/**
 * Open a resilient room WebSocket with auth handshake, heartbeat ping, and exponential backoff.
 */
export function connectWebSocket(roomId, onMessage, onStatusChange) {
  if (activeConnection) {
    activeConnection.close();
    activeConnection = null;
  }

  let closedByClient = false;
  let socket = null;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let attempt = 0;

  const setStatus = (status) => {
    if (typeof onStatusChange === "function") {
      onStatusChange(status);
    }
  };

  const clearTimers = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const openSocket = () => {
    if (closedByClient) return;
    setStatus(attempt === 0 ? "connecting" : "reconnecting");

    const ws = new WebSocket(getWebSocketUrl(roomId));
    socket = ws;

    ws.onopen = () => {
      if (closedByClient || socket !== ws) {
        ws.close();
        return;
      }
      const token = localStorage.getItem("token") || "";
      if (token) {
        ws.send(JSON.stringify({ type: "auth", token }));
      }
      attempt = 0;
      setStatus("connected");

      clearTimers();
      heartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed?.type === "pong") return;
        onMessage(parsed);
      } catch (err) {
        console.error("Failed to parse WebSocket message:", err);
      }
    };

    ws.onerror = (err) => {
      console.error("WebSocket error:", err);
    };

    ws.onclose = (event) => {
      clearTimers();
      if (closedByClient || socket !== ws) return;

      // Do not loop reconnects on auth or access denial
      if (event.code === 4001 || event.code === 4003) {
        setStatus("disconnected");
        return;
      }

      attempt += 1;
      const delay = Math.min(1000 * Math.pow(2, attempt - 1), 15000);
      setStatus("reconnecting");
      reconnectTimer = setTimeout(openSocket, delay);
    };
  };

  openSocket();

  const handle = {
    send: (data) => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(data));
        return true;
      }
      return false;
    },
    close: () => {
      closedByClient = true;
      clearTimers();
      if (socket) {
        socket.close();
        socket = null;
      }
      if (activeConnection === handle) {
        activeConnection = null;
      }
      setStatus("disconnected");
    },
  };

  activeConnection = handle;
  return handle;
}

export function sendMessage(data) {
  return activeConnection ? activeConnection.send(data) : false;
}

let lastTypingSent = 0;
export function sendTypingEvent() {
  const now = Date.now();
  if (now - lastTypingSent < 2000) return;
  lastTypingSent = now;
  sendMessage({ type: "typing" });
}
