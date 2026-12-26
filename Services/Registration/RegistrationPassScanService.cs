using System;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.WebUtilities;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services
{
    /// <summary>
    /// 注册通行证上两种码各自的载荷。
    /// 二维码携带可公开访问的注册短链；Code 128 只携带一个不公开的验证令牌。
    /// 两者都不包含密码、邮箱或其他敏感资料。
    /// </summary>
    public static class RegistrationPassCodePayload
    {
        public const string BarcodePrefix = "PASSVERIFY:";
        private static readonly Regex TokenPattern =
            new(@"^[A-Za-z0-9_-]{8,64}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

        public static string Barcode(string token) => BarcodePrefix + token;

        public static bool TryGetTokenFromBarcode(string? rawValue, out string token)
        {
            token = string.Empty;
            if (string.IsNullOrWhiteSpace(rawValue)) return false;
            var value = rawValue.Trim();
            if (!value.StartsWith(BarcodePrefix, StringComparison.Ordinal)) return false;
            var candidate = value[BarcodePrefix.Length..];
            if (!TokenPattern.IsMatch(candidate)) return false;
            token = candidate;
            return true;
        }

        public static bool TryGetTokenFromQr(string? rawValue, out string token)
        {
            token = string.Empty;
            if (string.IsNullOrWhiteSpace(rawValue)) return false;
            var value = rawValue.Trim();

            // 兼容直接把令牌内容作为二维码载荷的情况；管理员页面生成的二维码始终是注册短链。
            if (TokenPattern.IsMatch(value))
            {
                token = value;
                return true;
            }

            string path;
            string query;
            if (Uri.TryCreate(value, UriKind.Absolute, out var uri))
            {
                if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return false;
                path = uri.AbsolutePath;
                query = uri.Query;
            }
            else
            {
                var queryIndex = value.IndexOf('?');
                path = queryIndex >= 0 ? value[..queryIndex] : value;
                query = queryIndex >= 0 ? value[queryIndex..] : string.Empty;
            }

            try
            {
                if (path.StartsWith("/r/", StringComparison.OrdinalIgnoreCase))
                {
                    token = Uri.UnescapeDataString(path[3..].Trim('/'));
                }
                else if (path.TrimEnd('/').Equals("/Auth/Register", StringComparison.OrdinalIgnoreCase))
                {
                    var values = QueryHelpers.ParseQuery(query);
                    token = values.TryGetValue("pass", out var candidate) ? candidate.ToString().Trim() : string.Empty;
                }
            }
            catch (UriFormatException)
            {
                token = string.Empty;
            }

            return TokenPattern.IsMatch(token);
        }
    }

    public sealed class RegistrationPassScanState
    {
        public string PassToken { get; init; } = string.Empty;
        public bool QrVerified { get; init; }
        public bool BarcodeVerified { get; init; }
        public bool Verified { get; init; }
    }

    public sealed class RegistrationPassScanResult
    {
        public bool Success { get; init; }
        public string Message { get; init; } = string.Empty;
        public string Factor { get; init; } = string.Empty;
        public string? PassToken { get; init; }
        public bool QrVerified { get; init; }
        public bool BarcodeVerified { get; init; }
        public bool Verified { get; init; }
    }

    /// <summary>
    /// 在同一个浏览器会话里完成“二维码 → 条形码”的连续两步验证。
    /// 只有两项证据属于同一张当前有效的通行证时，才发放十分钟有效的表单解锁凭证。
    /// 解锁凭证只存在服务端 Session 中，不能靠伪造前端字段获得。
    /// </summary>
    public sealed class RegistrationPassScanService
    {
        private const string PendingTokenKey = "RegistrationPassScan.PendingToken";
        private static readonly TimeSpan GrantLifetime = TimeSpan.FromMinutes(10);
        private readonly RegistrationPassService _passes;

        public RegistrationPassScanService(RegistrationPassService passes)
        {
            _passes = passes;
        }

        public RegistrationPassScanState GetState(ISession session, string? passToken)
        {
            var token = (passToken ?? string.Empty).Trim();
            if (token.Length == 0) return new RegistrationPassScanState();

            var qr = session.GetString(QrKey(token)) == "1";
            var barcode = session.GetString(BarcodeKey(token)) == "1";
            var verified = HasGrant(session, token);
            if (qr && barcode && !verified)
            {
                // 解锁凭证已过期：让前端也回到未验证状态，重新连续扫描两码即可。
                return new RegistrationPassScanState { PassToken = token };
            }

            return new RegistrationPassScanState
            {
                PassToken = token,
                QrVerified = qr,
                BarcodeVerified = barcode,
                Verified = verified
            };
        }

        public async Task<RegistrationPassScanResult> VerifyAsync(
            ISession session, string? expectedToken, string? factor, string? rawValue)
        {
            factor = (factor ?? string.Empty).Trim().ToLowerInvariant();
            var expected = (expectedToken ?? string.Empty).Trim();

            string token;
            if (factor == "qr")
            {
                if (!RegistrationPassCodePayload.TryGetTokenFromQr(rawValue, out token))
                    return Failed(factor, "未识别到有效的通行证二维码，请重新对准二维码扫描。");
            }
            else if (factor == "barcode")
            {
                if (!RegistrationPassCodePayload.TryGetTokenFromBarcode(rawValue, out token))
                    return Failed(factor, "未识别到有效的通行证条形码，请重新对准 Code 128 条形码扫描。");
            }
            else
            {
                return Failed(factor, "不支持的验证方式，请刷新页面后重试。");
            }

            if (expected.Length > 0 && !string.Equals(expected, token, StringComparison.Ordinal))
            {
                return Failed(factor, factor == "qr"
                    ? "这张二维码不属于当前注册页的通行证，请使用管理员提供的专属二维码。"
                    : "这张条形码不属于已扫描的二维码，请核对是否来自同一张通行证。");
            }

            var pass = await _passes.GetByTokenAsync(token);
            var invalid = RegistrationPassService.GetInvalidMessage(pass);
            if (invalid != null) return Failed(factor, invalid);

            if (factor == "qr")
            {
                session.SetString(QrKey(token), "1");
                session.SetString(PendingTokenKey, token);
            }
            else
            {
                var pending = expected.Length > 0 ? expected : session.GetString(PendingTokenKey);
                if (string.IsNullOrEmpty(pending))
                    return Failed(factor, "请先扫描二维码，再扫描条形码。");
                if (!string.Equals(pending, token, StringComparison.Ordinal))
                    return Failed(factor, "条形码与二维码不属于同一张通行证，请重新核对后再扫。");
                if (session.GetString(QrKey(token)) != "1")
                    return Failed(factor, "请先扫描二维码，再扫描条形码。");

                session.SetString(BarcodeKey(token), "1");
            }

            var qrVerified = session.GetString(QrKey(token)) == "1";
            var barcodeVerified = session.GetString(BarcodeKey(token)) == "1";
            var verified = qrVerified && barcodeVerified;
            if (verified)
            {
                session.SetString(GrantKey(token), NowSeconds().ToString(CultureInfo.InvariantCulture));
                session.Remove(PendingTokenKey);
            }

            return new RegistrationPassScanResult
            {
                Success = true,
                Factor = factor,
                PassToken = token,
                QrVerified = qrVerified,
                BarcodeVerified = barcodeVerified,
                Verified = verified,
                Message = verified
                    ? "双重码验证通过，注册表单已解锁。"
                    : "二维码验证通过，请继续扫描同一张通行证上的 Code 128 条形码。"
            };
        }

        public bool HasGrant(ISession session, string? passToken)
        {
            var token = (passToken ?? string.Empty).Trim();
            if (token.Length == 0) return false;
            if (session.GetString(QrKey(token)) != "1" || session.GetString(BarcodeKey(token)) != "1") return false;
            var raw = session.GetString(GrantKey(token));
            if (!long.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var issued)) return false;
            var age = NowSeconds() - issued;
            return age >= 0 && age <= (long)GrantLifetime.TotalSeconds;
        }

        public void Clear(ISession session, string? passToken)
        {
            var token = (passToken ?? string.Empty).Trim();
            if (token.Length == 0) return;
            session.Remove(QrKey(token));
            session.Remove(BarcodeKey(token));
            session.Remove(GrantKey(token));
            if (session.GetString(PendingTokenKey) == token) session.Remove(PendingTokenKey);
        }

        private static RegistrationPassScanResult Failed(string factor, string message) =>
            new() { Success = false, Factor = factor, Message = message };

        private static long NowSeconds() => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        private static string QrKey(string token) => "RegistrationPassScan.Qr." + token;
        private static string BarcodeKey(string token) => "RegistrationPassScan.Barcode." + token;
        private static string GrantKey(string token) => "RegistrationPassScan.Grant." + token;
    }
}
