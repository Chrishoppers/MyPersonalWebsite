# 一笔一划的落款，与每一次换页的过渡

*Edition III · The Wild Stroke · 2026*

首页首次进入时，冰蓝色的 **Chris Hopper** 会沿着 ArtierEN 字形的真实中心笔路，**一笔接一笔**写出来；四芒星落款后，写好的标志飞入真实导航栏。离开当前站点的站内页面时，现在由 **ASTRAL PASSAGE / 星门启幕** 接管：从你刚刚点击的位置打开光阑，星仪与刻度盘在蓝丝绒中展开，中央是一枚由**内联矢量文字直接排成**的发光字标，下一页就绪后，光阑再从中心收束，让新页面从背后显露。整个方案使用原生 CSS 与 JavaScript，不依赖第三方动画库。2026-12-27 的 Atelier 精修层统一了落款、换页帘与登录页的材质、留白和手机布局，并修复了表单登录被导航拦截的问题。

![桌面端一笔一划写成的落款帧](images/brand-motion-desktop.png)

## 首页 · 一笔一划的落款

| 相对开场起点 | 发生了什么 |
| --- | --- |
| 0 – 约 2.0 s | 21 道真实笔路按书写顺序逐笔显露：C 一道，h／r／i／s 各自先主笔后附笔，H 先两竖再横画，o 一圈，两个 p 各三笔，e 与末尾 r 完成收束。同一个瞬间只有一笔在前进；前面写好的笔画保留。 |
| 全程 | 夜蓝底与星尘保持缓慢呼吸；写好的字形呈同源冰蓝渐变，光点沿底部细线前进，文案从「正在落笔」走到「已落款」。 |
| 约 2.02 s 起 | 最后一笔之后，四芒星在字标右上角带回弹地亮起，冰蓝光晕与状态标题随之完成。 |
| 页面就绪后 | 完成的大字标以原位 FLIP 收进真实导航栏，飞行约 0.68 s，帘幕淡开；开场节点随后移除，滚动、点击和首页原有动画恢复。 |

如果网络资源慢，开场不会无限等待：完整书写开始后最多再等 0.22 s，就启动交接。Atelier 版本在本地预览实测约 3.0 s 完成落款、约 4.8 s 完成交接与清理（实际时间随设备与网络略有浮动）。手机上仍用同一份矢量字形和笔路顺序，字标约 355 px 宽，刊头、进度线、跳过按钮分别收紧，不横向溢出。

![手机端完成的落款帧](images/brand-motion-mobile.png) · [交接后的首页](images/brand-motion-after.png)

### 为什么会按笔画出现

[`_BrandOverture.cshtml`](../Views/Shared/_BrandOverture.cshtml) 中每个原字都是一组独立的 SVG `<path>`。每道笔路有自己的圆头笔宽、起点、长度和延时；JS 只通过 `stroke-dasharray / stroke-dashoffset` 让这一笔沿着路径生长，原字形轮廓作为遮罩把每一笔裁成锐利的印刷外形。因此写出来的不是整字淡入，也不是一整块遮罩平移，而是真正的单笔显露。完整字形一开始就在 DOM 里：无 JS、脚本失败或减少动效时，直接显示静态完整标志，不会白屏或停在半截字。

## 换页 · 先合拢，再展开

[`page-motion.css`](../wwwroot/css/page-motion.css) 与 [`page-motion.js`](../wwwroot/js/page-motion.js) 给站内链接加入统一过渡：

- **离开**：点击普通站内链接、提交搜索等只读站内表单，或使用浏览器前进后退时，从指针位置展开一道冰蓝光阑（键盘触发的操作从视口中心展开），同时推进原来的导航。全屏星仪、旋转刻度盘、四芒星与「正在前往 · 目的地」在约 0.72 s 内接住画面。带请求体的 POST 表单（例如登录）仍交给 `CHRoute.submit()`：保留原始 POST 数据，等光阑展开后调用原生 `form.submit()`，不会被改写成 GET。
- **抵达**：新页面加载后帘幕保持可见，标题变为「正在展开下一站」；等字体与布局准备好，光阑从中心向外收束约 0.86 s，同时遮罩淡出、星仪上浮，新页面才完整显露。这样不会先闪一下未排版的新页面，再出现加载动画。
- **直达不播**：从书签或地址栏第一次打开任意页面时，不会假装正在换页；只有从站内触发导航才播。带 `target="_blank"`、下载、跨站、mailto、tel、纯锚点及带修饰键的点击保持浏览器原生行为。
- **慢页面兜底**：等待下一文档时有安全上限，抵达后也有最长展示与清理计时器，不会因为脚本异常、字体迟到或缓存边界无限停留。`PageTransition` 的 view transition 类环境与 `prefers-reduced-motion` 会自动退回不阻塞的普通导航。

