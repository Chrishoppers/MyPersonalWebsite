# 心象 EIDOLON · 人格星图

> 你并非一种类型，而是一片星云。

> 文档版本：V1.0.6（2026-12-31）· 历史更新报告见 [`releases/V1.0.2.md`](releases/V1.0.2.md)、[`releases/V1.0.5.md`](releases/V1.0.5.md) 与 [`releases/V1.0.6.md`](releases/V1.0.6.md)；AI 题量扩容见第 19 节，AI 长程探索升级（30 / 40 / 50 分钟、预载 3 题、探索下滑引导、星图合成生成层）见第 20 节，**AI 前情探索与参考时间（V1.0.6）见第 21 节**
>
> 阅读说明：本文按版本累积编写，第 6、10 节及第 19 节之前的部分验收记录保留了当时的旧口径（如 5 / 10 / 15 分钟、26 / 34 / 42 题）；**当前 AI 三档与题量以第 20 节为准**（30 / 40 / 50 分钟，44 / 60 / 76 题，预载 3 题）。**自 V1.0.6 起，AI 三档时间是参考用时，不设答题倒计时、到点不会自动交卷；开始前还需完成「前情探索」——以第 21 节为准**（第 20 节中“倒计时/到点自动收束”等表述为 V1.0.5 旧口径，已被第 21 节取代）。

本文档说明本次为 Chris hopper 个人网站新增的「心象 EIDOLON · 人格星图」功能：它是什么、如何运行、管理员如何管理，以及如何在本地验收。功能入口为 **`/Mbti`**，管理控制台为 **`/Admin/Mbti`**。

---

## 1. 功能总览

| 能力 | 实现位置 / 说明 |
| --- | --- |
| 三种测评版本 | `/Mbti`：标准版（44 题）、完整版（88 题）、AI 智能体（开始前先做「前情探索」；30 / 40 / 50 分钟为参考用时，44 / 60 / 76 题，预载 3 题，另最多 2 道追问） |
| 详细 MBTI 计分 | 四维 × 四个面向（共 16 个面向），5 点量表；含反向题、注意力校验、边界追问 |
| AI 智能出题 | AI 模式下逐题实时生成；**开始后后台预载接下来的 3 题**，优先复用并边答边补；在接近两端之间时追加 1–2 道更具体的情境题 |
| AI 深度解读 | 所有模式在配置模型密钥时由大模型增强解读；AI 智能体版会把前情摘要用于出题、追问与解读；无密钥或失败时自动回退本地心象推演引擎 |
| 多体系结果 | AI 模式一次输出：MBTI、大五人格（交叉映射）、DISC、九型倾向、霍兰德兴趣、依恋风格 |
| 作答可信度 | 基于服务端作答用时、注意力校验、连续同选、作答变异度进行逐题权重与整体可信度计算 |
| 专属头衔 | 16 型各有专属头衔与稀有度；完成即点亮、自动佩戴；默认所有人可见，可设置可见范围 |
| 每周配额 | 默认每人每周 1 次基础机会；管理员可设置全局默认、按用户覆盖、重置本周；管理员不受限 |
| AI 星钥 | 完成标准版或完整版后解锁 1 枚 AI 星钥（默认 7 天内有效）；AI 模式正常完成不额外占用基础次数；若被 AI 行为风控异常终止，本次次数仍扣除且星钥不返还 |
| AI 行为风控 | 短时速答中出现连续极端反差，或与历史有效测评相比出现异常反转并伴随反常摆动 → AI 立即终止本次测评；不生成报告/头衔/星钥，扣除次数；**管理员账号除外** |
| 公开成员光谱 | `/Mbti/Spectrum` 与首页展示区；只展示用户选择公开的用户名、头衔、类型、稀有度、标语与点亮日期 |
| 用户数据权利 | `/Mbti/Me`：佩戴/切换头衔、设置可见范围、导出全部测评数据（JSON）、一键删除全部测评数据（**本人端即时不可恢复，不重置本周已用次数；管理员为安全审计保留受限记录**，见第 18 节） |
| 隐私与免责 | `/Mbti/Privacy`、`/Mbti/Disclaimer`：完整隐私声明与免责声明，开始测评前必须阅读并勾选同意 |
| 管理员控制台 | `/Admin/Mbti`：总览、记录检索与详情抽屉、逐题作答、AI 日志原文、Token/成本、配额、全局设置、CSV 导出、管理员授予头衔、备注、撤回/恢复、永久删除 |
| 首页宣传 | 首页新增带动画的 EIDOLON 宣传区与实时成员光谱预览；导航与页脚加入入口 |
| 高级视觉与动效 | 独立 **Aether FX** 动效层（`eidolon-fx.css` / `eidolon-fx.js`）：星轨粒子、极光帷幕、景深视差、3D 卡片与鼠标高光、星尘光标、入场编排、流光进度；移动端、`prefers-reduced-motion` 与打印自动降级 |

设计关键词：深空靛蓝 / 极光紫青金 / 玻璃拟态 / 星图轨道 / 衬线中文标题 / 编辑级衬线数字（Cinzel · Cormorant Garamond）/ Aether FX 动效与 `prefers-reduced-motion` 降级。首页、着陆页、答题页、报告页、成员光谱、我的星图、管理控制台均有独立视觉层级；答题页为 `Layout=null` 的沉浸式无干扰界面。

---

## 2. 测评规则与题量

| 版本 | 组成 | 预计用时 | 入口条件 |
| --- | --- | --- | --- |
| 标准版 · 星轨速测 | 40 道主轴题（每轴 10 题，覆盖 4 个面向）+ **4 道注意力校验** = **44 题** | 约 5–8 分钟 | 本周基础机会 |
| 完整版 · 深空全析 | 80 道主轴题（每轴 20 题，每面向 5 题）+ **8 道注意力校验** = **88 题** | 约 12–18 分钟 | 本周基础机会 |
| AI 智能体 · 超维共创 | 30 分钟 **44 题**（16 MBTI + 24 交叉体系 + 4 校验）；40 分钟 **60 题**（20 + 36 + 4）；50 分钟 **76 题**（24 + 48 + 4，另最多 2 道边界追问）；三档均**预载 3 题**；开始前必须完成前情探索 | 30 / 40 / 50 分钟为**参考用时**（不设倒计时） | 完成过基础版并持有未使用、未过期的 AI 星钥；管理员直通 |

- 边界追问不额外消耗机会；单次最多 2 题（后台可调 0–4）。
- 中途离开会自动保存；再次点击任意模式会回到未完成的同一场测评，不重复消耗次数（同一用户同时只能有一场进行中的测评）。**单场测评自开始起超过 1 小时未完成会被自动撤回**（详见第 17 节）：记录保留、不生成报告/头衔，占用的配额与 AI 星钥释放。
- AI 模式答满最低题数（30 分钟档 14 题、40 分钟档 20 题、50 分钟档 26 题）后可选择「提前生成报告」；**参考时间到点不会自动交卷或停止作答**，你仍可按自己的节奏继续；系统另行保留 1 小时安全上限（到点仍未完成则自动撤回并释放本次配额 / 星钥）。
- AI 智能体题量已在 V1.0.4 扩容、V1.0.5 调整为 30 / 40 / 50 分钟（详见第 19、20 节）：三档各含 4 道注意力校验；交叉体系题按比例从 50 题池中不重复抽取，方向与目标分布沿用第 19 节。
- **过程不泄露**：`GET /api/mbti/sessions/{id}/state` 与答题接口只返回公开题目文本、序号、总题数与进度；不返回维度、方向、得分、边界判断或可信度。题目 key 为随机 GUID；测试过程中界面也不展示任何当前测算数据。此点已由自动化安全测试断言。

### 注意力校验 2.0（V1.0.2）

- 注意力题库由 2 题扩容为 **16 题**（`Data/mbti-core-bank.json` 的 `attention` 数组，`ATT-01`–`ATT-16`），其中 `ATT-01`–`ATT-08` 标记为 `standard:true`。
- 各版本用量：标准版从标准池随机取 **4** 题；完整版用全池随机取 **8** 题；AI 智能体三个时长档（30 / 40 / 50 分钟）各随机取 **4** 题。同一场测评内不重复。
- 16 题混合 4 类设计：阅读状态确认（如「我此刻正用眼睛读着屏幕上的中文」）、题面指令陷阱（如「做这道题时，我选择第二个选项“比较不同意”」）、不可能/自指题（如「此刻我正倒立着看屏幕」）、常识与反向陷阱（如「我坚信太阳每天都是从西边升起来的」）。期望选项值覆盖 **1–5**，不再只集中在两端；每场随机结果至少包含一道指令陷阱题、一道期望 1 与一道期望 5 的题，避免被“固定选 5 或固定选 1”猜中。
- 注意力题仍**不计入 MBTI 各轴得分**，只参与作答质量 / 可信度评估；选错不会在测试过程中提示，也不会单独触发终止，只影响 `ValidityScore` 与 `confidenceFactor`。
- 所有题量文案已同步：着陆页模式卡、开始确认弹窗、首页宣传条、`/Mbti/Me` 与 `/Admin/Mbti` 设置说明、隐私 / 免责声明、校验脚本与本文档。V1.0.2 之前的旧截图/旧文档若出现 42/84 或“2 道校验”，均以本节的 44/88 与 4/8 为准。

### 计分与可信度

- 5 点同意度：1 非常不同意 … 5 非常同意。主轴题按 `(value - 3) × direction × 权重` 计入相应轴线，反向题以 `direction = -1` 处理。
- 边界判定：初步某轴 `LeftPercent` 在 **42%–58%** 之间即触发追问；服务端按“离 50% 最近”优先，最多取 `MaxFollowUps` 个轴。
- 追问方向与当前倾向相反，用于检验边界；追问计分权重为 **1.7**（普通题 1.0）。
- 作答质量权重（每题）：
  - 服务端用时 `< 600 ms` → 权重 0.25（`too_fast`）；`< 1200 ms` → 0.65（`fast`）；`> 180 s` → 0.8（`long_pause`）。
  - 注意力校验题不计入人格分；未通过会写入标记并降低整体可信度。
  - 连续相同选项/规律化作答：最长连续或同选项占比超阈值时，相关题权重 × 0.55，并降低可信度。
  - 作答变异度过低（几乎全选中立）会降低可信度。
- 整体可信度 15–100：≥85「高可信」、≥70「中可信」、否则「低可信 · 仅供参考」。最终得分会按信心系数向 50% 适度收缩，避免低质量作答产生过度鲜明的结论。
- **重要边界**：这里的可信度是作答过程质量的统计信号，不是测谎，也不判断诚信；无法识别所有不真实作答。报告与免责声明中均有明确说明。

### AI 行为风控与异常终止（`eidolon-integrity-v1`）

> 目的：对“短时间内的极端反差 / 与历史有效作答相比的异常反转”进行自动风控，AI 有权直接终止测试并扣除次数。**管理员账号完全不适用**（`isAdmin` 或 `session.IsAdminBypass` 为真时跳过全部评估）。

- **何时评估**：每次提交答案并保存后，仅对非管理员会话评估；至少需要 8 个 MBTI 主轴答案（不含注意力题、追问）。未满 8 题永不终止。
- **“短时间内”定义**：非注意力、非追问的已答题目中，服务端平均作答用时 `≤ 1600 ms`，或 `≥ 55%` 的题目 `< 1200 ms`（服务端 `ResponseMs`；客户端用时不上报参与该判定）。
- **条件 A · 本次极端反差**（同时满足）：
  1. 原始选项同时出现低端（`≤2`）与高端（`≥4`），即确实在两端之间大幅摆动；
  2. 按题目 `direction` 校正后的方向值 `d = (value - 3) × direction` 中：
     - 相邻两个 MBTI 答案均为两极（`|d| = 2`）且方向相反（`+2 ↔ -2`）的“极端翻转”至少 **3 次**，且 `极端翻转数 × 3 ≥ (MBTI 答案数 - 1)`（约占相邻对 ≥1/3）；**或**
     - 前半段与后半段的方向均值强反转：`|前半均值| ≥ 1.0`、`|后半均值| ≥ 1.0`、符号相反、差值 `≥ 2.2`。
- **条件 B · 跨场次异常**（同时满足）：
  1. 存在最近一次**有效完成**的基线：`Status=completed`、`!IsVoided`、`ValidityScore ≥ 70`、`MbtiType` 为 4 字母；不拿低可信或已终止的场次当基线；
  2. 本次当前作答在至少 **2 个维度**上与基线类型方向显著相反（每轴至少 2 个当前 MBTI 答案，当前方向均值 `≥ 0.75` 且与基线字母相反）；
  3. 同时存在反常证据之一：本次极端翻转 `≥2`、半场反转、或同一道题（`BankItemId` 相同）与基线出现至少 2 次强反转（`curD × prevD < 0` 且 `|curD - prevD| ≥ 2.5`）；
  4. 仍须满足“快速作答”与 8 个 MBTI 答案门槛。
- **判定结果**：`Status="terminated"`，`Stage="terminated"`，写入 `TerminatedAtUtc`、`TerminationCode`（可为 `rapid_contradiction`、`cross_session_anomaly` 或两者）、`TerminationTitle`、`TerminationReason`、`TerminationEvidenceJson`（仅管理员可见的量化证据）；清空当前题与待追问，保留全部已答题目供审计/导出。
- **后果**：不生成报告/头衔/AI 星钥；基础版已占用的本周次数不返还；AI 版星钥已消耗且不返还，并补扣 1 次本周基础次数（`CountsTowardQuota=true`，所以 `used` 可能大于 `limit`，超出部分在下次周重置清零）。管理员可**撤回**记录以释放本次扣次（若为 AI 版星钥仍不恢复），或恢复记录使扣次重新生效，亦可永久删除。
- **玩家提示链路**：开始确认弹窗新增「AI 行为风控提示」并写入同意勾选文案；答题页底部常驻风控说明；触发后 `answer` / `state` / `finish` 返回 `terminated=true + terminatedUrl`，`mbti-test.js` 立即跳转 `/Mbti/Terminated/{publicId}`；`/Mbti/Test/{id}` 与 `/Mbti/Report/{id}` 对终止记录也会重定向至说明页；`/Mbti/Me` 的探索记录显示「本次探索已终止 · 次数已扣除」；着陆页状态胶囊提示「最近一次探索被 AI 风控终止」；`/Mbti/Privacy` 第 06 章与 `/Mbti/Disclaimer` 第 05 章同步新增规则说明（`#integrity`），终止页提供 `chris_hopper@qq.com` 复核入口。
- **管理员端**：记录列表新增「AI 风控终止」状态筛选与红色状态徽标；总览 KPI 显示终止数；详情抽屉显示终止摘要、后果、判定代码与可展开的量化证据（平均用时、快速占比、极端翻转、半场差、反转轴、同题翻转、基线类型等）；CSV 导出新增终止时间/代码/判定/原因/扣次/星钥列；`terminatedSessions` 纳入 dashboard 统计。管理员仍可备注、撤回/恢复、永久删除与授予头衔。
- **误判与复核**：这是统计性的行为风控，不是对人格/诚信的定性；具体阈值不对外公开。被终止玩家可在终止页查看摘要并邮件申请复核；管理员核对量化证据后可用「撤回记录」释放次数，并在管理员备注记录依据。当前没有后台开关可禁用风控（管理员账号天然豁免）。

### 多体系交叉推演（仅 AI 模式）

- **大五**：E ← EI、O ← N 偏好、A ← F 偏好、C ← J 偏好；N（情绪敏感性）由独立 BIG_N 题项测量。属于交叉映射，非 NEO-PI-R。
- **DISC**：8 道行为风格题（D/I/S/C 各 2 题），含对比权重。
- **九型**：基于 MBTI 类型与本次作答综合的启发式 Top 3 倾向与侧翼；明确标注非标准量表。
- **霍兰德**：6 道兴趣自评题（RIASEC 各 1 题），输出兴趣代码与六维分数。
- **依恋**：焦虑 / 回避各 3 题（含反向题），输出四类依恋倾向与两维分数。
- 以上结果均带 `Note` 注明局限；报告页设独立免责说明。

---

## 3. 路由与页面

| 路由 | 说明 |
| --- | --- |
| `GET /Mbti` | 着陆页 / 宣传页；登录后显示配额、星钥状态、进行中测评、最新报告；开始前弹出确认层（时长、同意） |
| `GET /Mbti/Test/{publicId}` | 沉浸式答题页（仅本人；管理员访问会转控制台） |
| `GET /Mbti/Report/{publicId}` | 完整报告（仅本人或管理员；支持打印/PDF 与分享文案复制，文案包含主域名入口 `https://chris-hopper.org/Mbti`） |
| `GET /Mbti/Terminated/{publicId}` | AI 风控终止说明页（仅本人或管理员；含判定摘要、次数扣除后果、复核邮箱与规则说明） |
| `GET /Mbti/Me` | 我的星图：头衔、可见范围、历史、配额、数据导出/删除 |
| `GET /Mbti/Spectrum` | 公开成员光谱；支持按四维字母筛选与搜索 |
| `GET /Mbti/Privacy` | 完整隐私声明（12 章） |
| `GET /Mbti/Disclaimer` | 完整免责声明（9 章，`#ai` 与 `#integrity` 锚点） |
| `GET /Admin/Mbti` | 管理控制台；`?session={publicId}` 自动打开记录详情抽屉；`#sessions/#users/#ai/#settings` 保留 Tab |
| `GET /Admin/Mbti/Session/{publicId}` | 重定向到 `?session=` 管理详情 |

### 用户 API（`/api/mbti`）

- `GET overview` — 登录状态、配额、进行中测评、星钥、最新报告、历史、头衔、展示设置
- `POST sessions` — `{ mode, targetMinutes?, consent }`；返回 `publicId` 或 `resumed:true`
- `GET sessions/{publicId}/state` — 当前题与进度（无分数）
- `POST sessions/{publicId}/answer` — `{ questionId, value, clientMs? }`；可能返回下一题、`done + reportUrl`，或 `terminated:true + terminatedUrl + termination + quota`
- `POST sessions/{publicId}/finish` — AI 模式提前生成报告（需达到最低题数）
- `GET sessions/{publicId}/report` — 报告 JSON（仅本人或管理员）；终止记录返回 `code=terminated` 与 `terminatedUrl`，不含报告
- `POST me/profile` — `{ equippedTitleId?, visibility? }`
- `GET me/export` — 导出本人全部测评数据（JSON 附件）
- `DELETE me/data` — 从本人端永久删除全部测评数据（会话/报告/头衔软删除、同意与展示设置清除；逐题答案、AI 日志与配额行保留给管理员审计）；**不重置本周已用次数**，不删除站点账号

### 管理 API（`/api/mbti/admin`，全部要求管理员会话）

- `GET dashboard`、`GET sessions`、`GET session/{publicId}`
- `POST settings`、`POST quota`、`POST quota/reset`
- `POST session/{publicId}/note`、`POST session/{publicId}/void`、`DELETE session/{publicId}`（永久删除）
- `POST user-title`（授予/更新管理员自定义头衔并佩戴）
- `GET export/sessions|tokens|ai-logs|answers`（CSV，带 UTF-8 BOM）
- 非管理员访问返回 403；未登录用户页面会重定向到登录。

---

## 4. 配额与星钥逻辑（精确规则）

- 周期：**北京时间自然周**（周一 00:00 至下周一 00:00），由 `MbtiClock.WeekStartUtc` 计算。
- 有效上限：`MbtiUserQuotas.WeeklyLimitOverride ?? MbtiSettings.WeeklyLimit`；管理员不受限（`unlimited=true`）。
- 已用次数：本周开始或管理员最近一次「重置本周」之后创建的、`CountsTowardQuota=true`、未撤回且未被用户删除的测评；被 AI 风控终止的非管理员场次同样计入（AI 版在终止时补扣 1 次）。用户自行删除测评数据不会释放次数。
- 管理员可设置全局默认 `WeeklyLimit`（0–100），也可对单个用户设置覆盖值（0–1000，留空=继承）。`0` 表示暂停基础机会（管理员仍不受限）。
- 重置本周：给该用户写入 `LastResetAtUtc=now`；从此之后新开始的基础测评才计数，历史报告/头衔保留。
- 完成标准版或完整版时写入 `AiUnlockExpiresAt = now + AiUnlockDays`（默认 7 天，可在后台调 1–90 天）。
- AI 模式开始时，非管理员必须持有「未使用且未过期」的星钥；开始时立即标记已使用。**正常完成**不占用基础次数；若被 AI 行为风控异常终止，则本次仍会额外扣除 1 次本周基础次数（`CountsTowardQuota=true`），星钥不返还、不生成新的星钥。
- 撤回记录：头衔立即从光谱隐藏、配额占用释放（含 AI 风控终止记录的扣次）；恢复后头衔不会自动重新佩戴（用户可在「我的星图」重新选择），终止记录恢复后本次扣次重新生效。
- 超时自动撤回（单场开始满 1 小时仍为进行中）：记录标记 `IsVoided=true`、`VoidSource='timeout'`，不生成报告或头衔，释放占用的本周基础次数；若为 AI 场且原星钥仍在有效期内且未被其他测评占用，则把 `AiUnlockUsedByPublicId` 还原为空，让同一枚星钥可再次使用。管理员可在记录抽屉点「恢复记录」：普通场重新占用配额并重新计时 1 小时；AI 场重新占用星钥、重新计时 1 小时；若 AI 星钥已过期或已被占用则拒绝恢复。
- 永久删除：连同报告、答案、AI 日志、头衔一起删除，不可恢复；若删除的是当前佩戴头衔，系统会自动回退到剩余可用头衔（或清空佩戴）。
- 删除我的测评数据（用户侧）是**不可恢复的用户端隐藏**：给会话与头衔写入 `UserDeletedAtUtc`、取消佩戴、删除展示设置与同意记录；逐题答案、AI 日志、头衔记录与配额行不物理删除，管理员仍可查看审计；本周已用次数不重置，管理员对用户的专属覆盖也保留。详见第 18 节。
- 账号被管理员删除时：`AdminController.DeleteUser` 会调用 `MbtiService.DeleteMyDataAsync`，从本人端移除测评数据；管理员侧的审计记录仍保留。
- 管理员账号自带 `IsAdminBypass=true`，其测评不占配额、AI 模式不需要星钥，且**完全不适用 AI 行为风控终止规则**；管理员仍会产生报告/头衔，可用于运营演示或自测。

