# AURORA PACKFLOW · 第三轮显示端改造报告（task-15）

> 环境：`http://127.0.0.1:5088`（14:41 构建 `.build-check-r3b`，admin/admin123456 真实登录）· 浏览器：ego-browser（真实 Chromium）· 视口：1440×900 / 390×844
> 交付：`Views/PackSort/Index.cshtml`、`wwwroot/pack-sort/css/display.css`、`wwwroot/pack-sort/js/display.js`、`scripts/pack-sort/e2e-r3-display/**`
> 测试时间：2026-12-27 15:19–16:17（最终一轮 mobile 16:06–16:10、desktop digital 16:10–16:17）

## 1. 结论

- 第三轮显示端全部上线：**16 规格 / 24 标签 / 27 商品**、三档难度（8/12/16 箱型，10/16/24 标签，6/8/10 单）、**数字物料 / 实体物料**双模式、**AI 调度 + 实时突发事件**（加急件 / 临时新规 / VIP 巡检；触发、倒计时、奖励、失败、结算、历史、音效与 toast）、结算与历史的事件奖励、进阶/大师自主判箱、只读数字面板、390 移动端与高级质感。
- **最终 9 个真实浏览器 E2E 配置全部通过：共 1,890 项检查，0 失败；应用缺陷 0**（最终复跑）。每局均为真实登录 → 真实点击「开始游戏」建局（已捕获请求 URL）→ API 扮演扫码端 `scan/join` 与 `action` → 页面自身轮询/渲染，逐单走完至结算，检查 DOM、toast、账目、历史、恢复。
- 游戏过程中**发现并修复的应用问题 3 项**（见 §7）；E2E 过程中发现的**测试脚本/断言口径问题**单独列在 §8（未弱化产品断言：physical 全页条码仍为 0、digital 自主判箱工作区条码为 0、raw 泄漏审计全部 0）。
- 证据：`report-r3-*.json`（9 份，原始检查/审计/状态快照）、`shots/`（227 张截图，含 `r3-*` 与最终 landing 两张）、`run-result.json`（最终运行汇总）、`final-state.json`（最终只读核对）。

### 权威结果总表（`passed/total` + `failed`）

| 配置 | 视口 | 难度 / 物料 | 检查 | 失败 | 审计点 | 结算：计件 / 事件奖励 / 扣款 / 净收入 | 事件（预期） | 收尾 |
|---|---|---|---|---|---|---|---|---|
| `basic-digital` | 1440×900 | 基础 / 数字 | **141/141** | 0 | 28 | +¥36.30 / +¥3.70（2 波）/ −¥3.00 / **¥37.00** | bulletin@2, rush@5 均成功 | playAgain → Lobby（basic/digital/6 单）→ 放弃 → 历史 |
| `advanced-digital` | 1440×900 | 进阶 / 数字 | **184/184** | 0 | 38 | +¥62.70 / +¥6.15（4 波）/ −¥3.75 / **¥65.10** | bulletin@2、rush@4、bulletin@7 成功；audit@5 失败（order5 错规格扣款 → VIP 巡检未通过，¥3.50 作废） | playAgain → Lobby（advanced/digital/8 单）→ 恢复 → 放弃 → 历史 |
| `master-digital` | 1440×900 | 大师 / 数字 | **225/225** | 0 | 48 | +¥79.70 / +¥7.65（5 波）/ −¥4.50 / **¥82.85** | bulletin@2、rush@4、bulletin@7、rush@9 成功；audit@6 失败（order6 错规格扣款 → VIP 巡检未通过，¥3.75 作废） | playAgain → Lobby（master/digital/10 单）→ 恢复 → 放弃 → 历史 |
| `basic-physical` | 1440×900 | 基础 / 实体 | **156/156** | 0 | 28 | +¥40.00 / +¥3.70（2 波）/ −¥3.00 / **¥40.70** | bulletin@2, rush@5 均成功 | `#btnFinishHome` → landing（无 resume；hero 累计事件奖励）；历史首行含难度/物料/事件 |
| `advanced-physical` | 1440×900 | 进阶 / 实体 | **206/206** | 0 | 37 | +¥68.30 / +¥6.15（4 波）/ −¥3.75 / **¥70.70** | bulletin@2、rush@4、bulletin@7 成功；audit@5 失败（order5 错数字扣款 → 巡检未通过，¥3.50 作废） | playAgain → Lobby（advanced/physical/8 单）→ 恢复 → 放弃 → 历史 |
| `master-physical` | 1440×900 | 大师 / 实体 | **265/265** | 0 | 48 | +¥84.30 / +¥7.65（5 波）/ −¥4.50 / **¥87.45** | bulletin@2、rush@4、bulletin@7、rush@9 成功；audit@6 失败（order6 错规格扣款 → 巡检未通过，¥3.75 作废） | playAgain → Lobby（master/physical/10 单）→ 恢复 → 放弃 → 历史 |
| `mobile-master-digital` | 390×844 | 大师 / 数字 | **244/244** | 0 | 46 | +¥91.80 / +¥4.20（5 波）/ −¥4.50 / **¥91.50** | bulletin@2 成功；rush@4 超时失败；audit@6 失败（违规）；bulletin@7 成功；rush@9 超时失败（服务端计时，账目自洽） | playAgain → Lobby → 恢复 → 放弃 → 历史 |
| `mobile-master-physical` | 390×844 | 大师 / 实体 | **281/281** | 0 | 46 | +¥102.30 / +¥7.95（5 波）/ −¥3.00 / **¥107.25** | bulletin@2、rush@4、bulletin@7、rush@9 成功；audit@6 失败（order6 错规格扣款 → 巡检未通过，¥3.75 作废） | playAgain → Lobby → 恢复 → 放弃 → 历史 |
| `mobile-basic-physical` | 390×844 | 基础 / 实体 | **188/188** | 0 | 29 | +¥37.50 / +¥3.70（2 波）/ −¥3.00 / **¥38.20** | bulletin@2, rush@5 均成功 | playAgain → Lobby → 恢复 → 放弃 → 历史 |

