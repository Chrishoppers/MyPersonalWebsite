# AURORA PACKFLOW · 第四轮（R4）后端实现与联调说明

> task-21 / backend-r4 ｜ 最后更新：2026-12-31 17:25（Asia/Shanghai）
> 范围：`PackSort/Models/PackSortModels.cs`、`PackSort/Services/PackSortService.cs`、`PackSort/Controllers/PackSortController.cs`、`PackSort/Controllers/PackSortApiController.cs`（仅这 4 个 .cs；未改 Views / JS / CSS / 商品目录 / `common.js`）。

## 0. 当前状态 TL;DR

| 项 | 值 |
|---|---|
| 服务 | **在线**：`http://127.0.0.1:5088`，监听进程 **PID 30184**（17:20:06 启动，`ASPNETCORE_ENVIRONMENT=Development`） |
| 构建 | `.build-r4\MyPersonalWebsite.dll`（17:18:56，9,053,696 bytes）；最终 `dotnet build MyPersonalWebsite.csproj --no-restore -o .build-r4 -v:q`：**0 警告 0 错误**（`_r4-build.log`，增量 up-to-date 1.56s） |
| 构建内容 | 含 pages-r4 于 17:07–17:12 落盘的 `Views/PackSort/Print.cshtml`（`三档货池 36 / 73 / 108`、`36 / 73 / 108`）与 `Admin.cshtml`（`R4 补充`、`不受此值影响`）；已在新服务上实测可见 |
| 接口自动化 | **PASS 314 / FAIL 0**（20.1s，`_r4-api-test.ps1`，输出 `_r4-api-test.out.txt`，证据 `_r4-api-evidence.json`） |
| 页面补验 | pages-r4 在新服务上只读补验 **71/71 PASS**（`e2e-r4-pages/REPORT.md`） |
| DB | `App_Data/packsort.db`，`PackSortSessions` 截至 17:26 共 41 行（我交付时 17:20 为 40 行；17:24 起 display-r4/scan-r4 的浏览器 E2E 正在新增对局，行数与榜单数字会继续变）；R4 未重置、未清库。**是否有进行中对局以 `overview.activeSessionStatus` 为准**（17:25–17:27 观察到 E2E 局 `d08d47e2…` 已 Finished、`5d8780…` 为 Lobby/Playing；`overview.activeSessionId` 只是「最近 join 的 session」，已结束也会保留） |
| 其它 | 详细样本 state 原始 JSON 在 `scripts/pack-sort/_r4_sample_states/`；DB 小工具 `scripts/pack-sort/_r4_db.py` |

---

## 1. 服务、启动与健康检查

**URL**：`http://127.0.0.1:5088`（本机；页面 `/PackSort`、扫码 `/PackSort/Scan/{roomCode}`、管理 `/PackSort/Admin`、打印 `/PackSort/Print`）。

**启动命令**（与当前运行实例一致；工作目录 `C:\Users\CSH\Desktop\1`）：

```powershell
Set-Location 'C:\Users\CSH\Desktop\1'
$env:ASPNETCORE_ENVIRONMENT = 'Development'   # 必须；否则管理员不能登录
$p = Start-Process -FilePath 'dotnet' `
  -ArgumentList '.build-r4\MyPersonalWebsite.dll','--urls','http://127.0.0.1:5088' `
  -WorkingDirectory 'C:\Users\CSH\Desktop\1' -WindowStyle Hidden `
  -RedirectStandardOutput 'scripts\pack-sort\_r4-server.out.log' `
  -RedirectStandardError  'scripts\pack-sort\_r4-server.err.log' -PassThru
$p.Id | Out-File 'scripts\pack-sort\_r4-server.pid' -Encoding ascii
```

- 当前 PID **30184** 记录在 `scripts/pack-sort/_r4-server.pid`；标准输出 `_r4-server.out.log`（`Failed to determine the https port for redirect` 为无害提示），错误日志 `_r4-server.err.log` 为空；启动到可用约 3–4 秒。
- 健康检查：`GET /PackSort/api/overview` 未登录 → 401；登录后 → 200 且 `username=admin`、`difficulties.Count==3`。`GET /Auth/Login` → 200。`GET /PackSort/Print`、`/PackSort/Admin` 登录后 → 200。
- **若必须重启**（先告知 lead / 前端；会短暂中断）：`Stop-Process -Id ([int](Get-Content 'scripts\pack-sort\_r4-server.pid')) -Force` → 确认 `Get-NetTCPConnection -LocalPort 5088 -State Listen` 为空 → `dotnet build MyPersonalWebsite.csproj --no-restore -o .build-r4 -v:q` → 用上面命令重新启动并更新 `_r4-server.pid`。
  - 重建前确认工作区里 pages-r4 的 `Views/PackSort/Print.cshtml`、`Admin.cshtml`（17:09 版本）仍在；本机 `dotnet build` 是增量的，若产物已最新会直接跳过编译（当前 `.build-r4` 已正确，无需再动）。

### 测试账号与登录

- 管理员：**`admin` / `admin123456`**（仅 `ASPNETCORE_ENVIRONMENT=Development` 下可登录）。
- 浏览器 demo 一键登录：`GET http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/PackSort`。
- 脚本表单登录：`GET /Auth/Login` → 正则取 `name="__RequestVerificationToken" ... value="..."` → `POST /Auth/Login` 表单 `username / password / __RequestVerificationToken`，保存 cookie 会话。
- CSRF：写操作（`POST/PUT/DELETE`）需带 `RequestVerificationToken` 请求头（值与登录 cookie 配套；测试脚本 `Http` 函数已封装，获取方式见 `_r4-api-test.ps1` 顶部）；**GET 只读接口不需要 CSRF**（排行榜、state、overview、settings 均为 GET）。未登录 GET 排行榜 → 401 JSON。

---

## 2. 本轮改动清单

