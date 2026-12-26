# Chris hopper 标志 · 跃点 The Hop Mark

> 一个留白的 C，一枚跃出的点。

## 设计概念

标志把名字的首字母 **C** 画成一条开口的圆弧：它像一个未闭合的圆，也像一次呼吸留下的空白。右上方那一枚暖金色的圆点从圆弧中“跃”出来，代表突然出现的好奇心与灵感。两个几何元素、一种暖色点缀，缩小后仍然清楚，放大后也有足够的呼吸感。

完整标志由「跃点」图形和 **Chris hopper** 字标组成。字标采用几何感干净的 Manrope 700，字间距略收紧，并已转为矢量轮廓，展示时不依赖访客安装字体。整体与网站现有的深色底、克制的科技感以及一点温暖的塔罗金色相呼应。

![Chris hopper 标志提案预览](../wwwroot/images/brand/chris-hopper-showcase.png)

## 色彩

| 名称 | HEX | 用途 |
| --- | --- | --- |
| 墨黑 · Ink | `#0B0B12` | 深色端的底色；浅色端的 C 与字标 |
| 月白 · Ivory | `#F4F0E6` | 深色端主标志的 C 与字标 |
| 暖金 · Gold | `#F4C97B` | 深色端的圆点；整套标志的暖色记忆点 |
| 鸢尾紫 · Iris | `#6C4CE6` | 浅色端的圆点，与网站主色紫相呼应 |

圆角图标底使用 `#11111B`，描边 `#2B2A3B`。浅色底建议使用接近 `#F3EFE7` 的暖纸白，而不是纯白。

- **深色底**：使用 `on-dark` 版本 —— 月白 C 与字标 + 暖金圆点。
- **浅色底**：使用 `on-light` 版本 —— 墨黑 C 与字标 + 鸢尾紫圆点。

## 使用规范

- **留白**：完整标志四周至少留出 1 个圆点的直径；在横版标志里约等于标志高度的 20%。不要贴边，也不要让其他元素进入这块留白。
- **最小尺寸**：横版完整标志建议宽度不小于 **180 px**（站内紧凑导航约 186 px）；独立图形不小于 **24 px**。16–32 px 的浏览器标签页或小图标请使用自带圆角底瓦片的 favicon，不要直接缩小小的裸图形。
- **保持比例**：只做等比缩放，不拉伸、不旋转、不加投影、描边、发光或额外渐变。
- **保持配色**：不随意更换圆点颜色，也不要把为浅色底设计的墨黑版本放到深色底上。徽章、压印等必须单色时，可以整套使用同一种墨色或月白（圆点也跟着用同色）。
- **使用矢量源文件**：SVG 是主文件；PNG 是透明底位图导出，适合无法读取 SVG 的场景。

## 文件清单

所有素材位于 `wwwroot/images/brand/`。

| 文件 | 说明 |
| --- | --- |
| `chris-hopper-logo-on-dark.svg` | **首选横版完整标志**，透明底，供深色背景使用；画板 548 × 100 |
| `chris-hopper-logo-on-dark.png` | 同上，透明底 PNG，1644 × 300（3×） |
| `chris-hopper-logo-on-light.svg` | 浅色底横版完整标志，透明底；画板 548 × 100 |
| `chris-hopper-logo-on-light.png` | 同上，透明底 PNG，1644 × 300（3×） |
| `chris-hopper-mark-on-dark.svg` | 深色底独立圆形标志，透明底；画板 128 × 128 |
| `chris-hopper-mark-on-dark.png` | 同上，透明底 PNG，512 × 512 |
| `chris-hopper-mark-on-light.svg` | 浅色底独立图形，透明底；画板 128 × 128 |
| `chris-hopper-mark-on-light.png` | 同上，透明底 PNG，512 × 512 |
| `chris-hopper-favicon.svg` | 矢量站点图标：墨黑圆角瓦片 + 月白 C + 暖金圆点 |
| `chris-hopper-favicon.ico` | 多尺寸 ICO：内含 16、24、32、48、64、128、256 px |
| `chris-hopper-favicon-180.png` | 180 × 180 px 圆角图标，适合作为 Apple Touch Icon |
| `chris-hopper-favicon-32.png` | 32 × 32 px 备用 PNG 图标 |
| `chris-hopper-showcase.png` | 1800 × 1360 品牌提案总览图，可用于内部评审或分享 |

## 网站接入

标志已直接接入主站，素材文件保留在 `wwwroot/images/brand/`：

- **导航**：`Views/Shared/_Layout.cshtml` 的统一导航 `.eui-brand--lockup` 直接显示 `chris-hopper-logo-on-dark.svg` 完整字标，不再用 CSS 重排文字。图形以原始 548 × 100 比例呈现：桌面（≥ 992 px）高 38 px、宽约 208 px，紧凑屏（< 992 px）高 34 px、宽约 186 px；`alt="Chris hopper"` 在图形无法显示时提供名称。
- **页脚**：同一份矢量完整字标用于 `.eui-brand--footer`，高 38 px、宽约 208 px，与导航使用一致的圆弧、圆点和 Manrope 字形。
- **受限模式**：`.eui-brand__mark` 使用 `chris-hopper-mark-on-dark.svg` 独立图形（34 × 34 px），搭配 `.eui-brand__fallback` 的“资源专区”月白文字，保留入口含义。
- **浏览器图标**：`Views/Shared/_Layout.cshtml` 的 `<head>` 声明 SVG 图标、ICO 备用图标与 180 px Apple Touch Icon；`wwwroot/favicon.ico` 已替换为新版圆角图标，供直接请求 `/favicon.ico` 的浏览器和独立布局页面回退使用。

导航与页脚的响应式尺寸由 `wwwroot/css/unified.css` 定义，`wwwroot/css/brand.css` 仅补充标志容器的对齐并清除旧导航的边距样式，由统一布局在主题样式之后加载；不依赖旧版 `.nav-advanced` 样式。更换素材文件时保持文件名不变即可；若升级文件名，记得同步更新布局引用与根目录的 `favicon.ico`。
