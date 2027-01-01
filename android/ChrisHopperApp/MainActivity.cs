using Android.App;
using Android.Content;
using Android.Content.PM;
using Android.Graphics;
using Android.Net;
using Android.OS;
using Android.Views;
using Android.Webkit;

namespace ChrisHopperApp;

[Activity(
    Label = "@string/app_name",
    MainLauncher = true,
    Theme = "@style/AppTheme",
    ConfigurationChanges = ConfigChanges.Orientation | ConfigChanges.ScreenSize | ConfigChanges.KeyboardHidden | ConfigChanges.UiMode,
    WindowSoftInputMode = SoftInput.AdjustResize)]
public class MainActivity : Activity, IDownloadListener
{
    private const string HomeUrl = "https://chris-hopper.org/";
    private const string OfflineAssetUrl = "file:///android_asset/offline.html";
    private const int FileChooserRequestCode = 1001;
    private WebView? _web;
    private IValueCallback? _fileCallback;
    private AppJsBridge? _jsBridge;
    private AppUpdateInfo? _pendingAutoUpdate;
    private bool _resumed;

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);

        // 原生壳颜色跟随系统浅色 / 深色；网页加载后会按用户保存的主题再同步一次
        var background = new Color(GetColor(Resource.Color.window_background));
        ApplySystemBars(background);

        var web = new WebView(this);
        web.SetBackgroundColor(background);

        var settings = web.Settings!;
        settings.JavaScriptEnabled = true;
        settings.DomStorageEnabled = true;
        settings.DatabaseEnabled = true;
        settings.AllowFileAccess = true;
        settings.AllowContentAccess = true;
        settings.MediaPlaybackRequiresUserGesture = false;
        // 给 UA 加上本 App 的标记：站点据此隐藏「下载安卓 App」等安装入口
        settings.UserAgentString = (settings.UserAgentString ?? "Mozilla/5.0") + " ChrisHopperApp/" + UpdateService.CurrentVersionName;
        settings.MixedContentMode = MixedContentHandling.NeverAllow;
        settings.JavaScriptCanOpenWindowsAutomatically = true;
        settings.SetSupportMultipleWindows(false);
        settings.UseWideViewPort = true;
        settings.LoadWithOverviewMode = true;
        settings.SetSupportZoom(false);
        settings.BuiltInZoomControls = false;
        settings.DisplayZoomControls = false;
        settings.CacheMode = CacheModes.Default;

        var cookies = CookieManager.Instance;
        cookies?.SetAcceptCookie(true);
        if (cookies != null)
        {
            cookies.SetAcceptThirdPartyCookies(web, true);
        }

        web.SetWebViewClient(new AppWebViewClient(this));
        web.SetWebChromeClient(new AppChromeClient(this));
        web.SetDownloadListener(this);
        var bridge = new AppJsBridge(this);
        _jsBridge = bridge;
        web.AddJavascriptInterface(bridge, "ChApp");

        if (Build.VERSION.SdkInt >= BuildVersionCodes.R)
        {
            web.SetOnApplyWindowInsetsListener(new SystemBarInsetsListener(web));
        }
        else
        {
            web.SetFitsSystemWindows(true);
        }

        _web = web;
        SetContentView(web);
        web.LoadUrl(HomeUrl);

        // 每次启动自动检查一次更新；用户跳过同一版本后不会重复打扰
        if (!UpdateService.AutoCheckedThisSession)
        {
            UpdateService.AutoCheckedThisSession = true;
            _ = Task.Run(async () =>
            {
                await Task.Delay(1800).ConfigureAwait(false);
                RunOnUiThread(() => _ = AutoCheckForUpdateAsync());
            });
        }
    }

    internal WebView? Browser => _web;

    internal IValueCallback? FileCallback
    {
        get => _fileCallback;
        set => _fileCallback = value;
    }

    internal bool HandleNavigation(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (url.StartsWith("file:///android_asset/", StringComparison.Ordinal)) return false;

        Android.Net.Uri? uri;
        try
        {
            uri = Android.Net.Uri.Parse(url);
        }
        catch
        {
            return true;
        }
        if (uri == null) return true;

        var scheme = uri.Scheme?.ToLowerInvariant() ?? string.Empty;
        var host = uri.Host?.ToLowerInvariant() ?? string.Empty;

        if ((scheme == "https" || scheme == "http") &&
            (host == "chris-hopper.org" || host.EndsWith(".chris-hopper.org", StringComparison.Ordinal)))
        {
            return false;
        }

        try
        {
            var intent = new Intent(Intent.ActionView, uri);
            intent.AddFlags(ActivityFlags.NewTask);
            StartActivity(intent);
        }
        catch
        {
            // No installed app can handle this link; keep the current page.
        }
        return true;
    }

    /// <summary>网页切换主题后同步系统栏与 WebView 背景，避免闪白或颜色断层。</summary>
    internal void ApplyThemeFromWeb(string? theme)
    {
        var light = string.Equals(theme, "light", StringComparison.OrdinalIgnoreCase);
        // 记住网页端选择的主题，原生更新界面也沿用同一套配色
        GetSharedPreferences("ch-theme", 0)?.Edit()?.PutString("theme", light ? "light" : "dark")?.Apply();
        var background = light ? Color.ParseColor("#F6F2EA") : Color.ParseColor("#05060F");
        ApplySystemBars(background, light);
        _web?.SetBackgroundColor(background);
    }