| 文件 | 内容 |
|---|---|
| `PackSort/Models/PackSortModels.cs` | `MaterialMode` 合法值扩为 `digital \| physical \| goods`（`IsKnownMaterialMode` / `NormalizeMaterialMode` 与注释）；`PackSortSession` 新增 `TimeLimitMinutes`、`TimedOut`、`DeadlineUtc`；`PackSortStateDto` 新增 `TimeLimitMinutes`、`IsTimed`、`TimedOut`、`DeadlineUtc`、`RemainingSeconds`、`GoodsBarcode`、`GoodsBarcodeUrl`；`PackSortOrderDto` 新增 `GoodsBarcode`、`GoodsBarcodeUrl`；`DifficultyDto` 新增 `TimedOrderTarget`；`HistoryRoundDto` 新增 `TimeLimitMinutes`、`TimedOut`；`PackSortOverviewDto` 新增 `ActiveSessionTimeLimitMinutes`；新增 `PackSortLeaderboardRowDto` / `PackSortLeaderboardDto` |
| `PackSort/Services/PackSortService.cs` | `TimedOrderTarget(code)`（basic 24 / advanced 30 / master 36）与 `IsValidTimeLimit`；`EnsureSessionColumns` 补 3 列（`TimeLimitMinutes INTEGER NOT NULL DEFAULT 0`、`TimedOut INTEGER NOT NULL DEFAULT 0`、`DeadlineUtc TEXT NULL`，ALTER TABLE 兼容旧库）；timed 生成不重复订单（全池洗牌取前 N）；join 开始计时写 `DeadlineUtc`；`EnsureTimedDeadlinesLocked` / `SettleTimedOutLocked` 惰性超时结算（幂等、持久化、广播）；goods 模式 state/action 净化（剥离订单/规格/标签/数字原始码，填 `PSSKU:` 商品码）；goods 扫码/人工接单语义；`GetLeaderboard` |
| `PackSort/Controllers/PackSortController.cs` | `OrderSheet`：`goods` 对局 → `302 /PackSort?orderSheet=unsupported`（不输出任何订单条码）；digital/physical 不变；`Barcode` 的 `AllowedRaw` 白名单放开 `PSSKU:` 前缀（`PSSKU:gas` → 200 PNG，`HACK:123` → 400） |
| `PackSort/Controllers/PackSortApiController.cs` | `POST sessions` 接收 `timeLimitMinutes`（query **或** JSON body，均支持；非法 → 400 `限时时长仅支持 5 分钟或 10 分钟`）；`GET /PackSort/api/leaderboard` 新接口；补 `GET /PackSort/api/settings`（原只有 POST → 405，现 200，返回 `{ok:true, settings:{...}}`） |

> 说明：`PackSort/Hubs/PackSortHub.cs` 未改；state 广播仍走既有 `StateUpdated`（超时结算同样广播）。`Views/`、`wwwroot/pack-sort/`、`PackSortCatalog*.cs`、`gen_round4_catalog.py`、`common.js` 均未动。

---

## 3. 契约 A：物料模式 `goods`（只显示商品条码）

### 3.1 创建 / 模式
- `materialMode` 合法值：`digital | physical | goods`；`goods` 三档班次均可用，不受难度解锁影响、与物料无关。
- 非法值提示：`未知的物料模式…`（400）；缺省仍为 `digital`。

### 3.2 state / 响应字段（仅 `goods` 模式有值；非 goods 为 `""` / `null`）
- 订单（`orders[]`）：
  - `goodsBarcode = "PSSKU:" + sku`；`goodsBarcodeUrl = "/PackSort/Barcode?text=PSSKU%3A<sku>&mw=3&h=160"`（`Uri.EscapeDataString` 后的 URL，`text` 参数为 `PSSKU%3A…`）。
  - 其它码全部剥离：`barcode=""`、`barcodeUrl=""`、`requiredSpecBarcode=""`、`requiredSpecBarcodeUrl=null`；`labelDefs[].rawCode=""`、`labelDefs[].barcodeUrl=""`。
- 全局：`allLabels[].rawCode=""`、`allLabels[].barcodeUrl=""`；`allDigits=[]`；`specs[]` 仅箱型说明、**无码**（保留 8 项供展示）；订单 `labels` / `extraLabels` / `labelDefs` 的 `id` 等仍保留（供贴标/语音/展示）；`numericFields[].value` **保留**（期望值，前端只读展示/扫码端数字弹层用，不是条码）。
- 顶层 `goodsBarcode` / `goodsBarcodeUrl` = **当前 active 订单**的 SKU 码（无 active 时为 `""` / `null`；例如 awaiting_numeric 阶段保持当前 `PSSKU:`；已完赛为 `""`/`null`）。无 active 时取 `orders[activeOrderId].goodsBarcode` 或按 `orders[].sku` 自取。
- **净化范围**：所有返回 state 的入口（controller `GetState`、`Act` 的 `state`、join 响应、overview 内嵌 state?、hub 广播缓存、action 响应里的 `message/event/events` 文本——`SanitizeGoodsText` 去除文案里的 `PSORD:/PSSPEC:/PSLABEL:/PSNUM:` 片段、`SanitizeActionForGoods` 净化响应嵌套对象）。实测全流程 250 个 goods 响应，`PSORD:` / `PSSPEC:` / `PSLABEL:` / `PSNUM:` 原文泄漏 **0 条**（URL 编码的 `PSSKU%3A` 是商品码，不算泄漏；`PSORD%3A` 仅出现在 digital 的 OrderSheet 页面）。
- 非 goods 模式：`goodsBarcode=""`、`goodsBarcodeUrl=null`；order 级同；其它行为与 R3 完全一致（digital 订单条码仍是 `PSORD:<orderNo>`，规格 `PSSPEC:<spec>`，标签 `PSLABEL:<id>`）。

### 3.3 扫码 / 输入动作（`POST /PackSort/api/sessions/{id}/action`）
payload 基础形状（测试脚本 `Invoke-Act`）：`{ "type": "scan", "rawCode": "...", "key": "<scannerKey>", "actionId": "<guid>" }`；数字：`{ "type": "numeric", "values": { "qty": "2", "box": "6", ... }, "key": "...", "actionId": "..." }`。`key` 即创建/join 拿到的 `scannerKey`。

`goods` 模式下的接单（等价于订单条码）：
1. `type:"scan", rawCode:"PSSKU:<sku>"`：
   - 无进行中订单：匹配本局 `Status=="Queued" && Sku==sku` 的订单接单；找不到 → 按**错码**扣款（`penaltyWrongCode × 难度倍率`），文案不泄露别单信息。
   - 已有 active 订单：SKU 相同 → 幂等/重复提示（`outcome:"ignored"`，不扣款）；SKU 不同 → 按「**扫错订单**」扣款（`penaltyWrongOrder × 倍率`），文案含当前订单号与「当前订单」。
   - 同一 SKU 有多张 Queued（理论唯一）取 `Seq` 最小。
2. **人工输入**（同样走 `type:"scan"`，`rawCode` 为纯文本，无前缀）：
   - 依次匹配 `orderNo`（不区分大小写）→ `sku`（**仅 goods 匹配 sku**，不区分大小写）；`PSORD:<orderNo>` 仍兼容。
   - 非 goods 模式收到 `PSSKU:…` → 按错码/忽略（原逻辑不变）。
