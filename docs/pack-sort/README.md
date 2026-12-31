# AURORA PACKFLOW · 智能包装分拣模拟

> DSH「智能包装分拣模拟」玩法 · 第五轮交付说明与验收记录（含第四轮）
> 更新：2026-12-31 19:45（第五轮修复）· 工作区：`C:\Users\CSH\Desktop\1`
>
> **当前版本：第五轮（R5）**。在第四轮（**108 件货品图鉴**、**商品条码模式**、**AI 突发事件中文语音朗读**、**扫码端完成后不自动滚动**、**5 / 10 分钟限时挑战**、**限时排行榜**、**扫码端直达入口**）基础上，按反馈修复三处流程：① **仅商品条码模式**改为「扫码接单 → 显示端点选箱型 → 逐张点击标签 → 有数字要求时扫码端九宫格确认」，不再由商品码一次跳过判箱与标签；② **数字物料自主判箱**点击箱型后显示所选箱型的规格条码，由扫码端扫码确认；③ **重新扫码连接**不再恢复旧局（裸入口不自动恢复 sessionStorage，重新扫码/换局路径规范化）。并同步更新提示文案与回归。
>
> **第五轮修复、验证与当前状态见 §16**；**§15 为第四轮验收记录**（其中「商品码模式扫码后自动通过规格+标签」等为 R4 当时行为，已被 §16 取代；`r4-goods-*` / `r4-scan-goods-*` 截图与 R4 报告为历史证据）；§14 为第三轮基线；旧数据（商品 27→108、货池 36/73/108、`materialMode=goods`、限时、排行榜等）仍以 §15 为准。

在 DSH 站点中新增的模拟包装员 / 分拣员扫码互动玩法：**显示端（控制端）+ 扫码端 + 实体打印物料** 三端协同，完成「选难度、物料模式与限时时长 → 自动接单 → 扫码接单 → 判箱 → 扫标签 → 扫码端九宫格确认数字 → 计件 / 事件奖励 / 扣款 → 班次结算」的完整班次。每局还会穿插由 AI 调度发出的临时新规、加急件与 VIP 巡检（带中文语音朗读），越高级的班次物料越多、事件越密、扣款倍率越高。第四轮起可在 **5 / 10 分钟限时挑战** 中比拼净收入并登上 **限时排行榜**；也可以选 **商品条码模式**：只由商品条码接单，判箱与标签改为在显示端点选箱型、逐张点击确认（R5 起），有数字要求时仍由扫码端九宫格输入并确认。

---

## 1. 入口

| 入口 | 地址 | 说明 |
| --- | --- | --- |
| 游戏主界面（显示端） | `http://127.0.0.1:5088/PackSort` | 需登录；选难度 + 物料模式（数字 / 实体 / 仅商品条码）+ 挑战时长（不限时 / 5 / 10 分钟）后开局；含限时榜、历史战绩、扫码端入口 |
| 游戏目录入口 | `http://127.0.0.1:5088/Game` | 通栏特选卡「AURORA PACKFLOW · 智能包装分拣模拟」 |
| 首页入口 | `http://127.0.0.1:5088/` | 「游戏星港」门户已更新，链接 `/Game` |
| 扫码端入口（R4） | `http://127.0.0.1:5088/PackSort/Scan` | 顶栏「扫码端入口」/ Landing 按钮 / `/Game` 卡片下方按钮均可直接打开；进入后扫显示端连接二维码、粘贴扫码链接，或输入房间码 + 设备密钥；也可直接打开带房间码的链接 `/PackSort/Scan/{房间码}?k={设备密钥}`（或扫显示端二维码）；无需登录；同机也可用「本机双端演练」抽屉 |
| 限时排行榜 | Landing「限时榜」+ 结算页「本班限时榜」 | 5 分钟 / 10 分钟 Tab × 全部 / 基础 / 进阶 / 大师；净收入降序；前 10 名 + 我的名次；详见 §15.3 |
| 物料打印中心 | `/PackSort/Print` | 需登录；三套难度物料包（基础 28 码 / 进阶 38 码 / 大师 50 码；R4 商品图鉴 36 / 73 / 108 件文案已更新，无需新增打印物料）、条码预览、A4 订单页入口、速查、费率、物料成本 |
| 纸质订单页（实体物料） | `/PackSort/OrderSheet/{对局ID}` | 需登录且为对局本人；A4 打印的订单清单（仅物品 / 订单号 / 规格 / 标签 / 数字要求，不印条码与答案） |
| 规则配置（管理员） | `/PackSort/Admin` | 仅管理员；16 档计件价、5 项扣款、每局订单数（4–8）、难度说明、R4 限时目标 24 / 30 / 36 帮助、实时速算与配置总览（共 22 个配置字段） |

> 登录沿用站点现有账号体系 `/Auth/Login`。管理员账号可进规则配置；普通账号访问 `/PackSort/Admin` 会被送回 `/PackSort`。
> 本地演示账号：管理员 `admin` / `admin123456`；普通玩家 `demo` / `demo123456`（用于体验三档解锁链路）。
> 第三轮变更：开局前可选「数字物料 / 实体物料」；选实体物料请先到打印中心打印对应难度物料包（订单条码可扫订单页或下载 PDF）；详见 §14。

---

## 2. 三轮开始玩（第二轮流程）

1. **登录 → 选难度 → 开始游戏**：打开 `/PackSort`，在「三种班次，由浅入深」选择班次（默认基础班），点「开始游戏 · 基础班」。显示端创建对局并生成连接二维码 / 房间码。
2. **连接扫码端**（任选其一）：
   - 手机或平板相机扫二维码 → 打开扫码端并自动连接；
   - 点显示端「本机双端演练」→ 右侧抽屉内嵌扫码端；
   - 点「新标签打开扫码端」→ 独立标签页；
   - 也可手动输入房间码 + 设备密钥（连接链接中的 `k`）。
   扫码端连接成功后，显示端状态灯变为「扫码端在线」，系统开始自动接单并进入正式任务。
3. **按步完成每一单**：显示端与扫码端同步展示当前订单。用扫码端依次扫：
   **订单条码 → 包装规格条码 → 所需标签条码（逐张）→ 数字确认（有则弹九宫格，无则自动跳过）**。
   全部通过后计件入账，自动进入下一单；整局全部完成自动结算。

> **扫码端数字九宫格**：进入数字阶段时扫码端自动弹出模态九宫格（含各项输入格、1–9 / 0 / 退格 / 清空、提交按钮、错误提示、关闭与重开）；数字卡 `PSNUM:n` 可逐位填入当前格。显示端只展示要求值并提示「请在扫码端完成数字确认」，没有任何输入框或提交按钮。
> **没有摄像头也能玩**：扫码端支持「手动输入条码 / 备用」；扫码枪按 HID 键盘输入后回车即可；连接二维码也可由扫码端相机解码。
> **条码值不露出**：屏幕、打印物料与错误提示均不显示条码原文；错误文案不回显 raw 或正确值（数字错误只提示哪项不符与订单要求值）。

---

## 3. 难度体系（第二轮核心）

| 难度 | 班次定位 | 每局订单 | 可选规格 | 所需标签库 | 题库商品 | 箱型推荐 | 数字字段 / 确认码 | 扣款倍率 | 解锁条件 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **基础班** FOUNDATION | 入门带教 | 6（默认 `ordersPerRound`） | 6 种（XS S M L XL XXL） | 8 种 | 10 种 | **系统推荐箱型 + 规格条码** | 2 项 / 2 位 | ×1.00 | 默认开放（管理员全部开放） |
| **进阶班** ADVANCED | 自主判箱 · 更多物料 | 8（基础 +2） | 8 种（+ BAG 软包、+ MEGA 巨无霸托盘箱） | 12 种（+ COLD、DRY、NOSTACK、PRIORITY） | 14 种 | **隐藏推荐与规格条码**，只展示物品尺寸、重量、可选箱型表，玩家自行判箱并扫对应规格 | 3 项 / 2 位 | ×1.25 | 完成基础班任意一局 |
| **大师班** MASTER | 盲判多码 · 长串确认 | 10（基础 +4） | 10 种（+ DOC 文件封、+ CRATE 加固木箱） | 16 种（+ SIGN、SECURITY、SHOCK、INSURE） | 18 种 | **隐藏推荐与规格条码**，自主判箱 | 4 项 / 3 位 | ×1.50 | 完成进阶班任意一局 |

- 管理员设置的 `ordersPerRound` 为**基础班订单数**（4–8，默认 6）；进阶班 = 基础 +2，大师班 = 基础 +4，最终 clamp 到 4–12，因此实际区间为 4/6/8 … 8/10/12。`overview.difficulties[].orderCount` 与 `state.difficultyInfo.orderCount` 实时反映。
- 解锁按已结算（`Finished`）对局的历史难度判断；放弃或进行中的对局不算。管理员账号可进入所有难度。
- 「再来一班」沿用上一局难度；刷新 / 恢复未完成对局保留难度；结算页与历史战绩都带难度徽标。
- 数字字段：包装数量（恒有）+ 箱号 / 序号 / 订单确认码 三选一；进阶班额外 + 批次号，大师班再 + 流水号；`none` 类商品（桌椅套装、床垫）免数字确认。各字段最大长度 1–3 位，前导零按数值等价比较。

### 3.1 第二轮新增目录

**箱型 10 种（默认计件价）**

| 档位 | 箱型 | 尺寸 | 限重 | 材质 | 计件价 | 出场难度 |
| --- | --- | --- | --- | --- | --- | --- |
| XS | 迷你号 MINI | 16×14×9 cm | 0.8 kg | 三层瓦楞 | ¥4.00 | 基础 |
| S | 小号 SMALL | 22×16×10 cm | 1.5 kg | 三层瓦楞 | ¥5.00 | 基础 |
| BAG | 软包 MAILER | 35×28×6 cm | 1.2 kg | 共挤气泡膜 | ¥4.50 | 进阶 |
| M | 中号 MEDIUM | 30×20×15 cm | 4 kg | 三层瓦楞 | ¥6.00 | 基础 |
| DOC | 文件封 DOCUMENT MAILER | 40×30×4 cm | 1.0 kg | 牛皮纸气泡信封 | ¥5.50 | 大师 |
| L | 大号 LARGE | 40×30×20 cm | 8 kg | 五层加强瓦楞 | ¥7.50 | 基础 |
| XL | 加大号 EXTRA LARGE | 60×40×30 cm | 15 kg | 五层加强瓦楞 + 护角 | ¥9.00 | 基础 |
| XXL | 超大号 JUMBO | 80×60×50 cm | 25 kg | 五层加强瓦楞 + 护角 + 打包带 | ¥12.00 | 基础 |
| CRATE | 加固木箱 WOODEN CRATE | 70×50×40 cm | 32 kg | 实木框架 + 防震内衬 + 钢带 | ¥14.00 | 大师 |
| MEGA | 巨无霸托盘箱 MEGA PALLET | 100×80×70 cm | 40 kg | 蜂窝板 + 托盘 + 缠绕膜 | ¥16.00 | 进阶 |

> 默认计件价合计：`pieceRateXS=4 / S=5 / BAG=4.5 / M=6 / DOC=5.5 / L=7.5 / XL=9 / XXL=12 / CRATE=14 / MEGA=16`。

**标签 16 种**

| 难度 | 标签（ID · 中文名） |
| --- | --- |
| 基础 8 | ELEC 电子产品、FRAGILE 轻拿轻放、FLAMMABLE 易燃易爆、BATTERY 内含电池、LIQUID 液体物品、VALUABLE 贵重物品、HEAVY 重物、ORIENT 此面向上 |
| 进阶 +4 | COLD 冷藏保鲜、DRY 防潮保存、NOSTACK 禁止堆叠、PRIORITY 优先派送 |
| 大师 +4 | SIGN 需签收、SECURITY 防拆封、SHOCK 防震、INSURE 保价件 |

**商品 18 种**（每种对应推荐箱型由「三边各留 1 cm + 不超过限重，取最小可用箱型」规则确定）

| 难度 | 商品（尺寸 / 重量 / 推荐箱型 / 标签） |
| --- | --- |
| 基础 10 | 无线降噪耳机（18×15×8 / 0.42kg / S / ELEC·BATTERY）、智能手表（12×12×8 / 0.28 / XS / ELEC·BATTERY·VALUABLE）、复古蓝牙音箱（26×14×12 / 1.10 / M / ELEC·BATTERY·FRAGILE）、香薰精油礼盒（24×18×9 / 0.90 / M / FLAMMABLE·FRAGILE·LIQUID）、户外卡式炉气罐（24×16×14 / 0.80 / M / FLAMMABLE）、机械键盘（38×16×6 / 1.20 / L / ELEC·FRAGILE）、便携酒精炉套装（32×24×18 / 2.20 / L / FLAMMABLE·FRAGILE）、玻璃花瓶（28×20×16 / 1.40 / L / FRAGILE·VALUABLE·ORIENT）、空气净化器（52×34×28 / 8.50 / XL / ELEC·FRAGILE·HEAVY）、露营折叠桌椅套装（78×58×48 / 18.50 / XXL / FRAGILE·HEAVY，免数字） |
| 进阶 +4 | 轻量冲锋衣（32×24×5 / 0.65 / BAG / DRY·ORIENT）、植萃护肤套装（22×18×12 / 1.10 / M / LIQUID·FRAGILE·DRY·PRIORITY）、冰鲜海产礼盒（38×30×24 / 3.40 / XL / COLD·FRAGILE·PRIORITY·ORIENT）、卷装记忆棉床垫（95×38×36 / 23.80 / MEGA / HEAVY·NOSTACK·ORIENT，免数字） |
| 大师 +4 | 机密合同文件（36×26×3 / 0.40 / DOC / VALUABLE·SIGN·SECURITY·DRY）、复古胶片相机套装（34×26×18 / 2.60 / L / VALUABLE·SIGN·SHOCK·INSURE）、机架式服务器（68×46×32 / 26.80 / CRATE / ELEC·SECURITY·SHOCK·HEAVY·NOSTACK）、限量艺术版画（62×10×10 / 0.90 / XXL / VALUABLE·INSURE·ORIENT·FRAGILE） |

- 每局按难度从「订单桶」中抽单（每桶对应一种箱型，随机顺序）；当订单数 ≥ 桶数时每个箱型必出：默认 6 单配置下，进阶 8 单覆盖 8 个桶（必含 BAG 与 MEGA），大师 10 单覆盖 10 个桶（必含 DOC 与 CRATE）。若管理员把基础订单数调到 4/5，进阶为 6/7 单、大师为 8/9 单，会按随机桶顺序截取，个别桶可能轮空。订单不重复，顺序随机。
- 人工判箱按三边排序后比较：箱内三边各预留 1 cm 缓冲，且物品重量不超过箱型限重；在给定候选箱型中选**最小可用**的一档。进阶 / 大师的箱型选择少于全部 10 档（见上表），不会出现当前难度未提供的箱型。

---

## 4. 计费、扣款与评级

- **计件**：每完成一单，按该单箱型的计件价入账（`order.pieceAmount`，创建对局时锁定该局 settings 快照）。
- **扣款**（金额 × 当前难度倍率）：扫错码（无效 / 不属于当前步骤）¥1.00、错规格 ¥2.00、错标签 ¥1.50、错订单 ¥2.00、数字错误 ¥1.00；对应倍率为基础 ×1.00 / 进阶 ×1.25 / 大师 ×1.50。例如进阶错规格 = ¥2.00 × 1.25 = ¥2.50；大师错规格 = ¥3.00。
- **净收入** = 计件合计 − 扣款合计；可为负。每单记录 `penaltyCount` / `penaltyAmount`，结算页逐单列出「净计件」并展示完整「扣款与计件流水」。
- **评级**：`WrongScans == 0` → **S**；否则按 `successActions / (successActions + wrongScans)`：≥90% → A，≥75% → B，其余 → C。S 零失误传奇（5 星）、A 沉稳熟练（4 星）、B 渐入佳境（3 星）、C 还需磨练（2 星）。
- **配置（管理员 `/PackSort/Admin`）**：10 档计件价（0–999，最多两位小数）+ 5 项扣款（0–999，两位小数）+ 每局订单数 4–8；共 16 个字段，**全部必填**，严格校验（缺字段 / 非法值 / 越界 → HTTP 400 + 中文错误）。保存后对**下一局**生效；已有对局使用开局快照，不被追溯。支持「恢复默认」。当前默认即上表数值。
- **防重 / 幂等**：每个扫码 / 数字动作带 `actionId`；重复提交返回 `duplicate:true` 与首次结果，不重复计件或扣款；重复扫同一标签 / 完成后仍扫会被忽略，不计违规。状态以 `revision` 递增。

---

## 5. 双端实时协议与状态机

### 5.1 状态机

```
Lobby --扫码端 join--> Playing（自动生成订单，第 1 单激活）
  awaiting_order --扫对订单--> awaiting_spec
  awaiting_spec --扫对规格--> awaiting_labels（有标签） / awaiting_numeric（无标签有数字） / done（免标签免数字）
  awaiting_labels --扫对每张标签--> …最后一张后--> awaiting_numeric（有数字） / done（免数字）
  awaiting_numeric --扫码端九宫格正确--> done
  done --> 自动激活下一单 awaiting_order；最后一单 --> Finished（自动结算）
  任意 Playing 阶段扫错：扣款 + wrongScans++，阶段不变；数字错误不推进、不填对
```

- 服务端强制：**数字确认只接受扫码端密钥（scannerKey）**；显示端 Cookie 无权提交，`type=numeric` 且非扫码端返回 `{ok:false,outcome:"forbidden",message}`，不扣款、不推进、不产生事件。扫码动作仍接受扫码端 key 或对局所有者 Cookie。
- `awaiting_order` 时仅接受本单 `PSORD:{orderNo}`；`awaiting_spec` 仅接受 **本难度可选箱型** 的 `PSSPEC:{code}`；`awaiting_labels` 仅接受本单所需且未贴过的 `PSLABEL:{id}`；`PSNUM:n` 在数字阶段由扫码端本地填格，不直接提交服务器。`PSNUM:n` 在其它阶段不作扣款动作。
- 结算：`Finished` 时生成 `order_completed`（最后一单）与 `settled` 事件；`Abandoned` 不产生结算与历史记录。同一账号新建对局会放弃此前仍在 `Lobby/Playing` 的对局。

### 5.2 主要 REST 端点（`/PackSort/api`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/sessions?difficulty=basic｜advanced｜master` | 登录用户创建对局；缺省 basic；锁定/非法难度 → 403/400；返回 `sessionId / roomCode / scannerKey / scanUrl / scanPath / qrPng / state` |
| GET | `/sessions/{id}/state?k={scannerKey}` | 显示端 Cookie 或扫码端 key 读取 `PackSortStateDto`；无效 → 404 |
| GET | `/sessions/{id}/qr` | 显示端刷新连接二维码 |
| POST | `/scan/join` `{roomCode,key}` | 扫码端连接；首次连接 → `Playing` 并自动生成订单 |
| POST | `/sessions/{id}/action` `{key?, type:"scan"｜"numeric", rawCode?, values?, actionId}` | 扫码 / 数字确认；返回 `{ok,outcome,message,events,event,state,duplicate}` |
| POST | `/sessions/{id}/abandon` | 放弃当前对局（登录用户） |
| GET | `/overview` | 总览：设置、统计、`difficulties`、`activeSession*`、`recentRounds`、设备 |
| POST | `/settings` / `POST /settings/reset` | 管理员保存 / 恢复默认 |

- **StateDto（第二轮新增字段）**：`difficulty`（basic/advanced/master）、`difficultyInfo`（同 `PackSortDifficultyDto`：`code,name,nameEn,tagline,description,tone,orderOffset,orderCount,specCount,labelCount,itemCount,showRecommendation,penaltyMultiplier,confirmDigits,extraNumericFields,unlocked,completed,unlockHint`）；`specs` / `allLabels` / `allDigits` 为**当前难度**可见范围；`orders[].spec*`、`requiredSpecBarcodeUrl` 在进阶/大师对局为空（盲判）；`orders[].labelDefs` 仍含名称 / 图标 / tone / 条码图（不含明文）。
- **OverviewDto（第二轮新增 / 变更）**：`settings` 含 10 档计件与 5 项扣款；`difficulties[]` 同结构；`recentRounds[]` 含 `difficulty`、`difficultyName`、`totalOrders`、`completedOrders`、`net`、`earned`、`deducted`、`penaltyCount`、`durationSeconds`、`grade`；`activeSessionDifficulty`；`totalPieces` 等统计沿用。
- SignalR `/packSortHub`：`JoinSession(sessionId,"display"|"scanner",key)`、`StateUpdated(state)` 广播；显示端重连后重新入组并拉取最新状态，2500ms 轮询兜底。
- 事件 `type`：`connected / order_ok / spec_ok / label_ok / order_completed / settled / deducted / abandoned`；`outcome`：`success / error / info`；`kind` 细分为 `wrong_order / wrong_spec / wrong_label / wrong_qty / wrong_code / complete / spec / label / settled`。显示端只渲染**安全文案**（不输出服务端 message 中可能含有的 raw 条码）；扫码端错误提示已脱敏（不含 raw / 正确值，数字错误仅提示字段与要求值）。

---

## 6. 实体打印物料（按难度三套）

| 物料包 | 独立 PDF（1 页 A4） | 合集（3 页） | 预览 PNG（1320×1867） | 规格卡 / 标签 / 数字卡 | 条码数 |
| --- | --- | --- | --- | --- | --- |
| **基础 L1** | `packaging-specs.pdf`、`labels.pdf`、`numeric-cards.pdf` | `all-in-one.pdf` | `preview-specs.png`、`preview-labels.png`、`preview-numeric.png` | 6 / 8 / 10 | 24 |
| **进阶 L2** | `advanced-packaging-specs.pdf`、`advanced-labels.pdf`、`advanced-numeric-cards.pdf` | `advanced-all-in-one.pdf` | `preview-advanced-specs.png`、`preview-advanced-labels.png`、`preview-advanced-numeric.png` | 8 / 12 / 10 | 30 |
| **大师 L3** | `master-packaging-specs.pdf`、`master-labels.pdf`、`master-numeric-cards.pdf` | `master-all-in-one.pdf` | `preview-master-specs.png`、`preview-master-labels.png`、`preview-master-numeric.png` | 10 / 16 / 10 | 36 |

