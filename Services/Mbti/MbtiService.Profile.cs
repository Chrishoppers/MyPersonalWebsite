using Microsoft.EntityFrameworkCore;
using MyPersonalWebsite.Models;

namespace MyPersonalWebsite.Services.Mbti
{
    public partial class MbtiService
    {
        // ============================================================
        // 用户总览（/api/mbti/overview）
        // ============================================================

        public async Task<object> GetOverviewAsync(int? userId, string? sessionUsername, bool isAdmin)
        {
            var settings = await GetSettingsAsync();
            var now = MbtiClock.UtcNow;
            var publicPayload = new
            {
                success = true,
                loggedIn = userId.HasValue,
                isAdmin,
                localDemo = _localAuth.IsEnabled,
                serverNow = MbtiClock.ToIsoChina(now),
                settings = BuildPublicSettings(settings)
            };

            if (!userId.HasValue)
                return publicPayload;

            var uid = userId.Value;
            await WithdrawExpiredSessionsAsync(uid);
            var quota = await ComputeQuotaAsync(uid, isAdmin, settings, now);
            var unlock = await FindUnlockAsync(uid, isAdmin, settings, now);
            var active = await _db.MbtiSessions.AsNoTracking()
                .Where(s => s.UserId == uid && s.Status == "in_progress" && !s.IsVoided && s.UserDeletedAtUtc == null)
                .OrderByDescending(s => s.LastActivityAtUtc)
                .FirstOrDefaultAsync();

            var historyRaw = await _db.MbtiSessions.AsNoTracking()
                .Where(s => s.UserId == uid && (s.Status == "completed" || s.Status == "terminated") && !s.IsVoided && s.UserDeletedAtUtc == null)
                .OrderByDescending(s => s.LastActivityAtUtc)
                .Take(20)
                .ToListAsync();
            var latestCompleted = historyRaw.FirstOrDefault(s => s.Status == "completed");
            var latestTerminationRaw = historyRaw.FirstOrDefault(s => s.Status == "terminated");

            var titles = await _db.MbtiTitleAwards.AsNoTracking()
                .Where(t => t.UserId == uid && t.UserDeletedAtUtc == null)
                .OrderByDescending(t => t.AwardedAtUtc)
                .ToListAsync();
            var voidedIds = await _db.MbtiSessions.AsNoTracking().Where(s => s.UserId == uid && s.IsVoided).Select(s => s.Id).ToHashSetAsync();
            titles = titles.Where(t => t.Source == "admin" || t.SessionId == null || !voidedIds.Contains(t.SessionId.Value)).ToList();

            var sessionIds = titles.Where(t => t.SessionId != null).Select(t => t.SessionId!.Value).Distinct().ToList();
            var publicIds = await _db.MbtiSessions.AsNoTracking().Where(s => sessionIds.Contains(s.Id))
                .ToDictionaryAsync(s => s.Id, s => s.PublicId);

            var profile = await _db.MbtiProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == uid);
            var equipped = titles.FirstOrDefault(t => t.IsEquipped) ?? titles.FirstOrDefault(t => t.Id == profile?.EquippedTitleId);

            object? activeObj = null;
            if (active != null)
            {
                var planned = PlannedTotal(active);
                var answered = AnsweredCount(active);
                activeObj = new
                {
                    publicId = active.PublicId,
                    mode = active.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(active.Mode),
                    targetMinutes = active.TargetMinutes,
                    answered,
                    planned = Math.Max(planned, active.CoreTarget),
                    startedAt = MbtiClock.ToIsoChina(active.StartedAtUtc),
                    lastActivityAt = MbtiClock.ToIsoChina(active.LastActivityAtUtc),
                    remainingSec = active.Mode == MbtiCatalog.ModeAi
                        ? Math.Max(0, active.TargetMinutes * 60 - (int)Math.Max(0, (now - active.StartedAtUtc).TotalSeconds))
                        : (int?)null
                };
            }

