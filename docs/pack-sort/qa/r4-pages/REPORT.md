# AURORA PACKFLOW · R4 页面回归与截图报告（Print / Admin / OrderSheet）

- 负责：pages-r4（task-24）｜时间：2026-12-31 17:07–17:25（Asia/Shanghai）
- 被测服务：`http://127.0.0.1:5088`（真实后端 + 真实 Edge headless CDP，viewpoint 1440×1000 / 390×844）
- 账号：`admin / admin123456`（表单登录 + 防伪 token；非 demo 快捷登录）
- 脚本：`scripts/pack-sort/e2e-r4-pages/e2e-r4-pages.mjs`（`full` 全量 / `copy` 只读补验两种模式）
- 证据：`results.json`（full）、`results-copy.json`（copy）、`e2e-r4-pages.log`、`e2e-r4-pages-copy.log`、`shots/`（21 张）

## 1. 结论

**通过（PASS）。** R4 三处页面（Print / Admin / OrderSheet）功能、文案、截图全部验收通过，无遗留产品缺陷；唯一需要留意的是「构建」环节（见 §2）。

| 运行 | 时间 | 断言 | 结果 |
|---|---|---|---|
| full 全量（旧 `.build-r4` 17:02 构建） | 17:14:40–17:16:02 | 110 | 104 PASS / 6 FAIL / 1 WARN |
| copy 只读补验（重建后的 5088，17:18:56 构建） | 17:20:45–17:21:47 | 71 | **71 PASS / 0 FAIL** / 1 WARN |

full 的 6 个 FAIL 全部已归零，且都不是功能缺陷：

| # | 失败断言 | 归类 | 处理 / 复验结果 |
|---|---|---|---|
| 1 | Admin 已渲染 R4 补充文案（限时 24/30/36 单 · 商品码模式 · 108 件货品） | 旧构建不含我 17:07 新增的 cshtml 文案 | 重建后 copy 运行 **PASS** |
| 2 | Admin 订单数帮助含「不限时对局」与限时 24 / 30 / 36 目标说明 | 同上 | 重建后 **PASS** |
| 3 | Print R4 文案：108 件货品 + 三档 36/73/108 | 同上 | 重建后 **PASS** |
| 4 | Print 390：R4 文案仍在且无过时文案 | 同上 | 重建后 **PASS** |
| 5 | Admin 桌面：图片全部加载成功（无破图，0 张） | **脚本假失败**：Admin 页面本就没有 `<img>`，`imgHealth` 的 `total>0` 过严 | 已改为按 `minCount` 判定（Admin 传 0，允许 0 张）；copy 运行 **PASS**（0 张无破图） |
| 6 | Admin 移动端：图片全部加载成功（无破图，0 张） | 同上 | 同上，**PASS** |

- WARN（两轮各 1 条）：开始前 5088 上存在**他方**对局（full 时为 2ef89a… goods/Finished；copy 时为 display-r4 的 b3296b53… goods/Playing，其随后自行 Finished）。均未触碰，不属缺陷。
- 自建对局 3 个全部 `Abandoned`；规则设置最终保持默认值（`updatedBy` 由「系统」变为「admin」是原样保存/重置的正常审计结果，**数值未变**）；未清库、未动他方会话。

## 2. 关键发现：5088 跑的是预构建 `.build-r4`，改 `Views/*.cshtml` 不会热生效

- 5088 进程：`dotnet .build-r4\MyPersonalWebsite.dll --urls http://127.0.0.1:5088`；`.build-r4` 是预构建输出（`MyPersonalWebsite.dll` 17:02:11），**Razor 视图编译进 DLL**，同时有 `.build-r4\Views\PackSort\*.cshtml` 副本。
- 我 17:07 对 `Views/PackSort/Print.cshtml`、`Admin.cshtml` 的补充文案落盘后，5088 仍渲染 17:02 构建里的旧文案（因此 full 运行有 4 条文案 FAIL）；lead 之前已打入构建的 R4 文案（108 件、商品码模式、5/10 分钟、语音朗读、事件奖励、排行榜、第四轮、无过时文案）在 5088 上全部正常 PASS。
- 已协调 backend-r4：**17:18:56 重新构建 `.build-r4`**（含最新 Print/Admin 视图，`Print.cshtml` 17:09:31 / `Admin.cshtml` 17:09:31），**17:20:06 重启 5088**（停服约 1 分钟，DB 未动）。重启后实测 5088：
  - `.build-r4` 内 `Print.cshtml` L107 含 `36 / 73 / 108`、`Admin.cshtml` L57 含 `R4 补充`；
  - copy 只读补验 **71/71 PASS**（覆盖全部 4 条文案断言 + 2 条 Admin 图片断言 + Print 全套 12 PDF / 三档 / 灯箱 / 移动端，见 §3、§4）。