- 全部位于 `wwwroot/pack-sort/print/`，A4 实际大小 100%，Code 128 条码；每套页序为「规格 → 标签 → 数字」。基础包文件名保持不变，三套卡面与页脚带 L1/L2/L3 标识，避免发错包。
- **不露条码值**：12 个 PDF 的文本层与可见卡面均不含 `PSSPEC:` / `PSLABEL:` / `PSNUM:` 明文，无 HRT、无「条码值」行；卡面只保留人类可读名称、规格大字、尺寸与中性「扫码核对 / SCAN TO VERIFY」。
- **解码验证**（`scripts/pack-sort/print-verification.json`，`all_passed: true`）：12 PDF 全部可打开、A4、页数 1/1/1/3；24 + 30 + 36 = **90 个条码**在 300 DPI 与 200 DPI 双档全部 exact match；9 张预览直接解码全对；150 DPI 相机退化模拟（旋转 + 模糊 + 噪声 + JPEG）9 个单页 PDF 全部可解（90/90）；反剧透扫描 0 命中。生成器：`scripts/pack-sort/generate_print_pdfs.py`。
- 打印中心 `/PackSort/Print`：三档物料切换 / 下载 / 打印速查（只输出当前选中档 + 速查/费率，避免一次打印 30+ 页）、灯箱预览、移动端适配、费率速查（实时读取 settings 与 difficulties）；`print.js` 含 PDF 链接校验。

---

## 7. 音效与动画

- 8 个分层 WAV 保持不变：`connect / scan_ok / scan_error / label_ok / order_complete / deduction / settlement / click`（`wwwroot/pack-sort/audio/`，WebAudio 即时播放，顶栏可静音并记忆）。
- 第二轮新增动效：难度卡片选中态 / 锁定态、难度徽标、进阶与大师「自主判箱」展开（8 / 10 个箱型卡逐张入场）、16 标签滚动 / 多行、只读数字等待态（脉冲环 + 等待扫码端文案）、扫码端九宫格弹层（上滑、抖动、逐格填充、确认 Loading、关闭重开）、结算难度徽标等；`prefers-reduced-motion` 沿用。
- 原有动画保留：订单滑入、当前条码高亮、箱体展开、标签飞入、金额跳动、错误红色闪烁 / 抖动、成功绿色反馈、完成盖章、彩纸、评级卡入场、金额滚动等。

---

## 8. 设备扩展

- 保留 `IPackSortDeviceAdapter` / `IPackSortScannerAdapter` / `IPackSortPrinterAdapter` 与 `PackSortDeviceRegistry`，内置摄像头、HID 键盘扫码枪、模拟面板、PDF 打印适配器（`PackSort/Services/Devices/PackSortDevices.cs`）。
- 外接扫码枪：按 HID 键盘把条码文本打入扫码端输入框并回车（或直接 POST `/action` `{type:"scan",rawCode,key,actionId}`）。
- 标签打印机：打印中心提供三档 PDF；新硬件实现打印适配器后可直接复用现有物料。
- 九宫格与数字卡仅属于扫码端输入形态；外接扫码枪 / 数字卡（`PSNUM:n`）同样走现有流程。

---

## 9. 配置、存储与迁移

- SQLite：`App_Data/packsort.db`；表 `PackSortSettings` / `PackSortSessions`。设置默认 10 档计件价、5 项扣款、`ordersPerRound=6`。
- 启动自动迁移：`EnsureSettingsColumns` 为 `PackSortSettings` 补齐 `PieceRateBAG / DOC / CRATE / MEGA` 列；`EnsureSessionColumns` 为 `PackSortSessions` 补齐 `Difficulty` 列（旧库 / 首轮库可无损升级，旧对局按 `basic` 处理）。`PackSortService.PersistLocked` 会持久化 `Difficulty`。
- 每次结算写入 Session 实体（含难度、计件、扣款、净额、违规次数、用时、评级），战绩与解锁由 `Sessions` 中 `Status='Finished'` 的记录实时计算。
- 重置本地数据：停掉 5088 进程 → 删除 `App_Data/packsort.db` → 重新启动（自动建库与默认设置），无需手工 SQL。

---

## 10. 构建、运行与重启

```powershell
# 在 C:\Users\CSH\Desktop\1 下；服务运行中也可先构建到独立目录
dotnet build .\MyPersonalWebsite.csproj --no-restore -o .\.build-check

# 结束占用 5088 的旧进程（如当前有后台 job 也先停掉）
$conn = Get-NetTCPConnection -LocalPort 5088 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) { Stop-Process -Id $conn.OwningProcess -Force }

# 如需清空联调数据（可选）
Remove-Item .\App_Data\packsort.db -Force -ErrorAction SilentlyContinue

# 启动（后台）
$env:ASPNETCORE_ENVIRONMENT='Development'; $env:ASPNETCORE_URLS='http://127.0.0.1:5088'
dotnet .\.build-check\MyPersonalWebsite.dll
```

- 注意：项目**未启用 Razor 运行时编译**，修改 `.cshtml` 后必须重新 `dotnet build` 并重启；`wwwroot` 下的 CSS / JS / 音频 / PDF 为静态文件，无需重启。
- 重启后登录会话保存在内存中，需要重新登录；SignalR 与状态以服务端内存 + SQLite 历史为准。
- 本机当前后台服务 job 以本次会话为准（最终状态见交付答复）；若进程退出，按上述步骤重启即可。

---

## 11. 交付物清单

### 11.1 后端

| 路径 | 内容 |
| --- | --- |
| `PackSort/Models/PackSortModels.cs` | 10 规格 / 16 标签 / 18 商品 / 3 难度目录，推荐算法（三边各 +1 cm + 限重，取最小可用），设置默认值（10 档 + 5 扣款 + 订单数），DTO（含 `DifficultyInfo`、`OrderCount`、`UnlockHint`） |
| `PackSort/Services/PackSortService.cs` | 难度解锁 / 创建 / 自动接单桶 / 隐藏推荐 / 扫码与数字校验 / 扣款倍率 / 评级 / 幂等 / 持久化 / 总览 / 严格设置校验与重置 / 迁移旧库 |
| `PackSort/Controllers/PackSortApiController.cs` | 上述 REST；`POST sessions?difficulty=`；所有响应 camelCase |
| `PackSort/Controllers/PackSortController.cs` | 页面入口、受控条码 `/PackSort/Barcode`（白名单，含 `AURORA-PACKER-PASS`） |
| `PackSort/Hubs/PackSortHub.cs`、`PackSort/Json/PackSortJson.cs`、`PackSort/Data/PackSortDbContext.cs`、`PackSort/Services/Devices/PackSortDevices.cs` | SignalR、JSON、SQLite、设备适配 |
| `Program.cs`、`MyPersonalWebsite.csproj` | 注册与启动初始化；无新增 NuGet 依赖 |

### 11.2 视图与前端

| 路径 | 内容 |
| --- | --- |
| `Views/PackSort/Index.cshtml` | 显示端：加载 / Landing（难度选择、历史、费率）/ Lobby（二维码、难度横幅）/ Playing（推荐判箱或自主判箱、只读数字等待、16 标签）/ Finished（难度徽标、结算、逐单记录、流水）/ 抽屉 / 声音开关 |
| `Views/PackSort/Scan.cshtml` | 扫码端：连接、摄像头扫码、手动条码、**自动弹出的数字九宫格模态**（2 / 3 / 4 字段，1–3 位，PSNUM 本地填格、错误提示、关闭重开）、自主判箱视图、新标签图例、结算 |
| `Views/PackSort/Print.cshtml` | 三档物料包、预览灯箱、打印速查、实时费率 / 难度物料说明 |
| `Views/PackSort/Admin.cshtml` | 10 档计件价 + 5 项扣款 + 每局订单数 + 难度说明 + 10 档速算预览 |
| `wwwroot/pack-sort/css/base.css` | 设计令牌、顶栏、按钮、Toast / Modal、抽屉、移动端紧凑顶栏与横向裁切 |
| `wwwroot/pack-sort/css/display.css` | 显示端样式：难度三卡、自主判箱、只读数字等待、16 标签滚动、结算难度徽标、移动端适配 |
| `wwwroot/pack-sort/css/scan.css` | 扫码端样式：九宫格弹层、数字字段、新标签 / 箱型图例、难度徽标、移动端优先 |
| `wwwroot/pack-sort/css/print.css`、`admin.css` | 三档物料中心与运营控制台样式（含打印媒体规则、5×2 速算） |
| `wwwroot/pack-sort/js/common.js` | API / 金额 / 时间 / Toast / Modal / 彩纸 / 剪贴板 / 音效播放器 |
| `wwwroot/pack-sort/js/display.js` | 显示端控制器：难度选择与解锁、创建 / 恢复、SignalR + 轮询、三档工作台渲染、只读数字、事件安全文案、结算、历史、抽屉、放弃 |
| `wwwroot/pack-sort/js/scan.js` | 扫码端控制器：连接、ZXing 摄像头扫码、手动输入、**九宫格弹层**、PSNUM 填格、自主判箱、新标签、幂等提交、重连、音效与礼花 |
| `wwwroot/pack-sort/js/print.js`、`admin.js` | 物料切换 / 灯箱 / 速查 / 费率；管理员 10 档 + 5 扣款 + 订单数 / 10 档速算 / 保存 / 重置 / 未保存提示 |
| `wwwroot/pack-sort/vendor/*` | 本地化 SignalR、ZXing |
| `wwwroot/pack-sort/audio/*.wav` | 8 个分层音效 |
| `wwwroot/pack-sort/images/products/*.jpg` | 18 张商品图（首轮 10 张 + 第二轮 8 张：jacket / skincare / seafood / mattress / documents / camera / server / poster） |
| `wwwroot/pack-sort/print/*` | 12 份 PDF + 9 张预览 PNG（三套难度物料包） |

### 11.3 入口改动（首轮完成，沿用）

| 路径 | 改动 |
| --- | --- |
| `Views/Game/Index.cshtml` | 新增通栏特选卡 `<a href="/PackSort" class="eui-game-tile eui-game-tile--packflow eui-game-tile--featured">`；目录计数 14 → 15 |
| `Views/Home/Index.cshtml` | 「游戏星港」门户描述与 chips 加入新玩法（链接 `/Game`） |
| `wwwroot/css/pages.css` | PACKFLOW 特选卡样式 |
| `docs/entry-packflow/` | 入口改动说明与回滚资料 |

### 11.4 脚本、文档与截图

| 路径 | 内容 |
| --- | --- |
| `scripts/pack-sort/generate_print_pdfs.py`、`print-verification.json` | 三套物料生成器与验证报告（90/90 条码、反剧透、相机模拟） |
| `scripts/pack-sort/generate_audio.py` | 8 个分层音效合成脚本（WAV 已输出到 `wwwroot/pack-sort/audio/`） |
| `scripts/pack-sort/prepare_images.py` | 商品图统一处理 / 联系表 |
| `docs/pack-sort/screenshots/` | 真实浏览器、扫码端与三套物料的验收截图（首轮 01–23 + 第二轮 24–50 + 18 图联系表；索引见 §12.6） |
| `docs/pack-sort/qa/` | 最终验收的原始报告与日志：显示端 REPORT、显示端 06/07/08 运行日志、扫码端最终真实冒烟输出、管理/打印 79/79 结果与日志 |
| `docs/pack-sort/README.md` | 本交付说明 |

---

## 12. 真实运行与验收记录

### 12.1 Lead 后端 API 验收（清库后，2026-12-27 13:05–13:08）

在全新 `App_Data/packsort.db` 上以 `demo` 普通账号走 API 全流程（每次新建一局 → 扫码端 join → 按订单扫订单码 / 规格码 / 标签 / 数字），结果：

| 难度 | 订单 | 规格覆盖 | 结果 | 计件 / 扣款 / 净额 | 用时 | 解锁变化 |
| --- | --- | --- | --- | --- | --- | --- |
| 基础班 | 6 | XS S M L XL XXL | Finished · S · 100% · 0 失误 | 43.50 / 0 / **43.50** | 1s | advanced.unlocked = true |
| 进阶班 | 8 | XS S BAG M L XL XXL MEGA（盲判，无推荐） | Finished · S · 100% · 0 失误 | 64.00 / 0 / **64.00** | 2s | recentRounds 记为 advanced；master.unlocked = true |
| 大师班 | 10 | XS S BAG M DOC L XL XXL CRATE MEGA（盲判） | Finished · S · 100% · 0 失误；4 项数字 / 3 位确认码 / 5 标签订单均通过 | 83.50 / 0 / **83.50** | 2s | 历史难度 master；三档均 completed |

- 历史 `recentRounds[].difficulty` 依次为 `basic → advanced → master`，`difficultyName` 对应「基础班 / 进阶班 / 大师班」；总净收入 ¥191.00、总件数 24。
- **修复验证**：曾发现 `PersistLocked` 漏写 `Difficulty` 导致进阶战绩记成基础、大师不解锁；补写后以上三档回归全部通过。
- **锁定**：解锁前 `advanced` / `master` 为 `unlocked:false` 并带 `unlockHint`；`POST /sessions?difficulty=advanced` 在未解锁的普通账号上返回 403「进阶班尚未解锁：请先完成基础班的任意一局。」；管理员不受限。
- **严格设置校验**：完整 16 字段保存 → 200；缺字段 → 400「缺少S 小号计件价格（S 小号计件价格为必填项，请刷新页面后重试）」；越界 / 非法 → 400；reset → 默认 10 档 + 5 扣款 + 6 单。
- **盲判与扣款倍率**：进阶/大师 `order.spec*` 与 `requiredSpecBarcodeUrl` 为空；曾用「空规格」扫错 8 次，验证 1 次错规格 2×1.25 = 2.50、7 次错订单 2×1.25 = 2.50，共扣 20.00；大师错码 1×1.5 = 1.50、错规格 2×1.5 = 3.00。错误文案对扫码端不暴露 raw / 正确规格。
- **数字只读**：显示端不再渲染数字表单；服务端仅接受扫码端 `key` 的 `numeric`，非扫码端返回 `forbidden` 且不扣款、不推进。
- API 密码 / Cookie 测试产物为临时脚本，交付前已清理。

### 12.2 显示端真实浏览器验收（display-builder，5088 真实后端）

原始报告与运行日志见 `docs/pack-sort/qa/display-builder-r2-report.md`、`display-run-06-master.log`、`display-run-07-mobile.log`、`display-run-08-locked.log`；对应截图见 §12.6（24–38）。测试用脚本与临时文件在交付前已清理，结论如下。

- **基础班**（真实 5088 + admin，6/6 单）：系统推荐箱型 + 规格条码 + 6 档选项；只读 2 字段；故意错数字 → 显示端仅出现「数字确认错误 · 扣款」安全文案（不露要求值 / 输入框 0 个）；最终净收入 **¥42.50**、评级 A、扣款次数 1；历史行带「基础班」徽标；`#btnPlayAgain` 仍创建 basic 新局。
- **进阶班**（8/8 单）：自主判箱 8 箱型，无推荐、无规格条码；错规格 −**¥2.50**（基础 ¥2.00 × 1.25）；只读 3 字段；净收入 **¥61.50**、评级 A；`再来一班` 仍为 advanced / 8 单；刷新恢复（resume）保留「进阶班」；放弃弹窗与 API 均 200。
- **大师班（最终 build，13:47–13:49，房间 H83VMM）**：**10/10 单**；计件 **+¥83.50**、扣款 **−¥1.50**、净收入 **¥82.00**；准确率 98%、评级 A、61 次成功动作；10 单全部为 4 字段只读（包装数量 + 箱号/序号/确认码 + 批次号 + 流水号，含 3 位确认码/序号/流水号）；全部 10 个箱型盲判无推荐、无规格条码图；错数字仅安全文案；订单去向 10 行含 BAG/DOC/CRATE/MEGA；账目 1 笔扣款 + 10 笔入账、11 行；标题 / 结算单 / 副标题均带「大师班 · MASTER」，历史 ×1.50；`再来一班` 新局仍 master / 10 单。
- **条码图与 16 标签**：最终 build 上 `06` 实测 **26/26 条码图**（16 标签 + 10 规格）均为 `200 image/png` 且可解码；`29-r2-master-labels.png` 中 5 张标签订单的 5 张图全部正常渲染、0 破图；首标签组（4 张）同样 0 破图。所有标签 / 规格 HTML 只含条码图片，无明文 raw。
- **390×844 手机（最终 build，master 10 单真实对局）**：landing、lobby、awaiting_order、自主判箱、标签、只读数字、finished 全阶段 `docW=390`、`scrollableX=0`、无越界元素；三张难度卡单列 362px；10 箱型两列；合成 16 标签在固定高度内纵向滚动；只读 4 字段 2×2、无溢出、`inputs=0`；结算页无溢出。
- **未解锁难度 UI（`08-locked-ui`）**：管理员本身全解锁，因此该脚本**只读拦截页面 fetch 的 overview 响应**来模拟「进阶未解锁 / 大师未解锁但已通关」；验证锁图标 +「未解锁」+ `unlockHint`、`aria-disabled=true`、费率组 `is-off`、点锁定卡不选中且不创建对局（仅 toast）、开始按钮只创建基础班；模拟解除后恢复。真实普通账号的锁定由 §12.1 的 API 验收与 demo 账号链路覆盖。
- **期间发现并修复**：① 首跑 master 时 16 标签中部分条码破图——根因是 `/PackSort/Barcode` 带 1 小时响应缓存，rebuild 前访问过的标签 URL 缓存了旧 400；已在 `display.js` 给标签条码 URL 追加 `&v=2` 并清测试浏览器缓存，最终 `06`/`07` 零破图（服务端 400 缓存头未改；新浏览器或刷新一次即可）。② hero 工牌浮层码位列表改为随所选难度实时更新（基础 6 / 进阶 8 / 大师 10 全列）。③ 测试局历史共 9 条已在最终清库时清除。

### 12.3 扫码端真实回归（scan-builder，真实后端 + 摄像头条码）

最终真实冒烟原始输出见 `docs/pack-sort/qa/scan-real-advanced-final-smoke.txt`、`scan-real-advanced-result.json`；截图见 §12.6（39–43）。扫码端为独立移动页（`/PackSort/Scan/{房间码}?k=…`），不依赖登录；以下均为真实 5088 对局 + 真实摄像头 / 真实条码解码。

- **自动化与 mock**：mock 回归 89/89；真实摄像头可识别实体打印物料上的 Code 128（规格 / 标签）、屏幕订单条码与连接二维码；手动输入 / 离线兜底 / 断网重试（同 `actionId` 幂等）/ 重复扫 / 错误阶段 / PSNUM 数字卡逐格填入 / 礼花 / 震动等均通过。
- **真实完整对局（旧顶栏版本，功能与最终一致）**：
  - 基础班 `9X4LAN`：6/6 单，净收入 ¥42.50，评级 A，41/41 断言通过；含刷新后恢复连接。
  - 进阶班 `4ETB52`：8/8 单，净收入 ¥62.75，评级 A，42/42；3 字段九宫格 + PSNUM 额外 `numeric` 动作、无推荐/无条码图、错数字 −¥1.25 安全文案。
  - 大师班 `K95JD8`：10/10 单，+¥83.50、−¥1.50、净 **¥82.00**、评级 A（4 星）、62 actions、71 帧、43/43 通过；4 字段九宫格、3 位确认码、5 标签订单、全流程无 raw / 无期望值泄露。
- **最终 build 真实冒烟（新 `numeric-topline` 顶栏）**：进阶班房间 `M6PJYU`（session `00d4311e…`）最终 `Finished`，8/8 单、+¥64.00、−¥1.25、净 **¥62.75**、评级 A，**42/42 PASS**；验证新顶栏含难度徽标、隐藏推荐块、3 字段九宫格（包装数量 / 序号 / 批次号）、PSNUM 前导零填入并确认、错数字 −¥1.25 安全文案、无 raw、SignalR 49 帧、新条码 12/12 均 200。
- **安全与性能**：错误提示不出现 raw 或「应为」答案；结算页 `PS*` 前缀、`PSSPEC/PSLABEL/PSNUM/PSORD` 明文为 0；扫码页不请求 `/PackSort/Barcode`（不渲染条码图）；无未捕获 JS 异常、无 4xx/5xx、摄像头在结算后释放。
- 截图 42–43 为旧顶栏的 master 4 字段九宫格与结算（真实数据），39–41 为最终新顶栏的进阶班实拍；两者功能与数据均来自真实后端。

### 12.4 打印中心 / 管理页真实验收（pages-builder，5088 真实后端）

原始 79/79 结果与日志见 `docs/pack-sort/qa/pages-real-e2e-results.json`、`pages-real-e2e-run4.log`；截图见 §12.6（44–49）。

