# AURORA PACKFLOW · 显示端第二轮改造 — 交付与验收报告

- 任务：task-10（display-builder）
- 最终验证时间：2026-12-27 13:38–13:50（后端最终 rebuild：DLL 13:43:53，5088 进程重启后）
- 测试账号：`admin`（从未占用 `demo`；`demo` 留给 scan-builder 联调）
- 真实对局：basic 房间见 04 日志、advanced 见 05 日志、master 最终复验房间 `H83VMM`（13:47–13:49）、390 手机复验房间见 13:49 日志（master，10 单）。测试局均已结束/放弃，admin 当前 `activeSessionStatus = Finished`，无 Playing/Lobby 残留。

## 1. 改动文件（仅限授权范围）

| 文件 | 说明 |
|---|---|
| `Views/PackSort/Index.cshtml` | Landing 难度选择区 `#difficultySection`（`#difficultyCards` / `#difficultySummary`）；hero 动态节点 `#btnStartLabel` `#heroDiffNote` `#heroPieceSub` `#vfSpecCodes` `#vfSpecCount`；Lobby `#lobbyDiffBanner` `#lobbyFlowText` `#lobbyRateRangeSub` `#lobbyMaterialCount` `#lobbyMaterialSub`；Playing `#shiftDiffBadge`；Finished `#finishDiffBadge` `#finishPayslipDiff` `#finishDiffMeta`；清除数字表单相关旧 DOM；文案更新为“基础=系统推荐 / 进阶·大师=自主判箱 / 数字=扫码端九宫格确认” |
| `wwwroot/pack-sort/js/display.js` | 难度数据兜底/归一化、难度卡渲染与选择、按难度创建对局与再来一班、Lobby 难度徽章/费率区间/特性/流程文案、订单卡无 spec 待判、自主判箱界面 `stageSpecAutoHtml`、标签 16 类渲染、只读数字面板 `stageNumericHtml`、guide/steps/罚金乘倍率、结算/历史难度徽标、`safeEvent` 安全文案、标签条码图 URL 追加 `&v=2`；彻底移除数字表单/输入/提交逻辑（`submitNumeric`、`numForm`、`numSubmit`、`input` 等均已不存在） |
| `wwwroot/pack-sort/css/display.css` | 难度三卡/摘要/费率分组、Lobby 难度横幅、Playing `#shiftDiffBadge`、自主判箱（`.stage-spec-auto` `.judge-*`）、16 标签/新 tone、只读数字面板（`.stage-numeric-ro` `.num-ro-*` `.nrh-*`）、结算/历史难度徽标、390 响应式（含 `.playing-grid` 单列）；新增约 420 行，保留全部旧样式与 ID |

未改后端、Scan、Print、Admin、其他文件；未 build / 重启服务。`node --check` 通过（display.js 与全部 e2e 脚本）。

## 2. 关键实现点