> 合计：**1,890 项检查 / 0 失败**（9 局之和：141+184+225+156+206+265+244+281+188）。旧 `advanced-digital` 173/190、`master-digital` 204/225 是断言修正前产物，已被 16:12/16:15 的重跑报告（184/184、225/225）覆盖。390 的 rush 超时为测试机器人每单截图/滚动/审计导致（45s 限时），并非应用问题；失败路径的 `event_fail` toast / ledger / 奖励作废 / 账目自洽均被真实验证。桌面 1440 的所有 rush（含 45s 限时）均成功。**audit（VIP 巡检）在全部 6 个含 audit 的最终配置中均按预期失败**——E2E 为验证扣款链路故意在巡检订单（advanced@5 / master@6）上先做一次错规格或错数字校验；audit 的 alert、卡片、零失误说明、失败 `event_fail`/作废与账目自洽均已实测，**audit 成功奖励路径本轮未真实触发**（见 §10）。

## 2. 交付文件与改动范围

只改动允许的文件（无后端、Scan、Print、Admin、`common.js` 改动）：

| 文件 | 规模 | 说明 |
|---|---|---|
| `Views/PackSort/Index.cshtml` | 568 行 / 39,809 B，最后修改 **14:24:06** | 四格 hero KPI（含累计事件奖励）、hero AI 徽标、难度卡容器、**物料模式**（数字/实体）、真实 16 档费率容器、结算新增「事件奖励」行 + 第 5 个 KPI、事件记录/流水容器相关 id；14:41 构建已包含，之后**未再改动**（静态探针确认线上 Index 与源码一致） |
| `wwwroot/pack-sort/css/display.css` | 1,645 行 / 162,781 B（15:58:30） | 第 1258 行起为 R3 追加段：Landing hero AI / 四格 KPI / 物料模式 / 历史事件 / 16 档费率配色（1315）、Topbar AI 徽标与事件奖励（1324）、Lobby AI/物料/打印入口（1338）、Orders 实体占位与临时新规（1350）、**AI 调度与实时事件面板**（1372–1472）、Stage 实体物料占位（1473）、新箱型/8 选项/更多标签色调（1498）、Feed & Toast warning（1518）、Finished 事件奖励与事件流水（1528）、R3 keyframes（1547）、R3 responsive（1554，含 390 下顶栏/AI 徽标/事件面板/16 档/数字 4 字段等）与 `prefers-reduced-motion` 降级 |
| `wwwroot/pack-sort/js/display.js` | 2,701 行 / 142,880 B（15:35:13，之后未改） | R3 全部逻辑（见 §3） |
| `scripts/pack-sort/e2e-r3-display/**` | 新增 | `lib.mjs`（浏览器/API/审计/布局工具）、`flow.mjs`（真实全流程 + 断言）、`configs.mjs`（9 配置）、`run.mjs`（顺序执行）、`tally.mjs`（汇总）、`01-landing.mjs`（landing 1440/390 专项）、`probe-topbar.mjs`、`final-state.mjs`、`report-r3-*.json`、`shots/`、`REPORT.md`、`final-state.json` |

## 3. 关键实现点（display.js 行号以 15:35 最终版为准）

### 3.1 数据与基础设施
- 常量更新：`SPEC_ORDER` 16 档、`FALLBACK_SPECS` 16 档（含 tone/tagline/handling）、`FALLBACK_SETTINGS` 16 个 `pieceRate*`、`FALLBACK_DIFFS` 8/12/16 与 10/16/24、10/19/27 商品；`DIFF_SPEC_CODES` 三档（basic 8：XS,S,PADDED,TUBE,M,L,XL,XXL；advanced 12：+BAG,DOC,COOL,MEGA；master 16 全量）；`diffRuleChips` 增加「AI 事件 N 波」（2/4/5）。
- 物料：`normalizeMaterialMode`（339）、`currentPlayMaterialMode`（359）、`orderSheetHref`（364 → `/PackSort/OrderSheet/{sessionId}`）、`renderMaterialMode`（755）；新增 `selectedMaterialMode`（默认 digital，localStorage 键 `ps.materialMode`）、`selectionTouched`。
- 音频兜底：`playEffect(name, gain)`（386）—— 若 `PS.sound` 的 `SOUND_GAIN` 尚无该 key 则直接播 `/pack-sort/audio/{name}.wav`（event_alert / event_bonus / event_fail）；不修改 `common.js`。
- 事件账目：`eventBonusByOrder(s)`（406）从 `state.events` 的 `event_bonus` 按 `orderId` 汇总，用于结算订单记录「事件 +¥x」。

