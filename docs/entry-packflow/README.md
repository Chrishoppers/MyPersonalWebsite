# AURORA PACKFLOW · 游戏目录 / 首页入口改动说明

目标：为「智能包装分拣模拟 / AURORA PACKFLOW」（`/PackSort`，需登录）在既有游戏目录 `/Game` 与首页增加入口。
实现方式：**视图硬编码（Razor）**，无数据库、无 JSON/种子数据、无 JS 绑定、无新增静态资源文件；不改 `Views/PackSort/`、`PackSort/`、`wwwroot/pack-sort/`、`Program.cs`、`MyPersonalWebsite.csproj`。

## 1. 改动文件

| 文件 | 改动 | 位置 |
| --- | --- | --- |
| `Views/Game/Index.cshtml` | 70 行 → 111 行：新增通栏特选卡 + 文案/序号/计数同步 | L26 lead 文案；L35 `@(games.Length + 1)`；L42–81 新增卡片（`<a href="/PackSort" class="eui-game-tile eui-game-tile--packflow eui-game-tile--featured" …>`）；L90 旧卡序号 `@((i + 2).ToString("D2"))` |
| `Views/Home/Index.cshtml` | 327 行 → 328 行：首页「游戏星港」门户加入新玩法文案与 chips | L104 描述；L105 新增 `<div class="eui-portal__chips">…</div>` |
| `wwwroot/css/pages.css` | 559 行 → 685 行：新增 PACKFLOW 特选卡样式段（+126 行，不修改任何既有规则） | L315–440（`/* ---------- Game center · AURORA PACKFLOW… ---------- */` 到 `/* ---------- responsive: shared public pages ---------- */` 之前） |

`docs/entry-packflow/` 为本次交付的说明 / 回滚 / 静态预览资料，不属于站点运行文件，验收后可整体删除。

## 2. 数据来源与目录机制（已核实）

- `Controllers/GameController.cs` 只做登录校验与 `View()`；`Views/Game/Index.cshtml` 顶部内联 `var games = new[] { new { Href, Title, Icon, Tone, Status, Desc, Tags }, … }`，由 `@for` 循环纯服务端渲染 `.eui-game-tile` 卡片，**没有** Service / Seed / DB / JSON / 客户端 JS 绑定（全站 `wwwroot`、`Views` 中无 `eui-game-*` 的 JS 引用，无筛选/搜索/排序脚本）。
- 因此新增游戏 = 在视图中插入一张卡片；**无需数据库迁移**，重建并重启后自动生效。旧有 14 个 `games` 条目与循环模板逐字未改（见 `original/` 对比），卡片总数显示为 15。
- 特选卡采用整行通栏（`.eui-game-tile--featured { grid-column: 1 / -1; }`），这样 14 张旧卡保持原有「3 列满行 + 末行 2 张」的节奏，不会出现末行只剩 1 张的孤儿卡；断点：≥992px 3 列、768–991px 2 列、≤600px 1 列（与既有 `.eui-game-grid` 断点一致）。
- 卡片是真正的 `<a href="/PackSort" aria-label="…">`，**整卡可点**（CTA「开始分拣 →」是 `<a>` 内的 span，不嵌套链接）。未登录时由 `PackSortController` 重定向到 `/Auth/Login?returnUrl=/PackSort`（实测 `/PackSort` 返回 302 且 Location 正确），登录后进入玩法。
- 视觉：深墨蓝 + 暖琥珀；右侧主视觉由 `/pack-sort/images/products/earbuds.jpg` 与 `speaker.jpg` 两张既有产品图 + CSS 运单/条码/扫码框/光环组成（图片只读引用，未复制、未改动 `wwwroot/pack-sort/` 下任何文件）。hover 时卡片上浮、琥珀描边、前包裹轻移、扫描光束继续扫动；`prefers-reduced-motion` 下动画关闭。
- 首页没有「单个游戏推荐位」，只有 4 个世界入口（Tarot / Game / Message / About）。游戏星港门户原本就链接 `/Game`，本次把新玩法写入门户描述，并复用 Tarot 已有的 `.eui-portal__chips` 组件加两枚标签「智能包装分拣 · 新上线」「双端扫码互动」，未新增结构、未改其他门户与链接。

## 3. 生效条件（重要）

- **Razor 视图是编译期生成**：`Program.cs` 仅 `AddControllersWithViews()`，未启用运行时编译。正在运行的 `dotnet run --no-build` 实例（`http://127.0.0.1:5088`）仍是旧 DLL（`bin/Debug/net10.0/MyPersonalWebsite.dll` 构建于改动之前），所以 `/Game`、`/` 需 **重新 build 并重启** 后才会出现新入口。
- `wwwroot/css/pages.css` 是静态文件，已即时生效（无需重启）；浏览器强刷即可看到。新样式在旧 DOM 下无副作用（选择器全部挂在 `.eui-game-tile--packflow/--featured`、`.ps-*` 等新增类上；唯一共享类 `.eui-game-tile--featured` 目前仅此卡使用）。
- 无需新增任何静态资源文件、无 DB 迁移、无种子幂等问题（视图每次请求直接渲染单张卡片，不会重复）。
- 未执行 `dotnet build` / 未重启服务（按分工由主代理执行）；请主代理编译验证 Razor。

