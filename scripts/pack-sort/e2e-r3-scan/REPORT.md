# 扫码端 · 第三轮（task-16）实现与真实回归报告

> 范围：`Views/PackSort/Scan.cshtml`、`wwwroot/pack-sort/css/scan.css`、`wwwroot/pack-sort/js/scan.js`（未修改后端、base.css、display、其它视图；未执行 build / 未重启 5088）。
> 验证环境：真实 ASP.NET Core 站点 `http://127.0.0.1:5088`（lead 14:33 / 14:41 两次重建后的第三轮版本），Edge headless CDP，移动视口 390×844，真实 admin 表单登录 + 真实对局；全部断言来自真实 `state` / 真实 HTTP / 真实 WebSocket / 页面 DOM 与音效钩子，未使用 mock 数据替代。

---

## 1. 交付物

### 1.1 产品代码（仅这三个文件 + 既有 vendor）
| 文件 | 大小 | 第三轮改动 |
|---|---|---|
| `Views/PackSort/Scan.cshtml` | 43,698 B | HUD 的 AI 调度条 `#aiStrip`；活动事件卡 `#incidentCard`（图标/类型/标题/奖励/说明/订单/加贴/强度/倒计时）；手写条 `#manualModeChip` + `#manualHintText`；事件历史 `#incidentHistory`；结算页 `#finishEventBonus`、`#finishEvents`、`#finishIncidents`；三色事件提示条 `#eventToast`；轻量礼花 `#miniConfetti` |
| `wwwroot/pack-sort/css/scan.css` | 137,963 B | 新增 tone `orange/purple/teal`；`.ai-strip`、`.incident-card`（amber/red/violet + 倒计时/紧急/超时）、`.incident-history`、`.order-physical`、`.lchip.is-extra` / `.lchip-extra`、`.label-extra-note`、`.finish-events` / `.finish-incident`、`.event-toast`（warn/bonus/fail 三色 + 进度线）、`.mini-confetti`；390 宽与 reduced-motion 适配 |
| `wwwroot/pack-sort/js/scan.js` | 164,537 B | 见 §2；第三轮末尾新增 `incidentOrderSeq()` 修复「订单 #00」 |
| `wwwroot/pack-sort/vendor/zxing.min.js` | 336,008 B | 第一轮本地化的 ZXing（CODE_128 + QR_CODE 解码）；`signalr.min.js` 为既有本地库 |

### 1.2 测试与证据（`scripts/pack-sort/e2e-r3-scan/`）
- `real-r3-e2e.js`：真实 5088 端到端脚本（登录建局 → 扫码页 → 手动/键盘/九宫格/PSNUM → 状态与事件断言 → 截图）。用法：`node real-r3-e2e.js adv|master`。
- `cdp.js`：零依赖 CDP 驱动（Edge headless + 独立 profile；请求/响应/WS/异常/Audio.play/vibrate 采集）。
- `abandon-session.js`：admin 登录并 `POST /PackSort/api/sessions/{id}/abandon`；用法 `node abandon-session.js <sessionId>`。
- `mock-r3-server.js`：备用离线模拟后端（5211 端口，含 physical/事件/多字段场景；曾做页面渲染与 join 冒烟，未作为最终真实结论的依据，已停止）。
- `results/raw/`：两次真实跑的完整日志/结果/终态（`real-adv-out.txt`、`real-master-out.txt`、`real-*-result.json`、`real-*-final-state.json`、建局响应）。
- `shots/`：34 张真实截图（390×844），覆盖 advanced physical 与 master digital 全流程。

---

## 2. 第三轮功能实现要点

1. **AI 智能调度条**（HUD 内，全数据驱动）：`state.aiMode`、`aiIntensity`、`cleanStreak`、`plannedIncidentCount`、`nextEventOrderSeq`、`eventCount`/`incidents`。显示调度档位（稳健调度/动态加压/极限调度）、连胜、事件进度、强度 `×1.00`、强度渐变条、下一事件单号。真实示例：`稳健调度 / 连胜 0 / 事件 0 / 5 / ×1.00 / 下一事件 · 第 02 单`；连胜后 `×1.10 / 连胜 1 / 事件 2 / 5 / 下一事件 · 第 09 单`（见 `real-master-11m-order7-incident-card-390.png`）。缺失这些字段的旧 state 会隐藏整块，不影响旧难度。
2. **活动事件卡**（`state.activeIncident`）：
   - rush 加急件：`加急件 · 限时冲刺`，奖励 `+¥bonus`（随强度），倒计时每秒刷新（`00:44 → 00:43`）、进度条宽度随真实时间递减（`97.3% → 94.6%`）；≤10s 红色脉冲；到 0 文案「已超时 · 等待调度结算」，最终以服务端 `event_fail` 为准。
   - bulletin 临时新规：`临时新规 · 加贴标签`，显示额外加贴标签名（如「防静电」「禁示堆叠」），并同步在订单卡上标注。
   - audit VIP 巡检：`VIP 巡检 · 零失误挑战`，展示奖励、强度，不显示倒计时。