---

## 5. 数据存储与隐私

- 使用独立 SQLite 文件：默认 `App_Data/mbti.db`（`Mbti:DatabasePath` 可改），由 `MbtiDbContext` 管理；**不修改**现有 `PersonalSite.db` 与 Turso 表结构。
- 表：`MbtiSettings`、`MbtiSessions`、`MbtiAnswers`、`MbtiProfiles`、`MbtiTitleAwards`、`MbtiUserQuotas`、`MbtiConsents`、`MbtiAiLogs`、`MbtiLocalAccounts`（仅本地演示登录）。
- **生产云快照（2026-12-19 新增，解决容器重启丢数据）**：`MbtiTursoSnapshotStore` 在每次 MBTI 数据库 `SaveChangesAsync` 成功后，把 SQLite 整库（含所有用户的作答、报告、头衔、AI 日志、同意与配额）做 gzip 压缩并以 base64 分块写入站点 Turso 的专用表 `MbtiDbSnapshotMeta` / `MbtiDbSnapshotChunks`（最长保留最新一个版本）；应用启动时先调用 `RestoreAsync`，若云端存在快照则校验 gzip + SQLite 文件头后覆盖本地 `App_Data/mbti.db`，再执行 bootstrap。云快照失败只记录 `ILogger` 警告，不阻塞本地作答与写入。
- 首次启动会 `EnsureCreated` 并种入默认设置；`MbtiBootstrapService` 初始化。
- 题目/文案数据文件：`Data/mbti-core-bank.json`（80 主轴 + **16 注意力校验** + 8 追问）、`Data/mbti-cross-bank.json`（50 题：大五 12、DISC 16、霍兰德 12、依恋 10）、`Data/mbti-types.json`（16 型头衔与四章解读）。这些文件通过 `MyPersonalWebsite.csproj` 的 Content 项随发布复制，运行期从 `ContentRoot/Data` 读取。若手动改题/改文案，请保持结构并通过 `scripts/validate_mbti_*.py` 校验。
- 用户可见：`/Mbti/Me` 可导出 JSON、删除全部测评数据（删除后本人端即不可恢复且不重置本周次数）；`/Mbti/Privacy` 完整说明数据类别、AI 处理、公开字段、留存、权利与管理员审计保留等。
- 公开光谱只展示用户选择可见的头衔与基础资料；完整报告、逐题答案、得分、可信度明细、AI 对话始终仅本人与管理员可见。
- 管理员操作：可查看详情、添加备注、撤回/恢复或永久删除记录、授予自定义头衔、调整配额/星钥规则、查看 Token/费用与 AI 原文日志。关键管理操作由 `ILogger` 记录到服务器日志。
- 日志/留存：`DataRetentionDays` 为隐私说明的参考天数，**不会自动删除历史数据**（后台界面与隐私声明均明确注明）；管理员可依规删除记录。
- **联系邮箱**：`chris_hopper@qq.com`。已同步更新隐私声明、免责声明、资源申请页、验证游戏隐私说明中的公开联系邮箱，以及各邮件服务的后台通知收件地址与管理员提示文案；既有的 QQ 号 `2908685235` 与微信号 `Chris_hopper` 属于不同联系方式，保持不变。

### 部署注意

1. **持久化 `App_Data/` 与云快照**：生产环境（非 Development）在检测到 Turso URL + Token 时会**自动启用** MBTI 云快照，无需挂载持久磁盘；启动时从 Turso 恢复，因此 Render 等临时容器重启/重新部署后仍能看到全部用户的历史测评记录。若要显式关闭/开启，可设置 `Mbti:EnableCloudBackup=false|true`；也可用 `Mbti:BackupUrl` / `Mbti:BackupToken` 指定独立的快照库（默认复用 `Mbti:BackupUrl ?? TURSO_DATABASE_URL ?? Turso:Url`，Token 同理）。若生产既无持久盘又未配置 Turso，则仍会退回易失的本地 SQLite，重启会丢数据。此文件未包含在代码仓库交付中，首次启动自动创建。
2. **DataProtection 密钥**：Windows/开发环境写入 `.dataprotection-keys/`；Linux 生产优先 `/app/keys`，不可写时回退系统临时目录。若使用多实例部署，请确保密钥环共享，否则 Session 不互通。
3. **Https**：生产环境依赖既有反向代理/平台 HTTPS；Session Cookie 设为 `HttpOnly`、`SameSite=Lax`。

---

## 6. AI 接入与回退

- 配置来源（按优先级）：环境变量 → `appsettings.json`。
  - `DEEPSEEK_API_KEY`（或 `DeepSeek:ApiKey`）
  - `DeepSeek:ApiUrl` 或 `Mbti:AiApiUrl`（默认 `https://api.deepseek.com/chat/completions`）
  - `DeepSeek:Model` 或 `Mbti:AiModel`
  - `DeepSeek:InputPricePerMillion` / `OutputPricePerMillion`（用于估算成本，默认 2 / 8 元每百万 tokens）
  - 可选：`Mbti:AiQuestionMaxTokens`（出题/追问上限，默认 **800**，范围 800–2000；即使环境变量仍写旧值 320 也按 800 计）、`Mbti:AiReportMaxTokens`（AI 解读上限，默认 **12000**，范围 2000–32000；保留 `reasoning_effort=low` 思考，仍被截断会自动关闭思考重试）、`Mbti:AiTimeoutSeconds`（出题/追问等待上限，默认 75 秒，允许 10–150）、`Mbti:AiReportTimeoutSeconds`（AI 解读等待上限，可选；不填时自动取 `AiTimeoutSeconds × 2`，默认 150 秒、最大 300 秒）、`Mbti:AiProvider=local`（强制本地）
- 无 Key 或 `Mbti:AiProvider=local` 时：`MbtiAiClient.IsLiveEnabled=false`，不会发起网络请求；报告由本地心象推演引擎生成；AI 模式下题目从本地题库按目标/方向/未用面向自适应抽取。
- 有 Key 时：
  - **AI 模式出题**：每道 AI 内容题按目标、建议面向、当前作答线索与已问题目实时生成 JSON 陈述；严格校验，不通过则回退该题到本地题库。
  - **边界追问**：所有模式中，若实时模型可用，会用 AI 生成更具体的二选一情境；失败则用本地追问库。
  - **报告解读增强**：所有模式在最终生成时调用模型润色叙事；结果仅覆盖标题、摘要、侧写、四章与各体系解读文本，**不改变**确定性分数、类型、维度与头衔。返回非法或超时自动保留本地报告。
- **等待上限（2026-12-19 调整）**：AI 解读输出远长于单题出题，过去与出题共用 75 秒上限，且 `HttpClient` 外层上限为 150 秒，深度解读稍慢就会被提前判超时并回退本地。现在拆分为：
  - 出题 / 追问：`Mbti:AiTimeoutSeconds`，默认 75 秒，范围 10–150 秒；
  - AI 解读增强：默认 = 出题上限 × 2（**75 秒 → 150 秒**），可由 `Mbti:AiReportTimeoutSeconds` 单独覆盖，范围 10–300 秒（旧上限 150 秒的 2 倍）；
  - `HttpClient.Timeout` 同步放宽到 330 秒，避免外层先于解读超时取消；
  - 超时日志会记录耗时与上限秒数，错误信息为「AI 请求超时（超过 N 秒）」；超时后的安全回退逻辑保持不变。
- AI 调用审计：每次实时调用记录 `Step`（question / followup / report）、Provider、Model、prompt/completion tokens、估算成本、延迟、成功/失败、错误信息、请求与响应原文（截断存储）；Token 与成本无论成功与否均如实累计。
- 成本公式：`promptTokens / 1,000,000 × InputPrice + completionTokens / 1,000,000 × OutputPrice`。本地兜底调用记录 `provider=local`、0 Token。
- 模型密钥只在服务器配置中；后台仅显示模型名、端点主机与单价，不回显 Key。

### AI 出题/追问 100% 回退修复（2026-12-19 晚）

**线上现象**：一场 AI 智能体 15 分钟测评共 41 次实时调用，40 次「智能出题」失败、仅 1 次成功。失败记录均显示 `deepseek-v4-pro`、延迟 3.5–5.7 秒，Tokens 约 665→911、费用 ¥0.0032–0.0037，且仍消耗额度。

**根因**：DeepSeek V4 默认开启思考模式（未传 `thinking` / `reasoning_effort` 时），且**思考 token 与正文一起计入 `max_tokens`**。旧配置 `Mbti:AiQuestionMaxTokens=320` 被思考过程耗尽，模型未留下合法正文；`MbtiAiClient` 仍把 HTTP 成功计入 tokens/费用，随后出题校验失败并静默回退本地题库。按 2/8 元每百万 tokens 反推，失败调用每次约产出 312–323 个 completion tokens，正好撞上 320 上限；同一场 41 次调用 = 38 道 AI 出题 + 2 道 AI 追问 + 1 次报告增强，报告调用预算 3000 且保留思考模式，所以只有它成功。

**修复**（不改分数、报告结构、费用口径；token 与成本仍如实记账）：

- 出题 / 追问：`MbtiAiClient.CompleteJsonAsync(..., disableThinking: true)` 会发送 `thinking: {"type":"disabled"}`，关闭 DeepSeek V4 思考模式；`max_tokens` 默认 800（配置低于 800 时按 800 计，最高 2000）。单题/追问延迟应从数秒降至亚秒级，费用也显著下降。
- 报告解读（第一次修复时）：保持思考模式（不传 `thinking`）、`max_tokens=3000` 与 150 秒（最大 300 秒）等待上限不变；随后线上在长报告上出现思考 token 耗尽 3000 额度的问题，见下文「AI 报告解读被截断修复」。
- 出题校验：系统提示新增「陈述句必须为 12–86 个字符、只写一句、不要换行」，降低长度超限/换行导致的校验失败。
- 诊断增强：客户端记录 `finish_reason`；当正文为空且 `finish_reason=length` 时，错误明确写为「模型输出被截断（finish_reason=length，max_tokens=N）」；出题调用若被截断也会在后台日志中显示具体原因，而不是笼统的「未通过校验」。
- 配置：`appsettings.json` 的 `Mbti:AiQuestionMaxTokens` 从 320 改为 **800**；`.env.example` 同步。已有的历史失败日志保留；已生成的旧报告仍为本地解读，修复后新开的 AI 场次会实时生效。

**验证**（2026-12-19 晚，隔离库 `App_Data/mbti-ai-question-test.db` + mock）：`scripts/test_ai_question_fix.py` 先跑通 5 分钟 AI 模式（27 次作答：22 出题 + 1 追问 + 1 报告），随后完整复刻线上 15 分钟场景（44 次作答：38 出题 + 2 追问 + 1 报告增强，共 **41 次 AI 调用**）。两次结果均：出题/追问 **40/40 成功、0 失败**（5 分钟场为 23/23）；mock 收到的出题请求均为 `thinking=disabled`、`max_tokens=800`、`response_format=json_object`；报告请求当时保持 `thinking=null`（思考开启）、`max_tokens=3000`；最终报告 `engine=deepseek`、`engineLabel=DeepSeek 深度共创`，五体系解读与 mock 标题成功合并。线上修复前同一 15 分钟场景为 **40 失败 / 1 成功**。

### AI 报告解读被思考 token 截断修复（2026-12-19 深夜）

**线上现象**：用户在 21:09 的 `Amber 报告解读` 调用中看到失败：`deepseek-v4-pro`、Tokens `4,544`（prompt `1,544` → completion `3,000`）、延迟 `32.6 s`，错误为「模型输出被截断（finish_reason=length，max_tokens=3000），未生成正文」。

**根因**：DeepSeek V4 Pro 在未显式指定 `thinking` / `reasoning_effort` 时默认开启**高强度思考**，且官方文档明确「思考 token 与正文共用 `max_tokens`」；同时 `temperature` 在思考模式下不生效。报告解读的 prompt（结构化事实 + 字数要求 + JSON schema）本身很长，旧预算 `3000` 全部被推理 token 吃光，正文为空，报告只能回退本地。此前出题/追问已关闭思考并成功，但报告路径仍保留默认 high 思考，属于这次长报告失败的直接原因。

**修复**（不改分数、类型、头衔与报告字段校验，失败仍安全回退本地）：

1. `MbtiAiClient.CompleteJsonAsync` 新增可选 `reasoningEffort` 参数，可向请求写入 `reasoning_effort`；报告解读首次调用传 `reasoning_effort: "low"`（`thinking` 不传）。出题/追问继续用 `thinking: {"type":"disabled"}`。
2. 报告预算默认 `Mbti:AiReportMaxTokens` 从 **3000 → 12000**（`Math.Clamp(2000, 32000)`；仍可由环境变量覆盖）。`appsettings.json` 与 `.env.example` 同步。
3. 客户端把任何 `finish_reason=length` 都视作失败并写明错误：正文为空 →「未生成正文」，正文非空 →「JSON 不完整」，不再把截断的半截 JSON 当成功。
4. 若报告首次调用仍返回 `finish_reason=length`，服务端自动做一次**关闭思考的重试**（`thinking: disabled`，`max_tokens = max(配置值, 6000)`）；两次调用都会真实计费，审计日志合并记录两次的 prompt/completion tokens、费用与延迟；报告仅成功合并一次。
5. 未改变 `Mbti:AiReportTimeoutSeconds`（默认 150s，最大 300s）与 `HttpClient.Timeout=330s`，报告仍可用 `reasoning_effort=low` 在长超时内完成。

**验证**（隔离库 `App_Data/mbti-reportfix-test.db` + `scripts/mock_ai_server.py`）：

| 场景 | 配置 | mock 行为 | 结果 |
|---|---|---|---|
| 正常新默认（推荐上线配置） | 不覆盖 `AiReportMaxTokens` | 正常返回报告 JSON | 一次调用成功。mock 记录 `kind=report, maxTokens=12000, thinking=null, reasoningEffort=low`；报告 `engine=deepseek`/`DeepSeek 深度共创`，管理员日志 `success=true`，Tokens `1680 → 1280` |
| 旧环境仍显式配置 3000 + 思考耗尽 | `Mbti__AiReportMaxTokens=3000` | `MOCK_AI_REPORT_TRUNCATE_THINKING=1`：思考开启时返回 `finish_reason=length`、空正文 | 首次 `maxTokens=3000, reasoningEffort=low` 失败 → 自动 `maxTokens=6000, thinking=disabled` 重试成功；mock 记录 2 次报告调用；最终报告 `engine=deepseek`；管理员日志 `success=true`，合并 Tokens `prompt=3360, completion=4280, total=7640`（1680+1680 / 3000+1280），用户侧无失败回退 |

**边界与上线说明**：

- 现有历史的失败报告不会自动重生成；修复只影响新完成的报告 `report` 阶段。
- 若首次和非思考重试都失败，仍回退本地报告，不阻塞交卷；日志会写「首次输出被截断；非思考重试…」便于管理员排查。
- 线上请确认环境变量未把 `Mbti__AiReportMaxTokens` 固定成旧值 3000；即使固定，自动重试也能成功，但建议改为 `12000` 或直接移除覆盖，让新默认生效。
- 重新部署 ASP.NET 应用后生效；`appsettings.json` 的修改随构建发布。无需数据库迁移。

### 已完成的实时 AI 验证

由于当前工作区未提供真实 DeepSeek Key，额外编写了 `scripts/mock_ai_server.py`（本地 OpenAI 兼容模拟服务）并用独立测试库验证了完整实时链路：

- `scripts/test_mbti_live_ai.py` 覆盖：
  - AI 模式全实时出题：5 分钟档为 22 道 AI 生成的内容题 + 1 次实时追问 + 1 次报告增强，共 24 次调用（4 道注意力题来自本地题库，不经模型）；确认 `engine=deepseek`、mock 章节与五体系解读合并、Tokens/成本/日志与原文入库、后台按用户汇总。
  - 标准版本地出题 + 实时追问/报告增强（`engine=deepseek`，仅报告阶段与追问进入日志）。
  - 模拟上游 503 → 自动回退本地题库/本地报告，所有失败调用有日志，`engine=local`，测试后清理失败标记。
- 全部通过。真实 DeepSeek Key 的接入路径与此相同；若上游模型/接口有差异，失败会自动回退本地引擎，不影响用户完成测评。

#### AI 解读超时专项验证（2026-12-19）

`scripts/mock_ai_server.py` 新增可选环境变量 `MOCK_AI_REPORT_DELAY`（仅模拟慢速报告调用），配合 `scripts/test_ai_report_timeout.py` 在隔离实例上验证：

| 场景 | 配置 | 模拟报告耗时 | 结果 |
|---|---|---|---|
| 旧行为会误回退（默认 75s） | `AiTimeoutSeconds=10`，未设置报告超时 → 报告自动取 20s | 12s | 等待约 **12.0s** 后成功，`engine=deepseek`、章节为 mock 内容，报告日志 `success=true`、`latencyMs≈12005` |
| 真超时仍正确回退 | `AiTimeoutSeconds=10`、`AiReportTimeoutSeconds=10` | 12s | 10.0s 时超时；日志 `success=false`、`error="AI 请求超时（超过 10 秒）"`；报告保留本地标题/正文，`engineLabel="DeepSeek 出题 + 心象推演解读"`，未合并 mock 内容 |
| 最大等待翻倍 | `AiTimeoutSeconds=150`（旧上限），未设置报告超时 | —（仅读配置） | `timeoutSeconds=150`、`reportTimeoutSeconds=300`（旧上限 150s 的 2 倍） |
| 默认配置 | 主站默认配置 | —（仅读配置） | `timeoutSeconds=75`、`reportTimeoutSeconds=150`；管理台「AI 引擎状态」卡片同步显示这两项 |

> 说明：AI 模式下的 `engine` 表示整场测评是否调用过实时模型（出题/追问可能仍为 DeepSeek）；`engineLabel` 与报告日志能区分最终解读是否成功由实时模型增强。

---

## 7. 管理员控制台

入口：`/Admin/Mbti`（管理员登录后）；也从 `/Admin/Dashboard` 的「人格星图 · 控制台」卡片或导航进入。

- **总览**：10 张 KPI（测评总数、完成率、平均可信度、本周活跃探索者、AI 场次、实时调用、Token 总量、估算成本、公开头衔数、可用星钥数）、近 14 天测评/Token 趋势（SVG 柱+折线，可切换指标、hover 提示）、模式分布环形图、AI 引擎状态（实时/本地兜底清晰区分）、最近记录与最近日志；「测评总数」副文案包含 `终止 N` 计数（`stats.terminatedSessions`）。
- **测评记录**：关键词（用户名/记录 ID/MBTI/头衔）、版本、状态（含 **AI 风控终止**）、每页条数筛选与服务端分页；点击行或「详情」打开右侧抽屉。终止记录行有红色高亮与「本次次数已扣除」标记。
- **详情抽屉**：报告摘要、四维、有效性、多体系、AI 解读章节、逐题作答（搜索、只看异常、管理员全量答案/用时/权重/异常原因/效度与追问标记）、AI 调用日志（请求/响应原文、Token/成本/延迟/错误）、管理员备注、头衔授予记录；操作：查看完整报告、导出本场作答 CSV、编辑备注、授予自定义头衔、撤回/恢复、**永久删除**。**终止记录**展示「终止摘要」：终止标题/原因、终止时间、已作答题数、扣次/星钥/报告后果，以及可展开的量化证据（平均用时、快速占比、极端翻转次数、半场均值差、反转维度数、同题强反转、基线类型/可信度、完整证据 JSON）；操作区变为「查看玩家终止说明」。
- **配额与用户**：按用户覆盖周上限（留空继承全局、0 暂停、1–1000）、备注、重置本周已用、授予头衔；显示有效上限、本周已用/剩余、AI 星钥数量与到期、累计测评、来源、最近测评时间。
- **AI 用量与日志**：引擎状态与单价说明、按用户汇总（调用/失败/输入/输出/总 Token/成本/平均延迟）、最近 AI 日志（只看失败、错误展开）、导出 Token/日志/逐题作答/测评记录 CSV。
- **系统设置**：全局周默认、各版本开关、边界追问开关与最大追问数、星钥有效期、公开光谱/首页宣传位开关、新用户默认可见范围、是否允许用户自设可见范围、数据保留参考天数；保存即时生效；包含未保存离开提醒与「还原为已保存值」。
- 授予自定义头衔（`POST /api/mbti/admin/user-title`）会创建/更新一条 `Source=admin` 的头衔，立即佩戴；用户原有 earned 头衔保留，之后可在「我的星图」切回。头衔的展示仍遵守该用户的可见范围。

CSV 说明：均为 UTF-8 BOM；`export/answers` 支持 `?publicId=` 只导出某场；`export/ai-logs` 含错误信息；`export/tokens` 按用户汇总实时模型 Token；`export/sessions` 新增终止时间、终止代码、终止判定、终止原因、是否扣除本周次数、是否消耗 AI 星钥列。查询 `GET /api/mbti/admin/sessions?status=terminated` 可筛出 AI 风控终止记录。