- **最终真实 E2E：79/79 PASS，0 FAIL**（`ps_real_e2e_run4`，最终 build 之后；含真实 Chromium 登录、保存、重置、刷新、打印、移动端）。当前 5088 配置已回到**默认并保持默认**；最后一次写入为 admin 的「恢复默认」（2026-12-27 13:53）。之前一轮 78/79 的唯一 FAIL 是脚本在脏检快照漏采 `bag` 字段，产品状态本身正确，补字段后通过。
- **Print（`/PackSort/Print`）三套难度物料包**：基础 / 进阶 / 大师三档切换（`?kit=` 与 sessionStorage 记忆；桌面并排、移动横滑）；每档 3 张预览（灯箱放大 / 还原 / Esc / 前后切换）+ 4 个 PDF（3 分册 + `all-in-one`）；共 12 PDF + 9 PNG 真实 200；16 个下载锚点均带 `download + target=_blank + rel=noopener`；**基础 24 码 / 进阶 30 码 / 大师 36 码**。`#rates` 动态读取当前设置：10 档计件、5 项基础扣款、基础班订单数 4–8 与派生 6/8/10（或 7/9/11）、难度系数卡（×1.00 / ×1.25 / ×1.50，附实时示例：错规格 ¥2.00 → ¥2.00 / ¥2.50 / ¥3.00）。全页无 `PSSPEC:` / `PSLABEL:` / `PSNUM:` / `PSORD:` / `PSKIT:` 明文，不通过 `?text=` 生成条码；预览图全部为静态 PNG。
- **打印**：`@media print` 仅输出当前选中档的物料 + 速查 + 当前费率 + 难度系数，隐藏顶栏 / 切换器 / 提示条 / 设备 / 页脚 / 按钮；真实 `printToPDF` = **5 页、1,923,633 B**；打印首屏含独立速查说明，ticket 不折行，预览图可见。
- **Admin（`/PackSort/Admin`）**：10 档计件输入（基础六档 + 进阶/大师新增 BAG 4.50 / DOC 5.50 / CRATE 14.00 / MEGA 16.00，带难度与「大件单」标签与材质说明）、5 项扣款（标注为基础值，实际 = 基础值 × 难度系数）、基础班每局订单数 4–8 并实时派生 6/8/10 或 7/9/11；实时总览（十档平均默认 ¥8.35、基础班一局满额、最高单次扣款、五项扣款合计）；三张难度系数卡（×1.0 / ×1.25 / ×1.5，含银行家舍入示例与解锁说明）；速算预览（10 档 × 3 难度：基础/M 6×6=36 扣 2.00 净 34.00；进阶 8 单毛 48 扣 2.50 净 45.50；大师 10 单毛 60 扣 3.00 净 57.00；大师+BAG 45 扣 3.00 净 42.00）。
- **真实保存→重置链路**：把 BAG 改为 5.25、基础订单数改为 7 → 脏标「有未保存的更改」、平均联动 ¥8.43、Ctrl+S / 保存按钮可用；`POST /settings`（16 字段）→ 200、审计 admin、toast；刷新 Admin 回显 BAG 5.25 / orders 7 / 派生 7·9·11；Print 读到 BAG ¥5.25、订单档位 7/9/11；恢复默认弹窗（摘要含新增四档默认值）→ reset 200 → 10 档与 5 扣款回默认、订单回 6/8/10、UI 回默认。缺字段 / 越界 / 非法值均 400 中文错误；非管理员访问 Admin 被重定向；脏检测 / `beforeunload` / 行内错误 / 登录失效重定向 / 网络重试通过。
- **移动端**：Print 在 390 / 360 / 320 宽、Admin 在 390 / 360 宽均无横向溢出；已修移动端顶栏按钮溢出、CRATE/MEGA 长代号与名称重叠、移动端金额数字被动画背景覆盖、320px 合集页序列表溢出等问题。
- **默认值确认**：`pieceRateCRATE = 14.00`、`pieceRateMEGA = 16.00`（不是 10 / 14）；`pieceRateBAG = 4.50`、`pieceRateDOC = 5.50`；当前 live overview 与源码一致。
- 之后若修改 Print / Admin 的 Razor 源码需重新 build；本次最终 build（DLL 13:43:53）已包含最终 Print.cshtml / Admin.cshtml；其后的 `print.css` / `print.js` 为静态文件，无需再 build。

### 12.5 首轮验收（保留）

- 首轮在真实浏览器完成 B 级（含多次错误扣款 −7.50、净收入 36.00、评级 B）与 S 级零失误（净收入 43.50、评级 S）两局完整双端流程；真实摄像头识别 Code 128 / 二维码并完成扫码端回归；390×844 手机视口与 1440×900 桌面端无横向溢出；音效、动画、断线重连、幂等、防重、抽屉本机演练均验证。详细证据与截图见 `docs/pack-sort/screenshots/`（首轮 01–23）。
- 打印物料首轮验证（6 规格 / 8 标签 / 10 数字，24/24 条码）已升级为三套（90/90 条码），见 §6。

### 12.6 QA 截图索引（`docs/pack-sort/screenshots/`）

**首轮（保留，01–23）**

| 文件 | 内容 |
| --- | --- |
| `01-landing.png` | 首轮落地页（6 规格版本） |
| `02-lobby-qr.png` | 房间二维码 / 等待扫码端连接 |
| `03-scan-order.png` | 扫码端：订单识别成功 |
| `04-choose-carton.png` | 基础班：系统推荐箱型 + 规格条码 |
| `05-wrong-spec-deduction.png` | 错规格扣款 −¥2.00 + 红色反馈 |
| `06-apply-labels.png` | 贴标签阶段（基础 8 标签版） |
| `07-numeric-confirm.png` | 首轮显示端数字表单（第二轮已改为只读，仅作历史留存） |
| `08-order-complete.png` | 包装完成 + 计件入账 + 礼花 |
| `09-xxl-labels.png` | XXL 大箱标签阶段 |
| `10-settlement-S.png` / `10b-settlement-B.png` | 首轮 S 级 / B 级结算 |
| `11-scan-settlement-S.png` | 扫码端结算 |
| `12-print-center.png` / `13-admin-rules.png` | 首轮打印中心 / 规则配置（第二轮已升级） |
| `14-demo-drawer.png` | 本机双端演练抽屉（同一房间嵌套扫码端） |
| `15-mobile-landing.png` / `16-mobile-settlement.png` | 首轮 390 手机适配 |
| `17-game-directory.png` | `/Game` 游戏目录入口 |
| `18-final-clean-landing.png` | 首轮清库后的干净落地页 |
| `19-scan-real-camera-decode-390.png` | 真实摄像头解码实体标签 / 订单码 |
| `20-scan-real-order2-complete-390.png` | 扫码端：第二单完成 |
| `21-scan-real-xxl-390.png` | 扫码端：XXL 订单 |
| `22-scan-real-offline-390.png` | 扫码端：离线 / 手动兜底 |
| `23-scan-real-finish-A-390.png` | 扫码端：A 级结算 |

**第二轮 · 显示端（display-builder）**

| 文件 | 内容 |
| --- | --- |
| `00b-products-round2-contact-sheet.jpg` | 第二轮新增 8 张商品图（共 18 种）联系表 |
| `24-r2-landing-history.png` | 完成基础班后的整页落地页：三档难度、历史、三组费率、设备与物料 |
| `37-r2-landing-master-top.png` | 选择大师班时的首屏：工牌码位 10 档、订单 10 张、扣款 ×1.50 |
| `25-r2-lobby-master.png` | 大师班 Lobby（房间二维码、难度与物料说明） |
| `26-r2-basic-numeric-readonly.png` | 基础班数字阶段：显示端只读，提示在扫码端九宫格确认 |
| `27-r2-advanced-auto-judge.png` | 进阶班自主判箱：无推荐、无规格条码 |
| `28-r2-master-auto-judge.png` | 大师班自主判箱：10 档可选箱型（含 BAG / DOC / CRATE / MEGA） |
| `29-r2-master-labels.png` | 大师班 5 标签订单：全部条码正常渲染、已贴进度、×1.50 扣款提示 |
| `30-r2-master-numeric-4fields.png` | 大师班只读 4 字段（含 3 位流水号），等待扫码端确认 |
| `31-r2-master-finished.png` | 大师班结算：10/10、+¥83.50、−¥1.50、净 ¥82.00、A、订单去向与账目 |
| `38-r2-landing-history-master.png` | 跑完大师班后的落地页：历史含大师班 ×1.50、三档战绩 |
| `32-r2-mobile-auto-judge.png` | 390 手机：自主判箱 10 箱型两列 |
| `33-r2-mobile-labels.png` | 390 手机：标签卡与条码 |
| `34-r2-mobile-numeric-4fields.png` | 390 手机：只读 4 字段 2×2 |
| `35-r2-mobile-finished.png` | 390 手机：大师班结算 |
| `36-r2-locked-ui-simulated.png` | 未解锁难度 UI（只读拦截 overview 模拟：锁定、解锁提示、不可选） |

**第二轮 · 扫码端（scan-builder）**

| 文件 | 内容 |
| --- | --- |
| `39-r2-scan-advanced-order.png` | 最终 build 新顶栏：进阶班徽标、无推荐提示、订单条码步骤 |
| `40-r2-scan-advanced-numeric-psnum.png` | 最终 build：3 字段九宫格，数字卡填入「包装数量 3 / 序号 01 / 批次 8」 |
| `41-r2-scan-advanced-finish.png` | 最终 build：进阶班结算 A、8/8、净 ¥62.75、九宫格结算音效与礼花 |
| `42-r2-scan-master-numeric-4fields.png` | 大师班真实对局：4 字段弹窗（包装数量 / 箱号 / 批次号 / 流水号） |
| `43-r2-scan-master-finish.png` | 大师班真实结算：A、10/10、净 ¥82.00、准确率 98% |

**第二轮 · 打印中心 / 管理页（pages-builder）**

| 文件 | 内容 |
| --- | --- |
| `44-r2-admin-prices.png` | Admin 顶部：10 档计件、进度/审计、实时总览（默认值） |
| `45-r2-admin-penalties.png` | Admin 中段：新增 4 档箱型、5 项基础扣款、订单数、速算预览 |
| `46-r2-print-lightbox.png` | Print 预览灯箱（条码物料大图） |
| `47-r2-print-mobile-master.png` | Print 390 手机：大师包物料卡 |
| `48-r2-print-basic-media.png` | Print：基础包物料预览（PDF 实际页面） |
| `49-r2-print-master-full.jpg` | Print 桌面整页（大师包，长图，缩至 900 宽） |
| `50-r2-final-clean-landing.png` | 最终清库后的落地页实拍（0 历史、无续玩卡、10 行费率、工牌条码正常） |

### 12.7 最终清库与交付状态（2026-12-27 13:58–14:00）

- 所有子代理任务已完成并停止写入。停掉旧 5088 进程后删除 `App_Data/packsort.db*`，由最终构建重新初始化；当前服务为 `dotnet .build-check\MyPersonalWebsite.dll`（`ASPNETCORE_ENVIRONMENT=Development`、`ASPNETCORE_URLS=http://127.0.0.1:5088`，PID 40216，后台任务 `pwsh-6fd58ebc581740c2`）。
- **清库后实测（见 `50-r2-final-clean-landing.png`）**：
  - SQLite：`PackSortSessions = 0`、`PackSortSettings = 1` 且 10 档计件 / 5 项扣款 / 6 单全部为默认（`updatedBy=系统`，`updatedAtUtc=2026-12-27T05:58:21Z`）。
  - admin 真实登录后 `overview`：`activeSessionId=null`、`activeSessionStatus=null`、`totalRounds=0`、`totalPieces=0`、`totalNet=0`、`recentRounds=[]`；三档 `orderCount=6/8/10`，管理员三档均 `unlocked=true`、`completed=false`。
  - 落地页：仅 `view-landing` 可见；无历史行、无续玩卡；hero 订单数 6、计件区间 ¥4.00–¥12.00、累计净收入 ¥0.00、最佳评级 —；10 行费率；0 破图；`docW=1431`（1440 视口无横向滚动）。
  - 路由：`/PackSort/Print` 200、`/PackSort/Admin` 200、`/Game` 200；`/PackSort/Barcode` 的 `AURORA-PACKER-PASS`、`PSLABEL:SECURITY`、`PSSPEC:MEGA` 均 200 `image/png`；未登录访问 `/PackSort` 302 到登录页。
- **清理**：测试用自动脚本、临时截图、`scripts/pack-sort/e2e-r2-display/`（报告与日志已归档）、`scripts/pack-sort/_*` 临时文件、测试数据库均已删除；`scripts/pack-sort/` 仅保留 `generate_audio.py`、`generate_print_pdfs.py`、`prepare_images.py`、`print-verification.json`。原始验收证据归档在 `docs/pack-sort/qa/`，截图在 `docs/pack-sort/screenshots/`。
- 已验证的最终代码即当前 `.build-check`（DLL 13:43:53）；清库未改动代码。普通账号的三档解锁链路在 §12.1 API 验收与首轮 demo 流程中验证，清库后由基础班重新开始；管理员可直接进入全部难度。

---

## 13. 已知边界与说明

- 「当前最基础、后续更多更难」按三档班次实现：基础班默认开放，进阶班需完成任意基础班对局解锁，大师班需完成任意进阶班对局解锁；管理员账号可直接进入全部难度用于验收 / 配置。
- 进阶 / 大师隐藏推荐箱型与规格条码，但**订单条码与标签条码仍可扫**；规格需玩家自行按尺寸 / 限重判断。规则在显示端与扫码端都展示「三边各留 1 cm、不超过限重、选最小可用箱型」。
- 数字九宫格仅存在于扫码端；显示端为只读等待视图。扫码端弹层关闭后可重新打开；PSNUM 数字卡用于逐位填格，仍需在弹层中确认提交。
- 实体扫码枪 / 标签打印机为「适配预留 + 协议兼容」，未接入真实硬件；打印物料为可打印 PDF，已用相机退化模拟与真实摄像头解码验证。真实摄像头依赖浏览器权限与 HTTPS / localhost 安全上下文（本站 `127.0.0.1` 符合）。
- 每局订单数由管理员设置的基础班订单数派生（+0 / +2 / +4，4–12）；单局最多 12 单，题库 18 种，足够不重复抽取。
- 条码值隐藏覆盖 UI、打印物料、错误文案；`/PackSort/Barcode` 端点仅允许白名单内前缀与受控值，防止被当作任意条码生成器；测试期截图中的订单号（如 PS-XXXX-01）是订单号而非 raw 条码。
- 本地演示账号与清库 / 重启方式见 §9、§10；重启后内存会话失效，需重新登录。

---

## 14. 第三轮改造（2026-12-27 下午）：AI 调度 · 16 箱型 · 双物料模式

> 本轮按追加需求实现：① 数字改由**扫码端网页弹层**里的数字九宫格输入并确认，显示端不再有输入框；② 物料**按难度分档**，越往后内容越多、越难；③ 更高级、更智能：**AI 实时事件**（临时新规 / 加急件 / VIP 巡检）、**16 档箱型 / 24 种标签 / 27 种商品**，以及**数字物料 / 实体物料**双模式。
>
> 下文 §3–§13 为第二轮基线（8 箱型 / 10 标签 / 18 商品，扫码端数字九宫格已在该轮落地）；与下文冲突处，以 §14 为准。

### 14.1 本轮新增 / 变化一览

| 模块 | 本轮变化 |
|---|---|
| 班次难度 | 基础班 / 进阶班 / 大师班三档：班次物料池逐级扩大，进阶、大师改为**自主判箱**（不给推荐箱型、不展示规格条码，需自行按尺寸 / 承重判断）；订单数 6 / 8 / 10，违规扣款按基础价 ×1.00 / ×1.25 / ×1.50，AI 事件 2 / 4 / 5 起，数字项最多 2 / 3 / 4 项；大师班「订单确认码」升级为三位（基础 / 进阶为两位）；解锁规则：基础默认开放，进阶需完成任意基础班，大师需完成任意进阶班；管理员全开。 |
| 包装箱型 | 6 → **16 档**：保留 XS / S / M / L / XL / XXL，新增 **PADDED 气泡信封、TUBE 圆筒、BAG 软包、DOC 文件封、COOL 冷链箱、CRATE 加固木箱、HAZ 危品专用箱、GIFT 礼品礼盒、LUX 贵重品保险箱、MEGA 巨无霸托盘箱**。 |
| 标签 | 8 → **24 种**：原 8 种保留；新增 SUN 避光防晒、GIFT 礼品包装、STATIC 防静电、FOOD 食品级、COLD 冷藏保鲜、DRY 防潮保存、NOSTACK 禁止堆叠、PRIORITY 优先派送、SIGN 签收确认、SECURITY 安保封签、SHOCK 防震、INSURE 保价、PERISH 生鲜易腐、RETURN 退货件、IDCHECK 身份核验、HAZMAT 危险品。 |
| 商品 | 18 → **27 种**：新增平板电脑、限量艺术海报卷、精品咖啡豆礼盒、移动固态硬盘、资质证照文件、手工冰淇淋礼盒、星芒钻戒、限量典藏手办、户外储能电源 9 种；其中 5 种使用专用包装（PADDED / TUBE / BAG / DOC / COOL / GIFT / LUX / HAZ）。 |
| AI 调度 | 新增「AI 实时事件」引擎：按订单序号抛出**临时新规（加贴标签） / 加急件（倒计时） / VIP 巡检（连续 2 单零失误）**；达成发事件奖励，超时 / 违规作废；显示端与扫码端都有事件中心、倒计时与奖励流水，结算单新增「事件奖励」。 |
| 双物料模式 | 开局可选**数字物料**（扫屏幕条码）或**实体物料**（显示端全程不显示任何条码，只展示订单信息；订单条码打印在 A4「订单条码页」，规格 / 标签 / 数字使用实体打印卡）。 |
| 扫码端 | 数字九宫格弹层升级：多字段（最多 4 项）、三位确认码、PSNUM 数字卡逐位填格、错误标红、可关闭再打开；新增 AI 事件卡 / 倒计时 / 事件中心 / 奖励结算；实体模式下的引导文案。 |
| 打印物料 | 三档物料包：基础 8+10+10=**28 码**（4 PDF / 4 页合集）、进阶 12+16+10=**38 码**（4 PDF / 5 页合集）、大师 16+24+10=**50 码**（4 PDF / 6 页合集），共 12 PDF / 116 枚可解条码；全部隐藏条码原文。 |
| 显示端 | 难度选择、物料模式选择、解锁状态、AI 调度面板（当前事件 / 倒计时 / 事件记录）、加贴标签、事件奖励 toast、结算新增「事件奖励 / 事件达成数」、实体模式的订单条码页入口、历史记录按难度 / 物料标记。 |
| 管理端 | 计件单价 10 → **16 项**；新增难度系数只读卡（×1.00 / ×1.25 / ×1.50）与 4 个「速算预览」按钮；仍为 22 个可编辑字段（16 计件 + 5 扣款 + 基础班订单数），缺任一字段即 400 拒绝保存。 |

### 14.2 三档班次明细

| 项目 | 基础班 FOUNDATION | 进阶班 ADVANCED | 大师班 MASTER |
|---|---|---|---|
| 定位 | 入门带教 · 系统推荐箱型 | 自主判箱 · 更多物料 | 盲判多码 · 突发连环 |
| 箱型数 / 箱型 | 8 档：XS、S、PADDED、TUBE、M、L、XL、XXL | 12 档：XS、S、PADDED、TUBE、BAG、DOC、M、L、XL、XXL、COOL、MEGA | 16 档：全部（+CRATE、HAZ、GIFT、LUX） |
| 标签池 | 10 种 | 16 种 | 24 种（全部） |
| 商品池 | 12 种（含新增平板电脑、海报卷） | 19 种 | 27 种（全部） |
| 每局订单 | 6 单（管理员可设 4–8，进阶 +2、大师 +4） | 8 单（基础 +2） | 10 单（基础 +4） |
| 判箱方式 | 系统展示推荐箱型 + 推荐理由 + 规格条码 | **不提供推荐箱型与规格条码**；只给物品尺寸、重量与全部可选箱型，自行判断后扫描 | 同进阶，可选箱型最多 16 档 |
| 数字项上限 | 2 项 | 3 项 | 4 项；「订单确认码」为三位（基础 / 进阶为两位） |
| 违规扣款倍率 | ×1.00 | ×1.25 | ×1.50 |
| AI 事件 / 强度 | 2 起 / 稳健调度 ×1.00 | 4 起 / 动态加压 ×1.30 | 5 起 / 极限调度 ×1.50 |
| 解锁条件 | 默认开放 | 完成任意 1 局基础班 | 完成任意 1 局进阶班（管理员全开） |

说明：

- 判箱规则统一为：箱内三边各预留约 1 cm 缓冲能装下物品、物品重量不超过箱型承重上限；在可用箱型中选择**能装下的最小一档**。对带专用包装的商品（如平板电脑→PADDED、户外储能电源→HAZ）以物品定义的专用包装为正确答案。
- 进阶 / 大师虽隐藏推荐与规格条码，但**订单条码、标签条码、数字确认仍正常**；规则文案在显示端与扫码端都明示。
- 难度系数为**只读派生**：`进阶 = 基础 × 1.25`、`大师 = 基础 × 1.50`，作用于 5 项违规扣款；AI 事件奖励 = 基准奖励（临时新规 ¥2.00 / 加急件 ¥1.50 / VIP 巡检 ¥2.50）× 当前 AI 强度（不叠加难度扣款倍率）；管理员只需维护基础价。

### 14.3 物料目录：16 箱型 · 24 标签 · 27 商品

#### 16 档包装箱型（由小到大）

| 代码 | 名称 | 内尺寸 cm | 承重 | 材质 / 说明 | 计件基础价 |
|---|---|---|---|---|---|
| XS | 迷你号 | 16×14×9 | 0.8 kg | 三层瓦楞 · 随身小件 | ¥4.00 |
| S | 小号 | 22×16×10 | 1.5 kg | 三层瓦楞 | ¥5.00 |
| PADDED | 气泡信封 | 34×26×8 | 1.0 kg | 双层气泡膜 · 软包防震 | ¥4.80 |
| TUBE | 圆筒 | 65×14×14 | 1.2 kg | 硬质纸筒 · 卷装防护 | ¥5.20 |
| BAG | 软包 | 35×28×6 | 1.2 kg | 共挤气泡膜 · 扁平软包 | ¥4.50 |
| DOC | 文件封 | 40×30×4 | 1.0 kg | 牛皮纸气泡信封 | ¥5.50 |
| M | 中号 | 30×20×15 | 4 kg | 三层瓦楞 | ¥6.00 |
| L | 大号 | 40×30×20 | 8 kg | 五层加强瓦楞 | ¥7.50 |
| XL | 加大号 | 60×40×30 | 15 kg | 五层加强瓦楞 + 护角 | ¥9.00 |
| XXL | 超大号 | 80×60×50 | 25 kg | 五层加强瓦楞 + 护角 + 打包带 | ¥12.00 |
| COOL | 冷链箱 | 50×40×40 | 12 kg | 加厚保温层 + 冰袋 | ¥11.00 |
| CRATE | 加固木箱 | 70×50×40 | 32 kg | 实木框架 + 防震内衬 + 钢带 | ¥14.00 |
| HAZ | 危品专用箱 | 45×35×30 | 10 kg | 防爆阻燃 + 隔离标识 | ¥13.00 |
| GIFT | 礼品礼盒 | 38×28×18 | 5 kg | 丝绒内衬 + 磁吸礼盒 | ¥10.00 |
| LUX | 贵重品保险箱 | 45×35×25 | 8 kg | 防震防潮 + 防盗锁扣 | ¥15.00 |
| MEGA | 巨无霸托盘箱 | 100×80×70 | 40 kg | 蜂窝板 + 托盘 + 缠绕膜 | ¥16.00 |

> 基础班仅能用前 8 档；进阶班新增 BAG、DOC、COOL、MEGA；大师班再新增 CRATE、HAZ、GIFT、LUX。界面/扫码端按难度只展示可用箱型；`/PackSort/Barcode` 白名单接受全部 16 个规格码。

#### 24 种标签

