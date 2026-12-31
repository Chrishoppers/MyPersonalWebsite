# AURORA PACKFLOW · R4 显示端 E2E 验收报告（display-r4 / task-22）

> 生成时间：2026-12-31 18:05（Asia/Shanghai）｜测试对象：`http://127.0.0.1:5088`（开发环境，真实 ASP.NET Core 进程 + SQLite `App_Data/packsort.db`，R4 后端 PID 30184）｜真实 Chromium（ego-browser，headless 任务空间 `pack-sort-r4-display`），桌面 1440×900、移动 390×844。
> 被测改动文件：`Views/PackSort/Index.cshtml`、`wwwroot/pack-sort/js/display.js`、`wwwroot/pack-sort/css/display.css`（未改 `common.js` / `scan.*` / 后端 / Print / Admin / OrderSheet；`PS.voice` 为 lead 在 R3 之后预置）。

## 1. 结论

| 套件（真实浏览器，全部通过 HTTP API + UI 驱动） | 脚本 | 报告 | PASS | FAIL | 截图 |
|---|---|---|---:|---:|---:|
| Landing / 三物料 / 三时长 / 三档卡 / 限时榜 / 历史（1440） | `flow-landing.mjs` | `report-r4-landing-1440.json` | 44 | 0 | 6 |
| goods + 5 分钟 + basic 全流程（1440） | `flow-goods.mjs` | `report-goods-1440.json` | 183 | 0 | 17 |
| 5 分钟限时超时自动结算 → Finished（1440） | `flow-timeout.mjs` | `report-timed-out-1440.json` | 42 | 0 | 10 |
| R3 回归：untimed digital basic 6 单 + untimed physical basic（1440） | `flow-regress.mjs` | `report-regress-1440.json` | 25 | 0 | 16 |
| 移动端 390×844：Landing / 限时榜 / goods Playing / 超时 Finished | `flow-mobile.mjs` | `report-mobile-390.json` | 10 | 0 | 6 |
| **合计** | | | **304** | **0** | 54 张 PNG 在 `shots/`（含 probe 辅助图） |

**无未解决的产品缺陷；未发现后端 bug。** 测试期间发现并修复 2 个显示端问题（均已在最终运行中验证）：① goods 订单队列卡片被 flex 压缩到 ~50px 导致条码被裁切（P0，lead 目检确认）；② 超时收工时评级文案仍写「通关」类措辞（改为「限时收工」口径）。其余中途失败均为用例断言/取样时序问题（见 §6 归因），未改产品逻辑。

## 2. 环境与复跑

```powershell
# 仅 Node 不在 PATH，需用运行时自带 node 做语法检查
& 'C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' --check wwwroot/pack-sort/js/display.js
# 运行（ego-browser CLI；任务空间 pack-sort-r4-display 自动重登录 admin/admin123456）
ego-browser nodejs -e "await import('file:///C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r4-display/flow-goods.mjs')"
```

- 目录：`scripts/pack-sort/e2e-r4-display/`
  - `lib.mjs`（R4 适配：`getPage` 存活页探测、`ensureAdminLogin`、API 封装、DOM 审计 `audit()`、`readLobby/readUi/readFinish`、`armCreateCapture` 捕获真实 `POST /PackSort/api/sessions` 的 body/url、语音探针注入）。
  - `r4help.mjs`（断言记录器 `makeChecker`、语音探针 `installVoiceProbe`/`voiceSnap`、Landing/限时榜读取与比对 `compareLeaderboard`）。
  - `flow-landing.mjs`、`flow-goods.mjs`、`flow-timeout.mjs`、`flow-regress.mjs`、`flow-mobile.mjs`（可独立复跑；每次新建独立 session，不重置/不删库）。
  - `set_deadline.py`（仅测试用：把测试 session 的 `DeadlineUtc` 调到 now+14s / 过去；不改产品数据语义）、`_r4_db.py` 为 backend-r4 的只读/过期辅助脚本。
  - `report-*.json`（每项检查的名称、PASS/FAIL、详情、context 样本）、`_run-*.log`（运行日志）、`shots/`。