![Astral Passage · 离开时的星仪、刻度盘与「正在前往 · 先认识一下我」](images/astral-passage-desktop.png)

![Astral Passage · 抵达时的中央星门与「正在展开下一站」](images/astral-passage-arrival-desktop.png)

实测从 `/Blog` 点击「先认识一下我」：光阑从按钮的实际位置展开，目的地标题拆成逐字柔焦入场的字牌；抵达后星仪居中、进度丝线带一枚行进光点和三个滴答，遮罩从中心收束，最后自动隐藏、`aria-hidden=true` 并恢复页面交互。手机 390 × 844 下的抵达画面见下，320 / 360 / 430 px 也已检查：标题保持一行、星仪居中、视口与文档宽度一致、`scrollX=0`。

![Astral Passage · 手机端实拍抵达帧](images/astral-passage-mobile.png)

## Atelier · 更高级的细节，与能真正登录的手机端

[`wwwroot/css/atelier.css`](../wwwroot/css/atelier.css) 是最后加载的独立精修层，不改原有 DOM 结构：

- **落款与换页帘**：深靛蓝丝绒底上叠加大尺度细线星轨，字标从统一的冰蓝过渡到午夜蓝；进度线、四芒星和分隔细线改用更克制的香槟金。换页帘新增「CHRIS HOPPER / BETWEEN CHAPTERS」刊头、环绕字标的轨道和落款星芒；中心不再是带底框的图片式图标，而是排版在星仪里的 **Chris Hopper** 字标本身。手机端仍保持同一构图与安全区。
- **登录页**：桌面端为左右分栏的星图欢迎语与蓝宝石玻璃表单；手机端压缩为紧凑的标题、演示入口与字段，隐藏冗长介绍，面板加内边距约束，输入框高 52 px 且字号 16 px（避免 iOS 聚焦放大），主按钮为暖金渐变。已验证 320 / 360 / 390 / 430 px 宽度下页面宽度与视口一致，无横向溢出。
- **登录修复**：`page-motion.js` 的 Navigation API 拦截器原先也会拦截 `POST /Auth/Login`，把登录请求变成 GET，所以输入正确也只会回到登录页。现在拦截器跳过带请求体的表单；登录提交使用 `CHRoute.submit()`，保留 POST、按钮加载态和原有验证。错误密码会回到登录页并显示「用户名或密码错误」，管理员与普通演示账号都能进入各自页面，抵达帘幕随后正常揭幕。
- **隐私与回退**：动画层仍是装饰元素，不新增第三方脚本或跟踪；没有 JavaScript、减少动效或加载慢时仍回退到可直接使用的页面。登录失败信息由原有服务端校验返回，不改认证规则。

![Atelier 手机端登录页：紧凑标题、蓝宝石玻璃面板与暖金主按钮](images/brand-atelier-mobile-login.png)

![Atelier 手机端抵达帘幕：正在展开下一站](images/brand-atelier-mobile-arrival.png)

![登录成功并揭幕后的手机端管理后台](images/brand-atelier-mobile-signed-in.png)

## Astral Passage · 从你触碰的地方，展开下一幕

新的换页层位于 [`atelier.css`](../wwwroot/css/atelier.css) 的 `05 · ASTRAL PASSAGE / 星门启幕` 段落，配合 [`page-motion.js`](../wwwroot/js/page-motion.js) 与扩展后的 [`_RouteCurtain.cshtml`](../Views/Shared/_RouteCurtain.cshtml)。它不是视频，也没有假进度条：仍由真实导航触发，加载快慢决定幕布停留时间。