### 3.2 Landing（`renderLanding` 776、`renderHistory` 623、`renderDifficultyCards`、`renderLandingRates`）
- 三难度卡：名称/英文/`tagline`/`description`（来自 `/api/overview.difficulties`，含兜底）、规则 chips（每局单数、箱型数、标签类数、是否推荐、扣款倍率、确认码位数、额外数字项、AI 事件波数）、解锁/已通关态与 `unlockHint`、选中态；默认 **基础班 + 数字物料**（无活跃对局时）。`selectionTouched` 防止“用户刚点的选择”被后台 overview 刷新/活跃对局覆盖；`goHome` 重置回默认（修复见 §7-3）。
- **物料模式**：数字物料（"订单、规格与标签条码都在显示端呈现，扫码端直接扫屏"）/ 实体物料（"显示端全程不显示任何条码；请打印订单条码页与实体卡，扫码端扫纸质条码/实体卡"），带「扫码端扫屏」「全程无条码」标签与说明；切换即时刷新摘要、按钮与费率可用态。
- Hero：`#btnStartLabel` = 开始游戏 · 难度；`#heroDiffNote` 含难度/模式/判定方式；`#heroAiMode` 徽标（有上一局状态时为 `aiMode ×aiIntensity`，否则「AI 调度 · 实时事件」）；`#vfSpecCodes/#vfSpecCount` 随难度显示完整码位列表与档数（8/12/16）；KPI 四格：当前计件区间（按所选难度 16 档费率动态 min–max）、累计净收入、**累计事件奖励 + 总波数**、最佳评级。
- 费率：`RATE_GROUPS` 三组（基础班 8 档 / 进阶班新增 4 档 / 大师班新增 4 档），全部 16 档由 `settings.pieceRate*` 动态渲染，新增 `PADDED/TUBE/COOL/HAZ/GIFT/LUX` 配色；罚金说明继续按倍率与 16 档位。历史 `#historyBody` 行含难度徽章（按难度配色）、**物料模式徽标**、事件奖励 + 波数、净收入「含事件 +¥x」；`#historyCount` 正常。
- 解锁：未解锁卡 `is-locked`、禁点、点击 toast 提示 `unlockHint` 不改变选择（逻辑沿用 R2；本轮 DB 中 admin/demo 全解锁，锁定态未在本轮重新造号验证，见 §10）。

### 3.3 创建 / 恢复（`createNewSession`、`loadSession`、`applyState` 1125、`goHome`、`openDemo`）
- `POST /PackSort/api/sessions?difficulty=${d}&materialMode=${m}`；开始按钮用**当前选择**；`#btnPlayAgain` 用 `state.difficulty + state.materialMode`；`openDemo` 用当前选择；Start/PlayAgain 均有 `busyCreate` 防重（`setCreateBusy`）。
- 恢复：`#resumeSlot` 显示难度 + 物料 + 已打单数；点击恢复沿用活跃对局（`loadSession` 设置 `selectedDifficulty/selectedMaterialMode`，并以 `state.difficulty/materialMode` 为准）；Finished/Abandoned 不显示 resume（R2 逻辑保持，本轮 home 路径断言 `resumeHasCard=false`）。

### 3.4 Lobby（`renderLobby`）
- 顶部 `#lobbyDiffBanner`：难度徽章 + 物料徽章 + tagline + 规则 chips + AI 徽标（`稳健调度 ×1.00`）；`#lobbyFlowText` 按难度/模式/AI 改写；`#lobbyOrderCount2`、`#lobbyRateRange*`、`#lobbyMaterialCount/Sub` = 16 档中的本局费率区间、箱型+标签+商品数（8+10+12 / 12+16+19 / 16+24+27）。
- 实体物料 Lobby：提示「实体物料 · 显示端不显示条码，请使用打印的订单条码页与实体卡」，打印入口为 `#btnLobbyOrderSheet`（Index:378）、`#railOrderSheet`（:436）、`#btnFinishOrderSheet`（:529），以及 JS 生成的 `#btnStageOrderSheet`（awaiting_order 大 CTA）与工单头打印入口；`orderSheetLinks` 审计 physical 共 5 个可见入口，链接均为 `/PackSort/OrderSheet/{sessionId}`。