- 数据为共享开发库：`admin` 账号同时被 lead/backend/scan 的 E2E 使用，因此榜单与历史含多轮并发样本（全部玩家名 `admin`，`isMe` 对 admin 行均为 true）。用例的所有断言均按「当次 API 返回」动态比对，不依赖固定名次。

## 3. 交付内容与代码落点

### 3.1 货品 108 / 三档动态（`Index.cshtml`、`display.js`）
- Landing 三档卡全部读 `overview.difficulties[]`：`itemCount` 36/73/108、`specCount` 8/12/16、`labelCount` 10/16/24、`ordersPerRound` 6/8/10、`timedOrderTarget` 24/30/36；费率卡、规格区、历史/统计动态。静态兜底文案同步为当前数值（不再出现 27/36 件、12 档、24 张等旧口径）；全仓 grep 无 R3 遗留硬编码。
- 历史/统计/费率展示沿用 R3 动态逻辑，另见 §3.4 限时徽章。

### 3.2 第三物料模式 `goods`（仅商品条码）
- Landing 物料选择新增第三项 `data-material-mode="goods"`「仅商品条码」，三选一与 digital/physical 同风格；`selectionTouched`、活跃对局覆盖（`overview.activeSession*`）、`?session=` 恢复、创建 payload `{difficulty, materialMode:"goods", timeLimitMinutes}` 全链路；Lobby/Playing 顶栏/Quick Guide/AI 面板/操作日志均识别 goods。
- **只显示商品条码**：`order.barcode/barcodeUrl/requiredSpecBarcode/requiredSpecBarcodeUrl/labelDefs[].rawCode|barcodeUrl/allLabels[].rawCode|barcodeUrl` 在 goods 下均不渲染；订单队列卡片改为每单 `goodsBarcodeUrl`（`/PackSort/Barcode?text=PSSKU%3A<sku>...`），不显示订单条码；Step 1 主区渲染 `goodsBarcodeUrl` + 「PRODUCT CODE · 商品条码 / SKU · <sku>」，文案明确：接单前只显示每单商品条码；扫商品码接单后规格/标签由系统自动核对，若有数字项仅展示只读要求值、在扫码端九宫格确认。`OrderSheet` 入口仅 physical 可见（goods 下 `#railOrderSheet` 隐藏）。
- **goods 的后端状态机（backend-r4 最终版）**：`PSSKU:<sku>` 是唯一动作 —— 扫一次 = 接单 + 自动核对推荐规格 + 自动确认全部所需标签 → 有数字项进入 `awaiting_numeric`（显示端保持 R3 只读「要求值」+「请在扫码端完成」，无输入框、无任何条码 `<img>`、无空图/破图），无数字项直接完成并切下一单。因此正常流程**不会出现** goods 的 `awaiting_spec` / `awaiting_labels`；Step2/Step3 的「实体卡、无条码」界面仍由 physical 共用代码路径覆盖（见回归），goods 的 Step2/Step3 模板同样按 `isGoods` 走无条码分支。
- 实测审计（goods 全流程每个阶段）：条码图 src 全部为 `/PackSort/Barcode?text=PSSKU%3A...`，`PSORD/PSPEC/PSLABEL/PSNUM` 出现次数 0；空 `src`/无 `src`/`naturalWidth==0` 图片 0；`.digits-strip` 不出现；`allDigits` 为空；Step 4 无 `<input>`；`audit` 泄漏字段（`barcodeUrl` 等）0。
- 语音探针（真实 Chromium `window.speechSynthesis` 存在；测试仅包装 `speechSynthesis.speak` 以计数/捕获 utterance，仍调用原生方法；`PS.voice.speakEvent` 为真实执行）：goods 轮次 2 次 `event_alert`（#8 临时新规、#17 加急件）+ 2 次 `event_bonus` 均有 `window.__psVoiceLog` 记录（`ev:<sid>:<seq>`，spoken=true，text 为事件标题+正文、zh-CN）；按 `#soundToggle` 静音后的事件（加急件）`spoken=false, reason:"muted"`，无 utterance；恢复音效后奖励事件重新 spoken；每个事件 seq 逐条调用、无重复/无遗漏；首次进入/刷新以当前最大事件 seq 为基线不朗读历史。

