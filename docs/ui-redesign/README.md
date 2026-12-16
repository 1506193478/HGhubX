# HGhubX UI 重构方案：抖音式 Feed × 侧边栏源切换 × 液态玻璃

分析对象：`zxsos/HGhubX`（main 分支，package.json `hghubx@3.8.2`，Tauri 2 + React 19 + TypeScript 5.9 + Vite 7 + Tailwind 4 + hls.js）
分析方式：远程读取核心源码与子系统文档（`src/app/App.tsx`、`src/app/shell/DesktopChrome.tsx`、`src/features/feed/{Home,Feed,FeedItemChrome,FeedPlayerShellChrome}.tsx`、`src/features/feed/useFeedViewport.ts`、`src/features/settings/SourceQuickSwitcher.tsx`、`src/shared/ui/ActiveSourcePill.tsx`、`src/styles/ios.css`、`src/index.css`、`docs/subsystems/{feed-and-detail,ui-components}.md`、`AGENTS.md`）。仓库压缩包因网络限速未能完整拉取，以下行号/路径均来自已下载的源文件；未读取的模块标「未验证」。

配套可点击原型：`HGhubX_glass_prototype.html`（单文件，离线可开，手机/桌面双形态 + 液态玻璃参数面板）。

---

## 1. 现状分析

### 1.1 技术栈与目录

| 层 | 事实 | 对本方案的影响 |
|---|---|---|
| 壳 | Tauri 2（Windows WebView2 / macOS WKWebView / Android WebView / Linux WebKitGTK），另有独立 TV 版 `src/tv/` | 液态玻璃必须按 WebView 能力分级：Chromium 系可上 SVG 位移折射，WebKit 系降级到 blur + 高光边 |
| 前端 | React 19 + TS + Vite 7 + Tailwind 4（`@theme inline` 映射语义色）+ 原生 CSS（`src/styles/ios.css` 98KB、`src/index.css` 58KB） | 玻璃 token 应作为独立 CSS 变量层注入，不能继续往 `ios.css` 堆规则 |
| 首页 | `features/feed/Home.tsx`（23KB，随机页池 + pin 标签并发拉取）→ 懒加载 `Feed.tsx` → `FeedItemChrome.tsx` | 首页数据/缓存契约稳定，重构只动视图与交互壳 |
| 源切换 | `SourceQuickSwitcher.tsx`（19KB，`Sheet`/`Modal` 双形态）+ `ActiveSourcePill.tsx` + `quickOverlays.ts` | 列表项、分组筛选、健康点、激活逻辑齐全，可直接抽成侧栏内联组件 |
| 桌面壳 | `DesktopChrome.tsx` 已有 224px 侧栏 `DesktopRail`，顶部就是 `ActiveSourcePill variant="sidebar"`，但点击打开的是 Modal | 桌面端是「换入口形态」，移动端是「补一个侧栏」 |
| 布局 | `MainTabs` 以 `activeSource` 的 `id@version@installedAt` 作 `sourceScope` 强制重挂 Home/Search/Category/Profile | 切源必须保留外壳、只做舞台内过渡，避免黑屏 Loader |

### 1.2 首页/Feed 的现有交互（`FeedItemChrome.tsx` 实测）

- 已经是「一屏一条 + 竖向切页」的骨架：`Feed.tsx` 负责索引锚定、预取、切集；`useFeedViewport.ts` 负责滚动/滑切，移动端是自定义手势（`useFeedTouchGestures`），桌面端是原生 `snap-y` + 滚轮拦截。
- 操作栏是**两套重复实现**：
  - 移动：`.mobile-video-action-rail`（L228-248）只有 点赞/收藏/评论/更多，定位 `bottom = 底栏 inset + 108px + --mobile-action-rail-clearance`（魔法数）。
  - 桌面：`.desktop-social`（L252-289）是 上一条/下一条 + 点赞/评论/收藏/选集；底部信息在 `.desktop-video-meta`。
- 缺项（对比抖音语义）：无作者头像 + 关注按钮、无分享、无音乐/唱片态、无合集/追剧入口、无顶部「推荐/关注」分段；移动端为了给源胶囊让位，顶部右 padding 留了 164px（`FeedItemChrome` L184）。
- 进度条、双击暂停、长按倍速（`mobileHold.ts`）、滑切、选集/评论面板均已有工程实现，可直接复用，不必重写播放器。

### 1.3 源切换现状

- 入口分散且不一致：
  1. 移动端首页正常态**没有可见入口**，只能长按底部 Tab 的首页项（`TabBar` 的 `onOpenSourceSwitcher`）或 `Ctrl/Cmd+Shift+S`，可发现性差；
  2. 首页空态/错误态右上角悬浮 `ActiveSourcePill`（`Home.tsx` L485-515）；
  3. `AppBody` 的 `showMobileSourceStrip`（`App.tsx`）只在源没有 `home` 能力时显示胶囊条；
  4. 分类/我的头部各有 `ios-category-source-pill` / `ios-profile-source-pill`；
  5. 桌面侧栏顶部是胶囊按钮，点击弹出 `Modal` 列表。
- 切换结果：`SourceQuickSwitcher.selectSource` → `api.sourceActivate(id)` → `notifySourceChanged(next)` → `onClose()`；`sourceScope` 变化后 Home/Search/Category/Profile 以新 key 重挂，整页回到黑底 Loader。
- 分组/搜索/健康检测（`useSourceChecks`）/站点访问快捷入口（`IShield`）已具备，方案直接复用。

### 1.4 液态玻璃基线（来自 `lu_extract_usage_guide.md` + `liquid_glass_widgets 1.22.0` 源码）

- CapyPlayer 业务参数：`thickness 24 / blur 10(frost on)·5(off) / frost 14·0 / frostOpacity 0.82 / frostClamp 0.44 / frostWeight 2.0 / chromaticAberration 0.01 / refractiveIndex 1.24 / lensModel paraxial`。
- `GlassThemeData.ios27()` 暗色：`glassColor #1FFFFFFF`（12% 白）、`saturation 1.4`、`blurWeight 2.5`、`frostOpacity 0.85`、`rimLight 1.15`、`rimShade 1`、`bodyShade 0.28`、`thickness 32`、`refractiveIndex 1.24`、`lightAngle -π/2`。
- `frostedCarousel`：当前页图作毛玻璃背景，`ProgressiveBlur(maxSigma: 18, falloff: 1.2)`。
- 交互组件：`GlassTabBar.bottom`（拖动指示器 + 果冻回弹）、`GlassContainer.card`、`GlassSwitch`、`AdaptiveGlass`。
- 三个持久化键：`liquid_glass_enabled`、`frostEnabled`、`frostedCarousel`（SharedPreferences；HGhubX 侧要按 `hghubx_*` 规则落盘）。

---

## 2. 可优化点（按优先级）

### P0（必须改，否则目标形态站不住）

