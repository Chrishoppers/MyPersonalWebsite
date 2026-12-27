# AURORA PACKFLOW · 第三轮页面改造 — 交付与验收报告（pages-builder）

- **任务**：task-14（pages-builder）— Print 三档套卡 + Admin 16 档计件 + 订单条码打印页 OrderSheet
- **最终验证时间**：2026-12-27 15:10–15:11（Asia/Shanghai），真实 5088 服务（lead 14:41 构建 `.build-check-r3b`，含 OrderSheet）
- **测试账号**：`admin`（`admin / admin123456`）；未占用 `demo`
- **真实对局**：E2E 自行创建 physical 局 `055d818db736453e8c0a60dc32f2baad`（basic，6 单，房间 `TH4X3U`，scanner 已 join，Playing）与候场局 `4d4f3db6e47a425a8966844d5122659e`（basic，房间 `MK3QVG`，Lobby → scanner join → 自动刷新为 Playing，6 单）；两局均已 abandon（`Abandoned`），**无 Playing/Lobby 残留**
- **最终 E2E 结果**：**99 / 99 PASS**（`EXIT=0`，约 2 分钟，含真实保存 → 校验 → 重置 → 对局 → 清理全链路）
- **证据**：`scripts/pack-sort/e2e-r3-pages/e2e-r3-pages-full.log`、`e2e-r3-pages.mjs`、`ordersheet-readonly-probe.mjs`；截图 30 张在 `%TEMP%\r3_*.png`
- **测试后环境**：settings 已回默认；`updatedBy=admin`；`activeSessionId=a320897dcb8144459dd59e0a29bc6150` 为 scan-builder/display-builder 的旧局（`Finished`，`digital`），本任务未创建、未 abandon、未修改它

---

## 1. 交付文件

| 文件 | 规模 | 说明 |
|---|---|---|
| `Views/PackSort/Print.cshtml` | 1233 行 | 重写为三档套卡（L1 基础 / L2 进阶 / L3 大师）、16 档费率、订单 6/8/10、难度系数、实体物料说明卡 |
| `Views/PackSort/Admin.cshtml` | 812 行 | 16 档计件（按难度分 3 组）、5 项扣款、基础班每局订单数、10 档速算（5×2）、难度与扣款系数面板、总览 16 行 |
| `Views/PackSort/OrderSheet.cshtml`（新增） | 266 行 | 本局订单条码打印页；A4 每页 2 卡；候场 / 进行中 / 已结束 / 已失效 / 数字物料备份提示 |
| `wwwroot/pack-sort/css/print.css` | 1778 行 | 保留 R2 全部样式；末尾新增第 19 节（三档 tabs、拼版预览、16 档费率分组、系数卡、实体物料卡、320/打印适配） |
| `wwwroot/pack-sort/css/admin.css` | 918 行 | 末尾新增第 15 节（R3：三组计件、5×2 速算按钮、10 档总览、难度系数面板、移动端） |
| `wwwroot/pack-sort/css/ordersheet.css`（新增） | 414 行 | 订单条码页专属：深墨蓝控制台头 + 暖纸订单卡 + A4 `@page` 打印排版 |
| `wwwroot/pack-sort/js/print.js` | 864 行 | 重写为 v5.0：三档切换/持久化、分页灯箱、合集连续翻页、16 档费率与 6/8/10 联动、系数卡、实体物料卡联动、打印按钮、提示条 |
| `wwwroot/pack-sort/js/admin.js` | 1285 行 | 16 档映射与校验、22 字段 payload、10 档速算 × 三档系数、难度面板、保存/重置/放弃/Ctrl+S/未保存提示 |
| `wwwroot/pack-sort/js/ordersheet.js`（新增） | 127 行 | 打印按钮、候场 4s 轮询自动刷新（最多 45 次 ≈ 3 分钟）、刷新按钮、toast |
| `scripts/pack-sort/e2e-r3-pages/` | — | 归档：`e2e-r3-pages.mjs`（全量 E2E）、`e2e-r3-pages-full.log`（99/99 日志）、`ordersheet-readonly-probe.mjs`（只读探针） |

未修改后端 C#、Index/display/scan、其他 builder 文件；未 build / 重启服务。`node --check` 对 `print.js`、`admin.js`、`ordersheet.js`、E2E 脚本均通过（exit 0）。第三轮产品逻辑修改仅一处：`admin.js` 速算基础班系数显示 `×1` → `×1.0`（统一为 `×1.0 / ×1.25 / ×1.5`）。

---

## 2. 真实 5088 最终结果

```
================ SUMMARY: 99/99 PASS ================
```

| 测试段 | PASS 数 | 覆盖 |
|---|---:|---|
| A. ADMIN · 16 档 | 33 | 加载回填、默认值、校验、放弃、保存、服务端 400、重置、速算三档、总览/难度面板 |
| A2. ADMIN · 移动端 | 4 | 390 速算 MEGA × 大师班、操作后无溢出、360 无溢出 |
| B. PRINT · 三档物料包 | 39 | tabs、三档卡片/预览/徽标/PDF 链接/配套、灯箱、合集连续翻页、16 档费率、5 扣款、系数、实体物料卡、资源 200 |
| B2. PRINT · 移动端 | 6 | 390 三档切换、费率区无溢出、灯箱、360、320 |
| B3. PRINT · 打印输出 | 5 | 打印态隐藏/保留、单列全宽、从顶部开始、真实 PDF 5 页 |
| C. ORDERSHEET · 订单条码页 | 10 | 真实 physical Playing 局渲染、条码加载、无 raw、无答案泄漏、390、打印态、PDF、Lobby、自动刷新 |
| D. 清理与默认值确认 | 2 | 自有对局全部非 Playing/Lobby、最终规则默认 |
| **合计** | **99** | |