### 3.3 限时模式 5 / 10 分钟
- Landing 新增 `#timeLimitOptions` 三选一（`data-time-limit` 0/5/10，默认 0）：主按钮/摘要条/难度卡提示联动（不限时 `ordersPerRound` 6/8/10 单；限时显示「限时 N 分钟 · 目标 24/30/36 单」）；`timeLimitMinutes` 纳入 `selectionTouched`、活跃对局覆盖、恢复对局与「再来一班」（实测 Play again 新建 Lobby `timeLimitMinutes=5, materialMode=goods, totalOrders=24`）。
- Lobby：限时徽章、`限时挑战：限时 5 分钟 · 目标 24 单。扫码端连接成功后才开始计时…`、预检清单/订单目标=24 适配；未 join 前不计时（`deadlineUtc=null`，`isTimed=false`→join 后为 true）。
- Playing 顶栏：`#statTimerLabel`「限时剩余」，`#statTimer` `mm:ss`；基于 `deadlineUtc` 与 `serverNowUtc` 校准（`clockBase.deadlinePerf = recv + (deadline - serverNow)`，`remainingSeconds` 兜底），每 250ms 仅更新倒计时文本；`≤30s` 时 `#statTimer`/`.stat-timer`/`#shiftTimedBadge` 加 `is-urgent`；归零显示 `00:00` 并触发一次 `pullStateOnce()`（`triggerTimedRefresh` 去抖 + 1.3s 重试）→ 服务端惰性结算 → 自动切入 Finished。离开 Playing/Finished/Home 清理定时器（切回 Landing 后计时器不再运行；`?session=` 刷新按 state 恢复）。untimed 维持「已用时」正向计时、无限时徽标、无 `is-urgent`。
- Finished：限时徽章「限时 5 分钟」（超时加「超时收工」）；`timedOut:true` 标题「时间到，本班次收工。」副标题「限时挑战结束 · 完成 X / Y 单，未完成订单不计件」；`Expired` 订单行显示「超时未完成 — 不计件 · 不参与净收入」、金额 `—`，不参与净收入加总；`event_fail`（如「AI 事件未达成 · 限时结束 … 奖励 ¥3.40 作废」）进账目明细；KPI 计件订单 completed/total、实得净收入与后端 `net/earned/eventBonus/deducted` 一致；提前完成（非超时）显示「限时挑战，收工。」+ 限时徽章 + 同配置「再来一班」。
- Finished 限时榜：`GET /api/leaderboard?timeLimit=<本局>&difficulty=<本局>&limit=10`；`rows.find(r => r.sessionId === state.id)` 命中 → 「第 N 名」+「5 分钟榜 · 基础班 第 N 名」+ 共 T 人上榜/净收入/完成单/耗时/超时标记，并展示 top3（高亮本行）；未命中/0 单 → 「未上榜」+ 说明并可「查看完整榜单」回 Landing（`[data-go-lb]`：回首页并切到对应榜单并刷新）。loading/失败降级不影响结算展示。
- 历史战绩：`recentRounds` 限时行加「限时 5 分钟 / 10 分钟」徽章（`hist-timed`），`timedOut` 行加「超时」（`hist-timeout`）；不限时行两者均无；超时行摘要「限时收工 · 完成 7/24 单 …」。

### 3.4 限时排行榜（Landing `#leaderboardSection`）
- 深色+琥珀克制面板：标题「限时榜 · 按净收入排名」，tabs 5 分钟榜/10 分钟榜（默认 5），难度 chips 全部/基础班/进阶班/大师班（默认全部）；数据 `GET /api/leaderboard?timeLimit=..&difficulty=..&limit=10`。
- 行：名次（前三金/银/铜 `.is-top1/2/3`）、玩家名（esc 转义）、难度/物料/限时徽章（超时行另有「超时」标）、净收入（主指标 ¥ 格式化）、完成单数 `X/Y`、评级 · 准确率、耗时；`isMe` 行高亮 +「我」标；摘要显示「N 分钟榜 · 全部难度 · 共 T 人上榜」/「我的名次：#R / 共 T 人」或「未上榜」；脚注 `rule`（按净收入降序；同分依次比完成单数、违规次数、完成时间）。
- 切换 tab/chip 局部重绘，带 loading 态；请求失败降级为错误空态不阻塞 landing（已用人为失败请求验证 `landing-leaderboard-error-1440.png` 与 landing 其余区域正常）；空数据空态「还没有限时挑战记录 — 选 5 或 10 分钟开一班，完成后即可上榜」（flow-landing 首轮在库内暂无记录时实测）。返回 Landing / 完成对局回首页（`goHome`）刷新榜单与历史。overview 与 leaderboard 并行请求、互不阻塞。
- 实测与 API 逐行比对（`compareLeaderboard`）：5/all、10/all、5/basic 等切换后行序/名次/玩家/净收入/完成单/耗时/徽章/高亮/摘要/规则均一致（landing 44 项含该项）；超时后返回首页，限时榜与历史同步出现本局（`landing-leaderboard-after-timeout-1440.png`、`landing-history-after-timeout-1440.png`）。