- ⚠️ 运维注意：`.build-r4` 必须由「含本次文案改动的当前工作区」构建产出。若后续有人用 17:02 或更早的旧产物覆盖 `.build-r4` 并重启，Print/Admin 的补充文案会回退为旧版。当前线上 `.build-r4`（17:18:56）已确认正确，无需再动。

## 3. 修复文件（仅文案 / 测试脚本；未动 JS 逻辑、样式、后端）

| 文件 | 位置 | 改动 |
|---|---|---|
| `Views/PackSort/Print.cshtml` | L88（lead 段落） | 在「第四轮货品图鉴扩到 108 件」后补三档数量括注：`（基础班 36 件 / 进阶班 73 件 / 大师班 108 件）`；其余 R4 句保留 |
| `Views/PackSort/Print.cshtml` | L107（hero 事实条） | `108 件货品` → `108 件货品 · 三档货池 36 / 73 / 108` |
| `Views/PackSort/Admin.cshtml` | L57（`.admin-hero-lead` 段末） | 追加：「R4 补充：以上订单数仅适用于不限时对局；5 / 10 分钟限时挑战按基础班 24 单 / 进阶班 30 单 / 大师班 36 单的限时目标自动结算；商品码模式与 108 件货品图鉴无需额外配置。」 |
| `Views/PackSort/Admin.cshtml` | L562（`#ordersHelp`） | 由「此处只设置基础班每局订单数…」改为：「此处只设置**基础班不限时对局**的每局订单数（**4–8** 的整数）；进阶班自动 **+2** 单、大师班自动 **+4** 单；5 / 10 分钟限时挑战不受此值影响，按 **24 / 30 / 36** 单目标自动结算。当前设置下：基础班 6 单 → 进阶班 8 单 / 大师班 10 单；…」 |
| `scripts/pack-sort/e2e-r4-pages/e2e-r4-pages.mjs` | 新建 | R4 页面回归脚本（自包含 CDP，不依赖第三方包）；`imgHealth` 增加 `minCount`，Admin 允许 0 张 `<img>`；新增 `PS_R4_PAGES_MODE=copy` 只读补验模式（只跑 Admin 只读 + Print 全部 + 重截首屏；不保存/不重置/不建对局） |

**未修改**：`print.js`、`print.css`、`admin.js`、`OrderSheet.cshtml`、`display.js`、任何 Service/Controller、`App_Data/packsort.db` 其它会话。`OrderSheet.cshtml` 自 12-27 未变（两次构建时间戳均为 14:39:21）。

## 4. 回归明细

### A. `/PackSort/Admin`（full 运行实测；重建后 copy 运行复验文案与只读项）