#pragma warning disable CS0618, CA1422
    private void ApplySystemBars(Color color, bool? lightOverride = null)
    {
        Window?.SetStatusBarColor(color);
        Window?.SetNavigationBarColor(color);
        if (Window?.DecorView == null) return;
        var isLight = lightOverride ?? IsColorLight(color);
        var flags = (int)Window.DecorView.SystemUiVisibility;
        flags &= ~(int)SystemUiFlags.LightStatusBar;
        if (Build.VERSION.SdkInt >= BuildVersionCodes.O)
        {
            flags &= ~(int)SystemUiFlags.LightNavigationBar;
        }
        if (isLight)
        {
            flags |= (int)SystemUiFlags.LightStatusBar;
            if (Build.VERSION.SdkInt >= BuildVersionCodes.O)
            {
                flags |= (int)SystemUiFlags.LightNavigationBar;
            }
        }
        Window.DecorView.SystemUiVisibility = (StatusBarVisibility)flags;
    }
#pragma warning restore CS0618, CA1422

    private static bool IsColorLight(Color color)
    {
        return (0.299 * (double)color.R + 0.587 * (double)color.G + 0.114 * (double)color.B) > 150;
    }

    private async Task AutoCheckForUpdateAsync()
    {
        var info = await UpdateService.FetchLatestAsync().ConfigureAwait(false);
        if (!UpdateService.IsNewer(info)) return;
        if (UpdateService.SkippedVersion == info!.VersionName) return;
        RunOnUiThread(() =>
        {
            if (IsFinishing || IsDestroyed) return;
            if (_resumed)
            {
                UpdateActivity.Show(this, info, false);
            }
            else
            {
                _pendingAutoUpdate = info;
            }
        });
    }

    protected override void OnActivityResult(int requestCode, Result resultCode, Intent? data)
    {
        if (requestCode == FileChooserRequestCode)
        {
            var callback = _fileCallback;
            _fileCallback = null;
            if (callback != null)
            {
                Android.Net.Uri[]? result = null;
                if (resultCode == Result.Ok && data != null)
                {
                    result = WebChromeClient.FileChooserParams.ParseResult((int)resultCode, data);
                }
                callback.OnReceiveValue(result!);
            }
            return;
        }
        base.OnActivityResult(requestCode, resultCode, data);
    }

#pragma warning disable CA1422
    public override void OnBackPressed()
    {
        if (_web != null && _web.CanGoBack())
        {
            _web.GoBack();
            return;
        }
        base.OnBackPressed();
    }