## 4. 关键 E2E 证据（摘自 report-*.json）

### 4.1 goods + 5 分钟 + basic（`flow-goods.mjs`，183 PASS / 0 FAIL）
- UI 点选 goods + 5 分钟 + basic → 「开始游戏」；捕获：`POST /PackSort/api/sessions?difficulty=basic&materialMode=goods&timeLimitMinutes=5`，body `{"difficulty":"basic","materialMode":"goods","timeLimitMinutes":5}`；响应 `sessionId=505fc5e33b124bbdb5b867c11be7b991`、`roomCode` 6 位、`scannerKey` 32 位、`state.totalOrders=24`、`deadlineUtc` 为 ISO UTC、`remainingSeconds≈300`。
- Lobby：goods 物料说明、限时徽章与目标 24 单、计时节（join 后才启动）；`#btnLobbyOrderSheet` 隐藏。join `POST /PackSort/api/scan/join {roomCode,key}` 后进入 Playing，倒计时 `<05:00` 且递减（最小采样 04:48→…）。
- Step1：`workspace` 仅 1 张商品条码图（`/PackSort/Barcode?text=PSSKU%3A...`）；队列 24 张全部 PSSKU 条码、懒加载；`wsText` 含「PRODUCT CODE」「商品条码」；`#railOrderSheet` 隐藏。
- 逐单驱动（API 动作 `{key, actionId, type:'scan', rawCode:'PSSKU:<sku>'}`；数字项 `{type:'numeric', values:{key:'<value>'}}`）：无数字项订单扫描即完成；数字项停在 Step4（`stage-numeric-ro`、`.num-ro-item` 显示「要求值」、`.num-wait-bar`「WAITING FOR SCANNER」、无 input、workspace 条码图 0）；数字提交后完成并切下一单。
- 期间事件：第 8 单 `event_alert`「AI 事件 · 临时新规」→ 第 9 单完成时 `event_bonus`（+¥3.40 到账）；第 17 单 `event_alert`「AI 事件 · 加急件」→ 完成时 `event_bonus`；共 2 次事件奖励、0 次 event_fail；语音 4 条记录（2 spoken true / 1 muted / 1 spoken true），`voiceSummary` 含 seq、type、title、text、spoken、reason。
- 完成 24 单后自动 Finished（非超时）：限时徽章、标题「限时挑战，收工。」、限时榜「第 N 名」+ top3、订单记录 24 行全部 done（金额正常）、账目=后端 net；「再来一班」新建 Lobby `{goods,5,basic,24}`；返回 / 首页后排行榜与本局历史行（「限时 5 分钟」「仅商品条码」）可见、`myRow` 与 API 一致。
- 语音静音场景：`#soundToggle` 关闭后新 `event_alert`（加急件）有 `__psVoiceLog` 记录但 `spoken=false, reason:"muted"`、utterance 计数不增；恢复开启后 `event_bonus` 再次 spoken。

