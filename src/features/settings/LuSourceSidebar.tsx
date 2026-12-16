import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type SourceStateSnapshot } from "../../shared/api/api";
import { tracePlayback } from "../../shared/diagnostics/playbackDiagnostics";
import { useSourceOrganization } from "../../shared/model/useSourceOrganization";
import { useSourceState, useToast } from "../../shared/model/store";
import { Button } from "../../shared/ui/ios/controls";
import { ICheck, IChevR, IClose, ILayers, ILink } from "../../shared/ui/icons";
import { tr } from "../../shared/i18n";
import { notifySourceChanged } from "../../shared/lib/sourceEvents";
import { registerOverlayBack } from "../../shared/lib/back";
import {
  filterOrganizedSources, organizationEntry, sourceDisplayName,
} from "./sourceOrganization";
import { readSourceChecks, sourceCheckFor, type SourceCheckSnapshot } from "./useSourceChecks";

function luSourceHue(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 360;
  return hash;
}

/**
 * LU 左侧液态玻璃源切换抽屉（替代原 SourceQuickSwitcher 的底部 Sheet / 居中 Modal）。
 * 复用同一套 api.sourceState / sourceActivate / 组织分组 / 健康检测缓存。
 * 桌面与移动端统一从左侧滑出；切换中保持侧栏可见，仅做按钮态反馈。
 */