            object? latestObj = null;
            if (latestCompleted != null)
            {
                var l = latestCompleted;
                latestObj = new
                {
                    publicId = l.PublicId,
                    mode = l.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(l.Mode),
                    mbtiType = l.MbtiType ?? "",
                    title = l.Title ?? "",
                    rarity = l.TitleRarity ?? "R",
                    validityScore = l.ValidityScore,
                    completedAt = MbtiClock.ToIsoChina(l.CompletedAtUtc)
                };
            }
            object? latestTerminationObj = null;
            if (latestTerminationRaw != null)
            {
                var t = latestTerminationRaw;
                latestTerminationObj = new
                {
                    publicId = t.PublicId,
                    mode = t.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(t.Mode),
                    title = t.TerminationTitle ?? "作答行为异常",
                    reason = t.TerminationReason ?? "",
                    code = t.TerminationCode,
                    occurredAt = MbtiClock.ToIsoChina(t.TerminatedAtUtc),
                    answered = t.CoreAnswered + t.FollowUpAnswered,
                    planned = Math.Max(1, t.CoreTarget + t.FollowUpTarget),
                    terminatedUrl = $"/Mbti/Terminated/{t.PublicId}"
                };
            }

            return new
            {
                success = true,
                loggedIn = true,
                isAdmin,
                localDemo = _localAuth.IsEnabled,
                username = string.IsNullOrWhiteSpace(sessionUsername) ? "探索者" : sessionUsername,
                serverNow = MbtiClock.ToIsoChina(now),
                settings = BuildPublicSettings(settings),
                quota = new
                {
                    limit = quota.Limit,
                    used = quota.Used,
                    remaining = quota.Remaining,
                    unlimited = quota.Unlimited,
                    isOverride = quota.IsOverride,
                    weekStart = MbtiClock.ToIsoChina(quota.WeekStartUtc),
                    weekEnd = MbtiClock.ToIsoChina(quota.WeekEndUtc),
                    nextResetAt = MbtiClock.ToIsoChina(quota.WeekEndUtc),
                    resetAt = quota.Row?.LastResetAtUtc == null ? null : MbtiClock.ToIsoChina(quota.Row.LastResetAtUtc),
                    note = quota.Row?.Note
                },
                activeSession = activeObj,
                unlock = new
                {
                    available = unlock.Available && settings.AiEnabled,
                    availableRaw = unlock.Available,
                    isAdminBypass = isAdmin || unlock.IsAdminBypass,
                    expiresAt = unlock.ExpiresAtUtc == null ? null : MbtiClock.ToIsoChina(unlock.ExpiresAtUtc),
                    sourceSessionPublicId = unlock.BaseSession?.PublicId,
                    sourceMode = unlock.BaseSession?.Mode,
                    reason = unlock.Reason
                },
                latestReport = latestObj,
                latestTermination = latestTerminationObj,
                history = historyRaw.Select(l => new
                {
                    publicId = l.PublicId,
                    status = l.Status,
                    isTerminated = l.Status == "terminated",
                    mode = l.Mode,
                    modeLabel = MbtiCatalog.ModeLabel(l.Mode),
                    mbtiType = l.MbtiType ?? "",
                    title = l.Title ?? "",
                    rarity = l.TitleRarity ?? "R",
                    validityScore = l.ValidityScore,
                    validityLabel = l.ValidityLabel ?? "",
                    engine = l.Engine,
                    completedAt = MbtiClock.ToIsoChina(l.CompletedAtUtc),
                    terminatedAt = MbtiClock.ToIsoChina(l.TerminatedAtUtc),
                    terminationTitle = l.TerminationTitle ?? "",
                    terminationReason = l.TerminationReason ?? "",
                    terminatedUrl = l.Status == "terminated" ? $"/Mbti/Terminated/{l.PublicId}" : null
                }),
                titles = titles.Select(t => new
                {
                    id = t.Id,
                    title = t.Title,
                    subtitle = t.Subtitle,
                    mbtiType = t.MbtiType,
                    rarity = t.Rarity,
                    rarityLabel = t.RarityLabel,
                    tagline = t.Tagline,
                    isEquipped = t.IsEquipped,
                    source = t.Source,
                    note = t.Note,
                    awardedAt = MbtiClock.ToIsoChina(t.AwardedAtUtc),
                    awardedAtLabel = MbtiClock.FormatChinaDate(t.AwardedAtUtc),
                    sessionPublicId = t.SessionId != null && publicIds.TryGetValue(t.SessionId.Value, out var pid) ? pid : null
                }),
                profile = new
                {
                    visibility = profile?.Visibility ?? settings.DefaultVisibility,
                    visibilityLabel = MbtiCatalog.VisibilityLabel(profile?.Visibility ?? settings.DefaultVisibility),
                    equippedTitleId = equipped?.Id,
                    hasTitle = titles.Count > 0
                }
            };
        }