1. **两套操作栏合并**：`FeedItemChrome` 移动/桌面各写一遍按钮，状态与隐藏规则（`hiddenPlaybackButtons`、能力位）重复判定；新增头像/关注/分享/合集要改两处。→ 抽 `FeedActionRail` 数据驱动组件。
2. **源切换入口统一为侧边栏**：删掉首页/空态/分类/我的的胶囊入口，移动端补左侧抽屉（左缘右滑 + 顶栏汉堡 + 长按首页 Tab 三路触发），桌面把 `DesktopRail` 的胶囊 → Modal 改为内联源列表。
3. **切源不再全量黑屏**：侧栏内联切换时保留壳与侧栏，`Home/Feed` 舞台内做「旧画面模糊降亮 → 新源首条 ready 淡入」过渡；仅在首帧未就绪时显示玻璃骨架，避免 `sourceScope` 重挂带来的黑底 Loader 闪烁。
4. **玻璃作用面必须克制**：仓库已有结论（`ios.css` 注释 L153：视频之上的 `feed-panel-overlay`/`playback-settings-overlay`/播放器弹层全部禁用 `backdrop-filter`，避免实时视频回读）。→ 玻璃只用在「侧栏 / 顶栏胶囊 / 底栏 Dock / 评论与选集抽屉 / 更多玻璃面板」，操作列图标不加 backdrop-filter；同时给 `@supports not (backdrop-filter)` 与 `prefers-reduced-transparency` 实色降级。

### P1（体验与工程债）

5. **魔法数与 inline style 清理**：操作列、顶部工具栏、进度条大量 inline style（`FeedItemChrome` L184、229、347、380-413）。→ 收进 `feed.css`/CSS 变量，安全区统一 `--sat/--sab/--sal/--sar`。
6. **顶栏减负**：首页顶部当前要同时容纳米胶囊、清晰度徽标、静音、锁屏、更多，空间局促。→ 抖音式改为「左上入口（侧栏）+ 中间 推荐/关注 分段 + 右上搜索/更多」，清晰度/静音/锁屏收进右上更多面板，长按/双击/滑切保留。
7. **移动端/桌面端滚动模型分裂**：移动自定义手势、桌面原生 scroll-snap，导致历史 bug（#361 等）反复。→ 二期把桌面纳入 `useFeedViewport` 同一状态机（保留滚轮步进）。
8. **首页刷新与随机页池**（`Home.tsx` / `homeRandom.ts`）：刷新直接整体替换 `items`、重挂 `Feed`（`key={refreshCycle}`），切源/刷新后位置回到首条无过渡。→ 用 `startTransition` + 舞台级交叉淡入，保留「重试/恢复」作用域逻辑不动。
9. **体积与耦合**：`App.tsx` 99KB、`store.tsx` 70KB、`SourceManager.tsx` 71KB。→ 本次只新增独立模块，不继续往这三处塞逻辑；`SourceSidebar` 抽 `useSourceSwitcherModel` 复用到 `SourceQuickSwitcher`（保留给快捷键/桌面弹窗路径），避免两份源列表状态。

### P2（后续）

10. 玻璃组件与主题联动：浅色模式/对比度模式单独校色（`--lg-tint` 改亮、rim 降强度）。
11. `GlassTabBar` 式果冻指示器：可复用到底部 Dock 与 推荐/关注 分段（原型已按 `IndicatorJelly` 手感实现）。
12. 资源：海报图（`coverFit.ts` 已做横竖图判定）可复用为「氛围背景」（取当前条封面的模糊放大版，对应 `frostedCarousel` 的「页面图作毛玻璃背景」）。

---

## 3. 目标设计

### 3.1 信息架构

| 区域 | 手机端 | 桌面端 |
|---|---|---|
| 顶栏 | 左：菜单（开侧栏，含当前源徽标点）；中：推荐/关注 玻璃分段；右：搜索 | 同手机（舞台内顶栏）；窗口标题栏保留 |
| 左侧栏 | 玻璃抽屉（宽 86%），首屏 = 源列表，其次导航 + 设置 | 常驻 260-272px 玻璃侧栏，源列表直接可见，可折叠到 76px（只留图标+源首字） |
| 首页 Feed | 全屏竖屏，上下滑切条，右侧操作列，左下信息 + 玻璃剧集胶囊，底部细进度条，最底悬浮玻璃 Dock | 9:16 舞台居中，两侧当前剧集配色氛围背景（可开 frostedCarousel 毛玻璃），操作列贴舞台右侧，信息在舞台左下 |
| 二级面板 | 评论/选集/更多 = 底部玻璃 Sheet；源切换 = 侧栏（不再弹 Sheet） | 评论/选集 = 右侧玻璃抽屉（保留现有 `desktop-dock-panel` 位置）或舞台上覆盖玻璃面板 |

### 3.2 抖音式首页 Feed 规范

- **切条**：上滑/下滑/滚轮/键盘 ↑↓/右侧上下箭头。移动端跟手位移 + 速度阈值沿用现有 `useFeedTouchGestures`（`>56px` 常规、`>=28px 且 >=0.35px/ms` 快划）；松手回弹 320ms `cubic-bezier(.22,1,.36,1)`。
- **单击**：暂停/继续（250ms 判定窗口，避免误触双击）。
- **双击**：点赞 + 中心/落点飘心（8 颗心，随机横向漂移，1.2s 淡出）；`prefers-reduced-motion` 下只保留缩放不飘。
- **长按**：2.0x 倍速浮层胶囊，松手恢复；沿用 `mobileHold.ts` 的长按状态。
- **右侧操作列（从上到下）**：头像（44px + 18px 关注徽标）→ 点赞（心）→ 评论 → 收藏（星）→ 分享 → 更多（音量/清晰度/锁定/播放设置）。计数 `tabular-nums`，点赞红 `--p-like`，收藏金 `--p-star`。
- **底部信息**：`@作者` + 关注按钮 → 标题（2 行 clamp）→ 剧集入口胶囊「第 N 集 · 共 M 集」→ 标签横向滚动 → 合集入口「看全集 >」。底部渐变压暗护读（`linear-gradient(transparent, rgba(0,0,0,.72))`），不依赖毛玻璃。
- **进度条**：贴底 2px，点击/拖动沿用 `[data-seek-bar]`；拖动时 6px + 高亮。
- **切集 vs 切条**：多集条目在操作列「选集」与信息区剧集胶囊进入选集；上下滑默认切下一条视频（与抖音一致），剧内连播仍由播放器自动续集负责——不再保留「上下滑切集」开关作为默认路径（旧设置项保留但默认关闭，归入更多面板）。
- **切源过渡**：旧条画面 `filter: blur(14px) brightness(.55) scale(1.04)` 120ms → 新源首条 `url` 就绪后 260ms 淡入；期间操作列禁用并可点，顶栏源徽标显示旋转进度环。

### 3.3 侧边栏源切换规范

结构（自上而下）：
1. 品牌行：Logo + `HGhubX` + 版本；右侧折叠/关闭。
2. 当前源卡（玻璃内嵌）：状态点 + 源名 + `vX.Y.Z` + 延迟/检测结果 + 「使用中」。
3. 搜索框（仅在源数量 > 6 或桌面常驻时显示，复用 `LocalSearchInput` 样式与 `settings.searchSources` 键）。
4. 分组胶囊：全部 / 各分组（`organization.groups`）。
5. 源列表：`role="radiogroup"`；行 = 健康点（`useSourceChecks`）+ 别名/原名 + 版本 + 分组标签 + 右端「使用中 ✓ / 延迟 ms / 切换中…」。键盘 ↑↓ Home End 沿用 `SourceQuickSwitcher.onRadioGroupKeyDown`。
6. 底部：管理视频源（打开 SourceManager）+ 设置入口 + 原型里加的液态玻璃/毛玻璃即时开关（正式版放设置页「外观」）。
7. 导航区（手机抽屉里在源列表下方；桌面在源列表上方或左侧图标条）：首页 / 分类 / 排行榜 / 我的。