- 原有 8 种：ELEC 电子产品、FRAGILE 轻拿轻放、FLAMMABLE 易燃易爆、BATTERY 内含电池、LIQUID 液体物品、VALUABLE 贵重物品、HEAVY 重物、ORIENT 此面向上。
- 新增 8 种（进阶起）：SUN 避光防晒、GIFT 礼品包装、STATIC 防静电、FOOD 食品级、COLD 冷藏保鲜、DRY 防潮保存、NOSTACK 禁止堆叠、PRIORITY 优先派送。
- 新增 8 种（大师专属）：SIGN 签收确认、SECURITY 安保封签、SHOCK 防震、INSURE 保价、PERISH 生鲜易腐、RETURN 退货件、IDCHECK 身份核验、HAZMAT 危险品。
- 打印物料中每档标签池：基础 10 种（含 SUN、GIFT）、进阶 16 种、大师 24 种；基础技能可遇到「SUN、GIFT」等新增标签。

#### 27 种商品

- 第二轮 18 种：无线降噪耳机、智能手表、复古蓝牙音箱、香薰精油礼盒、户外卡式炉气罐、机械键盘、便携酒精炉套装、玻璃花瓶、空气净化器、露营折叠桌椅套装、轻量冲锋衣、植萃护肤套装、冰鲜海产礼盒、卷装记忆棉床垫、机密合同文件、复古胶片相机套装、机架式服务器、限量艺术版画。
- 本轮新增 9 种：

| SKU | 名称 | 尺寸 cm | 重量 | 专用包装 | 标签要求 | 数字项 |
|---|---|---|---|---|---|---|
| tablet | 平板电脑 | 26×18×6 | 0.75 kg | PADDED 气泡信封 | ELEC、BATTERY、FRAGILE | 数量 + 确认码 |
| poster_roll | 限量艺术海报卷 | 10×10×55 | 0.65 kg | TUBE 圆筒 | FRAGILE、VALUABLE、SUN | 数量 + 确认码 |
| coffee | 精品咖啡豆礼盒 | 28×20×5 | 0.80 kg | BAG 软包 | FOOD、DRY、SUN | 数量 + 箱号 |
| ssd | 移动固态硬盘 | 12×8×3 | 0.12 kg | PADDED 气泡信封 | ELEC、FRAGILE、STATIC | 数量 + 确认码 |
| certificates | 资质证照文件 | 34×24×3 | 0.35 kg | DOC 文件封 | VALUABLE、DRY、PRIORITY | 数量 + 确认码 |
| icecream | 手工冰淇淋礼盒 | 34×28×20 | 2.80 kg | COOL 冷链箱 | COLD、PERISH、FOOD、ORIENT | 数量 + 确认码 |
| ring | 星芒钻戒 | 12×12×10 | 0.08 kg | GIFT 礼品礼盒 | VALUABLE、IDCHECK、SIGN、SECURITY | 数量 + 确认码 |
| figure | 限量典藏手办 | 40×28×22 | 2.20 kg | LUX 贵重品保险箱 | VALUABLE、IDCHECK、SHOCK、INSURE | 数量 + 确认码 |
| powerstation | 户外储能电源 | 38×30×28 | 8.80 kg | HAZ 危品专用箱 | BATTERY、FLAMMABLE、HAZMAT、HEAVY | 数量 + 流水号 |

> 新 9 种商品的示意图已生成并随站点打包：`wwwroot/pack-sort/images/products/{tablet,poster_roll,coffee,ssd,certificates,icecream,ring,figure,powerstation}.jpg`。

### 14.4 双物料模式：数字物料 / 实体物料

- 开局（登录后 Landing）先选班次，再选**物料模式**：
  - **数字物料**（默认）：扫码端扫显示端的订单 / 规格 / 标签条码；数字用九宫格。
  - **实体物料**：显示端全程不绘制订单、规格、标签、数字条码（以「实体物料 · 见订单条码页」等安全占位替代）；订单条码改为打印在 **A4 订单条码页** 上，规格卡 / 标签卡 / 数字卡使用三档打印物料包。
- 订单条码页：`GET /PackSort/OrderSheet/{对局ID}`（需登录且为该对局所有者；未登录 302 登录，非本人 404）。全页白底 A4，按对局订单逐单给出订单号、物品、推荐规格（仅基础班）/待判箱、标签、数字项与**订单条码**；**每页 2 单**，按订单数自动分页；不出现 raw 条码原文、不出现规格/标签/数字答案。提供「打印本页」按钮与返回显示端链接。
- 实体模式的入口：Lobby 与「等待扫码接单」舞台都提供「打开订单条码页」（`/PackSort/OrderSheet/{对局ID}`，新标签页），Lobby 另有「打印订单条码页」；显示端不自动弹窗（避免被拦截）。
- 扫码端在实体模式下的引导改为：订单扫纸质订单条码，规格扫实体箱体 / 规格卡，标签扫实体标签卡，数字可点屏幕九宫格或扫 PSNUM 数字卡。
- 实体模式仍使用同一套后端状态机 / 计分 / AI 事件；`materialMode` 随创建对局写入、随 State / Overview / History 返回。实体模式只是「显示端删条码 + 线下物料」，不改变校验规则。
- 打印入口：`/PackSort/Print` 顶部三档物料包；`/PackSort/Print?kit=advanced` 或 `?kit=master` 直达对应档；`/PackSort/Print?kit=master&mode=physical` 展示实体物料包。

### 14.5 AI 调度：实时事件引擎

- **AI 是什么**：站内的「AI 调度器」是本机规则引擎（非外部大模型调用）：根据难度、订单进度、当前连零纪录与时间，自动下发事件并核验结果，事件文案按订单 / 标签 / 时限动态生成，无网络依赖、可复现、可控。
- **事件序列**：每局按「临时新规 → 加急件 → VIP 巡检 → 临时新规 → 加急件」的顺序，按难度取前 2 / 4 / 5 起；订单序号由公式 `Math.Round((i+1)×(订单数+1)/(事件数+1))` 均匀铺开并去重：基础班 `#02、#05`；进阶班 `#02、#04、#05、#07`；大师班 `#02、#04、#06、#07、#09`（以 state 为准）。每起事件有 `id / type / status(pending|success|failed) / orderId / orderSeq / orderName / targetLabelId / deadlineSeconds / amount / message / issuedAtUtc / resolvedAtUtc` 等字段，随 `state.activeIncident` 与 `state.incidents` 下发。
- **临时新规（bulletin）**：在指定订单上额外加贴 1 个本难度标签池内的标签（该单原本没有的）；该标签同时出现在订单「标签要求」中（带「临时新规」角标）与扫码端标签列表；全部原标签 + 追加标签贴齐并完成该单 → 事件达成，发奖励；少了追加标签则该单不算完成（不会单独扣「错标签」，只是无法推进，需补扫）。
- **加急件（rush）**：把某单标记为加急，要求自订单激活（成为当前单）时起在限时内完成（基础 55 秒 / 进阶 50 秒 / 大师 45 秒）；显示端与扫码端倒计时；限时内完成 → 事件达成发奖励；超时 → 事件失败、奖励作废（不额外扣款）。
- **VIP 巡检（audit）**：开启时把连零计数清零，要求接下来连续 2 单「零失误」完成（扫错码 / 错规格 / 错标签 / 错订单 / 数字错误均算失误，含被扣款的错误；被忽略的重复条码不计）；2 单都零失误 → 巡检通过发奖励；期间任一违规 → 巡检失败、奖励作废。
- **奖励与倍率**：基础事件奖励为 临时新规 ¥2.00 / 加急件 ¥1.50 / VIP 巡检 ¥2.50，乘以当前 AI 强度；`AI 强度 = 1 + 0.10 × CleanStreak`（CleanStreak 为连续零失误完成的订单数，巡检开启时清零）。模式：强度 < 1.25「稳健调度」；≥ 1.25「动态加压」；≥ 1.55「极限调度」。事件奖励**独立于计件**，计入 `EventBonus` 与净收入；难度只放大违规扣款，不叠加到事件奖励上。
- **事件奖励不改变评分**：综合评级仍只看 `wrongScans`（S 需 0 次失误；否则按操作准确率 A ≥ 90%、B ≥ 75%、C）；事件未达成只影响事件奖励，不会被记成违规扣款。
- **状态与接口**：`State` 新增 `cleanStreak / aiIntensity / aiMode / plannedIncidentCount / nextEventOrderSeq / activeIncident / incidents[]`；`Order` 新增 `extraLabels[]`；历史新增 `eventBonus / eventCount`，总览新增 `totalEventBonus / totalEventCount`。事件日志 type 为 `event_alert`（warning，amount 0）、`event_bonus`（success，+奖励）、`event_fail`（error，0）；`message` 均为安全文案（不含 raw 条码 / 期望值）。
- **音效**：`event_alert`（新事件提示）、`event_bonus`（奖励到账）、`event_fail`（事件失败）三个合成音已加入 `wwwroot/pack-sort/audio`；`common.js` 的 `SOUND_GAIN` 已登记，`display.js` 带缺省容错。

### 14.6 扫码端：数字九宫格、AI 事件与结算

- 数字输入只在扫码端：当显示端进入「待数字确认」时，扫码端自动（或由「填写数字」按钮）弹出底部弹层：
  - 顶栏：`NUMERIC CHECK · 数字九宫格`、订单号与物品名、字段类型 chip、关闭按钮；
  - 字段卡：`包装数量 / 箱号 / 批次号 / 流水号 / 订单确认码` 等，逐项显示「已填 n/m」、自定义九宫格键盘（1–9、0、清空、退格）；自动跳到下一空位，支持点选字段；输入任意项后「确认数字」才可点；
  - 订单确认码逐位填（基础 / 进阶两位，大师三位）；也可扫 `PSNUM` 数字卡自动填入当前格；错误提交时对应字段标红 / 抖动并显示服务端安全提示；服务端扣款事件照常广播；
  - 关闭弹层不丢已填内容，可重新打开；全部正确提交后自动完成本单（或进入下一单）。
- 数字弹层已升级为最多四字段、大师班三位确认码，样式在 `wwwroot/pack-sort/css/scan.css`（`num-sheet` 等）。
- AI 事件区：顶部 / 当前订单显示事件卡（类型、目标订单、倒计时进度条、奖励 / 惩罚说明、达成 / 失败状态）；结算页新增「AI 突发事件」列表（达成 n / 未达成 m、奖励流水与失败原因）。
- 结算页新增：事件奖励（+¥）、事件达成统计、净收入含事件奖励；显示端同步结算「事件奖励 / 违规扣款 / 实得净收入」。

### 14.7 打印物料：三档物料包（12 PDF / 116 条码）

打印入口 `/PackSort/Print` 现在提供三档套包（推荐先看 `master`）：

| 套包 | 规格卡 | 标签卡 | 数字卡 | 条码合计 | 分册 PDF | 合集 |
|---|---|---|---|---|---|---|
| 基础班 `basic` | 8 档 · 8 张（1 页） | 10 种 · 10 张（2 页） | 0–9 · 10 张（1 页） | **28** | `basic/packaging-specs.pdf`、`basic/labels.pdf`、`basic/numeric-cards.pdf` | `basic/all-in-one.pdf`（4 页） |
| 进阶班 `advanced` | 12 档 · 12 张（2 页） | 16 种 · 16 张（2 页） | 0–9 · 10 张（1 页） | **38** | `advanced/packaging-specs.pdf`、`advanced/labels.pdf`、`advanced/numeric-cards.pdf` | `advanced/all-in-one.pdf`（5 页） |
| 大师班 `master` | 16 档 · 16 张（2 页） | 24 种 · 24 张（3 页） | 0–9 · 10 张（1 页） | **50** | `master/packaging-specs.pdf`、`master/labels.pdf`、`master/numeric-cards.pdf` | `master/all-in-one.pdf`（6 页） |

- 历史单册（第二轮）仍保留：`packaging-specs.pdf`、`labels.pdf`（10 种）、`numeric-cards.pdf`、`all-in-one.pdf`（位于 `wwwroot/pack-sort/print/`）；三档新包位于 `wwwroot/pack-sort/print/{basic,advanced,master}/`，每档含 3 个分册 PDF 与 1 个合集 `all-in-one.pdf`。
- **一码一卡、隐藏明文**：所有规格卡 / 标签卡 / 数字卡仅显示条码与人类可读的名称 / 尺寸 / 承重 / 数字，不再印 `PSSPEC:`、`PSLABEL:`、`PSNUM:` 或 `条码值：…`；PDF 文本层也不含任何 raw 条码原文（脚本断言 `raw_count == 0`）。
- 生成与验证：`scripts/pack-sort/generate_print_pdfs.py` 一次生成 12 PDF、31 PNG（9 张总览 + 15 张整页预览 + 7 个别名）；`print-verification.json` 记录 116/116 条码在 300 DPI 与 200 DPI 下 zxing 解码一致、相机退化模拟（150 DPI + 旋转 2.6° + 模糊 + 噪声 + JPEG q72）全解、无明文；本轮重跑结果 `ALL PASSED: True`（93.6 秒，2026-12-27 15:19）。
- 页面资源：`/PackSort/Print` 默认推荐大师包；切换套包用页签 `?kit=basic|advanced|master`；支持 `?mode=physical` 展示实体物料包；PDF 直接在浏览器打开 / 下载 / 打印（A4 100% 实际大小，勿缩放）。
- 订单条码页（`/PackSort/OrderSheet/{id}`）不是静态打印件：它按每局实际订单动态生成，需联机打开打印；每个订单条码唯一且只接受当前对局校验；A4 每页 2 单，按订单数自动分页。
- 已知边界：真实硬件（扫码枪 / 标签打印机）仍为预留；浏览器摄像头扫码已验证真实数据（见 §14.9）。

### 14.8 管理端：16 档计件 + 5 项扣款 + 订单数（22 个可编辑字段）

- `Admin` 页现在完整展示：
  - **16 档计件单价**：XS、S、PADDED、TUBE、BAG、DOC、M、L、XL、XXL、COOL、CRATE、HAZ、GIFT、LUX、MEGA，分组说明哪些属于「进阶 / 大师新增」；默认值依次为 ¥4.00 / ¥5.00 / ¥4.80 / ¥5.20 / ¥4.50 / ¥5.50 / ¥6.00 / ¥7.50 / ¥9.00 / ¥12.00 / ¥11.00 / ¥14.00 / ¥13.00 / ¥10.00 / ¥15.00 / ¥16.00。
  - **5 项违规扣款**（基础价）：错码 ¥1.00、错规格 ¥2.00、错标签 ¥1.50、错订单 ¥2.00、数字错误 ¥1.00；附「进阶 ×1.25 / 大师 ×1.50」只读系数卡与对应金额提示。
  - **基础班每局订单数** 4–8；进阶 = 基础 +2，大师 = 基础 +4。
  - **速算预览**：可点 16 个箱型，实时算出「本档计件 / 本档扣款 / 预计收入」；右侧只读卡汇总「当前配置总览」与「规则说明」。
- 保存校验：必须一次带齐 22 个字段（16 个 `pieceRate*` + 5 个 `penalty*` + `ordersPerRound`，数值 0–999 且最多两位小数；订单数 4–8 整数）；缺字段 / 越界 / 非数字 → 400 并返回具体中文字段提示（如「缺少 S 小号计件价格」「订单数需为 4–8 的整数」）；保存后「下一局生效」，不追溯进行中或已结算对局；默认值与重置见 §9。
- API：`GET /PackSort/api/settings` 与 `GET /PackSort/api/overview` 的 `settings` 已包含 16 个费率；`POST /PackSort/api/settings` 为全量覆盖；`POST /PackSort/api/settings/reset` 重置默认。非管理员 403/302。
- 默认 `ordersPerRound = 6`。

### 14.9 本轮验证记录

| 验证 | 证据 | 结论 |
|---|---|---|
| 后端 API 全流程（基础 / 进阶 / 大师、数字 / 实体、AI 事件与失败审计） | 归档 `qa/r3-api-test.ps1`（管理员真实登录，真实 HTTP；结果 `qa/r3-api-test.out.txt`，**2026-12-27 16:19 在最终清库后重跑**） | 基础 6 单 S：计件 42.00 + 事件 4.30 = 净 46.30（事件 2/5 成功）；进阶 8 单 S：计件 63.50 + 事件 10.05 = 净 73.55（事件 2/4/7 临时新规 + 5 VIP 巡检全部成功，**audit 成功奖励路径已真实覆盖**）；进阶审计失败场景：评级 A、计件 59.20 + 事件 6.35 − 扣款 1.88 = 净 63.67（audit@5 失败、`event_fail` 已发）；大师 10 单 S：计件 84.00 + 事件 12.05 = 净 96.05（事件 2/4/6/7/9 全成功）；实体物料 6 单可接单 / 判箱 / 放弃；`numeric` 无扫码端 key 被拒；事件日志无 raw 条码 / 期望值泄露；**17 条断言 `RESULT ALL PASSED`**；overview `rounds=4 / totalEventBonus=32.75 / totalEventCount=15` 与四局自洽。 |
| 打印物料 12 PDF / 116 条码 | `scripts/pack-sort/print-verification.json`（ALL PASSED，2026-12-27 15:19） | 基础 28 / 进阶 38 / 大师 50 条码全部 300 & 200 DPI 可解、文本层无明文；页面无裁切；见 §14.7。 |
| 管理端 + 打印页 + 订单条码页真实回归 | 归档 `qa/pages-builder-r3-report.md`；真实 5088 环境下保存→校验→重置 | 见下方「子代理 E2E 汇总」；本轮 99/99 检查通过（含 320px 窄屏、打印样式、订单条码页）。 |
| 扫码端真实回归（第三轮） | 归档 `qa/scan-builder-r3-report.md`、`qa/scan-r3-real-advanced-result.json`、`qa/scan-r3-real-master-result.json` | 大师班真实摄像头扫码 + 高级事件 55/55 通过：10/10、评级 A、计件 100.30、事件 7.65、扣款 3.00、净 104.95、准确率 97%；`订单 #00` 显示缺陷已修复（用 `incidentOrderSeq` 兜底）；进阶班 47 项中 4 项脚本预期差异、应用无失败；详见报告。 |
| 显示端真实 E2E（三档 × 双物料 + 本轮新 UI） | 归档 `qa/display-builder-r3/REPORT.md` 与 9 份 `report-r3-*.json`；原始脚本在 `scripts/pack-sort/e2e-r3-display/` | **9 局真实浏览器 E2E 共 1,890 项检查 / 0 失败**：basic-digital 141/141、advanced-digital 184/184、master-digital 225/225、basic-physical 156/156、advanced-physical 206/206、master-physical 265/265、mobile-master-digital 244/244、mobile-master-physical 281/281、mobile-basic-physical 188/188。每局均真登录 → 真点开始（捕获 `POST /sessions?difficulty=…&materialMode=…`）→ API 驱动扫码/数字 → 逐单至结算。审计：raw 泄漏 0、`badImgs=0`、physical 物料条码 `imgs=0 / urls=0`（仅装饰工牌 PASS 码单独计数排除）、digital 自主判箱工作区 `wsBarcodes=0`。过程中修复 3 项应用问题（physical AI 空态误导文案、390 顶栏 AI 徽标缺 aiMode、landing 选择被活跃对局覆盖）。 |
| 500 级截图全流程 | 见 §14.10 截图索引 | 截图覆盖登录 / Landing / 三档 / 双物料 / AI 事件 / 数字九宫格 / 结算 / 管理端 / 打印 / 手机端。 |

**子代理 E2E 汇总（第三轮）**

- **scan-builder（扫码端）**：真实摄像头解码（CDP 注入摄像头视频 + BarcodeDetector 真实解码）、真实 WebSocket 对局、三档 + 双物料回归；最终 master 真实对局 55/55 PASS；`REPORT.md` 与 JSON/日志已归档到 `docs/pack-sort/qa/`（`scan-builder-r3-report.md`、`scan-r3-real-*.json`），原始脚本与 43 张截图保留在 `scripts/pack-sort/e2e-r3-scan/`。修掉显示 `订单 #00` 的问题；数字弹层四字段 / 确认码 / PSNUM 自动填格 / 事件中心 / 结算均实测。
- **display-builder（显示端）**：最终 9 局共 **1,890 项检查 / 0 失败**；覆盖 basic / advanced / master × digital / physical 六局桌面 + 三局 390 移动端（真实浏览器点击 + API 驱动扫码端状态机），验证了难度选择 / 锁定（模拟）/ 双物料 / AI 三类事件触发与失败 / 加贴标签 / 四字段只读数字 / 非标文案 / 事件奖励 / 四行结算 / 历史 / 再来一班 / 恢复 / 响应式。报告归档在 `qa/display-builder-r3/`，原始脚本在 `scripts/pack-sort/e2e-r3-display/`（完整 227 张原始截图未随工作区保留，关键剧照见 §14.10）。
- **pages-builder（管理端 / 打印 / 订单条码页）**：真实 5088 复验 99 项全过（归档 `qa/pages-builder-r3-report.md`，含分段统计、保存→校验→400→放弃→重置→重载证据、320/360/390/1440 与 PDF 输出、测试侧断言修正清单）；实测保存/重置/唯一性/并发提示/响应式/打印分页/订单条码页生成与打印；发现并修复 `Admin` 速算切档少读 `.val()`、`OrderSheet` 空态与窄屏页脚换行等缺陷；全部测试对局已 abandon、设置已重置为默认。
- **print-assets（第三轮物料）**：12 PDF / 31 PNG / 116 条码全部校验通过并归档。
- **audio-assets / art-assets**：3 个事件音效与 9 张新商品图已归档（见 §14.3 / §14.5）。

### 14.10 第三轮截图索引

完整图片位于 `docs/pack-sort/screenshots/`（部分为压缩版）：