3. **三类事件提示（独立队列，按 seq 顺序弹出，互不覆盖）**：
   - `event_alert`(warning)：琥珀色提示条 + `event_alert.wav`；不闪红、不抖动、不震动；
   - `event_bonus`(success)：金色提示条（`+¥X`）+ 轻量礼花（16 片）+ `event_bonus.wav` + 轻震动 + 绿色闪动；`toast` 与结算浮层可同时可见；
   - `event_fail`(error, amount=0)：**柔和冷灰蓝**提示条 + `event_fail.wav`，不跳扣款样式、不抖动、不播 `scan_error`、**不覆盖 `deducted` 的红色扣款反馈条**（真实 master 订单 7：红扣款条 `数字确认错误 · 扣款 −¥1.50` 与 fail 条 `AI 事件未达成 · 奖励作废 / VIP 巡检未通过…¥3.50 作废` 并存，见 `real-master-09m-audit-failed-deduct-and-event-fail-390.png`）。事件提示条动态定位在反馈条下方，彼此不遮挡；多条提示排队展示。
4. **加贴标签（bulletin / `order.extraLabels`）**：订单卡标签 chip 对加贴项加虚线边框 + `加贴` 小徽标；标签块上方出现提示「临时新规加贴：X 也需扫描并张贴」；标签计数含加贴项；`awaiting_labels` 阶段文案补充加贴说明。真实截图 `real-adv-08-bulletin-order2-extra-label-390.png`、`real-master-08-bulletin-order2-extra-label-390.png`。
5. **事件历史**：`details#incidentHistory`（只在 job 底部），列出已结算事件：已达成/未达成、奖励明细（`+¥X` / `奖励 +¥X 未达成`）、来源订单 `订单 #NN · 物品名`（两位补零）。
6. **结算页**：新增「事件奖励」行（`#finishEventBonus`，0 时置灰）；「AI 突发事件」区显示 `达成 N · 未达成 M（共 K 个事件）` 与逐条明细（图标、tone、标题、服务端结果文案、来源订单、状态、奖励）；净收入仍为 `earned + eventBonus − deducted`。真实 master：`¥104.95 = +¥100.30 + ¥7.65 − ¥3.00`，`达成 4 · 未达成 1（共 5 个事件）`。
7. **physical 实物物料模式**：
   - 手动条 placeholder →「输入条码 / 订单号」，提示「实物物料模式：显示端已隐藏条码，请扫描纸质订单条码页 / 可输入订单号；规格、标签与数字卡照常扫描。」，manual 卡显示「实物物料 · 纸质订单」徽标，订单卡显示「纸质订单页」小徽标；
   - `awaiting_order` 阶段标题「扫描纸质订单条码页」；仍可输入**当前订单号**（如 `PS-4Y66-01`，`normalizeManualCode` 自动补全 `PSORD:`）或完整条码；其余（规格/标签/数字）照常扫描或手输。真实 advanced（physical）验证通过。
   - digital 模式展示与原有一致（placeholder「输入条码 / 备用」，无实物徽标/提示）。