3. 规格 `PSSPEC:`、标签 `PSLABEL:`、数字 `PSNUM:`（若流程用到）在 goods 下仍按原逻辑接受（供实体卡/九宫格场景）。
4. **goods 下的自动核对**（已实测）：扫对 `PSSKU` / plain orderNo / plain sku 接单成功后，**规格与标签自动核对通过**（`order_ok` + `spec_ok` + 每个 `label_ok`，含临时新规 `extraLabels` 追加的标签）；随后：
   - 该单有数字项（`numericFields` 非空）→ 进入 `stage:"awaiting_numeric"`，需 `type:"numeric"` 提交正确值才 `Completed`（错值扣 `penaltyWrongQty × 倍率`，`outcome:"error"`）；
   - 无数字项 → 直接 `Completed`（`stage:"done"`），下一单自动激活。
   - 若某单在等待数字阶段重复扫同 `PSSKU` → `ignored` 重复提示不扣款；扫别的 SKU → 扫错订单扣款。
   - 数字阶段错误数字 → `wrong_qty` 扣款；正确 → 完成。
   - 注意：数字接口 `values` 用**字符串**值，键取自 state `numericFields[].key`、值取 `numericFields[].value`（如 `{qty:"2", box:"6"}`）。
5. 错误文案与原有 `outcome`：`ok:false` 时 `outcome` 为 `wrong_code` / `wrong_order` / `wrong_qty` 等，`delta` 为扣款额（state `deducted` 增加），HTTP 仍 200；动作响应的 `state` 为净化后的 goods state。
6. `GET /PackSort/OrderSheet/{id}`：goods → `302` 到 `/PackSort?orderSheet=unsupported`；physical 保持 200 可用；digital 现状 200 正常（页内条码图片 URL 为 `PSORD%3A…` 编码形式）。全局 `/PackSort/Print` 不隐藏、未改。
7. `GET /PackSort/Barcode?text=PSSKU:gas` → 200 `image/png`（匿名可访问）；`HACK:123` → 400。

**goods 实测样本**：T04（`037502e4…`，6/6，3 次违规扣款 5.0，net 43.65）覆盖 PSSKU 未知/错单/正确、重复扫、错数字/正确数字、plain orderNo 小写、plain sku 小写、PSORD 兼容、bulletin 追加标签、自动过规格/标签。

---

## 4. 契约 B：限时模式 5 / 10 分钟

### 4.1 创建
`POST /PackSort/api/sessions`，`timeLimitMinutes` 可放 query 或 JSON body：
```http
POST /PackSort/api/sessions?difficulty=basic&materialMode=goods&timeLimitMinutes=5
```
或
```json
{ "difficulty": "basic", "materialMode": "goods", "timeLimitMinutes": 5 }
```
- 仅允许 `0`（缺省，不限时）/ `5` / `10`；其它（3、7、15、abc、5.5 等）→ **400** `{"ok":false,"message":"限时时长仅支持 5 分钟或 10 分钟"}`（不创建对局、不入历史）。
- 校验顺序：difficulty → materialMode → timeLimitMinutes（实测非法请求均 400 且不产生 session）。
- 响应（创建成功）：含 `sessionId`、`roomCode`、`scannerKey` 与 `state`；state 在 Lobby 阶段：`status="Lobby"`、`timeLimitMinutes=5|10`、`isTimed=true`、`timedOut=false`、`deadlineUtc=null`、`remainingSeconds=0`、`totalOrders=24|30|36`、`orders=[]`（订单在扫码端 join/StartRound 时生成）。

### 4.2 限时目标与订单
- `TimedOrderTarget`：**basic 24 / advanced 30 / master 36**（`PackSortService.TimedOrderTarget(code)`；`DifficultyDto.TimedOrderTarget` 下发；三档 `itemCount` 36/73/108）。`DifficultyDto.OrderCount` 仍为**不计时**单数 6/8/10。
- 计时对局在 `StartRoundLocked`（扫码端首次成功 join）时：从 `ItemsFor(def.Code)` 全池随机打乱取前 N（N=24/30/36，池 36/73/108），**不重复**（订单 `sku`、`orderNo` 均唯一；`orderNo` 仍 `PS-<池前缀>-<seq>`，seq 从 1 到 N）。
- `TotalOrders = orders.Count`（timed 精确 24/30/36）；untimed 仍 `ordersPerRound + offset`（4–12）与现有桶逻辑不变。
- AI 事件计划沿用原难度规则（basic 2 / advanced 4 / master 5 个 planned incidents），按触发单序生成、不越界：如 basic 24 单 → bulletin 在 seq 8、rush 在 seq 17（索引 7、16）。事件奖励/扣款/计件单价与 untimed 完全一致。
- 计时起点：join 成功、`StartRoundLocked` 时 `DeadlineUtc = now + TimeLimitMinutes 分钟`（UTC）；untimed `DeadlineUtc=null`。Lobby 无 deadline。`StartedAtUtc`/`ConnectedAtUtc` 语义保持。

### 4.3 state 新字段（`GET /PackSort/api/sessions/{id}/state`；每次 GET 都返回最新值）
| 字段 | 类型 | 说明 |
|---|---|---|
| `timeLimitMinutes` | int | 0 / 5 / 10 |
| `isTimed` | bool | `timeLimitMinutes > 0` |
| `timedOut` | bool | 是否因超时结算；提前完成或进行中为 false |
| `deadlineUtc` | string? | ISO UTC（如 `2026-12-31T09:20:38.0690340Z`），untimed/Lobby 为 null |
| `remainingSeconds` | int | Playing 且有 deadline：`max(0, ceil((deadline-now).TotalSeconds))`；其余 0（Lobby 0、Finished 0） |
| `serverNowUtc` | string | 每次响应实时生成（ISO UTC）；前端倒计时以 `deadlineUtc - serverNowUtc` 校准 |

其余既有字段不变：`status`（Lobby / Playing / Finished / Abandoned）、`durationSeconds`、`finishedAtUtc`、`earned/eventBonus/deducted/net`、`completedOrders/totalOrders`、`wrongScans`、`accuracyPct`、`grade`、`events`、`incidents`、`orders` 等。

