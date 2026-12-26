# Chris Hopper 标志 · CH 私印

> 把名字，写成落款。

![Chris Hopper · CH 私印品牌总览](../wwwroot/images/brand/chris-hopper-showcase.png)

## 设计概念

这一版不做独立的卡通图标，而以**私人刊物的刊头和落款**为方向：用字体本身的对比建立识别度。

- **CH 私印**：最左侧的 **CH** 是一枚香槟金的斜体花押，像印在藏书扉页上的出版社印记。它取自 Cormorant Garamond 600 Italic，保留了书法式的粗细变化。
- **Chris / Hopper**：名字使用 Instrument Serif。名字 **Chris** 用正体，清晰、克制；姓氏 **Hopper** 换成同一套字体的斜体，像作者在稿末的签名。正体与斜体的节奏，就是标志的记忆点。
- **金只落在私印上**：名字保持月白，不做渐变、描边、发光或额外装饰。深色底用香槟金；暖纸底换成对比度足够的古铜色，名字则转为墨色。
- **小尺寸另有一套表情**：浏览器图标把 CH 私印收进一块午夜蓝的圆角宝石里，使用稍加厚实的 Cormorant Garamond 700 Italic；既保持字体骨架，也能在 16 px 的标签页上辨认。

所有展示用矢量字形均已转为轮廓路径，浏览器无需加载字体即可还原标志。字体均为 SIL Open Font License 字体，通过 Fontsource 取得；字体文件本身不随标志分发。

## 色彩

| 名称 | HEX | 用途 |
| --- | --- | --- |
| 月白 · Ivory | `#F5F1E8` | 深色底上的名字，取自网站的 `--eui-ink` |
| 香槟金 · Champagne Gold | `#F2CF8D` | 深色底上的 CH 私印，取自网站的 `--eui-gold` |
| 墨色 · Light Ink | `#111326` | 浅色底上的名字 |
| 古铜 · Antique Bronze | `#8F6027` | 浅色底上的 CH 私印；在月白上对比度约 4.8:1 |
| 午夜墨 · Midnight | `#171930 → #090B1B` | 应用图标瓦片的细微明暗过渡，配 `#F2CF8D` 金色字形与极细暖色边线 |

- **深色底**用 `on-dark`：月白名字 + 香槟金私印。推荐底色为网站的 `#05060F`、`#070917` 或更深的墨蓝，不要放在刺眼的纯白上。
- **浅色底**用 `on-light`：墨色名字 + 古铜私印。推荐 `#F5F1E8`、`#F7F3EA` 一类的暖纸白，而不是冷灰或纯白。
- **只做透明底**：横版标志和独立私印的 SVG、PNG 均没有烘焙背景；背景由所在页面提供。应用图标是唯一自带午夜底瓦片的素材。

## 使用规范

- **留白**：完整横版标志四周至少留出标志高度的 1/4 作为安全区；如果紧邻其他文字或图形，建议直接用满 1/2 的高度。不要把私印拆出来单独贴在名字旁边，也不要在私印与名字之间再加字。
- **最小尺寸**：完整横版建议显示宽度不小于 **160 px**（高度约 26 px），站内实际使用约 231 × 38 px（桌面）与 207 × 34 px（紧凑导航）。裸 CH 私印建议高度不小于 **24 px**。更小的浏览器标签页、PWA、头像等场景请使用自带瓦片的 `chris-hopper-favicon.svg` 或 ICO，不要把细衬线裸字直接缩到 16 px。
- **保持原形**：只做等比缩放。不要把 Hopper 改回正体、把 Chris 改斜体、改变字间距、替换字体，或另加圆点、星形、外框。正体 × 斜体的搭配是标志本体的一部分。
- **保持配色**：深色底用月白 + 香槟金；浅色底用墨色 + 古铜。不要把月白字标放到白底上，也不要把古铜私印放到深色底上。单色压印或雕刻的少见场景可以整套统一为月白或墨色，但需先打样，尤其注意细衬线的保真。
- **不要加效果**：不加投影、外发光、浮雕、描边、渐变字或旋转。空间感来自字形对比与留白，而不是特效。
- **可访问性**：站内已有替代文字 `Chris Hopper` 与 `aria-label="Chris Hopper 首页"`。在其他页面独立使用时，请保留有意义的 `alt`，例如 `alt="Chris Hopper"`；纯装饰场景才使用空 `alt`。

## 文件清单

全部素材位于 `wwwroot/images/brand/`，文件名与上一版保持一致，直接覆盖即可整体切换。