> 另：`/Admin/FeatureNotify` 提供独立的新功能通知信笺（10 个主题，其中「曜夜公告」「节日祝福」是无链接静读主题；按主题渲染铃铛与通知中心），详见第 13 节。

---

## 8. 本地开发、演示与验收

### 启动

```powershell
dotnet build MyPersonalWebsite.csproj
$env:ASPNETCORE_ENVIRONMENT = "Development"
dotnet run --project MyPersonalWebsite.csproj
# http://localhost:5088
```

- 若当前未配置 Turso（`Turso:Token` 为空）且为 Development，则启用**本地演示登录回退**（`MbtiLocalAuthService`）。`/Auth/Login` 会显示演示账号框，并支持 `?demo=admin` / `?demo=demo` 自动填充后登录。
  - 管理员：`admin` / `admin123456`
  - 普通用户：`demo` / `demo123456`
- 这个回退**仅**在 Development 且未配置 Turso 时启用；生产环境配置 Turso 后不会创建/接受演示账号，真实登录沿用站点既有流程（`DataSyncService`）。
- 演示账号数据存于 `App_Data/mbti.db` 的 `MbtiLocalAccounts`，不会进入 Turso 的 `Users`。同样，演示模式下个人资料页 `/Home/Profile` 通过 `MbtiLocalAuthService` 回退显示。
- 当前工作区已保留一份演示数据：`demo` 有 4 场完成的测评（标准版 2、AI 2）与 4 枚头衔，佩戴「奇点辩论家 ENTP」；`admin` 佩戴管理员授予的「星图引路人 ENFJ」；另有一个本地演示账号 **`tester` / `demo123456`**，仅用于验证「管理员可见其他用户数据」——它已完成 1 场标准版（INFP「月海吟游者」，可信度 64，46 题含 2 道追问），本周次数 1/1 已用尽，仍有 1 枚可用 AI 星钥（至 2026-12-26 16:55）。`tester` 与 `demo`、`admin` 一样只存在 Development 本地库，不进入 Turso；当前合计 5 场测评、3 位用户、2 位有测评数据的用户。**验收前已为 demo 重置本周次数（1 次可用）**，以便直接开始一场新测评；`admin` 不受次数与星钥限制。
- 主库不预置 AI 风控终止记录，保持 demo 展示干净。风控验收请在**隔离测试实例**进行：复制主库到 `App_Data/mbti-integrity-test.db`（`scripts/_make_integrity_db.py`），以 `ASPNETCORE_URLS=http://127.0.0.1:5092`、`Mbti__DatabasePath=App_Data/mbti-integrity-test.db` 启动 `--no-launch-profile` 实例，再运行 `scripts/test_integrity.py`；测试结束删除测试库即可，不影响主库。

### 推荐验收路径

1. 打开 `/Mbti`（未登录）→ 查看宣传页、模式卡、16 头衔、成员光谱预览、FAQ、隐私/免责入口。
2. `/Auth/Login?demo=demo` 登录 → 回到 `/Mbti`：看到本周剩余 1 次、最新报告；点击「开始标准版 / 完整版」→ 勾选同意 → 进入沉浸式答题。
3. 答题中：进度条、计时、AI 追问（边界时）、退出暂存、提前生成报告（仅 AI 模式）；页面无任何当前分数/维度展示。
4. 完成 → 报告页：四维、AI 解读、可信度、可打印/复制分享；AI 模式另有六重镜像。
5. `/Mbti/Me`：切换佩戴、修改可见范围、下载 JSON、删除数据（谨慎）；`/Mbti/Spectrum` 与首页验证头衔公开/隐藏。
6. 用 `?demo=admin` 登录 → `/Admin/Mbti`：查看总览、记录抽屉（完整作答与 AI 日志原文）、配额、全局设置；可给用户授予头衔、撤回/恢复或永久删除临时记录。
7. 若配置真实 `DEEPSEEK_API_KEY`，AI 模式与报告解读将自动切换为实时模型；后台总览/日志显示 Token 与估算成本，上游失败自动本地兜底。
8. **风控验收**（在隔离测试实例）：用普通用户快速选择交替极端选项（约 8 题）→ 立即终止、跳转 `/Mbti/Terminated/{id}`、次数已扣；用管理员做同样操作 → 不会被终止；详见 `test_integrity.py`。开始弹窗、测试页底部、Me 历史、后台终止筛选与抽屉均已有对应提示与状态。

### 已经执行的自动化验证（脚本保留在 `scripts/`）

| 脚本 | 覆盖 |
| --- | --- |
| `validate_mbti_core.py` / `validate_mbti_cross.py` / `validate_mbti_types.py` | 题库/类型文案结构、题量、方向平衡、去重等 |
| `test_mbti_e2e.py` | 登录、overview、标准版全流程、AI 5 分钟全流程、管理后台、配额 |
| `finish_demo_journey.py` | 以约 1.32s/题节奏完成演示标准版（可信度 81）与 10 分钟 AI 版（可信度 90），留下高质量演示报告 |
| `test_admin_ops.py` | 设置保存/还原与首页开关、权限 403、AI 未解锁拦截、导出、管理员临时场次永久删除、管理员数据删除+头衔恢复 |
| `test_mbti_live_ai.py` + `mock_ai_server.py` | 实时 AI 出题/追问/报告增强、Token/成本/日志、标准版报告增强、上游失败本地回退 |
| `test_security.py` | 未登录页面重定向、API 权限、IDOR（他人 session 403）、测试中 DTO 字段无分数泄露 |
| `test_integrity.py` | **AI 行为风控**（隔离 5092 测试实例）：快速但一致 → 不终止并完成；8 题极端反转 → `rapid_contradiction` 终止 + 扣次 + 终止页/重定向/API；AI 版终止 → 星钥消耗 + 额外扣 1 次基础次数；跨场次模式 → `cross_session_anomaly`（仅 2 次极端翻转 + 维度反转，未触发本次反差规则）；管理员同样极端模式 → 豁免；后台筛选/证据/CSV/撤回释放与恢复重扣；法律文案与锚点 |
| `scripts/ego/*.mjs` | 桌面与 390px 宽度下的真实浏览器 QA：着陆、模态、答题、退出/继续、提前生成、报告、Me、光谱、法律页、管理各 Tab/抽屉/永久删除 |
| `scripts/ego/fx-*.mjs` | Aether FX 专项 QA：动效层挂载、3D 倾斜/高光、景深视差、报告揭示与数字滚动、更新后的移动端布局、`prefers-reduced-motion` 降级与打印样式 |
| `scripts/ego/final-020-scroll-cue.mjs` | V1.0.2 下滑引导专项 QA：着陆/报告/隐私桌面端、移动端 390px、点击滚动后隐藏、弹窗打开时隐藏与关闭后恢复、旧提示让位、无横向溢出 |
| `scripts/ego/final-021-ai-loading.mjs` | V1.0.2 AI 过渡专项 QA：admin 开 AI 5 分钟、连续 9 题（2 注意力 + 7 普通）、430ms 时加载层/旧题未替换/选项锁定、新题耗时 ≥900ms、无错误、硬删除收尾 |
| `scripts/ego/v103-*.mjs`、`v104-card-check.mjs`、`v105-desktop-check.mjs`、`v106-admin-ai-full.mjs`、`v107-tester-login.mjs`、`v108-viewuser-check.mjs` | **V1.0.3 专项 QA**：390/360 管理台（tabs、会话卡片、筛选、抽屉、用户卡、AI 日志卡）、1440 回归、跨用户数据（`tester` 全流程 + 管理员查看/筛选/抽屉/导出）、`tester` 密码登录与 Me 页、用户卡「查看测评」联动筛选、横向溢出检查 |
| `scripts/tester_journey.py`、`scripts/_add_tester_account.py` | 本地演示第三账号 `tester` 初始化与真实节奏完成标准版（保留本机验证数据；不影响生产） |
| `scripts/test_ai_question_counts.py` | **V1.0.4 AI 题量全流程 QA**（独立 5091 实例 + 隔离测试库）：AI 5/10/15 分钟计划 44/60/76、新配比与方向约束、注意力 4 题不重复、全答后核心题无重复且报告可用、提前生成门槛 14/20/26；自动永久删除测试场次 |
| `scripts/_test_attention_plan.py` | 旧口径（V1.0.2/V1.0.3）临时探针：读取标准 / 完整 / AI 三档 `PlanJson` 验证 44/88/26/34/42、注意力 4/8/4；现已由上一个测试取代 |
| `node --check wwwroot/js/mbti*.js wwwroot/js/eidolon-fx.js` | 前端脚本语法校验（全部通过） |

> `scripts/ego/` 与 `scripts/ego-shots/` 为本次验收的浏览器脚本与截图；可按需删除，不影响站点运行。精选截图已整理到 `docs/screenshots/`（见文末画廊）。

### 关键默认设置（`MbtiSettings`）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| WeeklyLimit | 1 | 每人每周基础测评次数 |
| StandardEnabled / FullEnabled / AiEnabled | true | 各版本开关 |
| FollowUpEnabled / MaxFollowUps | true / 2 | 边界追问开关与单次上限 |
| AiUnlockDays | 7 | 星钥有效期 |
| PublicWallEnabled | true | 成员光谱 |
| HomeBannerEnabled | true | 首页 EIDOLON 展示区 |
| DefaultVisibility | public | 新用户头衔默认可见范围 |
| AllowTitleVisibility | true | 是否允许用户自设可见范围 |
| DataRetentionDays | 365 | 隐私说明参考，不自动删除 |
| PrivacyVersion / DisclaimerVersion | v1.0 | 写入同意记录的版本号 |

---

## 9. 主要文件清单

- 模型：`Models/MbtiModels.cs`
- 服务：`Services/Mbti/`（`MbtiDbContext`、`MbtiQuestionBank`、`MbtiScoringService`、`MbtiReportBuilder`、`MbtiAiClient`、`MbtiService` + `MbtiService.Profile.cs` + **`MbtiService.Integrity.cs`**、**`MbtiIntegrityGuard.cs`**、`MbtiAdminService`、`MbtiCatalog`、`MbtiLocalAuthService`、`MbtiBootstrapService`）
- 控制器：`Controllers/MbtiController.cs`、`MbtiApiController.cs`、`MbtiAdminApiController.cs`、`AdminMbtiController.cs`
- 视图：`Views/Mbti/`（`Index`、`Test`、`Report`、`Me`、`Spectrum`、`Privacy`、`Disclaimer`、**`Terminated`**）、`Views/Admin/Mbti.cshtml`、`Views/Shared/_MbtiHomeShowcase.cshtml`、`_MbtiSpectrumCards.cshtml`；修改 `Views/Shared/_Layout.cshtml`（导航/页脚/Styles section）、`Views/Home/Index.cshtml`、`Views/Home/Profile.cshtml`、`Views/Admin/Dashboard.cshtml`、`Views/Auth/Login.cshtml`
- 前端：`wwwroot/css/mbti.css`、`mbti-test.css`、`mbti-report.css`、`mbti-admin.css`、**`mbti-terminated.css`**；`wwwroot/js/mbti.js`、`mbti-test.js`、`mbti-report.js`、`mbti-admin.js`
- 高级动效层：`wwwroot/css/eidolon-fx.css`、`wwwroot/js/eidolon-fx.js`（由 `Views/Shared/_Layout.cshtml` 全局加载，`Views/Mbti/Test.cshtml` 额外手动引入）；字体 `Cinzel`、`Cormorant Garamond` 经 Google Fonts 按需加载，缺失时回退 `Noto Serif SC` / Georgia
- 数据/图片：`Data/*.json`；`wwwroot/images/mbti/eidolon-hero.jpg`（Agnes 生成的原创主视觉，另有 960px 版本）
- 配置：`Program.cs`、`appsettings.json`、`MyPersonalWebsite.csproj`（新增 `Data/**/*.json` 复制与 MBTI 服务注册；修复 Windows 下 DataProtection 路径导致 Session 500 的问题）

---

## 10. 已知边界与后续建议

- 当前工作区未配置真实 DeepSeek Key，因此默认运行使用本地心象推演引擎（后台会明确标注「本地兜底、Token 消耗为 0」）；配置 Key 后自动切换实时路径。实时路径已用本地 mock 验证，但真实模型的输出质量/延迟/价格以实际服务为准。
- `DataRetentionDays` 仅作隐私说明参考，未实现自动清理后台任务；隐私声明与后台界面均明确说明这一点，如需强制自动到期删除可后续加托管清理任务。
- `AiLogs` 中的请求/响应原文会包含题目与结构化分数，属于管理员可见的运营审计数据；用户删除测评数据后，这些日志仍作为受限审计副本保留给管理员（本人端不再可见/导出）。若部署在共享数据库环境，请限制数据库文件权限。
- 多体系结果中大五采用交叉映射，九型/霍兰德/依恋为轻量采样或启发式推演，非临床/标准全量表；报告与免责声明已反复标注。
- 本地演示登录仅用于未配置 Turso 的 Development 环境；生产环境不会出现演示密码框或演示账号，使用真实站点账号。
- 管理员删除用户时的 MBTI 数据隐藏依赖 `AdminController.DeleteUser`（已接入 `MbtiService.DeleteMyDataAsync(userId)`）；若未来新增其他注销入口，请记得同样调用，或使用 `MbtiAdminService.DeleteSessionAsync` 做真正的硬删除。
- 头衔展示范围对「自己」始终可见（包括私有档案）；公开访客与未登录用户只看到 `public`，登录用户可看到 `members`。这是设计预期。
- **AI 行为风控是确定性本地规则引擎**（`eidolon-integrity-v1`），不调用大模型逐题判案，因此不产生额外 Token/延迟，也不会因模型随机性漂移；它只判断“短时速答 + 多重异常证据”的统计模式，可能误判或漏判。阈值写死在 `MbtiIntegrityGuard`，管理员账号永久豁免，当前没有后台开关；如需调整或增加白名单，可改常量后重新构建。被终止玩家可邮件申诉，管理员可核对量化证据后撤回记录（释放扣次）或永久删除。AI 版终止时已用次数可能超过上限，这是“额外扣 1 次”的直接结果，下次周重置清零。
- Aether FX 全部为渐进增强与纯前端效果：不改变接口、分数、配额、存储或权限；若脚本/字体/Canvas 不可用，页面内容与流程仍可正常使用。具体动效、性能预算与降级规则见第 11 章。

---

## 11. Aether FX · 高级视觉与动效层

> 目标：在原有高水准视觉基础上，把「星云」做成可呼吸的空间，把「高级」落到字体、光、材质与运动节奏上；动效充足，但不挡操作、不拖慢页面、不伤害可读性。

### 11.1 新增文件与加载方式

- `wwwroot/css/eidolon-fx.css`：所有动效样式与页面级覆盖；位于 `_Layout` 的 `Styles` section 之后，因此可以安全覆盖既有 hover/transition 动效；`Test.cshtml` 中紧随 `mbti-test.css` 之后加载。
- `wwwroot/js/eidolon-fx.js`：纯原生 JS、IIFE、无依赖；仅在检测到 `.eidolon-page` / `.eidolon-home` / `.test-shell` / `.mbti-admin` / `.mbti-legal` 时激活。其他站点页面只是加载样式与空脚本，不会启动任何循环。
- 字体：`_Layout` 与 `Test.cshtml` 新增 `Cinzel`（罗马碑铭感的大写标签、章节序号）与 `Cormorant Garamond`（编辑级衬线数字、ENTP 星徽、金额/分数）；中文回退 `Noto Serif SC` / Georgia。

### 11.2 全站级氛围（MBTI 相关页面）

- **极光帷幕**：4 团缓慢漂移的紫/青/金/玫红光晕（`fx-aurora`），叠加在深空背景与内容之间；每个页面按自身层级安全嵌入（报告/着陆为负层，首页/测试/管理台独立控制）。
- **星轨星座粒子**：独立 Canvas `fx-constellation`（非替代原有星空）：粒子上浮/漂移/呼吸闪烁、近距连线、向鼠标聚拢、与指针连线并带柔光；周期性划过流星；报告页只覆盖首屏 hero，列表页/首页/管理台为固定全屏层。答题页不重复挂载第二层全屏粒子，只保留自有 `#testStars` 星空 + 极光/颗粒（见 11.6）。
- **景深视差**（`initParallax`）：鼠标在 hero 或首页展示区内移动时，主视觉图、悬浮类型卡、标题、首页类型卡与粒子层以不同幅度漂移；鼠标移出即平滑回正。
- **星尘光标**：固定暖金柔光 + 细环；进入链接/卡片/选项/按钮时放大；按下时收缩；不替换系统光标。**答题页不启用**；交卷进入报告页及其他页面后恢复（见 11.6）。
- **点击星屑**：在非后台/非法律页点击时，指尖迸发 7–10 颗金/紫/青微粒（测试选项还会额外出现扩散涟漪）。**答题页不启用**点击星屑/涟漪，避免作答时卡顿与干扰。
- **入场编排**：首次进入时一道深空幕帘 + 中央星芒 + 竖向光丝在 0.95 秒内退场；后台控制台不加入场遮罩，保证即开即用。
- **滚动流光**：页面顶部 2px 金→紫→青渐变进度条，随滚动实时延伸。
- **胶片颗粒**：极轻的 SVG 颗粒噪点（opacity ≈ 0.055）缓慢跳动，增加材质感，不夺内容。
- **流光排版**：着陆标题、首页标题、报告大标题、报告星徽、生成中标题采用多段金/紫/青渐变缓慢流动；大数字统一 `lining-nums` 以免「01」被旧式数字误读为「OI」。

### 11.3 页面专属动效

| 页面 | 升级内容 |
| --- | --- |
| **着陆页** | 标题模糊聚焦 + 上浮入场；hero 主视觉缓慢扫光、外圈旋转 conic 光环与呼吸光核；打字机标签栏悬停暂停；三张版本卡 / 16 张头衔卡 / 六体系卡 / 信任卡 / 预览墙卡 **3D 倾斜 + 鼠标追光**；头衔卡流光扫过与印章旋转；序号与标题微交互；旅程节点、信任图标、FAQ 展开动效；最终 CTA 卡片旋转极光与聚光。 |
| **首页宣传区** | 极光 + 星轨粒子；主视觉扫光、轨道环呼吸、核心星芒脉冲；标题字流光；三枚悬浮类型卡与文案随鼠标视差；成员光谱卡 3D 倾斜/追光/悬浮；统计数字滚动（1 / 5 / 6 / 1）。 |
| **答题页** | 克制的作答动效：保留极光、`#testStars` 自有星空、颗粒、题目卡「模糊→清晰」与上浮入场、5 个选项 40ms 错峰浮现、进度条流动高光 + 彗星、倒计时告警呼吸、生成过渡页漂移极光/流光标题/步骤脉冲。**不挂载**星尘光标、点击星屑/涟漪、卡片鼠标聚光与第二层全屏星轨粒子，逐题动态渲染也不再触发 FX 补挂（见 11.6）。进度条新增慢进度视觉缓动。**不改变任何计分/计时/防泄分逻辑**。 |
| **报告页** | hero 内星轨粒子、呼吸光晕与旋转光环；ENTP 星徽采用编辑级衬线并带视差 tilt + 光扫；大标题流光；章节逐节上浮揭示（`IntersectionObserver`，`#portrait` 首屏不参与避免闪动）；四维/天赋/成长/多体系卡 3D 倾斜 + 追光；可信度环呼吸光、数字 0→90 滚动；进度条与多体系条形带流动高光；章节悬停金线 + 图标轻旋 + 背景渐变；分享卡聚光；页脚流光线。 |
| **成员光谱 / 我的星图** | 光谱卡 3D 倾斜/追光/头像轻缩放/水印视差；修复了悬停时页脚印章误旋转的问题并提升日期可读性；「我的星图」卡片错峰上浮、徽章/头衔行悬停位移、配额环脉冲、历史行流光；页面继续遵守 `mobile/changed` 布局。 |
| **管理控制台** | 原有星图背景加极光漂移 + 固定视口星轨粒子；网格呼吸；标题渐变流动；10 张 KPI 卡 3D 倾斜 + 追光 + 专属光晕；激活 Tab 下方流光；面板入场渐显；抽屉/弹窗结构与交互不变。 |
| **隐私 / 免责** | 叠加低透明度极光、胶片颗粒、星尘光标与顶部阅读进度条；合法文本保持完整可读与可打印，不改法律内容。 |

### 11.4 性能、可访问性与降级

- **粒子预算**：Canvas 粒子数按面积自适应，最高约 66；以约 30fps 绘制，DPR 上限 2；页面隐藏时停止绘制；`ResizeObserver` 自适应尺寸；触摸设备粒子数量 ×0.62。
- **动效只用廉价属性**：主要使用 `transform` / `translate` / `opacity` / `background-position`；tilt 与追光仅在指针移动时用 rAF 合并写入 CSS 变量；不会在滚动时强制大范围重排。
- **`prefers-reduced-motion: reduce`**：JS 不创建星轨 Canvas、光标、点击星屑、入场幕帘、3D 倾斜、数字滚动；CSS 隐藏极光/颗粒/高光；所有 `fx-rise` 立即显示；页面所有动画/过渡缩短至 0.01ms；已实测报告页 sections `opacity=1`、无隐藏内容。答题页进度条直接显示服务端真实百分比，不运行慢进度缓动。
- **触摸 / 粗指针**：不创建光标/倾斜/追光；隐藏 hero 侧光环；降低极光模糊半径。移动端 390×844 实测无横向溢出。
- **打印 / PDF**：`@media print` 隐藏颗粒、进度条、极光、粒子、高光、光标与幕帘，强制所有揭示内容可见、关闭动画，报告保持干净可打印。
- **渐进增强**：动效脚本无第三方依赖、局部 `try/catch` 包裹；绑定失败时页面仍可正常作答、查看报告与管理后台；无业务数据被改动。