| 文件 | 内容 |
|---|---|
| `r3-landing-clean.png` | 第三轮最终 Landing（清库后，零历史；三档班次、难度解锁、双物料与三档打印入口） |
| `r3-landing-master.png` / `r3-landing-master-history.png` | 大师班选中态 / 含历史记录与事件奖励的 Landing（展示三档 / 双物料 / 事件奖励标签） |
| `r3-advanced-auto-judge.png` / `r3-master-auto-judge.png` | 进阶（12 档）/ 大师（16 档）「自主判箱」界面：无推荐、无规格条码，按尺寸与承重自选 |
| `r3-master-labels.png` / `r3-master-numeric-readonly.png` | 大师班 5 标签（含临时新规加贴）/ 只读四字段数字要求（提示扫码端九宫格输入） |
| `r3-master-ai-incident-bulletin.png` / `r3-master-ai-incident-rush.png` / `r3-master-ai-incident-audit.png` | AI 调度三类事件：临时新规加贴标签 / 加急件倒计时 / VIP 巡检零失误挑战 |
| `r3-master-finished.png` | 大师班结算（A 级、事件奖励 +¥7.65、违规扣款 2 次、实得 ¥85.95） |
| `r3-physical-ai-pending.png` / `r3-physical-spec-no-barcode.png` / `r3-physical-labels.png` / `r3-master-physical-finished.png` | 实体物料模式：AI 待命中（同样会触发事件）/ 无条码自主判箱 / 5 标签实体提示 / 结算 |
| `r3-mobile-landing.png` / `r3-mobile-auto-judge.png` / `r3-mobile-labels.png` / `r3-mobile-numeric.png` / `r3-mobile-finished.png` | 390px 移动端回归（大师班：班次卡、自主判箱 16 档、5 标签、四字段只读数字、结算） |
| `r3-scan-advanced-order.png` / `r3-scan-advanced-psnum.png` / `r3-scan-advanced-ai-bulletin.png` / `r3-scan-advanced-rush.png` / `r3-scan-advanced-finish.png` | 扫码端进阶：自主判箱、PSNUM 自动填格、临时新规 / 加急件提示、事件结算 |
| `r3-scan-master-order.png` / `r3-scan-master-numeric-4fields.png` / `r3-scan-master-ai-audit.png` / `r3-scan-master-psnum.png` / `r3-scan-master-event-bonus.png` / `r3-scan-master-finish.png` / `r3-scan-master-finish-events.png` | 扫码端大师：四字段数字弹层（含 3 位确认码）、VIP 巡检、PSNUM、事件奖励、结算与事件中心 |
| `r3-print-master-kit.png` / `r3-print-lightbox.png` / `r3-print-pdf-top.png` / `r3-print-mobile-master.png` | 第三轮打印中心（三档物料包）、PDF 灯箱与大师包移动端 |
| `r3-admin-desktop.png` / `r3-admin-calc.png` | 第三轮管理端 16 档计件 + 速算预览 + 难度系数 |
| `r3-ordersheet-desktop.png` / `r3-ordersheet-print.png` / `r3-ordersheet-mobile.png` | A4 订单条码页（屏幕 / 打印 / 手机，每页 2 单，物理模式专用） |

> 截图取自 2026-12-27 第三轮真实回归：显示端为 `e2e-r3-display` 六局桌面 + 三局 390 移动端；扫码端为真实摄像头 + 真实 WebSocket 对局；管理端 / 打印 / 订单条码页为真实 5088 回归。`r3-landing-clean.png`、`r3-advanced-auto-judge.png`、`r3-master-auto-judge.png`、`r3-physical-spec-no-barcode.png`、`r3-mobile-auto-judge.png`、`r3-mobile-finished.png` 为最终 `.build-final` 清库后由真实浏览器 + API 驱动补拍（「圆筒」名称已统一）；补拍时未连 SignalR 扫码端，故顶栏显示「扫码端离线 · 等待重连」，属预期状态，在线态见 `r3-scan-*` 与其余对局剧照。其余显示端 / 扫码端剧照来自 15:35 前的真实回归，个别画面中的「圆筒筒」笔误已在最终构建修正，当前产品统一为「圆筒」。

（第一、二轮截图见 §12.6；第三轮截图为本轮新增。）

### 14.11 第三轮已知边界

- 「AI 调度」为本地规则引擎，非在线大模型；事件种类为 3 类（临时新规 / 加急件 / VIP 巡检），按「临时新规 → 加急件 → VIP 巡检 → 临时新规 → 加急件」序列发射，暂不支持任意事件脚本或自定义事件。
- 提示：`临时新规` 追加标签后，该单所需标签增多（大师班单最多可能到 5 张）；订单卡、扫码端、显示端标签网格均动态适配。
- 进阶 / 大师的规格条码在**数字物料**模式下不在显示端展示；`/PackSort/Barcode` 端点仍可生成白名单内的规格图（防止玩家/测试通过 URL 直接看答案不在安全模型内；本游戏为线下体验，不作防作弊承诺）。实体物料模式则全端不展示说明性条码图。
- 订单条码页每单唯一；若用旧对局或已结束对局的订单条码，服务端按错单 / 无效拒绝。
- 高难度数字项最多 4 项；扫码端九宫格逐项填格，字段较多时需滚动，属预期交互。
- 真实硬件（扫码枪 / 标签打印机）仍为协议适配预留；摄像头扫码已在真实数据上验证（见 §14.9），但受浏览器权限 / 对焦 / 光线影响，推荐 `127.0.0.1` 或 HTTPS。
- 本轮新增强制规则不改变第二轮的安全约定：所有 UI、打印物料、错误文案、事件日志不得输出 raw 条码值或期望数字答案；`/PackSort/Barcode` 白名单只允许 PSSPEC / PSLABEL / PSNUM / PSORD 与 `AURORA-PACKER-PASS`。
- 最高档测试已全程走通；正式验收建议按「基础班 → 进阶班 → 大师班」顺序解锁，解锁进度存于 `PackSortHistory`，清库即重置。

### 14.12 第三轮最终交付状态（2026-12-27 16:30）

> 历史存档：以下为第三轮（R3）交付时的服务/构建/清库状态。第四轮已基于 R3 继续迭代，当前构建为 `.build-r4`、当前 PID 与清库状态见 §15.8–§15.11；第三轮截图与验收记录保留在 `qa/` 与 `screenshots/r3-*` 中。

- **服务**：`http://127.0.0.1:5088` 正在运行 `.build-final/MyPersonalWebsite.dll`（`ASPNETCORE_ENVIRONMENT=Development`，后台任务 `pwsh-062b0639318546e6`，监听进程 PID 3620；`dotnet build` 结果 0 错误 / 38 条既有 EF1002 警告）。`.build-final` 的编译产物包含第一、二、三轮全部后端代码与 Razor 视图（15:49 构建，含 Index.cshtml 最终版）；`wwwroot` 下 CSS/JS/图片等静态资源由运行进程从项目根目录实时读取，最终展示状态即当前源码文件；该进程状态取代 §12.9 的第二轮进程信息。
- **登录与入口**：使用站内账号登录（本地演示管理员 `admin / admin123456`；也可用 `GET /Auth/Login?demo=admin&returnUrl=/PackSort` 走演示登录）。登录后访问 `http://127.0.0.1:5088/PackSort`，或从 `/Game` 游戏中心的「AURORA PACKFLOW」入口进入。管理端 `/PackSort/Admin` 仅管理员可进。
- **清库后的交付数据**：`App_Data/packsort.db` 中 `PackSortSessions = 0`（无历史、无进行中对局），设置恢复 16 档默认值（XS 4.00 / S 5.00 / PADDED 4.80 / TUBE 5.20 / BAG 4.50 / DOC 5.50 / M 6.00 / L 7.50 / XL 9.00 / XXL 12.00 / COOL 11.00 / CRATE 14.00 / HAZ 13.00 / GIFT 10.00 / LUX 15.00 / MEGA 16.00；5 项基础扣款默认 1.00/2.00/1.50/2.00/1.00；`ordersPerRound=6`）。`GET /PackSort/api/overview` 返回 `totalRounds=0 / totalNet=0 / activeSessionId=""`。`r3-landing-clean.png` 即此状态下拍摄。
- **实机验收路径**：① 登录后打开 `/PackSort`，确认默认选中「基础班 + 数字物料」，历史为空；② 点「开始游戏 · 基础班」，显示端生成连接二维码；点「本机双端演练」可在右侧抽屉打开扫码端，或手机/平板扫描二维码（真机跨设备需服务监听局域网地址并建议 HTTPS；当前演示绑定 `127.0.0.1`，推荐同机抽屉或使用端口转发）；③ 扫码端扫订单码 → 显示端进入包装界面；基础班按推荐箱型与标签逐项扫码、在扫码端弹出的数字九宫格中输入并确认；④ 完成后进入下一单，6 单完成后显示结算与评级；⑤ 基础班通关后解锁进阶班、进阶班通关后解锁大师班；可切换「数字物料 / 实体物料」——实体物料下显示端不生成订单/规格/标签条码图，开跑后从本局「订单条码页」打印纸质订单码（每页 2 单，A4 实际大小 100%，勿选适合页面）；⑥ 打印中心 `/PackSort/Print` 下载三档物料包（基础/进阶/大师），或从 admin 进入 `/PackSort/Admin` 调整 16 档计件、5 项扣款、订单数与速算预览。
- **验证结论**：后端 API 最终清库后 17/17 断言通过；显示端 9 局真实浏览器 E2E 共 1,890 项 / 0 失败；管理端 + 打印 + 订单条码页 99/99；扫码端真实摄像头 + 真实 WebSocket 进阶 / 大师回归通过；12 份 PDF / 31 份 PNG / 116 个条码全部解码校验通过（`scripts/pack-sort/print-verification.json`，`all_passed=true`）。各报告归档在 `docs/pack-sort/qa/`。
- **已知边界（验收时请知悉）**：① AI 调度为本地规则引擎，三类事件按固定序列触发，不含在线大模型；② 显示端 E2E 中 VIP 巡检按预期故意违规以验证失败扣款，巡检**成功**奖励由 API 测试与真实扫码端大师回归覆盖；③ 难度锁定态逻辑沿用第二轮验证，本轮以模拟未解锁响应复核 UI（admin 本身全解锁）；④ 实体物料模式仍会触发 AI 事件与奖励，显示端不显示条码图/订单条码，所有条码来自打印物料；⑤ 未接入真实扫码枪/标签打印机，扫描端依赖浏览器摄像头与手动兜底；⑥ 演示库已清空、测试对局全部清理，若需保留测试历史请自行先备份 `App_Data/packsort.db`。
- **清理说明**：已删除本轮临时构建目录（`.build-check*`，保留运行中的 `.build-final`）、`scripts/pack-sort/_*` 调试脚本与日志、`_art-round3`、`_audio_check`、`e2e-r3-display/shots`（原始 227 张，关键剧照已归档 `docs/pack-sort/screenshots/`）。保留：`scripts/pack-sort/generate_audio.py`、`generate_print_pdfs.py`、`prepare_images.py`、`print-verification.json`、`e2e-r3-scan/`（脚本与 43 张真实回归截图）、`e2e-r3-pages/`、`e2e-r3-display/`（脚本、报告与 9 份结果 JSON）。

---

## 15. 第四轮：108 件货品、仅商品条码模式、AI 语音、限时挑战与排行榜

> 第四轮用户原话（m04840）：「增加货品（至少100件），增加模式“￼只显示商品条码其他码不显示”类似的模式，并且AI突发事件需要语音朗读，还有扫码端完成一单之后不要自动滑动。增加限时模式（5min/10min）并设置排行榜。」
> 本轮在第三轮之上增量实现，第三轮的三档难度、三套打印物料、三类 AI 事件、扫码端九宫格、实体物料与订单条码页全部保留；**本轮涉及的数量、模式、计分与验收以 §15 为准**（如货品 27→108、物料模式 2→3、新增限时与排行榜）。

> **R5 注记（2026-12-31 晚，优先于本节）**：§15 是 R4 交付时的验收记录。R4 当时「仅商品条码模式」在扫商品码后由服务端一次性自动通过规格与标签；R5 已按用户反馈改为**显示端点选箱型 → 逐张点击标签 → 有数字要求再到扫码端九宫格**，数字物料自主判箱也新增「点箱型 → 规格条码 → 扫码确认」。因此本节的 goods 自动通过描述、`r4-goods-*` / `r4-scan-goods-*` 截图及对应 R4 QA 仅作**历史证据**；现行行为、R5 验证与最终服务状态以 §16 为准。第四轮的货品数量、物料模式定义（仍只显示商品条码）、限时、排行榜、语音、不自动滚动等其余设计不变。

### 15.1 第四轮需求 → 交付对照

| 用户要求 | 本轮交付 | 验收位置 |
|---|---|---|
| 增加货品，至少 100 件 | 货品 **27 → 108 件（+81）**：基础班 +24（货池 36）、进阶班 +30（货池 73）、大师班 +27（货池 108，全量）。81 张新图逐张生成、转码、哈希查重、联系表目检，全部接入推荐规格 / 重量 / 标签 / 数字项。 | §15.2、§15.7.1、§15.7.5 |
| 「只显示商品条码、其他码不显示」的模式 | 新增第三种物料模式 **`goods` · 仅商品条码（GOODS ONLY）**：显示端每单只展示一条商品条码（`PSSKU:<sku>`）；订单码、规格码、标签码、数字卡码、订单条码页全部不出现；扫商品码一次接单 → 服务端按推荐规格与标签自动核对（含临时新规加贴标签）→ 有数字项时进入只读数字确认，扫码端九宫格提交；无数字项直接完成。 | §15.3、§15.7.1、§15.7.2、§15.7.3 |
| AI 突发事件需要语音朗读 | 公共语音模块 `PS.voice`（Web Speech API）：显示端与扫码端收到新的 `event_alert` / `event_bonus` / `event_fail` 事件时朗读「标题 + 完整说明」；按 `event.seq` 双端去重、自动选中中文语音、同一时刻只播最新一条；语音开关沿用音效总开关，支持环境无语音时静默降级。 | §15.5、§15.7.2、§15.7.3 |
| 扫码端完成一单后不要自动滑动 | 移除完成一单后自动滚回顶部的行为；接单、规格、标签、数字各阶段与跨单切换保持当前滚动位置；只有首次进入作业视图、打开数字九宫格（定位到输入区）和切换视图时会滚动。 | §15.6、§15.7.3 |
| 增加限时模式（5min / 10min） | 开局新增「不限时 / 5 分钟 / 10 分钟」；限时局按难度自动把订单数扩为 **24 / 30 / 36 单**目标，顶栏/扫码端显示倒计时与进度；到点由服务端按 `deadlineUtc` 惰性结算（幂等）：未完成订单作废、未达成事件作废、迟到操作忽略，结算单标注「限时超时」。 | §15.4.1、§15.7.1、§15.7.2 |
| 设置排行榜 | **限时榜**（按 5 分钟 / 10 分钟分榜，可按全部 / 基础 / 进阶 / 大师筛选）：显示端落地页可切换查看；结算页显示本班次限时榜与我的名次；按实得净收入降序，同分依次比完成单数、违规次数、完成时间；含超时结算对局与评级/准确率/用时。 | §15.4.2、§15.7.1、§15.7.2 |

### 15.2 108 件货品图鉴

- **规模与分布**：第三轮 27 件（基础 12 / 进阶 19 / 大师 27 累计口径）→ 第四轮 **108 件**。新 81 件的起步难度：基础班 24 件、进阶班 30 件、大师班 27 件；加上原有货品后各难度可用货池为 **基础 36 / 进阶 73 / 大师 108**。实际局内订单数不变（不限时基础 6 / 进阶 8 / 大师 10；限时 24 / 30 / 36），系统从当前难度货池随机不重复抽单；基础班限时 24 单正好从 36 件池中抽取，不会整池清空，保留了重玩差异。
- **数据结构**：每件货品包含 `sku`、中文名、英文名、商品图（`/pack-sort/images/products/{sku}.jpg`）、尺寸（cm ×3）、重量（kg）、包装数量、数字项类型（`qty_box` 包装数量+箱号 / `qty_confirm` 包装数量+订单确认码 / `qty_serial` 包装数量+流水号 / `none` 无需数字确认）、所需标签、以及一条「推荐理由 / 包装提示」文案。推荐箱型仍由服务端按「三边各留 1 cm 缓冲、不超承重、取最小可装箱型」计算；标签与数字项随物品属性匹配（如航模锂电池组 → 电池/易燃/危品 + 序列号；法式香水 → 液体/易碎/礼品/贵重 + 二次确认码）。
- **生成与校验**：81 张 1024×1024 PNG 由四个并行美术批次（A 21 / B 20 / C 20 / D 20）使用本地图像工具生成，逐张视觉核验；跨批哈希查重发现 `air_fryer` 与 `coffee_machine`、`travel_kettle` 与 `electric_kettle` 重复，两处均重新生成并通过目检；随后 `scripts/pack-sort/prepare_round4_images.py` 统一转为 960×960 JPG（商品图共 108 张，新增 81 张约 7.7 MB），并生成四张联系表 `docs/pack-sort/screenshots/00d-r4-products-{a,b,c,d}.jpg`（联系表上长 SKU 标题有轻微重叠，仅为存档排版，不影响站点）。
- **清晰可读的图鉴**：每张商品图均为暖米色棚拍、无品牌 Logo / 水印 / 可读文字 / 人手，风格与前三轮 27 张一致；新货品覆盖数码、家电、服饰、美妆、文件、冷链生鲜、户外、工具、奢侈品、危化品等品类，便于玩家仅凭图片与尺寸判断（自主判箱模式尤其依赖此特征）。
- 以下是新 81 件的完整清单（旧 27 件见 §14.5；机器可读源 `scripts/pack-sort/round4_goods.json`）。

<!-- GOODS_TABLES_PLACEHOLDER -->

### 15.3 三种物料模式：数字物料 / 实体物料 / 仅商品条码

开局前在「物料模式」三选一；三档难度、限时/不限时、AI 事件与语音播报对三种模式均生效。

| 维度 | 数字物料 `digital` | 实体物料 `physical` | 仅商品条码 `goods` |
|---|---|---|---|
| 显示端条码 | 订单码 + 规格码（仅基础班展示；进阶/大师自主判箱不展示规格码）+ 标签码 + 数字卡由扫码端识别；订单队列每单横向订单条码 | **全程不显示任何条码**（连接二维码除外） | **每单只显示一条「商品条码」**（`PSSKU:<sku>`，Code128 图）；订单码 / 规格码 / 标签码 / 数字卡均不显示 |
| 接单方式 | 扫订单条码（或输入订单号） | 扫打印出的订单条码页（或手动输入订单号） | 扫该单商品条码；扫码端手动输入订单号 / SKU（大小写不敏感）或 `PSORD:<订单号>` 也可接单（不匹配商品中文名） |
| 规格 / 标签核对 | 基础班按推荐扫规格码 + 逐张扫标签；进阶/大师自主判箱扫规格码 + 逐张扫标签 | 同数字物料，条码来自打印的实体规格卡 / 标签卡 | **扫商品码后由服务端自动核对并确认推荐规格与全部所需标签**（含临时新规追加标签），无需再扫规格 / 标签 |
| 数字确认 | 有数字项：显示端只读展示要求值，扫码端弹出九宫格提交 | 同数字物料 | 有数字项：接单后显示端进入只读数字确认（仅展示要求值，无任何条码），扫码端九宫格提交；**无数字项直接完成本单** |
| 打印物料 | 数字卡 / 规格卡可作线下辅助 | 必须：三档套卡 + 本局订单条码页 `/PackSort/OrderSheet/{id}`（A4，每页 2 单） | 仅需三档套卡中的实体标签卡（订单 / 规格 / 数字卡不使用）；**没有订单条码页**，访问 `/PackSort/OrderSheet/{id}` 会被服务端 302 回 `/PackSort?orderSheet=unsupported`，显示端弹出友好提示并清理地址栏参数 |
| 典型流程 | 扫订单 → 判箱/扫规格 → 扫标签 → 扫码端数字 → 完成 | 打印订单页 → 扫纸质订单 → 扫实体规格 → 扫实体标签 → 扫码端数字 → 完成 | 扫商品条码 →（自动规格/标签）→ 有数字则扫码端九宫格 → 完成 |

**goods 模式的规则与边界（已由 API 回归 314 条断言覆盖）**

- `state.materialMode = "goods"`；商品码 `PSSKU:<sku>` 是本轮唯一新增的条码原文类型。`/PackSort/Barcode` 白名单加入 `PSSKU:[a-z0-9_]+`；商品码图片地址形如 `/PackSort/Barcode?text=PSSKU%3A<sku>&mw=3&h=160`（仅 URL 编码，页面文本不出现 `PSSKU:` 原文）。
- `state.goodsBarcode / goodsBarcodeUrl` 只在 goods 模式且存在进行中订单时给出（当前订单 SKU）；用于扫码端手动输入时把纯 SKU / 当前订单号归一化为 `PSSKU` 动作。
- 订单对象在 goods 下：`barcode` / `barcodeUrl` / `requiredSpecBarcode` / `requiredSpecBarcodeUrl` 等原有条码字段全部清空或 `null`；`allLabels` 保留标签名称 / 图标等展示信息，但 `rawCode` / `barcodeUrl` 均剥离；`allDigits` 为空数组；`numericFields[].value`（期望数字）保留用于规则校验与只读展示。`spec`（该物品的系统推荐箱型）仍随订单返回，扫码端会在接单前显示「系统推荐规格 / 所需标签」作为提示；显示端队列与工作区在接单前不展示规格码，规格与标签在扫描商品码时由服务端一次自动核对通过。
- **动作状态机**：`awaiting_order` 扫当前订单的 `PSSKU` → 服务端自动顺序通过订单、推荐规格、全部所需标签（`order_ok → spec_ok → label_ok…`，标签含 bulletin 追加的额外标签）；若本单有数字项进入 `awaiting_numeric`（扫码端自动弹出九宫格；此时重复扫同一 PSSKU 返回 `ok/ignored`，不扣款不加分），数字正确提交后完成本单；若本单无数字项，扫 PSSKU 即完成本单并入账。完成当前单后自动激活下一单并按计划触发 AI 事件。
- **错误处理**：已有进行中订单时扫到与本单不同的 `PSSKU`（包括不存在的 SKU、本局其他排队订单的 SKU）→ 按「扫错订单」扣 `penaltyWrongOrder × 难度系数`（默认 2.00 / 2.50 / 3.00），不暴露其他订单的订单号 / SKU / 名称；没有进行中订单时扫到本局未排队的 `PSSKU` → 按「扫错条码」扣款（`penaltyWrongCode × 倍率`）；数字提交错误 → 按「数字确认错误」扣款并保留已填内容供重试；迟到操作 / 超时对局操作一律 `ok/ignored` 不再计分或扣款。goods 下 `PSSPEC:` / `PSLABEL:` / `PSNUM:` 仍按原逻辑接受（供实体规格卡 / 标签卡 / 数字九宫格场景），`PSORD:<订单号>` 兼容；非 goods 模式收到 `PSSKU:…` 仍按错码 / 忽略处理。
- **视觉**：landing 物料卡与物料详情显示「仅商品条码 · 只显示商品条码」；订单队列每张卡只保留商品条码图与「商品条码」标记（不显示规格 / 标签 / 数字卡条码；队列可纵向滚动，卡片不压缩）；工作区等待接单时只显示当前单的大商品条码卡；接单后进入只读数字确认或直接下一单；AI 调度继续工作（有事件时照常语音播报）；右侧指南的四步文案切换为 goods 口径（扫商品码 → 自动判规格 → 自动核标签 → 扫码端确认数字）。

### 15.4 限时模式与排行榜

#### 15.4.1 限时模式