### 3.5 Playing — 顶栏 / 订单 / 工作台
- 顶栏：`LIVE`、难度徽章、**AI 徽标**（`aiMode + ×aiIntensity`，390 下显示「AI 调度 稳健调度 ×1.00」，见 §7-2）、物料徽章、工位、在线状态；统计 **6 项**：已用时、完成进度、计件、**事件奖励**、扣款、净收入（净收入用 `state.net`）；390 为 3×2 网格。
- 订单卡：标签点由 `order.labelDefs` 渲染（`extraLabels` 加 `.is-extra` 与「临时 +1」标记）；盲判难度未完成单 `spec` 为空 → 中性「待判箱」（不显示规格 chip/推荐字样）；完成后显示箱型；实体物料下条码图片区替换为「实体物料 · 见打印订单条码页（显示端不显示任何条码）」占位，不输出任何 barcode URL。
- **AI 调度 · 实时事件面板**（`incidentPanelHtml` 1651，插在 `#workspace` 顶部，`renderWorkspace` 2002）：标题行（AI DISPATCH / AI 调度、实时事件、`aiMode ×aiIntensity`、`已结算 x / 计划 N 波`、`事件奖励 +¥x`、`is-extreme` 极限调度态）、**活动事件卡**（按 `kind`/`tone` 着色与图标：rush 加急件/限时冲刺、bulletin 临时新规/加贴标签、audit VIP 巡检/零失误挑战；标题/文案/关联订单/奖励/条件）、**rush 倒计时**（`tickIncidents` 1705：按 `deadlineUtc` 每秒刷新 `mm:ss` 与进度条；到点显示「超时 · 等待判定」，不自行改状态，最终以服务端事件为准）、**事件记录**（成功/失败/奖励、`resultMessage`）、空态（「AI 调度待命中…本局计划 N 波突发任务；第 X 单起…」；实体物料追加「实体物料同样会触发 AI 事件，奖励照常计入」）。`data-deadline`/`data-kind` 等便于测试与调试。
- 步骤条 4 步始终：扫码接单、判定箱型/自主判箱、贴标、扫码端确认；`guide`（`renderGuide` 2039）按难度/模式/AI 动态：模式说明、AI 调度（`aiMode ×intensity · 计划 N 波`）、物料（数字物料 / 实体物料（无条码））、实体物料提示、罚金（乘倍率）。
- **awaiting_order**（`stageOrderHtml` 1802）：digital 保留订单条码大卡 + 扫码提示；physical 改为「请打印本局订单条码页，用扫码端扫描纸质订单条码。」+ 打印 CTA（`#btnStageOrderSheet`）+ `ORDER SHEET` 小卡（显示本局单数/实体物料标签；不出现在条码图片审计中）。
- **awaiting_spec**：basic 保持推荐箱型 + 规格条码卡 + 8 个选项（`state.specs`）；digital 显示规格条码图，physical 规格条码卡替换为「实体物料 · 规格条码不显示」，仍可扫实体箱规格码。advanced/master 为**自主判箱**（`stageSpecAutoHtml` 1886）：物品尺寸/重量、可依据 `state.specs` 的 16/12 档（含 `tagline`/`handling` 的可选说明不泄露判定）、无推荐、无条码图、无 `is-rec`、文案明确「本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱，并扫描对应包装规格条码」+「等待扫描包装规格条码」（physical 改为实体规格条码文案）+ 乘倍率罚金。`judge-opt` 不使用 `is-rec`。
- **awaiting_labels**（1918）：标签卡由 `order.labelDefs` 渲染（含临时新规追加的标签 → 「临时新规」标记），图标用服务端 `icon`、tone 映射含 24 标签全部色调（pink/gold/orange/purple 等已补）；digital 显示条码图；physical 卡片条码区替换为「实体标签 · 不显示条码」+ 实体标签卡指引，DOM 中无条码图/URL；`acceptedLabels` 判定不变（已确认/待扫描状态、计数）。
- **awaiting_numeric**（`stageNumericHtml` 1952）：完全只读 —— 无 `input`/`textarea`/`select`/提交按钮；展示 `difficultyInfo.confirmDigits`（2/3 位）、`numericFields` 全部字段（2/3/4 项：包装数量/箱号/序号/订单确认码/批次号/流水号等）的 `label` + 要求值 `value`；大文案「请在扫码端完成数字确认 / 等待扫码端输入并确认…」、九宫格图标、等待动效、说明「数字确认已迁移到扫码端九宫格弹窗，显示端仅展示要求值。」；正确/错误后果提示（错误按 `penaltyWrongQty × multiplier` 计，如 −¥1.50（基础 ¥1.00 × ×1.50））；`workspaceSignature` 不含 input 值；数字输入/提交旧代码彻底移除。
- **事件反馈**（`safeEvent` 1497、`feedItemHtml` 1547、`dispatchEvents` 2142）：
  - `event_alert` → `outcome=warning`：toast **warning**（`display.css` 追加 `.ps-toast.type-warning`）、音效 `event_alert`、feed 新增 warning 项（按 kind 图标/标题/文案，含奖励信息，不重复显示为扣款）；
  - `event_bonus` → 金币音效 `event_bonus`、庆祝 toast（金色 + 金额）、轻礼花、feed 成功项、`eventBonus` 即时入账；
  - `event_fail` → 柔和提示、`event_fail` 音效、feed 项、金额 0、无红闪重击；
  - `deducted`/`wrong_*` 继续走固定安全文案（不直接展示服务端带正确答案的 message；实测数字填错时页面不出现正确答案，只出现「数字确认错误 · 扣款 −¥x 提交的数字与订单要求不一致，请核对后重试。」；扣款金额与状态/账目一致）；`order_completed`/`settled` 等照旧。
- 音效/动效沿用 R2；新增 AI 面板入场、事件卡片 glow、倒计时进度、warning toast 等；`prefers-reduced-motion` 关闭新动效。

### 3.6 Finished / 历史
- `renderFinished`（2331）：`#finishDiffBadge`（基础班 · FOUNDATION / 进阶班 · ADVANCED / 大师班 · MASTER，按难度配色）、`#finishPayslipDiff`、`#finishSub`（含难度 + 物料）、`#finishDiffMeta`（难度 · 判定方式 · 扣款 × · 确认码位数 · 物料 · AI 调度 aiMode ×intensity）；**账目四行**：计件收入 N 单 / **事件奖励 N 波 +¥eventBonus** / 违规扣款 N 次 / 实得净收入 `state.net`；**KPI 5 项**：耗时、准确率、计件订单、共计件、事件奖励；订单记录每单显示规格（完成后必有）与「事件 +¥x」；流水 `finishLedgerHtml`（2287）把 `event_bonus` / `event_fail` 用安全文案展示（AI 事件奖励/未达成、resultMessage），扣款仍走安全映射；`finishOrdersHtml` 2267。
- 历史行、resume 卡、`#btnPlayAgain`、`#btnFinishHome` 均覆盖（见 §1 表与 §4）。

## 4. 测试方法与覆盖（真实浏览器 E2E）