8. **数字九宫格弹层**（第三轮继续沿用并适配 3–4 字段）：
   - `awaiting_numeric` 自动弹层；关闭后保留已填内容并显示「重新打开数字九宫格」入口；同单 state 更新不会重新弹出（尊重用户关闭）。
   - 输入格 `readonly + inputmode="none"`（不弹系统键盘），按 `numericFields` 数组顺序渲染，标签/提示/`maxLength` 全部取自数据；
   - 九宫格 1–9、0、清空、退格、确认；点击/焦点切换活动格；填满自动跳下一格；位数不足不可确认；实体键盘数字/退格/Enter/Esc 亦可用；
   - `PSNUM:0..9` 数字卡本地填当前/下一格（重开弹层、自动跳格、保留前导零），**不发 action、不扣款、不增 revision**；阶段外温和提示「数字卡将在数字确认阶段使用」；
   - 错误（含 HTTP 200 `ok:false` 的 `wrong_qty`）：弹层保持打开、抖动标红、就地显示服务端 message（经 sanitizeText 去「应为…/raw」）、显示「本次数字确认未通过，已产生扣款 −¥X」扣款条、保留已填内容，同时顶部红反馈条与 `deduction.wav`；清空/修改后错误样式清除；
   - 成功：由 state 推进（下一单或结算），弹层自动关闭并重置；
   - `outcome:"forbidden"`：琥珀 warn 提示，不闪红、不抖动、不播扣款/成功音、不显示扣款金额与扣款条；弹层保留，无新错误事件时不重复提示。
9. **事件与状态合流**（沿用第一轮并加强）：SignalR `StateUpdated` + 1.8s 轮询 + action 响应三路按 `revision` 取最新；事件按 `lastSeenSeq` 去重，首次加载不补播；action 响应先于/晚于 hub 都按 seq 只处理一次；`duplicate:true` 不重播/不重复提示。
10. **禁止 raw 展示**：整页不出现 `PSORD:/PSSPEC:/PSLABEL:/PSNUM:` 原始串（真实两局快照 `raw.text=false & raw.html=false`）；手动 placeholder 与文案无编码规则示例；服务端消息统一走 `sanitizeText()`（去 raw、去「（应为 …）」期望值）；数字期望值仅从 state 用于测试断言，页面/弹层从不展示；错误文案不泄露正确箱型/标签/数字答案。
11. **无障碍与布局**：事件提示条 `role=status`；弹层 `role=dialog aria-modal`、`aria-labelledby/describedby`；390×844 下 4 字段弹层可滚动完整操作（`scrollable:true`，确认按钮和九宫格可触达）；两局 `bodyOverflowX=0`；`prefers-reduced-motion` 关闭新动效。

---

## 3. 真实回归结果（5088，第三轮构建）

### 3.1 master · digital · 最终跑（全绿）
- 会话：room **KSPCHS**，sid `a320897dcb8144459dd59e0a29bc6150`，15:05:36–15:09:00，**已 abandon（POST /abandon → 200 ok:true）**；当前 overview：`activeSessionId=a320897d… activeSessionStatus=Finished`，无 Playing/Lobby 残留。
- 结果：**55 PASS / 0 FAIL**（`results/raw/real-master-result.json`、`real-master-out.txt`）。
- 真实终态：`Finished`，`difficulty=master`，10/10，`earned=100.30`，`eventBonus=7.65`，`deducted=3.00`，`net=104.95`，`grade=A`，`accuracyPct=97`，`penaltyCount=2`，`wrongScans=2`，81 条事件；5 个事件：bulletin✓2.00、rush✓1.80、audit✗3.50、bulletin✓2.20、rush✓1.65；0 JS 异常、0 console error、无 raw、无横向溢出。
- 页面核对：`A / 四星工位 · EXCELLENT`、净收入 `¥104.95`、计件 `+¥100.30`、事件奖励 `+¥7.65`、违规扣款 `−¥3.00`、`10 / 10`、`97%`、`2` 次扣款、`4 星评级，共 5 星`、礼花 40；事件区 `达成 4 · 未达成 1（共 5 个事件）`；结算后摄像头释放（`jobVf=off`）。
- 关键真实断言（节选）：
  - 16 种规格 / 24 类标签动态图例，含冷链/加固木箱/巨无霸托盘箱与 16 个新标签；
  - 首单 4 字段 `qty/1 + confirm/3 + batch/1 + line/3`（3 位确认码，`numericFields` 顺序渲染）；另一随机局首单为 `qty/1 + serial/2 + batch/1 + line/3`（同一脚本两次随机局都通过，证明未写死字段）；
  - 数字错扣：`1.00 × master(1.5) = ¥1.50`（`deducted:-1.5`），服务端 message 被脱敏为「提交的数字与订单要求不一致：包装数量填成了 9。请重新核对后再次确认。」（无「应为 3」、无 raw），内联显示 + 扣款条 `−¥1.50` + 保留 `9/973/9/527`；
  - 订单 7 巡检期间数字错误：同批 `deducted:-1.5` + `event_fail:0`；红扣款条与 fail toast 并存，`event_fail.wav` 播放、未播 `scan_error`；同单 bulletin 卡保留（见 §5 说明）；
  - 事件奖励：order2 +2.00、order4 +1.80、order9 +1.65，audit 3.50 因巡检失败作废；`event_bonus.wav` + 轻礼花；
  - 订单 7 / 9 无数字字段（`numericKind=none`）：最后一张标签后自动进入下一单，页面无弹层阻塞。
