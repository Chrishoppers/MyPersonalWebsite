using Android.App;
using Android.Content;
using Android.Content.Res;
using Android.Graphics;
using Android.Graphics.Drawables;
using Android.OS;
using Android.Provider;
using Android.Util;
using Android.Views;
using Android.Widget;

namespace ChrisHopperApp;

/// <summary>专门的应用更新界面：检查、展示更新说明、下载进度与安装。</summary>
[Activity(Label = "应用更新", Theme = "@style/AppTheme", Exported = false)]
public sealed class UpdateActivity : Activity
{
    private const string ExtraManual = "manual";
    private const string ExtraVersionCode = "versionCode";
    private const string ExtraVersionName = "versionName";
    private const string ExtraApkUrl = "apkUrl";
    private const string ExtraSizeBytes = "sizeBytes";
    private const string ExtraNotes = "notes";

    private const int StatusSuccessful = 8;
    private const int StatusFailed = 16;

    private TextView _currentVersion = null!;
    private TextView _latestVersion = null!;
    private TextView _status = null!;
    private TextView _notes = null!;
    private TextView _progressText = null!;
    private ProgressBar _progress = null!;
    private Button _primary = null!;
    private Button _secondary = null!;

    private AppUpdateInfo? _info;
    private bool _manual;
    private bool _checking;
    private bool _downloading;
    private bool _resumed;
    private bool _closed;
    private bool _installPending;
    private bool _downloadedReady;
    private bool _lightSurface;
    private long _downloadId = -1;
    private System.Threading.Timer? _pollTimer;

    private int _colorBg, _colorCard, _colorBorder, _colorText, _colorMuted, _colorDim;
    private int _colorAccent, _colorAccentSoft, _colorOnAccent, _colorSecondary, _colorTrack, _colorGood, _colorError;

    /// <summary>打开更新界面。info 为 null 时界面会自己检查一次。</summary>
    public static void Show(Activity context, AppUpdateInfo? info, bool manual)
    {
        var intent = new Intent(context, typeof(UpdateActivity));
        intent.PutExtra(ExtraManual, manual);
        if (info != null)
        {
            intent.PutExtra(ExtraVersionCode, info.VersionCode);
            intent.PutExtra(ExtraVersionName, info.VersionName);
            intent.PutExtra(ExtraApkUrl, info.ApkUrl);
            intent.PutExtra(ExtraSizeBytes, info.SizeBytes);
            intent.PutExtra(ExtraNotes, string.Join("\n", info.Notes));
        }
        context.StartActivity(intent);
    }

    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);

        LoadPalette();

        Window?.SetStatusBarColor(new Color(_colorBg));
        Window?.SetNavigationBarColor(new Color(_colorBg));
        Window?.SetBackgroundDrawable(new ColorDrawable(new Color(_colorBg)));
        ApplySystemBarIcons(_lightSurface);

        BuildUi();

        _manual = Intent?.GetBooleanExtra(ExtraManual, false) ?? false;
        _info = ReadInfoFromIntent(Intent);
        if (_info != null)
        {
            RenderAvailable(_info);
        }
        else
        {
            _ = CheckNowAsync();
        }
    }

    /// <summary>默认跟随系统浅色/深色；若网页端手动选过主题，则沿用同一套配色。</summary>
    private void LoadPalette()
    {
        _colorBg = GetColor(Resource.Color.update_bg);
        _colorCard = GetColor(Resource.Color.update_card);
        _colorBorder = GetColor(Resource.Color.update_card_border);
        _colorText = GetColor(Resource.Color.update_text);
        _colorMuted = GetColor(Resource.Color.update_muted);
        _colorDim = GetColor(Resource.Color.update_dim);
        _colorAccent = GetColor(Resource.Color.update_accent);
        _colorAccentSoft = GetColor(Resource.Color.update_accent_soft);
        _colorOnAccent = GetColor(Resource.Color.update_on_accent);
        _colorSecondary = GetColor(Resource.Color.update_secondary_bg);
        _colorTrack = GetColor(Resource.Color.update_track);
        _colorGood = GetColor(Resource.Color.update_good);
        _colorError = GetColor(Resource.Color.update_error);

        var pref = GetSharedPreferences("ch-theme", 0)?.GetString("theme", null);
        if (pref == "light" || pref == "dark")
        {
            var light = pref == "light";
            _lightSurface = light;
            if (light)
            {
                _colorBg = Color.ParseColor("#F6F2EA").ToArgb();
                _colorCard = Color.ParseColor("#FFFDF8").ToArgb();
                _colorBorder = Color.ParseColor("#DED3BE").ToArgb();
                _colorText = Color.ParseColor("#1C1D35").ToArgb();
                _colorMuted = Color.ParseColor("#5D6178").ToArgb();
                _colorDim = Color.ParseColor("#7C8096").ToArgb();
                _colorAccent = Color.ParseColor("#8A5A14").ToArgb();
                _colorAccentSoft = Color.ParseColor("#F2E4CB").ToArgb();
                _colorOnAccent = Color.ParseColor("#FFF8EA").ToArgb();
                _colorSecondary = Color.ParseColor("#EDE4D5").ToArgb();
                _colorTrack = Color.ParseColor("#E3D8C4").ToArgb();
                _colorGood = Color.ParseColor("#127A59").ToArgb();
                _colorError = Color.ParseColor("#A52034").ToArgb();
            }
            else
            {
                _colorBg = Color.ParseColor("#05060F").ToArgb();
                _colorCard = Color.ParseColor("#10142B").ToArgb();
                _colorBorder = Color.ParseColor("#262A48").ToArgb();
                _colorText = Color.ParseColor("#F5F1E8").ToArgb();
                _colorMuted = Color.ParseColor("#A7A9C0").ToArgb();
                _colorDim = Color.ParseColor("#707491").ToArgb();
                _colorAccent = Color.ParseColor("#F2CF8D").ToArgb();
                _colorAccentSoft = Color.ParseColor("#2A2418").ToArgb();
                _colorOnAccent = Color.ParseColor("#1A1205").ToArgb();
                _colorSecondary = Color.ParseColor("#181C36").ToArgb();
                _colorTrack = Color.ParseColor("#242A4C").ToArgb();
                _colorGood = Color.ParseColor("#91E4BD").ToArgb();
                _colorError = Color.ParseColor("#FF9CA8").ToArgb();
            }
            return;
        }
        _lightSurface = (0.299 * ((_colorBg >> 16) & 0xFF) + 0.587 * ((_colorBg >> 8) & 0xFF) + 0.114 * (_colorBg & 0xFF)) > 150;
    }