### 11.5 本轮 Aether FX 验证记录

- `node --check wwwroot/js/eidolon-fx.js` 通过；`dotnet build` 0 错误。
- 1440×900 桌面实测：着陆（hero/三模式/头衔/终章）、首页（滚动到展示区、卡悬停）、光谱（悬停）、我的星图、报告（hero / 四维悬停 / 解读 / 六重镜像 / 天赋阴影 / 可信度）、答题（首题 / 选项悬停 / 第二题 / 提前生成遮罩）、管理后台（总览 KPI 悬停 / 记录 Tab / 详情抽屉）、隐私页；`document.documentElement.scrollWidth === clientWidth` 全部成立。
- 390×844 实测：着陆、模式卡、报告 hero/四维、我的星图、成员光谱卡、隐私、答题页；均无横向溢出；移动端报告眉题保持单行；状态卡环与文案对齐修正。
- `prefers-reduced-motion: reduce` 实测：`fx-tilt` 0 个、极光 `display:none`、Canvas 0 个、幕帘 0 个、sections `opacity=1`、无横向溢出；恢复正常后动效重新启用。
- 后台数据与配额无变化：4 场演示报告、demo 4 枚头衔（ENTP 佩戴中）、admin 1 枚「星图引路人」、demo 本周剩余 1 次；测试产生的临时场次均已通过硬删除清理。
- 打印模式实测：`@media print` 下颗粒/进度条/极光/粒子/光标全部 `display:none`，7 个报告 section 全部 `opacity=1`、无变换残留，可完整打印/另存 PDF。

### 11.6 答题页专项：克制动效与平滑进度（2026-12-19 夜）

> 依据用户反馈「答题时鼠标追踪光效有点卡、动画掉价；进度条可以做个假一点、慢一点的，减少枯燥」做的作答页单独优化。只改前端表现层，不动接口、计时、计分、配额与防泄分。

- **答题页不再启用鼠标追踪类 FX**：`eidolon-fx.js` 在 `testShell` 下跳过 `initCursor()` / `initSparks()`，不创建 `.fx-cursor-glow` / `.fx-cursor-dot`，点击不生成 `.fx-spark` / `.fx-ripple`；移除 `.test-card` 的 `.fx-glare` 追光；删除答题页的 `mountConstellation()` 调用（不再叠加第二层全屏 Canvas）。答题页保留 `.fx-aurora`、`.fx-grain`、顶部滚动进度和自有 `#testStars`。
- **动态渲染不再补挂 FX**：`MutationObserver` 仅在 `!testShell` 时启用，逐题替换 DOM 不再反复扫描/挂载 FX 节点。
- **交卷后恢复**：报告页及其他页面仍是完整 Aether FX；实测进入 `/Mbti/Report/...` 后 `cursorGlow=1`、`cursorGlowOn=1`、`cursorDotOn=1`、`constellation=1`、`glare=15`，星尘光标、追光与星轨粒子恢复。
- **慢进度条**：`mbti-test.js` 新增 `progressAnim` 与 rAF `progressTick()`。真实题号 label 与 `aria-valuetext` 始终来自服务端；视觉值在每题内按 14 秒 `1-(1-t)^2.4` 缓爬到 `真实进度 + creepCap`，其中 `creepCap = clamp(100 / planned * 0.6, 0.9, 2.2)`（V1.0.4 的 44 / 60 / 76 题分别约 +1.36% / +1.0% / +0.9%；旧 26 题时为 +2.2%），上限 99.4%。切题后以约 430ms 时间常数平滑追赶新目标，约 30ms 写入一次填充/彗星/百分比/`aria-valuenow`；14 秒后自动停止 rAF，不空转。真实进度只增不减，视觉值绝不回退；`prefers-reduced-motion: reduce` 时绕过缓动，直接显示服务端真实百分比。
- **避免双重滞后**：`.test-progress-wrap.is-progress-smooth .test-progress__fill, .test-progress-wrap.is-progress-smooth .test-progress__comet { transition: none; }`，由 JS 单独驱动视觉进度，防止与原生 CSS transition 叠加。
- **验证**（`scripts/ego/v110-test-progress-qa.mjs`，admin AI 5min 临时场次，1440×900；以下数值为当时 26 题口径的实测记录，当前题量见第 19 节）：
  - 答题页 `cursorGlow=0, cursorDot=0, cursorGlowOn=0, sparks=0, ripples=0, glare=0, constellation=0`；`testStars=1, aurora=1, grain=1`，点击空白/选项后仍无星屑/涟漪。
  - 第 1 题保持静止 16 秒：视觉从 `0.39% → 0.81% → 1.58% → 2.02% → 2.2%`（文案 `0% → 1% → 2%`），题号 label 仍为“第 1 题 / 共 26 题”。
  - 答第 1 题切到 Q2：视觉值 `2.46% → 2.8% → 3.33% → 3.57% → 4.25% → 5.12%`（文案 `2% → 3% → 4% → 5%`，label 立即变为 Q2 / 26），平滑追赶且无闪烁回退。
  - `prefers-reduced-motion: reduce` 重载后显示 `4%`，与服务端真实 `state.progress.percent=4` 一致。
  - 临时场次已硬删除，主库仍 5 条、0 条 voided；报告页 FX 正常恢复；`node --check` 两个脚本均通过。
- 截图：`scripts/ego-shots/v110-test-progress-creep.png`（Q1 / 2%）、`v110-test-progress-next-question.png`（Q2 / 5%）、`v110-report-cursor-restored.png`（报告页光标与星轨恢复）；已同步入库 `docs/screenshots/59-answer-progress-q1.png`、`60-answer-progress-q2.png`、`61-report-fx-restored.png`。

---

## 12. V1.0.2 · 注意力 2.0、AI 思考过渡与下滑引导

> 本轮聚焦三件事：让注意力校验真正“测到注意力”；让 AI 版每一题都先经过可感知的思考过渡；让第一次到访的人一眼知道下面还有内容。完整发布说明见 [`releases/V1.0.2.md`](releases/V1.0.2.md)。

### 12.1 注意力校验 2.0

- 题库 4 → 16，用量 2/4/2 → **4/8/4**（标准 / 完整 / AI 各时长档）；题量与规则见 2.1 节。
- 混合阅读指令题、自指题、常识与不可能事件题，期望值覆盖 1–5 全部取值；每场随机保证至少 1 道指令陷阱题、1 道期望 1、1 道期望 5，不能靠“全选 5”或“全选 1”通过。
- 服务端 `MbtiService.PickAttention(int count, bool fullPool)` 负责随机抽取；标准版只用 `standard:true` 的 8 题池，完整版与 AI 版使用全部 16 题池。测试 DTO 仍不包含 `IsAttention` / `Expected`，测试页 UI 无法区分题型。
- `scripts/validate_mbti_core.py` 同步改为：`attention` 总数 16、`standard:true` 8 题、4 类题目（指令陷阱里 `ATT-09` 为 expected 4，其余 2/3）、expected 覆盖 1–5、标准池中不能只有 1 或只有 5。

### 12.2 AI 智能体：先思考，再出题

- 旧版问题：作答后下一题几乎立即替换，注意力题也会“秒弹”，既不像 AI 实时构思，也容易让用户从“有没有加载”判断出题型。
- 现在 `mbti-test.js` 对 **AI 模式的每一次下一题过渡**（普通内容题、注意力题一视同仁）设置 `AI_MIN_THINK_MS = 900`：从点击选项那一刻计时，若服务端/模型在 900ms 内已经返回，也会继续显示至少 900ms 的过渡层；模型更慢则自然等待更久。
- 过渡层为原题目卡的毛玻璃遮罩 + 旋转星标 + 「AI 正在为你构思下一道题…」，旧题文本保留在底部并被压暗；选项和键盘 1–5 暂时锁定；顶部自动保存状态显示「正在保存这一次选择…」。服务端返回后以「模糊 → 清晰」的入场动画换上新题。
- 最后一题提交后仍进入「正在编织你的星图」生成页，不会经过下一题过渡层。标准版 / 完整版不添加额外延迟。
- 因为过渡对 **所有 AI 下一题** 统一生效，注意力题不再有“秒弹”这个可观察差异；本轮未改动任何计分、计时或防泄分逻辑。V1.0.2 当时的 API 题量为 26 / 34 / 42；V1.0.4 已扩容为 44 / 60 / 76（见第 19 节）。

### 12.3 全站下滑引导

- 新文件 `wwwroot/js/eidolon-scroll-cue.js` + `wwwroot/css/eidolon-scroll-cue.css`，由 `_Layout.cshtml` 全局引入（站点聊天悬浮球同层但 z-index 更低：cue 为 860，聊天球保持在右下）。
- 注入一枚可点击的胶囊按钮：鼠标滚轮图标 + 中文提示 + 英文小字 + 向下箭头；点击可平滑滚到下一屏（`scrollIntoView` / `scrollBy`）。透明、不可交互时 `pointer-events:none`，出现时有淡入上浮。
- 覆盖页面与文案：着陆页 / 首页「向下滑动，探索更多 · SCROLL TO DISCOVER」；报告页「向下滑动，阅读完整报告 · SCROLL TO READ」；隐私与免责「向下滑动，阅读全文 · SCROLL TO READ」；我的星图 / 成员光谱「向下滑动，查看更多 · SCROLL TO EXPLORE」；终止说明页「向下滑动，查看完整说明 · SCROLL FOR DETAILS」。
- 显示逻辑：页面可滚动、当前不在顶部附近且未接近底部时显示；滚动离开首屏后自动淡出，回到顶部会重新出现；打开开始确认弹窗时立即隐藏；点击后立即隐藏并滚动。着陆页原有的小字「向下，进入星图」自动让位（`html.e-has-scroll-cue .eidolon-hero__scroll { display:none }`）。
- 移动端：`bottom` 含 `env(safe-area-inset-bottom)`；≤520px 紧凑内边距；≤370px 额外抬高，避免与右下角站点聊天悬浮球相撞。`prefers-reduced-motion: reduce` 下关闭动画与过渡；`@media print` 强制隐藏。

### 12.4 本轮验证记录

> 以下为 V1.0.2 当轮的验收记录（当时 AI 为 26 / 34 / 42 题）；V1.0.4 的当前题量与验收见第 19 节。

- **题库校验**：`validate_mbti_core.py` 通过（104 题 = 80 主轴 + 16 注意力 + 8 追问；标准池 8 题）；`validate_mbti_cross.py`、`validate_mbti_types.py` 通过。
- **构建 / 静态检查**：`dotnet build` 0 错误；`node --check` 覆盖 `mbti.js`、`mbti-test.js`、`mbti-admin.js`、`eidolon-fx.js`、`eidolon-scroll-cue.js`、`mbti-report.js` 全部通过。
- **计划与题量**（管理员直接开测、读取 `MbtiSessions.PlanJson` 后永久删除临时记录）：
  - 标准版 44 = 40 MBTI + 4 注意力；
  - 完整版 88 = 80 MBTI + 8 注意力；
  - AI 5 / 10 / 15 分钟分别 26 / 34 / 42 题，各含 4 道注意力；三档注意力题均不重复，并均包含指令题、expected=1、expected=5。
- **真实浏览器（ego-browser，1440×900 / 390×844，demo 与 admin 账号）**：
  - 下滑引导：着陆 / 首页 / 报告 / 隐私 / 免责 / Me / Spectrum / 终止页均存在；1440px 下 cue 约 x607 y831 w218 h51（bottom 18），390px 下约 w197 h47（bottom 16）；点击后 `scrollY=738`、cue 隐藏；开始弹窗打开时 `cue.visible=false`，关闭后恢复；旧 `.eidolon-hero__scroll` 已隐藏；各页 `scrollWidth===clientWidth`。
  - AI 过渡：admin 开 AI 5 分钟（26 题），连续作答 9 题（含 2 道注意力题、7 道普通题）；每次点击后约 430ms 读取到 `#testCard.is-loading=true`、旧题文本尚未变、选项已锁定、提示文案为「AI 正在为你构思下一道题…」；新题出现耗时 1063–2353ms（均 ≥ 900ms）；注意力题与普通题表现一致；全程无 toast/JS 错误；结束后硬删除测试 session，admin 历史 0、主库 demo 数据未受影响。
- **清理**：主库仅保留原有 4 场 demo 报告与 admin 自定义头衔；admin 测试产生的 AI session 全部删除。旧的 Aether FX 与 AI 风控验证记录仍有效（见 11.5 与 `test_integrity.py`）。
- **尚未在本轮复跑**：真实 DeepSeek 实时链路（本地无 Key）与 AI 行为风控隔离测试（本轮未改动 `MbtiIntegrityGuard` / `MbtiService.Integrity.cs`）。本轮改动仅涉及题库数量、出题计划抽取与前端过渡、CSS/JS 引导；如需回归可分别在 5091 / 5092 独立实例运行 `test_mbti_live_ai.py` / `test_integrity.py`。

---

## 13. 新功能通知信笺 · 每个功能自己的语气

> 游客导航不再直接露出「人格星图」入口；管理员获得一座统一的「新功能信笺」工作台，可按功能主题向全部用户 / 指定用户 / 仅自己发送站内通知。实现日期 2026-12-19。

### 13.1 游客导航

- `Views/Shared/_Layout.cshtml` 中游客分支的「人格星图」`<li>` 已移除。未登录访客导航只保留「登录 / 注册」；首页/着陆页仍可通过 hero、模式卡、页脚等公开入口进入 `/Mbti`。
- 登录用户导航保持不变：首页、博客、关于、联系、留言、游戏、**人格星图**、管理（管理员）、通知铃铛、个人菜单。桌面与移动端菜单均已验证。

### 13.2 管理员工作台 `/Admin/FeatureNotify`

- 新入口：`/Admin/FeatureNotify`（标题「新功能通知 · 信笺工坊」）。可达路径：`/Admin/Dashboard` 的新卡片「✉️ 新功能通知 · 信笺工坊」、旧后台 `/Admin/Notifications` 的「✦ 新功能信笺」、或直接访问。旧链接 `/Admin/SendNotification` 现在 302 到新工作台；旧的 `/Admin/Notifications` 保留为完整历史表格视图。
- **8 套功能主题 + 2 套无链接静读主题**（`Services/FeatureNotificationCatalog.cs`，对应 `wwwroot/css/feature-notify.css` 的 `fn-theme--*` 变量、光球、底纹、边框和标题字体；`nocturne` / `festival` 详见 13.6、13.7）：

| key | 功能 | 主题气质 | 默认标题 | 行动按钮 → 目标 |
| --- | --- | --- | --- | --- |
| `mbti` | 人格星图 | 金紫星云 · ✦ | 你的星图，又亮了一点 | 回到我的星图 → `/Mbti` |
| `tarot` | 塔罗牌 | 月紫 · ☾ | 月亮洗好了今晚的牌 | 抽取今日一签 → `/Tarot` |
| `daily` | 每日一题 | 青玉 · 字 | 今日一题，已为你留好 | 去答今日一题 → `/DailyQuestion` |
| `game` | 游戏厅 | 青粉霓虹 · ▶ | 新关卡已加载，请投币 | 进入游戏厅 → `/Game` |
| `boardgame` | 对弈棋局 | 金绿棋枰 · ♟ | 棋盘已摆好，等你落子 | 去对弈一局 → `/BoardGame` |
| `train` | 训练场 | 蓝绿 · ⚡ | 新的训练计划，已加载 | 开始训练 → `/Train` |
| `blog` | 博客 | 暖橙灯火 · ✎ | 灯下添了新文章 | 去读新文章 → `/Blog` |
| `message` | 留言板 | 青绿 · ✉ | 留言板亮起了一盏小灯 | 去留言板看看 → `/Message/Index` |
| `nocturne` | 曜夜公告 · 无链接 | 黑金夜笺 · ✧ | 今夜，有一封没有落点的信 | 无（静读，不跳转） |
| `festival` | 节日祝福 · 无链接 | 朱砂鎏金贺笺 · 禧 | 愿你四时安好，岁岁常欢 | 无（静读，不跳转） |

- **写信流程**：选功能 → 选模板默认文案（可改标题 ≤60 字 / 正文 ≤500 字，支持换行；清空则回退模板默认）→ 实时预览收件人视角（用户下拉铃铛与 `/Home/Notifications` 为同一套 `fn-card` 视觉）→ 选收件范围 → 寄出。
- **收件范围**：全部有效用户（排除已停用 `IsBanned`）、指定收件人（管理员可多选；0 人时禁用寄出）、仅自己（管理员自己收一封预览；不打扰其他人）。发送前非「仅自己」会二次确认。
- **站内信与历史**：每寄给一位收件人生成一条 `Notifications` 记录（含 `FeatureKey` / `ActionUrl` / `ActionLabel`），工作台底部显示最近 10 条功能通知（标题、主题、收件人、时间、已读/未读）；旧版管理页可看全部历史、删除单条或清空。
- **服务端安全**：控制器全部要求管理员 Session（否则 302 登录页）；收件人存在性与范围服务端二次校验；`ActionUrl` 只允许站内相对路径（以 `/` 开头、非 `//`、不含 `\` 与 CRLF）；标题/正文服务端 Trim 并限制长度；所有动态 HTML 通过前端 `esc()` 转义输出。

### 13.3 用户侧呈现

- **铃铛**：`_Layout.cshtml` 中，带 `FeatureKey` 的通知渲染为 `a.notif-item.fn-item.fn-theme--<key>`，包含主题光球、eyebrow + NEW、标题、正文、相对时间、CTA；旧通知（无 FeatureKey）保持经典 `.notif-item` 样式。未读数 badge 正常显示。
- 点击未读通知：`fetch('/Home/MarkNotificationRead')` 成功后跳转 `ActionUrl`；已读通知仍可点击回看并跳转；`全部已读` 仍可用。不会把站外 URL 当作跳转目标。
- **我的通知 `/Home/Notifications`**：新布局（约 780px 居中），按主题渲染 `.notif-card.fn-card.fn-theme--<key>` 大卡片；未读带 NEW，已读 `read`；点击未读先标已读再跳转；旧通知继续以原 `.notif-card` 显示。页面顶部有「← 返回首页」。
- **其他落点**：首页、报告页、Me 等内容不受影响；导航仅对登录用户展示人格星图。

### 13.4 数据与兼容

- `Models/Notification.cs` 新增 `FeatureKey`、`ActionUrl`、`ActionLabel`（可空）；`User` 导航加 `[JsonIgnore]` 以避免序列化环。
- `DataSyncService`：Turso 的 INSERT 语句、JSON 解析统一增加三列；`Program.cs` 的 `CREATE TABLE IF NOT EXISTS Notifications` 与启动时 `ALTER TABLE Notifications ADD COLUMN ...` 兼容既有数据库（已存在列时忽略）。
- **本地演示模式（无 Turso）**：通知读写自动落到 `App_Data/local-notifications.json`（信号量保护 + 临时文件替换写入）；`FeatureNotificationService` 的收件人从本地演示账号（`MbtiLocalAuthService.GetAllAsync()`）读取。生产配置 Turso 后收件人来自 `Users` 表，收件箱/已读/删除仍由原有 Turso 通知表承载；旧通知数据不受影响。
- 旧通知管理页（`/Admin/Notifications`）与 `/Admin/SendNotification`：旧 JS 的删除、清空接口已由 `Controllers/FeatureNotifyController.cs` 补齐；旧页卡片的「发布通知」按钮跳转到新工作台。

### 13.5 本轮验证记录

- **构建**：`dotnet build MyPersonalWebsite.csproj -v minimal --nologo` → **0 错误**，45 条既有警告；服务运行于 `http://127.0.0.1:5088`（后台 job `pwsh-69e007da0ad642a7`）。
- **游客导航**：清 Cookie 后 `/Mbti` 与 `/` 的 navbar 只有「登录 / 注册」两个 `.nav-link`，`nav-link[href="/Mbti"]` 数量 0；着陆 hero 仍正常显示；登录后导航恢复「人格星图」。
- **工作台**：8 个主题模板；实时预览 class 随主题切换（`notif-card fn-card fn-theme--game` 等）；自定义标题/正文字数统计与预览同步；选择「指定收件人」后 0 人时 `#fnSend disabled`，勾选 demo 后启用；三张模式卡、收件人列表、发送条、结果提示、历史回显均正常。
- **发送**：仅自己（游戏厅主题，admin，1 人）成功；指定收件人（人格星图主题 + 自定义 V1.0.2 文案，demo，1 人）成功；清空后「全部有效用户」（人格星图默认文案，2 人）成功 —— 历史出现 2 条（分别致 demo / admin，均未读）；对应铃铛 badge 为 1。`/Admin/SendNotification` 正确 302 到 `/Admin/FeatureNotify`；旧 `/Admin/Notifications` 表格与清空接口测试通过。
- **用户侧**：demo 在 `/Home/Notifications` 看到 mbti 主题卡片（NEW、标题、正文、时间、CTA），铃铛 badge=1；点击卡片后先标已读再跳到 `/Mbti`；返回通知页 badge 消失、卡片变 `read` 且 NEW 消失。管理员铃铛点击 game 通知后跳到 `/Game`，历史显示「已读」，返回后 badge 消失。旧通知的渲染分支保留（本轮未单独造旧数据回归）。
- **响应式**：390×844 下 `/Home/Notifications`（卡片 366px、无横向溢出）、折叠菜单、通知铃铛 dropdown（370px 宽、位于顶部）正常；`/Admin/FeatureNotify` 390px 下 0 横向溢出、模板 2 列 5 行、预览卡标题用 `text-wrap: balance` 均衡换行、发送条/历史/页脚完整（body 高度约 2788px）；1440px 下页面无横向溢出。
- **演示数据**：最终 `App_Data/local-notifications.json` 仅保留 2 条未读的「你的星图，又亮了一点」（userId 1=admin、userId 2=demo；FeatureKey=mbti、ActionUrl=/Mbti），分别对应 admin 与 demo 的铃铛 badge=1；测试用的 game 主题通知与自定义 mbti 测试通知均已通过清空接口移除，不留在最终演示里。没有改动 MBTI 报告/配额/头衔数据。
- **未覆盖**：本轮未重新运行真实 DeepSeek 链路；通知的邮件外发不在本次范围内（仍为站内信 + 既有通知能力）。