| 阶段 | 画面与交互 |
| --- | --- |
| 点击瞬间 | 点击坐标写入 `--ch-route-x / --ch-route-y`，光阑从该点扩开；键盘或脚本触发则落在视口中心。目标名称按字拆为字牌，标点单独着色，`·` 两侧留出呼吸。 |
| 展开 · 约 0.36 s | 冰蓝径向光膜背后出现巨大细线星轨；中心 286 px 星仪上，刻度盘与轨道环反向转动，香槟金四芒星、三枚游星光点与斜向晶体光束依次入场。 |
| 落脚 · 约 0.72 s | 「正在前往 · 目的地」字牌逐字澄清，Track 上蓝 → 冰白 → 香槟金的丝线扫过，状态丝线变为三枚呼吸的金色滴答；随后保留原来的 navigate，不阻塞表单编码。 |
| 抵达 · 约 0.86 s | 新文档接管同一块夜蓝星幕：星仪中心是完整的 **Chris Hopper** 矢量字标，冰白高光从字面流过，细线轨道从字母的留白间穿过；上浮星芒停在末尾 r 的右上方，标题切到「正在展开下一站」。光阑从中心收束成一点，星仪与外环向外、向上退场，遮罩淡出露出完整正文。 |
| 收尾 | `is-visible / is-out` 移除、`aria-hidden=true`、根节点恢复 `eui-js`，焦点从未交给装饰层；长时间无响应仍有 12 s 失败兜底。 |

- **可复看的字符细节**：`setCopy()` 为每个字写入 `--i`，逐字延迟递增；中文标题使用 Noto Serif SC，从轻微虚焦与位移中落定，英文眉题与金色三线状态保持克制的小字号、宽字距。
- **方向与错峰**：出发是「打开」，刻度盘 `chAstralTurn` 缓慢顺转，轨道反向；抵达是「展开与抬升」，环组先扩张再升离，光阑收束略慢于字牌消失，层次更接近电影片头而不是加载弹窗。
- **仍然尊重无障碍**：整座星幕 `aria-hidden`，标题不可选中或被读屏当作正文；表单加载态保留真实 `disabled`。`prefers-reduced-motion: reduce` 下 `.ch-intro, .ch-route { display:none !important }`，点击原生直达，回归实测 `/Blog → /Home/About` 在 0.5 s 内完成且帘幕从未显示。
- **字标不是图片**：星仪中心没有 `<img>`、位图或背景技巧。`_RouteCurtain.cshtml` 直接内联 ArtierEN 字标的 11 个真实轮廓 `<path>`，用 `chRouteSignatureInk` 的五枚色标组成光谱蓝渐变，并以 `drop-shadow` 把字迹烘成一枚发光印记。因为不经过图片合成层，不会在字标四周留下矩形色块或压缩毛边；放大仍保持锐利，暗底与亮底都能自然透出背景。小字号眉题改为 `THE WILD STROKE`，为巨幅字标让位，不再重复小 CH。

### 本轮验证

- 桌面正常换页：`/Blog → /Home/About` 中离场目标名称、抵达标题、`chAstral*` 动画、遮罩清理、页面标题与最终 `root=eui-js` 全部正确；到达时 `aria-hidden=true`、帘幕隐藏、视口与文档宽一致。星仪中心 `img.ch-route__mark` 数量为 **0**，`svg.ch-route__wordmark` 为 **1**，含 **11** 个轮廓路径，没有矩形底框。
- 手机真实点击 `/Blog → /Mbti`：出发坐标来自被点按钮；抵达时 `visualViewport=innerWidth=scrollWidth=390`、`scrollX=0`、没有横向溢出，清理后正文可正常滚动。390 × 844 字标显示约 335 × 69 px，320 px 窄屏约 275 × 57 px，两端留有安全边距；320 / 360 / 390 / 430 px 的标题均保持一行。
- 登录回归：升级过渡下错误密码仍显示「用户名或密码错误」并恢复按钮；管理员演示提交时按钮为「正在开启你的星图」、保持 POST 并抵达 `/Admin/Dashboard`；普通演示账号回到首页，退出链接存在；均可正常揭幕。
- 独立预览构建 0 error / 0 warning。桌面换页实测约 3.2 s，手机实测约 6.0 s（冷启动资源较慢），均能自动揭幕；截图来自真实预览，静态帧通过暂停同一条 `chAstral*` 动画时间线捕获，内容与现场一致。