- 截图（`shots/real-master-*.png`）：`01` 首单 自主判箱（大师班/纸质订单标记不适用 digital）、`02` 4 字段弹层、`03` 关闭重开、`04` PSNUM、`05` 真实错扣、`06` 重填、`07` bulletin 提示、`08` 加贴单、`09m` 巡检失败红条+fail 条、`10` 加急件倒计时/强度/连胜、`11m` 订单 7 事件卡、`12` event_bonus、`20–22` 结算（含「订单 #02 · 露营折叠桌椅套装」「订单 #04 · 限量典藏手办」等**已修复的 #00 问题**）。
- 文件提示：`02-numeric-modal-3field` 为脚本沿用名，master 实际为 4 字段。

### 3.2 advanced · physical（真实实物物料模式）
- 会话：room **P4UAM8**，sid `dc60cbf2609a45e5b62911851b6242b5`，8/8 Finished（后续建局时被自动 abandon；当前无残留）。
- 结果：**47 PASS / 4 FAIL**（`results/raw/real-adv-result.json`、`real-adv-out.txt`）。**4 个 FAIL 全部定位为测试脚本口径/时序，不是页面或后端缺陷**，已在脚本中修正，并由随后 master 全绿跑验证同一代码路径：
  1. `R22`：`waitState` 刚返回即快照，比内联错误渲染早一步；同一时刻截图 `real-adv-05-numeric-error-real-390.png` 已显示内联脱敏消息与 `−¥1.25` 扣款条。→ 脚本改为 `waitUi` 等待内联错误/扣款条出现（已用于 master，R22 通过）。
  2. `R25`：断言 `nextInc.orderSeq === 2`，但真实 incident DTO **没有 `orderSeq`**（见 §5）；改为 `orderSeq ?? 按 orderId 回查 state.orders[].seq ?? inc.seq`（master R25 通过）。
  3. `R40`、`R45`：脚本快照取了 `#finishView`（不存在），真实结算视图是 `#viewFinish`，导致 `finish.open` 恒 false；数字本身与 state 完全一致。→ 已改 `#viewFinish`（master R40/R45 通过）。
- 真实终态：`Finished`，8/8，`earned=63.20`，`eventBonus=6.00`，`deducted=3.75`，`net=65.45`，`grade=A`，`accuracyPct=96`，`penaltyCount=2`，`wrongScans=2`，59 条事件；4 个事件：bulletin✓2.00、rush✓1.80、audit✗3.25、bulletin✓2.20。
- 关键真实断言（节选）：
  - physical：占位「输入条码 / 订单号」、manual 徽标「实物物料 · 纸质订单」、订单卡「纸质订单页」、阶段标题「扫描纸质订单条码页」；输入订单号 `PS-4Y66-01` 通过订单确认（无需 raw）；
  - 自主判箱：订单卡无推荐规格，仅尺寸/重量/标签/数字要求；规格码由真实 state 的物品尺寸/重量 + 箱型包码推算，`PSSPEC:TUBE` 被真实后端接受；全部 8 单规格推算均被接受（无规格扣款）；
  - 3 字段弹层 `qty/1 + confirm/2 + batch/1`；PSNUM 本地填格不增 revision；错扣 `1.00 × advanced(1.25) = ¥1.25`；错误消息脱敏；清空重填通过；
  - 订单 5 巡检期间错扫规格 → `deducted −¥2.50` + `event_fail:error:0`；红条 `包装规格错误 · 扣款`（仅友好箱型名，无 raw/箱型码）与 fail 条并存，`event_fail.wav` 播放、无 `scan_error`；巡检失败后事件卡隐藏（同单无其它 active 事件）；
  - 结算：`A / 四星工位 · EXCELLENT`、`¥65.45`、`+¥63.20`、`+¥6.00`、`−¥3.75`、`8 / 8`、`96%`、2 次、4 星、礼花 40、`达成 3 · 未达成 1（共 4 个事件）`；无 raw、无 JS 异常、无 console error；结算后摄像头释放。