行为：
- 点击非同源 → 行内 loading → `api.sourceActivate(id)` → `notifySourceChanged` → 关闭抽屉 → 舞台内过渡 → toast「已切换到 xx」；失败保持侧栏打开、行内错误文字 + 重试（不弹全局错误）。
- 点击当前源 → 仅关闭侧栏。
- 触发：手机 = 顶栏汉堡 / 左缘 24px 内右滑 / 长按底部首页 Tab；桌面 = 侧栏常驻 / `Ctrl·Cmd+Shift+S` 聚焦侧栏源搜索；返回键优先级：关闭抽屉 > 关面板 > 退出全屏 > 返回栈（接在 `backRef` 现有链路最前）。
- 无障碍：`<aside aria-label="视频源">`（手机抽屉 `role="dialog" aria-modal="true"`），打开时焦点进入当前源行，关闭归还触发按钮；`aria-checked`/`aria-busy`；每行最小 48px 高；`prefers-reduced-transparency` 下不透明。
- i18n 新增键（同步 `i18n/packs/zh-CN.json`、`zh-TW.json`、`en.json`）：`source.sidebar.title`、`source.sidebar.current`、`source.sidebar.switching`、`source.sidebar.pinHint`、`feed.tabs.forYou`、`feed.tabs.following`、`feed.action.share`、`feed.action.collection`、`feed.action.episodesCurrent`。

### 3.4 液态玻璃设计系统（Flutter → Web 转译）

**参数映射表**

| Flutter 源参数 | 值 | Web 变量 | Web 实现 |
|---|---|---|---|
| `thickness` | 24 | `--lg-thickness: 24px` | 折射边带宽度（rim 渐变宽度 = thickness/2） |
| `blur` | 10 / 5 | `--lg-blur: 10px`（frost on）/ `5px`（off） | `backdrop-filter: blur(var(--lg-blur))` |
| `frost` | 14 / 0 | `--lg-frost: 14` | 霜面层（`::after` 细噪点 + 白雾叠加）不透明度系数 = frost/40 |
| `frostOpacity` | 0.82 | `--lg-frost-opacity: .82` | `::after` `opacity: calc(var(--lg-frost)/14 * var(--lg-frost-opacity) * .22)` |
| `frostClamp` | 0.44 | `--lg-clamp: .44` | 霜面上限（`color-mix` 里作为最大混合比例） |
| `frostWeight` | 2.0 | `--lg-weight: 2` | 顶部 specular 线宽/亮度权重 |
| `chromaticAberration` | 0.01 | `--lg-chroma: .01` | 玻璃边缘 1px 色散：`box-shadow` 红/蓝 1px 内偏移（仅 `quality=ultra`） |
| `refractiveIndex` | 1.24 | `--lg-ior: 1.24` | 位移缩放 = `(ior-1)*14px ≈ 3.4px`，用于边缘折射层 |
| `lensModel: paraxial` | — | `data-lens="paraxial"` | 边缘法线近似：四边线性位移（CSS 遮罩/渐变模拟），中心不位移 |
| `glassColor` ios27 dark | `#1FFFFFFF` | `--lg-tint: rgb(255 255 255 / .12)` | 玻璃基底色 |
| `saturation` | 1.4 | `--lg-saturate: 1.4` | `backdrop-filter: saturate()` |
| `rimLight / rimShade / bodyShade` | 1.15 / 1 / .28 | `--lg-rim`, `--lg-body-shade` | `inset 0 1px 0 rgb(255 255 255 / .36)`, `inset 0 0 0 1px rgb(255 255 255 / .14)`, 底缘暗带 |
| `ProgressiveBlur(maxSigma 18, falloff 1.2)` | — | `<ProgressiveBlur maxSigma={18} falloff={1.2} />` | 3 层叠加：`backdrop-filter: blur(6/12/18px)` + `mask-image: linear-gradient(...)` 逐层收窄 |

**三层质量档（`quality` 属性）**

| 档位 | 实现 | 适用 |
|---|---|---|
| `ultra` | blur + saturate + tint + rim + specular + 边缘 SVG `feDisplacementMap` 折射层（Chromium 用 `backdrop-filter: url(#lg-lens)` + `blur()`，失败自动回落 `standard`） | Windows WebView2 / Android WebView |
| `standard`（默认） | `backdrop-filter: blur() saturate()` + tint + rim 内高光 + 45° specular 扫光（`::before` 线性渐变 + `mix-blend-mode: screen`） | 全平台，原型即此档 |
| `minimal` | 仅 `blur(8px)` + 15% 冷色调底，无高光 | iOS WKWebView 老设备 / `prefers-reduced-transparency` / 低端机 |

**性能红线**

- 单屏同时存在的 `backdrop-filter` 表面 ≤ 3（顶栏、底栏/操作列底座、一个打开的抽屉）；抽屉关闭即 `display:none`。
- 操作列图标自身不加 blur；只有头像、剧集胶囊、分段底板、Dock、水印/徽标可用玻璃。
- 不使用 `transition: backdrop-filter`；质量切换用 `data-lg-quality` 属性一次性切类。
- `@media (prefers-reduced-transparency: reduce)` 与 `html[data-lg="off"]` 全部退化为实色 `--p-s2` + 1px 边框。
- 动画只动 `transform/opacity`；指示器 360ms `cubic-bezier(.34,1.4,.5,1)` 果冻回弹。

**组件 API（新增，按 LU 命名规范加 `lu` 词根）**

```tsx
// src/shared/ui/glass/GlassSurface.tsx
type LuGlassTone = "chrome" | "panel" | "pill" | "inset";
type LuGlassQuality = "auto" | "ultra" | "standard" | "minimal";
export function LuGlassSurface(props: {
  as?: ElementType; tone?: LuGlassTone; quality?: LuGlassQuality;
  frosted?: boolean; interactive?: boolean; className?: string; children?: ReactNode;
}): JSX.Element;

// src/shared/ui/glass/ProgressiveBlur.tsx
export function LuProgressiveBlur(props: { edge: "top" | "bottom"; maxSigma?: number; falloff?: number }): JSX.Element;

// src/features/settings/SourceSidebar.tsx
export function SourceSidebar(props: {
  open: boolean; mode: "drawer" | "rail"; collapsed?: boolean;
  onClose: () => void; onManage: () => void; onNavigate?: (tab: Tab) => void;
}): JSX.Element;

// src/features/feed/FeedActionRail.tsx（移动/桌面共用）
export function FeedActionRail(props: {
  variant: "overlay" | "rail"; meta: FeedMeta; liked: boolean; collected: boolean;
  counts: { like: number; comment: number; favorite: number; share: number };
  onLike(): void; onFavorite(): void; onComments(): void; onShare(): void; onEpisodes(): void; onMore(): void;
}): JSX.Element;
```