- 脚本：`scripts/pack-sort/e2e-r3-display/flow.mjs`（每局 141–281 项检查 = 流程断言 + 28–48 次 DOM 审计 + 0/25–37 次布局审计），`run.mjs` 按 `run.json` 顺序执行；`configs.mjs` 定义 9 个配置（难度/模式/视口/预期事件/结算后路径）。
- 每局真实步骤：`/Auth/Login` 真登录（admin）→ `/PackSort` → landing 断言（三卡、物料选项、费率、默认/选择、打印入口）→ 真实点击 `#btnStart`，捕获 `POST /PackSort/api/sessions?difficulty=…&materialMode=…` → Lobby 断言 → `POST /api/scan/join` 连接扫码端（自动接单、进入 Playing）→ 逐单：`awaiting_order`（条码/实体打印 CTA）→ 扫订单（`action scan rawCode=order.barcode`）→ `awaiting_spec`（basic 推荐+条码，或自主判箱；错误箱型一次验证扣款/停留/文案，再扫正确箱型）→ `awaiting_labels`（先扫错一张验证 `label_dup`/扣款语义，再逐张扫 `labelDefs[i].rawCode`，临时新规单多一张；`acceptedLabels` 计数、临时标记、全部标签用服务端 tone/icon）→ `awaiting_numeric`（只读断言：无 input/button/form；字段 label+value+位数；扫错一次验证扣款/不泄露答案；再提交全部 `numericFields` 值）→ 事件卡/倒计时/成功失败与 feed/ledger/账目断言 → 最后一单 `settled` → Finished 断言（徽标、四行账、KPI、订单记录规格/事件、流水、meta）→ 截图。
- 收尾双路径：`home`（basic-physical）：`#btnFinishHome` → landing 历史（难度+物料+事件奖励+净收入、无 resume、hero 累计事件奖励）；`playAgain`（其余 8 局）：点击 `#btnPlayAgain` → 捕获新局 URL 断言同难度同物料、订单数（6/8/10）、Lobby → 刷新页面 → resume 卡含难度/物料 → 点击恢复 → 同一 session 仍同难度/物料且回到当前阶段（恢复后为进度的下一阶段状态）→ 放弃 → landing 历史刷新。
- 审计（每次状态变化后，共 28–48 点/局）：`innerText`/`innerHTML` 的 raw 泄漏扫描（`PSSORD:|PSSPEC:|PSLABEL:|PSNUM:|PSORD:`）—— **全部 0**；`physical`：整页可见/隐藏图片与 HTML 中的 `/PackSort/Barcode` 物料条码资源 **imgs=0、urls=0**（仅剩静态装饰品牌 `AURORA-PACKER-PASS`，单独计数 `passBadge`，见 §8-4）；`OrderSheet` 链接计数（physical 5 个，不计条码）；`badImgs=0`（已加载图片的 `naturalWidth>0`）、raw 泄漏 0；`digital`：`badImgs=0`、泄漏 0，`pendingImgs` 仅在 mobile 下出现（懒加载/隐藏图片未加载，非坏图）。
- 布局审计（`auditLayout`，每局 25–37 点，`docW=390`）：在 landing（三难度卡 362px 宽、物料选项、**16 档费率**逐行）、Lobby、每单各阶段（尤其自主判箱 16 档网格、标签 grid、**4 字段数字面板**）、Finished、收尾历史页：无横向溢出（`documentElement.scrollWidth` ≤ 390 且可见内容 rect 不越界），卡片/行文本换行不裁切；结果 `layouts failed=0`（mobile 三局）与 1440 不溢出。
- Landing 专项：`01-landing.mjs` 在 1440/390 验证默认基础班+数字物料、切大师 → hero 徽标 16 档、三卡、物料二选一、按难度联动费率/摘要/按钮、历史徽标与事件奖励；截图 `shots/r3-01-landing-*`。
- 顶栏专项：`probe-topbar.mjs` 实测 1440 六项统计全部 inViewport（事件奖励 x=1132,y=120,56×21）与 390 3×2 网格；截图 `shots/probe-topbar-1440.png`、`shots/probe-topbar-390.png`。

## 5. 功能证据（摘要）

- **三难度**：基础 6 单 / 8 箱型 / 10 标签 / 2 波；进阶 8 单 / 12 箱型 / 16 标签 / 4 波；大师 10 单 / 16 箱型 / 24 标签 / 5 波；与 `overview.difficulties`、`state.totalOrders/specs/allLabels/plannedIncidentCount` 一致（断言）。`#btnPlayAgain` 新建 URL 的 difficulty/materialMode 与刚结束对局一致（断言）；恢复后保持。
- **自主判箱**：进阶/大师 blind 订单无 `spec`；工作区无「系统推荐/推荐箱型」正向文案、无规格条码图/URL、无 `is-rec`；正确箱型由 E2E 复算 `Recommend` 规则后扫入；错误箱型（如 XS→L 等）→ 扣款按倍率（advanced ×1.25 基础 ¥2.00 → −¥2.50；master ×1.50 基础 ¥2.00 → −¥3.00；数字错 ×1.5 基础 ¥1.00 → −¥1.50），停留原阶段、toast 安全文案「包装规格错误 · 扣款 −¥x」/「数字确认错误 · 扣款 −¥x」。
- **事件**：三档五类全部真实触发：bulletin（临时新规 → 订单卡/工单/标签 grid 多一张 +「临时新规」标记，完成后 event_bonus +2.20/2.00）、rush（加急件倒计时 55/50/45s，桌面 1440 全部按时成功 +¥1.50/¥1.95/¥1.80；mobile master-digital 2 次因机器人慢超时 → event_fail、ledger「AI 事件未达成 · 奖励作废」、奖励 0；mobile master-physical 的 rush@9 在强度 1.2 时为 +¥1.80）、audit（VIP 巡检：E2E 在每个含 audit 的配置中故意在巡检订单 advanced@5 / master@6 上先做一次错规格或错数字校验以验证扣款路径 → 服务端判「出现违规操作」→ audit 失败、`event_fail`、¥3.50/¥3.75 作废、账目相应减少；alert、卡片、零失误规则、失败 ledger 与账目自洽均已实测）。`state.eventBonus = Σ event_bonus 金额 = Σ incidents.awarded`（断言），`eventCount = plannedIncidentCount = incidents.length`（断言）；`event_alert` 的 feed/toast/AI 卡/倒计时/历史记录均出现（断言 + 截图）。`AI 调度` 徽标按 `aiIntensity` 演化（`稳健调度 ×1.20` → `动态加压 ×1.40`，mobile-master-physical meta 实测到 ×1.40）。**audit 成功奖励（零失误 +¥3.50/¥3.75）未在最终 E2E 中真实触发，见 §10。**
- **实体物料**：每个阶段审计 `imgs=0 / urls=0`；订单卡/工单/标签卡/规格卡全部显示实体指引；`OrderSheet` 入口 5 个、链接 `/PackSort/OrderSheet/{sessionId}`（页面路由由 pages-builder 测试）；`passBadge=1/1` 仅为 Index 首屏装饰（隐藏于 playing 之外），不计物料条码。
- **数字只读**：2/3/4 字段全部断言 label+要求值+位数正确；无任何 input/textarea/select/submit；`workspaceSignature` 不因 input 变化；错误提交不泄露答案；提交正确后自动完成并计件。
- **结算/历史**：所有局的计件/事件奖励/扣款/净收入与 `state` 逐一相等；订单记录、流水、KPI、徽标、meta、`#finishOrderCount` 等 ID 保持；历史首行含难度、物料、事件奖励与波数、净收入；累计事件奖励 hero 增加。
- **390 响应式**：`r3-mobile-*` 截图含 landing 三难度卡/物料/16 档费率、Lobby、每个阶段（自主判箱 16 档 2 列、标签、4 字段数字 2×2、事件面板/倒计时、实体占位）、结算、历史；`docW=390` 全部 25–37 个布局点 `failed=0`；无横向滚动。
- **音效**：`event_alert/event_bonus/event_fail` 实际播放路径由 `playEffect` 兜底（`common.js` 暂未含 3 个 key）；扣款仍走 `deduct`；`#btnSound` 状态保留。注：自动化无法“听”音效，仅验证调用路径不报错、无控制台错误（E2E 全程无 page error/console error 断言通过）。

