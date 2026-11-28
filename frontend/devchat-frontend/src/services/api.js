const BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export function getApiBase() {
  return BASE;
}

function getAuthHeaders(extra = {}) {
  const token = localStorage.getItem("token");
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function request(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: getAuthHeaders({
      ...(rest.body && !(rest.body instanceof FormData) && !(rest.body instanceof URLSearchParams)
        ? { "Content-Type": "application/json" }
        : {}),
      ...headers,
    }),
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) {
        detail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      }
    } catch {
      // ignore non-JSON error bodies
    }
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return null;
}

// --- Auth & User ---

export async function loginWithPassword(username, password) {
  const body = new URLSearchParams();
  body.append("username", username);
  body.append("password", password);
  return request("/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

export async function registerAccount({ username, email, password, gender, avatar_url = null }) {
  return request("/register", {
    method: "POST",
    body: JSON.stringify({ username, email, password, gender, avatar_url }),
  });
}

export async function completeOAuthCallback(provider, { code, state }) {
  return request(`/oauth/${provider}/callback`, {
    method: "POST",
    body: JSON.stringify({ code, state }),
  });
}

export async function getCurrentUser() {
  return request("/users/me");
}

export async function updateUserProfile({ nickname, avatar_url, gender, username }) {
  return request("/users/me", {
    method: "PATCH",
    body: JSON.stringify({
      ...(nickname !== undefined ? { nickname } : {}),
      ...(avatar_url !== undefined ? { avatar_url } : {}),
      ...(gender !== undefined ? { gender } : {}),
      ...(username !== undefined ? { username } : {}),
    }),
  });
}

// --- Projects & Rooms ---

export async function getProjects() {
  return request("/projects");
}

export async function getRooms(projectId) {
  return request(`/rooms/${projectId}`);
}

export async function getMessages(roomId, { limit = 200, offset = 0 } = {}) {
  return request(`/messages/${roomId}?limit=${limit}&offset=${offset}`);
}

export async function clearRoomMessages(roomId) {
  return request(`/messages/room/${roomId}`, { method: "DELETE" });
}

export async function createProject(name, isPublic = false) {
  return request("/projects", {
    method: "POST",
    body: JSON.stringify({ name, is_public: isPublic }),
  });
}

export async function getPublicProjects() {
  return request("/projects/public");
}

export async function joinPublicProject(projectId) {
  return request(`/projects/${projectId}/join`, { method: "POST" });
}

export async function createRoom(data) {
  return request("/rooms", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function deleteProject(projectId) {
  return request(`/projects/${projectId}`, { method: "DELETE" });
}

export async function toggleProjectVisibility(projectId) {
  return request(`/projects/${projectId}/visibility`, { method: "PATCH" });
}

export async function deleteRoom(roomId) {
  return request(`/rooms/${roomId}`, { method: "DELETE" });
}

export async function editMessage(messageId, content) {
  return request(`/messages/${messageId}`, {
    method: "PUT",
    body: JSON.stringify({ content }),
  });
}

export async function deleteMessage(messageId) {
  return request(`/messages/${messageId}`, { method: "DELETE" });
}

// --- Users & Access Control ---

export async function searchUsers(query) {
  return request(`/users/search?q=${encodeURIComponent(query)}`);
}

export async function sendInvite(targetType, targetId, username) {
  return request(`/invites/${targetType}/${targetId}`, {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export async function getInvites() {
  return request("/invites/me");
}

export async function getIncomingRequests() {
  return request("/requests/incoming");
}

export async function respondToInvite(inviteId, action) {
  return request(`/invites/${inviteId}`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
}

export async function sendJoinRequest(targetType, targetId) {
  return request(`/requests/${targetType}/${targetId}`, { method: "POST" });
}

export async function getRequests(targetType, targetId) {
  return request(`/requests/${targetType}/${targetId}`);
}

export async function respondToRequest(requestId, action) {
  return request(`/requests/${requestId}`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  });
}

export async function getRoomMembers(roomId) {
  return request(`/rooms/${roomId}/members`);
}

export async function getProjectMembers(projectId) {
  return request(`/projects/${projectId}/members`);
}

export async function getRoomOnline(roomId) {
  return request(`/rooms/${roomId}/online`);
}

export async function getInviteCount() {
  return request("/invites/me/count");
}

export async function getUnreadCounts(projectId) {
  return request(`/rooms/${projectId}/unread`);
}

export async function getAllUnreadCounts() {
  return request("/users/me/unread");
}

export async function markRoomRead(roomId) {
  return request(`/rooms/${roomId}/read`, { method: "POST" });
}

export async function uploadAttachment(file) {
  const form = new FormData();
  form.append("file", file);
  return request("/uploads", {
    method: "POST",
    body: form,
  });
}