- **Landing 难度选择**：三张卡由 `overview.difficulties` 渲染（缺字段有 `FALLBACK_DIFFS` 兜底），默认选中 `basic`；卡片含名称/英文名/tagline/描述/规则 chips（每局单数、箱型、标签、是否提供推荐、扣款倍率、确认码位数、额外数字项）、解锁态（`is-locked` + 锁图标 + `未解锁`、`unlockHint`、`completed` → `已通关`）。未解锁卡点击只弹「难度尚未解锁」Toast 并带 `unlockHint`，不会改选中、不会创建对局；`aria-disabled=true`、原生 `disabled` 不为 true。选择后同步 hero 按钮/摘要/当前计件区间/费率表/罚金说明/工牌浮层码位列表（basic 6 档 → advanced 8 档 → master 10 档完整列表）。
- **费率动态**：`renderLandingRates` 按 `state.specs` 的箱型与 `settings.pieceRate*` 生成三组（基础 6 档 / 进阶新增 BAG·MEGA / 大师新增 DOC·CRATE），当前难度组 `is-avail`，其余 `is-off`，未解锁难度的分组整体 `is-off`；无 6 档写死。`rateFor(code, settings)` 兜底新增 BAG 4.5 / DOC 5.5 / CRATE 14 / MEGA 16。
- **创建/恢复**：`createNewSession(difficulty)` 带 `?difficulty=`，`busyCreate` 防重；`#btnStart` 用当前选择；`#btnPlayAgain` 用 `currentPlayDifficulty()`（上一局 `state.difficulty`）；`openDemo` 用当前选择；`#resumeSlot` 用 `overview.activeSessionDifficulty` 恢复并保持难度；`activeSessionStatus` 仅 Lobby/Playing 显示 resume；恢复/刷新后按服务端 state 重建。
- **Lobby**：`#lobbyDiffBanner` 输出难度徽标 + tagline + 规则 chips + 本班说明（基础：“系统会按物品尺寸与重量推荐箱型…”；进阶/大师：“本班次不提供推荐箱型：请根据物品尺寸与重量自主判箱，并扫描对应的包装规格条码。”）；`#lobbyOrderCount2`=总单数（6/8/10）；`#lobbyRateRange` 按 `state.specs` 对应费率取 min–max（基础 ¥4.00–¥12.00；进阶/大师 ¥4.00–¥16.00）；`#lobbyMaterialCount` = 规格 + 标签 + 10 张数字卡；`#lobbyFlowText`、`#lobbyRateRangeSub` 按难度切换。
- **Playing**：`#shiftDiffBadge` 显示难度徽标并带 `data-diff`；订单卡无 `spec` 时显示中性 `待判箱` chip（已完成单显示真实规格，基础班仍显示 `XL · 加大号` 等）；标签点按 `order.labelDefs`；步骤条 `STEP_LABELS`（基础：扫码接单/判定箱型/贴标/数字确认）与 `STEP_LABELS_AUTO`（进阶·大师：扫码接单/自主判箱/贴标/扫码端确认）。
- **自主判箱**（`showRecommendation === false`）：`stageSpecAutoHtml` 展示物品尺寸/重量 + 判箱规则 + `state.specs` 全部箱型（10 个：XS/S/BAG/M/DOC/L/XL/XXL/CRATE/MEGA，含名称、中英名、尺寸、承重、材质、`spec-*` tone），**无 `is-rec`、无推荐文案、无规格条码图、无规格条码文字**；明确文案「本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱，并扫描对应包装规格条码。」+「等待扫描包装规格条码」+ 乘倍率后的扣款说明（如 `扣款 ¥3.00（基础 ¥2.00 × 1.50）`）。基础班仍为推荐箱型 + 规格条码图 + 按 `state.specs` 的 6 个选项。
- **标签**：卡片用 `order.labelDefs` 与 `state.allLabels` 的 tone/icon/hint；16 类新增标签（COLD/DRY/NOSTACK/PRIORITY/SIGN/SECURITY/SHOCK/INSURE）图标与 tone 样式齐全；`acceptedLabels` 已贴/未贴态、已贴后进度照旧。实测 master 5 标签订单 5 张条码图全部加载（`brokenImgs:0`）。
- **数字阶段只读**：`awaiting_numeric` 只渲染 `.stage-numeric-ro[data-mode="readonly"]`：标题「数字确认，请在扫码端完成。」；hero「请在扫码端完成数字确认 / 等待扫码端输入并确认…」+ 九宫格手机图标 + 等待动画；按 `difficultyInfo.confirmDigits` 显示「3 位确认码」；`numericFields` 全部字段（2 位/3 位确认码、箱号、批次号、流水号、序号；3 或 4 项）逐项展示 label + 订单要求 `value`；提示「扫码端提交正确：自动完成本单并计件入账 +¥…」「扫码端提交错误会触发扣款 −¥…（基础 ¥1.00 × 1.50），请核对要求值后再输入。」；**零 input/textarea/select/form/button**；无自动完成定时器（由后端扫码端 numeric 成功事件驱动），`workspaceSignature` 不含输入值。
- **错误反馈**：数字错误只走现有 `wrong_*` / `deducted` 事件；`safeEvent` 对扣款使用固定安全文案（不显示事件 message 中的正确值/填错值）；`label_ok` 也使用固定文案。测试断言 `body.innerText` 不含 `应为 2 / 填成了 / 正确值 / 实际为`，且全程 `rawLeak === null`（含 `#psToasts`/日志/截图）。
- **结算/历史/恢复**：Finished 显示 `state.difficultyInfo.name + ' · ' + nameEn`（如「大师班 · MASTER」）在标题下、结算单、副标题、脚注 meta（难度 + 模式 + 扣款倍率 + 确认码位数）；`finishOrderCount` 等 ID 保持；`recentRounds` 在 `#historyBody` 以 `hist-diff diff-basic/advanced/master` 徽标显示难度；resume 卡含难度名。
- **安全文案/老功能**：登录守卫（页面本身需登录）、连接二维码/扫码状态、自动接单、扫码推进、扣款、计件、结算、历史、演示抽屉、音效/动效/顶栏 LIVE/计时/进度/净收入均保留；`PACKSORT_INIT`、`PS.*` 保留。

