# AURORA PACKFLOW · 第四轮扫码端（R4 Scan）真实浏览器 E2E 报告

- 负责人：scan-r4（task-23）；工作目录 `C:\Users\CSH\Desktop\1`
- 被测服务：`http://127.0.0.1:5088`（backend-r4 最终构建；PID 30184 @ 17:20:06 起；`.build-r4` 17:18:56）
- 运行时间：2026-12-31 17:52–18:01（CST）
- 浏览器：headless Microsoft Edge / Chromium + 原生 CDP（`scripts/pack-sort/e2e-r4-scan/cdp.js`，沿用 R3 e2e 的 CDP 驱动并加入 speechSynthesis / Audio / vibrate stub）
- 视口：扫码端 390×844（`mobile:true`，`deviceScaleFactor:1`）；显示端 1440×900
- 对局：由本脚本用 admin（`/Auth/Login` cookie）通过真实 `POST /PackSort/api/sessions` 新建；**不重置/不删除 DB、不杀服务、不重启后端**；DB 仅由 `timed-deadline.py` 小工具把 T2 局 `DeadlineUtc` 改到 now+10s 以验证超时结算。

## 1. 结论（TL;DR）

| 运行 | 结果 | 说明 |
|---|---|---|
| **全量 run3-full**（U+T1/T2/T3+D+P，单浏览器会话一次跑完） | **PASS 69 / FAIL 2 / NOTE 16**（71 checks） | 2 个 FAIL 均为**脚本采样时序**（CSS `scroll-behavior:smooth`：U-S0 滚动未停稳就采样、U-S5 切 finish 的允许回顶动画采到中途），不是产品缺陷；已修脚本断言 |
| **U-only 复验（最终，run4-uonly-final）** | **PASS 40 / FAIL 0 / NOTE 9**（40 checks） | 修正采样后 U 阶段全绿；U-S2b 按设计口径：九宫格打开时允许 `scrollIntoView` 把输入区滚入视野 |
| **合并结果 `results/r4-scan-e2e-merged.json`**（U 用 U-only 最终结果；T/T3/D/P 用全量 run3 结果） | **PASS 71 / FAIL 0 / NOTE 16**（71 checks） | 全量 run 后产品代码/后端零改动；故仅重跑 U 并合并 |

- 全量 run 通过项覆盖：goods 商品条码模式全链路、完成一单不自动滑动（UI 手动输入 / 纯 SKU / API 驱动 / 数字单确认 4 条路径）、限时倒计时（HUD 04:5x 递减、390 不溢出）、超时结算（限时挑战结束、2/24、不计件、净收入 ¥19.50）、限时内完成全部（限时挑战完成、24/24、净收入 ¥177.70、2 个 AI 事件全达成）、AI 事件语音（独立朗读 / 跨标签去重 / 静音不读 / 恢复）、digital 全链路回归、physical 文案回归。
- 关键需求“**完成一单后不自动滚动**”：已定位并移除 `scan.js` 中唯一一处“换单回顶” `window.scrollTo({top:0})`；四路径实测换单前后 `scrollY` 漂移 **0px**。详见 §4。
- 语音：`PS.voice` 在扫码端对**新到达**的 AI 事件（alert/bonus/fail）逐条朗读；与显示端同开时 localStorage 去重只读一次；静音（sound 关闭）记录 `reason:"muted"` 且不调用 TTS；详见 §5。
- 遗留/注意：见 §8。

## 2. 交付物与运行方式