说明：E2E 全程通过真实浏览器（Edge headless + CDP）操作 5088 页面与同源 API，无 mock。调试过程中曾出现若干测试侧断言口径不一致（最低 65/88；`ps_r3_e2e_ui3.log` 为 88/88），逐条核对为断言问题并修正，同时补齐 OrderSheet / Lobby 对局段后，最终全量运行 **99/99**。产品代码在第二轮结束后的回归中另发现并修复过 `orders-num` 渐隐文字失效、长箱型徽标（CRATE/MEGA…）溢出、移动端 Print 顶栏挤压、打印票头品牌换行等（见 §7.3）。第三轮新增代码没有遗留失败项。

### 2.1 保存 → 校验 → 重置证据（同一次 E2E）

| 步骤 | 观察结果 |
|---|---|
| 初始加载 | 16 档回填默认 `4.00,5.00,4.80,5.20,6.00,7.50,9.00,12.00,4.50,5.50,11.00,16.00,14.00,13.00,10.00,15.00`；扣款 `1.00,2.00,1.50,2.00,1.00`；orders=6；非脏、保存禁用 |
| 修改 | PADDED→4.90、BAG→5.25、orders→7：`side-tag is-dirty`、`有未保存的更改`、保存按钮可用；总览平均联动 ¥8.91→¥8.96；速算/总览联动 |
| 必填校验 | 清空 BAG → 行内「请填写『BAG 软包』的计件单价」 |
| 小数校验 | PADDED 4.999 → 行内「最多保留两位小数（如 6.50）」 |
| 范围校验 | COOL 1000 → 行内「金额需在 ¥0.00 – ¥999.00 之间」 |
| 校验拦截 | 校验失败不提交，服务端仍为默认值；toast「有 3 项内容需要修正…」 |
| 放弃更改 | 恢复 BAG 4.50 / PADDED 4.80 / COOL 11.00，清脏、保存禁用 |
| 保存成功 | `POST /PackSort/api/settings` 带齐 **22 字段**（16 计件 + 5 扣款 + ordersPerRound）→ 200；overview 落库 PADDED 4.90 / BAG 5.25 / orders 7 / `updatedBy=admin`；清脏、更新时间/人刷新、toast 成功、状态「已同步」 |
| 缺字段 400 | 直接 POST 省略 `pieceRateLUX` → 400「缺少LUX 贵重品保险箱计件价格（LUX 贵重品保险箱计件价格为必填项，请刷新页面后重试）」 |
| 范围 400 | 直接 POST `ordersPerRound=9` → 400「每局订单数必须在 4–8 之间」 |
| 重载回填 | Admin 重载后 BAG 5.25 / PADDED 4.90 / orders 7，非脏，`updatedBy=admin`，平均 ¥8.96 |
| Print 即时生效 | 重载 `/PackSort/Print`：费率区 BAG ¥5.25、PADDED ¥4.90（22 个 `data-rate` 节点、16 个 `.rate-row`） |
| 重置确认 | 自定义弹窗打开，说明「这会把 16 项计件单价、5 项违规扣款基础金额与基础班每局订单数全部恢复为系统默认标准，并立即保存、对下一局生效。」 |
| 重置成功 | `POST /PackSort/api/settings/reset` → 200；16 档 + 5 扣款 + orders 6 全回默认，`updatedBy=admin`，toast 恢复默认提示；平均 ¥8.91 |
| 最终确认 | 最终 overview：默认 true、updatedBy=admin、active=`a320897d…`（他人旧局，Finished） |

### 2.2 最终环境核对（测试结束后直接查询 overview）

```
active=a320897dcb8144459dd59e0a29bc6150  status=Finished  mat=digital
by=admin  isAdmin=True
PADDED=4.8 TUBE=5.2 BAG=4.5 DOC=5.5 COOL=11.0 MEGA=16.0 CRATE=14.0 HAZ=13.0 GIFT=10.0 LUX=15.0
XS=4.0 S=5.0 M=6.0 L=7.5 XL=9.0 XXL=12.0
penalty=1.0/2.0/1.5/2.0/1.0  orders=6  updatedBy=admin  updatedAtUtc=2026-12-27T07:10:46.066483Z
自有测试局：055d818d… → Abandoned；4d4f3db6… → Abandoned
```

---

## 3. Admin · 16 档计件 + 难度规则

- **16 档按难度分组**（不是按新增顺序）：
  - 基础班 8 档：`XS, S, PADDED, TUBE, M, L, XL, XXL`
  - 进阶班新增 4 档：`BAG, DOC, COOL, MEGA`
  - 大师班新增 4 档：`CRATE, HAZ, GIFT, LUX`