## 3. 真实浏览器验收结果（最终 build，admin，1440×900）

### 3.1 basic（`04-basic-flow.mjs`，13:14，最终 build 前；最终 build 上 08 复验了 basic 选择/创建/Lobby）
- 6 单，全部 6/6 完成，实际总订单 6；Lobby：`基础班 · FOUNDATION`、`#lobbyOrderCount2=6`、费率区间 ¥4.00–¥12.00、系统推荐文案。
- awaiting_spec：推荐箱型 + 规格条码图 + 6 选项（`state.specs`）；awaiting_labels 标签条码正常；awaiting_numeric：2 个字段（包装数量 3、箱号 9）只读、`inputs:0`。
- 错数字：-¥1.00 安全反馈（无答案泄露）；结算：基础班徽章、6 单、扣款 1 次、准确率 97%、评级 A、净收入 ¥42.50；历史行 `基础班` 徽标；`#btnFinishHome` 后 landing 正常刷新。
- 截图：`shots/04-*.png`（含 `04-basic-awaiting-spec-1440.png`、`04-basic-awaiting-numeric-1440.png`、`04-basic-numeric-wrong-feedback-1440.png`、`04-basic-finished-1440(-full).png`、`04-landing-after-basic-history-1440.png`、`04b-landing-advanced-top-1440.png`、`04b-landing-master-top-1440.png`）。

### 3.2 advanced（`05-advanced-flow.mjs`，13:16–13:19，最终 build 前）
- 8 单，全部 8/8 完成；Lobby：`进阶班 · ADVANCED`、8 单、¥4.00–¥16.00、`hasSysRec:false`、自主判箱文案。
- awaiting_spec：`stage-spec-auto`，8 个可选箱型（按 `state.specs`），`hasIsRec:false`、`barcodeEls:0`、无规格条码图、无推荐文案；扫错规格 → `wrong_spec` 扣款 −¥2.50，显示 `（基础 ¥2.00 × 1.25）`；再扫正确规格通过。
- 标签/数字：标签条码旧 8 类正常；awaiting_numeric 3 字段（含 2 位确认码 11 / 批次 6 等）只读 `inputs:0`；无答案泄露。
- 结算：`进阶班 · ADVANCED`；`#btnPlayAgain` 创建新局仍是 advanced / 8 单（`05-playagain-advanced-lobby-1440.png`）；刷新后 resume 卡含「进阶班」，继续后仍 advanced（`05-landing-resume-advanced-1440.png`、`05-resumed-advanced-lobby-1440.png`）；随后 abandon 200。
- 13:17–13:19 结果：8 单、赚 ¥64.00、扣 ¥2.50、净 ¥61.50、准确率 97%、评级 A；历史行 `进阶班`；`rawLeak:null`。
- 截图：`shots/05-*.png`。