### 13.6 曜夜公告 · 无链接的静读主题（2026-12-26 增补）

- `FeatureNotificationCatalog` 新增第 9 个主题 `nocturne`（曜夜公告 · 无链接私笺）：黑金居中版式（`fn-theme--nocturne`、菱形 ✧ 与同心光环、`.fn-card__quietmark` / `.fn-quiet` 的「只此一笺 · 无需前往」），默认标题《今夜，有一封没有落点的信》，`ActionUrl` 与 `ActionLabel` 为空。
- 无链接通知的站内呈现改为非跳转容器：`/Home/Notifications` 为 `article.notif-card.fn-card.fn-theme--nocturne.fn-card--linkless`（`role="article"`），铃铛为 `div.notif-item.fn-item...fn-item--linkless`；不渲染 CTA 按钮，附件仍可点击下载。点击或键盘 Enter/Space 只在未读时调用 `/Home/MarkNotificationRead`，不改变当前页面；带 `ActionUrl` 的 8 个旧主题行为不变。`ActionUrl` 为空时邮件模板也省略功能入口，仅保留「查看这封通知」。
- 验证：隔离构建 0 错误；44 项集成检查通过（模板、发送、邮件省略功能入口、站内持久化、已读不跳转、带链接主题回归）；1100×1250 浏览器实测管理员 3 列 9 模板与黑金预览、收件箱卡片、铃铛下拉框；点击卡片、键盘 Enter、铃铛内点击三种方式均仅标已读、留在 `/Home/Notifications`，刷新后已读持久；带链接的 `mbti` 卡片仍正常跳到 `/Mbti`。测试只使用临时站点数据，未改动根目录演示数据。

### 13.7 节日祝福 · 岁时贺笺（2026-12-26 增补）

- `FeatureNotificationCatalog` 新增第 10 个主题 `festival`（节日祝福 · 岁时贺笺）：朱砂暗红底洒金、细线烟花、圆形金印「禧」与居中宋体贺词；`ActionUrl` / `ActionLabel` 为空，和「曜夜公告」一样走无链接静读分支，但 `QuietLabel` 为「岁岁常欢 · 见字如面」。默认标题《愿你四时安好，岁岁常欢》。
- 管理员工作台选中「节日祝福」后显示 8 个节日贺词预设（通用 / 春节 / 元宵 / 端午 / 中秋 / 国庆 / 元旦 / 圣诞，`#fnFestivalBar`、`#fnFestivalChips`）：点选一键替换标题与正文并同步预览；「恢复模板文案」回到通用预设；仍可手动修改后再点预设。预览不使用功能 CTA，只显示无链接印记。
- 邮件提醒：`FeatureNotificationEmailBuilder` 为 festival 使用独立的暖红金配色、问候语「见字如面，」与节日默认文案；邮件只保留「查看这封通知」入口，不附功能链接。
- 收件箱主题修复：`wwwroot/css/pages.css` 的通用紫色收件箱卡片规则此前会盖掉其它主题的底色、圆章与装饰，现仅作用于 `.fn-theme--mbti`；`nocturne`、`festival` 等主题在 `/Home/Notifications` 的真实卡片与管理员实时预览一致（`article.fn-card--linkless`、无 CTA、无功能链接，点击/回车仅标已读）。
- 验证：隔离构建 0 错误；本地集成测试 37/37 通过（8 个预设、10 个模板、站内发送、邮件模板与 Mock Brevo 投递、无链接已读不跳转、带链接主题回归）；1100×1250 与 390×844 浏览器实测管理员预设切换/重置/寄出，收件箱金红贺笺、新月夜主题与铃铛无链接项均正常。测试只使用临时站点数据，未改动根目录演示数据。

---

## 14. V1.0.3 · 手机端管理台与管理员全量数据视图

这一轮针对两个反馈：**「手机端没有很好地适配」**与**「别人测试的数据管理员看不到，管理员要能看到所有用户的测试数据」**。

### 14.1 管理员全量数据视图

- **服务端**：`MbtiAdminService.GetSessionsAsync(..., int? userId = null)` 与 `GET /api/mbti/admin/sessions?...&userId=` 增加可选的按用户过滤；不传 `userId` 时仍返回**全部用户**（包括管理员、普通用户与已产生数据的所有账号）的测评记录。`total / visibleUsers / totalUsers` 与筛选后的范围一致。记录列表、详情抽屉、逐题作答、AI 日志和 CSV 导出原本就是全库可见（无按当前管理员过滤），本轮没有收紧任何权限；`tester` 实测证明数据一直可被管理员读取，只是原 UI 缺少显式的「全量视图 / 按用户查看」入口。
- **管理台 UI（`/Admin/Mbti` → 测评记录）**：
  - 工具栏用户下拉 `#mbtaSessionsUser`：首项「全部用户 · 管理员全量视图」，其后列出 `admin（管理员） · 0 场`、`demo · 4 场`、`tester · 1 场` 等全部已知账号（含未测评用户与管理员）；用户数超过 50 时仍保留「全部用户」入口。
  - 选中用户后显示范围条「正在查看 [tester] 的测评数据…」，可一键「查看全部用户」；与搜索、版本、状态、每页条数、分页可叠加；切换用户/版本/状态下拉或重置会回到第 1 页。
  - 「配额与用户」每张用户卡的「查看测评」按钮 → 跳到测评记录并自动筛选该用户；切换回记录 / 用户 / AI 日志 Tab 时会自动刷新，不再显示旧缓存。
  - 导出仍为全量 CSV（`export/sessions`、`export/answers` 等）；按人查看/逐题导出在筛选或详情抽屉内完成。
- **验证数据**：本地新增第三位演示账号 `tester / demo123456`，以真实流程完成了一场标准测评（非 SQL 假造 session）：`d311ea90dfea484d9746a066df457d8a`，INFP「月海吟游者」，可信度 64，46 题（含 2 追问），AI 引擎 local、0 Token，星钥 1 枚。管理员在 390px 手机端实测：全量列表 5 条 → 选择 `tester` 得 1 条 → 打开抽屉见完整报告与 46 条逐题作答 → 用户卡「查看测评」同样到达；`/api/mbti/admin/sessions?userId=3` 返回 `total=5, visibleUsers=2, totalUsers=3`，前端统计一致；桌面 1440 表格仍为 5 行。

### 14.2 手机端适配（`mbti-admin.css` / `mbti-admin.js`）

- **Tab 栏**：`≤720px` 时 5 个 Tab 自动换行（390px 为 3+2、360px 为 3+2），不再出现「AI 用量与日志 / 系统设置」被裁切在屏幕外的情况；所有 Tab 均可见可点。
- **测评记录**：桌面保留原有 5 列表格；`≤720px` 时自动切换为**会话卡片**（`.mbta-sessions-cards`，由同一份 API 数据渲染）——头像 + 用户名/短 ID、版本/状态徽标、MBTI 类型 + 稀有度、头衔名、可信度/题数进度/Token 三个统计格、起止时间、AI 引擎、是否占用周配额、以及整卡「查看详情」入口。筛选栏、范围条、分页复用原有控件；搜索、按用户/版本/状态下拉在手机端均等宽铺满。
- **记录抽屉**：390px 下抽屉占满屏宽；头部操作按钮自动换行（查看完整报告 / 导出本场作答 / 编辑备注 / 授予自定义头衔 / 撤回记录 / 永久删除），报告摘要、四维、AI 解读、逐题与 AI 日志全部可读，无横向滚动。
- **AI 用量与日志**：`≤720px` 时日志表格替换为 `.mbta-log-cards` 卡片（时间 + 成功/失败、用户/动作、引擎/本地徽标、Token/估算成本/延迟三格），可点击进入对应记录；顶部引擎状态 KPI 与用量 Tile 自适应 2 列；CSV 导出按钮保留。
- **配额与用户**：原有用户卡已适配 390/360；本轮验证 3 位用户、卡片 362px、底部保存/重置、备注、查看测评、授予头衔均可操作。
- **细节修复**：可信度徽标不再被三列统计格挤压折行（`≤560px` 改为 2 列，Token 格跨两列；实测 390/360 徽章单行、无溢出）；桌面用户筛选下拉由 128px 加宽至 224px，完整显示「全部用户 · 管理员全量视图」。
- **无横向溢出**：390 与 360 宽度下 `documentElement.scrollWidth === clientWidth`；AI 日志页仅装饰性 `.mbta-engine-glow` 超出（父级裁剪，不形成滚动）；桌面 1440 无回归。

### 14.3 验收截图

新增 48–54 号截图（见文末画廊）：移动端 Tab 全显与会话卡片、`tester` 卡片（徽章单行）、移动端抽屉、移动端配额与用户全页、移动端 AI 用量与日志全页、桌面 1440 全量视图回归、全量视图 + 筛选范围条。

### 14.4 说明与边界

- 管理员的可见范围是「全部用户的所有测评记录」：包括已完成、进行中、AI 风控终止、已撤回（默认筛选「有效」时不显示已撤回，可切换状态查看）；本轮未修改管理员鉴权或新增读取他人数据的入口，只增强了 UI 与按用户过滤参数。
- 本地验证用 `tester` 为 Development 演示账号（`MbtiLocalAccounts`），生产环境配置 Turso 后不会启用本地演示登录，也不存在该账号；生产若要验证跨用户可见性，用任意真实第二账号完成一场测评即可在 `/Admin/Mbti` 全量视图看到。
- 如果生产环境出现管理员确实看不到其他用户记录，请优先检查 `Mbti:DatabasePath` 指向的 SQLite 文件是否在部署实例间共享/持久化，以及是否在同一站点实例内完成测评；本地测试已确认代码路径本身返回全量数据。**2026-12-19 19:xx 的线上排查**发现 Render 容器文件系统为临时盘，已通过 Turso 云快照修复（见第 16 章）；部署新版本后，历史记录取决于云快照：若旧容器已销毁且此前无快照，旧数据无法从已销毁容器恢复，但此后的记录会跨重启保留。

---

## 15. 效果预览（验收截图）

所有截图均来自本地实际运行页面，保存在 [`docs/screenshots/`](screenshots/)。主体为 Aether FX 升级后的 1440×900 桌面 / 390×844 移动端画面；后台配额与设置两张保留 1280×689 的既有验收画面。**01–29 为 V1.0.1 / Aether FX 轮次的历史截图**，其中题量（42/84、24 题）与部分开始弹窗数字属于旧口径；V1.0.2 的 44/88、4/8 题量、AI 过渡层与下滑引导以 30–36 为准；新功能通知信笺与游客导航以 37–47 为准；**V1.0.3 的管理员全量视图与手机端管理台以 48–54 为准**。

| 桌面：着陆首屏 | 首页宣传区与实时成员光谱 |
| --- | --- |
| ![着陆首屏](screenshots/01-landing-hero.png) | ![首页宣传区](screenshots/07-home-showcase.png) |
| **三种版本** | **沉浸式答题** |
| ![三种版本](screenshots/02-three-modes.png) | ![沉浸式答题](screenshots/03-test-immersive.png) |
| **AI 报告首屏** | **六重镜像（多体系）** |
| ![报告首屏](screenshots/04-report-hero.png) | ![六重镜像](screenshots/05-report-systems.png) |
| **作答可信度** | **成员光谱** |
| ![作答可信度](screenshots/06-report-validity.png) | ![成员光谱](screenshots/08-spectrum.png) |
| **我的星图** | **管理控制台 · 总览** |
| ![我的星图](screenshots/09-my-constellation.png) | ![管理控制台](screenshots/10-admin-console.png) |
| **管理员记录详情抽屉** | **配额与用户** |
| ![记录详情](screenshots/11-admin-session-drawer.png) | ![配额与用户](screenshots/15-admin-quotas.png) |
| **移动端着陆首屏** | **移动端答题** |
| ![移动端着陆首屏](screenshots/20-mobile-landing-hero.png) | ![移动端答题](screenshots/13-mobile-test.png) |
| **隐私声明** | **系统设置** |
| ![隐私声明](screenshots/14-privacy-statement.png) | ![系统设置](screenshots/16-admin-settings.png) |
| **报告 · 天赋与阴影** | **移动端报告** |
| ![天赋与阴影](screenshots/17-report-gifts.png) | ![移动端报告](screenshots/18-mobile-report.png) |
| **生成过渡（提前生成报告）** | **移动端 · 本周状态** |
| ![生成过渡](screenshots/19-generating.png) | ![移动端状态](screenshots/12-mobile-landing.png) |
| **AI 风控 · 终止说明页** | **开始弹窗 · AI 行为风控提示** |
| ![终止说明页](screenshots/21-terminated-page.png) | ![风控提示](screenshots/22-start-modal-risk.png) |
| **答题页底部风控说明** | **我的星图 · 终止记录** |
| ![答题页风控说明](screenshots/23-test-risk-note.png) | ![Me 历史](screenshots/25-me-terminated-history.png) |
| **管理员 · 终止记录抽屉与量化证据** | **管理员 · 终止记录筛选** |
| ![管理端终止抽屉](screenshots/24-admin-terminated-drawer.png) | ![管理端终止列表](screenshots/27-admin-terminated-list.png) |
| **移动端 · 终止说明页** | **移动端 · 开始弹窗风控提示** |
| ![移动端终止页](screenshots/26-terminated-mobile.png) | ![移动端风控提示](screenshots/28-start-modal-mobile.png) |
| **管理员总览 · 含终止 KPI** |  |
| ![管理端终止 KPI](screenshots/29-admin-terminated-kpi.png) |  |
| **V1.0.2 · 着陆页下滑引导** | **V1.0.2 · 报告页下滑引导** |
| ![着陆页下滑引导](screenshots/30-scroll-cue-landing.png) | ![报告页下滑引导](screenshots/31-scroll-cue-report.png) |
| **V1.0.2 · 移动端下滑引导** | **V1.0.2 · 隐私声明移动端引导** |
| ![移动端下滑引导](screenshots/32-scroll-cue-mobile.png) | ![隐私移动端引导](screenshots/36-scroll-cue-privacy-mobile.png) |
| **V1.0.2 · AI 思考过渡（普通题）** | **V1.0.2 · AI 思考过渡（注意力题）** |
| ![AI 思考过渡普通题](screenshots/33-ai-loading-normal.png) | ![AI 思考过渡注意力题](screenshots/34-ai-loading-attention.png) |
| **V1.0.2 · 开始弹窗（44 题口径）** |  |
| ![V1.0.2 开始弹窗](screenshots/35-start-modal-v102.png) |  |
| **新功能通知 · 游客导航（无「人格星图」）** | **新功能通知 · 管理员「信笺工坊」** |
| ![游客导航](screenshots/37-feature-notify-guest-nav.png) | ![信笺工坊](screenshots/38-feature-notify-admin.png) |
| **新功能通知 · 选模板 / 指定收件人 / 实时预览** | **新功能通知 · 管理员铃铛（游戏厅主题）** |
| ![写信与预览](screenshots/39-feature-notify-compose.png) | ![管理员铃铛](screenshots/40-feature-notify-admin-bell.png) |
| **新功能通知 · 收件人「我的通知」页** | **新功能通知 · 收件人铃铛（人格星图主题）** |
| ![我的通知](screenshots/41-feature-notify-center.png) | ![收件人铃铛](screenshots/42-feature-notify-demo-bell.png) |
| **新功能通知 · 移动端管理员工作台** | **新功能通知 · 移动端实时预览（均衡换行）** |
| ![移动端管理员](screenshots/43-feature-notify-mobile-admin.png) | ![移动端预览](screenshots/44-feature-notify-mobile-preview.png) |
| **新功能通知 · 移动端「我的通知」** | **新功能通知 · 移动端铃铛** |
| ![移动端通知页](screenshots/45-feature-notify-mobile-center.png) | ![移动端铃铛](screenshots/46-feature-notify-mobile-bell.png) |
| **新功能通知 · 旧版通知管理页（兼容保留）** |  |
| ![旧版通知管理](screenshots/47-feature-notify-legacy-admin.png) |  |
| **V1.0.3 · 移动端管理台 · 测评记录（5 个 Tab 全显）** | **V1.0.3 · 移动端 · `tester` 会话卡片（可信度单行）** |
| ![移动端管理台](screenshots/48-v103-admin-sessions-mobile.png) | ![tester 会话卡片](screenshots/49-v103-tester-card-390.png) |
| **V1.0.3 · 移动端记录抽屉** | **V1.0.3 · 移动端 AI 用量与日志（卡片）** |
| ![移动端抽屉](screenshots/50-v103-admin-drawer-mobile.png) | ![移动端 AI 日志](screenshots/52-v103-admin-ai-mobile-full.png) |
| **V1.0.3 · 移动端配额与用户** | **V1.0.3 · 桌面 1440 全量视图回归（5 行）** |
| ![移动端配额与用户](screenshots/51-v103-admin-users-mobile-full.png) | ![桌面全量视图](screenshots/53-v103-admin-sessions-desktop.png) |
| **V1.0.3 · 管理员全量视图 + 按用户范围条** |  |
| ![全量视图与范围条](screenshots/54-v103-all-users-cards.png) |  |

---

## 16. 生产持久化：Turso 云快照（2026-12-19）

### 16.1 根因

- 线上 `https://chris-hopper.org` 运行在 Render 的临时容器文件系统上；MBTI 数据存于容器内 `App_Data/mbti.db`（SQLite），而站点账号保存在 Turso。
- 容器重启/重新部署后本地 SQLite 被清空，管理员只能看到当前容器生命周期内产生的记录（截图中的 41 次 AI 调用场次即为此类）；这并非管理端查询或鉴权错误——本地 `MbtiAdminService` 的全量查询、按用户筛选与详情读取均已验证可跨用户。
- 修复方案：把 MBTI 整库快照写入同一站点已有的 Turso（LibSQL）云数据库，启动时自动恢复。

### 16.2 实现

- `Services/Mbti/MbtiTursoSnapshotStore.cs`：`RestoreAsync` / `UploadAsync`。
  - 云表：`MbtiDbSnapshotMeta(Id INTEGER PRIMARY KEY, Version TEXT, ChunkCount INTEGER, ByteCount INTEGER, UpdatedAt TEXT)`；`MbtiDbSnapshotChunks(Version TEXT, ChunkIndex INTEGER, Data TEXT, PRIMARY KEY(Version, ChunkIndex))`；`CREATE TABLE IF NOT EXISTS` 自动建表。
  - 上传：整库通过 `SqliteConnection.BackupDatabase` 捕获到同目录临时文件（`Pooling=False`，释放后即可读取；`App_Data` 已知可写）；gzip + 魔数 `MBTISNAP1` 压缩；base64 按 180,000 字符分块；逐块 INSERT → `INSERT OR REPLACE` 元数据 → 删除旧版本分块。失败仅告警，不阻塞答题。
  - 恢复：启动时拉取 meta + 全部 chunks，校验序号连续、gzip、`SQLite format 3\0` 头；写临时文件后原子替换本地库并清理 `-wal/-shm`；失败则保留本地库继续启动。
  - 配置：`Mbti:EnableCloudBackup` 显式 true/false；未设置时 = `!IsDevelopment()`。URL 优先级 `Mbti:BackupUrl` → `TURSO_DATABASE_URL` → `Turso:Url`；Token 优先级 `Mbti:BackupToken` → `TURSO_AUTH_TOKEN` → `Turso:Token`。生产通常无需新增环境变量，复用站点已有的 Turso 凭据即可。
- `MbtiDbContext.SaveChangesAsync`：`base.SaveChangesAsync` 成功后，若快照启用且 `changed > 0` 则调用 `UploadAsync`，异常吞掉仅日志。`Program.cs` 在 bootstrap 前调用 `RestoreAsync`，并注册带 30 秒超时的 `HttpClient<MbtiTursoSnapshotStore>`。
- 隐私：`/Mbti/Privacy` 第 06/07 章已同步说明 MBTI 数据会以 gzip 快照形式存入 Turso 专用表；快照未另行加密，保护依赖 Turso 凭据与 HTTPS。

### 16.3 本地模拟验证（不触达真实 Turso）

- 使用 `scripts/mock_turso_snapshot.py` 模拟 Turso `/v2/pipeline`（127.0.0.1:5101，内存 SQLite）；独立测试实例 env：`Mbti__DatabasePath=App_Data/mbti-backup-test.db`、`Mbti__EnableCloudBackup=true`、`Mbti__BackupUrl=http://127.0.0.1:5101`、`Mbti__BackupToken=test-token`、`ASPNETCORE_URLS=http://127.0.0.1:5097`，用 `dotnet run --no-build --no-launch-profile`（launchSettings 会覆盖端口）。
- `scripts/test_snapshot_restore.py a`：demo 完整做完 44+2 题标准版（ENFP / 彗星造梦师，46 答案）；管理员 API 可见 1 场；mock `/stats` 显示 `requests=315, failures=0, chunkRows=1, chunkChars=26000, meta=[version,1,143360,time]`。
- 停止实例 → 删除 `mbti-backup-test.db*` → 同 env 重启：本地库由 0 字节变为恢复后的 143,360 字节；`scripts/test_snapshot_restore.py b`：管理员仍见 `totalSessions=1 / completedSessions=1 / users demo completed=1`，详情 `answers=46, report=True, title=彗星造梦师` → `RESTORE_OK`。
- 主实例（无云备份环境）重启后 `App_Data/mbti.db` 原有 5 场测试数据完好；测试库与 mock 已清理/停用。