### 4.4 到期惰性结算
- 触发点：所有 load/serve state 的入口先 sweep —— `GetState`、`Act`、API session GET、`overview`、`leaderboard`、`join`、`scan/join`、`abandon`（以及创建/列表类读取）。实现：`EnsureTimedDeadlinesLocked(now)` 扫 DB 中 timed+Playing+有 deadline 的会话，逐个 `SettleTimedOutLocked`（幂等）。
- 判定：`TimeLimitMinutes>0 && Status=="Playing" && DeadlineUtc<=now`。
- 结算内容：
  - 未完成订单：`Status="Expired"`、`Stage="expired"`（**保持原 seq/id/字段**，仅状态变更；不计件、不扣款、不可再操作）。已完成订单保持 `Completed`/`done`。
  - 仍 `active` 的 incidents：`status="failed"`（`awarded=0`、`resolvedAtUtc=now`、`message`/`resultMessage` 含「限时结束，事件未完成…」），并各追加一条 `event_fail` 事件：`type:"event_fail"`、`amount:0`、`title:"AI 事件未达成 · 限时结束"`、`message:"限时结束，订单 #08「磁吸防摔手机壳」的 AI 事件未完成，事件奖励 ¥3.40 作废。"`（订单名/金额按实际），`seq` 为下一事件序号、`orderId` 为告警单 id。无奖励。
  - 会话：`Status="Finished"`、`TimedOut=true`、`FinishedAtUtc=DeadlineUtc.Value`、`DurationSeconds=TimeLimitMinutes*60`；重算 `Earned/EventBonus/Deducted/Net/CompletedOrders/Grade/AccuracyPct`（沿用现有结算/汇总逻辑）。追加 `settled` 事件：`type:"settled"`、`outcome:"success"`、`kind:"settled"`、`title:"限时结束 · 超时结算"`、`message:"限时 5 分钟已到，完成 7/24 单；计件 ¥39.20 + 事件奖励 ¥0.00 − 扣款 ¥0.00，本局净收入 ¥39.20，评级 S。未完成订单已作废，不再计件。"`、`amount=net`。
  - 持久化（DB + orders/events JSON）并广播 `StateUpdated`。重复 sweep/重复 GET 幂等（Finished 后不再处理）。
- 提前完成全部订单：走原完成流程，`TimedOut=false`、`FinishedAtUtc=now`、`DurationSeconds=实际耗时`（秒；样本 T05=3s、T07=4s）；提前结算可入榜。
- 到点后的迟到动作：`Act` 先 sweep，若已结算返回 `ok:true`、`outcome:"ignored"`、`message:"本局已到时限并完成结算，迟到操作不再计分或扣款。"`，state 不变（不扣款、不加分、不改 net/wrongScans）；HTTP 200。重复动作/重复数字同理按现状幂等。
- 计时/难度：timed 也遵循难度；不影响计件单价、扣款倍率、AI 规则。untimed 完全不受影响（deadline null、不 sweep）。

### 4.5 实测 timed 样本
- **T05 5min basic goods 全跑完（提前结算）**：`1bcb6d6e38b94710973e0ef6475a5b23`；24/24；`durationSeconds=3`、`timedOut=false`、`remainingSeconds=0`、`status=Finished`；earned 170.3、eventBonus 7.3、deducted 0、net 177.6、wrongScans 0、accuracyPct 100、grade S；events 133（order_ok 24、spec_ok 24、label_ok 55==Σ各单 labels、order_completed 24、event_alert 2、event_bonus 2、event_fail 0、settled 1）；incidents 2 个 success。
- **T06 5min basic goods 超时结算**：`53457872870b42eaa246979c1f227a30`；7/24；`status=Finished`、`timedOut=true`、`durationSeconds=300`、`remainingSeconds=0`；未完成 17 单 `Expired`/`expired`；earned 39.2、eventBonus 0、deducted 0、net 39.2、wrongScans 0、accuracyPct 100、grade S；events 42；incidents 1 个 failed（`ev-08-bulletin`，`awarded=0`）；`event_fail` 为 seq 41（alert seq 40，orderId=`o8`），`settled` seq 42；DB `Status=Finished, TimedOut=1, DeadlineUtc=FinishedAtUtc='2026-12-31 09:20:38.069034', DurationSeconds=300, CompletedOrders=7, Net='39.2'`；超时后迟到 `scan`（PSSKU）/`numeric` 均 `ignored`，state 不变；重复 GET 不再变化。
- **T07 10min basic goods 全跑完**：`b3296b53b3a347f4a626e93c7154f5ca`；24/24；`durationSeconds=4`、`timedOut=false`、net 165.6（earned 158.3 + bonus 7.3）、events 132。
- **T08 限时 10min advanced/master 建局并 join（未跑完，随后主动 abandon）**：advanced `8fb3acea…`（30 单不重复、deadline≈600s、`remainingSeconds≈600`）；master `4991c169…`（36 单不重复）；abandon 后 `Abandoned`、不计入排行榜、无 Deadline 过期风险。
- 说明：**未做「超时结算但已发放事件奖励>0 且已扣款」的单独样本**；T06 的 `eventBonus=0、deducted=0`，其净收入=已完成计件 39.2（公式 `net = earned + eventBonus - deducted`）。逻辑与普通结算共用同一汇总函数（T04 已覆盖 3 次违规扣款 5.0 与 bulletin 奖励 3.95 的混合汇总；T06 的 DB 值与 state 一致）。

---

## 5. 契约 C：限时排行榜

`GET /PackSort/api/leaderboard?timeLimit=5|10&difficulty=all|basic|advanced|master&limit=10`（GET 只读，无 CSRF；需登录，未登录 401）。

| 参数 | 规则 |
|---|---|
| `timeLimit` | **必填**，仅 `5` 或 `10`；缺省/非法（3、abc、10.5…）→ 400 `限时排行榜仅支持 5 分钟或 10 分钟（timeLimit=5 或 10）。` |
| `difficulty` | 缺省 `all`；允许 `all\|basic\|advanced\|master`；非法 → 400 `难度筛选仅支持 all、basic、advanced、master。` |
| `limit` | 缺省 10；整数 1–50；非法（0、51、abc）→ 400 `limit 需为 1–50 之间的整数。` |

- 先 sweep 到期对局再统计。
- 入榜：`Status=="Finished" && TimeLimitMinutes==timeLimit && CompletedOrders>=1`；`difficulty!=all` 时再 `Difficulty==difficulty`。**未完成 / Abandoned / 超时且 0 单 / untimed 均不入榜**。
- 排序：`Net` 降序 → `CompletedOrders` 降序 → `WrongScans` 升序 → `FinishedAtUtc` 升序 → `Id` 升序；`rank` 从 1 连续编号（全量排序后编号，再取前 `limit`）。
- `total` = 符合条件全部条数；`rows` = 前 `limit` 条；`myRank` = 当前登录用户（`player` 等于当前用户名，忽略大小写）在符合条件**全部行**中的最佳名次（无则 0）；`isMe` = 该行 `player` 与当前用户忽略大小写相等（同一用户多条均标 true）。
- `difficultyName` 取 `PackSortCatalog.Difficulty(code).Name`（基础班 / 高级班 / 大师班）；`accuracyPct` 与 state 同口径（百分数，如 `100`）；`finishedAtUtc` ISO UTC 字符串。
- 新 DTO：`PackSortLeaderboardRowDto`（20 字段）与 `PackSortLeaderboardDto`（`timeLimit, difficulty, total, myRank, rule, rows`），位于 `PackSort/Models/PackSortModels.cs`。