### 2.1 本轮改动文件（仅本人写范围）
| 文件 | 改动摘要 |
|---|---|
| `Views/PackSort/Scan.cshtml` | ① HUD 内新增限时块 `#hudTimed`（`.hud-timed`：`#hudTimedLabel`/`#hudTimedValue`/`#hudTimedFill`/`#hudTimedNote`/`#hudTimedLimit`）；② `#jobFoot` 增加 `id` 与语音小提示「AI 事件语音播报 · 跟随音效开关」；③ 结算卡增加 `#finishEyebrow`、`#finishTimed` 块（`#finishTimedPill`/`#finishTimedLine`/`#finishTimedNote`）；④ 页面底部加载 `~/pack-sort/js/common.js`（`data-ps-lib`）。**注：视图为编译视图，本次新增的 common.js `<script>` 只有后端重新构建后才随 Scan 视图下发；因此 `scan.js` 另加 `ensureVoiceLib()` 运行时兜底（见下）。后端已按 lead 协调重建过，最终现网视图含 common.js（`probe-ps.js` 实测 `ps:true, voice:true`）。** |
| `wwwroot/pack-sort/css/scan.css` | 末尾追加 R4 样式：`.hud-timed` 与 `.is-urgent`（≤30s 红色紧迫）、`.finish-timed*`（限时徽章/成绩行/提示，`[data-state=done/timeout]` 配色）、`.order-goods` 商品条码模式徽标、`.is-goods` 下的手动输入/提示适配；并加 `overflow-anchor: none`（防换单时浏览器滚动锚定漂移）。 |
| `wwwroot/pack-sort/js/scan.js` | ① `DOM_IDS` 收录新增 HUD/结算 id；② `S` 增 `timed` 状态 + 本地 `captureTimedState()`（`deadlineMs`/`serverOffsetMs`/`softLeftMs`/`expiryRequested`/`expiredLocally`/`expiryTimer`）；③ `sanitizeText()`：`PSSKU:*` → `商品条码`，raw 类别 fallback 含 `SKU`；④ `renderMaterialMode()` 识别 `goods`（`body.is-goods`，占位/提示文案「输入商品条码 / 商品编号 / 订单号」）；⑤ 文案/徽标：goods 下 Step1「扫描商品条码接单」、订单卡「商品条码模式」徽标；`renderStage` 在 goods 下无条码图/无 raw 提示（规格「请扫描实体物料卡上的规格条码」等仍保留给静态/重连 state），三处签名加入 `goods/physical` 防复用错渲染；⑥ `renderFinish` 限时分支：`timedOut`→「限时挑战结束」/「限时挑战 · 时间到」/「未完成订单不计件 · 仅按已完成订单结算」；`timed && 全部完成`→「限时挑战完成」/「限时挑战 · 完成」；成绩行「限时 5 分钟 · 完成 X / Y 单」；untimed 保持原样；⑦ 限时 HUD `renderTimedHud()`：`剩余 mm:ss`（untimed 仍显示已用时）、≤30s `is-urgent`、归零进入 `handleTimedExpiry()`：关闭并抑制数字模态（`dismissed`）、`showHint('时间到，正在结算…')`、带重试的 `requestTimedSettlement()`（join→GET state，最多 24 次）直至 `Finished`；到点后的迟到操作守卫（`isTimedExpiredNow()` 时不提交 scan/numeric）；⑧ `normalizeManualCode()`：goods 下人工纯文本输入匹配 SKU（或 `state.goodsBarcode`），把 `PSSKU:<sku>`/纯 SKU/订单号/`PSORD:*` 统一成 order 动作；`PSPEC`/`PSLABEL`/`PSNUM` 原逻辑不变；⑨ 语音：`processEvents()` 仅对 fresh 事件（最大 seq 基线之后的）逐条调用 `PS.voice.speakEvent(sessionId, ev)`（`ensureVoiceLib()` 载入 common.js + `syncVoiceMute()` 把扫码端 `S.muted` 同步到 `PS.sound`）；⑩ **移除** `renderState()` 中“换单回顶”的 `window.scrollTo({top:0})`；保留 `setView()` 的视图切换回顶与 `renderNumeric()` 打开九宫格时的 `scrollIntoView`；新增 `restoreUserScroll()`/`S.scrollHoldRaf` 短时守护，防换单内容高度变化触发滚动锚定漂移；⑪ `initAudio()` 时同步一次语音静音状态；`#soundToggle` 点击后同步 `PS.sound`。 |
| `scripts/pack-sort/e2e-r4-scan/` | 新目录：`cdp.js`（CDP 驱动 + 语音/音频 stub）、`r4-scan-e2e.js`（主 E2E，支持 `SCAN_E2E_ONLY=U,T1,...`、`SCAN_E2E_IGNORE_DISPLAY_FLAG=1`）、`snap-page.js`（页面快照采集器）、`timed-deadline.py`（只改指定 session 的 `DeadlineUtc`/只读 state，用于超时测试）、`probe-api.js`/`probe-ps.js`/`debug-*.js`（联调探针）、`results/`、`shots/`、`REPORT.md`。 |

> 未改 `common.js`、display.*、后端 PackSort/Models|Service|Controllers、Print/Admin。写范围内无越界。

### 2.2 结果与日志文件（`scripts/pack-sort/e2e-r4-scan/results/`）
| 文件 | 内容 |
|---|---|
| `r4-scan-e2e-merged.json` / `r4-scan-e2e.json` | **最终合并结果：71 PASS / 0 FAIL / 16 notes**（U 来自 U-only 最终复验；T/T3/D/P 来自全量 run3） |
| `r4-scan-e2e-run3-full.json` | 全量 run3 原始结果：69 PASS / 2 FAIL / 16 notes（含 2 个脚本采样失败的原始证据） |
| `r4-scan-e2e-uonly-final.json` | U 阶段最终复验：40 PASS / 0 FAIL / 9 notes |
| `r4-scan-e2e-uonly-attempt2.json` | U 复验第 2 次（39/1，U-S2b 采样口径问题，留档说明） |
| `r4-scan-e2e.log` | 全量 run3 日志 + U-only 最终复验日志（合并文本） |
| `run3-full.log`、`run4-uonly-final.log`、`run4-uonly.out`、`run3-uonly-attempt1.out`、`run4-uonly-attempt2.out` | 各次运行原始输出 |
| `r4-scan-voice-log.html` | 语音日志可视化（全量 run：U + T + T3 的 `__psVoiceLog`、`__spoken`、去重/静音标记）；`r4-scan-voice-log-full.html` 同内容；`r4-scan-voice-log-uonly.html` 为 U-only 版 |
| `../shots/` | 最终截图集（21 张，见 §7）；`../shots-full/` 保留全量/调试/探针原图（含 `debug-*.png`、`probe-ps-connect.png`） |