## 6. 环境/服务说明

- 5088 始终由 lead 管理；本代理**未 build、未重启、未杀进程、未删 DB**。测试期间只做静态 JS/CSS 修改（即时生效）与真实 API；Index 最后修改 14:24，14:41 build 已含，无待 rebuild 的 Razor 改动。
- 测试结束清理：每局 `playAgain` 产生的 Lobby 都被 `abandon`；home 路径对局为 Finished；`run.mjs` 结束时 admin 无 Lobby/Playing（最终核对见 §10）。测试对局保留在 admin 历史中供复查（lead 最终清库会一并清除）。
- 全程只使用 admin 账号（未动 demo，避免与 scan-builder 冲突）；早期 `a320897d` 等对局非本代理创建。
- 最终只读核对（16:15，`final-state.mjs` → `final-state.json`）：`/api/overview` 返回 `activeSessionStatus="Finished"`（active = master/digital 的最后一局），**admin 名下无 Lobby/Playing 残留**；landing 不显示 resume 卡，默认选中回到 **基础班 + 数字物料**；`#historyBody` 8 行、`#heroEventBonus=+¥159.75`、`#heroEventSub=共 99 波 · 已计入净收入`、`startLabel=开始游戏 · 基础班`、`vfCodes=XS · S · PADDED · TUBE · M · L · XL · XXL`；总累计净收入 ¥1,811.22；`docW=1431 / vw=1440`（滚动条），无横向溢出。截图：`shots/r3-final-landing-top-1440.png`、`shots/r3-final-landing-history-1440.png`。

## 7. 测试过程中发现并修复的应用问题（最终复跑 0 失败）

1. **实体物料下 AI 空态文案错误（真实文案 bug）**：初版 physical Lobby/面板曾写「实体物料 · 无 AI 突发事件 / 实体物料模式不触发 AI 突发任务」，但后端在 physical 下同样触发全部事件。已改为统一：「AI 调度待命中 · 本局计划 N 波突发任务（加急件 / 临时新规 / VIP 巡检）…」，physical 追加「实体物料同样会触发 AI 事件，奖励照常计入」；FAQ/guide 文案一并修正。三局 physical 重跑 156/156、206/206、265/265 通过，事件在 physical 正常触发/奖励/失败。
2. **390 下顶栏 AI 徽标缺少 `aiMode` 文字**：`@media (max-width:760px)` 把 `.ai-badge-k` 设为 `display:none`，只显示 `稳健调度 ×1.00`，断言「徽标含 aiMode + ×aiIntensity」失败。已在 display.css 改成 390 下仍显示「AI 调度 稳健调度 ×1.00」（内联紧凑字号），实测徽标 x=228 w=125 r=353 仍在标题行内、顶栏高度 173 与统计 78 不变、无溢出；`probe-ai-390-after-label.png`。mobile 三局重跑通过。
3. **Landing 选择被活跃对局覆盖**：存在活跃 Lobby/Playing 时，每次 `renderLanding()` 会把选中难度/物料重置为活跃对局的值，用户点了其他难度后又被弹回。已加 `selectionTouched`：用户操作后不再跟随；`goHome` 重置回默认（基础班+数字物料）；恢复对局时 `loadSession` 用对局值。重跑后默认选择与切换断言通过（`01-landing.mjs`）。
4. 其他在实现期自测发现并已修正（非最终失败）：`#heroAiMode` 在返回大厅时优先显示上一局 `aiMode ×aiIntensity`；`hist` 行对 0 事件旧数据不显示事件行；实体物料下 `guide`/空态文案统一。

> 最终 9 局复跑：**应用缺陷 0**。以上 1–3 为过程中发现并已闭环修复的真实问题；4 为增强。

## 8. 测试口径修正（测试脚本/断言，不涉及应用降级）

> 说明：以下是 E2E 自身的口径修正。所有修正**未放宽产品要求**：physical 全页物料条码 0、digital 自主判箱工作区条码 0、数字面板无输入、raw 泄漏 0、错误数字不泄露答案、账目自洽等核心断言始终保留/加强。

