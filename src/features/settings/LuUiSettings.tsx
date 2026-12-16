import { tr } from "../../shared/i18n";
import {
  LU_UI_ALPHA_MAX, LU_UI_ALPHA_MIN, luWriteUiPrefs, useLuUiPrefs,
} from "../../shared/model/luUiPrefs";
import { IPalette, ISpark } from "../../shared/ui/icons";
import { Toggle } from "../../shared/ui/ui";

/**
 * LU 首页界面设置：按钮透明度滑杆（30%–100%）+ 液态玻璃开关。
 * 透明度作用于首页 HUD / 右侧操作列 / 底部信息与进度条 / 悬浮 Dock / 底栏。
 */
export default function LuUiSettings() {
  const prefs = useLuUiPrefs();
  const pct = Math.round(prefs.buttonOpacity * 100);
  const minPct = Math.round(LU_UI_ALPHA_MIN * 100);
  const maxPct = Math.round(LU_UI_ALPHA_MAX * 100);
  return (
    <div className="lu-ui-settings">
      <div className="ios-settings-row lu-alpha-setting">
        <span className="ios-setting-icon" aria-hidden="true"><IPalette size={16} /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] text-on">{tr("settings.luButtonOpacity")}</div>
          <div className="text-[12px] text-mut">{tr("settings.luButtonOpacityDesc")}</div>
          <div className="lu-alpha-row mt-2.5">
            <input
              type="range"
              min={minPct}
              max={maxPct}
              step={1}
              value={Math.max(minPct, Math.min(maxPct, pct))}
              aria-label={tr("settings.luButtonOpacity")}
              aria-valuetext={`${pct}%`}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next)) luWriteUiPrefs({ buttonOpacity: next / 100 });
              }}
            />
            <span className="lu-alpha-value">{pct}%</span>
          </div>
        </div>
      </div>
      <div className="ios-settings-row">
        <span className="ios-setting-icon" aria-hidden="true"><ISpark size={16} /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] text-on">{tr("settings.luGlassSurface")}</div>
          <div className="text-[12px] text-mut">{tr("settings.luGlassSurfaceDesc")}</div>
        </div>
        <Toggle
          desktop
          on={prefs.glassEnabled}
          onChange={(value) => { luWriteUiPrefs({ glassEnabled: value }); }}
          label={tr("settings.luGlassSurface")}
        />
      </div>
    </div>
  );
}