存储：新增 `hghubx_ui_glass_v1`（`{ enabled, frost, frostedCarousel, quality }`）；首次读取时只读迁移旧键 `liquid_glass_enabled / frostEnabled / frostedCarousel`，迁移成功后按 `hghubx_*` 规则写新键（与仓库现有「先写新键再清旧键」不变量一致，见 `AGENTS.md` 不变量 7）。

---

## 4. 代码改造清单

**新增**
- `src/shared/ui/glass/GlassSurface.tsx`、`ProgressiveBlur.tsx`、`glass.css`、`useLuGlassPrefs.ts`
- `src/features/settings/SourceSidebar.tsx`、`useSourceSwitcherModel.ts`（从 `SourceQuickSwitcher.tsx` 抽 `orderedSources / groupFilter / selectSource / radio 键盘导航 / checks`）
- `src/features/feed/FeedActionRail.tsx`、`FeedTopBar.tsx`、`FeedShareSheet.tsx`（分享：复制链接/局域网投递，复用 `hg:feed-handoff` 事件）
- `src/features/feed/feed-action-rail.css`

**修改**
- `src/app/App.tsx`：移动端挂载 `SourceSidebar mode="drawer"`；删除 `showMobileSourceStrip` 的 `ActiveSourcePill` 条；`TabBar` 首页长按 → 打开侧栏；`backRef` 最前插入「侧栏打开 → 关闭」；切源时 `MainTabs` 传入 `sourceSwitching` 保持 shell 挂载、舞台过渡。
- `src/app/shell/DesktopChrome.tsx` + `src/index.css`：`DesktopRail` 内嵌 `SourceSidebar mode="rail"`，`.win-source-pill` 改为当前源分组标题；折叠态 80px 只留源图标 + 首字。
- `src/features/feed/FeedItemChrome.tsx`：删除 `.mobile-video-action-rail` 与 `.desktop-social` 两段 JSX，替换为 `<FeedActionRail variant="overlay|rail" />`；顶栏改为 `FeedTopBar`；信息区按 3.2 调整；移除右 padding 164px 的胶囊让位。
- `src/features/feed/Home.tsx`：删除 3 处空/错态 `ActiveSourcePill` 悬浮。
- `src/features/category/Category.tsx`、`src/features/account/Profile.tsx`：源胶囊入口改为只读标签或点击打开侧栏（未读文件，需在实现时核对现有 class `ios-category-source-pill`、`ios-profile-source-pill`）。
- `src/features/settings/SourceQuickSwitcher.tsx`：保留给快捷键 `Ctrl/Cmd+Shift+S` 与桌面弹窗路径，内部复用 `useSourceSwitcherModel`；默认入口不再调用它。
- `src/shared/model/quickOverlays.ts`、`store.tsx`：新增 `sourceSidebarOpen` 原子状态（或复用 `quickOverlay === "source"` 并加 `mode` 字段）。
- `src/shared/model/glassPreferences.ts`（新）/`storage.ts`：`hghubx_ui_glass_v1` 键与迁移。
- `i18n/packs/zh-CN.json`、`zh-TW.json`、`en.json`：新增键见 3.3。
- `docs/subsystems/feed-and-detail.md`、`ui-components.md`、`docs/architecture.md`：同步组件与入口路径。

**不改**
- 播放器媒体链路（`src/features/playback/*`、`hlsRecovery.ts`、`Player.tsx`）、Feed 缓存键/作用域（`permissionKey`、`accountScope`、`lineEpoch`）、源激活 IPC 契约、TV 版（`src/tv/`）。

---

## 5. 分阶段实施（一 PR 一目标，遵循 AGENTS.md）

| 阶段 | 内容 | 验证 |
|---|---|---|
| P0-a 玻璃底座 | `LuGlassSurface` / `LuProgressiveBlur` / tokens / 三档质量 / 降级 / 设置存储迁移 | `pnpm build`、`node scripts/check-i18n.mjs`（如有新键） |
| P0-b 源侧栏（移动） | `SourceSidebar` + `useSourceSwitcherModel`；移除首页/空态胶囊；Tab 长按/左缘滑/汉堡触发；`backRef` 接入 | 手动：开关侧栏、切源、返回键、焦点归还；`pnpm test:home-controls`、`pnpm test:smoke` |
| P0-c 源侧栏（桌面） | `DesktopRail` 内联源列表 + 折叠态 | 手动：切源、折叠、快捷键 |
| P0-d 抖音式 Feed | `FeedActionRail` 合并、`FeedTopBar`、信息区/进度条/头像关注/分享/剧集入口 | 手动：双击、单击、长按倍速、滑切、评论/选集面板；`pnpm test:mobile-orientation`、`pnpm test:playback-lock` |
| P1 切源过渡与玻璃铺开 | 切源舞台过渡、Dock/分段果冻指示器、抽屉玻璃化、`frostedCarousel` 氛围背景开关、浅色模式校色 | `pnpm build`、真机/模拟器截图对比 |
| P2 收敛 | 桌面滚动纳入统一手势状态机；清理 inline style 与魔法数 | `pnpm test:smoke`、`make check`（交由 CI） |

---

## 6. 验收标准

- 手机端首页首屏：左上可点开侧栏；侧栏内可直接看到全部视频源、搜索/分组（>6 源）并一键切换；全流程无胶囊入口。
- 切源：点击后在侧栏内完成 loading，成功后抽屉关闭，舞台 300ms 内出现新源首条画面（无全屏黑底 Loader）；失败留在侧栏并给行内错误。
- 抖音式交互：上下滑/滚轮/按钮切条；单击暂停；双击点赞并飘心；长按 2x；评论/选集底部玻璃 Sheet；操作列含头像+关注/赞/评/藏/分享/更多。
- 液态玻璃：`glass off` 与 `frost off` 视觉回落实色；`prefers-reduced-transparency: reduce` 下不透明；单屏 backdrop-filter 层数 ≤ 3。
- 全部新增用户可见文案有 `zh-CN/zh-TW/en` 三份词条且 `pnpm check:i18n` 通过；`FeedItemChrome` 不再含 inline style 定位。
- 未改任何 Tauri command / JSON 形状 / 存储旧键清理顺序。

---

## 7. 风险与回退

- **WebView 玻璃性能**：低端 Android 上 `backdrop-filter` 掉帧 → `useLuGlassPrefs` 启动自检（`navigator.hardwareConcurrency <= 4` 或 `deviceMemory <= 3` → 自动 `minimal`），设置页可手动切回。
- **侧栏常驻占宽**：桌面窄窗（<1100px）沿用现有 `collapsed` 断点折叠到 80px；手机抽屉不挤压播放器。
- **切源过渡竞态**：沿用现有 `sourceScope` 作用域校验与 `lineEpoch`；过渡层只根据 `activeSource.id` 变化触发，旧源异步结果由现有 `isCurrent()` 丢弃。
- **i18n 门禁**：所有新键先入 `zh-CN.json`，同 PR 同步 `zh-TW.json`、`en.json`，避免孤儿键。
- 回退：玻璃与侧栏都是视图层改动，关闭 `hghubx_ui_glass_v1.enabled` 与 `sourceSidebar` 功能开关即可回到实色 + 旧 `SourceQuickSwitcher` 路径。

