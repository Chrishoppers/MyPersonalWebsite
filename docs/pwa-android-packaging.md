# PWA 与安卓 APK 打包说明

本文件记录 2027-01 为站点添加的 PWA 基础，以及从网站下载 APK 的后续步骤（全部零成本）。

## 一、已经完成的 PWA 基础（APK 打包的前置条件）

| 文件 | 作用 |
|---|---|
| `wwwroot/manifest.webmanifest` | 应用清单：名称「Chris hopper · 星图」、standalone 全屏、主题色 `#05060f`、start_url `/`、图标 |
| `wwwroot/images/pwa/icon-192.png` / `icon-512.png` | 普通图标（由 `wwwroot/images/brand/chris-hopper-favicon-256.png` 生成） |
| `wwwroot/images/pwa/icon-maskable-512.png` | 安卓自适应图标用（纯色底） |
| `wwwroot/images/pwa/apple-touch-icon-180.png` | iOS 主屏图标 |
| `wwwroot/sw.js` | Service Worker：静态资源缓存优先；页面导航只走网络（不缓存 HTML，避免登录态串号）；API / SignalR / 支付 / 登录不拦截 |
| `wwwroot/offline.html` | 断网时的离线页 |
| `wwwroot/css/pwa-install.css` | 「安装到手机」悬浮按钮与底部说明卡片样式 |
| `wwwroot/js/pwa.js` | 注册 SW、接管 `beforeinstallprompt`、按平台（安卓 / iOS Safari / 微信）给出安装引导 |
| `Views/Shared/_PwaInstall.cshtml` | 安装引导 HTML 片段，由 `_Layout.cshtml` 引入 |
| `Program.cs` | `UseStaticFiles` 补充 `.webmanifest` 的 MIME 类型 `application/manifest+json` |

说明：
- 仅有 `_Layout.cshtml` 布局的页面带安装按钮；`Layout = null` 的独立游戏页没有引导，但**不影响已安装应用的使用**（应用从 `/` 启动，走主布局）。
- 调试后若改了缓存策略，请把 `wwwroot/sw.js` 顶部的 `VERSION` 加一，让旧缓存失效。
- `Pages/Home` 未改动，站点原有功能不受影响。

## 二、把 APK 放上自己的网站（安卓，¥0）

苹果不允许从网页直接安装 IPA，因此「网站下载安装」只做安卓 APK；iOS 用户走 PWA（Safari → 添加到主屏幕）。

### 方案 A：PWABuilder 生成 TWA（推荐，本机无需任何工具）

TWA（Trusted Web Activity）就是用 Chrome 内核全屏装载你的网站，包体极小，网站更新后 App 无需重新发版。

1. 先把上面的 PWA 改动部署到 Render，确认 `https://<你的域名>/manifest.webmanifest` 能打开（Content-Type 应为 `application/manifest+json`）。
2. 打开 [PWABuilder](https://www.pwabuilder.com/)，输入站点地址 → Start → 选 **Android** → Generate Package。
3. 填写包名（如 `com.chrishopper.starmap`）、应用名「星图」、版本；PWABuilder 会生成：
   - `*.apk`（安卓手机直接安装）和 `*.aab`（商店用）
   - `signing.keystore` / `signing-key-info.txt`（**务必妥善备份，以后更新必须用同一把签名**）
4. 下载的压缩包里通常附有 `assetlinks.json` 内容（`package_name` + `sha256_cert_fingerprints`）。把这段 JSON 保存为网站里的：
   `wwwroot/.well-known/assetlinks.json`
   格式（示例，指纹用 PWABuilder 给你的真实值）：

   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "com.chrishopper.starmap",
         "sha256_cert_fingerprints": ["AA:BB:CC:...:FF"]
       }
     }
   ]
   ```

   参考模板见 `docs/assetlinks.example.json`。**没有正确的 assetlinks.json，TWA 会退回带地址栏的普通浏览器标签，不会真正全屏。**
5. 把生成的 APK 放到 `wwwroot/downloads/`（自己新建），部署后即可通过类似
   `https://<你的域名>/downloads/xingtu.apk`
   直接下载。建议在站点加一个说明页提示：安卓需要允许「安装未知来源应用」。
6. 站点必须保持 HTTPS（Render 免费版自带），否则无法安装 PWA/TWA。

### 方案 B：Capacitor 套壳（不依赖 Chrome，但需要本机构建环境）

需要 Node.js + Android Studio（或 GitHub Actions 云构建）。生成的是一个自带 WebView 的 APK，不需要 assetlinks.json，网站更新也即时生效（因为加载的是线上页面）。

```bash
npm init -y
npm i -D @capacitor/cli
npm i @capacitor/core @capacitor/android
npx cap init "星图" "com.chrishopper.starmap" --web-dir=wwwroot
npx cap add android
npx cap sync android
npx cap open android   # Android Studio 中 Build → Build APK(s)
```

若以后需要，我可以再加一套 GitHub Actions 自动打包工作流（推送到 GitHub 后自动出 APK），不占本地环境。

## 三、Render 免费版注意点

1. 免费实例闲置约 15 分钟休眠，首次打开需冷启动 30–60 秒；`offline.html` 与加载占位可缓解，但无法根治。
2. 免费实例文件系统是临时的：重启/重新部署后 `PersonalSite.db` 与上传文件会丢。MBTI 已有 Turso 备份；其他写入 SQLite 的模块需要确认数据是否落到 Turso。
3. 免费实例每月 750 实例小时、100GB 带宽，个人使用与几十人内测足够。
4. 如果长期有真实用户，考虑 Render 付费实例（约 $7/月）或用外部定时 ping 保活（不保证稳定）。
