# PWA 与安卓 APK 打包说明

本文件记录 2027-01 为站点添加的 PWA 基础，以及最终采用的安卓 APK 方案（全部零成本）。

## 一、PWA 基础（已完成并上线）

| 文件 | 作用 |
|---|---|
| `wwwroot/manifest.webmanifest` | 应用清单：名称「Chris hopper · 星图」、standalone 全屏、主题色 `#05060f`、start_url `/`、图标 |
| `wwwroot/images/pwa/icon-192.png` / `icon-512.png` | 普通图标（由 `wwwroot/images/brand/chris-hopper-favicon-256.png` 生成） |
| `wwwroot/images/pwa/icon-maskable-512.png` | 安卓自适应图标用（纯色底） |
| `wwwroot/images/pwa/apple-touch-icon-180.png` | iOS 主屏图标 |
| `wwwroot/sw.js` | Service Worker（`VERSION = ch-pwa-v4`）：静态资源缓存优先；页面导航只走网络、不缓存 HTML（避免登录态串号），但网络失败 / Render 部署或休眠返回 5xx / 超过 10 秒无响应时，用预缓存的占位页顶替；API / SignalR / 支付 / 登录不拦截 |
| `wwwroot/offline.html` | 站内占位页（同时是断网页）：完整的星图简介、功能预览卡片与连接状态，内联 CSS/JS、不依赖外部资源；每 5 秒探测一次 `/sw.js?ping=`，服务器恢复后自动刷新 |
| `wwwroot/css/app-shell.css` | 已安装 App 环境（`html.ch-app-shell`）下的样式：隐藏页脚「下载安卓 App」、下载页的下载面板与安装说明，改为显示「你已经在使用星图 App」 |
| `wwwroot/js/pwa.js` | 注册 Service Worker；识别已安装环境（`display-mode: standalone` / `minimal-ui`、`navigator.standalone`、UA 里的 `ChrisHopperApp/` 或安卓 WebView 的 `; wv)`），给 `<html>` 加上 `ch-app-shell` |
| `Program.cs` | `UseStaticFiles` 补充 `.webmanifest` 的 MIME 类型 `application/manifest+json` |

说明：
- 原「安装到手机」悬浮按钮与底部说明卡片（`_PwaInstall.cshtml`、`pwa-install.css`、`beforeinstallprompt` 逻辑）已整体移除；安装入口只保留页脚「下载安卓 App」与下载页（在已安装 App 内自动隐藏）。
- `_Layout.cshtml` 的 `<head>` 内联脚本会提前识别已安装环境并加 `ch-app-shell`，避免页脚下载入口闪现。
- 调试后若改了缓存策略，请把 `wwwroot/sw.js` 顶部的 `VERSION` 加一，让旧缓存失效。
- iOS 不能用网页直接装 IPA，iPhone / iPad 走 PWA：Safari 打开站点 → 分享 → 添加到主屏幕。

## 二、安卓 App 方案（已实现）：.NET Android 原生 WebView 壳

没有使用 Capacitor（本机没有 Node），也没有走 PWABuilder 在线生成，而是用本机已装的 Visual Studio 18 Insiders 自带安卓工作负载，直接编译出一个原生 Android 应用。它把 `https://chris-hopper.org/` 全屏装进系统 WebView，所以网站更新后 App 内容即时更新，无需重新发版。

### 源码结构（`android/ChrisHopperApp/`）

| 文件 | 作用 |
|---|---|
| `ChrisHopperApp.csproj` | `net11.0-android`；`ApplicationId com.chrishopper.starmap`；显示名「星图」；版本 1.1.0（versionCode 3）；minSdk 24（Android 7.0）；targetSdk 37；输出 APK；CoreCLR（`PublishReadyToRun=false`，不能再用 `RunAOTCompilation=false`，.NET 11 会报 XA1044） |
| `MainActivity.cs` | 全屏 WebView：开启 JS / DOM Storage / Cookie；UA 追加 `ChrisHopperApp/1.1.0`（站点据此隐藏 App 内的下载入口；1.0.0 靠安卓 WebView 的 `; wv)` 识别）；同域链接留在 App 内，外链（http(s) 其它域名、mailto、tel 等）交给系统浏览器；支持 `<input type=file>` 文件选择上传；下载链接交给系统浏览器；返回键先网页后退再退出；主文档网络错误（`OnReceivedError`）或 HTTP 5xx（`OnReceivedHttpError`，Render 部署/休眠常见 502/503）时显示本地占位页；系统栏 / 输入法 insets 适配；暂停时 Flush Cookie；通过 `ChApp` JS 桥接收网页主题（状态栏 / 导航栏 / WebView 底色同步并记入 SharedPreferences）；启动后延迟自动检查更新；`我的` 页可手动打开更新界面 |
| `UpdateService.cs`、`UpdateActivity.cs` | 应用内更新：读取 `https://chris-hopper.org/downloads/android-update.json`（带时间戳防缓存，10 秒超时，失败静默）；有更高 versionCode 时弹出专属原生更新界面，展示当前 / 最新版本、更新说明、下载进度与状态；确认后经系统 DownloadManager 下载 APK 并拉起系统安装（首次需允许「安装未知应用」）；支持「稍后再说」本次进程内跳过。更新界面自动适配浅色 / 深色（跟随网页端选过的主题或系统） |
| `Assets/offline.html` | App 内置占位页（`file:///android_asset/offline.html`），内容与 `wwwroot/offline.html` 相同；用线上图标探测服务器是否恢复，恢复后自动打开 `https://chris-hopper.org/` |
| `AndroidManifest.xml` | INTERNET 权限、禁止明文流量、禁用新的返回手势回调（保证 WebView 返回键逻辑生效） |
| `Resources/values/styles.xml`、`values-night/colors.xml`、`colors.xml`、`strings.xml`、`ic_launcher_background.xml` | 日间 / 夜间主题 `#F6F2EA` / `#05060F`、应用名「星图」、图标底色与更新界面配色 |
| `Resources/mipmap-*/appicon*.png`、`mipmap-anydpi-v26/*.xml` | 1.1.0 新图标：午夜蓝渐变 + 极光光晕背景，透明前景的淡蓝渐变「CH」与暖金星光（`tools/generate-app-icons.py` 生成）；含 legacy 方形 / 圆形与自适应图标 |