复跑命令（PowerShell，node 不在 PATH，用绝对路径；需服务在线 + 两 flag 或 `SCAN_E2E_IGNORE_DISPLAY_FLAG=1`）：
```powershell
$node='C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
Set-Location 'C:\Users\CSH\Desktop\1\scripts\pack-sort\e2e-r4-scan'
$env:SCAN_E2E_IGNORE_DISPLAY_FLAG='1'
& $node r4-scan-e2e.js                  # 全量（约 2.5 分钟，U 阶段在 events 触发处约 35s 等待显示端去重）
$env:SCAN_E2E_ONLY='U'; & $node r4-scan-e2e.js   # 仅 U（约 85s）
```
说明：E2E 默认等 `scripts/pack-sort/_r4_backend_ready.flag` 与 `_r4_display_e2e_done.flag`；本次实跑时 backend flag 已有（17:26:33），display flag 在 18:01 前仍未落盘（display-r4 仍在做 flow-regress/截图），按 lead 指示用 `SCAN_E2E_IGNORE_DISPLAY_FLAG=1` 开跑；`_r4_backend_ready.flag` 存在，服务 PID 30184 稳定。扫码端不依赖 display-r4 的 flag 内容；显示端仅作为“第二标签页”参与 U-V3/V4/V6/V7 跨标签去重验证（真实加载 `/PackSort?session=<sid>`，显示端 `onSession:true`）。

## 3. 用例结果明细

### 3.1 合并结果（最终）
- **71 PASS / 0 FAIL / 16 NOTE**（merged.json）。分阶段：U 40/40；T1 7/7；T2 7/7（+5 note）；T3 7/7（+1 note）；D 8/8；P 2/2。全部 16 条 NOTE 均为信息性记录（对局/订单/环境/时间点），非失败。

### 3.2 全量 run3 的 2 个 FAIL（均为脚本采样，已在 U-only 复验通过）
| 用例 | run3 原始值 | 原因 | 修复与复验 |
|---|---|---|---|
| U-S0 页面滚到可滚动位置（scrollY>100） | `targetY:476, y0:438, maxScroll:867, scrollH:1711` | `scroll.css` 有 `scroll-behavior:smooth`；脚本 `window.scrollTo(0,476)` 后只等 400ms 采样（动画途中 438），随后的稳定值 476 与快照 438 差 >1。 | `scrollToY()` 改为轮询直到 scrollY 连续两次变化 ≤0.5 且 >0；U-only：`U-S1 before:466`（>100），U-S0 PASS。 |
| U-S5 完成最后一单 → 切结算视图（视图切换回顶） | `before:854, beforeConfirm:188, afterAdvance:188, late:0, afterView:"finish"` | `setView('finish')` 的 `window.scrollTo(0,0)` 受 smooth 影响；确认后 160ms 采样 `afterAdvance=188` 还在动画中，1.5s 后 `late=0` 已落定在顶部。属**允许的视图切换回顶**，非换单自动滚动。 | 断言改为 `after.view==='finish' && yLate<=1 && 无异常`，记录 `afterAdvanceMidAnim` 与 `lateSettled`；U-only：`afterAdvanceMidAnim:186, lateSettled:0`，PASS。 |

### 3.3 用例清单（ID → 结论）
**U · goods 模式 + 不自动滚动 + 语音（40 checks）**
- U01–U08 初始/适配 PASS：自动 join 进 job；`body.is-goods`、非 physical、占位「输入商品条码 / 商品编号 / 订单号」；Step1 文案「扫描商品条码接单」+ 商品条码模式徽标；订单卡无订单条码图、无破图、无 raw 泄漏、无 `undefined`；state 无 `barcode/barcodeUrl/requiredSpecBarcode/rawCode` 不报错；untimed 仍显示已用时、限时 HUD 隐藏；首次进入旧事件不读（`voiceLog` 空、`__spoken` 空）；无 JS 异常/console error/横向溢出。
- **U10/U12** goods 接单（完整 raw）：手动输入 `PSSKU:yoga_mat` → order_ok + 规格/标签自动通过 → 数量字段进入 awaiting_numeric（数字单）→ 九宫格按 `state.numericFields` 填对 → 完成 o1。**goods 下扫 PSSKU 后不再扫 PSSPEC/PSLABEL**（后端新状态机自动过规格/标签），与 backend-r4 17:27 消息一致。
- **U20–U23** 手动输入**纯 SKU** `PSSKU:cookware_set`（脚本输入 `rawCode` 纯 SKU 路径；`normalizeManualCode` 在 goods 下匹配 SKU 转 `PSSKU:`）→ o2 完成；U21 验证 bulletin 追加标签出现在订单卡（`lchip.is-extra`/`label-extra-note`）。
- **U30/U31** API 驱动 o3（`scan PSSKU:wireless_mouse` → `numeric {qty:"1",box:"6"}`）→ 页面仅凭 polling/状态更新进入 o4（不依赖本地提交回调）。
- **U40–U42** UI 完成 o4；**U52** 静音下 UI 完成 o5（rush 达成）；**U62** UI 完成 o6 → 整局 6/6 Finished；U70–U73 untimed 结算：不限时块隐藏、标题非限时、eyebrow=SHIFT COMPLETE · 本班次完成、数值/事件摘要与 state 一致、无 `undefined/NaN`/raw 泄漏/破图/溢出/异常。
- U-S1..U-S5、U-S2b：见 §4。
- U-V1..V8、U-D1、U-M1/M2：见 §5。