### 4.2 限时超时自动结算（`flow-timeout.mjs`，42 PASS / 0 FAIL）
- 新建 goods+5min+basic（`?session=` 进入），完成 7 单（含第 8 单的 `event_alert` 临时新规待达成）；用 `set_deadline.py <sid> +14` 把 `DeadlineUtc` 调到 14 秒后并刷新页面（state 由后端返回：`remainingSeconds≈14`、`deadlineUtc` 更新），验证倒计时从 `00:14` 走到 `00:00`、`≤30s` 出现 `is-urgent`（`timed-urgent-1440.png`）、`00:00` 后 UI 自动 `refreshState` → `Playing → Finished`（从到点至 Finished 实测 14.66s 内完成；`finishDelayMs`、`minTimer`、`lastPlayTimer` 已记录）；期间未手工点击任何按钮。
- 结算样本（`report-timed-out-1440.json` → `stateAfter`）：`status:"Finished", timedOut:true, completedOrders:7, totalOrders:24, expired:17, remainingSeconds:0, net:46.10, earned:46.10, eventBonus:0, deducted:0, grade:"S", accuracyPct:100`；`event_fail` #41「AI 事件未达成 · 限时结束 · 限时结束，订单 #08「护眼智能台灯」的 AI 事件未完成，事件奖励 ¥3.40 作废。」；`settled` #42「限时结束 · 超时结算」；超时未达成事件奖励不计入 `eventBonus`（与 `net=earned` 一致）。
- Finished DOM：标题「时间到，本班次收工。」、副标题「限时挑战结束 · 完成 7 / 24 单，未完成订单不计件」、徽章「限时 5 分钟 · 超时收工」、评级 S 文案「零失误 · 限时收工」；KPI 计件订单 7/24、实得净收入 ¥46.10、共计件/事件奖励/扣款/违规与后端一致；订单记录 24 行 = 7 行正常 + 17 行「超时未完成」金额 `—`（`.order-row.is-expired`/类似，见报告）；账目明细含 event_fail 与 settled 流水；`#btnFinishOrderSheet` 隐藏。
- 限时榜结果（超时样本，净收入较低未入 top10）：`#finishLbPanel` 显示、pill「未上榜」、`is-unranked`「未上榜 / 暂未进入 5 分钟榜 · 基础班 前 10，下一班再来冲榜！」；另一份上榜样本（`rankedSample`：5 分钟榜基础班 第 1 名，共 21 人上榜，净收入 ¥177.60，24/24）验证 `is-ranked`「第 1 名 / 5 分钟榜 · 基础班 第 1 名 / 共 21 人上榜 · 净收入 ¥177.60 · 完成 24/24 单」与 top3 行；`?session=1bcb6d6e...` 复核（`timed-finished-ranked-1440.png`、`timed-finished-ranked-lb-1440.png`）。超时语音 `ev:<sid>:41` spoken=true（`event_fail` 被朗读）。
- 「再来一班」→ 新 Lobby `{goods,5,basic}`、24 单、`remainingSeconds=300`；返回首页：限时榜 5/all 出现本局 `is-me` 行（¥46.10、7/24、超时标、基础班/仅商品条码/限时 5 分钟徽章），历史首行含「限时 5 分钟」「超时」徽章及「限时收工 · 完成 7/24 单 … +¥46.10」；`history.n=8`、本局 `timeLimitMinutes=5, timedOut=true`。

### 4.3 R3 回归（`flow-regress.mjs`，25 PASS / 0 FAIL）
- **untimed digital · basic（6 单）**：UI 创建 body `{difficulty:"basic",materialMode:"digital",timeLimitMinutes:0}`；Lobby `totalOrders=6, isTimed=false, deadlineUtc=null`、无限时徽章；Playing「已用时」递增（无 `is-urgent`）；Step1 订单条码在（`PSORD:PS-XXXX-NN`，`wsText` 含「订单条码」）、Step2 规格条码（`PSSPEC:`×8 全部加载、无破图）、Step3 标签条码（`PSLABEL:`）、Step4 只读要求值（无 input）；驱动 2 单中第 2 单触发 `event_alert`（临时新规 #7）→ 完成得 `event_bonus`（#14），语音 2 条 spoken=true；计件/扣款/顶部数据正常；无泄漏、无破图。
- **untimed physical · basic**：Lobby 文案含实体物料说明、`OrderSheet` 入口可见；Playing「已用时」；全程 `barcode imgs=0`、`barcodeUrl` 泄漏 0、空/破图 0；`#railOrderSheet` 可见（physical 保留）；驱动 2 单仍触发 `event_alert` + `event_bonus`，语音 2 条 spoken=true；完成 2 单、abandon 200。
- 结论：R3 的 digital 全流程（订单/规格/标签/数字 + AI 三事件 + 语音新增）、physical 无条码展示与实体提示、OrderSheet 入口、untimed 计时均未回归。

