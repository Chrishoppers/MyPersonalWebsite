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
- **最小尺寸**：横版完整标志建议宽度不小于 **220 px**；独立图形不小于 **24 px**。16–32 px 的浏览器标签页或小图标请使用自带圆角底瓦片的 favicon，不要直接缩小小的裸图形。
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

## 后续接入（目前未改动现有页面）

当前素材已经生成并放在素材目录，但网站导航里的 `bi-command` 示意图标、旧 favicon 与 `_Layout.cshtml` 都没有被修改。接入深色导航时，可在 `Views/Shared/_Layout.cshtml` 的导航品牌链接中使用：

```html
<a class="navbar-brand" asp-area="" asp-controller="Home" asp-action="Index">
  <img src="~/images/brand/chris-hopper-logo-on-dark.svg"
       alt="Chris hopper" height="38" />
</a>
```

在 `Views/Shared/_Layout.cshtml` 的 `<head>` 中可声明新图标：

```html
<link rel="icon" type="image/svg+xml" href="~/images/brand/chris-hopper-favicon.svg" />
<link rel="alternate icon" href="~/images/brand/chris-hopper-favicon.ico" />
<link rel="apple-touch-icon" href="~/images/brand/chris-hopper-favicon-180.png" />
```

若还要兼容直接请求 `/favicon.ico` 的浏览器，可用新 ICO 替换原来的 `wwwroot/favicon.ico`。