### 16.4 边界

- 当前为「最新一份快照」方案，不含历史版本/时间点回滚；若 Turso 在两次写入之间不可用，本地写入继续但云快照会滞后到下一次成功上传。
- 部署为单实例假设；启动恢复以云端最新快照覆盖本地库，若同时运行多个实例可能互相覆盖。
- 需要生产环境已正确配置 Turso（`Turso:Url`/`Turso:Token` 或 `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN`）；未配置且无持久盘时，容器重启仍会丢本地数据。
- 建议上线后：用第二个真实账号完成一场简短测评，再手动重启/触发一次部署，确认 `/Admin/Mbti` 仍可见该记录；并查看服务器日志中「人格星图云快照恢复成功」/「人格星图云快照已上传」记录。

## 17. 单场测评 1 小时超时自动撤回（2026-12-19）

### 17.1 规则

- 计时基准是**服务端** `MbtiSessions.StartedAtUtc`；从开始起满 **1 小时**（`MbtiService.SessionTimeLimit = TimeSpan.FromHours(1)`）仍处于 `in_progress` 的场次，视为超时。
- 适用于所有模式（标准版 / 完整版 / AI 智能体）和所有账号，包括管理员；计时按墙上时钟，不因暂停、关闭页面或服务器时区变化而暂停。
- 触发路径有三层，任何一条先到都会生效：
  1. **前台请求守卫**：`GET state`、`POST answer`、`POST finish`、开始新测评、概览等入口先调用 `WithdrawExpiredSessionsAsync()` 并返回 `withdrawn=true`（或直接重定向），避免用户继续作答；
  2. **后台托管服务**：`MbtiSessionTimeoutService`（`BackgroundService`）启动约 4 秒后开始，此后每 **30 秒** 扫描一次，无需任何用户访问也能撤回；
  3. **管理端读取**：管理后台加载总览 / 记录 / 详情前也会先扫描一次，保证管理员看到的状态不滞后。
- 撤回结果：`Status` 仍为 `in_progress`（用于保留「未完成」语义），`IsVoided=true`、`VoidedAtUtc=now`、`VoidSource='timeout'`；作答、AI 日志保留；**不生成报告、不授予头衔**。
- 配额：标准/完整版只释放周配额；AI 版不占基础次数，但会释放在基础版完成时得到的那枚星钥（当 `AiUnlockExpiresAt > now` 且 `AiUnlockUsedByPublicId` 指向本场时，将其置空），让用户可以在有效期内用同一枚星钥重新开始。
- 用户体验：超时后在 Test 页的下一次提交 / 状态读取会返回 withdrawn，并被重定向到 `/Mbti?withdrawn=timeout`，页面顶部显示金色提示「本次测评已超过 1 小时未完成，系统已自动撤回；占用的每周次数与 AI 星钥已释放，可重新开始。」；若用户直接回到着陆页或「我的星图」，后台扫描已将其撤回，该场次不再出现在个人历史（个人历史仅列已完成 / 已终止且未撤回的场次），配额已恢复可用；管理员端仍保留记录并显示「超时撤回」。
- 管理员可**恢复**超时撤回记录：
  - 普通 / AI 风控终止的进行中场次：清除 `Voided` 字段，重新占用配额，`StartedAtUtc=now`，重新获得 1 小时；
  - 超时撤回的 AI 场：要求星钥仍存在、未过期且未被其他记录占用，恢复时重新占用 `AiUnlockUsedByPublicId`，并重新计时；
  - 恢复提示与按钮在记录抽屉中展示；撤销恢复即重新进入已撤回状态（不改写 `VoidSource`）。
- 不可撤回已完成/已终止的记录；管理员仍可「永久删除」任意记录。

### 17.2 主要文件

- `Services/Mbti/MbtiSessionTimeoutService.cs`：后台定时扫描托管服务（`AddHostedService`）。
- `Services/Mbti/MbtiService.Timeout.cs`：`WithdrawExpiredSessionsAsync`、`BuildWithdrawalResponseIfNeededAsync`、`IsSessionExpired`、`WithdrawExpiredSessionCoreAsync`（配额/星钥释放）。
- `Services/Mbti/MbtiAdminService.cs`：列表/详情补齐 `voidSource`、`voidedAt`；恢复超时场次时 `StartedAtUtc` 重置、AI 星钥重新占用；后台读取前扫描。
- `MbtiService.cs` / `MbtiAdminService.cs`：各入口守卫；状态 JSON 增加 `withdrawn` / `redirectUrl` / `autoWithdrawn`。
- `Controllers/MbtiController.cs`、`Views/Mbti/Index.cshtml`、`Views/Mbti/Test.cshtml`、`Views/Mbti/Privacy.cshtml`、`Views/Mbti/Disclaimer.cshtml`：重定向、提示与会话有效期文案。
- `wwwroot/js/mbti-test.js`：处理 `withdrawn`（`goWithdrawn`）并跳转 `/Mbti?withdrawn=timeout`。
- `wwwroot/js/mbti-admin.js`、`wwwroot/css/mbti-admin.css`：`超时撤回` 状态徽章、红色 `mbta-timeout-banner` 提示、`恢复记录` 操作与确认文案（超时 AI 场重新占用星钥）。
- `MbtiService` 另对 AI 报告的 `AiReportTimeoutSeconds` 与出题 `AiTimeoutSeconds` 分离（见第 6 节）。

### 17.3 验收记录（2026-12-19）

- 自动化：`scripts/test_mbti_timeout.py`（独立测试实例 5092，隔离测试库）最终 `ALL PASS`：
  - 打开旧场 test 页 → 302 到 `/Mbti` 并显示 `e-notice`；`state` 返回 `withdrawn=true`；answer / finish 均被拒绝并返回 withdrawn。
  - 不访问任何 API，后台托管服务约 11 秒后完成扫描并撤回（`isVoided=1, source=timeout`），配额释放、概览无 active。
  - 管理列表 / 详情含 `isVoided`、`voidSource=timeout`、`voidedAt`；状态筛选「已撤回」可见。
  - 管理员恢复：清空 void 字段、`StartedAtUtc` 重置、恢复后不会立刻被再次撤回、配额重新占用；AI 场恢复时星钥重新占用，超时撤回时星钥释放。
  - `/Mbti?withdrawn=timeout` 渲染提示；最终清理后原始 5 场记录、0 条残留、0 条 voided。
- 浏览器 QA（`scripts/ego/timeout-qa.mjs`，1440×900 与 390×844）：
  - 将 `StartedAtUtc` 调早 61 分钟后，在 Test 页点击选项 → 自动跳 `/Mbti?withdrawn=timeout`，提示条显示；首页状态卡显示配额恢复 1 次可用。
  - 管理台「测评记录」出现 `超时撤回` 徽章行（`配额已释放`）；抽屉显示红色「超时自动撤回」说明与「恢复记录」按钮；390 宽下卡片正常、无横向溢出。
  - 测试场次已通过管理员接口永久删除；验收截图见 `docs/screenshots/55-*` 至 `58-*`。
- 主实例：`dotnet build` 0 errors；后台运行于 `http://127.0.0.1:5088`，数据库恢复为 5 条初始记录、0 条 voided。

### 17.4 边界

- 目前固定为 **1 小时**，未提供后台可调项；如需改时长，修改 `MbtiService.SessionTimeLimit` 并重新构建。
- 超时判定使用服务器 UTC 时间（`MbtiClock.UtcNow`）；若服务在超时期间停机，重启后下一次请求或首轮后台扫描会补做撤回（不会恢复配额以外的其他东西，例如已写答案保留但不产生报告）。
- 管理员恢复超时 AI 场时若星钥已过期或被其他场占用，会明确提示无法恢复；此时可撤回/删除记录或让用户重新完成基础版获取新星钥。
- 超时撤回释放的是**配额与星钥占用**；用作废的 `PublicId` 仍保留在数据库与后台记录中，直至管理员永久删除。

---

## 18. 用户删除全部测评数据：用户端不可恢复 + 管理员审计保留（2026-12-19）

### 18.1 规则

- 用户点击「删除我的全部测评数据」后，**本人端立即且不可恢复地看不到任何旧测评**：历史列表、报告、答题页、头衔/佩戴、最近一次点亮、AI 星钥解锁资格、导出内容都不再包含;再访问旧报告/答题链接会回到 `/Mbti` 并显示提示。
- **本周已用次数不重置**：删除不会释放配额，也不会返还已消耗的 AI 星钥；`MbtiUserQuotas` 行与管理员按用户设置的周上限覆盖全部保留。其它账号/其它周的数据不受影响。
- **管理员仍可查看完整记录**：记录列表仍显示该用户的会话、结果、逐题作答、AI 日志、头衔记录与备注；并新增「用户已删除」徽标、状态筛选「用户已删除」及详情抽屉的审计提示横幅。该访问用于安全审计、防滥用与争议处理。
- 管理员此前已做的「撤回记录 / 恢复记录 / 永久删除」语义不变；本变更仅针对**用户自主删除**。真正的硬删除仍只有管理员的「永久删除」。

### 18.2 实现

- 数据字段：`MbtiSession.UserDeletedAtUtc`、`MbtiTitleAward.UserDeletedAtUtc`（`TEXT NULL`）；`MbtiDbContext` 启动时自动建列，`MbtiLocalAuthService` 对旧库做 `ALTER TABLE` 升级。
- `MbtiService.Profile.cs::DeleteMyDataAsync`：给该用户所有未删除的会话写 `UserDeletedAtUtc`、给头衔写 `UserDeletedAtUtc` 并 `IsEquipped=false`，删除 `MbtiProfiles` 与 `MbtiConsents`；**不删除** `MbtiAnswers`、`MbtiAiLogs`、`MbtiUserQuotas`，也不改 `LastResetAtUtc`/配额覆盖。返回 `{ success, message, deletedSessions, deletedAnswers:0, deletedTitles }`。
- 用户侧过滤：`GetOverviewAsync`（历史/最近报告/最近终止/佩戴/星钥/配额）、`GetStateAsync`/`SubmitAnswerAsync`/`FinishEarlyAsync`（`UserDeletedAtUtc != null` 时返回 `{ success:false, code:"deleted", message:"你已删除这场测评的数据，原记录不可恢复。", redirectUrl:"/Mbti?deleted=1" }`）、`GetReportViewDataAsync`（`CanView = isAdmin || (IsOwner && UserDeletedAtUtc == null)`）、`ExportMyDataAsync`、`FindUnlockAsync`/`FindUsableUnlockAsync`、成员光谱/首页展示、AI 风控历史基线、AI 出题上下文、`MbtiTimeoutService` 自动撤回扫描都排除已删除会话；已删除头衔不进入光谱/佩戴/公开档案。
- `MbtiController`：Test/Report 命中已删除会话时 302 回 `/Mbti` 并写 `TempData["MbtiNotice"]`（提示「你已删除这场测评的数据，原记录不可恢复。本周已用次数不会重置；管理员仍会为安全审计保留记录。」），`MbtiController.Index` 已渲染 `ViewBag.Notice`。
- 管理端（`MbtiAdminService` / `MbtiAdminApiController` / `wwwroot/js/mbti-admin.js` / `wwwroot/css/mbti-admin.css`）：`GetSessionsAsync` 支持 `status=user_deleted`（同时保留 `all/active/completed/terminated/voided`）；列表项新增 `userDeleted`、`userDeletedAt`；详情新增 `userDeleted`、`userDeletedAt` 与「用户已删除全部测评数据」说明横幅；CSV 导出增加「用户已删除」列；记录列表行出现「用户已删除」pill（与「已完成」状态徽标并存），移动端卡片同样显示；详情抽屉仍有全部逐题答案、AI 日志、管理员备注、撤回/恢复/永久删除操作。
- 隐私说明 `Views/Mbti/Privacy.cshtml` 已同步为「本人端永久移除且不可恢复；管理员为安全审计保留受限记录；不重置本周已用次数」；`Views/Mbti/Me.cshtml` 与 `wwwroot/js/mbti.js` 的删除确认弹窗明确提示「不可恢复、本周次数不重置、管理员仍保留审计记录、AI 星钥解锁资格失效」。

### 18.3 验收记录（2026-12-19）

- `dotnet build` 0 errors / 45 warnings。
- 自动化：`scripts/test_delete_semantics.py`（独立实例 5092，隔离测试库 `App_Data/mbti-delete-test.db`）最终 `ALL DELETE-SEMANTICS CHECKS PASSED`：删除前后 `used=1` 不变；管理员仍能读取 1 场 tester 会话与 46 条答案；`user_deleted` 筛选命中；tester 的 overview 历史/头衔/星钥为空；旧报告/Test 页面重定向并提示；其它用户数据与其他周不受影响；删除后导出不再含旧测评；管理员备注与审计字段仍可读。
- 浏览器 QA（`scripts/ego/v112-delete-qa*.mjs`，1440×900 + 390×844）：管理列表 5 条，tester 行含「已完成 · 用户已删除」；筛选只剩 tester；抽屉显示审计横幅与完整答案；tester 登录后 `/Mbti/Me` 0 条历史、0 枚头衔、无旧报告链接，仍显示 `本周已用 1 / 1 次`；访问旧 Report/Test 链接 302 回 `/Mbti` 并提示；移动端管理卡片含「用户已删除」且无横向溢出。截图：`docs/screenshots/62-*` 至 `66-*`。
- 主库 `App_Data/mbti.db` 恢复为 5 条初始会话（demo 4 条 + tester 1 条，0 条用户已删除），tester 仍可正常查看自己的「月海吟游者」报告；测试库、测试日志与临时探针已清理；主站运行于 `http://127.0.0.1:5088`。

### 18.4 边界与注意

- 该语义是产品决策：用户端「不可恢复」与管理员审计保留并存；若未来需要真正物理删除（例如法律强制删除请求），请使用管理员「永久删除」或后台清理，并注意它将释放配额占用并让本周已用次数下降。
- 管理员在记录抽屉看到的「用户已删除」仅为审计提示，不代表该记录被撤回：它仍占用用户本周配额；管理员「撤回记录」会释放配额，但不会恢复用户端可见性（`UserDeletedAtUtc` 不会被清空）。若管理员希望彻底移除，请使用「永久删除」。
- 已删除的 AI 星钥解锁资格不会因管理员「撤回记录」或「恢复记录」而自动回来；用户需重新完成标准版/完整版获取新星钥（与现有星钥规则一致）。

---

## 19. AI 智能体题量扩容（V1.0.4，2026-12-26）

> 时效说明：本节是 2026-12-26 的 V1.0.4 验收记录，当时三档时长仍为 5 / 10 / 15 分钟；**V1.0.5 起三档时长改为 30 / 40 / 50 分钟**（见第 20 节）。核心题量 44 / 60 / 76、内容题 40 / 56 / 72、交叉体系 24 / 36 / 48（题库 50 题）、注意力 4 题与最少答题门槛 14 / 20 / 26 均沿用；下面的旧时长名称仅作历史记录。

> 用户反馈「AI 智能体部分题量太少了，给我增多」。本轮只增加 AI 智能体三档的核心题量与交叉体系题池，**不改变** 5 / 10 / 15 分钟时长、计分、可信度、AI 星钥、配额、风控与 1 小时超时规则；标准版 44 题、完整版 88 题保持不变。

### 19.1 新题量（核心题，不含最多 2 道边界追问）

| 时长档 | 核心题数 | MBTI 内容题 | 交叉体系题 | 注意力校验 | 至少答满可提前生成 | 全部答完（含最多 2 追问） |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 分钟 · 光年速写 | **44** | 16 | 24 | 4 | 14 | 46 |
| 10 分钟 · 深空探索 | **60** | 20 | 36 | 4 | 20 | 62 |
| 15 分钟 · 超维共鸣 | **76** | 24 | 48 | 4 | 26 | 78 |

- 相比 V1.0.3 的 26 / 34 / 42，三档核心题量分别增加 **18 / 26 / 34 题**，其中内容题由 22 / 30 / 38 增至 **40 / 56 / 72**。
- 提前生成门槛（`minEarlyFinish`）从 8 / 12 / 16 调整为 **14 / 20 / 26**；时间到点自动收束、对局中无分数泄露等原有规则不变。
- 交叉体系题仍保持「同一场不重复」；题量增加后，AI 版也能覆盖更完整的大五 / DISC / 霍兰德 / 依恋映射。

### 19.2 交叉体系配比与题库

- `Data/mbti-cross-bank.json` 由 26 题扩至 **50 题**：大五 `BIG_N` 12、DISC 16（D/I/S/C 各 4）、霍兰德 `RIASEC` 12（R/I/A/S/E/C 各 2）、依恋 `ATTACH` 10（焦虑 5 / 回避 5）。
- 新题仍为 5 点同意度陈述句，按 `(value - 3) × direction` 计分；大五 facet 每项 2 题，DISC / 霍兰德保持全正向，依恋两个维度各保留正反双向（ANX 3 正 2 反、AVOID 2 正 3 反）。
- AI 计划按档位取：
  - 5 分钟：`BIG_N 4`（2 正 2 反）、DISC 每类 2（8）、RIASEC 每类 1（6）、依恋各 3（6）→ **24**；
  - 10 分钟：`BIG_N 6`（3 正 3 反）、DISC 每类 3（12）、RIASEC 每类 2（12）、依恋各 3（6）→ **36**；
  - 15 分钟：`BIG_N 10`（5 正 5 反）、DISC 每类 4（16）、RIASEC 每类 2（12）、依恋各 5（10）→ **48**。
- 每档答题计划的正面 / 反面方向差不超过 1、四轴合计方向平衡；注意力仍为 4 题、不重复且每场同时包含指令陷阱题与期望 1、期望 5 的题。
- 校验器 `scripts/validate_mbti_cross.py` 已同步：断言 50 题、四体系分布、方向分布与确定性 ID 重排；`scripts/validate_mbti_core.py`、`scripts/validate_mbti_types.py` 仍通过。

### 19.3 实现与文案

- 服务端：`Services/Mbti/MbtiCatalog.cs` 的 `GetAiDurationMeta` 返回 `(coreMin, minEarlyFinish, label, desc)`：5 分钟 `(44, 14, …)`、10 分钟 `(60, 20, …)`、15 分钟 `(76, 26, …)`；`BuildAiContentPlan` 改为按新档位产出 MBTI 内容题（16/20/24）与交叉体系题（24/36/48），并移除旧的 8/10/12 与 14/20/26 小配比。计划中核心题 `PlannedTarget = 44/60/76`，边界追问 `FollowUpTarget` 仍按 0–2 计。
- 文案：着陆页模式卡（「5 / 10 / 15 分钟 · 44–76 题」）、开始确认弹窗、首页宣传条、隐私声明与免责声明、`/Mbti/Me` 配额说明均改为 44 / 60 / 76；`wwwroot/js/mbti.js` 的动态题量来自 `/api/mbti/overview` 的 `settings.aiDurations`（`{5:44,10:60,15:76}`，`minEarlyFinish` 对应 14/20/26），静态文案只作首屏占位。
- 未改动：`MbtiScoringService` 计分公式、`MbtiIntegrityGuard` 风控阈值、`MbtiService` 计时/超时、AI 星钥与配额、报告结构（核心答案增加后仍生成完整报告）。

### 19.4 验收记录（2026-12-26）

- **题库校验**：`validate_mbti_core.py`、`validate_mbti_cross.py`（50 题，分布 12/16/12/10，方向 39 正 / 11 反）、`validate_mbti_types.py` 全部通过。
- **构建**：`dotnet build MyPersonalWebsite.csproj -v minimal --nologo -o .qcount-build` → **0 errors / 10 warnings**（NuGet 安全公告既知）。因工作目录已有其他进程占用默认 `bin`，本轮用隔离输出 `.qcount-build` 构建并运行独立测试实例 5091；主站默认输出目录未覆盖，部署前需在常规环境重新构建发布。
- **自动化**：`scripts/test_ai_question_counts.py`（独立实例 5091，隔离测试库 `App_Data/mbti-qcount-test.db`）最终 **`ALL AI QUESTION-COUNT CHECKS PASSED`**：
  - `overview.settings.aiDurations` 返回 5→44 / 10→60 / 15→76，`minEarlyFinish` 14 / 20 / 26；
  - AI 5 / 10 / 15 分钟三档生成的 `PlanJson` 分别为 44 / 60 / 76 核心题；MBTI 内容题 40 / 56 / 72 且每道唯一，注意力 4 题不重复；交叉体系配比、方向约束与目标分布全部通过（交叉体系三档分别为 24 / 36 / 48 题）；
  - 全部答完：AI 5 min 共答 46 题（核心 40 内容 + 4 校验 + 2 追问）、10 min 61 题（56 + 4 + 1）、15 min 78 题（72 + 4 + 2）；报告均成功生成并含五体系，核心题无重复；
  - 提前生成门槛：5 分钟档答 13 题时 `canEarlyFinish=false` 且 `POST finish` 返回 `too_early`，第 14 题后允许生成并成功返回报告；
  - 三场临时会话已通过管理员接口永久删除，测试库无残留。
- **说明**：本轮本地无 DeepSeek Key，三档均走本地心象推演引擎，故验证的是本地题库/动态计划/报告回退路径；实时 AI 出题与报告增强路径未在本轮复测（其服务端接口未改，计划结构对 AI 出题提示兼容）。SQLite `PlanJson` 里 `FollowUpTarget` 初始为 0，到核心结束才确定，属预期。
- 相关更新：模式卡与开始弹窗的文案已同步（`Views/Mbti/Index.cshtml`、`Views/Mbti/Privacy.cshtml`、`Views/Mbti/Disclaimer.cshtml`、`Views/Mbti/Me.cshtml`、`wwwroot/js/mbti.js`）。