- **开局选项**：Landing 新增「挑战时长」三选一：`不限时`（默认，`timeLimitMinutes=0`，不传参数时也默认 0）、`5 分钟`、`10 分钟`；可与任意难度、任意物料模式组合。创建对局 API：`POST /PackSort/api/sessions?difficulty=<basic|advanced|master>&materialMode=<digital|physical|goods>&timeLimitMinutes=<0|5|10>`（参数也可放在 JSON body；非法值返回 400 中文提示，如「限时时长仅支持 5 分钟或 10 分钟。」）。
- **限时订单数**：`basic / advanced / master` 的限时目标单数为 **24 / 30 / 36**（不限时仍为 6 / 8 / 10，基础班每局 4–8 仍可调）。进入 Lobby 时 `totalOrders` 已显示目标单数；**真正抽单在扫码端 `join` 时进行**（24/30/36 个不重复 SKU，从对应货池抽取），`deadlineUtc = 加入时刻 + Minutes×60`，`remainingSeconds` 为服务端计算的剩余整秒，`isTimed=true`。
- **倒计时**：显示端顶栏「限时挑战 / 剩余 mm:ss / 已用时间」，扫码端顶部与数字九宫格同步倒计时；显示端、扫码端各自按服务端 `serverNowUtc` 校准偏移，避免本地时钟误差；到最后 60 秒进入警示态。倒计时归零时客户端立即禁用/收起操作并发起状态刷新，服务端在任意 `GET state` / 动作 / overview 读取时按 `deadlineUtc` **惰性结算**（不依赖后台定时器，幂等）。
- **超时结算**（API 回归 T06）：`status=Finished, timedOut=true, durationSeconds=300/600, finishedAtUtc=deadlineUtc, remainingSeconds=0, activeOrderId=null`；已完成订单保持 `Completed`，未完成订单变 `Expired/expired`；进行中的 AI 事件判失败（`event_fail`「AI 事件未达成 · 限时结束」+ 不发奖励）；随后追加一条 `settled` 事件，标题「限时结束 · 超时结算」，消息含「限时 X 分钟已到，完成 n/N 单；计件 … 事件奖励 … 扣款 … 本局净收入 …，评级 …。未完成订单已作废，不再计件。」；超时后任何扫描 / 数字动作返回 `ok/ignored`，不改变 `net` / `completedOrders` / `deducted`，重复 GET 不再追加事件（幂等）。超时前已完成全部目标单则按正常提前完成结算（`timedOut=false`，`durationSeconds` 为实际用时，例如 T05 3 秒、T07 4 秒）。
- **超时评级口径**：`grade` / `accuracyPct` 沿用全程的「违规 / 准确率」口径（`accuracyPct` 衡量操作正确性，不按完成率）：T06 完成 7/24、0 违规 → `accuracyPct=100`、`grade=S`。完成度以 `completedOrders/totalOrders` + `timedOut` 单独展示，排行榜按净收入排序；为免误读，显示端在 `timedOut` 时把评级说明改为「零失误 · 限时收工 / 已完成的订单零失误；限时结束，下一班再快一点。」（A/B/C 同样去掉「通关」措辞），不改动 API / 历史 / 榜单里的 `grade`。
- **限时结算页**：超时标题「时间到，本班次收工。」、eyebrow「TIME UP · 限时收工 · 5 分钟」、徽章「限时 5 分钟 · 超时收工」、结算单标题「班次结算单 · 限时超时」；提前完成标题「限时挑战，收工。」、eyebrow「TIME ATTACK COMPLETE · 限时挑战完成 · X 分钟」。显示实际完成 n/N、限时榜名次卡；`events` 与 `incidents` 中保留事件奖励 / 作废记录；账目明细含事件与超时记录；「再来一班」保留所选难度 / 物料 / 时长。
- **API 字段**：`PackSortStateDto` / overview / 历史新增 `timeLimitMinutes`、`isTimed`、`timedOut`、`deadlineUtc`、`remainingSeconds`（已完成/超时为 0）；DB 会话实体新增 `TimeLimitMinutes`、`TimedOut`、`DeadlineUtc`（纯新增列，兼容旧库自动迁移）。

#### 15.4.2 排行榜（限时榜）

- **入口**：Landing「限时榜」区块（独立于当前班次/物料/时长选择，自带 5 分钟 / 10 分钟两个 Tab 与全部 / 基础班 / 进阶班 / 大师班筛选）+ 限时结算页「本班限时榜」卡（当前对局名次）。`GET /PackSort/api/leaderboard?timeLimit=5|10&difficulty=all|basic|advanced|master&limit=10`（需登录，匿名 401「请先登录 DSH 账号后再查看限时排行榜。」；`timeLimit` 必填且只能 5 或 10；`difficulty` 默认 `all`；`limit` 默认 10、范围 1–50；非法参数返回 400 中文提示）。
- **入榜范围**：`Status == Finished`、`timeLimitMinutes == timeLimit`、`completedOrders >= 1` 的限时对局（可再按难度筛选）；包括**提前完成**与**超时结算**（`timedOut=true`）的对局；放弃（Abandoned）、进行中、不限时、超时且 0 单的不计入。每局一行（同一玩家多局可多次上榜；每行带 `isMe` 标识当前用户的全部行）；玩家名取账号 `player`（本演示为 `admin`）。必须登录后才能玩与看榜，无匿名 / 游客榜。全站共用一个限时榜，不按物料模式分榜。
- **排序**：`net`（实得净收入 = 计件收入 + 事件奖励 − 违规扣款）降序 → `completedOrders` 降序 → `wrongScans` 升序 → `finishedAtUtc` 升序（再按 Id 稳定排序）；因此零失误但单量少不一定压过单量多 / 净收入高的玩家；超时局按已完成入账的订单与已发奖励参与排序，不会因超时被清出榜。规则文案随接口返回：`rule = "按实得净收入排序；同分依次比完成单数、违规次数、完成时间"`。
- **返回结构**（以 `PackSort/Controllers/PackSortApiController.cs` 为准）：`{ timeLimit, difficulty, total, myRank, rule, rows[] }`。每行 20 个字段：`rank, sessionId, player, isMe, difficulty, difficultyName, materialMode, timeLimitMinutes, completedOrders, totalOrders, net, earned, eventBonus, deducted, wrongScans, accuracyPct, grade, durationSeconds, timedOut, finishedAtUtc`；不含扫描密钥或 raw 条码原文。`rank` 从 1 连续递增；`total` 为全部符合筛选条件的入榜行数（不受 `limit` 影响）；`rows` 按 `limit` 截取；`myRank` 为当前登录用户在所有符合筛选条件的入榜行中的**最佳名次**（即本人多行中最小的 `rank`；未上榜为 `0`）。
- **Landing 交互**：5 分钟 / 10 分钟两个主 Tab + 全部 / 基础班 / 进阶班 / 大师班四个难度筛选；每行展示名次（前三名金/银/铜样式）、玩家、难度 / 物料 / 时长徽章（超时局另有「超时」标）、净收入（大字）、完成数、评级 · 准确率、耗时；顶部显示「我的名次 #n / 共 m 人」与当前筛选摘要；请求中显示加载态、失败显示可重试错误态且不影响开局；快速切换筛选时以请求序号丢弃过期响应；空榜显示空态。本局行高亮「我」。
- **限时结算页**：`#finishLeaderboard` 只在 `timeLimit > 0` 显示，请求 `/PackSort/api/leaderboard?timeLimit=<tl>&difficulty=<当前难度>&limit=10`（**同限时 + 同难度**榜，不按物料分榜）；用 `rows.find(sessionId === state.id)` 定位本局：进入 Top10 时 `pill = 第 n 名`、名次卡显示「<tl> 分钟榜 · <难度> 第 n 名 / 共 total 人上榜 / 净收入 / 完成 n/N 单」（超时另注「超时收工」），再列 Top3 行并高亮本局；未进 Top10 时显示「未上榜」及完成数提示；榜单请求失败不阻塞结算信息。

### 15.5 AI 突发事件语音朗读

- **实现位置**：`wwwroot/pack-sort/js/common.js` 新增公共 `PS.voice`（IIFE）：优先使用浏览器原生 `window.speechSynthesis` + `SpeechSynthesisUtterance`，自动挑选 `lang` 以 `zh` 开头的语音（无中文语音时退回默认语音），`rate≈1.04`、`pitch=1`；`speak()` 会先取消当前播报，避免多事件叠音；浏览器不支持或未授权时静默返回 `false`，功能不影响游戏。
- **播报内容**：只朗读 **AI 事件**新增的 `event_alert`（warning，事件到来/新规加贴/加急倒计时/巡检开始）、`event_bonus`（success，事件达成 + 奖励金额）、`event_fail`（error，事件未达成/超时作废）三类事件；朗读文本 = `title + "。" + message`（含订单号、规则、奖励/扣款金额等完整提示）；普通的扫错/扣款/计件事件保持原有音效，不逐一朗读，避免干扰。
- **双端去重与触发**：显示端 `display.js` 与扫码端 `scan.js` 各自在收到新的 state 事件列表时，只对尚未播报的 AI 事件调用 `PS.voice.speakEvent(sessionId, ev)`（内部 key=`ev:<sessionId>:<seq>`，文本=`title + "。" + message`，会先剥离 `PSCode:` 原文并清理换行）；**同一浏览器/同源的两个标签页（显示端 + 扫码端本机双端）通过 `localStorage` 的 `packsort.voice.dedupe.<key>`（TTL 15 秒）+ 页内 memory 去重，同一个事件只会由先到的一端真正朗读一次，另一端记录 `deduped:true`**；不同设备/不同浏览器之间 localStorage 不共享，因此两端各自朗读一次（如不想双声可静音其中一端或只开一个声音）；同一页面重复幂等刷新不会重播；`PS.voice.clean(text)` 是文本净化器（不是清缓存函数），已播记录按 15 秒 TTL 自然过期；语音随公共音效开关（顶栏喇叭）静音——静音时 `PS.sound.isEnabled()` 为 false，记录 `spoken:false, reason:"muted"`、不调用 `speechSynthesis`；无 TTS 能力时记录 `reason:"unsupported"`；浏览器要求用户手势时首次播报可能被拦截（点击页面后可解锁；语音失败不影响文字/提示音/游戏流程）。**扫码端此前没有引入 `common.js`（`PS` 不存在导致语音静默失效），第四轮已补上 `Scan.cshtml` 的 `common.js` 引用，并在 `scan.js` 增加运行时幂等补载兜底。**
- **与音效配合**：事件到达/成功/失败仍有分层提示音（`event_alert.wav` / `event_bonus.wav` / `event_fail.wav`，音量表已加入 `common.js`），语音与音效同时触发，听感上先音效后朗读；可通过顶栏喇叭一键静音；
- **验证**（Chromium 无 TTS 硬件时以 stub 替换 `window.speechSynthesis` 捕获调用）：`speakEvent` 对三类事件被调用、朗读文本包含标题与金额、同 seq 不重复、不同 seq 依次播报、关闭声音不播报；真实浏览器 E2E 的结果见 §15.7.2 / §15.7.3。

### 15.6 扫码端完成一单后不再自动滚动

- **改动**：删除 `scan.js` 中「订单完成 / 下一单激活」后自动调用 `window.scrollTo({top:0})` 回到顶部的逻辑；完成一单并进入下一单时，扫码端保持玩家当前滚动位置（例如停在下方「扫码取景 / 手动输入」区域），只就地更新订单内容、HUD 与提示；不再强制把页面拉回顶部。数字九宫格弹窗仅打开时把输入区滚入可视区（`scrollIntoView({block:'nearest'})`），期间页面不回到顶部。
- **真实浏览器回归发现并修复的残余漂移**：仅仅删掉 `scrollTo` 还不够——第三轮首测出现完成一单后 `scrollY` 增加 +102~+230 px：换单时上方订单卡/阶段区高度变化触发 **Chrome 滚动锚定（scroll anchoring）**，文档变短时还会被 clamp。最终修复有两层：① `scan.css` 关闭滚动锚定（`html, body { overflow-anchor: none; }`）；② `scan.js` 新增 `restoreUserScroll(keepY)`：在 `renderState`（作业视图重绘）前记录用户当前 `scrollY`，重绘后若检测到偏移就补足 `body.minHeight = keepY + 视口高度` 并 `window.scrollTo(0, keepY)`，随后 5 个 `requestAnimationFrame` 内确认；用户之后自己滚动，下一次状态刷新会以新位置为准。首次进入作业、切换结算等**视图切换**仍按设计回顶（`setView`）。
- **保留的滚动**：首次从连接页进入包装工作视图时回顶；切到结算/放弃等视图时回顶；打开数字九宫格时允许把输入区滚入可视区（按设计可接受）；换单、弹窗关闭、纯状态刷新均保持用户位置。
- **验证**：真实浏览器 E2E 将扫码端滚到 476 px 后，分别用 UI 手动接单、数字弹窗确认、以及「API 驱动完成 → 页面仅凭 SignalR/轮询状态刷新换单」三条路径触发下一单，采样完成前/后与 1.5 s 后的 `window.scrollY`；修复后断言保持 ±2 px（并核对下一单内容渲染正常）。另验证完成最后一单切结算视图按视图切换回顶、不误判。最终数字见 §15.7.3。

---

### 15.7 第四轮验证与回归记录

第四轮采用「后端黑盒 API（314 项）+ 真实浏览器 E2E（显示端 4 套、扫码端 1 套）+ 页面三件套回归（Print / Admin / OrderSheet）」三层验证；所有 E2E 均运行在真实 Chromium/Edge（ego-browser / headless CDP）与真实运行中的 5088 服务上，非静态检查。

### 15.7.1 后端 API 黑盒回归（314 项，全部 PASS）

- **结果**：`PASS 314 / FAIL 0`（输出 `_r4-api-test.out.txt`、脚本 `_r4-api-test.ps1`、证据 `_r4-api-evidence.json` 与后端契约说明 `backend-notes.md` 均归档于 `docs/pack-sort/qa/r4-backend/`）。脚本使用独立登录会话 + 真实 HTTP + 真实 SignalR + 真实 SQLite；覆盖 goods 全链路、限时 5/10 分钟、超时惰性结算、排行榜、难度/订单数、overview/history 与旧功能回归。
- **覆盖摘录**：T01 登录/权限；T02 参数校验（非法物料/难度/限时/订单数 → 400 中文提示）；T03 不限时基础班数字物料 6/6；T04 **物品条码模式 6/6 + 250 个 goods 响应 0 条 PSORD/PSSPEC/PSLABEL/PSNUM 泄漏 + 队列/归档结构**；T05 限时 5 分钟基础班 goods 24/24 提前完成（3 秒，净 177.60，事件 2 成功）；T06 限时 5 分钟超时局（改 deadline 后 7/24，净 48.80，17 单 Expired，event_fail + settled，重复读取幂等，迟到扫码 `ignored`）；T07 10 分钟基础班 24/24（净 165.60）；T08 10 分钟进阶 30 单 / 大师 36 单建局+join；T09 排行榜（排序、20 字段、isMe、myRank、limit、total、难度筛选、排除 abandoned/不限时/0 单）；T10 overview/history。
- **契约核对**：详见 §15.3–§15.5 与后端交付的 `backend-notes.md`（42.9KB，含全部边界、字段、样例）；样例状态保存在 `docs/pack-sort/qa/r4-backend/sample-states/`。
- **构建**：后端仅改 4 个 `.cs` 文件，0 error / 0 warning（增量；项目基线已有 39 个非 PackSort 警告）。Razor 视图在构建时编译进 DLL，因此任何 `.cshtml` 修改必须重新 `dotnet build` 并重启 5088 才会生效——本轮的 Print/Admin/Scan 视图补丁均已包含在最终构建中。

### 15.7.2 显示端真实浏览器 E2E（display-r4）

| 流程 | 断言 | 结果 | 截图 | 说明 |
|---|---|---|---|---|
| Landing / 限时榜 / 解锁 / 历史 | 44 | **44 PASS / 0 FAIL** | 6 | 初始历史、榜单加载/空态/错误态、材料/时长选择、无横向溢出 |
| 仅商品条码 + 5 分钟（基础班，全 24 单真实完成） | 183 | **183 PASS / 0 FAIL** | 17 | 队列 24 单几何、商品条码、自动判箱/贴标、九宫格联动、语音 stub、静音、限时完成结算、名次、再开一局、历史/榜单刷新 |
| 超时结算（改 deadline → 自动进入结算） | 42 | **42 PASS / 0 FAIL** | 10 | 紧迫态、归零自动刷新、Expired、超时文案/评级说明、同限时同难度名次（上榜/未上榜）、历史最新行 |
| R3 回归：数字物料 6 单 + 实体物料（1440） | 25 | **25 PASS / 0 FAIL** | 16 | 数字 6 单（订单/规格/标签/数字只读）、实体全程 0 条码图/0 泄漏、AI 事件与语音、OrderSheet 入口 |
| 移动端 390×844：Landing / 榜单 / goods Playing / 超时结算 | 10 | **10 PASS / 0 FAIL** | 6 | 无页面横向滚动，goods 队列卡片高度 >80px，限时倒计时与超时结算正常 |
| **合计** | **304** | **304 PASS / 0 FAIL** | **55 项（54 张 PNG）** | 套件引用 55 次截图，落盘 54 张（含 probe 辅助图） |

- **回归发现并修复**：① **P0 布局**：24 单后左侧 `.orders-list` 子项被 flex 压缩互相重叠 → `orders-list > .order-card { flex: 0 0 auto; }`（含响应式覆盖），修复后 `goods-playing-step1-1440.png` 队列可纵向滚动、无重叠；② **超时评级文案**：`timedOut` 时 S 级说明不再写「零失误通关/通关」而改为「零失误 · 限时收工」等（API/榜/历史 grade 仍按后端规则）；③ 其余失败均为 E2E 断言校准（历史区最多显示 8 条、旧 anchor 隐藏、文案空格、完成浮层、倒计时采样窗口等），未改产品逻辑。
- **证据**：`scripts/pack-sort/e2e-r4-display/`（`flow-*.mjs`、`lib.mjs`、`report-goods-1440.json`、`report-timed-out-1440.json`、`report-r4-landing-1440.json`、`report-*.json`、`_run-*.log`、`shots/`）；最终报告归档于 `docs/pack-sort/qa/r4-display/`。手机视口为 390×844（本期不要求小屏扫码，扫码端本身为 390 设计）。

### 15.7.3 扫码端真实浏览器 E2E（scan-r4）

- **最终结果**：合并 **71 PASS / 0 FAIL / 16 notes**（`scripts/pack-sort/e2e-r4-scan/results/r4-scan-e2e-merged.json`；报告归档 `docs/pack-sort/qa/r4-scan/`）。合并口径：U 阶段 40/0/9 来自 U-only 最终复验 `r4-scan-e2e-uonly-final.json`；T1 7/7、T2 7/7、T3 7/7、D 8/8、P 2/2 来自全量 run3 `r4-scan-e2e-run3-full.json`（全量 run3 为 69 PASS / 2 FAIL / 16 notes，两处 FAIL 均为 smooth-scroll 采样时序：U-S0 滚动未停稳、U-S5 切结算回顶动画采到中途；修正采样后 U-only 全绿，全量 run3 后产品代码/后端零改动）。
- **四轮迭代**：首轮 23 PASS / 8 FAIL / 4 NOTE；第二轮 56 PASS / 15 FAIL / 16 NOTE（暴露并定位了真实的语音缺失与完成换单滚动漂移）；第三轮全量 69/2/16 + U-only 40/0/9；最终合并 **71 PASS / 0 FAIL / 16 notes**。
- **真实产品修复（均由扫码端真实浏览器回归发现）**：
  1. **语音不响**：`Views/PackSort/Scan.cshtml` 只加载 zxing/signalr/scan.js，未加载 `common.js` → 扫码端 `window.PS` 根本不存在，`PS.voice` 守卫恒 false，AI 事件在扫码端从未朗读。修复：`Scan.cshtml` 在 scan.js 前引入 `common.js`，并在 `scan.js` 增加 `ensureVoiceLib()` 运行时幂等补载兜底；修复后 `T3-08`（独立在线）2×`event_alert` + 2×`event_bonus` 全部 `spoken:true`，同浏览器双端跨标签去重（`deduped:true`）、静音 `reason:"muted"`、`__spoken` 不增加等用例通过。
  2. **完成一单后页面仍滑动**：R3 删除 `scrollTo(0,0)` 并不足够——换单时上方区域高度变化触发 Chrome scroll anchoring，且文档变短会 clamp，实测 `scrollY` 漂移 +102~+230 px。修复：`scan.css` 加 `html, body { overflow-anchor: none; }`；`scan.js` 新增 `restoreUserScroll(keepY)` 在作业视图重绘前记录用户位置、重绘后按需托底 `body.minHeight` 并 `window.scrollTo(0, keepY)`、5 帧 rAF 确认；首次进入/切结算等视图切换仍回顶。修复后三条路径（UI 手动接单、数字九宫格确认、**API 驱动完成→仅靠 SignalR/轮询刷新换单**）完成前后与 1.5s 后 `scrollY` 均保持 ±2 px。
  3. **测试自身修正**：`pressKeypad` 选择器引号、限时倒计时按实际等待时长断言、digital 订单卡本无订单条码图（改为校验 state `PSORD`/`raw` 不泄漏/九宫格/商品图加载，R3 原样）、`U-S5` 完成最后一单切结算视图允许回顶。均为测试问题，未削弱产品验收。
- **覆盖**：goods 全流程（手动 PSSKU/九宫格/自动接单/AI 临时新规加贴/事件语音/跨标签去重/静音恢复/全部 6 单结算）、限时 5 分钟 HUD/紧迫/改 deadline 自动超时结算（2/24、Expired、无九宫格残留）、限时 24/24 完成（T3 阶段全 PASS）、数字物料 R3 回归（D01–D08）、实体物料回归（P01–P02）。
- **证据**：`scripts/pack-sort/e2e-r4-scan/`（`r4-scan-e2e.js` 约 91KB、`results/`、`shots/` 21 张：goods/timed/timedout/digital/physical/voice-log 等真实截图；关键 14 张另存 `docs/pack-sort/screenshots/r4-scan-*.png`）；报告归档 `docs/pack-sort/qa/r4-scan/`。
- **说明**：`is-urgent` ≤30s 紧迫态在改 deadline 后页面直接刷新进入 ≤10s/结算，未截到独立截图（规则在 `scan.css`/`scan.js` 中，T1-04 验证 >30s 不紧迫）；超时 `event_fail` 未在真实浏览器触发朗读（T2 超时前 AI 事件已 resolved，仅追加不朗读的 `settled`，逻辑同 alert/bonus）；扫码端 goods 路径用真实输入框输入 `PSSKU:`（与解码共用 `routeCode`），未注入假摄像头帧。