### 4.4 移动端 390×844（`flow-mobile.mjs`，10 PASS / 0 FAIL）
- Landing：三物料/三时长/三档卡可见、主按钮在视口内；点选 goods+5+basic 生效（按钮「开始游戏 · 基础班 · 限时 5 分钟」）；限时榜 tabs/chips/10 行无行溢出；`document.documentElement.scrollWidth == 390 <= innerWidth+1`（订单队列为内部横向滚动器，`body.scrollWidth` 可更大，但页面不横滚）。
- goods Playing（`?session=` 恢复）：`#statTimerLabel`「限时剩余」、倒计时 04:58 在走、`#shiftTimedBadge`「限时 5 分钟」；条码仅 PSSKU（队列懒加载共 25 张含主区；空图/破图 0、泄漏 0）；队列卡片高度均 >80px（P0 压扁修复在移动端正常）；无横向滚动。
- 超时 Finished（`?session=9063f30a…` 恢复）：徽章「限时 5 分钟 · 超时收工」、17/24「超时未完成」行、限时榜区可见；无横向滚动。截图：`mobile-landing-390.png`、`mobile-landing-options-390.png`、`mobile-leaderboard-390.png`、`mobile-goods-playing-390.png`、`mobile-timed-finished-390.png`、`mobile-timed-finished-lb-390.png`。

## 5. 测试期间发现并修复的问题

| # | 级别 | 问题 | 修复 |
|---|---|---|---|
| 1 | P0 | goods 订单队列卡片 `.qc-main` 在窄列下仍为横向 flex，被压到 ~50px，条码被裁切/重叠（lead 截图确认） | `display.css`：`.order-card.is-goods` 下 `.qc-main` 列向、`.qc-right` 行内横排、卡片 `min-height:64px`、条码图高度收为 46px；修复后卡片 ~222px（211–227px），条码完整可见，1440 视口完整显示 4 张、滚动流畅；移动端卡片 >80px |
| 2 | P2 | 超时收工时评级文案出现「通关」字样（对超时场景不准确） | `display.js` 评级 meta：`timedOut` 时 S 级文案改「零失误 · 限时收工」，其余等级用限时口径描述；数据/API/榜单口径不变 |
| 3 | P2 | goods 文案原写「规格与标签请用实体物料卡」与后端最终状态机（PSSKU 一次自动核对规格/标签）不一致 | Landing 物料说明 / Quick Guide / Lobby / Step1 / AI 面板统一为：「接单前只显示每单商品条码；扫商品码接单后规格与标签自动核对，若有数字项仅展示只读要求值（数字在扫码端九宫格确认）」 |

## 6. 中途失败归因（均为用例/取样问题，非产品缺陷）

- `flow-goods` 首轮 141/39：① 断言「Playing Lobby 无 startedAtUtc」——后端 state 无该字段（时间以 `deadlineUtc/remainingSeconds/serverNowUtc` 为准），删该断言；② 「数字态唯一商品码」采样时 workspace 只渲染 Step4（条码图 0），断言改为「Step4 workspace 无条码图且界面唯一条码来源为队列商品码」；③ `#btnLobbyOrderSheet/#btnFinishOrderSheet/#railOrderSheet` 是带 href 的 `<a hidden>`，`audit.orderSheetLinks` 计入隐藏锚点——改用可见元素判定；④ Finished 订单列表首行是表头，`#finishOrderList > *` 多 1 行，过滤表头后 24 行；⑤ 限时榜 `isMe` 语义：并发样本全部玩家为 `admin`，top3 行均 `isMe:true`（API 如此），去掉「top3 不应有 is-me」的错误断言；⑥ `compareLeaderboard` 未先点难度 chip（UI 仍为 all 而比对 basic），先点 chip 并等 loading 结束；⑦ Play again 限时文案位于 `#lobbyDiffBanner`（非 flowText），断言改读 banner。修正后二轮 **183/0**。
- `flow-timeout` 前几轮 41/1：历史区断言「本局在 recentRounds 中」而 `overview.recentRounds` 为最近 10 条切片、DOM 历史只渲染前 8 条（`slice(0,8)`），当库内并发记录多时本局排在第 9/10 位——非产品 bug；断言改为按 DOM 实际条数与「本局在 recentRounds 且位于所渲染区间时校验徽章」。另修复了 ego-browser 任务空间旧页 `p1 closed` 导致的取页失败（`lib.getPage` 改用存活页探测）。终轮 **42/0**。
- `flow-regress` 首轮 19/6：`judgeInfo.n` 为对象而非数组（规格选项数取 `n`）、`wsText` 被截断到 420 字导致文本断言误判、`#railOrderSheet` 可见性取值时机；修正后 **25/0**。
- `flow-mobile` 首轮 7/3：页面横向判定应看 `documentElement.scrollWidth`（队列内部横滑导致 `body.scrollWidth` 较大）；按钮文案不含物料名。修正后 **10/0**。
- `flow-landing` 一轮即 **44/0**（其中人为注入 leaderboard 请求失败验证降级空态与 landing 不受影响）。