---

## 8. 原型说明

打开 `HGhubX_glass_prototype.html`（浏览器直接双击）：

- 顶部工具栏：**手机 / 桌面**切换；**液态玻璃 / 毛玻璃 frost / 毛玻璃轮播背景**开关（对应 `liquid_glass_enabled`、`frostEnabled`、`frostedCarousel`）；右侧显示当前光学参数（thickness 24 · blur 10/5 · frost 14 · ρ 1.24 · paraxial）。
- 手机：左上菜单或左缘右滑开侧栏；侧栏内搜索、分组筛选、点击源切换（切源时舞台模糊换源 + toast）；上下滑/滚轮/右侧箭头切视频；单击暂停；双击点赞飘心；右侧头像+关注、赞、评、藏、分享、更多；底部剧集胶囊开选集面板；评论面板可输入发送。
- 桌面：左侧常驻玻璃侧栏直接列源；9:16 舞台居中，两侧为当前剧集配色氛围背景；操作列贴舞台右侧。
- 限制：视频为 CSS/SVG 生成的演示海报与模拟进度，不接真实播放器；未实现关注流、分享后链路、真实清晰度切换（按钮给 toast 反馈）。

---

# 追加：v2 需求（播放器重做 / 按钮透明度 / 切集开关 / 全局风格 / iOS 优先）

对应原型已更新（同一文件 `HGhubX_glass_prototype.html`）。v2 原型新增：紧凑底栏、顶栏「切集 / 刷视频」模式按钮、设置面板（按钮透明度滑杆 + 切集开关 + 玻璃开关）、切集模式下的上下滑/滚轮/自动连播切集、拖动时临时关闭玻璃模糊。可用 `#settings`、`#sidebar`、`#desktop`、`#epmode` 直接打开对应状态。

## 9. 首页播放器重做（先治卡顿）

### 9.1 卡顿根因（按 iOS WKWebView 视角，按影响排序）

1. **玻璃层压在视频上**：`backdrop-filter` 作用于每帧变化的视频/海报背景时，WebKit 必须回读并重算背景模糊；仓库 `ios.css`（L153 注释）已因此禁用视频上的 `feed-panel-overlay` / `playback-settings-overlay` / 播放器弹层玻璃。首页顶栏、操作列、信息胶囊、底栏若继续各自叠玻璃，会合成大量离屏层。原型里的 `.is-gesturing` 关闭模糊就是这条规则的演示。
2. **整块 chrome 重渲染**：`FeedItemChrome.tsx` 把顶栏、进度条、操作列、信息区、暂停/缓冲/错误占位全部放在一个组件里；播放进度、缓冲、点赞、面板状态任一变化都会重算整条 chrome，且移动/桌面两套按钮各写一遍（见第 2 节 P0-1）。
3. **拖动切条时走 React 状态 / 样式重排**：跟手阶段若触发 `setState`、重测 `measureFeedItemTop/StepHeight`、或重写内联 style，会在手势帧里产生 layout/paint。现有 `useFeedViewport` 已部分用 ref+DOM 写，但位置变化→详情→标签门→播放地址→chrome 的 effect 链仍可能在松手后集中触发。
4. **HLS 实例与预取**：`Feed` 对相邻条目做预取；iOS WebView 内若同时存在多个 `hls.js` 实例（MSE + WebKit 媒体管线），内存与解码竞争会直接掉帧。仓库已有 iOS 原生媒体通道（`ios_media_http.rs`、`ios_media_session.*`、`ios_media_http_origin()` 的 capability loopback），WebView 侧不应再叠软解负载。
5. **切源/刷新整页重挂**：`Home.tsx` 的 `<Feed key={refreshCycle}>` 与 `sourceScope` 重挂会让 HLS 实例、海报解码、chrome 全部重建，表现为切源后长时间黑屏 + 卡顿。

### 9.2 重做后的播放器分层

```text
FeedItem (每条)
├─ VideoLayer     仅 <video>（或 iOS 原生媒体 surface）  ← 禁止 backdrop-filter / filter / mix-blend-mode
├─ PosterLayer    静态封面 <img decoding="async" fetchpriority="low">，首帧就绪即隐藏
└─ ChromeLayer    React portal，独立订阅（memo 分片）
   ├─ FeedTopBar      只订阅 源名 / 频道 / 切集模式
   ├─ FeedActionRail  只订阅 点赞/收藏/评论/关注
   ├─ FeedInfo        只订阅 当前条元数据 + 剧集
   └─ FeedProgress    不订阅 React：用 rAF 写 CSS 变量 `--p`，进度条用 transform: scaleX(var(--p))
```

1. **三实例窗口**：只保留当前、上一条、下一条的 `Player`/`VideoLayer`；其余条目只渲染 `PosterLayer`。切条完成 250ms 后对远端实例 `pause() → removeAttribute('src') → load()`（保留组件占位，不卸载整条内容）。`effectiveVideoIds.length > 60` 的滑窗逻辑复用现有 `useFeedViewport` 策略。
2. **手势只碰 transform**：跟手阶段只写 `--drag` 像素 + `translate3d`；松手用一次 320ms `cubic-bezier(.22,1,.36,1)` 过渡完成；手势进行中给根节点加 `is-gesturing`，临时移除顶栏/操作列/底栏的 `backdrop-filter`（CSS 一条规则，不改 React 树）；结束时移除类恢复玻璃。
3. **静帧 chrome**：视频播放期间，除了进度条（compositor-only scaleX）之外不应有任何持续动画；唱片旋转、点赞弹跳、心跳等全部限定在 `transform/opacity`，并在 `prefers-reduced-motion` 下停止。
4. **拆组件降重渲染**：`FeedItemChrome` 拆为上述四个 memo 组件，props 按字段拆分；动作计数与 pending 走独立 store 选择器（参考现有 `useToasts()` 的 `useSyncExternalStore` 模式），进度/缓冲不进 React。
5. **iOS 媒体路径**：iOS 上主播放优先走原生媒体层（现有 AVFoundation 通道），WebView 只做控制面与 chrome；`hls.js` 不在 iOS 上多实例常驻，仅作为降级路径。HLS 恢复预算继续沿用「每连续故障期最多 4 次」不变量。
6. **切条/切集过渡**：取消跨条的大面积 `filter` 过渡；源切换用「静态封面淡入 → 首帧就绪换 video」两段式，避免模糊滤镜参与合成。切源不再整页重挂：保留 shell，舞台内先盖 poster，首条 `playUrl` 就绪后淡入。
7. **测量与布局**：`contain: layout paint` 用在每条 `FeedItem`；固定 `.feed-left-stage` 高度为 100%，不因 chrome 显示隐藏触发 reflow；海报宽高比由 `coverFit` 预置，避免加载后抖动。

### 9.3 性能预算与验证（iOS）