### 3.3 master（`06-master-flow.mjs`，最终 build 复验，13:47–13:49，房间 `H83VMM`）
- Landing：选中 master；`avail:[basic,advanced,master]`、`off:[]`；摘要 `每局 10 单 · 箱型 10 档 · 自主判箱、不提供推荐 · 扣款 ×1.50 · 确认码 3 位 · 额外数字项 +2`；计件区间 ¥4.00–¥16.00；`vf` = `XS · S · BAG · M · DOC · L · XL · XXL · CRATE · MEGA | 10 种包装规格`；罚金：错码 ¥1.50 / 错规格 ¥3.00 / 错标签 ¥2.25 / 错订单 ¥3.00 / 数字错误 ¥1.50（均为乘倍率后）。
- Lobby：`大师班 · MASTER`、`orderCount2:10`、费率区间 ¥4.00–¥16.00、`按本局 10 档箱型计价 · 扣款倍率 ×1.50`、`materialCount:36 张（规格 10 · 标签 16 · 数字 10 张）`、`hasSysRec:false`、`hasAuto:true`、`overflow:0`。
- `[barcode-images] {"total":26,"ok":26,"bad":[],"labelOk":16,"specOk":10}` —— 全部 16 标签 + 10 规格条码用真实 URL `&mw=2&h=110` 请求：200 / `image/png` / 非空 / 可解码；另验证 `&v=2` 版本 URL 26/26 均为 200。
- 顶栏：`badge: 大师班 · MASTER`、`badgeDiff: master`、LIVE、扫码端在线、计时、进度 `0/10`、计件/扣款/净收入 5 项可见。
- awaiting_spec：`stage-spec-auto`，`judgeOpts` 10 个（XS/S/BAG/M/DOC/L/XL/XXL/CRATE/MEGA，tone 依次 pink/mint/cyan/amber/amber/blue/violet/gold/gold/red，均含尺寸/承重/材质）；`hasIsRec:false`、`barcodeEls:0`、`recTag: 自主判箱 · 无推荐`、`judgeWait: 等待扫描包装规格条码…`、`footnote: 扫错规格将扣款 ¥3.00（基础 ¥2.00 × 1.50）`；`rawLeak:null`；`overflow:0`。
- 标签：首个标签阶段 4 张（VALUABLE/SIGN/SECURITY/DRY）`brokenImgs:0`、imgDims 462x110 / 374x110 / 462x110 / 352x110；5 标签订单（ELEC/SECURITY/SHOCK/HEAVY/NOSTACK）`brokenImgs:0`、imgDims 374/462/396/396/440 ×110、`lastCardBottom=gridBottom=837`；`06-master-labels-many-1440.png` 已更新，5 张条码肉眼确认正常。
- awaiting_numeric：10 单中 4 字段订单（qty/box|serial|confirm/batch/line，含 3 位确认码 597/248/694/869/918/935/761、3 位流水号等）`mode:readonly`、`inputs:0`、`hasOldRecTag:0`、`rawLeak:null`；所有字段值与文案正确；提示 `−¥1.50（基础 ¥1.00 × 1.50）`。
- 错误数字：对确认码提交错误值 → 事件 `wrong_qty` / `deducted`（消息带答案 `msgHasAnswer:true` 仅出现在原始事件，不渲染）；页面只显示「数字确认错误 · 扣款 提交的数字与订单要求不一致，请核对后重试。−¥1.50」，`bodyHasAnswerHint:false`、`rawLeak:null`、`inputs:0`、`stage:awaiting_numeric`、扣款栏 `−¥1.50`。正确值随后通过，本单完成。
- 结算：`finishBadge: 大师班 · MASTER`、`finishSub` 含难度与 ×1.50、`payslipDiff`、`finishDiffMeta: 本班难度：大师班 · 自主判箱，扫码确认 · 扣款 ×1.50 · 确认码 3 位`；`finishOrderCount: 10 单`、`finishEarned: +¥83.50`、`finishNet: ¥82.00`、`bodyHasRaw:false`；订单去向 10 行全部带正确规格（XS/S/BAG/M/DOC/L/XL/XXL/CRATE/MEGA），账目 1 笔数字错误 −¥1.50 + 10 笔计件入账。
- 再来一班：`#btnPlayAgain` → 新 session `activeDiff:master`、`activeStatus:Lobby`、`orderCount2:10`、banner 大师班；随后 abandon 200。
- 历史：`06-landing-after-master-history-1440.png` 显示 master 行 `大师班` 徽标、10 单、扣 1 次、×1.50、耗时、净收入 ¥82.00。
- 截图：`06-landing-master-top-1440.png`、`06-lobby-master-1440.png`、`06-master-auto-judge-1440.png`、`06-master-labels-1440.png`、`06-master-labels-many-1440.png`、`06-master-numeric-readonly(-4fields)-1440.png`、`06-master-numeric-wrong-feedback-1440.png`、`06-master-finished-1440(-full).png`、`06-landing-after-master-history-1440.png`。日志：`run-06-master-postrebuild.log`。