## 退出、跳过与无障碍

- **自然结束**：等落款后自动交接；移动鼠标、触屏、键盘输入都不会打断。
- **主动跳过**：点击任意位置、右下角「跳过」，或按 `Esc` / `Enter` / `Space`。约 0.42 s 的短交接仍保留字标飞入导航的动作，不粗暴硬切。
- **减少动效**：`prefers-reduced-motion: reduce` 时不播放落款和换页帘；首页立即显示静态标志和可用正文，站内导航直接完成。`window.CHPetMotionReduced` 可供其他脚本查询。
- **键盘与辅助技术**：开场与帘幕是装饰层，文案和图形对读屏隐藏；开场期间底层导航与正文为 `inert`，自然清理或跳过都会释放。跳过节是真实 `<button>`，带可读标签。换页期间不会把焦点移到幕布上。
- **回退**：缺少 Web Animations API、SVG 不可用或脚本失败时直接展示正常页面；`html` 的 `eui-js` 与开场状态类决定是否隐藏静态内容，`brand-motion.js` 和 `page-motion.js` 的 `abandon / tidy` 路径都会清理 `inert`、样式类与计时器。

## 文件地图

| 文件 | 用途 |
| --- | --- |
| [`Views/Shared/_Layout.cshtml`](../Views/Shared/_Layout.cshtml) | 判断是否显示开场（普通首页且非资源专区）；引入防闪烁 head 初始化、两份同源动效样式与脚本；页尾挂载换页帘。开场脚本位于第三方 CDN 脚本之前。 |
| [`Views/Shared/_BrandOverture.cshtml`](../Views/Shared/_BrandOverture.cshtml) | 21 道真实手写笔路、逐字 mask、完整 ArtierEN 轮廓回退、星芒、进度线、文案与跳过按钮。 |
| [`Views/Shared/_RouteCurtain.cshtml`](../Views/Shared/_RouteCurtain.cshtml) | 全站换页帘的轻量标记：内联 ArtierEN「Chris Hopper」矢量字标、光谱蓝渐变、出发与抵达文案、星环与星芒装饰。中心字标不使用图片文件。 |
| [`wwwroot/css/brand-motion.css`](../wwwroot/css/brand-motion.css) | 首页落款的夜蓝背景、星尘、标题、笔尖光点、进度线、响应式与 reduced-motion 规则。 |
| [`wwwroot/js/brand-motion.js`](../wwwroot/js/brand-motion.js) | 逐笔驱动真实长度与延时；星芒/进度编排；等待文档就绪；FLIP 收笔；跳过、错误回退和清理。 |
| [`wwwroot/css/page-motion.css`](../wwwroot/css/page-motion.css) | 全屏换页帘、出发与抵达的淡入淡出、星环与进度三点、滚动锁定和 reduced-motion。 |
| [`wwwroot/css/atelier.css`](../wwwroot/css/atelier.css) | Atelier 精修层：落款与换页帘的星轨、香槟金细节，登录页的蓝宝石玻璃与手机紧凑布局。 |
| [`wwwroot/js/page-motion.js`](../wwwroot/js/page-motion.js) | 拦截安全的站内导航（POST 表单不拦截）；可读目标名；延迟离开与到达揭示；`CHRoute.submit()` 保留登录 POST；popstate、超时、清理。 |
| [`Views/Auth/Login.cshtml`](../Views/Auth/Login.cshtml) | 登录表单的加载态与 `CHRoute.submit()` 接入，保留原有验证与演示账号入口。 |

图形与字体同站点已上线的 [ArtierEN 蓝色字标](../wwwroot/images/brand/chris-hopper-logo-on-dark.svg) 一致。首页落款用冰蓝渐变，换页帘用同源夜蓝与内联 ArtierEN 字标；两者都是矢量轮廓，不改变正文布局或后续页面功能。

## 验证摘要