### 15.7.4 页面回归：Print / Admin / OrderSheet（pages-r4）

- **结果**：full 全量 110 项 = 104 PASS / 6 FAIL / 1 WARN（旧构建 4 条新文案 + 2 条脚本假失败）→ 重建后 copy 只读补验 **71 PASS / 0 FAIL / 1 WARN**；最终**通过**。21 张真实浏览器截图（桌面 1440×1000 / 手机 390×844 / 打印灯箱 / 长页面全页）；报告 `docs/pack-sort/qa/r4-pages/REPORT.md`，脚本与结果在 `scripts/pack-sort/e2e-r4-pages/`。
- **验证内容**：Print 三档物料套卡、12 个 PDF 与 19 张预览图全 200、灯箱逐页、三档数量 36/73/108 与 108 件/商品码模式/5·10 分钟/语音/排行榜文案；Admin 16 档+5 扣款+订单数默认、原样保存、重置、速算、R4 补充文案与帮助、无破图（Admin 无 img）；OrderSheet physical 6 卡 Code128 无明文、goods unsupported 302 + toast、digital 正常；全程未触碰他方对局，自建 3 局全部 Abandoned，规则恢复默认。
- **轻微已知**：digital 模式 OrderSheet 页头静态小标题仍为「ORDER SHEET · 实体物料模式」（仅装饰文案，不影响打印/功能）；E2E 过程中他方对局产生的 WARN 属共享测试环境，不是缺陷。

### 15.7.5 货品图鉴、商品图与物料数字校验

- **数量**：总货品 **108 件**（原 27 + 新增 81）；基础班货池 24 件、进阶班累计 54 件、大师班累计 81 件（各含原有货品后为 **36 / 73 / 108**），限时目标单 24 / 30 / 36，永不缺货。
- **新增 81 件**：`PackSort/Models/PackSortCatalog.R4.cs` 中 `R4Items`（81 条 `PackSortItemDef`）；SKU/中文名/英文名唯一；难度分布 basic 24 / advanced 30 / master 27；数字类型 `qty_confirm 48 / qty_box 17 / qty_serial 5 / none 11`；目标箱型分布 `BAG 7、COOL 6、GIFT 6、XS/S/PADDED/TUBE/M/L/XL/MEGA/CRATE/LUX 各 5、XXL/DOC/HAZ 各 4`；标签覆盖全部 24 类。数据源 `scripts/pack-sort/round4_goods.json`（81 条），`prepare_round4_images.py` 生成 `wwwroot/pack-sort/images/products/<sku>.jpg` 并输出 4 张联系表。
- **商品图**：81 张 1024×1024 原始 PNG（797KB–1.80MB）经四批生成 + 逐张人工/视觉检查：暖米色棚拍、无文字/Logo/人手、主题与 SKU 一致；`air_fryer` 与 `coffee_machine`、`travel_kettle` 与 `electric_kettle` 的重复图已重生成，全目录 81 个 SHA-256 无重复；转换后 81 张 960×960 JPG，新增 7.71MB；全目录 108 张 JPG 共 9.84MB，全部存在。
- **联系表**（`docs/pack-sort/screenshots/00d-r4-products-{a,b,c,d}.jpg`）：20+20+20+21 件；仅存档联系表本身长名称 caption 有重叠，商品图与站点 UI 不受影响。
- **原有打印 PDF**：12 份 PDF / 31 张 PNG / 116 枚条码仍全部可解、无 raw 文本层（`scripts/pack-sort/print-verification.json` `all_passed=true`）；三档物料页数 8·10·10 / 12·16·10 / 16·24·10，合集 4 / 5 / 6 页。新 81 件货品**不需要**新打印物料——商品条码由显示端实时渲染，规格/标签/数字沿用现有 16 规格 + 24 标签 + 数字卡。

### 15.7.6 交付前清库与健康检查

- **最终构建**：停旧服（PID 30184）→ `dotnet build MyPersonalWebsite.csproj --no-restore -o .build-r4 -v:q`：**0 error / 39 个既有项目警告**（无新增 PackSort 警告），`MyPersonalWebsite.dll` 时间 **2026-12-31 18:05:42**；含 `Scan.cshtml` 的 `common.js` 引入、`Print/Admin` R4 文案与全部前后端改动。
- **清库**：停止旧服后删除 `App_Data/packsort.db*`（原 2.86MB 联调库，含所有 E2E/演示样本）；开发环境 `ASPNETCORE_ENVIRONMENT=Development` 下以 `.build-r4\MyPersonalWebsite.dll --urls http://127.0.0.1:5088` 后台重启，**PID 44368**（后台任务 `pwsh-dc2fd2fd7f9841c2`；运行中日志为 `scripts/pack-sort/_r4-server-final.log`，其副本归档于 `docs/pack-sort/qa/r4-backend/final-server.log`）。
- **Health check（18:06–18:08）**：`/PackSort` 已登录 200 / 40,425B（含 `btnScannerEntry`、`leaderboardSection`、`timeLimitOptions`）；`/Game` 200；`/PackSort/Scan` 200 / 41,772B（含 `common.js`、`data-cam-start="connect"`、`语音播报`）；`/PackSort/Print`、`/PackSort/Admin` 返回 200（未登录为登录页）；`/PackSort/Barcode?text=PSSKU%3Atable` 200 `image/png`。管理员 `admin / admin123456` 表单登录（防伪令牌）成功，落地 `/PackSort`。
- **清库后 API**：`overview.totalRounds=0`、`activeSessionId=""`、`totalNet=0`、`totalEventBonus=0`、`recentRounds=0`；难度 `36/73/108` 件、限时目标 `24/30/36`；`leaderboard?timeLimit=5` → `total=0 / myRank=0 / rows=0` 且 `rule` 正常。SQLite：`PackSortSessions=0`、`PackSortSettings=1`（默认配置）、无历史测试数据。
- **清库后补拍**：真实 Chromium（1440×900，admin 已登录）打开 `/PackSort`，`view=landing`、历史 0 行、榜单 0 行、无横向溢出（`scrollWidth 1431 = clientWidth 1431`）、扫码端入口与限时榜可见 → `docs/pack-sort/screenshots/r4-landing-clean.png`。

---

### 15.8 快速上手与验收路线（约 5–10 分钟）

1. **进入**：打开 `http://127.0.0.1:5088/PackSort`（或 `/Game` → 「AURORA PACKFLOW」卡片）；未登录会进入登录页，输入管理员演示账号 `admin / admin123456`（本地演示账号仅在 Development 且未配置云端同步时启用）。
2. **Landing**：查看三档班次、解锁链（基础→进阶→大师；管理员全解锁）、物料模式三选一（数字物料 / 实体物料 / 仅商品条码）、挑战时长（不限时 / 5 分钟 / 10 分钟）、限时榜（5 分钟 / 10 分钟 Tab + 难度筛选）、历史战绩（含限时/超时/物料徽章与事件奖励）。
3. **选一组推荐配置**：`基础班 + 仅商品条码 + 限时 5 分钟` → 点击「开始游戏 · 基础班 · 限时 5 分钟」。Lobby 显示连接二维码/房间码；可用「本机双端演练」或顶栏/扫码端入口打开扫码端，也可用手机扫连接码。
4. **仅商品条码流程**：扫码端扫码连接后计时开始；显示端只显示每单的**商品条码**（`PSSKU:...`）。在扫码端扫商品条码（或手动输入 SKU / 订单号），系统自动完成规格与标签校验；若该单带数字项，扫码端弹出九宫格输入并确认，随后自动进入下一单。完成一单后扫码端保持你当前的滚动位置（不会自动跳回顶部）。
5. **观察 AI 事件与语音**：第 2 单会触发第一波 AI 事件（临时新规 / 加急件 / VIP 巡检），显示端 AI 调度面板高亮、事件卡片 + 分层提示音 + **中文语音朗读**（标题 + 完整消息）；点击过页面后浏览器才允许首次语音。静音按钮同时关闭音效与语音。临时新规会给订单追加「临时」标签并自动计入校验；加急件在倒计时内完成才有奖励；VIP 巡检需连续 2 单零失误。
6. **限时与排行榜**：顶栏/扫码端 HUD 显示「限时剩余 mm:ss」，最后 60 秒进入红色紧迫态；时间到自动进入「时间到，本班次收工。」，未完成订单作废不计件、已计件/事件奖励/扣款照常结算，并显示「本班限时榜」名次（同限时 + 同难度 Top10；入榜显示第 n 名，否则「未上榜」）；提前完成 24 单显示「限时挑战，收工。」。回到 Landing 可在「限时榜」查看该局（超时局带「超时」小标）。
7. **回归检查**：选「数字物料 / 实体物料」+ 任一难度（进阶/大师为自主判箱，显示端无推荐规格条码）走几单；实体物料时显示端不渲染任何订单/规格/标签条码，可在 Lobby/工作区打开「打印订单条码页」打印本局订单条码。管理员可进 `/PackSort/Admin` 改计件/扣款/基础订单数并保存；`/PackSort/Print` 可预览/下载三档套卡；`/PackSort/OrderSheet/{sessionId}` 为本局订单条码页。

---

### 15.9 边界、限制与测试口径

- **AI 调度是本地规则引擎**，不调用在线大模型：每局按难度预设 2 / 4 / 5 波事件，顺序为临时新规 → 加急件 → VIP 巡检 → 临时新规 → 加急件，触发单序 2/4/6/7/9（基础仅前两种）；奖励 = 基础奖励 × 强度（×1.00 起，每单零失误 +0.10，巡检开始会重置连胜）；文案是模板 + 订单/标签/时长数据；没有自由生成的自然语言对话。**实体物料模式、物品条码模式同样触发 AI 事件**（实体模式只影响条码呈现，不影响规则；物品条码模式自动通过规格/标签，事件照常）。
- **语音**：使用浏览器原生 Web Speech API（`speechSynthesis`），音色取自系统中文语音；真实发声依赖操作系统/浏览器安装的中文 TTS 与音量设置。自动化测试用 stub 替换 `speechSynthesis` 捕获调用（可验证「何时读、读什么、只读一次、静音不读、跨标签去重」），**无法在无音频设备的 headless 环境下主观验收实际发音**；建议在真实桌面浏览器点击页面后试听。同一浏览器同源的两个标签页（显示端 + 扫码端本机）通过 localStorage 去重只读一次；两台不同设备各自会读一次（想避免双声可静音其中一端）。
- **「仅商品条码」模式**：是「显示端只呈现商品条码（`PSSKU:...`），不呈现订单码、规格码、标签码、数字码卡」；订单信息（名称/图片/数量/数字要求）仍展示。扫码端仍可看到系统推荐与标签信息作为提示；接单后自动通过规格/标签，数字交由扫码端九宫格。手动接单支持输入订单号或 SKU（不区分大小写；不支持中文品名）；`PSORD:` 兼容，`PSSPEC:`/`PSLABEL:`/`PSNUM:` 仍可被接受（供实体物料卡/数字卡），不影响正常商品码流程。`goods` 下订单的 `spec` 字段仍返回（用于提示/统计），但显示端不渲染规格/标签/数字条码。
- **限时**：订单在扫码端加入时生成（Lobby 显示目标单数，orders 为空）；计时从 join 成功开始；服务端无后台定时器，**超时结算为惰性**——任意 `state`/动作/overview 读取时触发并持久化（幂等）；页面关闭后再打开会在下一次请求时按 deadline 结算。倒计时最后 60 秒进入紧迫态；时间到客户端立即禁用操作并刷新状态。**评级/准确率按违规口径**（不是完成率）：超时局可能是「完成 7/24、0 违规、准确率 100%、评级 S」；显示端在超时结算时用「零失误 · 限时收工」等文案解释，完成度以 n/N + 超时徽章单独呈现。超时且完成 0 单不入榜。
- **排行榜**：每局一行（同一账号多次游玩可多次上榜）；`total` 为符合筛选的入榜**成绩行数**，界面「共 N 人上榜」沿用了文案但实际等于行数——演示只有 `admin` 一个账号，所以榜单会出现同一玩家的多条成绩；如需「每玩家只保留最佳一局」可后续在 SQL 端按 Username 分组取最优。榜单按实得净收入降序 → 完成单数降序 → 违规次数升序 → 完成时间升序；同限时 5/10 分钟与难度筛选；超时局按已入账成绩参与；全程需登录。
- **扫码端的数字九宫格**：打开/切换输入格时允许把输入区 `scrollIntoView({block:'nearest'})`；完成订单后的换单/状态刷新保持原滚动位置（关闭弹窗也不主动改位置）；首次进入作业、最后切结算等**视图切换**仍回顶（这是页面切换而非「完成一单自动回顶」，符合用户要求）。若用户在换单瞬间主动滚动页面，下一次状态刷新会以用户新位置为准。
- **页面构建**：`Views/*.cshtml` 编译进 DLL，改视图后必须停服重建并重启（最终 `.build-r4` 于 **2026-12-31 18:05:42** 重建，0 error / 39 个既有警告，已含 Scan/Print/Admin 的全部修改；`wwwroot` 下的 CSS/JS 为静态文件，可独立生效，但本轮也已包含在最终交付中）。
- **素材与 E2E 数据**：文档截图来自各轮真实测试运行，因此截图里可能看到测试期间累积的历史战绩/限时榜（同一 admin 多条成绩）或快速自动化产生的瞬时 toast；少数补拍图在扫码端未连 SignalR 时显示「扫码端离线 · 等待重连」，均为测试环境状态。**交付时数据库已清空**，首次打开 Landing 历史/限时榜为空，玩完一局后自动出现记录；客服/验收若想恢复干净状态，可停止服务后删除 `App_Data/packsort.db*` 重启。
- **其它小项**：digital 模式 OrderSheet 页头静态小标题仍写「实体物料模式」（装饰文案）；商品图联系表的超长 caption 在存档图内重叠；均不影响功能。未接入真实扫码枪/标签打印机（沿用 R3 预留）；手机跨设备访问需绑定局域网地址并建议 HTTPS（默认仅本机 127.0.0.1:5088，推荐用本机双端或同机扫码端）。

---

### 15.10 第四轮交付物与截图索引

- **运行中服务**：`http://127.0.0.1:5088`（Development，PID 44368；`.build-r4\MyPersonalWebsite.dll` 18:05:42 构建；后台任务 `pwsh-dc2fd2fd7f9841c2`）；数据库已清空（0 会话/默认配置）。
- **新增/修改代码**：`PackSort/Controllers/{PackSortController,PackSortApiController}.cs`（`OrderSheet`、PSSKU 白名单、leaderboard 端点等）、`PackSort/Models/{PackSortModels,PackSortCatalog.R4}.cs`、`PackSort/Services/PackSortService.cs`、`Views/PackSort/{Index,Scan,Print,Admin}.cshtml`、`Views/Game/Index.cshtml`、`wwwroot/pack-sort/js/{common,display,scan}.js`、`wwwroot/pack-sort/css/{display,scan,print,admin,ordersheet}.css`、`wwwroot/css/pages.css`、`wwwroot/pack-sort/images/products/*.jpg`（+81）。
- **脚本与 QA 归档**：`scripts/pack-sort/`（`round4_goods.json`、`round4_art_tasks.json`、`gen_round4_catalog.py`、`prepare_round4_images.py`、`e2e-r4-display/`（含 54 张原始剧照）、`e2e-r4-pages/`（含 21 张截图）、`e2e-r4-scan/`（含 21 张截图与结果）、`print-verification.json`、运行中日志 `_r4-server-final.log`）；`docs/pack-sort/qa/r4-backend/`（`_r4-api-test.ps1`、`_r4-api-test.out.txt`、`_r4-api-test.run.log`、`backend-notes.md`、`_r4-api-evidence.json`、`final-server.log`、`_r4-backend-ready.txt` 等）、`r4-pages/`、`r4-display/`、`r4-scan/`；本轮临时文件（`_r4_readme_part*.md`、`_r4_goods_tables.md`、`_lead_clean_shot.mjs`、`_r4_sample_states`、联调日志与旧 `.build-final` 等）已清理或归档，旧 R3 脚本与 QA 保留。
- **第四轮截图**（`docs/pack-sort/screenshots/`，均为真实运行截图）：

| 文件 | 内容 |
|---|---|
| `r4-landing-goods-timed.png` | Landing：基础班 + 仅商品条码 + 限时 5 分钟选中态、扫码端入口、限时榜入口 |
| `r4-landing-clean.png` | 清库后的 Landing 初始态（无历史/无榜单数据、默认基础班不限时数字物料） |
| `r4-lobby-goods-timed.png` | Lobby：24 单/5 分钟/仅商品条码说明、二维码与开工检查 |
| `r4-goods-step1.png` | 仅商品条码模式 Step1：顶栏限时 5 分钟/0-24、24 单队列、商品条码 |
| `r4-goods-step4-numeric.png` | 仅商品条码模式数字确认：显示端只读要求值 + 等待扫码端九宫格、无任何码图 |
| `r4-goods-ai-bulletin.png` | 仅商品条码模式 AI 临时新规事件：AI 面板「语音播报」徽章、事件奖励与标签提示 |
| `r4-goods-sound-muted.png` | 静音态（喇叭关闭的历史事件/无语音）与事件历史 |
| `r4-timed-urgent.png` | 限时剩余 00:07 红色紧迫态 + AI 事件 |
| `r4-timed-finished-normal.png` | 5 分钟限时 24/24 提前完成结算：计件+事件奖励、S 评级、名次 |
| `r4-timed-finished-timeout.png` | 时间到超时结算：7/24、S「零失误 · 限时收工」、未上榜、事件作废 |
| `r4-timed-finished-ranked.png` | 进入 Top10 的结算页：第 1 名名次卡 + Top3 同限时同难度榜 |
| `r4-leaderboard.png` | Landing 限时榜：5 分钟榜、难度/时长筛选、名次/净收入/完成/评分/耗时、超时标 |
| `r4-landing-history-timed.png` | Landing 历史战绩中的限时/超时/物品条码徽章与事件奖励 |
| `r4-admin.png` / `r4-admin-orders-help.png` | 规则配置 R4：16 档分组、R4 补充说明、限时 24/30/36 帮助 |
| `r4-print.png` / `r4-print-master.png` / `r4-print-lightbox.png` | 打印中心 R4 套卡总览、大师班分册、灯箱预览 |
| `r4-ordersheet-physical.png` / `r4-ordersheet-goods-toast.png` | 本局订单条码打印页（实体物料可打印）/ 物品条码模式打开提示 |
| `r4-scan-goods-step1.png` | 扫码端物品条码模式：商品条码接单中、AI 强度/下一事件、推荐与标签提示 |
| `r4-scan-goods-numeric.png` | 扫码端数字九宫格（物品条码模式自动弹出） |
| `r4-scan-goods-voice.png` / `r4-scan-voice-log.png` | 扫码端语音朗读日志/证据（事件标题+消息、seq 去重、静音记录） |
| `r4-scan-timed-hud.png` / `r4-scan-timed-done-finish.png` | 扫码端限时 HUD（剩余 mm:ss）/ 限时 24/24 完成结算（计件+事件奖励） |
| `r4-scan-digital-step1.png` / `r4-scan-digital-labels.png` / `r4-scan-digital-numeric.png` | 扫码端数字物料 R3 回归（接单/标签/九宫格） |
| `r4-scan-physical-step1.png` | 扫码端实体物料 Step1（无商品码徽标/纸质订单条码提示） |
| `r4-scan-goods-finish-untimed.png` / `r4-scan-timedout-finish.png` / `r4-scan-goods-muted.png` | 扫码端 goods 不限时 6/6 结算 / 超时 2-24 结算 / 静音态 |
| `r4-scan-display-1440.png` | 扫码端回归期间同开的显示端快照（goods 运行中） |
| `r4-regress-digital-step1.png` / `r4-regress-physical-step1.png` | R3 数字物料 6 单回归 / 实体物料无条码回归（使用新 108 图鉴商品） |
| `r4-display-*.png`（24 张） | display-r4 另存的 24 张关键截图（含只读数字态 `r4-display-goods-numeric-1440.png`、队列修复、限时流程、移动端），与本表 `r4-goods-*` / `r4-timed-*` 互补 |
| `r4-admin-mobile.png` / `r4-print-mobile.png` | 管理页 / 打印中心 390×844 移动端 |
| `00d-r4-products-a/b/c/d.jpg` | 新增 81 件商品图联系表（20+20+20+21） |

> 滚动位置证据不是独立截图，而是 `scripts/pack-sort/e2e-r4-scan/results/r4-scan-e2e-merged.json → metrics.uOnlyFinal.scrollU` 及 `REPORT.md §4`：U-S1 466→604 后确认/换单/1.5s 均 604；U-S2 604→889 后保持 889；U-S3 607→607；U-S4 607→607；U-S5 切结算回顶 833→0（允许）。截图文件名以 `docs/pack-sort/screenshots/` 实际归档为准；`r4-landing-clean.png` 为最终清库后补拍。

---

### 15.11 需求验收对照（第四轮 m04840）