## 7. 已知说明 / 限制

1. **goods 的 Step2/Step3**：按 backend-r4 最终状态机（`PSSKU:<sku>` 一次扫 = 接单+自动规格+自动标签，仅数字项停 `awaiting_numeric`），goods 正常 E2E 不会进入 `awaiting_spec/awaiting_labels`；显示端仍保留 goods 的 Step2/Step3 无条码模板（`hideBarcodes = isPhysical || isGoods`），physical 回归覆盖了「无规格条码/无标签条码且无破图」的真实触发。goods Step1（仅商品条码）与 Step4（只读要求值）均已实测截图。
2. **语音**：真实 Chromium 存在 `speechSynthesis`；为可断言，测试包装 `speechSynthesis.speak` 记录调用（仍转发原生），`PS.voice.speakEvent` 真实执行并读取 `window.__psVoiceLog` 的 `ev:<sid>:<seq>` 记录。headless 环境无音频输出设备，无法验证「可听见的声音」，但 API 调用、utterance 文本/语言、去重、静音静默（`reason:"muted"` 且 0 utterance）均已验证。sound 按钮 `title/aria-label` 为「音效与语音」，AI 面板含「语音播报」提示；未新增额外开关。
3. **超时触发方式**：限时为 5/10 分钟，E2E 不等真实 5 分钟——通过 `set_deadline.py` 把测试 session 的 `DeadlineUtc` 设为 now+14s 并刷新（后端返回 `remainingSeconds≈14`），让显示端自身倒计时到 0 自动 `refreshState` 触发服务端惰性结算；真实「扫码端连接成功后才开始计时」由 Lobby→join 前后 `deadlineUtc` 变化验证。未触发真实 10 分钟自然到期（10 分钟榜/10 分钟限时创建与筛选已由 landing/API 用例覆盖）。
4. **限时榜「超时」行标签**：代码对 `timedOut` 行渲染「超时」小标；测试期 5/basic 的 top10 恰好全为 24/24 满分样本（并发 agent 数据），未在榜单 top10 内直接观察到超时行标签；API `rows[].timedOut` 与历史徽章「超时」已验证。
5. **历史条数**：`overview.recentRounds` API 最多返回 10 条、历史 DOM 展示前 8 条（R3 设计）；历史徽章断言以「本局在 recentRounds 且位于渲染区间」为准。
6. **OrderSheet / 打印 / 管理**：显示端仅在 physical 显示 OrderSheet 入口；goods/digital 隐藏；未改 OrderSheet/打印页与后端。`#btnLobbyOrderSheet` 等锚点在隐藏时 `href` 仍预填（`hidden` 属性不显示），不是可见入口。
7. **无后端 bug**：期间后端重启（新 PID 30184）导致旧登录 cookie 失效，`ensureAdminLogin` 自动重登；后端由 backend-r4 负责，未发现需上报的契约不一致。DB 未重置/未删除；测试期间 DB 中保留了各 agent 的样本 session（含本次 goods/timed/regress 记录），历史/榜单数据为共享开发数据。
8. 文件修改范围严格限定为：`Views/PackSort/Index.cshtml`、`wwwroot/pack-sort/js/display.js`、`wwwroot/pack-sort/css/display.css`、`scripts/pack-sort/e2e-r4-display/**`、`docs/pack-sort/screenshots/r4-display-*.png`；`common.js` 未改。