- 加载：overview 回填 16 档计件 + 5 扣款 + 订单数；速算档位 16 个（XS→LUX 顺序一致）、难度 3 档；平均计件 **¥8.91**；初始非脏、保存按钮禁用、更新人 admin。
- 16 档 = 默认：`XS4 / S5 / PADDED4.8 / TUBE5.2 / M6 / L7.5 / XL9 / XXL12 / BAG4.5 / DOC5.5 / COOL11 / MEGA16 / CRATE14 / HAZ13 / GIFT10 / LUX15`；5 扣款 = `1 / 2 / 1.5 / 2 / 1`；`ordersPerRound=6`。
- R4 文案：`R4 补充` 段（24/30/36 限时目标、商品码模式、108 件货品图鉴）已渲染；`#ordersHelp` 含「不限时对局」「限时挑战不受此值影响」「24 / 30 / 36」；无过时文案（27 件 / 三轮 / 第三轮 / 16 档计件仅在… 等全 0 命中）。
- 保存 / 重置（**只做「原样保存」与 reset，不改任何数值**）：
  1. `POST /PackSort/api/settings`，全部字段 = 当前默认值（16 档 + 5 扣款 + orders 6）→ **200**；overview 仍全默认、`updatedBy=admin`；重载 Admin 回填默认、非脏、更新人 admin（截图 `r4_admin_saved_unchanged.png`）。
  2. UI 点「重置默认」→ 确认弹窗打开（说明 + 确认按钮可见，`r4_admin_reset_modal.png`）→ 点确认 → 页面回到 4.00/4.80/15.00/4.50/orders 6 且非脏；overview 全默认；toast 提示出现；更新人 admin（`r4_admin_after_reset.png`）。
  3. 结束后 overview：`settingsDefault=true`、`updatedBy=admin`；当前 5088 复查：`XS=4, LUX=15, penalties=[1,2,1.5,2,1], ordersPerRound=6`。
- 桌面 1440：无横向溢出、无 JS 异常 / console.error / 失败请求；页面无 `<img>`（0 张，无破图）。截图 `r4_admin_desktop_top.png`、`r4_admin_desktop.png`（整页）、`r4_admin_orders_help.png`、`r4_admin_saved_unchanged.png`、`r4_admin_reset_modal.png`、`r4_admin_after_reset.png`。
- 移动 390：无横向溢出（scrollWidth=390）、16 档 + 5 扣款 + orders=6 完整可读、无过时文案、无异常。截图 `r4_admin_mobile_top.png`、`r4_admin_mobile.png`。

### B. `/PackSort/Print`（full + copy 两轮均实测；copy 运行在重建后的 5088 上整套重跑）

- R4 文案：hero 眉题「第四轮升级 / 108 食品 · 三档货池」；lead「第四轮货品图鉴扩到 108 件（基础班 36 件 / 进阶班 73 件 / 大师班 108 件）…商品码模式…5/10 分钟限时挑战·排行榜…AI 突发事件支持语音朗读」；fact 条「16 种箱型规格 / 24 种运输标签 / 108 件货品 · 三档货池 36 / 73 / 108 / 0–9 数字确认卡 / 28 / 38 / 50 码 · 三档配齐 / A4 · 实际大小 100%」；套卡/说明「三档物料包 · 基础 28 码 / 进阶 38 码 / 大师 50 码」「三档合集下载 4 / 5 / 6 页」。
- 过时文案扫描（27 件 / 三轮 / 第三轮 / 16 档计件仅在… / 24 枚条码 / 三种难度 / 四张 PDF / 3 页合集 / 6 种箱型规格卡 / 27 项）→ **0 命中**；原始码值明文（PSSPEC:/PSLABEL:/PSNUM:/PSORD:）→ **0 命中**。
- 三档切换：点击 `[data-kit-tab]` basic / advanced / master，仅当前面板可见、tab `aria-selected` 正确：
  - basic：套卡 8 规格 / 10 标签 / 10 数字卡；3 预览图自然尺寸 1320×1867、1320×3790、1320×1867；合集 4 页（28 码）。
  - advanced：12 / 16 / 10；预览 1320×3790、1320×3790、1320×1867；合集 5 页（38 码）。
  - master：16 / 24 / 10；预览 1320×3790、1320×5713、1320×1867；合集 6 页（50 码）。