## 20. AI 长程探索升级（V1.0.5，2026-12-31）

### 20.1 需求与总览

用户要求：「AI三档时间分别改为（30min/40min/50min）并且自动预加载2-3题缩短时间。用户点击探索按钮时下滑到三档那个选择界面，不要自动开始普通版。最后分析的加载界面高级一点。」

本轮改动四件事：**三档时长改为 30 / 40 / 50 分钟**、**AI 会话后台预载接下来的 3 题**、**着陆页 CTA 改为平滑下滑到三档选择**、**把「生成星图」过渡层升级为 STAR MAP SYNTHESIS 引擎级加载体验**。评分公式、可信度权重、风控阈值、AI 星钥、配额、1 小时自动撤回、标准版 44 题与完整版 88 题均未改变。

| 项目 | V1.0.4（旧） | V1.0.5（现） |
|---|---|---|
| AI 三档时长 | 5 / 10 / 15 分钟 | **30 / 40 / 50 分钟** |
| 目标核心题量 | 44 / 60 / 76 | **44 / 60 / 76**（沿用） |
| 内容题 / 交叉体系 / 注意力 | 40 / 24 / 4；56 / 36 / 4；72 / 48 / 4 | 同左 |
| 最少答题门槛 `minEarlyFinish` | 14 / 20 / 26 | 14 / 20 / 26（30 / 40 / 50 分钟档） |
| 三档名称 | — | 30「光年速写」、40「星轨漫游」、50「深空测绘」 |
| 逐题等待 | 每题实时调用，等待下一题 | **开始即后台预载 3 题**，优先复用，边答边补至 3 题 |
| 着陆页主 CTA | 点击直接弹出并开始标准版 | **平滑滚动到三档选择区**，由用户自己选版本 |
| 生成过渡层 | 单环 + 静态四步卡 | **星图合成引擎**：极光、轨道仪、四阶段文案、连续进度、遥测三格、三端适配 |

> 说明：AI 模式无「30 分钟固定默认」——三档均可在开始弹窗切换；打开 AI 弹窗时默认高亮中间档 **40 分钟**（`mbti.js` 的 `activeDuration` 初值），选 30 即 44 题 / 1800 秒，选 50 即 76 题 / 3000 秒。标准版、完整版仍无用户可选时长。

### 20.2 时长、题量与计时口径

- `Services/Mbti/MbtiCatalog.cs`：`AiDurations = { 30, 40, 50 }`；`GetAiDurationMeta`：30 → `(44, 14, "30 分钟 · 光年速写", "约 44 题 · 轻量扫描四维与多体系底色 · 预载 3 题")`；40 → `(60, 20, "40 分钟 · 星轨漫游", "约 60 题 · 兼顾稳定性与跨体系覆盖 · 预载 3 题")`；50 → `(76, 26, "50 分钟 · 深空测绘", "约 76 题 · 更充分的边界辨识与依恋/兴趣采样 · 预载 3 题")`。
- 会话计时按所选档位从开始计入：30 / 40 / 50 分钟；倒计时到点且已达门槛自动收束；未达门槛不得提前生成（`too_early`）。**1 小时未完成自动撤回**为独立兜底，与档位无关（最长 50 分钟档仍留 10 分钟余量）。
- AI 星钥、每周基础次数与风控终止扣次规则不变：基础版正常完成才解锁 1 枚星钥，AI 版不占基础次数；风控异常终止仍扣本次次数 / 星钥；超时撤回释放次数并恢复星钥可用。
- 题库门槛修复：`MbtiQuestionBank.Validate` 已从旧的 `6 / 8 / 6 / 6` 更新为交叉体系池实际规模 **12 / 16 / 12 / 10**（`Data/mbti-cross-bank.json` 50 题）；`scripts/test_ai_question_counts.py` 的三档时长/元数据预期已同步为 30 / 40 / 50（本轮实测见 20.6，独立脚本 `qa_ai30_*` 为主）。

### 20.3 预加载（Prefetch）机制

实现文件：`Services/Mbti/MbtiService.Prefetch.cs`（`CleanPrefetchCache` / `QueueAiPrefetch` / `RunAiPrefetchAsync`）、`Services/Mbti/MbtiQuestionPrefetchQueue.cs`、`MbtiSession.PrefetchedQuestionsJson`（`Models/MbtiModels.cs`，启动时按需补列）。会话计划存于 `PlanJson`，每项 `MbtiPlanEntry` 描述类型、轴、方向、面向与顺序。

- **何时触发**：AI 模式且 AI live（有 key）时，`StartSessionAsync` 与每次 `SubmitAnswerAsync` 成功后调用 `QueueAiPrefetch`；若缓存中有效题数少于目标则入队；后台队列以独立 scope 调用 `RunAiPrefetchAsync`，不阻塞作答请求。
- **预载多少**：配置 `Mbti:AiPrefetchCount`，默认 **3**，`Math.Clamp(raw, 0, 4)`；本轮未改 `appsettings.json` 时默认 3 即「自动预加载 2–3 题」的 3 题目标。
- **选哪些题**：从 `CoreAnswered + 1` 起向后找计划中 `Type == "ai"` 且尚未缓存的题目，最多补到 3 道；`CleanPrefetchCache` 过滤条件为 `PlanIndex >= CoreAnswered`、计划内且类型为 `ai`；缓存按 `PlanIndex` 去重、按 index 排序。这样当用户答完当前题后，`CoreAnswered` 递增，下一题正是缓存中的首位，可立即返回（不会跳过下一题，也不会用到上一题）。题目方向/面向由计划与 `ChooseFacetHint` 依据当前答案决定。
- **去重与防泄漏**：预载请求的 `avoid` 同时包含缓存题面、历史已答题面与当前题面，避免预载出与当前题/已见题重复的题；预载结果只保存于服务端 `PrefetchedQuestionsJson`，`/state` 与 `/answer` 仍只返回当前题，不提前把未来题发给客户端。
- **如何复用**：`EnsureCurrentQuestionAsync` 在计划下一题是 AI 题时先查预载缓存并命中即用（删除该缓存项），否则走原有实时生成；生成失败的预载项不会阻断流程，下一次会回退为实时生成或本地兜底。
- **计费与日志**：每次预载调用都走统一的 AI 日志与 token/成本统计；预载产生的调用即使最终未被使用也会记录（真实计费以完成调用为准，未完成请求按实际 usage 记录；取消/超时可能没有 usage）。后台只对 live 模式启用；未配置 key、本地引擎、标准版/完整版均不触发预载。
- **异常/结束**：`RunAiPrefetchAsync` 每次执行前重新读取会话并校验 `in_progress / stage=core / 未撤回 / 未删除 / 未达目标`；超时撤回、风控终止、完成报告后不会继续把旧会话当作活跃；后台任务有异常兜底并记日志。

### 20.4 探索按钮与三档选择

- `Views/Mbti/Index.cshtml` + `wwwroot/js/mbti.js`：Hero 主按钮 `#heroStartBtn` 保留按钮形态，点击由 `mbti.js` 接管：**若当前已有进行中的会话**则继续该会话（原有续测逻辑）；**否则**调用 `scrollToModes()` 平滑滚动到 `#modes` 三档选择区，不再打开开始弹窗、不再默认开始标准版。辅助按钮「探索三种版本」仍为 `href="#modes"` 锚点；仅在 hero 初次展示时提示下滑（不自动弹窗、不自动开始）。
- 平滑滚动：`scrollToModes()` 对 `#modes` 调用 `scrollIntoView({ behavior: 'smooth', block: 'start' })`，`prefers-reduced-motion` 时自动改为 `auto`；滚动落点 `#modes`（三档卡区域）。三档卡里的「开始标准版 / 开始完整版 / 开启 AI 超维探索」仍各自打开开始确认弹窗；AI 卡打开后可选 30 / 40 / 50，默认高亮 40。
- 首屏提示语由「30–50 分钟、约 44–76 题」等新口径替换旧「5–15 分钟」；首页 `_MbtiHomeShowcase`、`Me`、隐私与免责、测试页底部说明同步三档新时长；`mbti.js` 从 `/api/mbti/overview` 的 `settings.aiDurations` 渲染时长/题量/提前门槛，静态文案只做占位。

### 20.5 星图合成生成层（STAR MAP SYNTHESIS）

文件：`Views/Mbti/Test.cshtml`、`wwwroot/js/mbti-test.js`、`wwwroot/css/mbti-generating.css`（新，约 18 KB）；`wwwroot/css/mbti-generating.css` 在 `mbti-test.css` 之后加载，覆盖旧生成层样式以及 `eidolon-fx.css` 的 `.test-generating::after` 极光伪元素动画（`animation:none; transform:none; inset:0`），并把三枚 `.gen-aura` 收回视口内（`right:0/top:6%`、`left:0/bottom:0`、`top:0`），避免在 1440×900 下产生纵向/横向滚动条。

- **结构**：顶部品牌条 `EIDOLON 心象 · 星图合成引擎` + 右上 `SYNTHESIS IN PROGRESS`；中央轨道仪（多层同心环、金色核心、旋转弧、四枚 AXIS 标记、六枚 MIRROR 标记与星尘）；`WEAVING YOUR CONSTELLATION` 眉题；主标题/副标题；四步卡片 01 整理每一次选择 / 02 校准作答可信度 / 03 融合六重人格镜像 / 04 生成专属解读与头衔；`STAR MAP SYNTHESIS` 连续进度条与百分比；遥测三格 `AXES 04 / MIRRORS 06 / WEIGHTING 100%`；底部说明。
- **四阶段文案**（`showGenerating` 中每 1500 ms 步进）：①「正在编织你的星图」；②「正在校准作答的可信度」；③「正在融合六重人格镜像」；④「正在为你点亮星名」；对应进度目标 14 → 40 → 66 → 92；阶段标签：读取作答轨迹 → 校准可信度与权重 → 融合六维镜像 → 点亮星名与解读。数字用缓动追逐渐进值，`genProgressPct`、`genMeterStage`、`genSteps` 同步。
- **星图画布**：`initGenSky` 在 `#genSky` 上用 Canvas 2D 绘制星图节点、连线、扩散环与星火；30 fps 节流、DPR ≤2、移动端节点更少（约 10）、离屏/隐藏自动停绘；`prefers-reduced-motion` 下只画一帧静态星图，不启动 RAF。`state.genTimer` 负责阶段推进，`hideGenerating` 清 interval / RAF / 停止画布。
- **最短展示**：`MIN_GEN_SHOW_MS = 2400`；若报告完成更早会等满 2400 ms 再跳转，AI 正常慢速生成时则等报告返回；`navigateToReport` 用 `Math.max(0, 2400 - (Date.now() - genShownAt))` 定时跳转。报告返回极快（本地兜底约 1.6 s）时用户仍看到完整的四阶段收束，不会白屏闪一下。`AI_MIN_THINK_MS = 160` 仍保留。
- **适配**：桌面 1440×900、移动 390×844、低高度媒体查询、减少动态；无横向溢出；生成期间 `body.overflow=hidden`，结束后恢复。旧 `eidolon-fx.js` 不在测试页启用自定义光标/星屑，避免与测试页自带星空冲突（见第 18 节）。

### 20.6 验收记录（2026-12-31）

- **静态/构建**：`node --check wwwroot/js/mbti-test.js`、`dotnet build`（隔离输出 / `.build-r4`）通过；主站 `http://127.0.0.1:5088` 已由并行构建同步最新静态文件与程序集（`/api/mbti/overview` 三档元数据为 30/40/50、44/60/76、14/20/26；`/js/mbti-test.js` 含 `initGenSky`；`/css/mbti-generating.css` 含极光修复）。独立 QA 实例：**5095 本地引擎（测试库 `App_Data/mbti-prefetch-test.db`）** 与 **5096 live mock（测试库 `App_Data/mbti-prefetch-live.db`）**；未触碰主库 `App_Data/mbti.db`。
- **后端全流程（30 分钟档，隔离库）**：
  - `scripts/test_ai_question_counts.py`（已同步为 30/40/50，针对 5095 + `mbti-prefetch-test.db` 实跑）最终 **`ALL AI QUESTION-COUNT CHECKS PASSED`**：overview `30→(44,14) / 40→(60,20) / 50→(76,26)`；三档 `planned` 与计划长度 44/60/76、倒计时 1800/2400/3000、各档 `minEarlyFinish` 14/20/26；MBTI 内容题 40/56/72、交叉体系 24/36/48、注意力 4 题、目标分布与方向均衡、本地回退核心题无重复全部通过；全量作答 46/61/78 题（含实际追问）均生成本地报告；AI-30 第 13 题 `too_early`、14 题后允许并成功生成；全部测试会话已清理，5095 QA 库 sessions=0、TitleAwards=0。
  - `scripts/qa_ai30_full_live.py`（mock DeepSeek、AI30）：答完 46 题（44 核心 + 2 追问），生成完整报告，`engine=deepseek`，mock 的 `headline`/章节进入报告；记录 `AiCalls=102`、`PromptTokens=42880`、`CompletionTokens=5880`、`Cost=0.1328`、`AiLogs=102`（含预载、追问与报告调用）；删除测试会话成功。预供应答时延在缓存命中后约 **15–32 ms**（对比实时生成约 1 s+）。
  - `scripts/qa_ai30_early_live.py`：答 13 题时 `canEarlyFinish=false`，`POST finish` 返回 `too_early`；答 14 题后可提前生成，报告成功并来自 mock，删除成功。
  - `scripts/qa_ai30_full_local.py`（不接 AI，本地引擎）：AI30 答 44 核心 + 1 追问（共 45 答）→ 完整本地报告；AI40 / AI50 计划分别为 60 / 76 题、门槛 20 / 26；删除成功。
  - `scripts/qa_main_prefetch_check.py` / `scripts/qa_ai30_smoke.py`：主库上下文冒烟创建 AI30 → 44 题计划、最少 14；本地模式无预取（AiCalls=0），清理会话。预取边界修复：`CleanPrefetchCache` 由 `>` 改为 `>= CoreAnswered`，修复了预载题被提前过滤、下一题仍走实时生成的 off-by-one；复测预取命中生效（实时 1 s+ → 15–32 ms）。
- **预取专项（live mock，30 分钟档）**：开始后后台并发预生成 3 题（受 mock 小池重复影响，首次可能只写入 2 道唯一题，下一次补足到 3 道）；答题时依次复用接下来的预取题；每次作答后按需补齐；`AiCalls` 随预取/复用变化并完整记入 session 与 AI 日志。mock 无法代表真实 DeepSeek 的时延，但验证了并发、去重、复用、边界与回退逻辑。
- **浏览器验收（ego-browser 0.6.6.28，QA 实例 5095 本地模式）**：
  - **主站 5088 复测**（`scripts/ego/qa-main-landing.mjs`，新版全站主题 + 当前构建）：桌面 `#heroStartBtn` 文本「开启我的星图」→ 点击后 `scrollY=924`、`#modes.top=0`、`#startModal.is-open=false`、URL 仍 `/Mbti`，无弹窗、未开始任何版本；移动 390×844 → `scrollY=835`、`#modes.top≈134`（三档区域进入视口）、无横向溢出、未自动开始。截图 `qa-main-5088-after-hero-click.png`、`qa-main-5088-mobile-modes.png`。
  - `scripts/ego/qa-ai30-landing.mjs`：桌面点 Hero「开启我的星图」→ `scrollY=924`、`#modes.getBoundingClientRect().top=0`、`#startModal.is-open=false`、URL 仍 `/Mbti`（未自动开始）；移动 390×844 → `scrollY=969`、`#modes.top=0`、URL 不变。AI 卡 → 弹窗打开，默认高亮 40，三档按钮 `30 / 40 / 50` 全在；选 30 后摘要更新为「44 题」；关闭正常。截图 `qa-ai30-01-scroll-to-modes.png`、`qa-ai30-02-modal-default.png`、`qa-ai30-03-modal-30min.png`、`qa-ai30-04-mobile-modes.png`。
  - `scripts/ego/qa-ai30-generating2.mjs` 与 `qa-ai30-gen-shot.mjs`：开始 30 分钟档（倒计时约 29:56，目标 44 题）；答 13 题时「提前生成报告」隐藏、第 14 题后可见；点击提前生成后四阶段生成层出现；在 `MIN_GEN_SHOW_MS=2400` 内以 `window.setTimeout` 截留延迟 ≥1000ms 的跳转回调，完成 650 ms / 1900 ms 两轮截图并读取指标：桌面 1440×900 `scrollWidth/scrollHeight == clientWidth/clientHeight`（1440/900、无滚动条、无越界元素）；移动 390×844 同样 390/844 无滚动条；阶段 `activeStep 0 → 3`，进度 `11% → 65%`（桌面）、`9% → 78%`（移动）；随后放行跳转，报告 URL 正确、`h1` 正确、`document.documentElement.scrollWidth - clientWidth = 0`。截图 `qa-ai30-13-generating-desktop-650ms.png`、`qa-ai30-14-generating-desktop-1900ms.png`、`qa-ai30-13-generating-mobile-650ms.png`、`qa-ai30-14-generating-mobile-1900ms.png`。所有测试会话已通过 `DELETE /api/mbti/admin/session/{publicId}` 清除（HTTP 200）。
  - 观察：桌面端 1900 ms 画面为第④阶段「正在为你点亮星名」、84% 前后；移动截图因截图耗时分别落在更晚阶段（35% / 82%），但排版与四阶段均完整可见。
  - 已知测试脚本产物：`qa-ai30-09-report-*.png` 抓到的是站点新版全屏转场「Chris Hopper · 正在展开下一站」（当时报告已加载、评估读到了 correct h1；只是转场遮罩未消失），不能作为报告截图；报告功能验证以 h1、URL、overflow=0 与后端报告生成结果为准。旧报告截图见第 12 节。
- **清场**：QA 实例上的 AI30 全流程/早停/边界/生成层测试会话均已删除；主库 `App_Data/mbti.db` 未被本轮 QA 修改。验证结束后已停止 5095 / 5096 与 mock 5101，仅保留主站 5088 运行；QA 测试库 `App_Data/mbti-prefetch-test.db` 与 `App_Data/mbti-prefetch-live.db` 留作复查，不参与主站。

### 20.7 已知边界与注意事项

- 本轮在本地无真实 DeepSeek Key，live 预取/报告路径使用本机 **mock OpenAI 兼容服务**（`scripts/mock_ai_server.py`）验证；mock 的固定小池导致部分生成重复或失败后回退，真实模型表现、实际时延与费用需上线后用真实 key 复测。后台 AI 日志会把预取调用、真实耗时、失败原因、token 与费用逐条记录。
- 预取会多发几道题的 AI 调用（目标是保持 3 道缓存）；若用户很快完成、进入追问/提前结束，未使用的预取结果可能已产生费用或仍在取消中。`Mbti:AiPrefetchCount` 设 0 即关闭预取（0–4 可调；默认 3）。
- 预取只用于 live AI 模式；本地引擎无需预取（本地题库即时）。预取题只存服务端，不向客户端提前暴露；修改 `PlanJson`/答案后按 `PlanIndex >= CoreAnswered` 清理。
- 三档名称、题量、时长来自 `/api/mbti/overview`；如旧资料/历史发布说明仍写 5/10/15，仅作为 V1.0.4 历史记录（见第 19 节时效说明）。`scripts/test_ai_question_counts.py` 已把断言同步为 30/40/50；当前验收脚本见 20.6。
- 验证时站点正在同步新版全站主题（新导航、转场），部分截图可能同时反映该主题；核心功能与 30/40/50、预取、生成层无关的改动未回退。

### 20.8 相关文件

`Services/Mbti/MbtiCatalog.cs`、`Services/Mbti/MbtiService.cs`、`Services/Mbti/MbtiService.Prefetch.cs`、`Services/Mbti/MbtiQuestionPrefetchQueue.cs`、`Services/Mbti/MbtiQuestionBank.cs`、`Models/MbtiModels.cs`、`Data/mbti-cross-bank.json`（50 题）、`Views/Mbti/Index.cshtml`、`Views/Mbti/Test.cshtml`、`Views/Mbti/Me.cshtml`、`Views/Home/_MbtiHomeShowcase.cshtml`、`Views/Mbti/Privacy.cshtml`、`Views/Mbti/Disclaimer.cshtml`、`wwwroot/js/mbti.js`、`wwwroot/js/mbti-test.js`、`wwwroot/css/mbti-test.css`、`wwwroot/css/mbti-generating.css`、`wwwroot/css/eidolon-fx.css`（仅测试生成层伪元素覆盖相关，见 `mbti-generating.css` 最终覆盖）；测试脚本见 20.6。

---

## 21. AI 前情探索与参考时间（V1.0.6，2026-12-31）

### 21.1 需求与总览

用户反馈（原文）：「AI测试前需要了解被测试者的当前所处情况，否则例如婚姻/工作等内容学生答不上来。应该有前情探索，并标注一定要如实填写才能有准确的结果。还有那个时间要标明为参考时间，否则测试者会知难而退。」

本轮做三件事：**AI 智能体版开始前增加「前情探索」**、**用真实生活处境适配 AI 出题 / 本地兜底 / 报告解读**、**把 30 / 40 / 50 分钟明确改为「参考用时」，到点不再自动交卷**。评分公式、可信度权重、风控阈值、AI 星钥、配额、每周次数、标准版 44 题、完整版 88 题均未改变。