- 默认值以 `PackSortModels.cs` 为唯一准：PADDED 4.80 / TUBE 5.20 / COOL 11.00 / HAZ 13.00 / GIFT 10.00 / LUX 15.00；其余 10 档沿用 XS 4 / S 5 / M 6 / L 7.5 / XL 9 / XXL 12 / BAG 4.5 / DOC 5.5 / CRATE 14 / MEGA 16。
- 输入 `id="pieceRate<CODE>"`（如 `pieceRatePADDED`、`pieceRateLUX`），`name` 同名；step 0.01、min 0、max 999；行内错误 + `aria-invalid` + toast。
- **payload = 22 字段**：`pieceRateXS, pieceRateS, pieceRateM, pieceRateL, pieceRateXL, pieceRateXXL, pieceRateBAG, pieceRateDOC, pieceRateCRATE, pieceRateMEGA, pieceRatePADDED, pieceRateTUBE, pieceRateCOOL, pieceRateHAZ, pieceRateGIFT, pieceRateLUX, penaltyWrongCode, penaltyWrongSpec, penaltyWrongLabel, penaltyWrongOrder, penaltyWrongQty, ordersPerRound`（数值型 JSON；camelCase）。
- **保存/重置/放弃/Ctrl+S/beforeunload/校验** 全部保留并实测；reset 用服务端返回 settings 回填；总览/费率/系数面板均随输入实时联动。
- **总览**：16 行、按基础/进阶/大师分段、每行「单价 × 一局满额」；16 档等权平均 ¥8.91；「每局订单数（三档）」6 / 8 / 10 单；「最高单次扣款（基础）」−¥2.00；「五项扣款合计（基础）」¥7.50；一局满额按基础班订单数计算并注明。
- **速算（10 档按钮 5×2）**：`XS S M L XL / XXL BAG DOC CRATE MEGA` + 三档难度按钮（基础/进阶/大师）；订单数按该班订单数（基础班设定值、+2、+4）；计件价不变，扣款 = 基础扣款 × 难度系数，四舍五入两位。实测：
  - BAG × 基础班（7 单）：5.25 × 7 = **¥36.75**；扣款 ¥2.00；净额 **¥34.75**
  - BAG × 进阶班（9 单）：5.25 × 9 = **¥47.25**；扣款 ¥2.00 × 1.25 = ¥2.50；净额 **¥44.75**
  - LUX × 大师班（11 单）：15.00 × 11 = **¥165.00**；扣款 ¥3.00；净额 **¥162.00**
  - 默认规则 6 单，MEGA × 大师班（10 单）：16.00 × 10 = **¥160.00** − **¥3.00** = **¥157.00**（移动端实测）
  - 基础班系数显示统一为 **×1.0**（`admin.js` 中 `coefText` 处理；`×1.25`、`×1.5` 原样）
- **难度与扣款系数面板**：三卡（基础 ×1.0 / 进阶 ×1.25 / 大师 ×1.5），展示每局订单 6/8/10、数字字段最多 2/3/4 项、物料规模 8 箱型·10 标签·10 数字共 28 码 / 12·16·10 共 38 码 / 16·24·10 共 50 码、以当前「扫错规格」基础扣款 ¥2.00 为例的实际扣款 ¥2.00 / ¥2.50 / ¥3.00；注明「计件价三班一致；管理员可预览全部难度；普通账号完成上一难度任意一局解锁下一难度」；备注一局满额/速算按基础班 +2/+4 规则。
- **文案统一**：hero「16 档箱型」、费率卡「16 档箱型」、页脚「规则配置 v4 · 16 档箱型」、速算副题「16 档等权平均」、重置弹窗「16 项计件单价…」；无「10 档/六种/6 档」旧文案。
- **响应式**：1440 双栏（表单左 / 状态·总览·速算右，sticky 保存栏），390 单列 + 底部 sticky 保存栏 + 5×2 速算按钮 + 难度卡纵向堆叠；390（速算操作后）、360 均无横向溢出（iw=sw=bw）。

---

## 4. Print · 三档套卡

### 4.1 内容与目录（按 print-assets 最终产物与 catalog 对齐）

| 档位 | 规格 | 标签 | 数字卡 | 条码 | 每局订单 | 数字字段最多 | 扣款系数 | 单册/合集页数 |
|---|---|---|---:|---:|---:|---:|---:|---|
| L1 基础班 FOUNDATION（入门带教 · 推荐箱型） | 8：XS,S,PADDED,TUBE,M,L,XL,XXL | 10：ELEC,FRAGILE,FLAMMABLE,BATTERY,LIQUID,VALUABLE,HEAVY,ORIENT,SUN,GIFT | 10（0–9） | **28 码** | 6 | 2 项 | ×1.0 | 规格 1 / 标签 2 / 数字 1 / 合集 **4 页** |
| L2 进阶班 ADVANCED（自主判箱 · 更多物料） | 12：基础 8 + BAG,DOC,COOL,MEGA | 16：基础 10 + COLD,DRY,NOSTACK,PRIORITY,STATIC,FOOD | 10 | **38 码** | 8 | 3 项 | ×1.25 | 规格 2 / 标签 2 / 数字 1 / 合集 **5 页** |
| L3 大师班 MASTER（盲判多码 · 突发连环） | 16：进阶 12 + CRATE,HAZ,GIFT,LUX | 24：进阶 16 + SIGN,SECURITY,SHOCK,INSURE,PERISH,RETURN,IDCHECK,HAZMAT | 10 | **50 码** | 10 | 4 项 | ×1.5 | 规格 2 / 标签 3 / 数字 1 / 合集 **6 页** |