| 指标 | 目标 |
|---|---|
| 切条跟手 | 连续滑动全帧 ≤ 16.7ms（iPhone 13 级），首帧响应 < 50ms |
| 松手落定 | 过渡 320ms，丢帧 ≤ 2 |
| 播放中静态帧 | JS 主线程每帧 < 6ms；chrome 无持续动画（除进度条） |
| 玻璃表面 | 首页同时存在的 backdrop-filter 表面 ≤ 3；拖动中为 0 |
| 内存 | 视频实例 ≤ 3；切条后 5s 内释放 `src` 的实例 ≥ 1 |

验证方式：真机需 macOS + Web Inspector（Timeline 录制滑动帧、检查 Layer 数量）；原型无法验证真机帧率，**真机帧率未验证**。可在现有 `tracePlayback` 增加 `feed.swipe.frame` 埋点记录松手到新条首帧耗时。

## 10. 首页按钮透明度设置

- **存储**：新增 `hghubx_ui_prefs_v1 = { buttonOpacity: 100, swipeEpisode: false, glass: { enabled, frost, frostedCarousel, quality } }`；如读取 CapyPlayer 旧键，按仓库不变量「先写新键成功，再清旧键」迁移。
- **范围**：`buttonOpacity` 30–100（步进 5），默认 100；映射为根节点 CSS 变量 `--ui-alpha = value/100`，只作用于首页浮层 chrome：顶栏（`.feed-top-bar`）、右侧操作列、底部信息、底栏 Dock、进度条。侧栏、设置、评论/选集抽屉不参与，保持可读。
- **实现**：CSS `opacity: var(--ui-alpha, 1)` + 0.18s 过渡；滑杆 `input` 时直接 `document.documentElement.style.setProperty('--ui-alpha', ...)` 实时预览，写存储做 150ms 防抖；命中区域（44pt）不随透明度缩小。
- **入口**：设置 → 「首页外观」分组 → 按钮透明度；与原型 `#settings` 面板一致。
- **i18n**：`settings.home.buttonOpacity`、`settings.home.buttonOpacityDesc`、`settings.home.buttonOpacityValue`。

## 11. 上下滑切集开关（首页常驻按钮 + 设置同步）

- **入口**：首页顶栏右侧常驻圆形按钮（在搜索按钮左侧），上下两行：`↕` 图标 + 状态文字；关闭时显示「刷视频」，开启时显示「切集」并以强调色发光；`aria-pressed` 同步；设置 → 滑动手势 → 上下滑切集 使用同一状态。
- **行为矩阵**：

| 场景 | 切集开 | 切集关（默认） |
|---|---|---|
| 上下滑 / 滚轮 / ↑↓ | 当前剧集 `ep ± 1`；首集/末集 toast 提示，不跨剧 | 上一条 / 下一条视频（现有 `goTo`） |
| 剧集自然播完 | 自动下一集；末集停在末集提示 | 下一条视频 |
| 右侧上下箭头（桌面） | 切集 | 切视频 |
| 选集面板 / 剧集胶囊 | 选择集数 | 同左 |
| 切源 / 切条 | 重置为该条首集与默认播放状态 | 重置为 `idx 0` |

- **工程落点**：复用 `useFeedViewport` 现有 `swipeEp / stepDir / canStep` 与播放设置中的同一字段，但默认入口移到顶栏常驻；将判定抽成纯函数 `resolveFeedStep({ swipeEpisode, ep, episodes, index, length })`（返回 `episode | video | edge`）便于单测；`FeedItemChrome` 的旧「上下划切集」按钮从底部控制条移除（播放设置面板保留同步项）。新增回归测试需先经维护者同意（AGENTS 不变量 11）。
- **i18n**：`feed.swipeMode.episodesTitle`、`feed.swipeMode.videosTitle`、`feed.swipeMode.episodesOn`、`feed.swipeMode.videosOn`、`settings.home.swipeEpisodes`、`settings.home.swipeEpisodesDesc`。

## 12. 底栏紧凑规格

| 项 | 现状（`TabBar` / 原型 v1） | v2 |
|---|---|---|
| 高度 | 58px（手机） | 46px |
| 宽度 | 通栏 `calc(100% - 28px)` | `calc(100% - 88px)`，上限 292px，居中悬浮 |
| 圆角 | 30px | 23px |
| 图标 / 文字 | 21px / 10px | 18px / 9px |
| 选中底 | 38×28 | 33×23 |
| 底部位置 | `bottom: 14px` | `bottom: calc(10px + env(safe-area-inset-bottom, 0px))`（iOS 必须叠安全区；原型模拟无安全区用 10px） |
| 联动偏移 | 信息区 92、操作列 178 | 信息区 70、操作列 152（工程里再叠 `--sab`）；`App.tsx` 的 `bottomInset`（78）同步降到 64 |
| 触控 | 44pt | 保持每项 ≥ 44×44 命中（视觉图标缩小，热区不变） |

桌面端不显示 Dock（沿用现有桌面布局），不受影响。

## 13. 全局 UI 风格适配

统一原则：**玻璃只做「浮在内容之上的 chrome」**；视频层永不玻璃；普通内容卡片与长列表用实色/半实色表面，避免整屏 `backdrop-filter`。

| 区域 / 组件 | 适配方式 |
|---|---|
| 全局 token | 新增 `src/styles/glass.css`（`--lg-*`、`--ui-alpha`、`--lg-quality`），`src/index.css` 按固定位置引入；`ios.css` 既有类改为消费 token |
| 底栏 / `TabBar` | `LuGlassSurface tone="dock"` + 紧凑规格（第 12 节）；仅手机悬浮，桌面保持无底栏 |
| 顶栏 / 分段 / 操作列 / 信息胶囊 | 玻璃轻量层（tone=`chrome`/`chip`）；操作列图标不做玻璃 |
| 侧栏（源切换） | 手机抽屉 / 桌面常驻两种形态，同组件 `SourceSidebar`；玻璃 tone=`panel`（第 3.3 节） |
| Sheet / Modal / 登录弹窗 | `LuGlassSurface tone="panel"`，但视频上的弹层保持现有禁用 backdrop-filter 的决定（`ios.css` L153），改用高不透明实色 + 顶部 rim 高光 |
| 设置页 | 分组玻璃卡（原型 `#settings` 面板样式）：`glass-inset` 卡片 + 开关/滑杆；设置列表不用 backdrop-filter 整页 |
| Toast / 引导气泡 | 玻璃胶囊（`tone="pill"`），与现有 `ToastHost` 空位一致 |
| 分类 / 搜索 / 我的 / 发现 | 顶部栏与筛选胶囊玻璃化；内容卡片（`MediaCard`/`RowCard`/`VirtualMediaGrid`）保持实色，仅选中/聚焦描边用强调色 |
| 播放器 chrome | 仅底部信息/顶栏使用玻璃 chip；中央控制（暂停/缓冲/锁定）保持实色圆底，避免视频上模糊 |
| Android MD3 / TV | 不改 `md3*.css` 与 `src/tv/`；玻璃 token 在 MD3 下不启用（保持 `plat-android` 现有分支） |
| i18n / 无障碍 | 新文案走 `tr()` + `zh-CN/zh-TW/en` 三份；玻璃切换不丢对比度（文本用纯白 + 文本阴影）；`prefers-reduced-transparency` 全部降级实色 |

## 14. iOS 专项优化（重点）