### 响应样例（真实数据，2026-12-31 17:20 抓取；完整见 `_r4_sample_states/leaderboard-5min-all.json`、`leaderboard-10min-all.json`）

> 快照说明：17:20 抓取时 5min 榜 `total=12`、10min 榜 `total=4`（含 R4 开发过程的历史 timed 样本）。17:26 起前端 E2E 又完成了 1 局 5min basic goods（`d08d47e22dea4bfab70e70131ab58065`，room `QC8USN`，24/24，timedOut=false），5min 榜 `total` 变为 13；之后 E2E 可能继续新增，**实时数字以接口为准**（脚本断言均为动态计算，不依赖固定总数）。

`GET /PackSort/api/leaderboard?timeLimit=5&difficulty=all&limit=10`：
```json
{
  "timeLimit": 5,
  "difficulty": "all",
  "total": 12,
  "myRank": 1,
  "rule": "按实得净收入排序；同分依次比完成单数、违规次数、完成时间",
  "rows": [
    { "rank": 1, "sessionId": "509c7f71d63d47cc9b70b58f06013c2b", "player": "admin", "isMe": true, "difficulty": "master", "difficultyName": "大师班", "materialMode": "goods", "timeLimitMinutes": 5, "completedOrders": 36, "totalOrders": 36, "net": 345.25, "earned": 325.5, "eventBonus": 19.75, "deducted": 0.0, "wrongScans": 0, "accuracyPct": 100, "grade": "S", "durationSeconds": 3, "timedOut": false, "finishedAtUtc": "2026-12-31T09:05:16.6716223Z" },
    { "rank": 2, "sessionId": "1bcb6d6e38b94710973e0ef6475a5b23", "player": "admin", "isMe": true, "difficulty": "basic", "difficultyName": "基础班", "materialMode": "goods", "timeLimitMinutes": 5, "completedOrders": 24, "totalOrders": 24, "net": 177.6, "earned": 170.3, "eventBonus": 7.3, "deducted": 0.0, "wrongScans": 0, "accuracyPct": 100, "grade": "S", "durationSeconds": 3, "timedOut": false, "finishedAtUtc": "2026-12-31T09:20:42.0302616Z" }
    /* … 共 12 行；#11 超时局 5345…（net 39.2, timedOut true, durationSeconds 300）、#12 历史超时局 b87a…（net 6.0, 1/24, timedOut true） */
  ]
}
```
`GET /PackSort/api/leaderboard?timeLimit=10&difficulty=all&limit=10`：`total=4, myRank=1`；#1 `a39db8f174b348bda2f40cd7d4679a83`（基础班，net 179.6，24/24，2s）、#2 `0e3ec584…`（171.3）、#3 `2ef89a41…`（170.3）、#4 `b3296b53…`（T07，165.6，4s，timedOut=false）。

各分榜（17:20 时）：5min basic total=11 / advanced total=0 / master total=1；10min basic 含 4 条 10min 全为 basic，advanced total=0；`limit=1` 时 `rows` 仅 1 行但 `total` 仍 12、`myRank` 仍 1；缺省 `limit` → `rows` 10 行、`total` 12。

> 榜里含 R4 开发过程中 17:04 之后的历史 timed 样本（10 条 5min + 3 条 10min 旧样本），不是只有自动化测试的 T05/T06/T07；演示时如需干净榜可自行按 session 过滤或说明。

---

## 6. 其它契约 / 前端联调要点