- 1440 × 900 桌面与 390 × 844 手机：落款帧中字标、星芒、刊头、状态与跳过按钮都在视口内，无横向溢出；手机交接后的真实导航字标 206.55 × 34 px，与汉堡按钮间距约 109 px。
- 正常造访（最终节奏）：约 2.0 s 内完成 21 道笔画，四芒星落款；本地预览从开始加载到开场移除约 4.07 s，随后 `header.inert=false`、`main.inert=false`、`html.eui-js`、无残留开场节点。
- 跳过：Escape 后进入 `ch-intro-skip ch-intro-handoff`，节点移除、底层恢复可交互。减少动效：开场不挂待播类，首页正文一开始可用，导航不被延迟。浏览器控制台和静态脚本检查均无运行时错误。
- 真实站内点击：`/Blog → /Home/About` 在约 1.8 s 内完成合拢、换页、抵达、揭幕和清理，到达页可读取正常标题；全站换页帘的中心是内联矢量字标，不加载外部图片，也没有旧缓存图标。
- 独立 Release 构建：0 error；不需要新数据库字段或第三方动画依赖。普通刷新首页可重播；换页动画在每次站内导航触发，不依赖清缓存。
- Atelier 版实测：1440 × 900 落款与手机 390 × 844 落款完整显示 21 道笔路后的全字标与星芒；换页帘进、出均使用内联 ArtierEN「Chris Hopper」字标，字标由冰白过渡到光谱蓝并带柔和光晕，不再是矩形图片。真实点击管理员演示并登录后到达 `/Admin/Dashboard`，按钮进入加载态、帘幕显示「正在前往 · 你的星图」，抵达后揭幕并隐藏帘幕；普通演示账号可回到首页。错误密码显示「用户名或密码错误」，按钮恢复可提交。手机登录页 320–430 px 均无滚动溢出，`font-size:16px`，页面可在小屏正常滚动。

如需临时停用首页开场，可把 `_Layout.cshtml` 顶部的 `showBrandOverture` 条件改为 `false`；页面会直接显示静态字标。换页过渡可用 `page-motion.js` 的 `html.ch-route-motion` 支持判断或系统减少动效设置统一关闭。

## 手机端专项：不再出现「右侧空白可滑动」

**原因不在正文，而在装饰层撑大了布局视口。** 之前只在 `body` 上裁切横向溢出；移动浏览器仍会先按未裁剪的装饰层布局，使 `/Auth/Register`、部分找回密码页面在 390 px 手机上把布局视口撑到 575 px，于是右边出现一片可拖动的纯背景。登录页还叠加了较宽的装饰光晕。

现在的处理：

- 在根元素 `html` 上使用 `overflow-x: hidden; overflow-x: clip;`，`body` 也加 `clip`；装饰图形不再参与横向滚动宽度的扩张，桌面端的纵向滚动不受影响。
- 把全站页脚的光晕限制在 `min(760px, 100vw)` 内，不再让阴影几何越界。
- 在手机宽度下隐藏悬浮的「返回顶部」圆按钮，避免它在滚动后压住表单提交按钮。
- `/Mbti/Privacy` 的保留期限表在 ≤560 px 改为**纵向数据卡片**：每张卡内保留「数据类别 / 保存期限 / 说明」标签，文字不再缩成小字，也不需要左右拖动才能读完整；桌面端及打印仍使用原表格。

### 实测

| 检查项 | 结果 |
| --- | --- |
| 手机登录 `/Auth/Login`，320 / 360 / 390 / 430 px | `innerWidth = visualViewport.width = documentElement.scrollWidth = clientWidth`；`scrollX` 恒为 0，`html` 为 `clip` |
| 手机注册 `/Auth/Register`，390 px，滚到最底 | 布局视口与可视视口均为 390 px，`scrollWidth=390`，`scrollX=0`；按钮、页脚和品牌字标完整可见 |
| 手机隐私说明 `/Mbti/Privacy`，360 / 390 / 430 px | 卡片宽分别约 302 / 332 / 372 px，表格容器 `scrollWidth = clientWidth`，所有文字在屏内换行 |
| 桌面隐私说明 1440 px | 原三列表格保留：`table` 布局 788 px，提示文案隐藏，无新增横滚 |
| 其他账号入口与公共页 | 登记成功、忘记密码、重置密码、验证邮箱等 390 px 均画布=视口、无页面级横向滚动；首页、关于、留言、游戏、人格星图等已回归 |

![手机端注册页顶部：完整占据视口，无右侧空白](images/brand-mobile-register-top.png)

![手机端注册页底部：不再有悬浮按钮遮挡主操作或页脚](images/brand-mobile-register-bottom.png)