**T · 限时（T1 正常倒计时 7、T2 超时结算 7、T3 限时全完成 7；另 6 条 NOTE）**
- T1-01..T1-07 PASS：5min goods 局 `isTimed:true`；HUD「限时 5 分钟 · 剩余 04:57」→ 04:53（3.3s 内降 4s，不冻结）；390 宽下 `scrollWidth≤clientWidth`，HUD 矩形 left 25/right 365/width 340 无溢出；初始 `hud-timed` 非紧迫；完成 2 单仍在 Playing、completedOrders=2。
- T2-01..T2-10 PASS：用 `timed-deadline.py set <sid> +10` 把 DeadlineUtc 改到 now+10s（`2026-12-31 09:53:42.975028`，页面已加载的旧 deadline 为内存值，服务端按更早的 DB deadline 生效）；倒计时归零后自动 `join`/`GET state` 刷新切到 Finished；未完成 22 单 `Expired`、完成 2 单保持 Completed、active=null；标题「限时挑战结束」，副标题「时间到！本班次按已完成的 2 单结算，未完成订单不计件。」，徽章「限时挑战 · 时间到」，`data-state="timeout"`，成绩行「限时 5 分钟 · 完成 2 / 24 单」+「未完成订单不计件 · 仅按已完成订单结算」+ eyebrow `TIME UP · 限时结束`；数值与 state 一致：净收入 ¥19.50、计件 +¥19.50、事件奖励 +¥0.00、扣款 −¥0.00、订单 2/24、准确率 100%、评级 S、用时 05:00；结算后不再弹九宫格；页健康（无 undefined/NaN/raw 泄漏/破图/溢出、HUD 隐藏、无异常）。
- T3-01..T3-09 PASS：新建 5min goods 局，API 全速完成 24 单（耗时约 2.1s，远早于 5min）→ `status:Finished, timedOut:false, completedOrders:24, finishedAtUtc≈now, durationSeconds≈实际耗时`；页面自动切「限时挑战完成」：标题/副标题「在 5 分钟内完成全部 24 单，限时挑战达成！」，徽章「限时挑战 · 完成」、`data-state="done"`、pill「限时挑战 · 完成」、line「限时 5 分钟 · 完成 24 / 24 单」、note「限时内完成全部订单 · 计件与事件奖励照常结算」、eyebrow `TIME CHALLENGE · 限时挑战`；数值：净收入 ¥177.70（计件 +¥170.40、事件奖励 +¥7.30、扣款 −¥0.00、24/24、100%、S）；事件摘要「达成 2 · 未达成 0（共 2 个事件）」（bulletin:success、rush:success）；**T3-08 语音**见 §5；T3-09 页健康。
- 说明：T2-02 NOTE「未捕获到 is-urgent 瞬间（value 04:34）」——改 DB 到 now+10s 后页面处于刷新/重连，紧迫态只在倒计时 ≤30s 的短暂窗口出现，本脚本未在刷新后抢到 `is-urgent` 采样点；`is-urgent` 样式在 T2 期间值 04:34 时尚未到 ≤30s 窗口（页面跳过了 30s→0 的观察），紧迫态规则由代码与 T1-04（>30s 不紧迫）覆盖，**未能在真实浏览器中截到 is-urgent 类名**（已知测试覆盖缺口，不影响超时结算）。T2-11 NOTE 见 §5.4。

**D · digital R3 回归 8/8 PASS**：非 goods/physical；`state.barcode=PSORD:*`；订单卡无条码图（R3 原样，订单条码由显示端展示）、商品缩略图真实加载（`naturalWidth>0`）；`PSORD:` 扫单进入 awaiting_spec（`state.requiredSpecBarcode=PSSPEC:*`，规格步骤文案照旧）；扫 `PSSPEC:` → awaiting_labels（`allLabels[].rawCode=PSLABEL:*` 逐张成功）；扫完标签自动弹九宫格、字段 key 来自 `state.numericFields`、九宫格 0–9 填对并确认成功；完成一单进入下一单渲染正常；无 undefined/NaN/raw 泄漏/破图/溢出/异常。
> 备注：读 R3 源码发现，R3 扫码端在 Step1 **不渲染订单条码图**（只显示文字提示“请扫描显示端屏幕上的订单条码”+ 商品缩略图），条码图片仅规格/标签卡渲染。D 断言据此按 R3 实际 DOM 校验，不改产品。

**P · physical 回归 2/2 PASS**：`body.is-physical`、手动占位「输入条码 / 订单号」、提示实物物料模式、纸质订单徽标照旧；无商品条码徽标/无订单条码图、无破图/undefined/raw 泄漏。
> 依据 lead 指示 physical 仅做快速 spot-check（截图+文案/健康），未跑完整 physical 流程（写范围不含 physical 流程改动；R3 逻辑未动）。

## 4. “完成一单后不自动滚动”证据