- **语音**：后端不做 TTS。`events[]` 中 `event_alert`（AI 事件触发，`amount:0`）、`event_bonus`（奖励发放，`amount>0`）、`event_fail`（含超时未完成事件，`amount:0`）均有 `seq / atUtc / type / title / message / amount / orderId`（另有 `outcome / kind`）；`settled` 也有 `title/message/amount`。`event_fail` 超时文案：`title="AI 事件未达成 · 限时结束"`、`message="限时结束，订单 #08「磁吸防摔手机壳」的 AI 事件未完成，事件奖励 ¥3.40 作废。"`。前端 `PS.voice.speakEvent` 可直接按 `type` 朗读；后端未改 `PackSortEventDto` 结构、未动 `common.js`。
- **Overview**：`GET /PackSort/api/overview`（先 sweep）→ `difficulties[]` 每档含 `orderCount`（6/8/10）、`timedOrderTarget`（24/30/36）、`itemCount`（36/73/108）、`specCount`、`labelCount` 等；`activeSessionId`（最近 join 的 session；**已结束也会保留**，请配合 `activeSessionStatus` / `activeSessionDifficulty` / `activeSessionMaterialMode` / `activeSessionTimeLimitMinutes` 判断）；`recentRounds[]`（HistoryRoundDto）含新字段 `timeLimitMinutes`、`timedOut`，timed 已结算局（含超时局 T06）会出现在其中：如 `{id:"53457872…", status:..., completedOrders:7, totalOrders:24, net:39.2, durationSeconds:300, timeLimitMinutes:5, timedOut:true}`。
- **R4 没有 `/PackSort/api/history` 接口**（请求会被当作未知 API 路由；R3 亦无）。历史战绩统一从 `overview.recentRounds` 取（已包含 timed 已结算对局与 `timeLimitMinutes/timedOut`）；`_r4-api-test.ps1` 已按此断言。
- **`GET /PackSort/api/settings`** 现为 200 `{ok:true, settings:{...}}`（含 16 档 `pieceRate*`、5 个 `penalty*`、`ordersPerRound`、`updatedAtUtc`、`updatedBy`）；`POST /PackSort/api/settings` 校验与 R3 一致。
- **订单 `status`/`stage` 取值**：`Queued`/`awaiting_order`（未激活）、`Active`/`awaiting_spec`|`awaiting_labels`|`awaiting_numeric`、`Completed`/`done`、`Expired`/`expired`（仅限时超时未完成）；incident `status`：`active`/`success`/`failed`（超时）/…；`state.activeIncident` 在无活跃事件时为 `null`。
- **state 顶层字段全表（T05 实测，49 个）**：`id, roomCode, scanPath, username, status, createdAtUtc, connectedAtUtc, finishedAtUtc, serverNowUtc, totalOrders, completedOrders, timeLimitMinutes, isTimed, timedOut, deadlineUtc, remainingSeconds, earned, deducted, eventBonus, net, eventCount, penaltyCount, wrongScans, successActions, durationSeconds, elapsedSeconds, accuracyPct, grade, scannerOnline, revision, activeOrderId, difficulty, difficultyInfo, materialMode, goodsBarcode, goodsBarcodeUrl, cleanStreak, aiIntensity, aiMode, plannedIncidentCount, nextEventOrderSeq, activeIncident, incidents, settings, orders, events, specs, allLabels, allDigits`。完整原始样本见 `_r4_sample_states/*.json`（T03/T04/T05/T06/T07）。
- **订单字段（goods 样本 47 个）**：`id, seq, orderNo, barcode, barcodeUrl, goodsBarcode, goodsBarcodeUrl, sku, name, nameEn, image, dimsCm, dimText, weightKg, weightText, spec, specName, specEn, specDims, specMaxWeight, specReason, labels, extraLabels, numericKind, numericKindLabel, numericFields, pieceAmount, status, stage, acceptedLabels, penaltyCount, penaltyAmount, wrongScans, requiredSpecBarcode, requiredSpecBarcodeUrl, labelDefs, startedAtUtc, completedAtUtc`。`labelDefs[]` 条目：`{id,name,nameEn,icon,tone,hint,rawCode,barcodeUrl}`（goods 下后两个为空串）；`numericFields[]`：`{key,label,hint,value,maxLength}`；`allLabels[]`：`{id,name,nameEn,icon,tone,hint,rawCode,barcodeUrl}`（goods 下 rawCode/barcodeUrl 为空串；`allDigits=[]`；`specs[]` 8 项不含码）。
- **事件字段**：`{seq, atUtc, type, outcome, kind, title, message, amount, orderId}`（`orderId` 可为 null）。`event_alert` 触发时 `amount:0`；`event_bonus` 标题「AI 事件奖励 · 已发放」；`order_completed`/`order_ok`/`spec_ok`/`label_ok` 等既有类型不变。
- **扫码 key**：`scannerKey`（创建响应顶层，也在 join body 里作为 `key`）；join：`POST /PackSort/api/scan/join` body `{"roomCode":"…","key":"<scannerKey>"}`；动作 body 带 `key` + 每次唯一 `actionId`（GUID）。`GET /api/sessions/{id}/state` 只需登录 cookie，不需要 key（`?k=` 可选）。

---

## 7. 当前 DB 演示样本（可直接用于前端只读演示；全部已结束）

> `GET /PackSort/api/sessions/{id}/state` 用 admin 登录 cookie 即可读取。**这些局都已 Finished/Abandoned，不可继续操作**；如需「进行中」演示请 display-r4 / scan-r4 自行新建（勿复用旧局）。DB 共 40 行（`_r4_db.py list` 可看全部），下表是推荐样本：

| 标签 | sessionId | roomCode | scannerKey | 物料/班次/时限 | 状态 | 结果 |
|---|---|---|---|---|---|---|
| T05 5min 全跑完（提前结算） | `1bcb6d6e38b94710973e0ef6475a5b23` | `DA676A` | `31a449df7e44444c19eaef87856a5ee5` | goods / basic / 5min | Finished, timedOut=false | 24/24，net 177.6（170.3+7.3），S，3s |
| T06 5min 超时结算 | `53457872870b42eaa246979c1f227a30` | `3GMAWF` | `830ba6fd69e0e661f70d75cffd901d17` | goods / basic / 5min | Finished, **timedOut=true** | 7/24（17 单 Expired），net 39.2，eventBonus 0，300s，S；1 个 failed incident + event_fail |
| T07 10min 全跑完 | `b3296b53b3a347f4a626e93c7154f5ca` | `T6MGDX` | `cae10fdaa53108c7fe35bf732cf986d2` | goods / basic / 10min | Finished, timedOut=false | 24/24，net 165.6（158.3+7.3），S，4s |
| T04 不限时 goods 全跑完 | `037502e43b664c25a19c92654642082b` | `RN574V` | `3896b757f37774ec626b4c4c3d7199a5` | goods / basic / 0 | Finished | 6/6，net 43.65（44.7+3.95−5.0），3 次违规，A，1s |
| T03 不限时 digital 全跑完 | `3945f42274434ea9acc4a011cc506622` | `L7UWK6` | `9b21461089004bce1e1d24c62dd1b754` | digital / basic / 0 | Finished | 6/6，net 45.65（42.7+3.95−1.0），1 次违规，A，1s |
| 5min 大师班全跑完（榜 #1） | `509c7f71d63d47cc9b70b58f06013c2b` | `462UYE` | `6ebd9470e89ed1d3c4c41a78246cbd19` | goods / master / 5min | Finished, timedOut=false | 36/36，net 345.25（325.5+19.75），S，3s |
| 5min 基础班全跑完（榜 #3） | `71bcfa0ed6dc4f16b4b20deae392fcf1` | `YM44JB` | `28cc20276f729c4f845f19c00739e020` | goods / basic / 5min | Finished, timedOut=false | 24/24，net 172.1，S，1s |
| 5min 基础班全跑完（榜 #4） | `d6cabea4e4f147f5addd0c9e4ceab3d8` | `WM4BZW` | `843f3e76a79cbcd284e4519274a882a3` | goods / basic / 5min | Finished, timedOut=false | 24/24，net 169.3，S，4s |
| 5min 超时 1 单（历史强超时样本，榜 #12） | `b87a0ce273eb475598af47a38a0fc9ed` | `3PHZ9S` | `73abe848966b24a344fc4a18a68bae9a` | goods / basic / 5min | Finished, **timedOut=true** | 1/24，net 6.0，300s，S（可与 T06 对比「只完成 1 单超时」） |
| 5min 超时 0 单（**不入榜**） | `981318aaffde4962930489fe157ea626` | `HEUKCT` | `8bc956a2f5d0fb5e29b14f8bb0186b00` | goods / basic / 5min | Finished, timedOut=true | 0/24，net 0，300s → 因 CompletedOrders=0 不入榜（可验证过滤） |
| 10min 全跑完（10min 榜 #1/#2/#3） | `a39db8f174b348bda2f40cd7d4679a83` / `0e3ec584b7a54e62b6b10c04164fc1c2` / `2ef89a413dc14db7a3134e75bce9a327` | `DCSVQC` / `DFNVVD` / `4M6SJD` | `66960a824c59e149e9b3317f770db8e6` / `05cefca90c2e0132d96e480a6b9bf168` / `09a0d0d67022cc317985defd3e0ca24d` | goods / basic / 10min | Finished, timedOut=false | net 179.6 / 171.3 / 170.3，均 24/24，S，2–3s |
| T08 10min 未跑完即放弃（**不入榜**） | `8fb3acea25494125b7a27c8c2dfa433d`（advanced，30 单）/ `4991c16917a64cfe910cd6b48107d54c`（master，36 单） | `8FMS8T` / `YWGV8U` | `de46c789ecf6ec4ff74be2e6b4dd60ae` / `bb542b92925678907c58a7167ed341b5` | goods / advanced·master / 10min | Abandoned | 0 单，无 deadline 过期 |