- 每档 4 个 PDF（3 分册 + 合集）：`packaging-specs.pdf / labels.pdf / numeric-cards.pdf / all-in-one.pdf`；`advanced-*.pdf`；`master-*.pdf`（共 12 个，全部 200 且 >5KB）。
- 预览：`preview-{basic,advanced,master}-{specs,labels,numeric}.png` 为整包拼版（自然尺寸 1320×1867 / 1320×3790 / 1320×5713，`aspect-ratio:auto` 不裁切）；`preview-{kit}-{kind}-p{1..n}.png` 为逐页图（共 15 张，全部 200 且 >5KB）；灯箱用逐页图。
- 页内名称/尺寸/限重/材质/标签配色与 `PackSortModels` 及 print-assets 最终 PDF 一致（如 PADDED 气泡信封 34×26×8cm 1.0kg、TUBE 圆筒箱 65×14×14cm 1.2kg、COOL 冷链保温箱 50×40×40cm 12kg、HAZ 危品专用箱 45×35×30cm 10kg、GIFT 礼品礼盒 38×28×18cm 5kg、LUX 贵重品保险箱 45×35×25cm 8kg）。
- 无 raw 明文（`PSSPEC:` / `PSLABEL:` / `PSNUM:` / `PSORD:` 均不出现于可见文本、alt、title、注释）；无旧「24 枚条码 / 三种难度 / 四张 PDF / 3 页合集 / 6 规格 / 8 种标签 / 6 档」矛盾文案。

### 4.2 交互与实测（39 PASS）

- **三档切换**：`#kitSwitcher` 内 3 个 tab（basic/advanced/master），点击或 ← → 键切换；`#kitPanelBasic / #kitPanelAdvanced / #kitPanelMaster` 仅当前档可见；选择写入 `sessionStorage`；`#kitHint` 提示键盘/滑动；移动端横向滑动自动把当前 tab 滚入视口。
- 切换后联动：hero 统计（16 种规格 / 24 种标签 / 28·38·50 码 / 合集页数）、hero 主按钮「下载本班合集（4/5/6 页）」href→对应 `all-in-one.pdf`、`#printOnlyNote`、ribbon 文案、当前档「打印提示」（规格/标签/数字各几页、是否建议不干胶）、灯箱图集与 PDF 链接。
- 每档：3 张预览图（1320 宽，自然高度分别为 basic `1867/3790/1867`、advanced `3790/3790/1867`、master `3790/5713/1867`）；页数徽标仅多页预览显示（basic `2 页拼版`；advanced `2 页拼版 ×2`；master `2 页拼版 + 3 页拼版`）；每档 `kit-file` 标签 4 个文件名 + 4 个打开链接 + 4 个下载链接（`target="_blank" rel="noopener"`，下载带 `download`）。
- 灯箱：大师班标签 `01 / 03 页 · 运输标签贴纸`（3 圆点、master-labels-p1、PDF master-labels.pdf）；大师班合集 `01 / 06`（6 圆点、specs-p1、PDF master-all-in-one.pdf），键盘/按钮翻页到第 4 页为 `04 / 06 页 · 运输标签贴纸 · 第 2 / 3 页`（preview-master-labels-p2.png）；关闭/Esc/焦点回归；390 移动端可用。
- 合集：`all-in-one` 区块 3 张叠卡使用对应档 `preview-{kit}-specs-p1.png` 等；目录 3 行（每行展示页数/数量）；`打开合集 PDF`、`下载 N 页合集`、`逐页预览`。
- 资源可达：12 PDF + 15 分页图 = 27 个均 200 且 >5KB；9 张主预览全部加载（`naturalWidth=1320`）。首屏基础档完整页面另抓 1440×7556 整页截图核对图片全部渲染。
- **实体物料说明卡** `#physicalPanel`：physical 活跃局 → 显示 OrderSheet 入口（最终 99/99 运行实测：自有 physical 局 `055d818d…`，`#physicalSheetLink` href=`/PackSort/OrderSheet/055d818d…`、`hidden=false`，文案「打开本局订单条码页」）；digital → 隐藏链接显示说明（88/88 运行实测：`active=7cfb2ebb…`、`mat=digital`、`linkHidden=true`）。含「显示端不再展示订单条码、订单条码单独打印、每页 2 张、编号不含答案、不印原始码值」说明；另说明无实体物料时可直扫显示端或手输。
- **当前计费规则 `#rates`**（保留锚点，Index 落地页 `/PackSort/Print#rates` 可达）：
  - 16 档 `.rate-row` 全部由 `overview.settings` 动态渲染（`data-rate="pieceRate<CODE>"`，初始 4.00 / 5.00 / 4.80 / 5.20 / 6.00 / 7.50 / 9.00 / 12.00 / 4.50 / 5.50 / 11.00 / 16.00 / 14.00 / 13.00 / 10.00 / 15.00，保存后即时变为 5.25 / 4.90 实测 PASS）；分三组标签：基础班 8 档（含气泡信封/圆筒箱）、进阶班新增 4 档、大师班新增 4 档；无硬编码 6/10 档。
  - 5 项扣款基础值 −¥1.00 / −¥2.00 / −¥1.50 / −¥2.00 / −¥1.00；口径「实际扣款 = 基础值 × 本班难度系数」。
  - 订单面板：`基础班每局订单数`（`data-rate="ordersPerRound"`），三档联动 6 / 8 / 10（`[data-orders-tier]`，三档逐档 + 费率区实测 PASS）；刻度 4–8；`生效时间：下一局开始生效`、`上次更新`、`更新人`、`管理员：前往规则配置` 入口；`已同步 · 当前生效规则` 状态 pill。保存 `ordersPerRound=7` 后的重载与费率联动已实测（基础班 7 单；进阶/大师由 JS 按 +2/+4 推导为 9/11 单）。
  - 难度与扣款系数：3 张 `.coef-card`（`×1.0 / ×1.25 / ×1.5`，`[data-coef-mult]`、`[data-coef-out]` 2.00 / 2.50 / 3.00，`[data-coef-base]` 动态取当前扫错规格基础扣款）；文案「计件价三班一致，扣款按难度系数放大」。
  - 费率区在 390（16 行 + 5 扣款 + 3 系数卡）无溢出；360、320 无溢出。