1. **平台分支**：`plat-ios` 已有；`@supports (-webkit-touch-callout: none)` 下统一写 `-webkit-backdrop-filter`（已有做法），玻璃质量默认 `standard`，低端/低电量或无硬件加速自动降 `minimal`（只保留 8px blur + 15% 底，无 specular/霜面）。
2. **安全区与尺寸**：底栏、信息区、操作列全部叠 `env(safe-area-inset-bottom)`（沿用 `--sab`）；顶部沿用 `--sat`；44pt 最小命中；避免 `100vh`，沿用现有 `100dvh` + `--sat/--sab` 变量。
3. **手势**：舞台 `touch-action: none`（仅舞台），侧栏/抽屉/评论列表 `touch-action: pan-y`；拖动切条时关闭玻璃模糊（`.is-gesturing`），松手后下一帧恢复；双击判定窗口 270ms，长按 460ms 后进入 2x，均不阻塞首帧。
4. **媒体**：优先原生 AVFoundation 通道（`ios_media_http`、`ios_media_session`、`ios_duo_fold.m` 相关壳不变）；WebView 仅渲染 Poster 与 chrome；PiP/后台音频沿用现有 `native-pip` 类策略；不在 iOS 创建第二个 `hls.js` 实例。
5. **省电/低端机**：`prefers-reduced-motion: reduce` 时关闭 Ken Burns/唱片旋转/飘心；`prefers-reduced-transparency: reduce` 时玻璃全部退化为 `var(--p-s2)` 实色；不新增全屏动画。
6. **验收**：真机（iOS 16+ WKWebView）滑动帧率、切源首帧时间、切条内存回落；`pnpm build`、i18n 门禁、`test:mobile-orientation`、`test:playback-lock`、`test:home-controls`（均在 CI 跑，本地按 AGENTS 约定不跑全量）。**真机帧率与低电量续航未验证。**

## 15. v2 新增/修改文件清单（补充）

**新增**
- `src/styles/glass.css`、`src/shared/ui/glass/{LuGlassSurface.tsx, LuProgressiveBlur.tsx, useLuGlassPrefs.ts}`
- `src/shared/model/uiPrefs.ts`（`hghubx_ui_prefs_v1`：`buttonOpacity`、`swipeEpisode`、`glass`）
- `src/features/feed/{FeedTopBar.tsx, FeedActionRail.tsx, FeedInfo.tsx, FeedProgress.tsx, useFeedStep.ts, feed-action-rail.css}`
- `src/features/settings/HomeAppearanceSettings.tsx`（按钮透明度滑杆 + 切集开关 + 玻璃开关）

**修改**
- `src/features/feed/FeedItemChrome.tsx`：拆出四个 memo 子组件；移除内联样式与双份操作栏；`is-gesturing` 时由上层加类。
- `src/features/feed/Feed.tsx` / `useFeedViewport.ts`：三实例窗口、`resolveFeedStep`、拖动只写 `--drag`、松手 320ms 过渡、进度写 `--p` 不 setState。
- `src/features/playback/Player.tsx`（或 `VideoSurface.tsx`）：释放远端实例 `src`；iOS 原生优先；避免多层 filter。
- `src/app/App.tsx`：`TabBar` 紧凑尺寸 + `bottomInset` 64；`SourceSidebar` 挂载；`buttonOpacity` 写到根节点 `--ui-alpha`。
- `src/features/feed/Home.tsx`：空/错态移除胶囊；切源保留 shell（第 3.3 节）。
- `src/features/settings/Settings.tsx` + `SettingsSection.tsx`：新增「首页外观」分组（按钮透明度、上下滑切集、液态玻璃三开关）。
- `i18n/packs/{zh-CN,zh-TW,en}.json`：第 10/11 节新增键。
- `docs/subsystems/{feed-and-detail,ui-components,viewport-layout,playback}.md`：同步新组件、尺寸和入口。

**验收补充**
- 设置 → 首页外观 → 拖动按钮透明度：顶栏/操作列/信息/底栏/进度条实时变化，侧栏与评论面板不受影响；退出重进保持。
- 首页顶栏按钮切换「切集 / 刷视频」：上下滑、滚轮、↑↓、自动播完行为符合第 11 节矩阵；设置页开关同步。
- 底栏高度 46、悬浮宽度 ≤ 292，信息区与操作列无重叠；iPhone 安全区下不顶到 home indicator。
- 切条拖动期间页面无 `backdrop-filter` 表面（DevTools/Layers 检查）；切条后 5s 内释放远端视频 `src`。
- 其余页面（分类/搜索/我的/设置/评论/选集）玻璃风格一致，内容卡片保持实色。

## 16. 原型更新操作指引（v2）

- 顶栏右侧新增圆形按钮：默认显示 **刷视频**（上下滑切视频）；点一下变 **切集**（强调色发光），此时上下滑 / 滚轮 / ↑↓ / 自动播完都会在当前剧集上 `±1` 集（集数与 toast 变化），再点切回刷视频。
- 打开侧栏 → 底部导航新增 **设置**：可拖动 **按钮透明度**（30–100%）实时调节首页浮层；可切换 **上下滑切集** 与三个玻璃开关（与工具栏同步）。
- 底栏 Dock 已改为 46px 高、292px 最大宽度的居中悬浮胶囊；信息区与操作列同步上移。
- 直接访问状态：`#settings` 打开设置；`#sidebar` 打开侧栏；`#epmode` 预置切集模式；`#desktop` 桌面形态；`#carousel` 轮播背景玻璃。
- 限制：原型用 CSS/SVG 海报模拟视频，进度与切集为本地状态；**真机 iOS 帧率、原生媒体通道、HLS 实例释放未在原型中验证**。

---

# 追加：v3 首页线路切换与延迟检测

现状缺口（已核对上游 `main`）：手机竖屏非全屏首页没有线路入口；线路按钮只存在于桌面首页播放条与手机全屏（`FeedPlayerShellChrome` 的 `useQuickLines({ enabled: active && (isDesktop || fs) })`），完整 `LinePicker` 只在「设置 → 视频源」和播放出错恢复入口。v3 把线路能力提升为首页常驻按钮 + 玻璃底部抽屉。

## 17. 首页线路按钮设计

- **位置**：首页顶栏右侧，`切集/刷视频` 模式按钮与搜索按钮之间；40×40 圆形玻璃按钮（`glass-chip`），上行地球图标，下行文字为「当前线路延迟」：
  - 尚未测速：`线路`（无色调）；
  - 测速中：`…`（图标缓慢旋转）；
  - 成功：`42ms`；≤260ms 绿色（`--ok`），>260ms 琥珀色（`--warn`）；
  - 失败：`失败`，红色（`--bad`）；
  - 整个按钮边框随色调微亮；`aria-label` 为「切换线路与检测延迟，当前 xx，42ms」。
- **布局约束**：顶栏由「菜单 40 + 推荐/关注分段 112 + 右侧三个 40px 按钮（模式 / 线路 / 搜索）」组成，间距 6，总宽 332px，适配 390px 手机与 9:16 桌面舞台（≥360px）。分段不再绝对居中，避免与右侧按钮重叠。
- **入口复用**：设置 →「网络与线路」分组新增「线路与延迟」行（显示当前线路 + 延迟），点「查看线路」直接进入同一抽屉；`Settings → 视频源` 的 `LinePicker` 入口保留。