        private static object BuildPublicSettings(MbtiSettings settings)
        {
            return new
            {
                weeklyLimit = settings.WeeklyLimit,
                standardEnabled = settings.StandardEnabled,
                fullEnabled = settings.FullEnabled,
                aiEnabled = settings.AiEnabled,
                followUpEnabled = settings.FollowUpEnabled,
                maxFollowUps = settings.MaxFollowUps,
                aiUnlockDays = settings.AiUnlockDays,
                publicWallEnabled = settings.PublicWallEnabled,
                homeBannerEnabled = settings.HomeBannerEnabled,
                defaultVisibility = settings.DefaultVisibility,
                allowTitleVisibility = settings.AllowTitleVisibility,
                privacyVersion = settings.PrivacyVersion,
                disclaimerVersion = settings.DisclaimerVersion,
                aiDurations = MbtiCatalog.AiDurations.Select(m =>
                {
                    var meta = MbtiCatalog.GetAiDurationMeta(m);
                    return new { minutes = m, label = meta.label, desc = meta.desc, questions = meta.coreMin, minEarlyFinish = meta.minEarlyFinish };
                }).ToList()
            };
        }

        // ============================================================
        // 头衔佩戴与可见范围
        // ============================================================

        public async Task<object> UpdateProfileAsync(int userId, string username, int? equippedTitleId, string? visibility)
        {
            try
            {
                var settings = await GetSettingsAsync();
                var now = MbtiClock.UtcNow;
                var profile = await _db.MbtiProfiles.FirstOrDefaultAsync(p => p.UserId == userId);
                var awards = await _db.MbtiTitleAwards.Where(t => t.UserId == userId && t.UserDeletedAtUtc == null).ToListAsync();

                MbtiTitleAward? chosen = null;
                if (equippedTitleId.HasValue)
                {
                    chosen = awards.FirstOrDefault(t => t.Id == equippedTitleId.Value);
                    if (chosen == null) return new { success = false, message = "该头衔不存在或不属于你" };
                    if (chosen.SessionId.HasValue)
                    {
                        var voided = await _db.MbtiSessions.AsNoTracking().AnyAsync(s => s.Id == chosen.SessionId.Value && s.IsVoided);
                        if (voided) return new { success = false, message = "该头衔关联的测评记录已被管理员撤回" };
                    }
                }

                var vis = (visibility ?? profile?.Visibility ?? settings.DefaultVisibility).Trim().ToLowerInvariant();
                if (vis != "public" && vis != "members" && vis != "private")
                    return new { success = false, message = "无效的可见范围" };
                if (!settings.AllowTitleVisibility && vis != "public")
                    return new { success = false, message = "管理员已暂时关闭头衔可见范围设置，当前仅支持所有人可见" };

                if (profile == null)
                {
                    profile = new MbtiProfile { UserId = userId, Username = username, CreatedAtUtc = now, Visibility = vis };
                    _db.MbtiProfiles.Add(profile);
                }
                profile.Username = string.IsNullOrWhiteSpace(username) ? profile.Username : username;
                profile.Visibility = vis;
                profile.UpdatedAtUtc = now;

                if (chosen != null)
                {
                    foreach (var a in awards) a.IsEquipped = a.Id == chosen.Id;
                    profile.EquippedTitleId = chosen.Id;
                }
                else if (profile.EquippedTitleId == null && awards.Count > 0)
                {
                    var fallback = awards.Where(a => a.IsEquipped).OrderByDescending(a => a.AwardedAtUtc).FirstOrDefault()
                                   ?? awards.OrderByDescending(a => a.AwardedAtUtc).FirstOrDefault();
                    if (fallback != null)
                    {
                        foreach (var a in awards) a.IsEquipped = a.Id == fallback.Id;
                        profile.EquippedTitleId = fallback.Id;
                    }
                }

                await _db.SaveChangesAsync();
                return new
                {
                    success = true,
                    message = "头衔与展示设置已保存",
                    visibility = vis,
                    visibilityLabel = MbtiCatalog.VisibilityLabel(vis),
                    equippedTitleId = profile.EquippedTitleId
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "更新头衔设置失败");
                return new { success = false, message = "保存失败，请稍后重试" };
            }
        }

