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

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);

        var background = Color.ParseColor("#05060f");
        Window?.SetStatusBarColor(background);
        Window?.SetNavigationBarColor(background);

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
        settings.UserAgentString = (settings.UserAgentString ?? "Mozilla/5.0") + " ChrisHopperApp/1.0.1";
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
        CookieManager.Instance?.Flush();
        _web?.OnPause();
        base.OnPause();
    }

    protected override void OnResume()
    {
        base.OnResume();
        _web?.OnResume();
    }

    protected override void OnDestroy()
    {
        if (_web != null)
        {
            _web.SetWebChromeClient(null);
            _web.SetWebViewClient(null!);
            _web.Destroy();
            _web = null;
        }
        base.OnDestroy();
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