- 其它历史 timed 样本（可忽略）：5min 全跑完 `eb47157e…`(164.4)、`40a0de9b…`(159.3)、`d6cabea4…`(169.3) 等；5min 超时 7 单 `e470861e…`(39.2)、`545bc597…`(39.5)、`d6cfc424…`(42.3)、`b064cb93…`(52.7)；10min `a39d…`/`0e3e…`/`2ef8…`。DB 里另有更早的 untimed digital/goods/physical/Abandoned 记录。
- **E2E 新增局**：17:24–17:27 前端 E2E 已新建若干对局，如 `d08d47e22dea4bfab70e70131ab58065`（room `QC8USN`，basic / goods / 5min，24/24，Finished，timedOut=false，已入 5min 榜）与进行中的 Lobby 局；这些不属于 backend-r4 测试样本，状态以实时 `overview` / state 为准。`overview.activeSessionId` 只是「最近 join 的 session」（已结束也会保留），判断是否进行中请看 `overview.activeSessionStatus`。
- backend-r4 在 17:20 完成 T03–T08 后**不再新建任何对局**，不再改 DB / 杀服务；以上样本在 17:20 时全部为最终态。

---

## 8. 如何强制某 session 超时（测试/演示）

DB：`App_Data/packsort.db`（SQLite）；表 `PackSortSessions`；列：`Id, UserId, Username, RoomCode, ScannerKey, Status, Difficulty, MaterialMode, CreatedAtUtc, ConnectedAtUtc, FinishedAtUtc, TotalOrders, CompletedOrders, Earned, Deducted, EventBonus, Net, EventCount, PenaltyCount, WrongScans, SuccessActions, DurationSeconds, Grade, OrdersJson, EventsJson, SettingsJson, TimeLimitMinutes, TimedOut, DeadlineUtc`。

- EF SQLite 以 **TEXT** 存 `DateTime`，格式 `YYYY-MM-DD HH:MM:SS.FFFFFFF`（**UTC，无时区后缀**；如 `2026-12-31 09:20:38.069034`）。`DeadlineUtc` 为 NULL/空表示无 deadline。
- 方式一（推荐，封装好）：`scripts\pack-sort\_r4_db.py`
  ```powershell
  $py='C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
  $env:PYTHONUTF8='1'
  & $py 'scripts\pack-sort\_r4_db.py' expire <sessionId> 5     # 把 DeadlineUtc 改成 5 秒前（UTC now-5s）
  & $py 'scripts\pack-sort\_r4_db.py' get <sessionId>          # 查看 DB 行
  & $py 'scripts\pack-sort\_r4_db.py' list                     # 全部 session 摘要（40 行）
  & $py 'scripts\pack-sort\_r4_db.py' schema                   # 表结构
  ```
- 方式二（纯 sqlite3，等价）：
  ```python
  import sqlite3, datetime
  now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
  past = (now - datetime.timedelta(seconds=5)).strftime('%Y-%m-%d %H:%M:%S.%f')
  c = sqlite3.connect(r'App_Data\packsort.db')
  c.execute('UPDATE PackSortSessions SET DeadlineUtc = ? WHERE Id = ?', (past, '<sessionId>'))
  c.commit()
  ```
  ```sql
  -- 等价 SQL（先确保 DeadlineUtc 为非空过去时间）：
  UPDATE PackSortSessions SET DeadlineUtc = '2026-12-31 09:00:00.000000' WHERE Id = '<sessionId>';
  ```
- 改完后触发惰性结算：`GET /PackSort/api/sessions/{id}/state`（或 `GET /PackSort/api/overview` / 排行榜）→ 再读 state 应 `status="Finished"`、`timedOut=true`、`durationSeconds=timeLimitMinutes*60`、未完成订单 `Expired`/`stage=expired`、`remainingSeconds=0`。之后重复 GET 幂等；`_r4-api-test.ps1` 的 T06 即用 `_r4_db.py expire` 实测该流程（另断言 DB 的 `Status/TimedOut/DurationSeconds/CompletedOrders/TimeLimitMinutes/Net/FinishedAtUtc` 与 state 一致）。
- **注意**：只应修改 `Status='Playing'` 且 `TimeLimitMinutes>0` 的 timed 对局；untimed 局无 deadline，改 `DeadlineUtc` 不会触发结算。若对局已 Finished，sweep 不再处理。

---

## 9. 构建、自动化测试与复现

**构建**：
```powershell
Set-Location 'C:\Users\CSH\Desktop\1'
dotnet build MyPersonalWebsite.csproj --no-restore -o .build-r4 -v:q
```
- 最终（17:19:22，`_r4-build.log`）：`已成功生成。0 个警告 0 个错误`，1.56s（增量 up-to-date；`.build-r4\MyPersonalWebsite.dll` mtime 17:18:56）。
- 说明：基线首次全量编译（我改动前）为 **39 个既有警告 / 0 错误**（来自 `HxdaDb.cs`、`TesseractOcrService.cs`、`LocalSchemaUpgrader.cs` 等非 PackSort 文件）；我改动的 4 个文件未引入警告。最终 0 警告是增量构建未重新编译的计数。