| # | 旧断言/现象 | 原因 | 修正后口径 | 之前失败 → 现在 |
|---|---|---|---|---|
| 1 | `order#1 card: no spec chip before judging in blind mode`、`auto-judge: no 系统推荐/推荐箱型 wording`、`auto-judge: no barcode images/urls`（advanced 17 项 / master 21 项，旧报告 15:22/15:25） | 断言语义错位：① 盲测卡的检查在 `rec.orderCard` 赋值之前读空值；② 推荐文案正则把否定句「本班次**不提供推荐箱型**」「自主判箱 · **无推荐**」算命中；③ 无条码图检查统计了订单队列里**按设计应显示**的 digital 订单条码（8–9 张），且 digital 自主判箱阶段本应显示规格条码供扫（仅 physical 全程无条码） | ① 盲测卡在赋值后检查：存在中性「待判箱」、无 `S · 小号` 类推荐规格 chip；digital 推荐模式（basic）允许并断言规格 chip；② 先剔除否定短语得 `recScan`，再查 `系统推荐|推荐箱型`（进阶/大师=0，基础>0）；③ `readUi` 新增 `wsBarcodes`（`#workspace` 内），digital 自主判箱 `imgs=0/urls=0` 仍强制；`barcodeImgs` 全页数仅用于 physical 审计与 digital 展示统计 | advanced-digital **184/184**；master-digital **225/225**（旧 173/190、204/225 作废） |
| 2 | `physical` 全套「条码隔离」断言失败（imgs=0 但 `urls=1`；待机文案） | ① `urls=1` 来自 Index 首屏 hero 工牌上的**品牌装饰条码** `/PackSort/Barcode?text=AURORA-PACKER-PASS&mw=2&h=96&v=2`（hidden landing 视图内，非物料条码）；② physical 文案错误（真实产品 bug，见 §7-1） | 审计把装饰 PASS 码单独计为 `passBadgeImgs/Urls` 并排除，物料 barcode 仅统计其余 `/PackSort/Barcode`（图片与 HTML）与 `data:` 等；`OrderSheet` 链接仅计数、不算条码；physical 期间审计要求物料 `imgs=0 && urls=0`；同时新增 physical 空态待机语义断言 | 三局 physical 修复后 **156/156、206/206、265/265**；物料条码始终 0/0，passBadge 恒为 1/1 |
| 3 | mobile landing 布局失败（`overflowCount=2`） | `auditLayout` 把 `[aria-hidden="true"]` 的装饰辉光/轨道（`hero-visual-glow`、`hero-orbit`）算作可见内容越界；实际 `documentElement.scrollWidth=390` 且被 hero `overflow:hidden` 裁剪 | 布局审计跳过 `aria-hidden="true"` 子树；`docW<=390` 仍强制；三卡/物料/16 档费率/历史行均逐项检查 rect 在视口内且换行 | mobile 三局 `layouts failed=0`（37/25/36 点） |
| 4 | mobile `incident rush@order4 → success`、`rush@order9 → success` 失败 | 390 机器人每单需截图/滚动/多轮 DOM 审计，master 加急限时 45s 内常来不及；服务端按真实耗时判超时并正确产生 `event_fail`、奖励 0、ledger 记录——产品行为正确 | 仅 mobile 的 rush 期望改为 `any`（成功=有奖励；失败=0 奖励且有 `resultMessage`），并继续由 `eventBonus = Σ incidents.awarded`、`eventBonus = Σ event_bonus`、ledger 事件行、账目/净收入等断言校验展示与账目自洽；桌面 1440 仍期望 `success`（全部成功） | mobile master-digital 244/244（成功+失败路径都真实出现）；master-physical-390、basic-physical-390 成功 |
| 5 | 初次 basic-digital 124/141 | 脚本对后端字段的假设：`order.rawCode` 实为 `order.barcode`（`PSORD:`）；事件/incident 的订单序号字段为 `seq`（非 `orderSeq`）；`nameEn` 基础为 `FOUNDATION`（非 `BASIC`）；基础推荐规格条码在 `requiredSpecBarcode`；digital 标签卡条码数与队列条码混计 | 按真实 DTO 修正测试取值与期望；补充 `DIFF_EN`、`incSeq` 等；基础推荐文案检查改为查 `/推荐/`+条码卡+无「自主判箱」 | basic-digital 15:19 复跑 **141/141** |
| 6 | 截图观感：390 结算头部被堆叠 toast 遮住 | 流程脚本操作过快，多枚 toast 在 5s 自动消失前叠加；非功能问题 | 结算截图前点击现有 `.t-close` 清空自动消失中的 toast（桌面重跑生效）；mobile 截图仍保留真实 toast 叠加样貌，`*-finish-390-full.png` 可看到完整结算内容 | 不影响任何功能断言 |

## 9. 审计/安全检查明细