### 4.1 代码改动
- 删除 `renderState()` 中换单回顶：`if (!changedToJob && prevOrderId && order && order.id !== prevOrderId) { window.scrollTo({ top: 0, ... }) }` —— **已整段移除**（这是唯一一处“完成一单切下一单时回顶”的滚动）。
- 保留：`setView()` 连接↔作业↔结算视图切换时的 `window.scrollTo(0,0)`（视图切换，非换单；R3 原有）；`renderNumeric()` 打开九宫格时对 `#numericFields` 的 `scrollIntoView({block:'nearest'})`（打开模态时允许把输入区滚入视野；已在该函数中用 `focus({preventScroll:true})`/`focusNumKey` 避免其它滚动）。
- 新增：`restoreUserScroll()` + `S.scrollHoldRaf`：换单渲染导致文档高度变化时，浏览器可能做 scroll anchoring 调整 scrollY；在 `renderState()` 换单后短时间内把 scrollY 钉回用户原位置（若用户在这期间主动滚动则让位）。实测该守护期间未产生可见跳动（采样见下）。
- 反馈浮层/新订单提示均为 `position:fixed`（`.complete-overlay`/toast/hint），不挤压文档流、不触发滚动。

### 4.2 U-only 最终复验（40/40，viewport 390×844，scrollH≈1711，maxScroll≈867）
| 用例 | 路径 | 前后 scrollY | 结果 |
|---|---|---|---|
| U-S1 | **UI 手动输入完整 `PSSKU:`** → o1（数字单）：接单（打开九宫格，允许 `scrollIntoView` 滚入视野）→ 填九宫格 → 确认 → 换到 o2 → 等 1.5s | 接单前 466 →（九宫格打开后）604 → 确认前 604 → 确认后 604 → 换单后 604 → 1.5s 后 604；基线 604，**漂移 0px** | PASS |
| U-S2 | **UI 手动输入纯 SKU** → o2（数字单）：完成 → 换到 o3 → 1.5s 后 | 接单前 604 → 扫完 604 →（九宫格）`beforeConfirm` 889 → 确认后 889 → 换单后 889 → 1.5s 后 889；**漂移 0px**，扫描完成瞬间不动（scanDrift 0） | PASS |
| U-S2b | 九宫格打开：允许把输入区滚入视口（604→889，scrollIntoView），要求不回顶、填格期间不乱跳 | 开始填格 889 = 填格结束 889 = 确认前 889 = 确认后 889（±0px），>0 未回顶 | PASS |
| U-S3 | **API 驱动** o3（scan→numeric，不经过扫码页 UI 提交）→ 页面 polling 收到新 state 换到 o4 → 等 1.5s | 换单前 607 → 换单后 607 → 1.5s 后 607；**漂移 0px** | PASS |
| U-S4 | **UI 完成 o4**（数字单）→ 换到 o5 → 1.5s | 确认前 607 → 换单后 607 → 1.5s 后 607；**漂移 0px** | PASS |
| U-S5 | 完成最后一单 o6 → 切到结算视图（**视图切换按设计回顶，非换单**） | 确认前 833 → 动画中 186 → 落定 0（settled）；进入 finish | PASS（允许） |

### 4.3 全量 run3 证据（另一局，o1 非数字 / o2 数字）
- U-S1：`before 476 → afterScan 623`（九宫格打开时 scrollIntoView 允许 476→623）→ `beforeConfirm/afterConfirm/afterAdvance/late 均 623`，基线 623，**漂移 0**。
- U-S2：`before 623 → afterScan 623 → beforeConfirm 623 → afterConfirm 623 → afterAdvance 623 → late 623`，**漂移 0**（该局 o2 打开九宫格时输入区已在视野内，未发生额外滚动）。
- U-S3：`before 854 → afterAdvance 854 → late 854`，**漂移 0**。
- U-S4：`before/beforeConfirm 854 → afterAdvance 854 → late 854`，**漂移 0**。
- 结论：两局、5 条路径（UI 完整 raw、UI 纯 SKU、API 驱动、UI 数字单、末单切结算）实测完成后 **换单 `scrollY` 保持用户原位置，偏差 0px**；未出现强制回顶。仅“最后一单→结算视图切换”会回到顶部（R3 既有视图切换行为，lead 允许保留）。

> 说明：因页面 CSS `scroll-behavior:smooth`，`window.scrollTo` 是动画；脚本采样一律“等滚动停稳”后再取值（`scrollToY()` / `waitScrollStable()`），否则会采到动画中途值（run3 U-S0/U-S5 的误报即由此而来，已修）。

## 5. AI 事件语音（`PS.voice`）证据

### 5.1 实现要点
- 接入点：`processEvents(events, state, initial)`（`scan.js`）中，`handleEvent()` 之后仅对 **fresh 事件**（`seq > S.lastSeenSeq`）逐条调用 `PS.voice.speakEvent(S.sessionId || state.id, ev)`；首次进入/重连/刷新 `lastSeenSeq=0` → 以最大 seq 为基线，不读旧事件；之后新事件按 seq 递增逐条调用。`handleActionResponse` 的 state 也经 `applyState→processEvents`（fresh 过滤），poll 不会重复读同 seq。`PS.voice.speakEvent` 内部再按 `ev:<sessionId>:<seq>` 做内存 + localStorage 跨标签去重，且只处理 `event_alert`/`event_bonus`/`event_fail`。
- 静音：`#soundToggle` 点击切换 `S.muted` 后 `syncVoiceMute()` 同步 `PS.sound.setEnabled(!S.muted)`；`PS.voice` 在静音时记录 `{spoken:false, reason:'muted'}`、不调用 `speechSynthesis.speak`。`initAudio()` 与 `openScanPage` 清理静音残留后保持同步。
- 语音库加载：`Scan.cshtml` 引入 `common.js`；`ensureVoiceLib()` 若发现 `window.PS` 未就绪，会动态插入 `/pack-sort/js/common.js` 并在 `load` 后回调；`PS.voice` 缺失时 `processEvents` 捕获异常不影响主流程（本次最终构建下 `PS.voice` 正常存在）。
- 测试 stub：`cdp.js` 在页面脚本前注入 `window.speechSynthesis`/`SpeechSynthesisUtterance` stub，记录 `window.__spoken`（每次真实朗读 `{text,at}`）与 `window.__speakCalls`；`window.__psVoiceLog` 由 `common.js` 记录（扫码端独立 `window.__psVoiceLog`，每个标签页各自一份）。`snap-page.js` 采集 `voiceLog`/`spoken`。