- 首屏「下载合集」联动 `#heroDownloadAll` 随档切换 → `all-in-one.pdf`（basic）/ `advanced-all-in-one.pdf`（5 页）/ `master-all-in-one.pdf`（6 页）。
- 灯箱：大师班·运输标签 → 打开、标题「大师班 · 运输标签贴纸」、`01 / 03 页`、3 圆点、首图 `preview-master-labels-p1.png`（1320 宽）加载成功、PDF 链接 `/pack-sort/print/master-labels.pdf`；→ 翻页 `02 / 03 页` 第 2 页加载成功；关闭后 `body` 滚动锁释放。
- 12 个 PDF 全部真实 GET（basic/advanced/master × `packaging-specs` / `labels` / `numeric-cards` / `all-in-one`）：**全部 200 且 `%PDF-`、`application/pdf`、104–292 KB**（full 与 copy 两轮各验一次）。明细：basic 144/187/104/239 KB；advanced 202/146/106/280 KB；master 175/172/105/292 KB。
- 费率区：16 档计件 = 默认值；5 扣款 = 1.00/2.00/1.50/2.00/1.00；三档订单 6 / 8 / 10；难度系数 ×1.0/×1.25/×1.5 示例扣款 ¥2.00/¥2.50/¥3.00；R4 口径「结算含事件奖励 + 限时榜按实得净收入排序」已渲染。
- 桌面 1440：19 张图全部加载成功（无破图）、无未捕获 JS 异常、无 console.error、无 4xx/5xx / 失败请求。
- 移动 390：首屏无横向溢出（scrollWidth=390）；切大师班仅 master 可见、3 预览图正常、无溢出；R4 文案仍在、无过时文案；19 张图无破图；无异常/失败请求。
- 截图：`r4_print_desktop_top.png`（首屏）、`r4_print_desktop_basic_full.png`、`r4_print_desktop_advanced.png`、`r4_print_desktop_master.png`、`r4_print_desktop_master_full.png`、`r4_print_lightbox_master_labels.png`、`r4_print_desktop_rates.png`、`r4_print_mobile_top.png`、`r4_print_mobile_master.png`（均 390 宽）。

### C. `/PackSort/OrderSheet/{id}`（full 运行实测；自建对局并全部 abandon）

1. **physical**（自建 `basic + materialMode=physical`，先 `POST /api/scan/join` 置 Playing；session `82cf4f39a4ab4fd08683a7702bf19c52`，房间 `32W53Z`，订单 `PS-KA5E-01…`）
   - `GET /PackSort/OrderSheet/{id}` → **200 text/html**；页面标题「本局订单条码页 · AURORA PACKFLOW」，`data-material-mode=physical`、`data-session-status=Playing`。
   - 6 张订单卡、6 个 `.os-barcode` 条码图全部加载成功（Code128 PNG，例：`/PackSort/Barcode?text=PSORD%3APS-KA5E-01&mw=3&h=160`，实测 693×160）；订单号与 API state 一致；卡片含商品名/箱型规格/重量等可见信息。
   - **不出现 PSORD raw 明文**：`PSORD:` 0 命中（仅有 URL 编码 `PSORD%3A`）；PSSPEC:/PSLABEL:/PSNUM: 亦 0 命中；`document.documentElement.innerHTML` 无 `PSORD:`。
   - 含「打印本页」`#btnSheetPrint`、「返回显示端」、toast 容器；无 JS 异常 / console.error / 失败请求（6 张条码图全成功）。
   - 测试后 abandon → 200，状态离开 Playing（`Abandoned`）。截图：`r4_ordersheet_physical_top.png`（1440×1000 首屏）、`r4_ordersheet_physical_desktop.png`（整页）。
2. **goods**（自建 `basic + materialMode=goods`；session `815a3068a5f94349b9821a331559c376`）
   - `GET /PackSort/OrderSheet/{id}` → **302**，`Location: /PackSort?orderSheet=unsupported`（`apiRaw` 直连 + 浏览器导航双重确认）。
   - 显示端（display.js boot() 新逻辑，display-r4 实现）跟随重定向后：最终 `location.pathname=/PackSort`、`search=''`（`orderSheet` 参数已清、无裸参数残留）、`document.body.dataset.view` 存在（landing）。
   - **toast 实测出现**：`#psToasts .ps-toast.type-info`，标题「该物料模式无需订单条码页」，正文「仅商品条码模式只显示商品条码，不提供订单条码打印页；只有实体物料模式才需要打印订单条码页。」（带 info 图标）；无 JS 异常 / console.error / 失败请求。
   - 测试后 abandon → 200 → `Abandoned`。截图：`r4_ordersheet_goods_display_toast.png`（1440×1000，toast 可见；背景中的「继续上一班 · 仅商品条码」卡片是当时本脚本尚在 Playing 的 goods 对局，属正常显示）。