- 其他：顶栏导航（物料包 / 扫码手册 / 计费规则 / 设备）、返回游戏、管理员入口、打印本页、滚动显现、扫码手册四步 + 参考表 + 摄像头/扫码枪/打印提示、设备三卡、页脚、toast、提示条（localStorage 持久化关闭）均保留并正常。

### 4.3 打印输出（B3，5 PASS）

- 打印模式（`Emulation.setEmulatedMedia('print')` + 真实 `Page.printToPDF`）：
  - 隐藏：顶栏、三档切档、提示条、设备、页脚、实体物料卡、预览图 / 预览页数 / 预览说明、合集视觉（`.kit-all` display none）。
  - 仅显示当前选中档（实测 master：basic/advanced `display:none`，master `display:block`）；kit 卡片与信息全宽单列（`.kit-info` 868px / `.kit-card` 900px，扣 padding 后满宽；无预览列）。
  - 保留：费率 16 档 + 5 项扣款 + 订单 6/8/10 + 系数卡 + 扫码手册；大师班 16 规格 / 24 标签完整；页面从顶部开始（scrollY=0，noteTop=0，无上移裁切）。
  - 真实 PDF（大师班）：**5 页**，1,400,089 bytes（2–20 页范围内）。
  - 补充：基础档打印态整页 900×1280 截图核对（`r3_print_media_master_top.png`、`r3_print_media_master_rates.png`），版面为纸色背景、分组费率与系数卡可分页阅读，未见空白截断。

---

## 5. OrderSheet · 本局订单条码页

- 路由：`GET /PackSort/OrderSheet/{sessionId}`（Controller 提供；需登录本人；未登录重定向登录、非本人/无效回 `/PackSort`）。
- 结构：`<body class="os-body" data-session-id data-session-status data-material-mode>`；控制台风格顶栏（品牌、房间、难度、物料、状态、打印、返回）；hero + 三步打印说明纸卡；订单区；页脚；toast。
- 每单一张 `.os-card`：`ORDER 01 / N` + `ROOM · Lx MASTER`；大条码 `<img class="os-barcode" src="@o.BarcodeUrl">`（`barcodeUrl` 统一 `/PackSort/Barcode?text=PSORD%3A…`，URL 编码，无 raw 明文）；`订单号 · ORDER NO.`（`PS-XXXX-NN`）+ 取件序号；中文品名 + 英文名；尺寸 / 重量 chips + 「答案见扫码端 · 本卡不印」。
- **反剧透**：本页只印订单条码与物品信息，不展示箱型、标签、数字答案，也不出现 `PSORD:` / `PSSPEC:` / `PSLABEL:` / `PSNUM:` 明文（`rawText=false, rawHtml=false`；E2E 用 state 中的 specName 与 labelNames 校验页面文本无泄漏）；页面明确声明「本页无箱型/标签/数字答案——扫完订单码，请到扫码端查看本单要求」。
- 物料模式：physical → 「实体物料模式 · 显示端已隐藏订单条码」；digital → 显示「本局当前是『数字物料』模式：显示端仍会展示订单条码，本页可作为离线备份打印」提示（实测 digital 局仍可正常渲染 10 卡/5 页 PDF）。
- 状态：Lobby → 候场提示 + 刷新按钮（无订单卡）；Playing → 订单卡；Finished → 归档提示但仍可打印；Abandoned/无订单 → 失效或空态提示；`orders.Count==0` 不渲染卡片区。
- 打印：`@page { size: A4; margin: … }`；每页 2 卡（`break-inside: avoid` / `break-after: page` 规则）；打印态隐藏工具栏、hero、介绍、页脚、toast，保留 `.os-print-head` 页眉（品牌、房间、难度、物料模式、卡数/每页 2 张）与 `.os-print-tip` 打印提示，卡片沿虚线裁切。
- 交互：`#btnSheetPrint` → `window.print()`；`#btnOsRefresh`（候场/空态）→ 重新载入；候场页每 4s 轮询 state（最多 45 次），检测到开局自动 `location.reload()`；打印前/后 toast 提示；无 raw 泄漏。