## 18. 线路抽屉（玻璃底部 Sheet）

1. **头部**：标题「线路」+ 副标「当前源名 · N 条」；右侧「全部检测」玻璃胶囊（检测中变 `检测中…` + spinner，禁用）+ 关闭按钮。
2. **当前线路卡**（`glass-inset`）：状态点（按延迟色）+「当前线路 · 自动选线」+ 线路名 + host + 右端大号延迟值。
3. **自动选线开关**：沿用 `autoLine` 存储/事件（`hg:auto-line-changed`）；开启时若有已知最快线路则切到最快，未测速则触发全部检测；文案说明「主线路不可用时自动探测镜像并切到延迟最低的一条」。
4. **可用线路列表**：每条为一行（固定线路 / 镜像线路 / 自定义线路，来源与现有 `LinePicker`、`useQuickLines.mergeUniqueLines` 一致）：
   - 左侧单选圆点（当前线路高亮绿描边 + 填充 + 「使用中」标签）；
   - 中间名称 + 类型标签（默认 / 镜像 / 自定义）+ 等宽字体 host；
   - 右侧延迟 `42ms`（颜色分级同按钮）或 `检测中…` / `失败` / `—`；
   - 最右「检测」胶囊按钮：单条检测（`api.lineProbe([url])`），检测中禁用。
   - 点击整行切换线路：调用现有 `api.lineSet(url)`（自定义线路走 `api.lineCustomSet`）→ 复用现有 `hg:line-changed` / `lineEpoch` 重载当前视频元数据与播放地址，**不切条目、不重建壳层**；切换期间舞台显示「正在切换线路：xx…」玻璃遮罩，成功后 toast「已切换线路：xx · 42ms，当前视频已重连」。
5. **底部说明**：延迟探测来源（激活源 `probeLine`，未实现时回落 `home({page:1,size:1})`，后端 `lines::probe()` `Semaphore(6)` 并发、最多 20 条）、仅打开面板时才检测、30 秒缓存、切换线路会重连当前视频不切条、颜色阈值说明。

## 19. 行为、性能与 iOS 约束

- **只在需要时测速**：首页挂载、切条、滑动都不触发 `lineProbe`；只有打开线路抽屉、点「检测 / 全部检测」或开启自动选线时触发；同源 30 秒内复用结果（对应 `PROBE_CACHE_TTL_MS = 30_000`）。
- **关闭即取消**：抽屉关闭或切源时丢弃未返回结果（沿用 `useQuickLines` 的 `sourceRev` 代次守卫）；后端探测任务通过 `line_cancel` 代次作废，不阻塞 UI。
- **不阻塞播放**：测速结果只更新抽屉与顶栏文字，不触发 `Feed` 重渲染；顶栏延迟文字走独立小组件 + 外部 store 订阅，避免整条 chrome 重渲染（承接第 9 节播放器重做）。
- **切线路重连**：只重置当前播放地址与进度，保留 `position`/`index`、播放倍速意图；`line_switch` 期间显示遮罩，避免旧线路画面残留；已有 4 次 HLS 恢复预算不重置（仅手动重试可重置）。
- **iOS**：顶栏线路按钮 40×40 视觉，命中区 ≥44pt（用透明 padding 扩展）；打开抽屉时才开始探测，抽屉使用 `tone="panel"` 玻璃；iOS 上不在拖动切条期间触发任何线路探测；`prefers-reduced-motion` 下不做 spinner 以外动画。
- **后端契约**：完全复用 `line_state` / `line_set` / `line_custom_set` / `line_probe` / `line_mirrors` / `line_cancel` 与 `autoLine`，不改 Tauri 命令名、参数和 JSON 形状；不在前端内置任何线路域名。

## 20. 新增文件与 i18n

**新增**
- `src/features/feed/FeedLineButton.tsx`（顶栏线路按钮：订阅线路状态与延迟）
- `src/features/settings/LineSheet.tsx`（线路玻璃抽屉：复用 `useQuickLines` 的 `items / probes / probing / refresh / selectLine / toggleAutoLine`；与 `LinePicker` 共用行渲染样式 `line-row.css`）
- `src/shared/ui/glass/useLineSummary.ts`（当前线路 + 延迟显示文本 / 色调）

**修改**
- `src/features/feed/FeedPlayerShellChrome.tsx`：`useQuickLines` 的 `enabled` 从 `active && (isDesktop || fs)` 放宽为 `active`（只读本地 `lineState`，不提前探测）；顶栏接入 `FeedLineButton`；删除手机非全屏不可用的限制。
- `src/features/settings/Settings.tsx`：新增「网络与线路」分组行（打开 `LineSheet`）。
- `src/features/settings/LinePicker.tsx`：与 `LineSheet` 复用 `useQuickLines` 抽取的探测/切换逻辑；保留原 `LinePicker` 给完整管理路径。
- `i18n/packs/{zh-CN,zh-TW,en}.json`：`feed.line.title`、`feed.line.current`、`feed.line.auto`、`feed.line.autoDesc`、`feed.line.probe`、`feed.line.probeAll`、`feed.line.probing`、`feed.line.switching`、`feed.line.switched`、`feed.line.latencyHint`、`settings.network.lineTitle`、`settings.network.lineDesc`、`settings.network.viewLines`。
- `docs/subsystems/upstream-lines.md`、`feed-and-detail.md`、`ui-components.md`：同步首页线路入口与抽屉。

**验收补充**
- 手机竖屏非全屏首页顶栏可见线路按钮；初始显示「线路」，打开抽屉后自动测速并显示 ms；30 秒内重复打开不重复探测。
- 单条「检测」、头部「全部检测」、自动选线开关、点击整行切换线路均生效；切换期间只重连当前视频，不切条目、不重建壳层；失败线路保留红色「失败」标识，点击切换后按现有错误恢复路径处理（与现有 `LinePicker` 一致，不做额外拦截）。
- 切源后线路按钮重置为新源的线路状态；iOS 安全区与 44pt 命中达标。

## 21. 原型更新（`#lines`）

- 首页顶栏右侧新增地球图标「线路」按钮：首次显示 `线路`，打开后自动测速，按钮显示当前线路延迟（如 `42ms`），按 ≤260ms 绿 / 更高黄 / 失败红着色。
- 点线路按钮打开底部玻璃「线路」抽屉：当前线路卡、自动选线开关、四条线路（主线路 / 镜像·华东 / 镜像·华南 `/ 自定义线路`），每条带延迟与「检测」按钮；头部「全部检测」逐个刷新；点线路行切线路（舞台短暂显示「正在切换线路：xx…」并 toast，当前视频进度归零模拟重连）；`360 影视` 的「镜像·华南」固定返回失败，用于演示红色「失败」态。
- 设置 →「网络与线路」→「线路与延迟」可进入同一抽屉；直接访问 `#lines` 打开。
- 限制：延迟为原型按线路基准值加随机抖动的模拟值，不是真实网络探测；真实实现复用 `api.lineProbe` / `lines::probe()`。