## 8. 截图索引（`scripts/pack-sort/e2e-r4-display/shots/`，关键图另复制至 `docs/pack-sort/screenshots/r4-display-*.png`）

- Landing/榜单：`landing-goods-time-1440.png`（hero，goods+5 分钟选中的主按钮与摘要徽标）、`goods-landing-selected-options-1440.png`（三物料/三时长/三档卡选中态）、`landing-leaderboard-1440.png`（5 分钟榜/全部难度，6 行含超时标、我的名次）、`landing-leaderboard-error-1440.png`（失败降级空态）、`landing-leaderboard-after-timeout-1440.png`、`landing-history-after-timeout-1440.png`、`landing-history-timed-1440.png`（限时徽章）、`landing-full-1440.png`。
- goods：`lobby-goods-timed-1440.png`、`goods-playing-step1-1440.png`（Step1 仅商品条码）、`goods-playing-step1-queue-1440.png` 与 `goods-playing-step1-queue-scrolled-1440.png`（队列 PSSKU 条码卡片，修复后）、`goods-step4-numeric-1440.png`（只读要求值 + 队列）、`goods-step4-numeric-queue-1440.png`、`goods-playing-ai-bulletin-1440.png`（AI 临时新规 + 语音播报提示）、`goods-sound-muted-1440.png`、`timed-finished-normal-1440.png`（提前完成）、`timed-finished-normal-lb-1440.png`、`timed-finished-normal-orders-1440.png`、`timed-finished-normal-ledger-1440.png`、`lobby-goods-timed-playagain-1440.png`。
- 超时：`timed-urgent-1440.png`（≤30s 紧迫态）、`timed-finished-1440.png`（超时标题/徽章/KPI）、`timed-finished-grade-1440.png`、`timed-finished-lb-1440.png`（未上榜）、`timed-finished-orders-1440.png`（17 行「超时未完成」）、`timed-finished-ledger-1440.png`（event_fail/settled 流水）、`timed-finished-ranked-1440.png` 与 `timed-finished-ranked-lb-1440.png`（上榜样本：第 1 名 + top3）。
- R3 回归：`regress-digital-{lobby,step1,step2,step3,step4}-1440.png`（订单/规格/标签/数字条码与只读要求值）、`regress-physical-{lobby,step1,step2,step3}-1440.png`（physical 无条码）。
- 移动端：`mobile-landing-390.png`、`mobile-landing-options-390.png`、`mobile-leaderboard-390.png`、`mobile-goods-playing-390.png`、`mobile-timed-finished-390.png`、`mobile-timed-finished-lb-390.png`。
- 辅助（非交付证据）：`probe-*.png`、`_zoom-resume.png`。

## 9. 交接备注（给 scan-r4 / lead）

- goods 下扫码端只需 `PSSKU:<sku>` 一次动作：后端自动完成规格/标签核对；有数字项时进入 `awaiting_numeric`，九宫格提交 `{type:'numeric', values:{key:String(value)}}` 后完成；**不要**期待 goods 的 `awaiting_spec/awaiting_labels` 阶段。
- 显示端 goods 的所有条码图均为 `goodsBarcodeUrl`（`PSSKU`），队列卡片也是商品码；数字态显示只读「要求值」（这是有意保留，用于核对），无输入框、无其他条码。
- `event_alert`（临时新规/加急件）在订单成为当前单时到达，`event_bonus` 在完成该单时到达，语音逐条朗读最新一条（`PS.voice` 会 cancel 上一条）；`event_fail` 也会朗读（超时未达成）。
- 超时样本 `9063f30a990e426ea33a3eba86ce028c`（Finished/timedOut，17 过期）与上榜样本 `1bcb6d6e38b94710973e0ef6475a5b23` 可直接用 `?session=` 打开；`overview.recentRounds` 仅保留最近 10 条、历史 DOM 显示前 8 条。
- 后端/DB 没有需要修复的缺陷；共享库内历史/榜单条目较多，做 UI 断言时请与当次 API 返回比对，不要写死名次或人数。