### 实测证据（C，10 PASS）

| 项 | 结果 |
|---|---|
| 真实 physical Playing 局 `055d818d…`（basic，6 单） | 6 张 `.os-card` + 6 张 `.os-barcode` 全部加载（自然 693×160，CSS 496×114.5）；标题「本局订单条码页 · AURORA PACKFLOW」 |
| 订单号一致 & 无 raw | 订单号序列与 state 完全一致；`rawText=false`、`rawHtml=false`、`enc=true`（仅 URL 编码） |
| 无答案泄漏 | specName / labelNames 均未出现在页面明文 |
| 按钮/容器 | `#btnSheetPrint` ✓、`#osToast` ✓、返回链接指向 `/PackSort…` ✓；桌面双列 `572px 572px` |
| 390 移动端 | 卡片 6、`iw=sw=bw=390`，无横向溢出；单列大条码卡（截图 `r3_os_mobile.png`、`r3_os_mobile_card.png`） |
| 打印态 | `.os-toolbar` none、`.os-footer` none、`.os-intro` none、`.os-print-head` flex、`.os-print-tip` flex；卡 6；首卡高 461px；条码高 160px（≥40mm 等价）；页高 2954px；headTop=0、scrollY=0 |
| 打印 PDF | 6 卡 → **3 页**，585,152 bytes（每页 2 张） |
| Lobby 候场态 `4d4f3db6…` | 0 张卡、`#btnOsRefresh` 存在、文案含候场提示、`data-session-status="Lobby"`；截图 `r3_os_lobby.png` |
| 自动刷新 | scanner `POST /api/scan/join` → ≤4s 轮询自动刷新，出现 6 张订单卡且 `status="Playing"` |
| 只读补充（scan-builder 的 digital 10 单局 `a320897d…`） | `GET /PackSort/OrderSheet/{id}` 200；10 卡 / 10 条码全部加载；digital 备份提示正常；`Page.printToPDF` → 5 页、884,513 bytes；桌面/移动截图 `r3_os_desktop.png`、`r3_os_mobile_top.png`；全程未修改对局状态 |
| 清理 | 自有 2 局均 `Abandoned`；最终 Print 实体卡随 active 状态正确回退；未触碰他人对局 |

---

## 6. 响应式与可访问性核对

| 视口 | Admin | Print | OrderSheet |
|---|---|---|---|
| 1440 | 双栏、右栏 sticky、总览/速算/难度卡完整（`r3_admin_desktop.png`、`r3_admin_diff.png`） | 顶栏 + hero 双栏 + 三档卡 + 灯箱（`r3_print_desktop_master_kit.png`、`r3_print_lightbox.png`） | 双列订单卡 572×2、控制台头（`r3_os_desktop.png`） |
| 390 | `iw=sw=bw=390`；单列、sticky 底栏、速算 5×2、难度卡纵向（`r3_admin_mobile_calc.png`、`r3_admin_mobile_diff.png`、`r3_admin_mobile_top.png`） | `iw=sw=bw=390`；三档 tabs 横滑、费率/系数/实体卡正常（`r3_print_mobile_top/switcher/master_kit/lightbox/rates.png`） | `iw=sw=bw=390`；大条码单列卡（`r3_os_mobile_top.png`、`r3_os_mobile_card.png`） |
| 360 | `iw=sw=bw=360` 无溢出 | `iw=sw=bw=360` 无溢出 | —（390 已验；打印态同结构） |
| 320 | —（320 由 Print 覆盖） | `iw=sw=bw=320` 无溢出；合集目录/费率/物理卡逐元素检查 `bad=[]`（`r3_print_mobile_320_allinone.png`） | — |
| 打印 A4 | — | 打印态 5 页 PDF（见 §4.3） | 打印态 3 页 PDF（6 卡，见 §5） |

可访问性：tab 使用 `role="tablist"`/`aria-selected`、键盘 ← → 切换（`#kitHint` 提示）、灯箱 Esc 关闭 + 焦点回归、toast `role="status" aria-live="polite"`、表单 `aria-invalid`/`aria-describedby` 行内错误、重置为原生 dialog 语义（焦点陷阱 + Esc 关闭）、`prefers-reduced-motion` 降级、跳转链接 skip-link、按钮/输入 focus-visible 样式。

---

## 7. 修复项与测试侧修正

### 7.1 第三轮产品改动 / 修复