export default function LuSourceSidebar({ open, onClose, onManage }: {
  open: boolean;
  onClose: () => void;
  onManage: () => void;
}) {
  const { sourceState } = useSourceState();
  const toast = useToast();
  const organization = useSourceOrganization();
  const providerSnapshot = sourceState === "unsupported" ? null : sourceState;
  const providerRef = useRef(providerSnapshot);
  providerRef.current = providerSnapshot;
  const [fallback, setFallback] = useState<SourceStateSnapshot | null>(null);
  const state = providerSnapshot ?? fallback;
  const [rendered, setRendered] = useState(open);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [busyId, setBusyId] = useState("");
  const [checks, setChecks] = useState<ReadonlyMap<string, SourceCheckSnapshot>>(() => new Map());
  const openRef = useRef(open);
  openRef.current = open;
  const activationRef = useRef(false);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    if (open) {
      setRendered(true);
      return undefined;
    }
    setQuery("");
    setGroupFilter("all");
    setBusyId("");
    setError("");
    const timer = window.setTimeout(() => setRendered(false), 320);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try { setChecks(readSourceChecks()); } catch { /* 忽略损坏的检测缓存 */ }
    api.sourceState().then((next) => {
      if (!openRef.current || loadSeqRef.current !== seq || providerRef.current) return;
      setFallback(next);
      setError("");
    }).catch((e) => {
      if (!openRef.current || loadSeqRef.current !== seq) return;
      setError(e instanceof Error ? e.message : String(e || tr("common.loadFailed")));
    }).finally(() => {
      if (openRef.current && loadSeqRef.current === seq) setLoading(false);
    });
    const refreshChecks = () => {
      try { setChecks(readSourceChecks()); } catch { /* ignore */ }
    };
    window.addEventListener("hg:source-checks-updated", refreshChecks);
    window.addEventListener("storage", refreshChecks);
    return () => {
      window.removeEventListener("hg:source-checks-updated", refreshChecks);
      window.removeEventListener("storage", refreshChecks);
      loadSeqRef.current += 1;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    return registerOverlayBack(() => { onClose(); return true; });
  }, [open, onClose]);

  const installed = state?.sources ?? [];
  const showDiscovery = installed.length > 6;
  const activeGroupFilter = showDiscovery && groupFilter !== "all"
    && organization.groups.some((group) => group.id === groupFilter)
    ? groupFilter
    : "all";
  const effectiveQuery = showDiscovery ? query : "";
  const groupNames = useMemo(
    () => new Map(organization.groups.map((group) => [group.id, group.name])),
    [organization.groups],
  );
  const orderedSources = useMemo(
    () => filterOrganizedSources(installed, organization, activeGroupFilter, effectiveQuery),
    [installed, organization, activeGroupFilter, effectiveQuery],
  );

  const close = useCallback(() => {
    if (activationRef.current) return;
    onClose();
  }, [onClose]);

  const selectSource = useCallback(async (id: string, name: string, active: boolean) => {
    if (activationRef.current) return;
    if (active) {
      onClose();
      return;
    }
    activationRef.current = true;
    setBusyId(id);
    setError("");
    const started = performance.now();
    let outcome = "error";
    try {
      const next = await api.sourceActivate(id);
      notifySourceChanged(next);
      toast(tr("settings.enabled", name), "ok");
      onClose();
      outcome = "ok";
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e || tr("common.failed")));
    } finally {
      activationRef.current = false;
      setBusyId("");
      tracePlayback("source.switch", { outcome, elapsed_ms: Math.round(performance.now() - started) });
    }
  }, [onClose, toast]);

  if (!rendered) return null;

  return (
    <div className={`lu-sidebar-layer ${open ? "is-open" : ""}`} role="presentation">
      <div className="lu-sidebar-scrim" onClick={close} aria-hidden="true" />
      <aside
        className="lu-sidebar-panel lu-glass-strong"
        role="dialog"
        aria-modal="true"
        aria-label={tr("common.switchSource")}
        data-lu-source-sidebar=""
      >
        <div className="lu-sb-head">
          <div className="min-w-0">
            <div className="lu-sb-title flex items-center gap-2">
              <ILayers size={18} strokeWidth={1.9} />
              <span className="truncate">{tr("common.switchSource")}</span>
            </div>
            <div className="lu-sb-sub">
              {state ? `${installed.length} · ${tr("nav.sources")}` : tr("network.loading")}
            </div>
          </div>
          <button type="button" className="lu-sb-close" aria-label={tr("common.close")} onClick={close}>
            <IClose size={17} strokeWidth={1.9} />
          </button>
        </div>

        {showDiscovery && (
          <div className="lu-sb-search">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("settings.searchSources")}
              aria-label={tr("settings.searchSources")}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
        )}

        {showDiscovery && organization.groups.length > 0 && (
          <div className="lu-sb-groups" role="group" aria-label={tr("settings.filterByGroup")}>
            <button
              type="button"
              className={`lu-sb-group ${activeGroupFilter === "all" ? "is-on" : ""}`}
              aria-pressed={activeGroupFilter === "all"}
              onClick={() => setGroupFilter("all")}
            >{tr("common.all")}</button>
            {organization.groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className={`lu-sb-group ${activeGroupFilter === group.id ? "is-on" : ""}`}
                aria-pressed={activeGroupFilter === group.id}
                onClick={() => setGroupFilter(group.id)}
              >{group.name}</button>
            ))}
          </div>
        )}

        {error && (
          <div role="alert" className="lu-sb-empty" style={{ color: "var(--p-danger, #ff5c5c)" }}>{error}</div>
        )}

        {!state && loading ? (
          <div className="lu-sb-empty">{tr("network.loading")}</div>
        ) : installed.length === 0 ? (
          <div className="lu-sb-empty">{tr("common.noSourcesYet")}</div>
        ) : orderedSources.length === 0 ? (
          <div className="lu-sb-empty">{tr("settings.noMatchingSourcesFound")}</div>
        ) : (
          <div className="lu-sb-list" role="listbox" aria-label={tr("common.switchSource")}>
            {orderedSources.map((src) => {
              const entry = organizationEntry(organization, src.id);
              const displayName = sourceDisplayName(src, organization);
              const groupName = entry.groupId ? groupNames.get(entry.groupId) : undefined;
              const check = sourceCheckFor(checks, src);
              const switching = busyId === src.id;
              const hue = luSourceHue(src.id);
              const healthLabel = check
                ? check.result === "passed"
                  ? tr("settings.checkPassed")
                  : check.result === "unreachable"
                    ? tr("settings.couldNotConnectThisTime")
                    : tr("settings.checkDidNotPass")
                : "";
              return (
                <button
                  key={src.id}
                  type="button"
                  role="option"
                  aria-selected={src.active}
                  className={`lu-src ${src.active ? "is-active" : ""}`}
                  disabled={!!busyId}
                  data-source-switch-id={src.id}
                  onClick={() => void selectSource(src.id, displayName, src.active)}
                >
                  <span
                    className="lu-src-badge"
                    aria-hidden="true"
                    style={{ background: `linear-gradient(150deg, hsl(${hue} 70% 58%), hsl(${hue} 64% 38%))` }}
                  >{displayName.slice(0, 1).toUpperCase()}</span>
                  <span className="lu-src-main">
                    <span className="lu-src-name">
                      {check && <span className="lu-health" data-r={check.result} title={healthLabel} aria-hidden="true" />}
                      <span>{displayName}</span>
                      <span className="lu-src-ver">v{src.version}</span>
                    </span>
                    <span className="lu-src-meta">
                      {groupName && <span className="lu-src-tag">{groupName}</span>}
                      {entry.note && <span>{entry.note}</span>}
                      {!groupName && !entry.note && <span>{installed.length} · {tr("nav.sources")}</span>}
                    </span>
                  </span>
                  {switching ? (
                    <span className="lu-src-state">{tr("settings.switching")}</span>
                  ) : src.active ? (
                    <span className="lu-src-state"><ICheck size={14} aria-hidden="true" />{tr("common.active")}</span>
                  ) : (
                    <IChevR size={15} className="text-mut" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="lu-sb-foot">
          <Button
            type="button"
            variant="secondary"
            disabled={!!busyId}
            onClick={() => { if (!activationRef.current) { onClose(); onManage(); } }}
            className="!h-11 min-h-11 w-full !rounded-2xl text-[13px] font-medium inline-flex items-center justify-center gap-1.5"
          >
            <ILink size={15} aria-hidden="true" />
            <span>{tr("common.manageSources")}</span>
          </Button>
        </div>
      </aside>
    </div>
  );
}
