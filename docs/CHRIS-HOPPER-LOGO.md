# Chris Hopper 标志 · 即兴一笔（深蓝版）

> 把灵感，写成自己的名字。

![Chris Hopper · 即兴一笔深蓝版品牌总览](../wwwroot/images/brand/chris-hopper-showcase.png)

## 设计概念

这一版采用你选定的 **03「即兴一笔」**，按你的要求把原来的暖橙、蜜桃色换成**深蓝体系**：用粗笔、折角和倾斜的节奏表现“灵感落地的第一秒”，不再使用上一版的 CH 衬线私印或「跃点」图形。主签名保持深蓝双档；**App 图标按 Apple 深色版处理：背景改为墨黑，只保留冰蓝 CH**。

- **名字就是标志**：`Chris Hopper` 使用 **ArtierEN Regular** 的原始字形。它像用宽头笔一气呵成，笔画有棱角却仍然流畅；“Chris”收得紧，“Hopper”的下伸笔画与右上行笔把名字拉成一条有速度的线。
- **一颗冰星作句点**：标志右上方保留一颗小型四角星。它不是额外堆叠的图标，而是名字收笔处的“灵感火花”，也呼应网站已有的星图语言。
- **深蓝有两档，不是简单把字染蓝**：浅色底使用真正的深蓝 **Sapphire Ink**；深色导航若也放深海军蓝会沉进背景，所以改用更明亮的 **Night Azure → Electric Blue**。深蓝是签名底色与身份，冰蓝负责在暗处发光。
- **App 图标是 Apple 深色版**：不再使用蓝色渐变底。圆角瓦片顶端是极轻的石墨黑受光，向下落入纯黑，冰蓝 CH 从黑底中亮起；`apple-touch-icon` 使用满版不透明的黑色方形源图，由 iOS 自己套用圆角蒙版。
- **大标志永远是矢量轮廓**：所有 LOGO、字标、独立印记和小尺寸图标均由 ArtierEN 字形转成轮廓，再制作渐变与瓦片。页头展示不依赖 Web Font，不会闪烁、缩放出锯齿或被系统替换字体。

## 字体：你提供的四款怎么用

你提供的四款字体中，**只有入选方案 03 使用的 ArtierEN Regular 进入网站**。Aidian SignatureTi Marker Pen、Aidian SignatureTi Regular、YEFONT Color Fonts0831 是另外几款方向的研究字体，没有加进站点，也没有为了“全收进去”而增加页面体积。

| 字体 | 在本项目里的角色 | 网站是否加载 |
| --- | --- | --- |
| ArtierEN Regular | 方向 03 的主签名；字形用于全部标志轮廓，并自托管为小型英文字体供页脚口号使用 | **是** |
| Aidian SignatureTi Marker Pen | 方向 01「手写落款」的提案字体 | 否 |
| Aidian SignatureTi Regular | 方向 02「金线签名」的提案字体 | 否 |
| YEFONT Color Fonts0831 Color1 | 方向 04「彩墨玩家」的提案字体 | 否 |

站内实际加载的是 **`wwwroot/fonts/artier-en.woff2`**：由你提供的 TTF 转为 WOFF2，大小约 **6.3 KB**，只保留 Basic Latin、空格与中点等少量符号，足以显示 `Build · Play · Reflect`。`wwwroot/css/brand.css` 里用 `@font-face` 自托管，并公开 `.eui-artier` 工具类；没有请求第三方字体 CDN，也不拿展示字体排中文正文。页脚那句英文口号使用真实 ArtierEN 字体，因此在浏览器里保留完整字形与锐利边缘；主标志本身仍是 SVG 轮廓，不依赖这款字体是否加载完成。

## 色彩规范

渐变是这版签名的一部分。下表给出从起笔到收笔的停靠色，方便在 Figma、Illustrator 或未来扩展物料中复现。

| 色彩 | 配色 | 用在哪里 |
| --- | --- | --- |
| Night Azure / 暗夜蓝 | `#72C6FF → #42A2FF → #247FF7 → #1D62E8 → #3E76F5` | 深色底上的主签名与 CH 印记；收笔处略回暖成更亮的蓝 |
| Sapphire Ink / 蓝宝石墨 | `#071A4B → #0C2B70 → #10409C → #1A54BE` | 浅色纸张上的主签名与 CH 印记，是这版最深的品牌蓝 |
| Ice Star / 冰星 | 深底 `#EFFBFF → #7DDBFF`；浅底 `#2466D9 → #0B2A72` | 名字右上方的四角星 |
| Apple Dark / 墨黑瓦片 | `#14161A → #0B0C0F → #040405 → #000000` | 浏览器与主屏幕 App 图标底色：石墨黑微光落到纯黑，叠一层很淡的中性顶光；另有 `#9AA9C1` 46% 的细边帮助在深色界面辨认轮廓 |
| Ice Cut / 冰蓝刻字 | `#F5FBFF → #A8D8FF` | Apple 深色瓦片上的 CH 字形，保留原来入选的冰蓝渐层 |