1. `wwwroot/pack-sort/js/admin.js`（`renderCalc`）：新增 `var coefText = calcDiff.coef === 1 ? '1.0' : String(calcDiff.coef);`，`calcDiffTag` 与 `calcPenaltyFormula` 改用它 —— 基础班速算显示「基础班 ×1.0」「× 1.0 =」；其余 ×1.25 / ×1.5 不变。这是第三轮唯一的产品逻辑修改，已随 99/99 回归通过。
2. Print 重写中自检修正：`meta description` 与首屏下载按钮初始标签从旧数字改为「三档 / 4 页合集」（由 JS 再按选中档刷新）；「仅打印当前档」由 CSS 与 `sessionStorage` 状态共同保证；打印态依赖既有 `.kit-all { display:none }` 与 `.kit-card` 单列规则，新增第 19 节无需改动打印规则。
3. OrderSheet 首版自检：Lobby/Finished/Abandoned 与数字物料提示分支、`orders.Count==0` 空态、打印页眉与卡片 `break-inside` 规则、390 单列与条码宽度；均在本轮 E2E 中验证。
4. Admin R3 改写自检：`PADDED/TUBE` 归基础班、`DOC` 归进阶班（按 lead 15:00 口径），`COOL` 归进阶班，`CRATE/HAZ/GIFT/LUX` 归大师班；覆盖了早期草稿中 `DOC` 误归大师班、`COOL` 误归大师班的分组；总览「一局满额」按基础班；重置弹窗「16 项」。

### 7.2 测试侧断言口径修正（非产品缺陷，修正后全部 PASS）

| 初始 FAIL 现象 | 原因 / 修正 |
|---|---|
| 速算 BAG 基础 36.75−2.00=34.75、BAG 进阶 47.25−2.50=44.75、LUX 大师 165.00−3.00=162.00；移动端 MEGA 大师 160.00−3.00=157.00 | 产品为**按本班订单数**计算（基础 7 / 进阶 9 / 大师 11；重置后 6 / 8 / 10），属有意设计；断言改读 `#calcTierName/#calcDiffTag/#calcFormula/#calcPenaltyFormula` 与对应订单数 |
| 预览图高度为 0 | 懒加载图片在切换到隐藏档时尚未加载；测试先强制 `loading=eager` 并等待，自然高度正确（basic 1867/3790/1867、advanced 3790/3790/1867、master 3790/5713/1867） |
| 预览页数徽标数量 | 徽标**仅多页预览**显示（basic 仅 labels；advanced specs+labels；master specs+labels），非每卡 3 个；断言改为逐档期望集合 |
| PDF 链接数量：`kit-actions a` 为 8 | 4 个「打开 PDF」+ 4 个「下载 PDF」；断言拆 `.kit-actions a[download]` 与 `:not([download])` 分别校验，并校验 `.kit-file` 文本文件名 |
| 「三档每局订单联动」12 个节点含重复 | 页面在订单面板与系数卡/派生处均标 `data-orders-tier`；按 tier 去重后断言 `{basic:6, advanced:8, master:10}` 实测 PASS（保存 orders=7 时基础班显示 7；进阶/大师按 +2/+4 推导） |
| 合集灯箱第 4 页原期望 labels-p1 | master 合集顺序：specs p1,p2 → labels p1,p2,p3 → numeric p1；第 4 页应为 `preview-master-labels-p2.png`（`04 / 06 页 · 运输标签贴纸 · 第 2 / 3 页`）；产品正确，断言修正 |
| 费率区 5 项扣款 / 行数 | `.rate-row` 只统计计件 16 行，扣款为 `.penalty-row` 5 行；`[data-rate]` 共 22 键（含 `ordersPerRound`） |
| 系数卡 `["basic","advanced","master"]` | `[data-coef-mult]` 是系数值（1.0/1.25/1.5），`data-coef-out` 为实际扣款；重写取值断言 |
| 打印模式「合集视觉 flex / kit 两列 / info 未满宽」 | `.kit-all` 已由旧规则 `display:none`；`.kit-card` 计算值仍保留 grid 轨道但展示为单列；以 `.kit-all` 隐藏、`.kit-info` 全宽（868/900）与截图为准；同时把打印态「隐藏预览/合集视觉」断言改为检查 `.kit-all` 计算 display |
| 打印模式 `.rate-row` 16 行、tiers 重复 | 同费率口径：16 计件 + 5 扣款 + 3 系数卡；tier 去重后 6/8/10 |

### 7.3 前两轮遗留问题（本轮回归确认已修复）

- Print 移动端 `.orders-num` 渐隐文字被 `.rate-flash` 动画的 `background` 关键字覆盖而不可见 → 改独立 `ordersNumFlash`（仅 filter/transform），390 移动端大号订单数正常显示；Print 移动端顶栏品牌被挤压（`brand-mark` 收缩、按钮溢出）→ 760/600/380/350 断点重排（隐藏主题切换与用户名文本、打印按钮收缩为图标），390/360/320 品牌完整、按钮不越界；长箱型徽标 `CRATED/MEGA/PADDED/TUBE/COOL/HAZ/GIFT/LUX` 溢出 → `.chip-letter { min-width; width:auto; padding }` 屏幕/移动/打印三处修正；打印票头品牌换行 → 打印样式中 `nowrap` 并收窄字号，票面单行显示；打印「速查卡」顶部被裁切实为测试平滑滚动未到位（非产品问题），测试改为 `behavior:'instant'` 后 `noteTop=0` 通过。
- R2 的 88/88（Admin + Print）与 R3 的 99/99（新增 OrderSheet/Lobby/16 档）全部基于同一份真实 5088 页面复验。

---

## 8. 已知事项 / 偏差 / 未覆盖范围

