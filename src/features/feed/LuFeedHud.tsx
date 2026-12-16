import { useCallback, useState } from "react";
import { Button } from "../../shared/ui/ios/controls";
import { Sheet } from "../../shared/ui/ios/overlays";
import { IGlobe, ISidebar, IVertSwap } from "../../shared/ui/icons";
import { usePreferences, useSourceState, useToast } from "../../shared/model/store";
import { openLinePicker, openSourceSwitcher } from "../../shared/model/quickOverlays";
import { QuickLineMenuContent, useQuickLines } from "../playback/LandscapeGestureHud";
import { tr } from "../../shared/i18n";

/**
 * 抖音式首页 HUD：
 *   左：侧栏入口（打开液态玻璃源侧栏）+ 当前源标签
 *   右：上下滑手势模式（切集 / 刷视频）+ 线路按钮（点开延迟检测与切换抽屉）
 * 只在移动端首页（非全屏、非 clean、未锁定）显示，随 idle 状态淡出。
 */
export default function LuFeedHud({
  active,
  idle,
  mode,
  onLineSwitched,
}: {
  active: boolean;
  idle: boolean;
  mode: "home" | "context";
  onLineSwitched?: () => void;
}) {
  const { capabilities, activeSource, lineEpoch } = useSourceState();
  const { swipeEp, setSwipeEp } = usePreferences();
  const toast = useToast();
  const [lineOpen, setLineOpen] = useState(false);
  const sourceRev = activeSource
    ? `${activeSource.id}@${activeSource.version}@${activeSource.installedAt}`
    : "";

  const quickLines = useQuickLines({
    enabled: active && mode === "home",
    capabilitiesLines: capabilities.lines,
    sourceRev,
    lineEpoch,
    onSwitched: onLineSwitched,
    toast,
  });

  const toggleSwipeMode = useCallback(() => {
    const next = !swipeEp;
    setSwipeEp(next);
    toast(
      next ? tr("feed.verticalSwipeForEpisodesOn") : tr("feed.verticalSwipeForEpisodesOff"),
      "info",
      "playback-hint",
    );
  }, [swipeEp, setSwipeEp, toast]);

  const openSidebar = useCallback(() => {
    openSourceSwitcher();
  }, []);

  const openLines = useCallback(() => {
    if (!capabilities.lines) return;
    setLineOpen(true);
    quickLines.loadOnOpen();
  }, [capabilities.lines, quickLines]);

  if (mode !== "home") return null;

  const activeProbe = quickLines.activeUrl ? quickLines.probes[quickLines.activeUrl] : undefined;
  const latencyTone = !activeProbe
    ? undefined
    : !activeProbe.ok
      ? "bad"
      : activeProbe.ms <= 260
        ? "ok"
        : "warn";
  const latencyText = quickLines.probing && !activeProbe
    ? "…"
    : activeProbe && activeProbe.ok
      ? `${activeProbe.ms}ms`
      : activeProbe && !activeProbe.ok
        ? tr("common.failed")
        : "";

  return (
    <>
      <div
        className="lu-feed-hud mobile-idle-chrome"
        data-lu-feed-hud=""
        style={{ top: "calc(var(--sat, 0px) + 8px)" }}
        inert={idle || undefined}
      >
        <div className="lu-hud-side">
          <button
            type="button"
            className="lu-hud-btn is-icon lu-over-video pressable"
            aria-label={tr("common.switchSource")}
            title={tr("common.switchSource")}
            onClick={openSidebar}
          >
            <ISidebar size={19} strokeWidth={1.9} />
          </button>
          {activeSource && (
            <button
              type="button"
              className="lu-hud-src lu-over-video pressable"
              aria-label={tr("source.switchSourceCurrent", activeSource.name)}
              title={activeSource.name}
              onClick={openSidebar}
            >
              <span className="lu-hud-dot" aria-hidden="true" />
              <span>{activeSource.name}</span>
            </button>
          )}
        </div>
        <div className="lu-hud-tools">
          <button
            type="button"
            className={`lu-hud-btn lu-over-video ${swipeEp ? "is-on" : ""}`}
            aria-pressed={swipeEp}
            aria-label={swipeEp ? tr("feed.luSwipeEpMode") : tr("feed.luSwipeFeedMode")}
            title={swipeEp ? tr("feed.luSwipeEpMode") : tr("feed.luSwipeFeedMode")}
            onClick={toggleSwipeMode}
          >
            <IVertSwap size={15} strokeWidth={2.1} />
            <span>{swipeEp ? tr("feed.luSwipeEpMode") : tr("feed.luSwipeFeedMode")}</span>
          </button>
          {capabilities.lines && (
            <button
              type="button"
              className={`lu-hud-btn lu-over-video ${lineOpen ? "is-on" : ""}`}
              aria-haspopup="dialog"
              aria-expanded={lineOpen}
              aria-label={tr("common.switchLine")}
              title={tr("common.switchLine")}
              onClick={openLines}
            >
              <IGlobe size={16} strokeWidth={1.9} />
              <span>{latencyText || tr("network.line")}</span>
              {latencyText && latencyTone && (
                <span className="lu-hud-latency" data-tone={latencyTone} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {capabilities.lines && (
        <Sheet
          open={lineOpen}
          onClose={() => setLineOpen(false)}
          label={tr("common.switchLine")}
          z="playback-settings-overlay feed-panel-overlay"
        >
          <div className="lu-line-sheet">
            <QuickLineMenuContent
              lines={quickLines}
              onClose={() => setLineOpen(false)}
              onOpenFullPicker={() => { setLineOpen(false); openLinePicker(); }}
            />
          </div>
        </Sheet>
      )}
    </>
  );
}