注意：根目录的 `MyPersonalWebsite.csproj` 通过 `<DefaultItemExcludes>$(DefaultItemExcludes);android\**</DefaultItemExcludes>` 把安卓目录排除在网站编译之外，否则网站的 C# 编译会把 `MainActivity.cs` 当成自己的代码而报错。

### 本机构建环境（已安装好）

- .NET SDK 11.0.101，workloads：android 37.2.31/11.0.100（另有 ios / maccatalyst / maui-windows 已装但本机无 Mac 构建链）。
- JDK：Microsoft OpenJDK 21.0.8，位于 `%LOCALAPPDATA%\Android\Jdk`。
- Android SDK：`%LOCALAPPDATA%\Android\Sdk`
  - `cmdline-tools\21.0`（sdkmanager 19.0 自报版本）
  - `platform-tools` 37.0.3、`platforms;android-37.0`、`build-tools;37.0.0`
  - 已接受全部 SDK 许可协议。
- 踩坑记录：MSBuild 的 `InstallAndroidDependencies` 目标在下载 microsoft-jdk（aka.ms）时卡在 10% 不动；改为用 curl 手工下载 JDK 与 command-line tools 并解压、再用 `sdkmanager.bat` 安装包，最后给 dotnet 传 `AndroidSdkDirectory` / `JavaSdkDirectory` 即可。
- 没有连接真机或模拟器（`adb devices` 为空），因此只做了构建期静态验证，未做真机安装冒烟测试。

### 构建命令（PowerShell）

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"; $jdk = "$env:LOCALAPPDATA\Android\Jdk"

# 调试包
dotnet build android\ChrisHopperApp\ChrisHopperApp.csproj -c Debug -f net11.0-android `
  "-p:AndroidSdkDirectory=$sdk" "-p:JavaSdkDirectory=$jdk"

# 发布签名包（读取本机保存的签名信息，不要把密码写进仓库）
$info = Get-Content "$env:USERPROFILE\.android\chris-hopper-signing.txt"
$ks    = ($info | Where-Object { $_ -like 'keystore=*' })  -replace '^keystore=', ''
$alias = ($info | Where-Object { $_ -like 'alias=*' })    -replace '^alias=', ''
$pass  = ($info | Where-Object { $_ -like 'storepass=*' }) -replace '^storepass=', ''
dotnet publish android\ChrisHopperApp\ChrisHopperApp.csproj -c Release -f net11.0-android `
  "-p:AndroidSdkDirectory=$sdk" "-p:JavaSdkDirectory=$jdk" "-p:AndroidPackageFormat=apk" `
  "-p:AndroidKeyStore=true" "-p:AndroidSigningKeyStore=$ks" "-p:AndroidSigningKeyAlias=$alias" `
  "-p:AndroidSigningKeyPass=$pass" "-p:AndroidSigningStorePass=$pass"