3. **digital**（现状冒烟；自建 `basic + materialMode=digital`；session `c79cf502d79547c5bcde7c83583774c0`）
   - `GET /PackSort/OrderSheet/{id}` → **200**（不重定向）；6 张订单卡 + 6 条码图正常加载；`data-material-mode=digital`；页面标注「数字物料」并保留「离线备份」说明；无 JS 异常 / console.error / 失败请求。测试后 abandon → `Abandoned`。截图：`r4_ordersheet_digital.png`。
4. 收尾核对：自建 3 局全部 `Abandoned`；overview `settingsDefault=true`；`active=2ef89a413dc14db7a3134e75bce9a327 (goods, Finished)` 保持原样（他方遗留，未动）。copy 运行期间 active 为 display-r4 的 `b3296b53…`（goods，由对方自行跑至 Finished），本脚本 `own=[]`，未创建/未 abandon 任何对局，设置未改。

## 5. 截图清单（`scripts/pack-sort/e2e-r4-pages/shots/`，共 21 张）

| 文件 | 尺寸/大小 | 来源 | 内容 |
|---|---|---|---|
| `r4_print_desktop_top.png` | 1440×1000 · 1382 KB | copy（重建后） | Print 桌面首屏：hero、R4 文案、事实条「三档货池 36 / 73 / 108」、套卡 |
| `r4_print_desktop_basic_full.png` | 整页 · 4870 KB | copy | Print 桌面整页（basic 档） |
| `r4_print_desktop_advanced.png` | 1440×1000 · 1405 KB | copy | 切到进阶班（12/16/10，合集 5 页） |
| `r4_print_desktop_master.png` | 1440×1000 · 1401 KB | copy | 切到大师班（16/24/10，合集 6 页） |
| `r4_print_desktop_master_full.png` | 整页 · 5596 KB | copy | Print 桌面整页（master 档） |
| `r4_print_lightbox_master_labels.png` | 1440×1000 · 364 KB | copy | 大师班·运输标签灯箱（01/03 页） |
| `r4_print_desktop_rates.png` | 1440×1000 · 925 KB | copy | 费率速查区（16 档 / 5 扣款 / 6·8·10 / R4 口径） |
| `r4_print_mobile_top.png` | 390×844 · 404 KB | copy | Print 移动端首屏 |
| `r4_print_mobile_master.png` | 390×844 · 370 KB | copy | Print 移动端切大师班 |
| `r4_admin_desktop_top.png` | 1440×1000 · 654 KB | copy（重建后） | Admin 桌面首屏：R4 补充说明、16 档单价 |
| `r4_admin_desktop.png` | 整页 · 1811 KB | copy（重建后） | Admin 桌面整页 |
| `r4_admin_orders_help.png` | 1440×1000 · 732 KB | copy（重建后） | Admin 订单数区 + 新 `#ordersHelp` 文案、重置/保存条、难度系数 |
| `r4_admin_mobile_top.png` | 390×844 · 262 KB | copy（重建后） | Admin 移动端首屏 |
| `r4_admin_mobile.png` | 整页 · 1440 KB | copy（重建后） | Admin 移动端整页 |
| `r4_admin_saved_unchanged.png` | 1440×1000 · 689 KB | full（重建前） | 原样保存后重载：默认值、非脏、更新人 admin（审计区） |
| `r4_admin_reset_modal.png` | 1440×1000 · 285 KB | full（重建前） | 重置确认弹窗（说明 + 确认按钮） |
| `r4_admin_after_reset.png` | 1440×1000 · 689 KB | full（重建前） | 重置成功：默认值、toast、更新人 admin |
| `r4_ordersheet_physical_top.png` | 1440×1000 · 763 KB | full | physical OrderSheet 首屏（6 卡、Code128 条码、订单号） |
| `r4_ordersheet_physical_desktop.png` | 整页 · 992 KB | full | physical OrderSheet 整页 |
| `r4_ordersheet_goods_display_toast.png` | 1440×1000 · 1210 KB | full | goods 302 落地显示端 + info toast「该物料模式无需订单条码页」 |
| `r4_ordersheet_digital.png` | 1440×1000 · 780 KB | full | digital OrderSheet 冒烟（数字物料 + 离线备份提示） |