### 5.2 U-only 最终复验（扫码页同浏览器 profile 再开 display 标签页 `/PackSort?session=<sid>` 真实加载，`onSession:true`）
| 用例 | 场景 | 证据 | 结果 |
|---|---|---|---|
| U-V1 | 扫码端**独立在线**（尚无 display 标签页）；o1 完成后 o2 激活触发 `event_alert`（bulletin「AI 事件 · 临时新规」） | 扫码端 `__psVoiceLog` 仅 1 条 AI 事件：`key:"ev:1aab9684946940479774be80b90411cf:7"`, `deduped:false`, `spoken:true`，文本=「AI 事件 · 临时新规。AI 调度临时加规：订单 #02「精装艺术画册」须额外加贴「避光防晒」标签，完成本单可获 ¥2.20 事件奖励。」；stub `__spoken` 记录 1 次真实朗读 | PASS |
| U-V2 | 旧事件（connected/order_ok/order_completed 等）不进语音 | 日志仅 1 条 AI 事件（见上），无旧事件文本 | PASS |
| U-V3 | 打开 display 标签页后，o2 完成触发 `event_bonus`（「AI 事件奖励 · 已发放」） | `key:"ev:…:14"`：扫码端日志 `deduped:true, spoken:false`；显示端日志 `deduped:false, spoken:true`；各 1 条 | PASS |
| U-V4 | 跨标签去重只读一次 | 两端 `__spoken` 合计命中该事件文本 **1 次**（display 先朗读）；U-V1 的 alert 文本也只在扫码端读 1 次 | PASS |
| U-V6/U-V7 | o4 完成触发 o5 rush `event_alert`（「AI 事件 · 加急件」） | `key:"ev:…:25"`：扫码端 `deduped:true`、display `deduped:false, spoken:true`；stub 该事件文本仅 1 次 | PASS |
| U-M1 | 点击 `#soundToggle` 真实 UI 事件静音 | `aria-pressed:false`、label「开启音效」、`PS.sound` enabled=false | PASS |
| U-V8 | **静音**状态下完成 o5 触发 `event_bonus`（「AI 事件奖励 · 已发放」） | 扫码端 `__psVoiceLog`：`key:"ev:…:31"`, `deduped:false, spoken:false, reason:"muted"`，文本含事件标题/消息；stub `__spoken` 数量 before=1、after=1（未增加） | PASS |
| U-M2 | 再次点击 `#soundToggle` 恢复 | `aria-pressed:true`、`PS.sound` enabled=true | PASS |
| U-V5 | o3 完成只产生非 AI 事件，无 alert/bonus/fail | 语音日志条数不变 | PASS |

### 5.3 全量 run3 的 T3-08（静音解除后语音恢复，限时全完成局）
- 本局 2×`event_alert` + 2×`event_bonus` 全部朗读：`aiEvents`: `event_alert:39:AI 事件 · 临时新规`、`event_bonus:47:AI 事件奖励 · 已发放`、`event_alert:90:AI 事件 · 加急件`、`event_bonus:96:AI 事件奖励 · 已发放`；`voiceLog` 4 条均 `spoken:true, deduped:false`，key 形如 `ev:e39cb3a562504678a111d4e5968cce40:39`，文本含事件标题+消息；stub `__spoken` 4 次。PASS。

### 5.4 说明与限制
- **T2-11 超时后 `voiceLog` 为空**：T2 局在超时前仅完成 2 单（API 驱动，o1 无 AI 事件、o2 的 bulletin 在完成时已 resolved/failed），超时结算时后端只追加 `settled`（非 alert/bonus/fail，`PS.voice` 不读）而无新的 AI 事件；故超时瞬间无朗读、日志为空是符合设计的，非缺陷。T3 与 U 已分别证明 alert/bonus 在限时与商品条码模式下都朗读。
- 跨标签“谁先读”取决于两标签收到 state 的先后（run3：扫码端先读 alert，display 先读 bonus；U-only：display 先读 bonus/rush）。两种都验证了“恰好一端 `spoken:true`、另一端 `deduped:true`、真实 stub 只读 1 次”。
- 语音只在扫码端/显示端页面打开且 `PS` 就绪时生效；本次环境无真实音频设备，以 stub 拦截验证调用；真实 TTS 由浏览器 `speechSynthesis` 提供。
- `PS.voice` 不朗读 `settled`、`connected`、`order_*`、`spec_*`、`label_*` 等非 AI 事件（按 common.js 设计）。

