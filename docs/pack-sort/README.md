# AURORA PACKFLOW · 智能包装分拣模拟

> DSH「智能包装分拣模拟」玩法 · 第二轮交付说明与验收记录
> 更新：2026-12-27 13:58（最终验收）· 工作区：`C:\Users\CSH\Desktop\1`
>
> 本轮在完整双端玩法之上新增：**三档难度（基础 / 进阶 / 大师）**、**按难度递增的箱型·标签·商品·打印物料**、**扫码端弹出式数字九宫格**（显示端数字阶段改为只读），并修复了难度持久化与配置校验问题。

在 DSH 站点中新增的模拟包装员 / 分拣员扫码互动玩法：**显示端（控制端）+ 扫码端 + 实体打印物料** 三端协同，完成「选难度 → 自动接单 → 扫码接单 → 判箱 → 扫标签 → 扫码端九宫格确认数字 → 计件 / 扣款 → 班次结算」的完整班次。

---

## 1. 入口

| 入口 | 地址 | 说明 |
| --- | --- | --- |
| 游戏主界面（显示端） | `http://127.0.0.1:5088/PackSort` | 需登录；选难度后开局 |
| 游戏目录入口 | `http://127.0.0.1:5088/Game` | 通栏特选卡「AURORA PACKFLOW · 智能包装分拣模拟」 |
| 首页入口 | `http://127.0.0.1:5088/` | 「游戏星港」门户已更新，链接 `/Game` |
| 扫码端 | `/PackSort/Scan/{房间码}?k={设备密钥}` | 打开该链接或扫显示端二维码；无需登录；也可扫「本机双端演练」抽屉 |
| 物料打印中心 | `/PackSort/Print` | 需登录；三套难度物料包（基础 L1 / 进阶 L2 / 大师 L3）、速查、费率 |
| 规则配置（管理员） | `/PackSort/Admin` | 仅管理员；10 档计件价、5 项扣款、每局订单数（4–8）、难度说明与速算 |

> 登录沿用站点现有账号体系 `/Auth/Login`。管理员账号可进规则配置；普通账号访问 `/PackSort/Admin` 会被送回 `/PackSort`。
> 本地演示账号：管理员 `admin` / `admin123456`；普通玩家 `demo` / `demo123456`（用于体验三档解锁链路）。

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