- 在 `#080B19` 附近深底上，Night Azure 各停靠色对比度约 **10.5:1 → 3.7:1**；浅底 `#E8F1FF` 上，Sapphire Ink 约 **14.7:1 → 6.0:1**。深底使用的是为屏幕提亮的蓝，不应把它再调暗；浅底使用的是深蓝，不应把它再调亮。
- 图标里的冰蓝字对墨黑瓦片约 **12:1–20:1**，比之前的蓝底更高对比；在 16 px 时仍能辨认 CH 的两枚主笔画。Apple Touch Icon 的透明通道检查为全图不透明，四角由系统裁切，不在源文件里预先做圆角。
- 透明 PNG 在白色预览器中看起来较淡或偏亮是正常的；请放在规定的底色上查看，不要把 `on-light` 直接放到深色导航，也不要把 `on-dark` 放到白底。

## 使用规范

- **留白**：完整横向标志四周至少保留标志高度的 **1/4**；与其他文字、图标并排时建议留到 **1/2**。不要把星形单独拆出当其他用途，也不要改变它与收笔的相对位置。
- **最小尺寸**：完整签名建议显示宽度不小于 **160 px**（对应高度约31 px）。站内桌面约 **234 × 46 px**，手机约 **214 × 42 px**，页脚约 **224 × 44 px**。只使用 CH 印记时，高度建议不小于 **28 px**。更小的标签页、PWA、头像必须使用自带 Apple 深色墨黑瓦片的 favicon / ICO，不要把裸签名缩到16 px。
- **只做等比缩放**：不要拉宽、压扁、改倾斜角、调字距、替换字形、把 Hopper 改成另一种字体，或再用 CSS `font-style: italic` 重复倾斜。ArtierEN 本身就是斜势字形。
- **保留冰星**：它很小，但承担收笔与灵感火花的作用；不要放大成背景水印，也不要在标志外再叠其他星星图标。
- **不额外加效果**：渐变已经烘焙在资产里。不要再叠投影、外发光、描边、浮雕或第二个渐变；深色底用 `on-dark`，浅色底用 `on-light`，直接按原色使用。只有在单色压印、刺绣、激光雕刻等确有工艺限制的场景才考虑改用纯色版，并先打样。
- **可访问性**：站内图像替代文字为 `Chris Hopper`，链接带有 `aria-label="Chris Hopper 首页"`；其他页面请保留有意义的 `alt`，纯装饰时再用空 `alt`。

## 文件清单

正式素材均在 `wwwroot/images/brand/`。主标志已切换为深蓝版，App 图标为 Apple 深色墨黑底。

| 文件 | 说明 |
| --- | --- |
| `chris-hopper-logo-on-dark.svg` | **深底首选完整签名**：Night Azure 蓝渐变主字标 + 冰星；透明底，画板 6151 × 1208 |
| `chris-hopper-logo-on-dark.png` | 同上，透明底 PNG，1800 × 354 |
| `chris-hopper-logo-on-light.svg` | 浅底首选完整签名：Sapphire Ink 深蓝主字标 + 深蓝星；透明底，画板 6151 × 1208 |
| `chris-hopper-logo-on-light.png` | 同上，透明底 PNG，1800 × 354 |
| `chris-hopper-wordmark-on-dark.svg` | 仅署名，不含右上角星；深色底，透明底，画板 5873 × 1208 |
| `chris-hopper-wordmark-on-dark.png` | 同上，透明底 PNG，1800 × 370 |
| `chris-hopper-wordmark-on-light.svg` | 仅署名；浅色底深蓝，透明底，画板 5873 × 1208 |
| `chris-hopper-wordmark-on-light.png` | 同上，透明底 PNG，1800 × 370 |
| `chris-hopper-mark-on-dark.svg` | 独立 **CH** 印记，Night Azure 渐变；透明底，紧画板 1313 × 906 |
| `chris-hopper-mark-on-dark.png` | 同上，透明底 PNG，720 × 497 |
| `chris-hopper-mark-on-light.svg` | 独立 **CH** 印记，Sapphire Ink 深蓝；透明底，紧画板 1313 × 906 |
| `chris-hopper-mark-on-light.png` | 同上，透明底 PNG，720 × 497 |
| `chris-hopper-favicon.svg` | 矢量浏览器图标：Apple 深色石墨黑→纯黑圆角瓦片 + 冰蓝 CH，画板 256 × 256 |
| `chris-hopper-favicon.ico` | 多尺寸 ICO，内含 16、32、48、64、128、256 px |
| `chris-hopper-favicon-180.png` | 180 × 180 px、满版不透明墨黑 Apple Touch Icon；方形无预烘焙圆角，由 iOS 套用深色图标蒙版 |
| `chris-hopper-favicon-{256,128,96,64,48,32,16}.png` | 同设计的透明圆角 PNG；内部是墨黑瓦片与冰蓝 CH，四角透明，供不同尺寸的浏览器/应用选择 |
| `chris-hopper-showcase.png` | 1800 × 1380 深蓝版品牌总览：主签名、浅底、CH 印记、Apple 深色 App 图标和色板 |