- 截图：`shots/real-adv-*.png`（01 physical 自主判箱、02 三字段弹层、03 重开、04 PSNUM、05 真实错扣、07 bulletin 提示、08 加贴单、09 巡检失败、10 加急件倒计时、11 巡检卡、12 奖励、13 历史、20–22 结算）。
- 说明：脚本修正后**未再重跑 advanced**（避免继续占用 admin 窗口，按 lead 协调让位）；修正点在 master 全绿跑中已逐条验证。需要时一条命令即可复跑：`node real-r3-e2e.js adv`（约 80 秒，创建新对局，会替换当前 active，请选空档）。

### 3.3 关于 master 的 52/55 中间结果
- 第一跑（room YZ3L2G）因脚本假设「master 首单固定 4 字段 → 实为随机 4–5 字段（`qty/confirm/batch/line` 或 `qty/serial/batch/line`）」提前 FATAL；第二跑（room LBZLGQ）52 PASS / 3 FAIL：
  - `R31m`：脚本假设订单 7 的 `activeIncident` 必为 audit；真实同时激活 audit（针对订单 6，巡检延续至订单 7）与 bulletin（订单 7），`state.activeIncident` 暴露的是 bulletin，两者均在 `state.incidents[]` 中 active；页面按 `activeIncident` 展示且与 state 一致 → 修改断言为「展示其一且与 state 一致，audit 同时 active」；
  - `R-NUM`/`R-AUDIT2m`：与 adv R22 相同的快照时序（已改等待内联错误）；以及巡检失败后同单 bulletin 仍 active、事件卡**应当保留**（脚本原来要求 `!incident.open`）→ 改为「事件卡不再是 audit」；
  - 两项均属测试口径，修正后最终跑 **55/55**。没有发现需要改 App 的缺陷。

---

## 4. 与第一轮/第二轮既有能力的回归
- 真实 hub：`ws://127.0.0.1:5088/packSortHub?...` 连接成功，`/negotiate` 200，`frames≥2`；轮询兜底照常。
- 原有能力在真实两局中持续工作：3–4 字段弹层、PSNUM、关闭重开、错扣与脱敏、提示音/震动、摄像头自动开启与结算释放、自动接单、结算礼花、0 JS 异常。
- 原第一轮 vendor：`zxing.min.js`、`signalr.min.js` 均本地文件；本轮未改扫码解码逻辑（真实设备摄像头解码在上一轮 mock 真视频验证；本轮真实页相机自动启动，`jobVf=on` 后正常运行）。

---

## 5. 联调发现（后端/契约相关，供 lead 记录）
1. **真实 incident DTO 没有 `orderSeq` 字段**：字段为 `{id, seq, type, status, orderId, orderNo, orderName, deadlineUtc, deadlineSeconds, extraLabelId, extraLabelName, bonus, awarded, intensity, aiMode, title, message, icon, tone, resultMessage, createdAtUtc, resolvedAtUtc}`。`seq` 在真实数据中表现为订单序号（如 incidents[0] `seq:2`、orderNo 尾号 `-02`）。  
   - 修复前：巡检历史与结算明细的来源行 `pad2(inc.orderSeq)` → `00`（「订单 #00 · 空气净化器」）。  
   - 修复后：`incidentOrderSeq(inc, state)` 优先 `orderSeq`，其次按 `orderId/orderNo/orderName` 回查 `state.orders[].seq`，再退化 `inc.seq`/orderNo 尾号，两位补零。最终 master 截图已显示「订单 #02 · 露营折叠桌椅套装」「订单 #04 · 限量典藏手办」。  
   - **5088 需 lead 最终 rebuild 刷新 `scan.js?v=` 哈希后才在旧缓存浏览器生效**；无缓存新会话直接取到新文件即可生效（本次 master 已这样验证）。