**自动化接口测试**（推荐直接看 `_r4-api-test.out.txt`，314 行 PASS；`_r4-api-evidence.json` 记录 5 个样本 + 结果汇总）：
```powershell
cd 'C:\Users\CSH\Desktop\1'
powershell -NoProfile -ExecutionPolicy Bypass -File 'scripts\pack-sort\_r4-api-test.ps1'
```
- 脚本为 UTF-8 **带 BOM**（Windows PowerShell 5.1 读无 BOM 会把中文按 ANSI 解析报错；`apply_patch` 会去 BOM，改完需用 Python 加回 BOM 再跑）。
- 运行前要求：5088 在线（`Development`）、DB 可写；脚本自行登录，会新建对局（T03–T08 共 8 局），跑完 30–40 秒；**测试期间不要有其他 E2E 同时跑**（会抢 active session / 改 DB）。当前 DB 已含这一轮结果（40 行）；如需重跑会再增 8 行，且 5min/10min 榜数字会变（脚本按动态计算断言，仍然应全绿）。
- 覆盖：T01 overview/settings/新 DTO 字段 → T02 创建校验（timeLimit/materialMode/difficulty 非法 400 且不落库）→ T03 untimed basic digital 全流程回归（6 单、无 deadline、OrderSheet 200、PSORD/PSSPEC/PSLABEL 原流程）→ T04 goods untimed 全流程（净化/无泄漏、PSSKU 正确/错误/错单/重复、plain orderNo/sku、PSORD 兼容、自动过规格标签、numeric 对错、bulletin 追加标签、OrderSheet 302、Barcode 白名单）→ T05 timed 5min basic goods 全 24 单提前结算（不重复、deadline≈300、remainingSeconds、轮询 `serverNowUtc/remainingSeconds` 递减、提前完成 duration<300、events 汇总、越界晚到动作）→ T06 超时结算（强改 deadline → GET state/overview/history 触发；Expired/incident failed/event_fail/汇总/DB/幂等/迟到动作/排行榜）→ T07 10min basic goods 全 24 单（deadline≈600、duration<600）→ T08 10min advanced/master 建局+join 订单不重复/30/36 单后 abandon → T09 排行榜（分榜/难度过滤/排序/limit/total/myRank/isMe/非法参数 401/400/未完成与 untimed 不出现）→ T10 overview.recentRounds 含 timed 字段 + DB 核对 + 证据文件。
- 最近一次结果：**PASS 314 / FAIL 0**；5min 榜 12 条、10min 榜 4 条（当时；含历史样本）；250 个 goods 响应 0 泄漏。

**已知 caveat / 与契约的偏差（均不影响前端联调）**：
1. **`/PackSort/api/history` 不存在**：R4 的「历史」= `overview.recentRounds`（`HistoryRoundDto` 列表，已含 `timeLimitMinutes/timedOut`，T05/T06/T07 都在）。若需要独立 history 接口请另行约定（当前未加）。
2. **`overview.activeSessionId` 是「最近 join 的 session」而非「进行中」**：已结束局也会保留（现为 `b329…`，`activeSessionStatus="Finished"`）。前端请以 `activeSessionStatus` 或 state.status 判断是否进行中。
3. **超时局的 `grade`/`accuracyPct` 沿用现有口径**：与违规/准确率相关，不代表完成率；T06 7/24 完成且 0 违规 → `accuracyPct=100, grade="S"`。展示时完成度请看 `completedOrders/totalOrders` 与 `timedOut`。
4. **`state.goodsBarcode` 仅指当前 active 订单**：无 active 时为 `""`/`null`（Lobby、结算后）；每单自己的 `orders[].goodsBarcode` 始终有值。`PSSKU:` 商品码是「商品条码」不是订单条码；goods 模式 `OrderSheet` 302 到 `/PackSort?orderSheet=unsupported`，不提供订单条码页。
5. **goods 净化范围**：仅 state/action/join 等 JSON 与事件文案；`PSORD%3A` 编码 URL 仅出现在 digital OrderSheet 页面（正常）。`Barcode` 端点白名单新增 `PSSKU:`（这是商品码出图所必需）；`/PackSort/Print` 仍全局可访问（未按对局隐藏，契约不要求）。
6. **超时是惰性的**：无后台定时器；到点后需有请求（GET state / overview / leaderboard / 任意 action）才落库结算。前端倒计时到 0 后请再 GET state 一次以触发并拿到 `timedOut=true`；`remainingSeconds` 只在 `Playing && deadline!=null` 时 >0，`Lobby`/`Finished` 为 0。
7. **限时订单在 join 时才生成**：创建响应/Lobby 的 `orders=[]`、`activeOrderId=null`、`goodsBarcode=""`；`totalOrders` 创建时已为 24/30/36。untimed 同样 Lobby 无订单。
8. **T06 样本 eventBonus=0、deducted=0**：未单独构造「超时 + 已发奖励 + 已扣款」样本；汇总公式与普通结算同一函数，T04（扣款 5.0 + 奖励 3.95）与 T05/T07 已验证该公式。逻辑上 `net = earned(已完成计件) + eventBonus(已发奖励) − deducted(已扣款)`。
9. **排行榜含历史样本**：DB 保留 R4 开发过程的 timed 样本（5min 12 条、10min 4 条）；前端展示「我的名次/全部」时直接用 `total/myRank/rows` 即可，不需要也不应假设榜里只有 T05/T06/T07。
10. 服务当前 PID 30184；若因故重启，`_r4-server.pid` 与 `_r4-api-evidence.json` 中的 PID/room/scanKey 不变（会话持久化在 DB），但**进行中的内存态以 DB 为准**；测试样本均已落库。

---

## 10. 交付物清单

| 路径 | 说明 |
|---|---|
| `scripts/pack-sort/_r4_backend_notes.md` | 本文件 |
| `scripts/pack-sort/_r4-backend-ready.txt` | READY 摘要（构建/测试/服务/PID/关键数字/复现命令） |
| `scripts/pack-sort/_r4_backend_ready.flag` | ready 标记（含时间与服务 PID） |
| `scripts/pack-sort/_r4-api-test.ps1` | R4 接口自动化测试（UTF-8 BOM；314 断言） |
| `scripts/pack-sort/_r4-api-test.out.txt` | 最近一次输出（PASS 314 / FAIL 0） |
| `scripts/pack-sort/_r4-api-evidence.json` | 最近一次证据（sessions/leaderboard5/10/results） |
| `scripts/pack-sort/_r4-api-test.run.log` | 最近一次完整运行日志 |
| `scripts/pack-sort/_r4_db.py` | sqlite 小工具（list/get/history/expire/schema） |
| `scripts/pack-sort/_r4_sample_states/` | T03–T07 state 原始 JSON + 5min/10min 榜 JSON（前端对照用） |
| `scripts/pack-sort/_r4-build.log` / `_r4-server.out.log` / `_r4-server.err.log` / `_r4-server.pid` | 构建/运行日志与 PID |
| `scripts/pack-sort/_r4_readme_part1.md` / `_r4_goods_tables.md` | lead 编写的 R4 README 草稿与商品表（只读参考，非 backend-r4 产出） |
