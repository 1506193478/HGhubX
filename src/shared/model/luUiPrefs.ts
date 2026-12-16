import { useEffect, useSyncExternalStore } from "react";

/**
 * LU 界面偏好：首页按钮透明度 + 液态玻璃开关。
 * 独立于主 store，避免频繁写入 main preferences 造成大对象重渲染。
 * 存储键：hghubx_lu_ui_prefs_v1（SharedPreferences 之外的 WebView localStorage）。
 */
export type LuUiPrefs = {
  buttonOpacity: number;
  glassEnabled: boolean;
};

const LU_UI_PREFS_KEY = "hghubx_lu_ui_prefs_v1";
export const LU_UI_ALPHA_MIN = 0.3;
export const LU_UI_ALPHA_MAX = 1;
const LU_DEFAULTS: LuUiPrefs = { buttonOpacity: 1, glassEnabled: true };
const luListeners = new Set<() => void>();
let luCache: LuUiPrefs | null = null;

function luClampOpacity(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return LU_DEFAULTS.buttonOpacity;
  const clamped = Math.min(LU_UI_ALPHA_MAX, Math.max(LU_UI_ALPHA_MIN, n));
  return Math.round(clamped * 100) / 100;
}

function luNormalizePrefs(raw: unknown): LuUiPrefs {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    buttonOpacity: luClampOpacity(obj.buttonOpacity ?? LU_DEFAULTS.buttonOpacity),
    glassEnabled: obj.glassEnabled === undefined ? LU_DEFAULTS.glassEnabled : obj.glassEnabled !== false,
  };
}

export function luReadUiPrefs(): LuUiPrefs {
  if (luCache) return luCache;
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(LU_UI_PREFS_KEY) : null;
    luCache = luNormalizePrefs(raw ? JSON.parse(raw) : null);
  } catch {
    luCache = { ...LU_DEFAULTS };
  }
  return luCache;
}

export function luApplyUiPrefs(prefs: LuUiPrefs = luReadUiPrefs()): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--lu-ui-alpha", String(prefs.buttonOpacity));
  root.dataset.luGlass = prefs.glassEnabled ? "on" : "off";
}

export function luWriteUiPrefs(patch: Partial<LuUiPrefs>): LuUiPrefs {
  const next = luNormalizePrefs({ ...luReadUiPrefs(), ...patch });
  luCache = next;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(LU_UI_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* 私密模式或配额不足时仅内存生效 */
  }
  luApplyUiPrefs(next);
  for (const fn of luListeners) fn();
  return next;
}

export function luSubscribeUiPrefs(fn: () => void): () => void {
  luListeners.add(fn);
  return () => { luListeners.delete(fn); };
}

export function useLuUiPrefs(): LuUiPrefs {
  const prefs = useSyncExternalStore(luSubscribeUiPrefs, luReadUiPrefs, luReadUiPrefs);
  useEffect(() => { luApplyUiPrefs(prefs); }, [prefs]);
  return prefs;
}

if (typeof window !== "undefined") {
  luApplyUiPrefs();
  window.addEventListener("storage", (event) => {
    if (event.key !== null && event.key !== LU_UI_PREFS_KEY) return;
    luCache = null;
    const next = luReadUiPrefs();
    luApplyUiPrefs(next);
    for (const fn of luListeners) fn();
  });
}