2. **master 可能同单/跨单并发两个 active 事件**：订单 6 触发 audit（巡检，延续到订单 7），订单 7 触发 bulletin（加贴）；`state.activeIncident` 只返回一个（实测为 bulletin），另一个仍在 `state.incidents[]` 里 `status=active`，并在违规时独立 `event_fail`。扫码端按契约只展示 `activeIncident` 一张事件卡；audit 失败后事件卡若仍显示同单 bulletin 属正确行为。若希望同时展示所有 active 事件，可后续让后端在 state 里给出 `activeIncidents[]`（目前无此字段，扫码端未擅自扩展）。
3. **真实惩罚倍率**：`difficultyInfo.penaltyMultiplier` advanced = 1.25、master = 1.50（并非 2.0）；`settings.penaltyWrongQty = 1.0`、`penaltyWrongSpec = 2.0`、`penaltyWrongLabel = 1.5`。实际扣款 = 基础 × 倍率（错数字：adv ¥1.25 / master ¥1.50；错规格：adv ¥2.50）。页面金额全部取 event.amount/state，不写死。
4. **错误消息脱敏**：真实 `wrong_qty` message 含期望值，如「…（应为 3）…」；前端 `sanitizeText` 去掉「（应为…）」并保留用户填错值，实测显示「…包装数量填成了 9。…」。`wrong_spec` 已只含友好箱型名，无 raw。
5. **admin 会话**：`/PackSort/api/overview` 在 abandon 后仍返回 `activeSessionId=… Finished`（非 Playing/Lobby）；新 `POST /api/sessions?...` 会替换 active 并自动 abandon 上一局。测试结束均调用 abandon（`abandon-session.js`）。

---

## 6. 如何复跑（lead / 后续验收）
```powershell
$node = 'C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
cd C:\Users\CSH\Desktop\1\scripts\pack-sort\e2e-r3-scan
# 真实 advanced physical（约 80s；会新建并接管 active 对局）
& $node real-r3-e2e.js adv
# 真实 master digital（约 3.5min；随机首单 4 字段，必要时自动重建候选局）
& $node real-r3-e2e.js master
# 清理自己创建的会话（GET cookie 登录 admin 后 POST abandon）
& $node abandon-session.js <sessionId>
```
- 依赖：5088 在线、真实 admin 账号 `admin/admin123456`、`msedge.exe`（脚本内定位，headless 独立 profile）、Node 22（内置 WebSocket/fetch）。
- 脚本每步会重新拉真实 state 与 `window.__packflow`（sounds/events/fbs/toasts/completes）断言；截图写入 `shots/real-<run>-*.png`，结果写入 `results/raw/real-<run>-*.json|txt`（当前 `results/raw` 中的 adv 结果是修正脚本前那一次；重跑会覆盖）。
- `mock-r3-server.js`：`node mock-r3-server.js` 监听 5211，作为离线演示/回归备用（会把页面/静态资源代理到 5088，并提供 R3DIGI / R3PHYS 模拟对局）；本轮未将其用于最终断言。

---

## 7. 遗留 / 待办（给 lead）
- [ ] **最终 rebuild**：把最新 `scan.js`（`incidentOrderSeq` 修复）与三件套打进 5088，并刷新 `?v=`；重建后建议快速复查：进一局 advanced/master，完成首单后看事件历史/结算明细来源行应为 `订单 #02` 而非 `#00`（可复跑 `node real-r3-e2e.js master` 或只目检 `#finishIncidents`）。
- [ ] 若需要「advanced 脚本修正后 51/51」的完整日志：在 admin 空档跑一次 `node real-r3-e2e.js adv` 即可（不影响产品代码）。
- [ ] **如实说明（实体条码相机扫描）**：本轮真实 5088 两局中摄像头均自动启动（`jobVf=on`，Edge 使用 fake video 绿色图案，无真实条码画面），所有真实动作通过「手动条码输入条 / 九宫格 / PSNUM」完成；`physical` 的订单确认用手动输入订单号 `PS-4Y66-01` 验证，未在真实对局里用相机识别纸质 Code128。真实 CODE_128（含 `PSORD:/PSSPEC:/PSLABEL:/PSNUM:` 各类）的 ZXing 相机解码已在上一轮用真实 `/PackSort/Barcode` 生成的条码图 + fake video 验证通过（`real-adv`/`real-master` 的录像中无条码）。若验收要求在本轮构建上重验相机扫纸质条码，可在 rebuild 后 admin 空档用同样 fake-video 方式补测（需我在线配合）。
- [ ] `task-16` 完成后，本轮无其它已知前端缺陷；`#00` 之外未发现需要页面改动的真实问题。
- [ ] 备注：`real-master-01-order1-physical-hidden-rec` 为脚本共用文件名（master 为 digital，无实物提示）；`real-master-02-numeric-modal-3field` 为脚本沿用名（master 实为 4 字段）；是否重命名不影响产品。