# 产物：android\ChrisHopperApp\bin\Release\net11.0-android\publish\com.chrishopper.starmap-Signed.apk
```

### 签名与发布物（请务必备份）

- 发布密钥库：`C:\Users\CSH\.android\chris-hopper-release.keystore`
  - 类型 PKCS12，别名 `chrishopper`，RSA 2048，有效期 10000 天
  - 证书 SHA-256 指纹：`60:8D:A4:05:C0:B6:38:F3:C9:33:FA:18:43:1E:41:A7:27:B3:39:EF:B0:01:7D:D4:59:C5:00:43:35:21:9E:C6`
- 密码与别名说明：`C:\Users\CSH\.android\chris-hopper-signing.txt`
- 以上两个文件都已通过 `.gitignore`（`*.keystore`、`*.jks`、`keystore.properties`）排除，**永远不要提交到 GitHub**。丢失密钥库或密码 = 以后新版无法覆盖安装旧版。
- `apksigner verify` 结果：v2 / v3 签名均通过（v1 关闭）。
- 发布 APK：`wwwroot/downloads/chris-hopper-android-1.1.0.apk`（旧版 `chris-hopper-android-1.0.1.apk`、`1.0.0.apk` 仍保留在同一目录）
  - 大小 12,226,331 字节（约 11.66 MB）
  - SHA-256：`34B3EEBF8DB1976CDE8852FABB363DCF0D0531371F44027DC58B088EE42A0F08`
  - 包名 `com.chrishopper.starmap`，versionCode 3 / versionName 1.1.0，minSdk 24，targetSdk 37
  - 1.1.0 相对 1.0.1：新图标；App 内自动检查更新 + 专属更新界面；网页主题同步到 App 状态栏 / 导航栏 / 更新界面（Android 12+ 支持从按钮扩散的圆形主题揭示动画）；应用内登录用长期令牌记忆（默认 30 天滑动续期）
- 网页端 1.1.0 同步更新：浅色 / 深色主题全站适配（首页星图展示、星笺、MBTI 各页、棋盘对局、塔罗牌占卜等统一文字与背景对比度）；首次访问会一次性提示「浅色 / 深色模式」切换入口（点右上角图标或手机右上角菜单，选择会被记住；每台设备一次）；应用自动更新入口仍在页面底部「站点」栏「检查应用更新」；Service Worker 缓存版本升至 `ch-pwa-v7`
  - 原生 ABI：`arm64-v8a`、`x86_64`（.NET 11 CoreCLR 不产出 32 位，老式 32 位机装不上）
  - 权限只有 `android.permission.INTERNET`
- 下载页：`/Home/Download`（`Views/Home/Download.cshtml`，`HomeController.Download`），页脚「关于」栏有「下载安卓 App」入口（在 App 内自动隐藏）；下载地址为 `/downloads/chris-hopper-android-1.1.0.apk`。`Program.cs` 已为 `.apk` 注册 MIME 类型 `application/vnd.android.package-archive`（`.NET` 静态文件中间件默认不认识 `.apk`，不注册会直接 404，不会自动回退成 `application/octet-stream`）。
- 更新清单：`wwwroot/downloads/android-update.json`（`versionCode` / `versionName` / `apkUrl` / `sizeBytes` / `publishedAt` / `notes`）。App 只认 `https://` 的 APK 地址且 `versionCode` 必须大于当前值。

### 发新版流程

1. 改 `ChrisHopperApp.csproj` 里的 `ApplicationDisplayVersion` 与 `ApplicationVersion`（后者必须递增）。
2. 用上面的 `dotnet publish` 命令重新签名打包。
3. 把新 APK 复制到 `wwwroot/downloads/chris-hopper-android-<版本>.apk`，更新 `Views/Home/Download.cshtml` 中的链接、大小、版本、`wwwroot/downloads/android-update.json` 的 `versionCode` / `versionName` / `apkUrl` / `sizeBytes` / `notes`（同时把 `UpdateService.CurrentVersionCode` / `CurrentVersionName` 与 csproj 版本一起递增），以及本文件的哈希；推送到 GitHub 后 Render 自动部署。用户在已装旧版 App 里等待下个启动或点「检查更新」即可升级。

### 备选方案（当前未使用）

- **TWA（PWABuilder）**：更小的包体、用 Chrome 内核；需要在 `wwwroot/.well-known/assetlinks.json` 写入包名与签名指纹（模板见 `docs/assetlinks.example.json`，其中指纹是占位符），否则会退回带地址栏的普通标签页。
- **Capacitor**：需要 Node.js。`npm i@capacitor/core @capacitor/android` 后用 Android Studio 或 CI 构建；与现在的 .NET 壳效果类似。
- **iOS 原生安装包**：需要 Apple Developer Program（$99/年）和 Mac 构建环境，网页不能直接安装 IPA。目前的 iOS 方案是 PWA；若将来有预算，可以把同一站点的 Capacitor 工程放到 GitHub Actions 的 macOS runner 上出 IPA（上架仍需 Apple 审核）。
- 也可以把 APK 作为 GitHub Release 附件发布（仓库是公开的，Release 下载更方便且不占 Render 带宽），但当前采用站内下载页这一条路径。

## 三、Render 免费版注意点

1. 免费实例闲置约 15 分钟休眠，首次打开需冷启动 30–60 秒；新旧页面与 App 内置占位页都会在等待期间显示星图简介，并在恢复后自动刷新，但不能根治冷启动。
   Render 重新部署期间，已有 Service Worker 的浏览器会先拿到占位页（10 秒无响应或 5xx 即显示），部署完成后自动进入真正页面；第一次访问且未装过 Service Worker 的浏览器只能看到 Render 自身的响应。
2. 免费实例文件系统是临时的：重启/重新部署后 `PersonalSite.db` 与上传文件会丢。MBTI 已有 Turso 备份；其他写入 SQLite 的模块需要确认数据是否落到 Turso。
3. 免费实例每月 750 实例小时、100GB 带宽，个人使用与几十人内测足够。
4. 如果长期有真实用户，考虑 Render 付费实例（约 $7/月）或用外部定时 ping 保活（不保证稳定）。