#pragma warning restore CA1422

    public void OnDownloadStart(string? url, string? userAgent, string? contentDisposition, string? mimetype, long contentLength)
    {
        // Offload downloads (e.g. the APK installer) to the system browser / DownloadManager.
        if (!string.IsNullOrEmpty(url))
        {
            HandleNavigation(url);
        }
    }

    protected override void OnPause()
    {
        _resumed = false;
        CookieManager.Instance?.Flush();
        _web?.OnPause();
        base.OnPause();
    }

    protected override void OnResume()
    {
        base.OnResume();
        _resumed = true;
        _web?.OnResume();
        if (_pendingAutoUpdate != null)
        {
            var pending = _pendingAutoUpdate;
            _pendingAutoUpdate = null;
            UpdateActivity.Show(this, pending, false);
        }
    }

    protected override void OnDestroy()
    {
        _jsBridge = null;
        if (_web != null)
        {
            _web.RemoveJavascriptInterface("ChApp");
            _web.SetWebChromeClient(null);
            _web.SetWebViewClient(null!);
            _web.Destroy();
            _web = null;
        }
        base.OnDestroy();
    }

    /// <summary>暴露给网页的极简桥接：同步主题、打开原生更新界面。</summary>
    private sealed class AppJsBridge(MainActivity activity) : Java.Lang.Object
    {
        [JavascriptInterface]
        [Java.Interop.Export("setTheme")]
        public void SetTheme(string? theme)
        {
            activity.RunOnUiThread(() => activity.ApplyThemeFromWeb(theme));
        }

        [JavascriptInterface]
        [Java.Interop.Export("openUpdate")]
        public void OpenUpdate()
        {
            activity.RunOnUiThread(() => UpdateActivity.Show(activity, null, true));
        }
    }

    private sealed class AppWebViewClient(MainActivity activity) : WebViewClient
    {
        public override bool ShouldOverrideUrlLoading(WebView? view, IWebResourceRequest? request)
        {
            return activity.HandleNavigation(request?.Url?.ToString());
        }

        public override void OnReceivedError(WebView? view, IWebResourceRequest? request, WebResourceError? error)
        {
            if (view == null || error == null) return;
            var current = view.Url ?? string.Empty;
            if (request?.IsForMainFrame == true && !current.StartsWith("file://", StringComparison.Ordinal))
            {
                view.LoadUrl(OfflineAssetUrl);
            }
        }

        // Render 部署或休眠期间主文档可能返回 502 / 503 / 504：显示内置的星图占位页，恢复后自动回到首页
        public override void OnReceivedHttpError(WebView? view, IWebResourceRequest? request, WebResourceResponse? errorResponse)
        {
            if (view == null || errorResponse == null) return;
            if (request?.IsForMainFrame == true && errorResponse.StatusCode >= 500)
            {
                var current = view.Url ?? string.Empty;
                if (!current.StartsWith("file://", StringComparison.Ordinal))
                {
                    view.LoadUrl(OfflineAssetUrl);
                }
            }
        }
    }

    private sealed class AppChromeClient(MainActivity activity) : WebChromeClient
    {
        public override bool OnShowFileChooser(WebView? webView, IValueCallback? filePathCallback, FileChooserParams? fileChooserParams)
        {
            var previous = activity.FileCallback;
            previous?.OnReceiveValue(null!);
            activity.FileCallback = filePathCallback;

            var intent = fileChooserParams?.CreateIntent();
            if (intent == null)
            {
                activity.FileCallback = null;
                return false;
            }

            try
            {
                activity.StartActivityForResult(Intent.CreateChooser(intent, "选择文件"), FileChooserRequestCode);
                return true;
            }
            catch
            {
                activity.FileCallback = null;
                return false;
            }
        }
    }

    private sealed class SystemBarInsetsListener(WebView web) : Java.Lang.Object, View.IOnApplyWindowInsetsListener
    {
        public WindowInsets OnApplyWindowInsets(View? v, WindowInsets insets)
        {
            if (insets == null) return null!;
            var bars = insets.GetInsets(WindowInsets.Type.SystemBars() | WindowInsets.Type.Ime() | WindowInsets.Type.DisplayCutout());
            web.SetPadding(0, bars.Top, 0, bars.Bottom);
            return insets;
        }
    }
}