## 6. 真实浏览器与交互方式
- 全部操作经原生 CDP：`Page.navigate`、`Input.dispatchMouseEvent`（真实点击 `#manualSend`、`#keypad .key[data-key]`、`#numericConfirm`、`#soundToggle`）、`Input.insertText`（模拟键盘/扫码枪向 `#manualInput` 输入）、`Input.dispatchKeyEvent`（Enter 提交）；非直接调用内部 JS 提交。页面 polling/join 走真实网络。
- 摄像头/扫码枪：本轮使用真实 UI 的**手动输入框/键盘输入**（模拟 HID 扫码枪与人工输入），未注入假摄像头帧；camera 解码路径为 R3 既有代码未改动（`PSSKU:` 路由在 `routeCode` 统一处理，手动与解码共用）。
- API 驱动仅用于：U-S3 的独立于 UI 的下一单推进、T3 的 24 单全速完成、T2 的 2 单准备；其余完成均经扫码页真实 UI。
- 显示端标签页：同浏览器 profile 内新开 1440×900 标签，真实登录后打开 `/PackSort?session=<sid>`，用于跨标签语音去重；截图 `r4-scan-display-1440.png`、`r4-scan-goods-voice-display-390.png`。

## 7. 截图清单
`scripts/pack-sort/e2e-r4-scan/shots/`（关键图已复制到 `docs/pack-sort/screenshots/r4-scan-*.png`，未覆盖任何 `r3-*`）：
| 截图 | 说明 | docs 文件名 |
|---|---|---|
| `r4-scan-goods-step1-390.png` | goods Step1「扫描商品条码接单」+ 商品条码模式徽标 + 商品信息/缩略图，无订单条码图/破图 | `r4-scan-goods-step1.png` |
| `r4-scan-goods-numeric-modal-390.png` | goods 扫 PSSKU 后自动弹数字九宫格（数据来自 state.numericFields） | `r4-scan-goods-numeric.png` |
| `r4-scan-goods-o2-numeric-modal-390.png` | 另一局 goods 数字九宫格（o2） | — |
| `r4-scan-goods-finish-untimed-390.png` | goods untimed 结算（非限时，原 R3 结算样式） | `r4-scan-goods-finish-untimed.png` |
| `r4-scan-goods-muted-390.png` | 静音状态（sound 关闭）作业页 | `r4-scan-goods-muted.png` |
| `r4-scan-goods-voice-display-390.png` | 同浏览器打开显示端标签页（跨标签去重场景） | `r4-scan-goods-voice.png` |
| `r4-scan-timed-hud-390.png` | 限时 HUD「限时 5 分钟 · 剩余 04:5x」，390 无溢出 | `r4-scan-timed-hud.png` |
| `r4-scan-timedout-finish-390.png` | 超时结算「限时挑战结束」、完成 2/24、未完成不计件、净收入 ¥19.50 | `r4-scan-timedout-finish.png` |
| `r4-scan-timed-done-finish-390.png` | 限时全完成「限时挑战完成」、24/24、净收入 ¥177.70 | `r4-scan-timed-done-finish.png` |
| `r4-scan-digital-o1-step1-390.png` | digital 回归 Step1（文案/商品图） | `r4-scan-digital-step1.png` |
| `r4-scan-digital-o1-spec-390.png` | digital 规格步骤（PSPEC 提示/条码图） | — |
| `r4-scan-digital-o1-labels-390.png` | digital 标签步骤（PSLABEL 条码卡） | `r4-scan-digital-labels.png` |
| `r4-scan-digital-o1-numeric-390.png` | digital 数字九宫格 | `r4-scan-digital-numeric.png` |
| `r4-scan-physical-step1-390.png` | physical 文案回归 | `r4-scan-physical-step1.png` |
| `r4-scan-voice-log.png` / `r4-scan-voice-log-full.png` | 语音日志可视化（全量 run：U+T+T3，`spoken/deduped/muted`、key、文本） | `r4-scan-voice-log.png` |
| `results/r4-scan-voice-log-uonly.html` | 语音日志可视化（U-only 最终复验 HTML；PNG 版为全量 run 的 `shots/r4-scan-voice-log.png`） | — |
| `r4-scan-display-1440.png` | 显示端 1440×900 同局（goods 展示） | `r4-scan-display-1440.png` |
| `r4-scan-digital-o2-*.png`、`r4-scan-digital-o1-numeric-390.png` 等 | 第二单 digital 各阶段留档 | — |