## 4. 已做验证（未登录、不 build 的静态验证）

1. **静态结构校验** `validate.py`（ALL PASS）：Razor 与 HTML 标签配对、`/PackSort` 链接唯一且格式正确、`aria-label` 存在、旧 14 条数据逐字未改、计数表达式、首页标签嵌套与门户数量、CSS 花括号平衡 / 注释闭合 / 旧规则未改 / 新类齐全。
2. **真实标记 + 真实 CSS 的无头渲染**：`make_game_preview.py` 从改后的 `Views/Game/Index.cshtml` 逐字抽取 14 条数据、特选卡与 masthead，套用站点真实 CSS 资源与 Bootstrap Icons，生成 `full-preview.html`，用 Edge 无头（CDP）在 **1440 / 1024 / 768 / 600 / 390 / 360** 宽度整页截图（`preview/`）：
   - 1440：通栏特选卡（品牌、已上线、标题、2 行描述、4 标签、金色「开始分拣 →」、双包裹运单视觉）→ 02–04 → 05–07 → 08–10 → 11–13 → 14–15（末行 2 张，与原始一致）→ 底部「去提一个游戏建议」；「15 款已上线」正确。
   - 1024：通栏 + 3 列；768：通栏 + 2 列；600/390/360：单列，通栏卡切换为「产品视觉淡出作背景 + 信息层在上 + 标签单行 + CTA 全宽」，无横向溢出，360 用短副标「扫码分拣 · 双端互动」避免截断。
   - 首页门户：用同样方式渲染 `Home/Index.cshtml` 的 `#worlds` 段落（`home-preview.html`），桌面端 chips 与「AI 塔罗」的 chips 同款同行高；390 宽下游戏星港门户描述 3 行 + 2 枚 chips 单行 + CTA 正常，卡片高度与相邻门户一致。（预览未加载 `page-motion.js`，门户上方的大留白是预览假象，改动前即存在；真实首页由脚本负责入场动效与间距。）
3. **网络行为实测**（旧实例）：`GET /PackSort` → 302 `/Auth/Login?returnUrl=%2FPackSort`；`GET /Game` → 302 `/Auth/Login`；`/css/pages.css` 已含新规则；`/pack-sort/images/products/speaker.jpg`、`earbuds.jpg` 均 200。
4. **未覆盖**：未在真实登录态下点击验证（没有账号且按分工不重启）；Razor 在真实 MVC 管线中的编译与渲染色由主代理 build + 登录后确认（届时请顺带看 `/Game` 首屏卡片与首页游戏星港门户）。

## 5. 回滚

- 方式 A（推荐）：在工作区根目录执行
  ```powershell
  python docs\entry-packflow\revert.py --check   # 先确认三个文件仍是交付时的快照
  python docs\entry-packflow\revert.py           # 还原 original/ 到工作区
  ```
  若之后主代理对这三处又有新改动，`--check` 会报 `CHANGED` 并跳过；确认可覆盖时加 `--force`，或手动把 `original/` 下三个文件覆盖回对应目标。
- 方式 B（手动）：
  - `Views/Game/Index.cshtml` ← `original/Views_Game_Index.cshtml`（或仅删除 L42–81 特选卡、恢复 L26/L35/L90 三处）
  - `Views/Home/Index.cshtml` ← `original/Views_Home_Index.cshtml`（或仅把 L104–105 恢复为旧描述一行）
  - `wwwroot/css/pages.css` ← `original/pages.css`（或删除 L315–440 整段，即 `packflow-entries.css` 去掉首行说明后的内容）
- 回滚后：CSS 立即生效（强刷），两个 Razor 视图需重新 build + 重启。回滚不影响 `/PackSort` 玩法自身的任何文件。

## 6. 目录内容

- `original/`：改动前快照（`Views_Game_Index.cshtml` 按改动前读取记录逐行还原并与当前文件做过逐行 opcode 核对；`Views_Home_Index.cshtml` 由当前文件反向还原；`pages.css` 为当前文件移除新增段后的结果，花括号与新增段外内容核对一致）。
- `current/`：交付时快照（供 `revert.py` 校验）。
- `packflow-entries.css`：从当前 `pages.css` 抽出的新增样式段全文（L315–440），便于审阅。
- `revert.py`：安全回滚脚本（默认只覆盖与 `current/` 哈希一致的文件）。
- `preview/`：静态预览截图（真实标记 + 真实 CSS 的无头渲染；右下角 `static preview · full 15 cards from real view markup` 水印为预览页标注，真实站点无此角标）。`checks/` 为静态校验与预览生成脚本存档（其中路径按本机工作区写死，仅作复核参考）。
- 改动摘要（原始 → 当前）：`Views/Game/Index.cshtml` 70→111 行（+44/−3）；`Views/Home/Index.cshtml` 327→328 行（+2/−1）；`wwwroot/css/pages.css` 559→685 行（+126/−0）。