        // ============================================================
        // 公开成员光谱（所有人可见；用户可设可见范围）
        // ============================================================

        public async Task<MbtiSpectrumResult> GetSpectrumAsync(int? viewerUserId, bool viewerIsAdmin, int? take = null)
        {
            var result = new MbtiSpectrumResult { LoggedIn = viewerUserId.HasValue, ViewerIsAdmin = viewerIsAdmin };
            var settings = await GetSettingsAsync();
            result.WallEnabled = settings.PublicWallEnabled;

            var voidedIds = await _db.MbtiSessions.AsNoTracking().Where(s => s.IsVoided).Select(s => s.Id).ToHashSetAsync();
            var completed = await _db.MbtiSessions.AsNoTracking()
                .Where(s => s.Status == "completed" && !s.IsVoided && s.UserDeletedAtUtc == null)
                .Select(s => new { s.UserId, s.Id, s.CompletedAtUtc })
                .ToListAsync();
            result.TotalAssessments = completed.Count;
            result.TotalExplorers = completed.Select(s => s.UserId).Distinct().Count();

            var allAwards = await _db.MbtiTitleAwards.AsNoTracking().ToListAsync();
            var validAwards = allAwards.Where(a => a.UserDeletedAtUtc == null && (a.Source == "admin" || !a.SessionId.HasValue || !voidedIds.Contains(a.SessionId.Value))).ToList();
            result.TotalTitles = validAwards.Count;

            var profiles = await _db.MbtiProfiles.AsNoTracking().ToListAsync();
            result.PublicProfiles = profiles.Count(p => p.Visibility == "public");

            if (viewerUserId.HasValue)
            {
                result.ViewerName = null;
                var vp = profiles.FirstOrDefault(p => p.UserId == viewerUserId.Value);
                if (vp != null)
                {
                    result.ViewerHasProfile = true;
                    result.ViewerVisibility = vp.Visibility;
                }
            }

            if (!settings.PublicWallEnabled) return result;

            var eligible = profiles.Where(p =>
                p.Visibility == "public" ||
                (viewerUserId.HasValue && p.Visibility == "members") ||
                (viewerUserId.HasValue && p.UserId == viewerUserId.Value)).ToList();

            Dictionary<int, string>? avatars = null;
            try
            {
                var users = await _dataSync.GetAllUsersAsync();
                avatars = users.Where(u => u.IsAvatarApproved && !string.IsNullOrWhiteSpace(u.AvatarUrl))
                    .GroupBy(u => u.Id).ToDictionary(g => g.Key, g => g.First().AvatarUrl!);
            }
            catch { /* 头像只是锦上添花，失败不影响光谱墙 */ }

            var cards = new List<MbtiSpectrumCard>();
            foreach (var p in eligible)
            {
                var award = validAwards.FirstOrDefault(a => a.Id == p.EquippedTitleId && a.UserId == p.UserId)
                            ?? validAwards.Where(a => a.UserId == p.UserId).OrderByDescending(a => a.IsEquipped).ThenByDescending(a => a.AwardedAtUtc).FirstOrDefault();
                if (award == null) continue;
                string? avatar = null;
                if (avatars != null) avatars.TryGetValue(p.UserId, out avatar);
                string? rarityLabel = award.RarityLabel;
                if (string.IsNullOrWhiteSpace(rarityLabel))
                {
                    try { rarityLabel = _bank.GetTypeProfile(award.MbtiType).RarityLabel; } catch { rarityLabel = $"{award.Rarity} · 独特星核"; }
                }
                var tagline = award.Tagline;
                if (string.IsNullOrWhiteSpace(tagline))
                {
                    try { tagline = _bank.GetTypeProfile(award.MbtiType).Tagline; } catch { }
                }
                cards.Add(new MbtiSpectrumCard
                {
                    UserId = p.UserId,
                    Username = string.IsNullOrWhiteSpace(p.Username) ? "探索者" : p.Username,
                    Title = award.Title,
                    Subtitle = award.Subtitle,
                    MbtiType = award.MbtiType,
                    Rarity = award.Rarity,
                    RarityLabel = string.IsNullOrWhiteSpace(rarityLabel) ? award.Rarity : rarityLabel,
                    Tagline = tagline ?? "",
                    Visibility = p.Visibility,
                    VisibilityLabel = MbtiCatalog.VisibilityLabel(p.Visibility),
                    Source = award.Source,
                    AvatarUrl = string.IsNullOrWhiteSpace(avatar) ? null : avatar,
                    AwardedAtUtc = award.AwardedAtUtc,
                    AwardedAtLabel = MbtiClock.FormatChinaDate(award.AwardedAtUtc),
                    IsSelf = viewerUserId.HasValue && p.UserId == viewerUserId.Value
                });
            }

            cards = cards.OrderByDescending(c => c.AwardedAtUtc).ToList();
            result.VisibleCount = cards.Count;
            result.Cards = take.HasValue && take.Value > 0 ? cards.Take(take.Value).ToList() : cards;
            return result;
        }