| 项目 | V1.0.5（旧） | V1.0.6（现） |
| --- | --- | --- |
| AI 版开始前 | 直接进入时间选择 | **先完成「前情探索」，再选择参考用时并确认** |
| 出题情境 | 通用题面，可能默认职场 / 伴侣 | 按前情适配；学生 / 无职场经历 / 单身者避开职场、婚恋情境 |
| 必填信息 | 无 | 身份阶段、工作 / 实习经历、感情 / 婚恋状况、此刻最关注（均可选「暂不愿透露」）+ 勾选如实确认 |
| 三档时间含义 | 倒计时；到点且已达门槛自动收束 | **参考用时**；不设答题倒计时、到点不自动交卷；另设 1 小时安全上限 |
| 计时显示 | 「目标剩余」倒计时 | 「参考剩余」；超过后显示「参考已到 +mm:ss」并继续可答 |
| 法律文本 | v1.0 | 隐私声明 / 免责声明 **v1.1（2026-12-31）**，补充前情探索、参考时间、数据项与权利说明 |

### 21.2 前情探索（AI 智能体版）

- **入口与步骤**：`Views/Mbti/Index.cshtml` 的开始弹窗改为两步：`#startContextStep`（先让星图认识此刻的你）→ `#startConfirmStep`（开启 AI 智能体 · 超维共创，再选参考时间并同意）。仅 AI 模式显示第一步；标准 / 完整版仍直接进入原确认步骤。`wwwroot/js/mbti.js` 的 `openStartModal` / `goStartStep` / `validateStartContext` / `collectStartContext` / `updateContextSummary` / `submitStart` 等负责交互与提交；`#startContextBack` 可从确认步返回修改前情。弹窗 CSS 见 `wwwroot/css/mbti.css`（`.e-context-*`、`.e-truth-box` 等）。
- **四组单选**（来自 `Services/Mbti/MbtiUserContext.cs` 的 `LifeStages / WorkExperiences / Relationships / Foci`）：
  1. **身份与阶段**：在校学生（高中 / 大学 / 研究生等）、初入职场、职场多年、自由职业 / 创业 / 间隔期、其他、暂不愿透露；
  2. **工作 / 实习经历**：暂无职场经历、有实习 / 兼职经历、有全职工作经历、暂不愿透露；
  3. **感情与婚恋状况**：单身、恋爱中 / 有伴侣、已婚、其他 / 不便归类、暂不愿透露；
  4. **此刻最关注**：学业与成长、工作与职业、亲密关系、自我探索、日常生活与家庭、暂不愿透露。
- **补充说明**：可选，最多 160 字；服务端 `MbtiUserContext.FromInput` 去控制字符、截断至 160 字再入库；占位提示明确“请勿填写身份证号、手机号等敏感信息”。
- **如实填写确认**：必须勾选「我确认：以上信息来自我的真实情况。我理解前情只用于适配题目与解读、不参与评分；若填写不实，结果可能偏离真实的我。」未勾选不能下一步；服务端也强制校验 `TruthConfirmed`，缺失返回 `context_required` 与提示「请勾选确认：以上填写来自你的真实情况」。**必须如实填写，结果才会准确**——这句提示在弹窗顶部、确认步、测试页与本说明中均有强调；同时每项都提供「暂不愿透露」，不强迫披露。
- **服务端校验**：`POST /api/mbti/sessions` 的 AI 模式必须带 `userContext`（四组均须为合法选项或 `undisclosed`，`truthConfirmed=true`），否则 `success:false, code:"context_required"`，不会创建会话、不会消耗配额 / 星钥；管理员开启 AI 模式同样需填写（管理员账号免次数 / 星钥，但不豁免前情校验）。标准 / 完整版忽略并保存为空（`UserContextJson = null`）。
- **持久化**：`MbtiSession.UserContextJson`（`Models/MbtiModels.cs`；`MbtiBootstrapService.EnsureSessionSchemaAsync` 启动补列），保存原始代码 + 文本备注 + `TruthConfirmed`。仅管理员与本人可见；**不参与 MBTI / 交叉体系计分，不改变类型、头衔、稀有度、可信度**；不出现在首页、成员光谱或公开头衔展示中。`/Mbti/Me` 的历史列表不展示前情；导出的个人数据中每场会话包含 `userContext` 可读副本（标签 + 原始备注 + 是否确认）。
- **管理端**：记录详情抽屉顶部新增 `.mbta-context-banner`「AI 前情探索 · 仅管理员可见」，显示身份、工作 / 实习、感情、关注、补充与如实确认状态；「导出逐题作答」CSV 增加 `AI前情探索` 列；管理员仍可对已撤回 / 已删除记录看到前情（与记录审计一致）。`Privacy` / `Disclaimer` 已补充前情属于收集项、用途、保存位置、导出与删除说明，并把 `MbtiSettings.PrivacyVersion / DisclaimerVersion` 与页面统一升到 **v1.1（生效 2026-12-31）**；历史会话的 ConsentVersion 保持当时版本（v1.0），新会话记录 v1.1。

### 21.3 前情如何影响出题与解读

- **AI 出题 / 追问**：`MbtiService.cs` 在 `GenerateAiQuestionAttemptAsync` 的 system prompt 后追加 `MbtiUserContext.ToPromptBlock()`，user prompt 也带前情约束；`ToPromptBlock` 明确：只用于适配，不复述、不泄露背景，并列出「本题需要避开的情境」：学生 / 暂无职场经历者不得出现同事、上司、老板、客户、公司、办公室、开会、绩效、求职等职场设定，改写成校园、课堂、社团、小组作业、同学、老师、朋友、家庭；无伴侣 / 未透露者不得出现伴侣、恋人、配偶、婚姻、约会、分手、怀孕、育儿，依恋倾向改用亲近朋友、家人、信任的人、室友场景；有伴侣者可用日常亲密情境但不戏剧化、不预设性别或婚育。提示词要求题目读起来像自然普适的日常陈述，不点破背景。
- **适配校验**：`MbtiUserContext.QuestionFitsContext` 对生成的题目做硬词拦截（职场 / 婚恋词表）；不合适的生成会被拒绝并重试，仍失败则回退到本地题库的适配题面；`ChooseFacetHint` 与 `DescribeTargetForPrompt` 也按前情改写面向 / 目标说明（如 DISC 的「工作协作中的真实反应」→ 校园 / 日常情境）。`GenerateAiQuestionAttemptAsync`、`TryGenerateAiQuestionAsync`、`CreateAiModeQuestionAsync`、`GenerateFollowUpQuestionAsync`、`EnsureCurrentQuestionAsync` 与预加载队列（`MbtiService.Prefetch.cs` 的 `QueueAiPrefetch` / `RunAiPrefetchAsync` / `CleanPrefetchCache`）都传递同一份 `ctx`；预加载同样应用前情与适配校验，不会因后台预取绕过。
- **本地题库兜底**：`MbtiUserContext.AdaptBankText` 对本地题库做轻量措辞改写，保持测量方向与语义，只替换情境词（例：学生把「同事」→「同学」、「团队」→「小组」、「新项目」→「新活动」、「任务 / 方案」→「作业 / 活动」；无伴侣者把「伴侣 / 恋人 / 男友 / 女友」→「亲近的人」、「婚姻」→「长久关系」、「约会」→「见面」、「分手」→「闹别扭」）。实际效果示例（学生 / 单身）：`TF-06`「和同事意见不合…」→「和同学意见不合…」；`TF-09`「和伴侣闹别扭…」→「和亲近的人闹别扭…」；`TF-13`「看到同事一脸疲惫…」→「看到同学一脸疲惫…」；`ATTACH-11`「伴侣情绪低落…」→「亲近的人情绪低落…」。标准版 / 完整版不采集前情、不做改写（保持原通用题面）。
- **AI 解读**：`MbtiService` 的报告增强请求把 `context.ToReportFacts()`（身份、工作 / 实习、感情、关注、备注、是否如实、避让开关）作为事实块提供给模型，提示词要求结合真实生活处境解读但不复述 / 不暴露背景、不把前情当临床诊断；`report.UserContextSummary` 生成「在校学生 · 暂无职场经历 · 单身 · 关注学业与成长」，报告头部以 `.report-context-note` 展示「本次解读已参考你的生活前情：…」；无前情的历史报告不显示。本地引擎报告不因前情改变计分或类型，仅展示用户填写的前情摘要。

### 21.4 参考时间（不是倒计时）

- `wwwroot/js/mbti-test.js`：AI 模式计时器改为「参考用时」语义。初始标签 `#testTimerLabel` 为「参考剩余」，clock 从所选档位（30 / 40 / 50 分钟）倒数显示；**到达 0 时不调用 finish / 不跳转 / 不弹窗**，标签变为「参考已到」、clock 改为正向计时 `+mm:ss`，计时器加 `is-reference-over` 样式；用户可继续答题、提前生成（达到最少题数后）或退出。标准 / 完整版保持正向计时（已专注）不变。
- `Views/Mbti/Test.cshtml`：底部说明改为「参考时间」——页面的分时数只是参考用时，用来匹配题量与深度；不必耗满，到点不会自动交卷，按自己的节奏作答即可；系统另设 1 小时安全上限（超过 1 小时仍未完成会撤回并释放本次配额 / 星钥）。`wwwroot/css/mbti-test.css` 新增 `.test-timer.is-reference-over` 金色 / 暖色提示，不出现“红字警告 / 目标失败”。
- **1 小时安全上限不变**：`MbtiSessionTimeoutService` 与 `WithdrawTimeoutIfNeededAsync` 仍按 `StartedAtUtc + 60 分钟` 自动撤回（任何模式、含管理员）；AI 参考时间只是节奏建议，不是超时依据。达到 30 分钟档 14 / 40 分钟档 20 / 50 分钟档 26 题后仍可点「提前生成报告」；三档最少门槛不变。
- 开始弹窗文案：`选择参考答题时间`（旁注「仅作参考 · 按你的节奏作答，无需耗满」），每档显示「30 min · 参考 / 40 min · 参考 / 50 min · 参考」；下方注明「这里的分钟数是参考时间，用来匹配题量与深度，不是必须耗满的考场时限；你阅读题目时后台会预载后续 2–3 题，减少等待；答完核心题可提前生成报告（AI 可能追加 1–2 道边界追问）。真正会在 1 小时仍未完成时触发自动撤回。」摘要为「参考用时约 40 分钟」。默认仍高亮 40 分钟档，可改 30 / 50。
- 隐私声明 / 免责声明同步为「参考用时」：不设答题倒计时、到点不会自动交卷扣分，只有 1 小时安全上限会触发撤回；`PrivacyVersion / DisclaimerVersion` 至 v1.1（2026-12-31）。

### 21.5 验收记录（2026-12-31）

- **构建**：`dotnet build MyPersonalWebsite.csproj -o .build-context` 与 `-o .build-r4` 均 0 errors；`node --check wwwroot/js/mbti.js`、`node --check wwwroot/js/mbti-test.js` 通过；QA 实例 **5097**（`.build-context`，测试库 `App_Data/mbti-context-qa.db`，当前 PID 19224）与主站 **5088**（`.build-r4`，主库 `App_Data/mbti.db`，当前 PID 372）均由新代码启动；`/api/mbti/overview` 两者 `privacyVersion / disclaimerVersion = v1.1`、`aiDurations = [30,40,50]`。
- **API / 数据（`scripts/qa_context_api.py`，5097）**：AI 无前情 → `context_required` 且不建会话；`truthConfirmed=false` → 拒绝；非 AI 标准版无需前情可正常创建；学生 / 单身 / 无职场前情创建 AI30（44 题、1800 秒）成功并持久化；DB `UserContextJson` 正确；首题 / 后续本地适题为校园日常（无同事、无伴侣词）；同一前情在提前结束后报告 `userContextSummary` =「在校学生 · 暂无职场经历 · 单身 · 关注学业与成长」；管理端详情 `userContextText` 与逐题 CSV 含「AI前情探索」；删除成功；全部检查 `ALL CONTEXT API CHECKS PASSED`。
- **导出**：`scripts/qa_context_export_test.py` 验证 `/api/mbti/me/export` 的会话包含 `userContext`（`lifeStage=在校学生, workExperience=暂无职场经历, relationship=单身, focus=学业与成长, note=导出测试：大二在读。, truthConfirmed=true, summary=…`）；测试后 DELETE 200。
- **AI live 前情（mock 模型）**：5098 live 实例 + `scripts/mock_ai_server.py 5101`；`scripts/qa_context_live_test.py` 创建带学生前情的 AI30 会话，后台 5 条出题 AI 日志（1 道当前 + 预取）**全部**包含「【被测试者当前前情」块，含「在校学生」「不要出现同事」「不要出现伴侣」「大二在读…」；生成的题目无职场 / 婚恋禁用词。测试后 DELETE 200；5098 / 5101 已停止。真实 DeepSeek 仍需有 key 时上线复测（本轮为 mock 验证）。
- **浏览器 QA（QA 5097，ego-browser 0.6.6.32）**：
  - 桌面 1440×900：`#heroStartBtn` → `#modes.top=0`、滚动 924、未开弹窗；AI 卡 → 前情探索弹窗（`#startContextStep` 可见，标题「先让星图认识此刻的你」；4 组选项 + 备注 + 如实确认；未勾确认时「下一步」禁用）；填「在校学生 / 暂无职场经历 / 单身 / 学业与成长」+ 备注并勾选后下一步可用；确认步标题「开启 AI 智能体 · 超维共创」，摘要「参考用时约 40 分钟」、前情摘要与「修改前情」；选 30 后「参考用时约 30 分钟 / 44 题」；勾同意后可开始。截图 `qa-ctx-01-modal-context.png`、`qa-ctx-02-modal-filled.png`、`qa-ctx-03-modal-time.png`。
  - 测试页：开始后 timer「参考剩余 27:59」、参考时间说明、底部 1 小时上限；无「目标剩余 / 目标倒计时」旧文案；答 Q1 后到 Q2，题目无职场 / 婚恋词。把 DB `StartedAtUtc` 调到 31 分钟前：timer 显示「参考已到 +01:21」、class `test-timer is-reference-over`，等 5 秒仍停在 Q2 不自动交卷，继续答题可到 Q3。截图 `qa-ctx-04-test-student.png`、`qa-ctx-06-test-reference-over.png`。
  - 移动端 390×844：Hero 点击后 `scrollY=998`、`#modes.top=0`、无横向溢出；前情弹窗 panel clientH 804 / scrollH 1366 可滚动、四组可点选、未勾确认禁用、确认步含摘要与 30/40/50；开始后 `/Mbti/Test/c5d73983…`，Q1「我习惯做事留有余地，遇到变化时先稳住小组的情绪，再一步步调整。」、timer 参考剩余 29:58、页面 sw=cw=390、可纵向滚动。截图 `qa-ctx-08-mobile-context.png`、`qa-ctx-09-mobile-filled.png`、`qa-ctx-10-mobile-time.png`、`qa-ctx-11-test-mobile.png`。
  - 报告与管理端：创建并提前完成 AI30（`scripts/_context_report_seed.py`）→ 报告 h1=天穹统帅，`report-context-note` =「本次解读已参考你的生活前情：在校学生 · 暂无职场经历 · 单身 · 关注学业与成长」，无横向溢出；管理员抽屉 `.mbta-context-banner` 展示完整前情与「已确认如实填写」；截图 `qa-ctx-12-report-desktop.png`、`qa-ctx-13-report-context.png`、`qa-ctx-14-admin-drawer-context.png`。测试会话均 DELETE 200。
- **法律页与主站**：5097 与 5088 的 `/Mbti/Privacy`、`/Mbti/Disclaimer` 200，均含 v1.1、前情探索、参考用时；主站浏览器 `scripts/ego/qa-main-context.mjs`：`#heroStartBtn` 滚动 924 / `#modes.top=0` / 无弹窗；AI 模态初始「先让星图认识此刻的你」、未填时下一步禁用、勾如实确认后可用；确认步摘要「参考用时约 40 分钟」；选 30 → 44 题；勾同意后确认按钮可用；关闭弹窗后 URL `/Mbti`、无活跃会话、主页 `overview.privacyVersion=v1.1`、`aiDurations=[30,40,50]`；`/Mbti/Privacy` v1.1、含前情卡、overflow=0。截图 `qa-main-5088-context-modal.png`、`qa-main-5088-context-confirm.png`、`qa-main-5088-privacy-v11.png`。

### 21.6 已知边界

- 前情是**自述**，用于改善题目贴近度；不是心理测量学意义上的个性化诊断，也不能保证每道题都贴合。如实填写才能提高准确度；选项均可「暂不愿透露」，此时使用中性 / 适应后的题面。
- 本地词表替换是轻量改写，个别题目仍可能保留通用“任务”“团队”等词；AI 生成题经硬词拦截和重试，但属于规则拦截，不是人工逐题审校。前情不参与计分，所以不会改变同一组答案的类型 / 头衔 / 可信度。
- 历史会话（V1.0.6 前创建）没有 `UserContextJson`：报告不显示前情摘要，管理端不显示前情横幅；新会话才有。旧的 ConsentVersion 仍为创建时版本。
- AI 前情注入验证使用本机 mock（无真实 DeepSeek Key）；真实模型的遵循度 / 语言自然度需上线后用真实 key 抽检，后台 AI 日志可查请求原文。
- 参考时间到点后仍可继续作答，只有 1 小时安全上限会撤回；若选择拖延，记录 / 费用（AI 预取）仍会发生。三档题量与最少题数不变。

### 21.7 相关文件

新增：`Services/Mbti/MbtiUserContext.cs`。修改：`Models/MbtiModels.cs`、`Services/Mbti/MbtiBootstrapService.cs`、`Controllers/MbtiApiController.cs`、`Services/Mbti/MbtiService.cs`、`Services/Mbti/MbtiService.Prefetch.cs`、`Services/Mbti/MbtiService.Profile.cs`、`Services/Mbti/MbtiAdminService.cs`、`Views/Mbti/Index.cshtml`、`Views/Mbti/Test.cshtml`、`Views/Mbti/Report.cshtml`、`Views/Mbti/Privacy.cshtml`、`Views/Mbti/Disclaimer.cshtml`、`wwwroot/js/mbti.js`、`wwwroot/js/mbti-test.js`、`wwwroot/css/mbti.css`、`wwwroot/css/mbti-test.css`、`wwwroot/css/mbti-admin.css`、`wwwroot/js/mbti-admin.js`、`wwwroot/css/mbti-report.css`。文档：`docs/releases/V1.0.6.md`、本节。测试脚本：`scripts/qa_context_api.py`、`scripts/qa_context_export_test.py`、`scripts/qa_context_live_test.py`、`scripts/_context_report_seed.py`、`scripts/ego/qa-context-ui.mjs`、`qa-context-test.mjs`、`qa-context-over.mjs`、`qa-context-mobile.mjs`、`qa-context-report.mjs`、`qa-main-context.mjs`；截图 `scripts/ego-shots/qa-ctx-*`、`qa-main-5088-context-*.png`、`qa-main-5088-privacy-v11.png`。

### 21.8 上线与 Git 部署记录（2026-12-31 晚）

- **Git 提交**：`ac95b0ff2c9454ba83a6cee9277422fb6b3a117e`（`main`，父提交 `d537a6d…`）。在 Visual Studio 自带的 Git 命令行中提交（`d3dda2c…`，49 个文件），但本机到 GitHub 的 git 协议连接反复被重置；改用 GitHub Git Data API 写入同一棵树（`4ba5c858…`）生成远端提交，之后由 Render 自动部署。`scripts/_deploy_git_via_api.py` 为本次一次性部署脚本，不属于运行时代码。
- **生产验证（`https://chris-hopper.org`）**：隐私声明 / 免责声明已是 **v1.1** 并含前情探索、如实确认、参考时间；`/Mbti` 的 `mbti.js` / `mbti.css` 与本地构建哈希一致，含 `startContextStep` 与「参考答题时间」；`/api/mbti/overview` 的 `aiDurations` 为 30 / 40 / 50（44 / 60 / 76 题，早停门槛 14 / 20 / 26，描述含「预载 3 题」）。已认真实浏览器访问生产着陆页、隐私页与公开光谱。
- **上线后修复（迁移）**：生产旧库 `MbtiSettings` 仍为 `v1.0`，新会话的 `ConsentVersion` 仍会记录为 v1.0，与页面 v1.1 不一致。已在 `MbtiBootstrapService.InitializeAsync` 增加启动迁移：旧值为 `v1.0` 时把 `PrivacyVersion` / `DisclaimerVersion` 升到 `v1.1` 并更新 `UpdatedAtUtc`（在 Turso 云快照恢复之后执行，其他手工版本值不动）。用隔离库 `App_Data/mbti-migration-test.db`（将两版本强制改回 v1.0）验证：启动后 `/api/mbti/overview` 返回 v1.1，DB 中两版本与 `UpdatedAtUtc` 均更新；迁移测试库与进程已清理。随后把迁移与文档提交为 `b7c1676…` 并通过 API 推送为 `6fed55b…`（父 `ac95b0f…`）；Render 重启后已实测生产 `https://chris-hopper.org/api/mbti/overview` 的 `privacyVersion / disclaimerVersion` 均为 `v1.1`，隐私页为 v1.1 且含前情探索，`mbti.js` 原始字节与本地一致（SHA256 前缀 `DC768EFEAB34`），生产无需手工改设置。
- **本地环境**：`http://127.0.0.1:5088` 为本机主站（`.build-r4`，主库 `App_Data/mbti.db`，已是 v1.1）；QA 实例 5097 / 5098 与 mock 5101 均已停止。测试会话均 DELETE 清理；本地主库现有 5 场历史测试记录（V1.0.6 前创建，无前情字段）。
- **仍未配置真实 DeepSeek Key**：AI 前情注入（出题 / 追问 / 预取 / 报告提示词）用本地 mock 验证通过；真实模型上线后需用真实 key 抽检前情遵循度与语言自然度，后台 AI 日志可查看请求原文与 token / 费用。

> 发布说明见 [`releases/V1.0.6.md`](releases/V1.0.6.md)。