#pragma warning disable CS0618, CA1422
    private void ApplySystemBarIcons(bool light)
    {
        if (Window?.DecorView == null) return;
        var flags = (int)Window.DecorView.SystemUiVisibility;
        flags &= ~(int)SystemUiFlags.LightStatusBar;
        if (Build.VERSION.SdkInt >= BuildVersionCodes.O) flags &= ~(int)SystemUiFlags.LightNavigationBar;
        if (light)
        {
            flags |= (int)SystemUiFlags.LightStatusBar;
            if (Build.VERSION.SdkInt >= BuildVersionCodes.O) flags |= (int)SystemUiFlags.LightNavigationBar;
        }
        Window.DecorView.SystemUiVisibility = (StatusBarVisibility)flags;
    }
#pragma warning restore CS0618, CA1422

    protected override void OnResume()
    {
        base.OnResume();
        _resumed = true;
        if (_installPending)
        {
            _installPending = false;
            if (_downloadId >= 0) InstallApk(_downloadId);
        }
        else if (_downloading)
        {
            PollDownload();
        }
    }

    protected override void OnPause()
    {
        _resumed = false;
        base.OnPause();
    }

    protected override void OnDestroy()
    {
        _closed = true;
        StopPolling();
        base.OnDestroy();
    }

    private AppUpdateInfo? ReadInfoFromIntent(Intent? intent)
    {
        if (intent == null) return null;
        var versionName = intent.GetStringExtra(ExtraVersionName);
        var apkUrl = intent.GetStringExtra(ExtraApkUrl);
        if (string.IsNullOrWhiteSpace(versionName) || string.IsNullOrWhiteSpace(apkUrl)) return null;
        var info = new AppUpdateInfo
        {
            VersionCode = intent.GetIntExtra(ExtraVersionCode, 0),
            VersionName = versionName!,
            ApkUrl = apkUrl!,
            SizeBytes = intent.GetLongExtra(ExtraSizeBytes, 0)
        };
        var notes = intent.GetStringExtra(ExtraNotes);
        if (!string.IsNullOrWhiteSpace(notes))
        {
            foreach (var line in notes!.Split('\n'))
            {
                if (!string.IsNullOrWhiteSpace(line)) info.Notes.Add(line.Trim());
            }
        }
        return info;
    }

    private void BuildUi()
    {
        var scroll = new ScrollView(this)
        {
            FillViewport = true,
            LayoutParameters = new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MatchParent, ViewGroup.LayoutParams.MatchParent)
        };
        scroll.SetBackgroundColor(new Color(_colorBg));

        var root = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Vertical };
        root.SetPadding(Dp(26), Dp(26), Dp(26), Dp(34));
        scroll.AddView(root);

        var kicker = AddText(root, "CHRIS HOPPER  ·  应用更新", 11, _colorAccent, true, 8);
        kicker.LetterSpacing = 0.16f;

        AddText(root, "保持最新版本", 28, _colorText, true, 8);
        AddText(root, "更新会保留你的登录、主题和已保存的内容。", 13, _colorMuted, false, 22);

        // 版本卡片
        var card = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Vertical };
        card.SetPadding(Dp(22), Dp(20), Dp(22), Dp(20));
        card.Background = Rounded(_colorCard, 22, 1, _colorBorder);
        var cardParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, ViewGroup.LayoutParams.WrapContent)
        {
            BottomMargin = Dp(20)
        };
        root.AddView(card, cardParams);

        var versionRow = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Horizontal };
        card.AddView(versionRow);

        var currentCol = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Vertical };
        versionRow.AddView(currentCol, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WrapContent, 1f));
        AddText(currentCol, "当前版本", 11, _colorDim, false, 4);
        _currentVersion = AddText(currentCol, "v" + UpdateService.CurrentVersionName, 22, _colorText, true, 0);

        var latestCol = new LinearLayout(this) { Orientation = Android.Widget.Orientation.Vertical };
        latestCol.SetGravity(GravityFlags.End);
        versionRow.AddView(latestCol, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WrapContent, 1f));
        var latestLabel = AddText(latestCol, "最新版本", 11, _colorDim, false, 4);
        latestLabel.Gravity = GravityFlags.End;
        _latestVersion = AddText(latestCol, "—", 22, _colorAccent, true, 0);
        _latestVersion.Gravity = GravityFlags.End;

        var divider = new View(this);
        divider.SetBackgroundColor(new Color(_colorBorder));
        var dividerParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, Math.Max(1, Dp(1)))
        {
            TopMargin = Dp(18),
            BottomMargin = Dp(18)
        };
        card.AddView(divider, dividerParams);

        _status = AddText(card, "正在检查更新…", 14, _colorMuted, true, 14);
        _status.SetLineSpacing(0f, 1.15f);

        var notesLabel = AddText(card, "更新内容", 11, _colorDim, false, 6);
        notesLabel.LetterSpacing = 0.08f;
        _notes = AddText(card, "正在获取版本信息…", 14, _colorMuted, false, 8);
        _notes.SetLineSpacing(DpF(4), 1.25f);

        _progress = new ProgressBar(this, null, Android.Resource.Attribute.ProgressBarStyleHorizontal)
        {
            Max = 100,
            Visibility = ViewStates.Gone,
            LayoutParameters = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, Dp(8))
            {
                TopMargin = Dp(12)
            }
        };
        try
        {
            _progress.ProgressTintList = ColorStateList.ValueOf(new Color(_colorAccent));
            _progress.ProgressBackgroundTintList = ColorStateList.ValueOf(new Color(_colorTrack));
        }
        catch
        {
            // 个别 ROM 的 tint 兼容问题不影响下载
        }
        card.AddView(_progress);

        _progressText = AddText(card, "", 12, _colorDim, false, 0);
        _progressText.Gravity = GravityFlags.End;
        _progressText.Visibility = ViewStates.Gone;

        // 操作按钮
        _primary = MakeButton("立即更新", true);
        _primary.Click += (_, _) => OnPrimaryClick();
        root.AddView(_primary, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, Dp(54))
        {
            BottomMargin = Dp(12)
        });

        _secondary = MakeButton("稍后再说", false);
        _secondary.Click += (_, _) => OnSecondaryClick();
        root.AddView(_secondary, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, Dp(50)));

        var footer = AddText(root, "安装包来自 chris-hopper.org，下载完成后由系统安装程序完成更新。", 11, _colorDim, false, 0);
        footer.SetLineSpacing(DpF(3), 1.2f);
        footer.Gravity = GravityFlags.CenterHorizontal;
        var footerParams = (LinearLayout.LayoutParams)footer.LayoutParameters!;
        footerParams.TopMargin = Dp(18);
        footer.LayoutParameters = footerParams;

        SetContentView(scroll);
    }

    private TextView AddText(LinearLayout parent, string text, float sizeSp, int color, bool bold, float bottomMarginDp)
    {
        var view = new TextView(this)
        {
            Text = text,
        };
        view.SetTextSize(ComplexUnitType.Sp, sizeSp);
        view.SetTextColor(new Color(color));
        if (bold) view.SetTypeface(Typeface.Default, TypefaceStyle.Bold);
        var lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MatchParent, ViewGroup.LayoutParams.WrapContent);
        if (bottomMarginDp > 0) lp.BottomMargin = Dp(bottomMarginDp);
        view.LayoutParameters = lp;
        parent.AddView(view);
        return view;
    }

    private Button MakeButton(string text, bool primary)
    {
        var button = new Button(this)
        {
            Text = text,
            StateListAnimator = null
        };
        button.SetAllCaps(false);
        button.SetTextSize(ComplexUnitType.Sp, 15);
        button.SetTypeface(Typeface.Default, TypefaceStyle.Bold);
        button.SetTextColor(new Color(primary ? _colorOnAccent : _colorText));
        button.Background = primary ? Rounded(_colorAccent, 27, 0, 0) : Rounded(_colorSecondary, 25, 1, _colorBorder);
        button.Gravity = GravityFlags.Center;
        return button;
    }

    private GradientDrawable Rounded(int fill, float radiusDp, int strokeWidthDp, int strokeColor)
    {
        var drawable = new GradientDrawable();
        drawable.SetColor(new Color(fill));
        drawable.SetCornerRadius(DpF(radiusDp));
        if (strokeWidthDp > 0)
        {
            drawable.SetStroke(Math.Max(1, Dp(strokeWidthDp)), new Color(strokeColor));
        }
        return drawable;
    }

    private int Dp(float value)
    {
        return (int)Math.Round(value * Resources!.DisplayMetrics!.Density);
    }

    private float DpF(float value)
    {
        return value * Resources!.DisplayMetrics!.Density;
    }

    private async Task CheckNowAsync()
    {
        if (_checking) return;
        _checking = true;
        RunOnUiThread(() =>
        {
            if (_closed) return;
            _primary.Enabled = false;
            _primary.Alpha = 0.5f;
            _primary.Text = "检查中…";
            _status.Text = "正在检查更新…";
            _status.SetTextColor(new Color(_colorMuted));
            _notes.Text = "正在获取版本信息…";
            _latestVersion.Text = "—";
            _progress.Visibility = ViewStates.Gone;
            _progressText.Visibility = ViewStates.Gone;
        });

        var info = await UpdateService.FetchLatestAsync().ConfigureAwait(false);
        _checking = false;
        RunOnUiThread(() =>
        {
            if (_closed || IsFinishing || IsDestroyed) return;
            if (info == null)
            {
                _info = null;
                _latestVersion.Text = "—";
                _status.Text = "检查更新失败，请检查网络后重试";
                _status.SetTextColor(new Color(_colorError));
                _notes.Text = "暂时无法连接更新服务器，不影响继续使用应用。";
                _primary.Text = "重新检查";
                _primary.Enabled = true;
                _primary.Alpha = 1f;
                _secondary.Text = "返回";
                return;
            }

            _latestVersion.Text = "v" + info.VersionName;
            if (UpdateService.IsNewer(info))
            {
                RenderAvailable(info);
            }
            else
            {
                _info = null;
                _status.Text = "当前已是最新版本";
                _status.SetTextColor(new Color(_colorGood));
                _notes.Text = info.Notes.Count > 0 ? "• " + string.Join("\n• ", info.Notes) : "你正在使用最新版本。";
                _primary.Text = "重新检查";
                _primary.Enabled = true;
                _primary.Alpha = 1f;
                _secondary.Text = "返回";
            }
        });
    }

    private void RenderAvailable(AppUpdateInfo info)
    {
        _info = info;
        _latestVersion.Text = "v" + info.VersionName;
        var notes = info.Notes.Count > 0 ? info.Notes : new List<string> { "修复已知问题并改进使用体验。" };
        _notes.Text = "• " + string.Join("\n• ", notes);
        _status.Text = "发现新版本" + (info.SizeBytes > 0 ? " · " + FormatSize(info.SizeBytes) : "");
        _status.SetTextColor(new Color(_colorAccent));
        _primary.Text = _downloading ? "正在下载…" : "立即更新";
        _primary.Enabled = !_downloading;
        _primary.Alpha = _downloading ? 0.5f : 1f;
        _secondary.Text = _downloading ? "后台下载中…" : "稍后再说";
        _secondary.Enabled = !_downloading;
        _secondary.Alpha = _downloading ? 0.45f : 1f;
        _progress.Visibility = ViewStates.Gone;
        _progressText.Visibility = ViewStates.Gone;
    }

    private static string FormatSize(long bytes)
    {
        if (bytes <= 0) return string.Empty;
        double mb = bytes / 1024.0 / 1024.0;
        return mb >= 1 ? mb.ToString("0.0") + " MB" : Math.Ceiling(bytes / 1024.0) + " KB";
    }

    private void OnPrimaryClick()
    {
        if (_downloading) return;
        if (_downloadedReady && _downloadId >= 0)
        {
            InstallApk(_downloadId);
            return;
        }
        if (_info == null || !UpdateService.IsNewer(_info))
        {
            _info = null;
            _ = CheckNowAsync();
            return;
        }
        StartUpdate(_info);
    }

    private void OnSecondaryClick()
    {
        if (_downloading) return;
        if (_info != null && UpdateService.IsNewer(_info) && !_manual)
        {
            UpdateService.SkippedVersion = _info.VersionName;
        }
        Finish();
    }

    private void StartUpdate(AppUpdateInfo info)
    {
        try
        {
            if (Build.VERSION.SdkInt >= BuildVersionCodes.O)
            {
                var pm = PackageManager;
                if (pm != null && !pm.CanRequestPackageInstalls())
                {
                    Toast.MakeText(this, "请允许「星图」安装未知应用，返回后再点立即更新", ToastLength.Long)?.Show();
                    try
                    {
                        StartActivity(new Intent(Settings.ActionManageUnknownAppSources, Android.Net.Uri.Parse("package:" + PackageName)));
                    }
                    catch
                    {
                        try
                        {
                            StartActivity(new Intent(Settings.ActionSecuritySettings));
                        }
                        catch
                        {
                            // 个别 ROM 没有对应的设置页
                        }
                    }
                    return;
                }
            }

            var dm = (DownloadManager?)GetSystemService(DownloadService);
            if (dm == null)
            {
                ShowDownloadFailed("系统下载服务不可用，请稍后重试。");
                return;
            }

            var dir = GetExternalFilesDir(Android.OS.Environment.DirectoryDownloads) ?? CacheDir;
            var file = new Java.IO.File(dir, "chris-hopper-v" + info.VersionName + ".apk");
            try
            {
                if (file.Exists()) file.Delete();
            }
            catch
            {
                // 旧文件清理失败不影响新下载
            }

            var request = new DownloadManager.Request(Android.Net.Uri.Parse(info.ApkUrl));
            request.SetTitle("星图 v" + info.VersionName);
            request.SetDescription("正在下载应用更新");
            request.SetMimeType("application/vnd.android.package-archive");
            request.SetDestinationUri(Android.Net.Uri.FromFile(file));
            request.SetNotificationVisibility(DownloadVisibility.VisibleNotifyCompleted);
            request.SetAllowedOverMetered(true);
            request.SetAllowedOverRoaming(false);

            _downloadId = dm.Enqueue(request);
            _downloading = true;
            _installPending = false;
            _downloadedReady = false;

            _primary.Text = "正在下载…";
            _primary.Enabled = false;
            _primary.Alpha = 0.5f;
            _secondary.Text = "后台下载中…";
            _secondary.Enabled = false;
            _secondary.Alpha = 0.45f;
            _status.Text = "正在下载更新安装包…";
            _status.SetTextColor(new Color(_colorAccent));
            _progress.Visibility = ViewStates.Visible;
            _progress.Progress = 0;
            _progressText.Visibility = ViewStates.Visible;
            _progressText.Text = "0%";
            StartPolling();
        }
        catch (Exception ex)
        {
            _downloading = false;
            _downloadId = -1;
            ShowDownloadFailed("无法开始下载：" + ex.Message);
        }
    }

    private void StartPolling()
    {
        StopPolling();
        if (_closed) return;
        _pollTimer = new System.Threading.Timer(_ => PollDownload(), null, 450, 450);
    }

    private void StopPolling()
    {
        var timer = Interlocked.Exchange(ref _pollTimer, null);
        timer?.Dispose();
    }

    private void PollDownload()
    {
        if (_closed) return;
        var id = _downloadId;
        if (id < 0) return;
        var dm = (DownloadManager?)GetSystemService(DownloadService);
        if (dm == null) return;

        try
        {
            using var query = new DownloadManager.Query();
            query.SetFilterById(id);
            using var cursor = dm.InvokeQuery(query);
            if (cursor == null || !cursor.MoveToFirst()) return;

            var statusIndex = cursor.GetColumnIndex("status");
            var downloadedIndex = cursor.GetColumnIndex("current_bytes");
            var totalIndex = cursor.GetColumnIndex("total_bytes");
            if (statusIndex < 0) return;
            var status = cursor.GetInt(statusIndex);
            var downloaded = downloadedIndex >= 0 ? cursor.GetLong(downloadedIndex) : 0;
            var total = totalIndex >= 0 ? cursor.GetLong(totalIndex) : 0;

            if (status == StatusSuccessful)
            {
                StopPolling();
                RunOnUiThread(OnDownloadCompleted);
            }
            else if (status == StatusFailed)
            {
                StopPolling();
                RunOnUiThread(() =>
                {
                    _downloading = false;
                    ShowDownloadFailed("下载失败，请检查网络后重试。");
                });
            }
            else
            {
                var percent = total > 0 ? (int)Math.Min(100, downloaded * 100 / total) : 0;
                var progressText = total > 0
                    ? percent + "%  ·  " + FormatSize(downloaded) + " / " + FormatSize(total)
                    : FormatSize(downloaded);
                RunOnUiThread(() =>
                {
                    if (_closed) return;
                    _progress.Progress = percent;
                    _progressText.Text = progressText;
                });
            }
        }
        catch
        {
            // 查询失败时下一次定时器再试，不打断下载
        }
    }

    private void OnDownloadCompleted()
    {
        if (_closed) return;
        StopPolling();
        _downloading = false;
        _downloadedReady = true;
        _progress.Progress = 100;
        _progressText.Text = "100%";
        _status.Text = "下载完成，正在打开系统安装程序…";
        _status.SetTextColor(new Color(_colorGood));
        _primary.Text = "重新安装";
        _primary.Enabled = true;
        _primary.Alpha = 1f;
        _secondary.Text = "稍后安装";
        _secondary.Enabled = true;
        _secondary.Alpha = 1f;
        _installPending = true;
        if (_resumed)
        {
            _installPending = false;
            InstallApk(_downloadId);
        }
    }

    private void InstallApk(long id)
    {
        if (id < 0) return;
        try
        {
            var dm = (DownloadManager?)GetSystemService(DownloadService);
            var uri = dm?.GetUriForDownloadedFile(id);
            if (uri == null)
            {
                ShowInstallError("安装包尚未准备完成，请稍后再点「重新安装」。");
                return;
            }

            var intent = new Intent(Intent.ActionView);
            intent.SetDataAndType(uri, "application/vnd.android.package-archive");
            intent.AddFlags(ActivityFlags.GrantReadUriPermission | ActivityFlags.NewTask);
            StartActivity(intent);
        }
        catch (Exception ex)
        {
            ShowInstallError("打开系统安装程序失败：" + ex.Message);
        }
    }

    private void ShowDownloadFailed(string message)
    {
        StopPolling();
        _status.Text = message;
        _status.SetTextColor(new Color(_colorError));
        _primary.Text = "重试下载";
        _primary.Enabled = true;
        _primary.Alpha = 1f;
        _secondary.Text = "稍后再说";
        _secondary.Enabled = true;
        _secondary.Alpha = 1f;
        _progress.Visibility = ViewStates.Gone;
        _progressText.Visibility = ViewStates.Gone;
    }

    private void ShowInstallError(string message)
    {
        _status.Text = message;
        _status.SetTextColor(new Color(_colorError));
        Toast.MakeText(this, message, ToastLength.Long)?.Show();
    }
}
