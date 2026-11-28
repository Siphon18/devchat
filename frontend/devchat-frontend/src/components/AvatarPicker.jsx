import { useRef } from "react";
import { Upload, Shuffle, X } from "lucide-react";
import {
  AVATAR_STYLES,
  AVATAR_PRESET_SLOTS,
  getAvatarUrl,
  getPresetSeed,
} from "../utils/avatar";

const ALLOWED_PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export function AvatarPicker({
  usernameSeed,
  label,
  gender,
  onGenderChange,
  presetIndex,
  onPresetIndexChange,
  shuffleRound,
  onShuffle,
  customAvatarUrl,
  onPhotoSelect,
  onClearCustom,
  providerAvatarUrl = null,
  onSelectProviderAvatar = null,
  onError = null,
}) {
  const photoInputRef = useRef(null);

  const selectedDiceBearUrl = getAvatarUrl(
    getPresetSeed(usernameSeed, presetIndex, shuffleRound),
    gender
  );
  const activePreviewUrl = customAvatarUrl
    ? getAvatarUrl(usernameSeed, gender, customAvatarUrl)
    : selectedDiceBearUrl;

  const isCustomActive = Boolean(customAvatarUrl);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
      onError?.("Use a PNG, JPG, WebP, or GIF image for your profile picture.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      onError?.("Profile picture must be under 5 MB.");
      return;
    }
    onError?.("");
    onPhotoSelect?.(file);
  };

  return (
    <div className="space-y-3.5">
      {/* Preview + Upload / Shuffle Controls */}
      <div className="flex items-center gap-3.5 p-3 rounded-xl bg-paper-surface border border-paper-border">
        <div className="relative flex-shrink-0">
          <img
            src={activePreviewUrl}
            alt="Selected profile avatar"
            className="w-16 h-16 rounded-full border-2 border-cobalt bg-paper-elevated object-cover"
          />
          {isCustomActive && (
            <button
              type="button"
              onClick={onClearCustom}
              aria-label="Use generated avatar"
              title="Use generated avatar instead"
              className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-ink-primary text-paper-bg flex items-center justify-center border border-paper-elevated cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="text-xs font-semibold text-ink-primary truncate">
            {label || (usernameSeed?.trim() ? `@${usernameSeed.trim()}` : "Profile picture")}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="btn-secondary !py-1 !px-2.5 text-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isCustomActive ? "Change photo" : "Upload photo"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClearCustom?.();
                onShuffle?.();
              }}
              className="btn-ghost !py-1 !px-2 text-xs"
              title="Shuffle avatars"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            {providerAvatarUrl && customAvatarUrl !== providerAvatarUrl && (
              <button
                type="button"
                onClick={onSelectProviderAvatar}
                className="btn-ghost !py-1 !px-2 text-xs text-cobalt"
              >
                Use synced photo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Style Switcher + 5 Distinct Avatar Presets */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-ink-secondary">
            Avatar presets
          </label>
          <div className="inline-flex rounded-md bg-paper-inset border border-paper-border p-0.5">
            {AVATAR_STYLES.map((choice) => {
              const active = gender === choice.val;
              return (
                <button
                  key={choice.val}
                  type="button"
                  onClick={() => {
                    onClearCustom?.();
                    onGenderChange?.(choice.val);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? "bg-paper-elevated text-cobalt shadow-xs"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2">
          {AVATAR_PRESET_SLOTS.map((slot, idx) => {
            const selected = !isCustomActive && presetIndex === idx;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => {
                  onClearCustom?.();
                  onPresetIndexChange?.(idx);
                }}
                aria-label={`Select avatar ${idx + 1}`}
                className={`flex items-center justify-center p-1.5 rounded-lg border cursor-pointer transition-[background-color,border-color,transform] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 ${
                  selected
                    ? "border-cobalt bg-cobalt-soft ring-2 ring-cobalt/20"
                    : "border-paper-border bg-paper-surface hover:bg-paper-inset"
                }`}
              >
                <img
                  src={getAvatarUrl(getPresetSeed(usernameSeed, idx, shuffleRound), gender)}
                  alt={`Avatar option ${idx + 1}`}
                  className="w-10 h-10 rounded-full bg-paper-elevated"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