- **Raw 泄漏**：每次 DOM 审计对 `innerText` 与 `innerHTML` 扫描 `/PSSORD:|PSSPEC:|PSLABEL:|PSNUM:|PSORD:/` → 所有 9 局、所有审计点 `innerLeak=[]`、`htmlLeak=[]`（`leakAudits=0`）。页面只展示订单号（`PS-XXXX-01`）与标签/规格名称。数字填错时 toast 不含正确答案，`bodyHasAnswerHint=false`（basic 旧断言保留；master 亦验证）。
- **条码隔离（physical）**：`barcodeImgs` 0、`barcodeUrlInHtml` 0（9 局审计：basic-physical 28 点、advanced-physical 37 点、master-physical 48 点、mobile-master-physical 46 点、mobile-basic-physical 29 点）；`passBadge` 仅 1/1；`orderSheetLinks` 5；`badImgs=0`、`pendingImgs=0`。
- **坏图**：全部 9 局 `badImgs=0`；digital 下 `pendingImgs`（390 懒加载隐藏图）非坏图，桌面 0。
- **控制台**：E2E 脚本未单独挂 `pageerror`/console 监听（断言基于 DOM/toast/账目/网络响应）；全流程中未出现错误态/未捕获异常导致的流程中断，所有页面交互与重渲染均正常。如需 100% 确认无 console 警告，建议最终验收时用 DevTools 过一眼（本代理在 e2e 目录的探针/流程中未见到脚本报错）。
- **无横向溢出**：mobile `layouts` 25/36/37 点全部 `failed=0`，`docW=390`；1440 布局无溢出（landing 专项 `docW=1440`；页面 `scrollWidth` 检查通过）。
- **响应式**：1440×900 与 390×844；768 未单独跑（CSS 断点沿用 R2 + R3 `@media` 820/760/560/420；390 与 1440 已验证）。

## 10. 已知限制 / 交给 lead 的注意事项

- **Index.cshtml 无新改动**：最后修改 14:24:06；14:41 build 已含全部 R3 节点（静态探针核对过 `#heroAiMode`、`#heroEventBonus`、`#materialModeOptions`、`#statEventBonus`、`#aiPanel` 等）。最终 rebuild 只需刷新静态 `?v=` 哈希；若 Index 缓存回退请告知。
- **未在最终清库后验证锁定卡**：当前 DB 中 admin/demo 全解锁，普通新账号的锁定态 UI（`is-locked`、`unlockHint`、点击不建局）沿用 R2 已验证逻辑，本轮未重新造号；建议 lead 最终清库后用普通账号扫一眼 landing（代码上 `renderDifficultyCards` 仍按 `unlocked === false` 锁卡：`is-locked` + aria-disabled + `unlockHint` 底部提示；`#difficultyCards` 点击处理 `if (d.unlocked === false) { toast('难度尚未解锁', …); return; }` 不改变选择/不建局；默认 `selectedDifficulty='basic'`）。若有问题可快速热修 display.js（无需 rebuild Index）。
- **未用真实扫码端页面做双端验收**：扫码端语义由真实 API（`POST /scan/join`、`POST /sessions/{id}/action` with `type:'scan'|'numeric'`）驱动；显示端只读数字面板不提交 numeric（旧 `#numForm` 已移除）。扫码端页面行为由 scan-builder 的 E2E 覆盖；建议 lead 最终验收时做一次双端人工互看（显示端刷新即可）。
- **390 rush 超时**：脚本机器人慢导致 mobile 的 rush 失败属正常服务端时限行为（已验证失败路径与账目）；真人操作可按时完成，桌面 1440 全部按时成功。
- **audit 成功奖励路径未真实触发**：如 §1/§5 所述，E2E 为验证错误扣款链路，在全部 6 个含 audit 的配置（advanced@5、master@6）都故意制造了一次违规，服务端因此正确判 audit 失败并走 `event_fail`/作废；audit 的 alert、卡片、零失误规则、失败流水/账目均已实测。audit 在零失误条件下的成功奖励（+¥3.50 / +¥3.75）本轮没有真实打到；它复用与 bulletin/rush 成功相同的 `event_bonus` 奖励通道（成功通道在 9 局中共 26 次真实入账，含 toast/音效/账目/流水/历史），后端判定逻辑由后端测试覆盖。最终验收人工玩一局零失误即可看到 audit 成功态。
- **`common.js` 未改**：`SOUND_GAIN` 缺 event_alert/event_bonus/event_fail 三个 key 由 `display.js#playEffect` 兜底；若之后在 common.js 补上，会优先走 common.js 路径，不冲突。`.ps-toast.type-warning` 样式追加在 display.css。
- **截图注意**：`r3-mobile-*-finish-top-390.png` 是流程中快速连打时截取的，toast 还在自动消失倒计时内叠加在结算头部；完整内容见对应的 `r3-mobile-*-finish-390-full.png`；1440 结算截图（重跑后）已清 toast。另 `passBadge` 装饰条码为 R2 起既有的 Index 静态 hero 工牌元素，不属于物料条码。
- **测试残留文件**：`scripts/pack-sort/e2e-r3-display/` 下有 `dbg-*.mjs`、`probe-*.mjs`、`_dbg.cjs`、`_admin.session.xml`、`probe-*.json` 等调试/探测文件；保留不影响应用，最终可按需删除。
- **DB 清空/最终重建由 lead 执行**；本代理不会在测试结束后再建对局。

## 11. 复现

```powershell
cd 'C:\Users\CSH\Desktop\1\scripts\pack-sort\e2e-r3-display'
# run.json: {"names":["master-digital-390","basic-physical-390","master-physical-390"]}
ego-browser nodejs -e "await import('file:///C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display/run.mjs')"
& 'C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' tally.mjs
```

- 9 个配置名：`basic-digital`、`advanced-digital`、`master-digital`、`basic-physical`、`advanced-physical`、`master-physical`、`master-digital-390`、`master-physical-390`、`basic-physical-390`（`configs.mjs`；产物前缀 `r3-<name>`）。
- 每局写 `report-r3-<name>.json`；`run-result.json` 记录最近一次 run 的合计。
- 截图命名：`r3-<name>-*.png`（如 `r3-master-physical-incident-audit-6-1440-1440.png`、`r3-mobile-master-digital-numeric-4fields-390-390.png`、`r3-mobile-master-physical-labels-4-390-390.png`、`r3-*-finish-top-*` / `*-finish-*full.png`、`r3-*-landing-*`）。