| 文件 | 说明 |
| --- | --- |
| `chris-hopper-logo-on-dark.svg` | **首选横版完整标志**：香槟金 CH 私印 + 月白 Chris（正体）/ Hopper（斜体）；透明底，画板 565 × 93 |
| `chris-hopper-logo-on-dark.png` | 同上，透明底 PNG，1701 × 280（约 3×） |
| `chris-hopper-logo-on-light.svg` | 暖纸底横版完整标志：古铜 CH 私印 + 墨色字标；透明底，画板 565 × 93 |
| `chris-hopper-logo-on-light.png` | 同上，透明底 PNG，1701 × 280 |
| `chris-hopper-wordmark-on-dark.svg` | **仅字标**，深色底，月白；透明底，画板 424 × 93 |
| `chris-hopper-wordmark-on-dark.png` | 同上，透明底 PNG，1284 × 282 |
| `chris-hopper-wordmark-on-light.svg` | **仅字标**，浅色底，墨色；透明底，画板 424 × 93 |
| `chris-hopper-wordmark-on-light.png` | 同上，透明底 PNG，1284 × 282 |
| `chris-hopper-mark-on-dark.svg` | 独立的香槟金 CH 私印，透明底，紧画板 122 × 68 |
| `chris-hopper-mark-on-dark.png` | 同上，透明底 PNG，480 × 268 |
| `chris-hopper-mark-on-light.svg` | 独立的古铜 CH 私印，透明底，紧画板 122 × 68 |
| `chris-hopper-mark-on-light.png` | 同上，透明底 PNG，480 × 268 |
| `chris-hopper-favicon.svg` | 矢量浏览器图标：午夜渐变圆角瓦片 + 香槟金 CH，画板 256 × 256 |
| `chris-hopper-favicon.ico` | 多尺寸 ICO，内含 16、32、48、64、128、256 px |
| `chris-hopper-favicon-180.png` | 180 × 180 px、满版不透明的 Apple Touch Icon 导出（由系统套用圆角蒙版） |
| `chris-hopper-favicon-32.png` | 32 × 32 px 圆角 PNG 备用图标 |
| `chris-hopper-showcase.png` | 1800 × 1380 品牌提案总览：主标志、浅色稿、独立私印、图标尺度与色板 |

> 提示：`on-dark` 的 PNG 是透明底月白字，在白色预览器里会显得很淡，这是正常的；请放到深色底上查看。`on-light` 版本放到深色底上也会失去对比度。

## 网站接入

新标志已直接写入站点，素材覆盖在 `wwwroot/images/brand/`，根目录备用图标也已同步：

- **导航**：`Views/Shared/_Layout.cshtml` 的 `.eui-brand--lockup` 直接显示 `chris-hopper-logo-on-dark.svg` 横版完整标志。桌面（≥ 992 px）高 38 px、宽约 231 px；紧凑屏（< 992 px）高 34 px、宽约 207 px。尺寸与居中来自 `wwwroot/css/unified.css`，图片固有尺寸为 565 × 93，替代文字为 `Chris Hopper`。
- **页脚**：`.eui-brand--footer` 使用同一份 `on-dark` 矢量横版，高 38 px、宽约 231 px；位于深色导航与页脚上的金色私印、月白字标保持一致。不再使用 Manrope，也不再用 CSS 拼字。
- **受限模式**：`.eui-brand__mark` 使用 `chris-hopper-mark-on-dark.svg` 的香槟金 CH 私印，按 26 px 高（约 47 px 宽）呈现，旁边保留 `.eui-brand__fallback` 的“资源专区”文字。`wwwroot/css/brand.css` 已从旧版 34 × 34 裁切规则改为保留私印的宽高比。
- **浏览器与主屏幕**：`Views/Shared/_Layout.cshtml` 的 `<head>` 声明了 SVG 图标、ICO 备用与 180 px Apple Touch Icon；`wwwroot/favicon.ico` 与 `wwwroot/images/brand/chris-hopper-favicon.ico` 内容一致，供直接请求 `/favicon.ico` 的浏览器和独立布局页面回退使用。
- **样式加载顺序**：`brand.css` 位于 `unified.css` 等主题样式之后，只负责标志容器对齐、页脚尺寸以及受限模式私印比例。它不依赖旧版 `.nav-advanced` 规则，也不修改导航断点。

以后若更换素材文件名，请同步更新布局中的引用与根目录 `favicon.ico`；只改进图形时保持同名覆盖即可。