## 8. 已知问题 / 测试覆盖缺口 / 遗留
1. **显示端 E2E flag**：本 E2E 在 `SCAN_E2E_IGNORE_DISPLAY_FLAG=1` 下执行（开跑时 display flag 尚未出现），与 display-r4 的真实浏览器 E2E 并行（不同 session；本脚本只用自己新建的 session 的 `scannerKey` API 与页面）。`scripts/pack-sort/_r4_display_e2e_done.flag` 于 18:02:31 落盘（晚于本 E2E 全部实跑 17:52–18:01），显示端 E2E 已自行完成；如并行期间 display 的 `flow-regress` 对 active session 有影响，本脚本 U/T 局（17:52–17:56）与 U-only 复验（17:59–18:01）未受影响，所有 state 断言通过。本端 `_r4_scan_e2e_done.flag` 于 18:02:57 落盘。
2. **`_r4_backend_ready.flag`** 存在（17:26:33）；运行期间服务 PID 30184 稳定，无重启；后端要求未清 DB，本次未重置。
3. **is-urgent 紧迫态未在浏览器中截到**（T2-02）：改 DB deadline 到 now+10s 后页面刷新直接进入 ≤10s 窗口/结算，脚本未采到 `is-urgent` 类名；样式与 `renderTimedHud` 的 ≤30s 判断已在代码中，T1-04 验证 >30s 不紧迫。属测试缺口，不影响超时结算与倒计时正确性。
4. **超时语音**：超时结算只会产生 `settled`（不朗读）；若超时时有未达成 AI 事件，后端会追加 `event_fail`（title「AI 事件未达成 · 限时结束」），`PS.voice` 会朗读；本轮 T2 超时前 AI 事件已达成，未产生 event_fail，因此“超时 event_fail 朗读”未在真实浏览器中直接验证（代码路径与 alert/bonus 相同，`PS.voice` 处理 `event_fail`）。T2-11 日志为空属预期。
5. **goods 自动过规格/标签**：按 backend-r4 新状态机，扫 `PSSKU:` 后规格/标签自动通过，扫码端不再出现 goods 的 awaiting_spec/awaiting_labels 实际停留画面；但代码仍保留 goods 下无条码图/实体卡提示的渲染分支（`renderStage`/CSS）以应对固定 state/重连/异常态，并有 `normalizeManualCode` 的 PSSPEC/PSLABEL 处理；该分支未在真实后端流程中停留截图（仅静态逻辑保证）。
6. **camera 解码 `PSSKU:`**：`handleDecoded → routeCode` 统一前缀路由；本轮通过手动输入框输入 `PSSKU:<sku>` 验证路由与接单（与解码共用 `routeCode`），未使用假摄像头帧验证 ZXing 解码本身（R3 真实摄像头/解码未改动）。
7. **U-S2b / U-S5 口径**：九宫格打开时 `scrollIntoView` 允许把数字输入区滚入视野（U-S2b：如 604→889、run3 623→729）；最后一单进结算的视图切换 `scrollTo(0,0)` 允许（U-S5：动画到顶 0）。两者均不是“完成一单切下一单自动滑动”；换单路径 U-S1..U-S4 实测漂移 0px。
8. **`scroll-behavior:smooth`**：页面平滑滚动导致任何 scroll 采样都必须等停稳；R4 脚本已内置等待（`scrollToY`/`waitScrollStable`），后续若复用 R3 的滚动断言需注意。
9. **`Scan.cshtml` 的 common.js 引入**：新增的 `<script src="~/pack-sort/js/common.js">` 属于 Razor 编译视图，需后端重建后才会下发到 Scan 页；本次后端在 17:18:56 重建后已生效（`probe-ps.js` 实测页面含 `script[data-ps-lib]` 且 `window.PS.voice` 可用）；`scan.js` 仍有 `ensureVoiceLib()` 兜底。提醒 lead 在最终交付说明中注明“后端需包含 rebuild 后的视图”。
10. **physical 仅 spot-check**（文案+健康），未跑完整 physical 流程（R3 既有代码未改，写范围不含）。

## 9. 附：对局与样本（便于复查）
| 阶段 | 对局 | 说明 |
|---|---|---|
| U（run3-full） | sid `d3bbc5e416664a0b9758344ee2784960` / room `8R7JRX` | goods untimed basic 6 单：1 yoga_mat(num2)、2 cookware_set(num0)、3 wireless_mouse(num2)、4 air_fryer(num2)、5 phone_case(num2)、6 office_chair(num0)；6/6 完成（净收入 ¥43.80，评级 S） |
| U（U-only 最终） | sid `1aab9684946940479774be80b90411cf` | goods untimed basic 6 单（o1 数字、o2 数字、o4 数字、o1..o6 全 UI/API 混合完成，6/6；U-V1 alert 关键 `ev:…:7`；o5 earbuds、o6 fitness_band） |
| T1/T2 | sid `e505cc9b82f14c2090ca6eeb9ca847d9` / room `5STNYA` | 5min goods；完成 2/24 后 DB deadline 改到 now+10s → timedOut，22 Expired，净收入 ¥19.50，评级 S |
| T3 | sid `e39cb3a562504678a111d4e5968cce40` / room `5C2D43` | 5min goods；API 24 单全完成（2.1s）→ timedOut=false，净收入 ¥177.70，bonus ¥7.30，评级 S；4 条 AI 事件语音 |
| D | sid `e57cc3ffe616498aa2a5f66f7d5a470a` / room `U7Y7HM` | digital basic；完成 2 单验证全链路 |
| P | sid `31033580084c4a838c8e2f33faba140f` / room `3V7UEC` | physical basic 文案/健康 spot-check |

> 另：backend-r4 的演示样本（5min 全完成 `1bcb6d6e38b94710973e0ef6475a5b23`、5min 超时 `53457872870b42eaa246979c1f227a30` 等）保留在 DB，未动；本报告 T2/T3 用自己新建的局，避免污染演示样本。