字体文件单独位于 `wwwroot/fonts/artier-en.woff2`。根目录 `wwwroot/favicon.ico` 与品牌目录的同名 ICO 内容一致，供直接请求 `/favicon.ico` 的客户端使用。

## 网站接入

深蓝版已实际替换站点现有标志，不是只改了提案图：

- **页头**：`Views/Shared/_Layout.cshtml` 的 `.eui-brand--lockup` 显示 `chris-hopper-logo-on-dark.svg`，固有尺寸标注为 6151 × 1208。`wwwroot/css/brand.css` 设为桌面高 **46 px**、宽 **234.23 px**；≤991.98 px 高 **42 px**、宽 **213.85 px**。手机头图右侧到汉堡按钮仍有约 **102 px** 空隙，没有挤压导航。
- **页脚**：`.eui-brand--footer` 使用同一份 `on-dark` 矢量签名，高 **44 px**、宽约 **224 px**；下方口号 `Build · Play · Reflect` 由自托管 ArtierEN 字体显示为冰蓝色，保留原来的小金色星形图标。
- **受限模式**：`.eui-brand__mark` 使用 `chris-hopper-mark-on-dark.svg`，手机实测约 **43.5 × 30 px**，旁边保留金色“资源专区”；独立入口仍可辨识为 Chris Hopper 的 CH。
- **浏览器与主屏幕**：`_Layout.cshtml` 的 `<head>` 声明 SVG favicon、多尺寸 ICO 备用与 180 px Apple Touch Icon，均已指向新的 Apple 深色墨黑瓦片；不再引用蓝底或旧版暖色图标。根目录备用 `favicon.ico` 也已同步为同一份黑底图标。
- **样式边界**：`brand.css` 加载在主题样式之后，负责 ArtierEN 字体、标志比例、页脚口号与受限模式；不改动导航展开断点、页面版式、按钮、文案或其他站点脚本。旧的「跃点」/「CH 私印」样式已移除。

### 验证记录

- `dotnet build MyPersonalWebsite.csproj`：成功，**0 errors**；38 条既有依赖/可空性风格警告，不是本次标志资源产生的错误。
- 本地 ASP.NET Core 实际渲染验证：桌面1440×900、手机390×844、移动菜单展开、页脚、资源专区受限前缀。桌面页头签名实测 **234.23 × 46 px**、页脚 **224.04 × 44 px**；手机页头 **213.85 × 42 px**，文档宽度 **390 px**，没有横向溢出。页脚字体状态 `document.fonts.load('400 17px "ArtierEN"')` 已加载。
- App Icon 更新为墨黑底后再次检查：SVG 与 256/128/96/64/48/32/16 PNG 由同一矢量源渲染；ICO 内含16/32/48/64/128/256六帧；透明版四角透明、180 px Apple Touch Icon 全图 alpha 255且为满版方形。浅色与深色浏览器表面上均检查了原生尺寸和像素放大图。
- 原始四套提案板与 `logo-directions/Chris-Hopper-Logo-Directions.zip` 保留为选择过程档案，其中 03 的图是**暖色初稿**；当前正式视觉一律以本说明和 `wwwroot/images/brand/` 中的深蓝素材为准。
- **授权提醒**：ArtierEN 来自你提供的本地压缩包，包内未见授权书。`fsType` 或可转轮廓不代表自动获得商用/商标授权；正式公开商用前，请按 fonts.net.cn 对应字体说明或联系权利方确认网页嵌入、Logo/商标与商业使用权限。本次不对授权作任何保证。