| 用户要求 | 实现 | 验收证据 |
|---|---|---|
| 增加货品（至少 100 件） | 27 → **108 件**；新增 81 件图/文/尺寸/重量/数量/数字项/标签/目标箱型；基础/进阶/大师货池 36/73/108、限时 24/30/36 单；4 张联系表 | 目录 81 条唯一；108 jpg 存在；`prepare_round4_images.py converted=81 missing=0`；hash 无重复；API 订单数/池断言；真实商品截图 |
| 增加「只显示商品条码、其他码不显示」类似模式 | 新增 `materialMode=goods`（物品条码模式）；显示端订单卡/工作区/队列只出现 `PSSKU:` 商品条码；订单/规格/标签/数字码图与 raw 全清空；扫码端扫商品码自动通过规格+标签，数字弹九宫格；扫码端入口/手动 SKU 兜底 | API T04（250 响应 0 泄漏）；显示端 goods E2E 183/183（`imgs` 仅 PSSKU）；扫码端 goods 全流程/语音/超时/限时完成真实回归；`r4-goods-step1.png`、`r4-scan-goods-*.png` |
| AI 突发事件需要语音朗读 | `common.js PS.voice`：SpeechSynthesis 中文语音，三类 AI 事件（到达/达成/未达成）朗读标题+完整消息；显示端 + 扫码端都触发；扫码端补载 `common.js` 修复静默失效；同浏览器双标签 localStorage 去重；静音/不支持优雅降级；新事件音效配合 | 显示端 goods E2E 语音 stub（事件朗读、静音）；扫码端 T3 独立在线 2×alert+2×bonus 全 spoken；U-V 跨标签 `spoken`/`deduped`/`muted` 断言；`r4-scan-voice-log.png` / `r4-scan-goods-voice.png` |
| 扫码端完成一单后不要自动滑动 | 删除完成回顶；`overflow-anchor:none` 关闭滚动锚定；`restoreUserScroll` 在重绘前记录并恢复 `scrollY`（必要时 min-height 托底，rAF 确认）；视图切换保留合理回顶 | 真实 Chromium 滚到 476/889/991 px：UI 完成、九宫格完成、API 驱动换单后 ±2px（`U-only 最终：U-S1 466→604 后确认/换单/1.5s 均 604；U-S2 604→889 后保持 889；U-S3 API 驱动 607→607；U-S4 607→607；U-S5 切结算回顶 833→0（允许）`）；`r4-scan-timed-hud` 等滚动截图 |
| 增加限时模式（5min/10min） | 三选一时长（不限时/5/10 分钟）；限时目标单 24/30/36；独立计时 Lobby 说明、双端 HUD/紧迫态、归零自动结算、Expired、事件作废、超时文案/评级说明、提前完成「限时挑战，收工。」、再来一班保留选择 | API T05/T06/T07；显示端 timeout 流程（`42 PASS / 0 FAIL`）与 goods 提前完成 183/183；扫码端 T1/T2/T3 全 PASS；`r4-timed-*`、`r4-scan-timed-*` 截图 |
| 设置排行榜 | 限时榜：5/10 分钟 Tab × 全部/基础/进阶/大师；净收入→完成单数→违规次数→完成时间排序；每局一行、超时局入榜（≥1 单）；Top10 + 我的名次；结算页同限时同难度名次/Top3/未上榜；登录可见 | API T09（排序/字段/筛选/边界/匿名）；显示端 Landing 榜单（`r4-leaderboard.png`）与超时/提前完成名次截图；`r4-timed-finished-ranked.png` |
| 旧功能不回退 | 数字/实体物料 R3 流程、自主判箱、10 单队列、打印/管理/订单条码页、AI 三类事件、管理员规则配置 | API T03/T04/T08/T10；显示端 regress `25 PASS / 0 FAIL`；扫码端 D01–D08/P01–P02；pages 71/71 |

---

## 16. 第五轮修复（2026-12-31 晚）：商品码模式点选流程 · 自主判箱出码 · 重新扫码连接

> 用户反馈（原文）：
> - m06130：「有点问题，就是为什么扫码接单之后直接就到数字确认了？」
> - m06138：「重新扫码连接连接的是之前的，请修复」
> - m06298：「有点问题，就是为什么扫码接单之后直接就到数字确认了？（仅修复“仅商品条码”）模式的（只有这个模式有问题！）；还有数字物料模式的时候为什么自助判箱部分点击想要的箱子没有对应的条码？请修复」
>
> 本轮只修这三处，不增删货品、价格、限时、排行榜或 AI 规则；**§15 的 R4 报告是当时的验收历史**，其中「商品码模式扫码自动通过规格+标签」已被本节取代。**最终运行服务、数据库与截图索引见 §16.8 / §16.9。**

### 16.1 根因 / 设计变更一句话

| 反馈 | 原因 | R5 修复 |
|---|---|---|
| 仅商品条码模式扫码接单后直接到数字确认 | R4 把商品码当成「订单+推荐规格+标签」的一次性合成动作（`HandleGoodsSkuScanLocked` 自动连过三关） | **商品码只负责接单**：接单后进入 `awaiting_spec`，玩家在显示端点选箱型；选中后进入 `awaiting_labels`，逐张点击标签；有数字项才到 `awaiting_numeric`（仍由扫码端九宫格输入确认），无数字项直接计件完成 |
| 数字物料自主判箱点击箱型没有对应条码 | 自主判箱阶段从 R3/R4 起只渲染可选箱型文字卡（无推荐条码，也不出条码），没有任何点击交互 | 显示端把箱型卡做成可点选：点击某箱型后，在工作区显示该箱型的**规格条码卡**（`PSSPEC:<code>`，`mw=3&h=160`），扫码端扫码确认；仅选择/换选不提交、不扣款；扫错仍按规格错误扣款 |
| 重新扫码连接连到之前的对局 | ① `initFromUrl()` 在裸 `/PackSort/Scan` 入口也会从 `sessionStorage['packflow.scan.session.v1']` 自动恢复旧会话；② 结算/放弃后未清除保存的旧会话；③ `resetToConnect()` 把旧房间保留在 URL 路径且不清空旧输入 | ① 仅当 URL **同时带房间号与 `k`**（或扫码得到完整连接码）才自动进入；裸入口/半截链接先清 saved 并回到干净连接页；② 只在 `Playing` / `Lobby` 保存会话，`Finished` / `Abandoned`、旧对局链接进入时清除；③ 重新扫码/结束后重置为规范 URL `/PackSort/Scan`，清空状态与输入，再扫新码/新链接即进入新局 |

### 16.2 仅商品条码模式（goods）：新的四步流程

**适用范围**：仅 `materialMode=goods`（三档难度 × 是否限时均适用）。标准数字 / 实体物料流程不变。

| 阶段 | 显示端 | 扫码端 / 服务端 |
|---|---|---|
| ① 接单 `awaiting_order` | 每单只显示一条**商品条码** `PSSKU:<sku>`（队列 / 工位大条码 / 商品图 / 推荐箱型与标签提示；订单码/规格码/标签码/数字码图与 raw 全部不出现） | 扫商品码（或手动输入 SKU / 订单号）→ 只接单：`active.Stage=awaiting_spec`，事件 `order_ok`；**不再直接跳到数字确认** |
| ② 判箱 `awaiting_spec` | 显示端「看物品，选对箱子。」8 / 12 / 16 档箱型卡可点选（`button.spec-opt.is-pickable`，基础班仍高亮推荐并给推荐理由；进阶/大师自主判断）；卡片标明「点击选择箱型 · 无需扫规格条码」；**无规格条码图** | 点击 = 显示端调用 scan action（`PSSPEC:<code>`）；选错：`包装规格错误 · 扣款 −¥(2.00×难度系数)`，停在 `awaiting_spec` 可重选；选对：`包装规格已确认`，进入 `awaiting_labels`。重复扫同一 `PSSKU` 仍幂等返回 `ignored` |
| ③ 贴标 `awaiting_labels` | 显示端「按单核对标签，贴对每一张。」每张所需标签（含 AI 临时新规加贴的额外标签）显示为可点击卡（`role=button`、`data-label-id`）；无条码图；提示「点击确认已贴上『…』」与已贴进度 | 点击一张 = `PSLABEL:<id>`；每张只认一次（重复点/重复扫幂等忽略）；全部贴齐后：若本单有数字项 → `awaiting_numeric`；否则自动计件完成并进入下一单 `awaiting_order` |
| ④ 数字 `awaiting_numeric` | 只读数字清单（要求值、字段名、提示），**没有任何输入框/按钮**（`inputs=0`）；说明「请在扫码端九宫格填写并确认」 | 扫码端自动弹出九宫格；填满后「确认数字」→ `PSNUM` 提交；数字正确 → 计件完成进入下一单；错误 → 数字确认错误扣款并保留输入；扫码端仍可扫 `PSSPEC:/PSLABEL:/PSNUM:` 实体卡（若玩家使用） |

- **数字仍只在扫码端输入**：显示端只展示期望值（只读）；`numeric` 动作仍只接受扫码端密钥。
- `PSSKU` 仍是商品条码白名单值；商品码只做接单，`PSSPEC` / `PSLABEL` / `PSNUM` 在扫码端/API 路径继续可用且校验有效（不破坏实体卡、数字卡兼容）。
- 服务端状态机：`HandleGoodsSkuScanLocked` 只负责 `awaiting_order → awaiting_spec`；重复 `PSSKU` 在后续阶段返回 `ignored`「本单商品码已扫描，请按显示端提示完成判箱与贴标」。`HandleScanLocked` 的 `PSSPEC` / `PSLABEL` / `PSNUM` 分支按 `isGoods` 给出专用中文提示并沿用同一套校验 / 扣款 / 计件 / 事件逻辑。`SanitizeActionForGoods` 仍在接单前清除 `barcode / requiredSpecBarcode / labelDefs.rawCode / numericFields.value`；`state.goodsBarcode` 仍只暴露当前 active 单的 `PSSKU:`。
- 关联 UI 更新：工作区阶段提示、右侧 QUICK GUIDE（基础：系统推荐·点击确认；自主判箱：点选箱型再扫码确认）、订单卡阶段徽标（待选箱型/待贴标/待数字确认）、Lobby 的 goods 说明改为「扫商品码接单后，请在显示端依次选箱型、逐张点标签；数字在扫码端九宫格确认」；扫码端订单摘要提示「在显示端点选箱型/标签，数字仍在扫码端九宫格」。

### 16.3 数字物料自主判箱（advanced / master）：点箱型 → 规格条码 → 扫码确认

- **触发条件**：`difficulty ∈ {advanced, master}` 且 `materialMode=digital` 且当前 `awaiting_spec`。基础班数字物料仍保持原样（直接显示规格条码卡，可直接扫）；实体物料仍完全不出现任何条码图（用打印规格卡）。
- 显示端 `stageSpecAutoHtml`：
  - 所有箱型卡改为可点击 `button.judge-opt.is-pickable`（含 `data-spec`，12 / 16 档；原有颜色处理保留）；提示「先点击你判断的箱型，再扫描出现的规格条码」。
  - **点击 = 纯本地选择**：只更新 `judgePicked`、`.is-picked` 与 `#judgePick` 条码卡；**不调用 API、不扣款、不推进阶段**；提示「选定后可继续换箱型；扫码确认前不会扣款，也不会视为提交。」
  - `#judgePick` 内 `.judge-barcode-card`：大字「已选 L · 大号」+ 英文名 +「请用扫码端扫描此条码确认箱型（或在扫码端手动输入对应规格码）」+ 条码图 `/PackSort/Barcode?text=PSSPEC%3A<code>&mw=3&h=160`；DOM 中仍**无** `PSSPEC:` 明文（img src 为 URL 编码）。再点其它箱型，条码与文字即时切换。
  - 扫码端扫出 `PSSPEC:<code>` 并回传（或玩家在扫码端手动输入）→ 服务端按既有规则校验：正确 → `awaiting_labels`，`#judgePick` 随阶段消失；错误 → `包装规格错误` 扣款并停在 `awaiting_spec`，原选择保留可重选。空选直接扫旧条码/文字等边缘仍按服务端校验。
  - 键盘：`.judge-opt` 为原生 `button`，支持 Enter / Space；`aria-pressed` 标明选中；颜色不单独承载含义（`.is-picked` 同时加粗描边与「已选」条码卡）。
- 实现位置：`display.js` 的 `stageSpecAutoHtml` / `stageSpecHtml` / `bindEvents` 的 `#workspace` 委托点击；新增 CSS 仅限 `.spec-opt.is-pickable`、`.judge-opt.is-pickable/.is-picked`、`.judge-barcode-card`、`.judge-pick` 等，不改变实体/基础数字样式。`getJudgeSpec` 仍由 `ocrSeed` / 商品目标箱型推导（页面上不展示该算法）。

### 16.4 重新扫码连接（扫码端旧局恢复修复）

- **根因**：`scan.js initFromUrl()` 在 URL 既无完整 `room+key` 时回退 `restoreSession()`（sessionStorage）；该保存从未在结算/放弃时清理。`resetToConnect()` 只清 state 但 `history.replaceState` 保留了旧 `/PackSort/Scan/{OLDROOM}` 路径，且未清空 `linkInput/roomInput/keyInput`，旧房间/密钥留在内存与表单。结果：完成后点「重新扫码连接」或再次打开 `/PackSort/Scan` 时自动进入旧局（旧局进行中就是连到之前的，旧局结束则显示旧结算）。
- **修复（`wwwroot/pack-sort/js/scan.js`）**：
  1. `initFromUrl()`：只有 `roomCode && key` 同时存在才自动 `joinTarget(...,'url')`；缺任一则提示不完整；**无参数入口不再 restore**，清 `savedSession` 后进入连接页（`switchTab('link')`）。
  2. `saveSession()` 只在 `state.status === 'Playing' || 'Lobby'` 时写入；重连/扫码/新链接一律覆盖 saved 为新会话；`joinTarget` 成功但状态为 Finished/Abandoned 时不保存。
  3. 进入 `Finished` / `Abandoned` 时 `clearSavedSession()`；`resetToConnect()` 额外清 `S.roomCode/S.key/S.sessionId`、清空 `linkInput/roomInput/keyInput`、重置连接相机与临时状态，并 `history.replaceState` 为规范 URL `/PackSort/Scan`；`resetViews()` 同步清理重连重扫提示与遮罩；结束页/放弃页的「重新扫码连接」「重新扫码」与反馈条按钮统一走该路径。
  4. **进行中的刷新仍可重连**：对局中 URL 一直是 `/PackSort/Scan/<ROOM>?k=<KEY>`，刷新即完整参数自动重连原局；旧对局链接被重新打开只展示旧结算且不写入 saved；新局/新链接/新二维码总能正常接管并保存。
- 结果：完成或放弃后 →「重新扫码连接」→ 干净连接页（路径 `/PackSort/Scan`、表单全空、无 saved）→ 扫新连接码 / 粘贴新链接 / 输入新房间+密钥 → 进入新局；裸入口/刷新不再回旧局。

### 16.5 验证记录（真实服务 `http://127.0.0.1:5088`，R5 构建）

| 验证 | 方式 | 结果 |
|---|---|---|
| R5 后端 API（`_r5_lead_test.ps1`，真实登录+CSRF） | 三组状态机：goods 点击流、数字物料判箱流、数字物料完整回归 | **20 / 20 PASS**（0 FAIL）；脚本与输出归档 `docs/pack-sort/qa/r5-fixes/` |
| R5 显示端真实浏览器（`_r5_ui_test.mjs`，Chromium 1440×900） | T1 goods 基础：接单→点箱型（错/对）→逐张点标签→完成；T2 进阶数字：点错/点对箱型→条码切换→扫码进贴标 | **11 / 11 PASS**（0 FAIL）；脚本/输出/结果 JSON 归档 `qa/r5-fixes/` |
| 只读数字确认（`_r5_numeric_test.mjs`） | goods 基础带数字单：点 XL→逐张标签→`awaiting_numeric` 只读；扫码端 key 提交 `{qty:'1',box:'9'}` | **3 / 3 PASS**；显示端 `inputs=0`、无 raw；提交后完成并到下一单 |
| 重新扫码连接（`_r5_reconnect_test.mjs`，390×844） | C1–C7：进行中保存/刷新重连、改 deadline 超时结算、重置后干净连接页与规范 URL、裸入口不恢复、粘贴新链接进新局、旧 Finished 链接不重存 | **7 / 7 PASS**（0 FAIL）；截图 `r5-reconnect-connect.png`、`r5-reconnect-new-session.png` |
| 数字物料未回退 smoke（`_r5_regress_smoke.mjs`） | basic digital 首单：PSORD → awaiting_spec → PSSPEC:XXL → awaiting_labels → 两张 PSLABEL → 完成进入下一单 | **PASS**；日志 `digital-regression-smoke.out.txt` |

- **R5 后端 API 关键实测**（详见 `qa/r5-fixes/_r5_lead_test.out.txt`）：goods 基础 6 单完整通关（S，计件 39.70 + 事件 3.95 − 扣款 2.00 = 净 41.65；含错箱型 XS 扣 2.00、随后正确箱型继续）；goods 基础首单扫 `PSSKU:table` 后 `stage=awaiting_spec`（不是数字确认），记录 8 张可选箱型、`barcode`/`requiredSpecBarcode`/`labelDefs.rawCode` 为空；进 `awaiting_labels` 后逐张 `PSLABEL` 生效；带数字单（`PS-88PN-01`，2 字段）读 `numericFields` 正常，扫码端九宫格 `numeric` 提交成功；数字物料 12 档可选箱型、`spec=""`、无 `requiredSpecBarcode`；`PSSPEC` 成功→`awaiting_labels`，完整 8 单通关（S，净 69.05）。
- **验证口径说明**：R5 期间未重跑 R4 的 3,252 项全量套件（当时 R4 报告已归档，见 §15.8）；已复跑：数字物料基础回归、goods 新流程真实浏览器/API 全链路、只读数字、重连。基础/进阶/大师的物料、打印、Admin 未改动；R4 报告作为历史证据保留。R5 修改的 `PackSortService.cs` 为既有状态机内调整，构建 0 error（39 条为既有 EF1002 等 warning）。

### 16.6 R5 截图索引（13 张，`docs/pack-sort/screenshots/`）

| 文件 | 内容 |
|---|---|
| `r5-goods-01-awaiting-order.png` | 仅商品条码模式 · 接单页（每单仅商品条码） |
| `r5-goods-02-choose-carton.png` | 扫商品码后进入「看物品，选对箱子」：8 档箱型可点击，无规格条码 |
| `r5-goods-03-wrong-carton.png` | 点错箱型：红色扣款提示、仍停在选箱型；左卡记已扣 ¥2.00（队列见扣款标记） |
| `r5-goods-04-labels.png` | 选对后进入「按单核对标签」：逐张点击标签卡、无条码、已贴进度 |
| `r5-goods-05-label-clicked.png` | 已贴第一张标签后的状态 |
| `r5-goods-06-numeric-readonly.png` | 三张标签贴完 → `awaiting_numeric` 只读数字面板（工位无输入框/按钮，等待扫码端九宫格） |
| `r5-goods-07-next-order.png` | 扫码端九宫格确认后 → 本单完成、自动进入下一单 awaiting_order |
| `r5-auto-01-before-pick.png` | 进阶数字物料自主判箱：12 档箱型卡可点选，无条码、无推荐 |
| `r5-auto-02-picked-wrong.png` | 点击某箱型后出现「已选 XS · 迷你号」规格条码卡（尚未提交、不扣款） |
| `r5-auto-03-picked-correct.png` | 切换所选箱型 → 条码同步切换为「已选 L · 大号」 |
| `r5-auto-04-labels.png` | 扫码端扫描该规格条码确认后进入贴标阶段（条码卡消失） |
| `r5-reconnect-connect.png` | 点击重新扫码连接后的干净扫码端连接页（规范 URL `/PackSort/Scan`、输入为空） |
| `r5-reconnect-new-session.png` | 扫码/粘贴新局链接后进入新对局（不是旧局） |

### 16.7 QA 与临时文件

- R5 归档目录：`docs/pack-sort/qa/r5-fixes/`（15 个文件）：`_r5_lead_test.ps1` / `_r5_lead_test.out.txt`、`_r5_ui_test.mjs` / `.out.txt` / `.result.json`、`_r5_reconnect_test.mjs` / `.out.txt` / `.result.json`、`_r5_numeric_test.mjs` / `.out.txt` / `.result.json`、`digital-regression-smoke.out.txt`、`server-build.log`、`server-r5-run.log`、`final-clean-check.out.txt`。
- R5 回归脚本与复现脚本（`_r5_*`、`_repro-*`、`_final_check*` 等）已从 `scripts/pack-sort/` 清除；R4 的 `e2e-r4-*`、`_r4-server-final.log` 与 R4 QA 保留为历史证据。
- R4 遗留注意：R4 的 `r4-goods-*` / `r4-scan-goods-*` 截图和 R4 显示端/扫码端/后端报告描述的是 R4 行为（商品码自动通过规格+标签），R5 起以本节的截图与测试为准。

### 16.8 最终运行状态（2026-12-31 19:31）

- **服务**：`http://127.0.0.1:5088`（DSH 个人站），运行 `.build-r4/MyPersonalWebsite.dll --urls http://127.0.0.1:5088`，`ASPNETCORE_ENVIRONMENT=Development`；后台任务 `pwsh-2443d16411764eaf`，PID `44384`；日志 `scripts/pack-sort/_server-final.log`（无异常）。
- **账号**：`admin / admin123456`（或 `/Auth/Login?demo=admin&returnUrl=/PackSort`）；管理员入口 `/PackSort/Admin`。
- **数据库**：`App_Data/packsort.db` 已清空 → `PackSortSessions=0`、`PackSortSettings=1`（16 档计件/5 项扣款/6 单默认），overview `rounds=0 / net=0 / active=''`；未登录访问 `/PackSort` 302 到登录页；首次从 `/PackSort` 或 `/Game` 进入即可。
- **当前构建**：`.build-r4`（R5 源码，19:09 构建，0 error / 39 条既有 warning）；R4 旧构建目录已不在。曾用于验证的临时对局（API 20 项测试、UI、重连、数字物料 smoke）全部清除。
- **入口**：显示端 `/PackSort`（或 `/Game` 入口卡）；扫码端 `/PackSort/Scan`（顶栏「扫码端入口」/ 首页「扫码端入口」/ 管理页）/ 每局连接二维码或链接；打印 `/PackSort/Print`；管理 `/PackSort/Admin`；订单条码页 `/PackSort/OrderSheet/{sessionId}`（实体物料）。

### 16.9 本轮反馈验收对照

| 用户反馈（m06130 / m06138 / m06298） | R5 结果 | 证据 |
|---|---|---|
| 仅商品条码模式：扫码接单后不要直接跳到数字确认，只有该模式有问题 | 仅 goods：扫商品码只接单 → 显示端点选箱型（错箱型扣款）→ 逐张点击标签 → 有数字项才到扫码端九宫格只读等待；无数字直接完成。数字/实体物料原流程不变 | API 20/20 + 浏览器 UI 11/11 + 只读数字 3/3；`r5-goods-01..07`；`_r5_lead_test.out.txt` / `_r5_ui_test.out.txt` |
| 数字物料自主判箱：点击想要的箱子没有对应条码 | 点击任意箱型 → 显示该箱型的规格条码（换选即换码）；仅本地选择不提交不扣款；扫码确认后进入贴标；扫错照常扣款 | API 20/20 + UI T2 全 PASS；`r5-auto-01..04` |
| 重新扫码连接连到之前的 | 裸入口不再恢复旧局；结束后清理 saved；重连/重置回 `/PackSort/Scan` 干净连接页；新码/新链接进入新局；进行中刷新仍可重连同一局 | 重连 C1–C7 7/7 PASS；`r5-reconnect-connect.png` / `r5-reconnect-new-session.png`；`_r5_reconnect_test.out.txt` |