### 3.4 390 手机（`07-mobile-flow.mjs`，最终 build，13:48–13:49；master 真实 10 单）
- 溢出：landing-basic / landing-master / lobby / playing-awaiting-order / auto-judge / labels / numeric / finished 全部 `docW:390, scrollableX:0, badCount:0`（`innerW:390`）；`bodyW` 在 landing 为 415/449 但 `html/body overflow-x: clip`，无可滚动溢出。
- Landing：三卡单列 362px×3（右缘 376）；费率 3 组；历史 8 行；顶栏 62px compact 正常（`07-mobile-landing-basic-390.png`、`07-mobile-landing-master-390.png` 全页）。
- Lobby：`大师班 · MASTER`、10 单、无溢出（`07-mobile-lobby-master-390.png`）。
- 自主判箱：`opts:10, gridCols:2, optOverflow:0`；截图 `07-mobile-auto-judge-grid-390.png` 可见 10 个箱型两列、尺寸/承重/材质可读、等待条码提示与扣款说明；`07-mobile-auto-judge-wait-390.png` 等。
- 标签：`[mobile labels] n:3, imgs:3, brokenImgs:0, cols:1, outsideGridX:0, outsideViewportX:0`；`07-mobile-labels-grid-390.png` 三张条码图全部正常。合成 16 卡压力：`n:16, gridClientH:520, gridScrollH:2263, overflowY:auto, outsideX:0, scrollable:true`（卡片自动换行、可见、可滚动）。
- 只读数字：10 单均为 4 字段（qty + box/serial/confirm + batch + line）；`itemW:146×4, gridW:298, itemOutsideX:0, overflowX:false, inputs:0, rawLeak:null`；`07-mobile-numeric-4fields-390.png` 肉眼确认 2×2 卡片（包装数量/箱号/批次号/流水号）与提示、等待条完整可读；`07-mobile-numeric-readonly-390.png`、`-hero-390.png` 同。
- 错数字：`−¥1.50` 安全文案、`hint:false`、`inputs:0`、`rawLeak:null`。
- 结算：`badge: 大师班 · MASTER`、`10 单`、`+¥83.50`、`¥82.00`、`meta` 正确；`07-mobile-finished-390.png` 全页（390×2422）可见结算/包裹记录（含 BAG/DOC/CRATE/MEGA 规格）/账目/按钮；`raw:false`；无溢出。
- 日志：`run-07-mobile-postrebuild.log`；截图 `07-mobile-*.png`。

### 3.5 未解锁难度（`08-locked-ui.mjs`，最终 build 复验 13:50）
- 方式：只读改写页面 `fetch` 对 `/PackSort/api/overview` 的响应（advanced：`unlocked:false, completed:false`；master：`unlocked:false, completed:true`，均带 `unlockHint`）；不改后端、不碰 demo、admin 执行；after 恢复真实响应。最终 build 复验结果与 13:26 一致：
  - 锁定卡显示锁图标 + `未解锁` flag + `unlockHint`；master 同时显示 `已通关` + `未解锁`；`aria-disabled=true`、原生 `disabled=false`；费率分组 `is-off`；当前选择保持 basic，摘要/`#btnStartLabel` 仍基础班。
  - 点进阶/大师：不选中；Toast「难度尚未解锁 进阶班/大师班：…unlockHint…」；不创建对局。
  - 点开始：仅创建 basic（API `activeDiff:basic`）；Lobby 显示基础班/6 单/系统推荐文案；abandon 200。
  - 390：三卡 362px、右缘 376、hint `scrollWidth=clientWidth=330`（无截断）、`docW:390, scrollX:0`；`08-landing-locked-390.png`、`-2.png`；1440：`08-landing-locked-1440.png`、`08-locked-start-lobby-basic-1440.png`。
  - 恢复后 admin 三卡正常解锁（`restored-unlocked {patched:0, locked:0, cards:3}`）；最终 `activeId` 回到已完成 session（Finished）。
  - 日志：`run-08-locked-postrebuild.log`。

## 4. 测试脚本（`scripts/pack-sort/e2e-r2-display/`，ego-browser + 真实 5088）

- `01-login.mjs`：admin 登录（现登录后默认跳 `/Admin/Dashboard`，脚本已改为 `useTaskSpace`）。
- `03-landing-1440.mjs`、`04-basic-flow.mjs`、`04b-vf-check.mjs`、`05-advanced-flow.mjs`、`06-master-flow.mjs`、`07-mobile-flow.mjs`、`08-locked-ui.mjs`、`09-state-check.mjs`。
- `06` / `07` 已具备：自动重新登录（rebuild 后会话失效）、`Network.clearBrowserCache`（避免旧 400 缓存）、label 截图前等待 `img.complete`、按真实图片 URL 的 26 张条码审计、错误文案/答案泄露/raw 正则检查、溢出检查、清理（abandon）。
- 运行：`ego-browser nodejs -e "await import('file:///C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r2-display/06-master-flow.mjs')"`（07/08 同理）。日志已保存为 `run-06-master-postrebuild.log`、`run-07-mobile-postrebuild.log`、`run-08-locked-postrebuild.log`。