- **OrderSheet 不显示箱型/标签/数字答案**：按「反剧透」原则仅展示订单条码、订单号、品名、尺寸、重量与「答案见扫码端 · 本卡不印」；任务描述中「规格/标签/数字要求可显示」为可选项，本实现选择不显示，避免实体物料模式下把判题答案随订单卡一起发到工位。若产品希望显示要求，可后续扩展（当前 E2E 专门验证了 `specLeak=false`、`labelLeak=false`）。
- **速算按本班订单数计算总额**：基础班 = 设定值，进阶 +2，大师 +4（与真正的按难度结算口径一致）；不是「固定用基础班订单数」。速算提示卡与 `calcFormula` 均标明每班订单数。
- **`activeSessionId` 仍为他人旧局**：`a320897d…` 属 scan/display 回归，状态 `Finished`，本任务只读；我自己的两局已 `Abandoned`。`settings.updatedBy=admin` 是测试保存/重置留下的正常记录。清理阶段因该旧局仍占据 active（digital/Finished），脚本跳过了「无活跃局」回退断言（仅观测 `linkHidden=true`）；digital 回退已在 88/88 运行中实测通过，physical 分支在最终 99/99 运行中实测通过。
- **未覆盖**：真实物理打印机出纸（仅 Chromium `printToPDF` 验证分页与版式）、真实扫码枪/摄像头识读（由 scan-builder/display-builder 验证）、Safari/Firefox（仅 Edge/Chromium）。
- **E2E 运行前提**：`e2e-r3-pages.mjs` 使用 `admin/admin123456` 登录，会临时修改 settings（PADDED 4.90 / BAG 5.25 / orders 7）、创建并 abandon 自有对局（强制 physical + Lobby 各一局，并在 `?difficulty=basic&materialMode=physical` 下创建），运行前需确认 `active` 无其他 builder 正在进行的对局；脚本清理阶段会 reset 默认并 abandon 自己的全部对局。只读探针 `ordersheet-readonly-probe.mjs` 不改任何状态，可用于任意活跃局的只读核对。
- **`print-verification.json`**：print-assets 的产物校验清单位于 `scripts/pack-sort/print-verification.json`（不在 `wwwroot/pack-sort/print/`；该目录共 43 个文件 = 12 PDF + 31 PNG，含主预览、逐页图、产品图/图标等）。清单生成于 2026-12-27T07:19:43Z（本地 15:19，晚于本次 15:10 的 E2E），`all_passed=true`、`failures=[]`、`kits=3`。本报告的资源可达性结论来自真实 5088 的 HTTP 200 与图片自然尺寸实测（12 PDF + 15 分页图 + 9 主预览），未直接引用该 JSON 作为断言。

---

## 9. 证据与截图清单

- 全量日志：`scripts/pack-sort/e2e-r3-pages/e2e-r3-pages-full.log`（99 PASS / 0 FAIL，末尾 `SUMMARY: 99/99 PASS`、`FINAL: default=true active=a320897d… updatedBy=admin`、`SAFETY ABANDON own … -> 200`）
- E2E 脚本：`scripts/pack-sort/e2e-r3-pages/e2e-r3-pages.mjs`（Edge CDP；真实 5088；保存/校验/重置/对局/OrderSheet/Lobby/清理）
- 只读探针：`scripts/pack-sort/e2e-r3-pages/ordersheet-readonly-probe.mjs`
- 截图（`%TEMP%\r3_*.png`，30 张，最终 99/99 运行产出；`r3_os_desktop.png` / `r3_os_mobile_top.png` / `r3_os_mobile_card.png` / `r3_os_print.png` 为只读探针在 digital 10 单局上的补充截图）：
  - Admin：`r3_admin_desktop.png`、`r3_admin_calc_default.png`、`r3_admin_calc_edited.png`、`r3_admin_diff.png`、`r3_admin_validation.png`、`r3_admin_saved.png`、`r3_admin_reset_modal.png`、`r3_admin_mobile_top.png`、`r3_admin_mobile_calc.png`、`r3_admin_mobile_diff.png`
  - Print：`r3_print_desktop_master_kit.png`、`r3_print_desktop_master.png`、`r3_print_desktop_rates.png`、`r3_print_desktop_physical.png`（实体物料说明卡）、`r3_print_lightbox.png`、`r3_print_mobile_top.png`、`r3_print_mobile_switcher.png`、`r3_print_mobile_master_kit.png`、`r3_print_mobile_lightbox.png`、`r3_print_mobile_rates.png`、`r3_print_mobile_320_allinone.png`、`r3_print_media_master_top.png`、`r3_print_media_master_rates.png`
  - OrderSheet：`r3_os_desktop.png`（digital 10 单只读探针版）、`r3_os_mobile.png`（physical 6 单 390 版）、`r3_os_mobile_top.png`、`r3_os_mobile_card.png`、`r3_os_print.png`、`r3_os_lobby.png`、`r3_os_print_media.png`；另存 `ps_r3_ordersheet.pdf`（10 单 digital 5 页）、`ps_r3_print_master.pdf`（大师班打印态 5 页）
- 最终 overview 核对输出见 §2.2（2026-12-27 15:12 本地查询，curl + 管理员会话）。

---

*报告整理：pages-builder（2026-12-27 15:27，Asia/Shanghai）。本报告为归档件；未在整理时重跑测试或改代码。*