        // ============================================================
        // 报告页面数据
        // ============================================================

        public async Task<MbtiReportViewData> GetReportViewDataAsync(string publicId, int? viewerId, bool isAdmin)
        {
            var data = new MbtiReportViewData();
            var session = await _db.MbtiSessions.AsNoTracking().FirstOrDefaultAsync(s => s.PublicId == publicId);
            if (session == null) return data;
            data.Found = true;
            data.IsOwner = viewerId.HasValue && session.UserId == viewerId.Value;
            data.IsAdminViewer = isAdmin && !data.IsOwner;
            // 用户自行删除全部测评数据后，本人端永久不可再查看；管理员仍可查看完整审计记录。
            data.CanView = isAdmin || (data.IsOwner && session.UserDeletedAtUtc == null);
            data.Session = session;
            if (!data.CanView) return data;

            var settings = await GetSettingsAsync();
            var profile = await _db.MbtiProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == session.UserId);
            data.Visibility = profile?.Visibility ?? settings.DefaultVisibility;
            data.WallEnabled = settings.PublicWallEnabled;
            data.Titles = await _db.MbtiTitleAwards.AsNoTracking()
                .Where(t => t.UserId == session.UserId && (isAdmin || t.UserDeletedAtUtc == null))
                .OrderByDescending(t => t.AwardedAtUtc).ToListAsync();
            data.EquippedTitle = data.Titles.FirstOrDefault(t => t.IsEquipped)
                                 ?? data.Titles.FirstOrDefault(t => t.Id == profile?.EquippedTitleId);
            data.Report = MbtiJson.Deserialize<MbtiReport>(session.ResultJson);
            return data;
        }

        // ============================================================
        // 隐私权利：导出 / 删除我的测评数据
        // ============================================================

        public async Task<object> DeleteMyDataAsync(int userId)
        {
            try
            {
                var now = MbtiClock.UtcNow;
                var sessions = await _db.MbtiSessions.Where(s => s.UserId == userId).ToListAsync();
                var titles = await _db.MbtiTitleAwards.Where(t => t.UserId == userId).ToListAsync();
                var consents = await _db.MbtiConsents.Where(c => c.UserId == userId).ToListAsync();
                var profiles = await _db.MbtiProfiles.Where(p => p.UserId == userId).ToListAsync();

                // 用户端「删除」= 不可恢复地从用户视野中移除。会话、逐题答案、AI 日志与配额行不物理删除：
                // 管理员审计仍需可见，且本周已用次数不能因删除而重置。
                var newlyDeletedSessions = 0;
                foreach (var s in sessions.Where(s => s.UserDeletedAtUtc == null))
                {
                    s.UserDeletedAtUtc = now;
                    newlyDeletedSessions++;
                }
                var newlyDeletedTitles = 0;
                foreach (var t in titles.Where(t => t.UserDeletedAtUtc == null))
                {
                    t.UserDeletedAtUtc = now;
                    t.IsEquipped = false;
                    newlyDeletedTitles++;
                }
                _db.MbtiConsents.RemoveRange(consents);
                _db.MbtiProfiles.RemoveRange(profiles);
                await _db.SaveChangesAsync();

                return new
                {
                    success = true,
                    message = "你的全部人格测评数据已从你的账户中永久移除，无法恢复。本周已用次数不会重置；管理员仍会为安全审计保留记录。",
                    deletedSessions = sessions.Count,
                    deletedAnswers = 0,
                    deletedTitles = titles.Count
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "删除人格测评数据失败");
                return new { success = false, message = "删除失败，请稍后重试或联系管理员" };
            }
        }

        public async Task<object> ExportMyDataAsync(int userId)
        {
            var sessions = await _db.MbtiSessions.AsNoTracking().Where(s => s.UserId == userId && s.UserDeletedAtUtc == null).OrderByDescending(s => s.StartedAtUtc).ToListAsync();
            var ids = sessions.Select(s => s.Id).ToList();
            var answers = await _db.MbtiAnswers.AsNoTracking().Where(a => ids.Contains(a.SessionId)).OrderBy(a => a.SessionId).ThenBy(a => a.Sequence).ToListAsync();
            var logs = await _db.MbtiAiLogs.AsNoTracking().Where(l => ids.Contains(l.SessionId)).OrderBy(l => l.CreatedAtUtc).ToListAsync();
            var titles = await _db.MbtiTitleAwards.AsNoTracking().Where(t => t.UserId == userId && t.UserDeletedAtUtc == null).OrderByDescending(t => t.AwardedAtUtc).ToListAsync();
            var consents = await _db.MbtiConsents.AsNoTracking().Where(c => c.UserId == userId).OrderByDescending(c => c.AcceptedAtUtc).ToListAsync();
            var profile = await _db.MbtiProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId);
            var quota = await _db.MbtiUserQuotas.AsNoTracking().FirstOrDefaultAsync(q => q.UserId == userId);

            var sessionList = sessions.Select(s => new
            {
                publicId = s.PublicId,
                mode = s.Mode,
                modeLabel = MbtiCatalog.ModeLabel(s.Mode),
                status = s.Status,
                targetMinutes = s.TargetMinutes,
                userContext = MbtiUserContext.FromJson(s.UserContextJson)?.ToExportObject(),
                startedAt = MbtiClock.ToIsoChina(s.StartedAtUtc),
                completedAt = MbtiClock.ToIsoChina(s.CompletedAtUtc),
                terminatedAt = MbtiClock.ToIsoChina(s.TerminatedAtUtc),
                terminationCode = s.TerminationCode,
                terminationTitle = s.TerminationTitle,
                terminationReason = s.TerminationReason,
                validityScore = s.ValidityScore,
                validityLabel = s.ValidityLabel,
                engine = s.Engine,
                model = s.ModelName,
                promptTokens = s.PromptTokens,
                completionTokens = s.CompletionTokens,
                estimatedCost = s.EstimatedCost,
                countsTowardQuota = s.CountsTowardQuota,
                mbtiType = s.MbtiType,
                title = s.Title,
                report = MbtiJson.Deserialize<MbtiReport>(s.ResultJson),
                answers = answers.Where(a => a.SessionId == s.Id).Select(a => new
                {
                    sequence = a.Sequence,
                    prompt = a.Prompt,
                    option = a.OptionText,
                    value = a.Value,
                    dimension = a.Axis,
                    facet = a.Facet,
                    isAttention = a.IsAttention,
                    isFollowUp = a.IsFollowUp,
                    responseMs = a.ResponseMs,
                    clientMs = a.ClientMs,
                    weight = a.Weight,
                    flagged = a.Flagged,
                    flagReason = a.FlagReason,
                    answeredAt = MbtiClock.ToIsoChina(a.CreatedAtUtc)
                }).ToList(),
                aiLogs = logs.Where(l => l.SessionId == s.Id).Select(l => new
                {
                    step = l.Step,
                    provider = l.Provider,
                    model = l.Model,
                    promptTokens = l.PromptTokens,
                    completionTokens = l.CompletionTokens,
                    totalTokens = l.TotalTokens,
                    estimatedCost = l.EstimatedCost,
                    latencyMs = l.LatencyMs,
                    success = l.Success,
                    error = l.Error,
                    at = MbtiClock.ToIsoChina(l.CreatedAtUtc)
                }).ToList()
            }).ToList();

            return new
            {
                exportVersion = "1.0",
                exportedAt = MbtiClock.ToIsoChina(MbtiClock.UtcNow),
                note = "本文件包含你在「心象 EIDOLON · 人格星图」中的全部测评数据副本，供你行使查阅、复制与迁移权利。",
                profile = profile == null ? null : new
                {
                    username = profile.Username,
                    visibility = profile.Visibility,
                    visibilityLabel = MbtiCatalog.VisibilityLabel(profile.Visibility),
                    equippedTitleId = profile.EquippedTitleId,
                    updatedAt = MbtiClock.ToIsoChina(profile.UpdatedAtUtc)
                },
                quota = quota == null ? null : new
                {
                    weeklyLimitOverride = quota.WeeklyLimitOverride,
                    lastResetAt = MbtiClock.ToIsoChina(quota.LastResetAtUtc),
                    note = quota.Note,
                    updatedBy = quota.UpdatedBy,
                    updatedAt = MbtiClock.ToIsoChina(quota.UpdatedAtUtc)
                },
                titles = titles.Select(t => new
                {
                    title = t.Title,
                    subtitle = t.Subtitle,
                    mbtiType = t.MbtiType,
                    rarity = t.Rarity,
                    source = t.Source,
                    isEquipped = t.IsEquipped,
                    tagline = t.Tagline,
                    awardedAt = MbtiClock.ToIsoChina(t.AwardedAtUtc),
                    note = t.Note
                }).ToList(),
                consents = consents.Select(c => new
                {
                    version = c.Version,
                    scope = c.Scope,
                    accepted = c.Accepted,
                    acceptedAt = MbtiClock.ToIsoChina(c.AcceptedAtUtc),
                    sessionPublicId = c.SessionPublicId
                }).ToList(),
                sessions = sessionList
            };
        }
    }
}