## 5. 给 lead 的注意点 / 遗留说明

1. **Barcode 旧 400 缓存**：`/PackSort/Barcode` 带 `[ResponseCache(Duration=3600, Location=Any)]`，rebuild 前若浏览器请求过新标签/新规格图并得到 400，同一 URL 会在 1 小时内继续命中缓存的 400（`fetch` 无缓存 / 新开浏览器为 200）。显示端已给标签条码图 URL 追加 `&v=2`（`barcodeImgUrl()`，display.js:374 与 label 卡），刷新即可恢复，无需客户端清缓存；`06/07` 脚本也清缓存并等待图片加载。**服务端可考虑**：只对 200 响应打缓存头，或给 Barcode 输出加版本参数；不阻塞本轮验收。
2. **basic / advanced 全流程**：在 13:14–13:19 针对同一套显示资源与后端接口完成并通过；之后后端只有 Barcode 白名单、Print/Scan/Admin 的改动，显示端只有 `06/07` 脚本与 `barcodeImgUrl`（标签图加版本参数）的变化；最终 build 上 `08` 复验了 basic 的选择/创建/Lobby，`06/07` 复验了 master 全流程与 `&v=2` 26/26 条码 200。若需要最终 build 上再各跑一遍 basic/advanced 全流程，可随时重跑 `04`/`05`（约 2 分钟/个，admin，会各留下 1 条历史）。
3. **admin 历史**：admin 现有多条测试历史（basic 1 条、advanced 1 条、master 若干条，含最终复验 2 条 `H83VMM` 与 390 那条）。lead 最终清库即可；`demo` 账号未被本轮测试触碰。
4. **admin 当前状态**：`activeSessionStatus = Finished`（非 Playing/Lobby）；无遗留对局；`ordersPerRound=6` 默认；三难度 `unlocked/completed` 均为 true。
5. **390 合成 16 卡**：真实订单最多 5 张标签；16 卡为在真实 `awaiting_labels` 阶段克隆现有卡片到 16 的纯 CSS 压力检查（不改数据），确认单列/自动换行/最大高度 520px 内滚动/无横向溢出。
6. 无控制台错误（脚本运行期间未捕获到 page error；`node --check` 全部通过；`rawLeak` 全程 null）。

## 6. 主要截图索引（`scripts/pack-sort/e2e-r2-display/shots/`）

- Landing：`03-landing-1440-full.png`、`04-landing-selected-advanced-1440.png`、`04-landing-selected-master-1440.png`、`04b-landing-master-top-1440.png`、`07-mobile-landing-basic-390.png`、`07-mobile-landing-master-390.png`、`08-landing-locked-1440.png`、`08-landing-locked-390.png`、`08-landing-locked-390-2.png`
- basic：`04-basic-awaiting-spec-1440.png`、`04-basic-awaiting-labels-1440.png`、`04-basic-awaiting-numeric-1440.png`、`04-basic-numeric-wrong-feedback-1440.png`、`04-basic-finished-1440-full.png`、`04-landing-after-basic-history-1440.png`
- advanced：`05-advanced-auto-judge-1440.png`、`05-advanced-labels-1440.png`、`05-advanced-numeric-readonly-1440.png`、`05-advanced-wrong-spec-feedback-1440.png`、`05-advanced-finished-1440-full.png`、`05-landing-resume-advanced-1440.png`、`05-playagain-advanced-lobby-1440.png`
- master：`06-landing-master-top-1440.png`、`06-lobby-master-1440.png`、`06-master-auto-judge-1440.png`、`06-master-labels-1440.png`、`06-master-labels-many-1440.png`、`06-master-numeric-readonly-1440.png`、`06-master-numeric-readonly-4fields-1440.png`、`06-master-numeric-wrong-feedback-1440.png`、`06-master-finished-1440-full.png`、`06-landing-after-master-history-1440.png`
- 390：`07-mobile-lobby-master-390.png`、`07-mobile-auto-judge-grid-390.png`、`07-mobile-auto-judge-wait-390.png`、`07-mobile-labels-grid-390.png`、`07-mobile-numeric-readonly-390.png`、`07-mobile-numeric-4fields-390.png`、`07-mobile-finished-390.png`