![手机端隐私保留期限：纵向卡片自带字段标签](images/brand-mobile-privacy-cards.png)

> 数据表、横向步骤条等**明确带有独立滚动容器**的控件仍可在自己的框内横向滚动；滚动只发生在带内容的框内，不会再拖动整页。`bootstrap.min.css`、`site.css` 与页面业务逻辑未改。

## 首页滚动体验：星海航记 / The Voyage

### 修复：落款结束后网页恢复正常滚动

首页落款动画完成后，`brand-motion.js` 曾只把 `active` 置为 `false`，却保留了全局 `wheel` / `touchmove` 的 `preventDefault()` 监听器；同时另一个 `launched` 标记永久为真。因此桌面滚轮、触控板和手机触摸在开场结束后仍被锁死。

现在开场清理或放弃时会把 `released` 置真并**移除两个监听器**，锁只在开场仍持有页面时生效。无 JS 模式下网页也照常滚动。

### 新增：原生滚动驱动的视觉层

`scroll-atelier.css` 与 `scroll-atelier.js` 只在真正的首页加载；不注册第三方向滚轮库，不劫持滚动，只被动读取 `scrollY` 并在 `requestAnimationFrame` 中更新 GPU 友好的 CSS 变量。

- **顶部流星进度线**：离开首屏后出现，冰蓝到香槟金的细线跟随阅读进度；越过 28 px 才显现，不打断第一眼。
- **宽屏章节罗盘**：≥1380 px 时显示在右侧留白，依次为 漫游星图 / 人格星图 / 手记星尘 / 造物星港 / 今日星笺 / 寄一封信；当前章节展开名称，细金环呼吸，点击可平滑定位到对应章节。手机与窄桌面不显示，避免占用内容空间。
- **首屏层视差**：页面向下离开首屏时，标题较轻地上浮，星轨缓慢反向下沉与缩放，三层环以不同角速度旋转，极光与星尘产生错位；滚动提示随离场淡出。手机上的幅度降到约 66%，并去掉强制层提升以保持流畅。
- **柔和对焦入场**：`[data-reveal]` 不再只是 20px 上移，而是 34px 位移 + 7px 虚焦 + 轻微缩放进入；奇数/偶数卡片从左右两边错峰出现。手机为 24px / 4px 虚焦，时长更短。动画只播放一次，结束后正文与卡片保留原有悬停过渡。
- **无障碍**：`prefers-reduced-motion: reduce` 时不挂载进度线、侧边索引或视差，全部内容立即可见，仍可正常滚动。

### 实测

| 检查项 | 结果 |
| --- | --- |
| 桌面 1440 × 900，落款后滚轮 | 原生 wheel 从 0 → 560 px，随后点击「手记星尘」平滑定位到 `#notes`，`scrollY=2891`，当前项自动切为 02 |
| 手机 390 × 844，落款后真实触摸拖动 | 原生触摸滚动 0 → 461 px；`innerWidth = visualViewport.width = scrollWidth = 390`、`scrollX=0`、`sx=0`，无横向溢出；章节索引隐藏，顶部进度线保留 |
| 桌面侧边索引 | 显示宽度 98–120 px，右边距约 19 px，逐项 `aria-current="location"`；在 1440 px 不与正文卡片重叠 |
| 减少动态效果 | `ch-voyage-ready` 不挂载，无 meter / rail；13 个 reveal 元素首屏全部 `opacity=1`，滚至 1000 px 仍可见；原生滚动正常 |
| 运行时 | Chrome 控制台桌面 / 手机均无脚本错误；初始开场与旧交互保持正常；独立 Debug 构建 0 error |

![桌面端阅读至「漫游星图」：顶部细金蓝进度线与右侧章节罗盘](images/brand-voyage-desktop.png)

![手机端落款后真实触摸滚动：星轨缓动，内容自然进入阅读线](images/brand-voyage-mobile.png)

涉及文件：[scroll-atelier.css](../wwwroot/css/scroll-atelier.css)、[scroll-atelier.js](../wwwroot/js/scroll-atelier.js)、[brand-motion.js](../wwwroot/js/brand-motion.js)、[_Layout.cshtml](../Views/Shared/_Layout.cshtml)。