> 说明：`r4_admin_saved_unchanged / reset_modal / after_reset` 与 4 张 OrderSheet 截图拍摄于 full 运行（17:15–17:16，重建前），其中 Admin 三张 hero 文案为旧构建；它们记录的是**操作与状态证据**（审计更新人、弹窗、toast、默认值），重建后文案已由 copy 运行重截的 `r4_admin_desktop* / orders_help` 体现，且重建后 overview 复查默认值/更新人不变。

## 6. 遗留问题 / 备注（均非本轮阻塞项）

1. **构建依赖（运维）**：5088 必须由含最新 `Views/PackSort/{Print,Admin}.cshtml` 的构建启动；当前 `.build-r4`（17:18:56）与 5088（17:20:06 起）已确认正确。若后端再重建，请确保基于当前工作区，勿回退到 17:02 旧产物。
2. **未做「重建后单次 full 全量重跑」**：为避免创建对局顶替 display-r4 正在跑的 goods+5min 对局，重建后只跑 `copy` 只读模式（71 项，覆盖全部 6 条曾失败断言 + Print 全套 + Admin 只读）。OrderSheet 与 Admin 保存/重置证据沿用 full 运行；`OrderSheet.cshtml` 两次构建时间戳一致（14:39:21），不受本次重建内容影响。若需单次 110/110 的完整记录，可在无人占用 5088 时执行 `PS_R4_PAGES_MODE=full` 重跑（会自建并 abandon 3 个对局、原样保存 + 重置一次）。
3. **digital OrderSheet 的既有小瑕疵（未改）**：`digital` 对局 OrderSheet 返回 200 且标注「数字物料」+ 离线备份提示（符合「现状不报错」），但页面顶部静态小标题仍写「ORDER SHEET · 实体物料模式」（`OrderSheet.cshtml` 的 `isPhysical=false` 分支只切换了物料标签/提示，未改该静态标题）。属 R3 沿用文案、非 R4 回归；改它需再次重建并回归三模式，风险大于收益，故仅记录供 lead 决策。
4. **Admin 页面无 `<img>`**：`imgHealth` 断言已改为允许 0 张；不是破图问题。
5. **WARN**：两轮开始前 5088 均有他方对局（2ef89a… / b3296b53…），脚本只记录、不触碰；最终 `active` 由对方自行 Finished。
6. **数据边界**：未清库；仅新增并随后 abandon 自己 3 个对局；设置仅做「原样保存 + 重置默认」，数值全程等于默认，`updatedBy` 由「系统」→「admin」、`updatedAt` 更新为 2026-12-31 09:14 UTC（17:14 本地）系保存/重置的正常审计，属 lead 允许的测试范围。

## 7. 复现

```powershell
$node = 'C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 全量（会自建 physical/goods/digital 三局并 abandon；原样保存 + 重置；需 5088 空闲，约 2.5 分钟）
& $node scripts\pack-sort\e2e-r4-pages\e2e-r4-pages.mjs *> scripts\pack-sort\e2e-r4-pages\e2e-r4-pages.log

# 只读补验（Admin 只读 + Print 全套 + 重截首屏；不保存/不重置/不建对局，约 1 分钟）
$env:PS_R4_PAGES_MODE = 'copy'
& $node scripts\pack-sort\e2e-r4-pages\e2e-r4-pages.mjs *> scripts\pack-sort\e2e-r4-pages\e2e-r4-pages-copy.log
```

环境变量：`PS_R4_PAGES_BASE`（默认 `http://127.0.0.1:5088`）、`PS_EDGE`、`PS_R4_PAGES_PORT`（默认 9481）、`PS_R4_PAGES_MODE`（`full`/`copy`）。输出：`results.json`（full）/ `results-copy.json`（copy）、`e2e-r4-pages*.log`、`shots/`。
