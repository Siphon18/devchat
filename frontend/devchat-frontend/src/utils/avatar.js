const BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export const AVATAR_STYLES = [
  { val: "neutral", label: "Neutral" },
  { val: "male", label: "Masc" },
  { val: "female", label: "Femme" },
];

export const AVATAR_PRESET_SLOTS = ["atlas", "kira", "milo", "sora", "zayd"];

export function getPresetSeed(username, index, shuffleRound = 0) {
  const baseUser = (username || "").trim().replace(/[^a-zA-Z0-9_]/g, "");
  const slot = AVATAR_PRESET_SLOTS[index] || AVATAR_PRESET_SLOTS[0];
  const roundSuffix = shuffleRound > 0 ? `-${shuffleRound}` : "";
  return baseUser ? `${baseUser}-${slot}${roundSuffix}` : `${slot}${roundSuffix}`;
}

/**
 * Resolve stored custom avatar URLs or fall back to DiceBear adventurer SVG.
 */
export const getAvatarUrl = (username, gender, avatarUrl = null) => {
  if (avatarUrl) {
    if (avatarUrl.startsWith("http://") || avatarUrl.startsWith("https://") || avatarUrl.startsWith("blob:")) {
      return avatarUrl;
    }
    if (avatarUrl.startsWith("/")) {
      return `${BASE}${avatarUrl}`;
    }
    return `${BASE}/${avatarUrl}`;
  }

  const base = "https://api.dicebear.com/7.x/adventurer/svg";
  const seed = encodeURIComponent(username || "user");

  if (gender === "male") {
    return `${base}?seed=${seed}&sex=male`;
  }
  if (gender === "female") {
    return `${base}?seed=${seed}&sex=female`;
  }
  return `${base}?seed=${seed}`;
};
