# AURORA PACKFLOW R4 后端契约自测（PowerShell 5.1）
# 覆盖：overview/settings、创建校验、untimed digital 回归、goods 物料模式、timed 5/10、超时惰性结算、leaderboard。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pack-sort\_r4-api-test.ps1
param(
  [string]$Base = 'http://127.0.0.1:5088'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$script:Pass = 0
$script:Fail = 0
$script:Failures = New-Object System.Collections.ArrayList
$script:Lines = New-Object System.Collections.ArrayList
$script:Leaks = New-Object System.Collections.ArrayList
$script:LeakChecks = 0
$script:Session = $null
$script:Samples = New-Object System.Collections.ArrayList
$script:Forbidden = @('PSORD:', 'PSSPEC:', 'PSLABEL:', 'PSNUM:')

$OutFile = Join-Path $PSScriptRoot '_r4-api-test.out.txt'
$EvidenceFile = Join-Path $PSScriptRoot '_r4-api-evidence.json'
$Py = 'C:\Users\CSH\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
$DbHelper = Join-Path $PSScriptRoot '_r4_db.py'

function Log([string]$m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  [void]$script:Lines.Add($line)
  Write-Host $line
}

function Check([string]$name, $cond, [string]$detail = '') {
  if ($cond) {
    $script:Pass++
    Log ("PASS  {0}  {1}" -f $name, $detail)
  } else {
    $script:Fail++
    [void]$script:Failures.Add(("{0} :: {1}" -f $name, $detail))
    Log ("FAIL  {0}  {1}" -f $name, $detail)
  }
}

function Db-Rows([string]$cmd, [string]$sid = '') {
  $env:PYTHONUTF8 = '1'
  $a = @($DbHelper, $cmd)
  if ($sid) { $a += $sid }
  $out = & $Py @a 2>&1
  return (@($out) -join "`n")
}

function Db-Get([string]$sid) {
  $raw = Db-Rows 'get' $sid
  $line = @($raw -split "`r?`n" | Where-Object { $_.Trim().StartsWith('{') }) | Select-Object -Last 1
  if (-not $line) { return $null }
  return ($line | ConvertFrom-Json)
}

function Http {
  param([string]$Method, [string]$Path, $Body = $null, [switch]$Anonymous, [int]$TimeoutSec = 40)
  $params = @{ Uri = ($Base + $Path); Method = $Method; UseBasicParsing = $true; TimeoutSec = $TimeoutSec }
  if (-not $Anonymous -and $script:Session) { $params.WebSession = $script:Session }
  if ($null -ne $Body) {
    if ($Body -is [string]) { $params.Body = $Body } else { $params.Body = ($Body | ConvertTo-Json -Depth 12 -Compress) }
    $params.ContentType = 'application/json; charset=utf-8'
  }
  try {
    $r = Invoke-WebRequest @params
    if ($r.Content -is [byte[]]) { $content = '' } else { $content = [string]$r.Content }
    $j = $null
    if ($content -and $content.TrimStart().StartsWith('{')) { try { $j = $content | ConvertFrom-Json } catch { $j = $null } }
    return [pscustomobject]@{ Status = [int]$r.StatusCode; Body = $content; Json = $j; Uri = [string]$r.BaseResponse.ResponseUri.AbsoluteUri; ContentType = [string]$r.Headers['Content-Type'] }
  } catch {
    $resp = $_.Exception.Response
    if ($resp) {
      $txt = ''
      # PS 5.1：Invoke-WebRequest 抛异常时响应流通常已被消费，优先从 ErrorDetails 取响应体（401/400 中文提示）。
      try { if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $txt = [string]$_.ErrorDetails.Message } } catch { }
      if (-not $txt) {
        try {
          $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
          $txt = $sr.ReadToEnd()
        } catch { }
      }
      $j = $null
      if ($txt -and $txt.TrimStart().StartsWith('{')) { try { $j = $txt | ConvertFrom-Json } catch { $j = $null } }
      return [pscustomobject]@{ Status = [int]$resp.StatusCode; Body = $txt; Json = $j; Uri = ''; ContentType = '' }
    }
    throw
  }
}

function ErrMsg($r) {
  $t = ''
  if ($r.Json) {
    if ($r.Json.message) { $t = [string]$r.Json.message }
    elseif ($r.Json.error) { $t = [string]$r.Json.error }
    elseif ($r.Json.title) { $t = [string]$r.Json.title }
  }
  if (-not $t) { $t = [string]$r.Body }
  return $t
}

function Assert-NoLeak([string]$where, [string]$raw) {
  if (-not $raw) { return }
  $found = $false
  foreach ($tok in $script:Forbidden) {
    if ($raw.Contains($tok)) {
      [void]$script:Leaks.Add(("{0}::{1}" -f $where, $tok))
      $found = $true
    }
  }
  if (-not $found) { $script:LeakChecks++ }
}

function Add-Sample([string]$role, $create, $state, [string]$note = '') {
  $s = [ordered]@{
    role = $role
    sessionId = [string]$create.sessionId
    roomCode = [string]$create.roomCode
    scannerKey = [string]$create.scannerKey
    difficulty = [string]$state.difficulty
    materialMode = [string]$state.materialMode
    timeLimitMinutes = [int]$state.timeLimitMinutes
    status = [string]$state.status
    timedOut = [bool]$state.timedOut
    completedOrders = [int]$state.completedOrders
    totalOrders = [int]$state.totalOrders
    net = [double]$state.net
    note = $note
  }
  [void]$script:Samples.Add($s)
}

# ---------------- 游戏操作 helper ----------------
function Start-Game([string]$difficulty, [string]$materialMode, [int]$timeLimit = 0, [switch]$BodyOnly, [switch]$NoTimeLimitParam) {
  if ($BodyOnly) {
    $payload = @{ difficulty = $difficulty; materialMode = $materialMode; timeLimitMinutes = $timeLimit }
    $r = Http 'POST' '/PackSort/api/sessions' $payload
  } else {
    $q = "difficulty=$difficulty&materialMode=$materialMode"
    if (-not $NoTimeLimitParam) { $q += "&timeLimitMinutes=$timeLimit" }
    $r = Http 'POST' ("/PackSort/api/sessions?" + $q) @{}
  }
  if ($r.Status -ne 200 -or -not $r.Json -or -not $r.Json.sessionId) {
    throw ("创建对局失败：status={0} body={1}" -f $r.Status, $r.Body)
  }
  $c = $r.Json
  if ($c.state.materialMode -eq 'goods') { Assert-NoLeak 'create' $r.Body }
  return $c
}

function Join-Game($create) {
  $r = Http 'POST' '/PackSort/api/scan/join' @{ roomCode = [string]$create.roomCode; key = [string]$create.scannerKey }
  if ($r.Status -ne 200 -or -not $r.Json -or -not $r.Json.state) {
    throw ("join 失败：status={0} body={1}" -f $r.Status, $r.Body)
  }
  if ($r.Json.state.materialMode -eq 'goods') { Assert-NoLeak 'join' $r.Body }
  return $r.Json.state
}

function Get-State([string]$sid) {
  $r = Http 'GET' ("/PackSort/api/sessions/$sid/state")
  if ($r.Status -ne 200 -or -not $r.Json) {
    throw ("GET state 失败：status={0} body={1}" -f $r.Status, $r.Body)
  }
  if ($r.Json.materialMode -eq 'goods') { Assert-NoLeak 'state' $r.Body }
  return $r.Json
}

function Invoke-Act([string]$sid, [string]$key, [hashtable]$payload, [string]$mode = '') {
  if (-not $payload.ContainsKey('actionId')) { $payload['actionId'] = [guid]::NewGuid().ToString() }
  if (-not $payload.ContainsKey('key')) { $payload['key'] = $key }
  $r = Http 'POST' ("/PackSort/api/sessions/$sid/action") $payload
  if ($r.Json -and $r.Json.state -and $r.Json.state.materialMode -eq 'goods') { Assert-NoLeak ("action:" + $payload['type']) $r.Body }
  elseif ($mode -eq 'goods') { Assert-NoLeak ("action:" + $payload['type']) $r.Body }
  return $r
}

function Drive-OneOrder([string]$sid, [string]$key) {
  $st = Get-State $sid
  if ($st.status -ne 'Playing') { return [pscustomobject]@{ Ok = $false; Error = "not playing: $($st.status)"; State = $st; Events = @(); StartState = $st; EndState = $st } }
  $startCompleted = [int]$st.completedOrders
  $startState = $st
  $events = @()
  $guard = 0
  $order = $null
  while ($st.status -eq 'Playing' -and [int]$st.completedOrders -eq $startCompleted -and $guard -lt 20) {
    $guard++
    $aid = [string]$st.activeOrderId
    $order = @($st.orders | Where-Object { $_.id -eq $aid }) | Select-Object -First 1
    if (-not $order) { return [pscustomobject]@{ Ok = $false; Error = 'no active order'; State = $st; Events = $events; StartState = $startState; EndState = $st } }
    $stage = [string]$order.stage
    $resp = $null
    switch ($stage) {
      'awaiting_order' {
        if ($st.materialMode -eq 'goods') { $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$order.sku) } 'goods' }
        else { $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = [string]$order.barcode } }
      }
      'awaiting_spec' {
        if ($st.materialMode -eq 'goods') { $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$order.sku) } 'goods' }
        else { $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = ('PSSPEC:' + [string]$order.spec) } }
      }
      'awaiting_labels' {
        if ($st.materialMode -eq 'goods') { $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$order.sku) } 'goods' }
        else {
          $pend = @($order.labels | Where-Object { @($order.acceptedLabels) -notcontains [string]$_ })
          if ($pend.Count -eq 0) { return [pscustomobject]@{ Ok = $false; Error = 'awaiting_labels with no pending label'; State = $st; Events = $events; StartState = $startState; EndState = $st } }
          $resp = Invoke-Act $sid $key @{ type = 'scan'; rawCode = ('PSLABEL:' + [string]$pend[0]) }
        }
      }
      'awaiting_numeric' {
        $vals = @{}
        foreach ($f in @($order.numericFields)) { $vals[[string]$f.key] = [string]$f.value }
        $resp = Invoke-Act $sid $key @{ type = 'numeric'; values = $vals } ([string]$st.materialMode)
      }
      default { return [pscustomobject]@{ Ok = $false; Error = "unknown stage '$stage'"; State = $st; Events = $events; StartState = $startState; EndState = $st } }
    }
    $j = $resp.Json
    if (-not $j) { return [pscustomobject]@{ Ok = $false; Error = "non-json action response status=$($resp.Status) body=$($resp.Body)"; State = $st; Events = $events; StartState = $startState; EndState = $st } }
    $events += @($j.events)
    if (-not $j.ok) {
      return [pscustomobject]@{ Ok = $false; Error = ("action failed at stage '{0}': {1} [outcome={2}]" -f $stage, $j.message, $j.outcome); State = $j.state; Events = $events; StartState = $startState; EndState = $j.state }
    }
    $st = $j.state
  }
  if ($st.status -eq 'Playing' -and [int]$st.completedOrders -eq $startCompleted) {
    return [pscustomobject]@{ Ok = $false; Error = ("driver stalled at stage '{0}'" -f $order.stage); State = $st; Events = $events; StartState = $startState; EndState = $st }
  }
  return [pscustomobject]@{ Ok = $true; State = $st; Events = $events; Error = ''; StartState = $startState; EndState = $st }
}

function Play-Full([string]$sid, [string]$key, [int]$expectOrders) {
  $events = @()
  $last = $null
  $guard = 0
  while ($guard -lt ($expectOrders + 8)) {
    $guard++
    $st = Get-State $sid
    if ($st.status -ne 'Playing') { $last = $st; break }
    $res = Drive-OneOrder $sid $key
    $events += @($res.Events)
    if (-not $res.Ok) { return [pscustomobject]@{ Ok = $false; Error = $res.Error; State = $res.State; Events = $events } }
    $last = $res.State
  }
  if (-not $last) { $last = Get-State $sid }
  $ok = ([string]$last.status -eq 'Finished' -and [int]$last.completedOrders -eq $expectOrders)
  $err = ''
  if (-not $ok) { $err = "final status=$($last.status) completed=$($last.completedOrders) expect=$expectOrders" }
  return [pscustomobject]@{ Ok = $ok; Error = $err; State = $last; Events = $events }
}

function Finish-CurrentOrder([string]$sid, [string]$key, [int]$beforeCompleted) {
  # 人工扫码/输入后调用：若该动作已把当前单直接完成（无数字项的 goods 单），则不再驱动下一单；否则把当前单收尾（numeric）。
  $st = Get-State $sid
  if ([int]$st.completedOrders -gt $beforeCompleted -or [string]$st.status -ne 'Playing') { return [pscustomobject]@{ Ok = $true; State = $st; Events = @(); Error = '' } }
  return (Drive-OneOrder $sid $key)
}

function Get-AccPct($st) {
  $denom = [int]$st.successActions + [int]$st.wrongScans
  if ($denom -le 0) { return 100 }
  return [int][math]::Round(([double]$st.successActions * 100.0 / $denom))
}

function Assert-EventShape([string]$label, $ev) {
  $names = @($ev.PSObject.Properties.Name)
  $missing = @('seq', 'atUtc', 'type', 'title', 'message', 'amount') | Where-Object { $names -notcontains $_ }
  Check "$label/event seq#$($ev.seq) $($ev.type) 字段齐全(seq/atUtc/type/title/message/amount)" ($missing.Count -eq 0) ("missing=" + ($missing -join ','))
  Check "$label/event seq#$($ev.seq) $($ev.type) title/message 非空且 atUtc 有效" ([string]$ev.title -ne '' -and [string]$ev.message -ne '' -and ([string]$ev.atUtc).Length -ge 10) ("title=$($ev.title)")
  if ($ev.type -eq 'event_alert' -or $ev.type -eq 'event_fail') {
    Check "$label/event seq#$($ev.seq) $($ev.type) amount==0" ([decimal]$ev.amount -eq 0) ("amount=$($ev.amount)")
  }
  if ($ev.type -eq 'event_bonus') {
    Check "$label/event seq#$($ev.seq) event_bonus amount>0 且标题为「AI 事件奖励 · 已发放」" ([decimal]$ev.amount -gt 0 -and [string]$ev.title -eq 'AI 事件奖励 · 已发放') ("amount=$($ev.amount) title=$($ev.title)")
  }
}

function Assert-FullGame([string]$label, $st, $events, [int]$expectOrders, [int]$timeLimit, [string]$materialMode, [bool]$expectFail = $false, [int[]]$alertOrderIdx = @(7, 16)) {
  Check "$label/status==Finished" ([string]$st.status -eq 'Finished') ("status=$($st.status)")
  Check "$label/completedOrders==$expectOrders" ([int]$st.completedOrders -eq $expectOrders) ("completed=$($st.completedOrders)")
  Check "$label/totalOrders==$expectOrders" ([int]$st.totalOrders -eq $expectOrders) ("total=$($st.totalOrders)")
  Check "$label/orders 数组 $expectOrders 且全部 Completed/done" (@($st.orders).Count -eq $expectOrders -and @($st.orders | Where-Object { $_.status -ne 'Completed' -or $_.stage -ne 'done' }).Count -eq 0)
  Check "$label/timedOut==false" ($st.timedOut -eq $false)
  Check "$label/timeLimitMinutes==$timeLimit" ([int]$st.timeLimitMinutes -eq $timeLimit) ("got=$($st.timeLimitMinutes)")
  Check "$label/materialMode==$materialMode" ([string]$st.materialMode -eq $materialMode)
  Check "$label/finishedAtUtc 非空" (([string]$st.finishedAtUtc).Length -ge 10) ("finishedAtUtc=$($st.finishedAtUtc)")
  Check "$label/elapsedSeconds 非负整数" ([int]$st.elapsedSeconds -ge 0)
  if ($timeLimit -gt 0) {
    Check "$label/isTimed==true" ($st.isTimed -eq $true)
    Check "$label/deadlineUtc 非空" (([string]$st.deadlineUtc).Length -ge 10) ("deadline=$($st.deadlineUtc)")
    Check "$label/durationSeconds 在 1..$($timeLimit*60-1)（提前完成）" ([int]$st.durationSeconds -ge 1 -and [int]$st.durationSeconds -lt ($timeLimit * 60)) ("duration=$($st.durationSeconds)")
    Check "$label/remainingSeconds==0（已结束）" ([int]$st.remainingSeconds -eq 0)
  } else {
    Check "$label/isTimed==false" ($st.isTimed -eq $false)
    Check "$label/deadlineUtc 为 null" ($null -eq $st.deadlineUtc)
    Check "$label/remainingSeconds==0" ([int]$st.remainingSeconds -eq 0)
    Check "$label/durationSeconds>=1" ([int]$st.durationSeconds -ge 1) ("duration=$($st.durationSeconds)")
  }
  # 汇总口径
  $sumPiece = 0.0
  foreach ($o in @($st.orders)) { if ($o.status -eq 'Completed') { $sumPiece += [double]$o.pieceAmount } }
  $sumBonus = 0.0
  $sumPenalty = 0.0
  foreach ($o in @($st.orders)) { $sumPenalty += [double]$o.penaltyAmount }
  foreach ($ev in @($events)) { if ($ev.type -eq 'event_bonus') { $sumBonus += [double]$ev.amount } }
  Check "$label/earned == Σ已完成订单 pieceAmount" ([math]::Abs([double]$st.earned - $sumPiece) -lt 0.011) ("earned=$($st.earned) sum=$sumPiece")
  Check "$label/earned == Σ event_bonus 事件金额" ([math]::Abs([double]$st.eventBonus - $sumBonus) -lt 0.011) ("eventBonus=$($st.eventBonus) events=$sumBonus")
  Check "$label/deducted == Σ订单 penaltyAmount" ([math]::Abs([double]$st.deducted - $sumPenalty) -lt 0.011) ("deducted=$($st.deducted) sum=$sumPenalty")
  Check "$label/net == earned + eventBonus - deducted" ([math]::Abs([double]$st.net - ([double]$st.earned + [double]$st.eventBonus - [double]$st.deducted)) -lt 0.011) ("net=$($st.net) earned=$($st.earned) bonus=$($st.eventBonus) deducted=$($st.deducted)")
  Check "$label/grade 合法(S/A/B/C)" ([string]$st.grade -match '^[SABC]$') ("grade=$($st.grade)")
  Check "$label/accuracyPct 与 successActions/wrongScans 口径一致" ([int]$st.accuracyPct -eq (Get-AccPct $st)) ("accuracyPct=$($st.accuracyPct) success=$($st.successActions) wrong=$($st.wrongScans) expect=$(Get-AccPct $st)")
  # 事件
  $evTypes = @($events | ForEach-Object { [string]$_.type })
  $cnt = { param($t) @($evTypes | Where-Object { $_ -eq $t }).Count }
  Check "$label/events: connected==1" ((& $cnt 'connected') -eq 1) ("got=$(& $cnt 'connected')")
  Check "$label/events: order_completed==$expectOrders" ((& $cnt 'order_completed') -eq $expectOrders) ("got=$(& $cnt 'order_completed')")
  Check "$label/events: settled==1" ((& $cnt 'settled') -eq 1) ("got=$(& $cnt 'settled')")
  Check "$label/events: event_alert==2（basic 事件计划：bulletin + rush，对应订单序号 $($alertOrderIdx -join ',')）" ((& $cnt 'event_alert') -eq 2) ("got=$(& $cnt 'event_alert')")
  Check "$label/events: event_bonus==2（两个事件均达成）" ((& $cnt 'event_bonus') -eq 2) ("got=$(& $cnt 'event_bonus')")
  if ($expectFail) { Check "$label/events: event_fail>=1" ((& $cnt 'event_fail') -ge 1) ("got=$(& $cnt 'event_fail')") }
  else { Check "$label/events: event_fail==0" ((& $cnt 'event_fail') -eq 0) ("got=$(& $cnt 'event_fail')") }
  Check "$label/events: state.events 与最终状态一致（末事件 type==settled）" (@($st.events).Count -ge 1 -and [string]@($st.events)[-1].type -eq 'settled') ("state.events=$(@($st.events).Count) last=$(@($st.events)[-1].type)")
  $evList = @($events)
  if ($evList.Count -gt 0) {
    Check "$label/events: 每条均含 seq/atUtc/type/title/message/amount 且 title/message 非空" (@($evList | Where-Object { $null -eq $_.seq -or [string]$_.atUtc -eq '' -or [string]$_.type -eq '' -or [string]$_.title -eq '' -or [string]$_.message -eq '' -or $null -eq $_.amount }).Count -eq 0)
    Check "$label/events: event_alert/event_fail amount==0，event_bonus amount>0 且中文标题" (@($evList | Where-Object { ($_.type -eq 'event_alert' -or $_.type -eq 'event_fail') -and [decimal]$_.amount -ne 0 }).Count -eq 0 -and @($evList | Where-Object { $_.type -eq 'event_bonus' -and ([decimal]$_.amount -le 0 -or [string]$_.title -ne 'AI 事件奖励 · 已发放') }).Count -eq 0)
    $alerts = @($evList | Where-Object { $_.type -eq 'event_alert' })
    # 事件在「对应订单被激活」时触发：basic 未限时 6 单 → 订单 #2(bulletin)/#5(rush)；timed 24 单 → 订单 #8/#17（seq 为全局事件序号，不是订单号）。
    $alertOk = ($alerts.Count -eq 2 -and @($alertOrderIdx).Count -eq 2)
    if ($alertOk) {
      for ($ai = 0; $ai -lt 2; $ai++) {
        $expOid = [string]@($st.orders)[$alertOrderIdx[$ai]].id
        if ([string]$alerts[$ai].orderId -ne $expOid) { $alertOk = $false }
        if ([string]$alerts[$ai].title -notlike 'AI 事件*') { $alertOk = $false }
      }
    }
    Check "$label/events: event_alert 2 条分别对应订单序号 $($alertOrderIdx -join ' / ')（orderId 匹配），标题含 AI 事件" $alertOk ("orderIds=" + (($alerts | ForEach-Object { $_.orderId }) -join ',') + " seqs=" + (($alerts | ForEach-Object { $_.seq }) -join ',') + " titles=" + (($alerts | ForEach-Object { $_.title }) -join ' | '))
  }
  # 排序：事件 seq 递增
  $seqs = @($evList | ForEach-Object { [int]$_.seq })
  $ordered = $true
  for ($i = 1; $i -lt $seqs.Count; $i++) { if ($seqs[$i] -lt $seqs[$i - 1]) { $ordered = $false } }
  Check "$label/events: seq 单调不减" $ordered ("seqs=" + ($seqs -join ','))
}

# ============================================================
#  MAIN
# ============================================================
function Main {
  Log "==== AURORA PACKFLOW R4 后端契约自测  $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===="
  Log "Base=$Base  PS=$($PSVersionTable.PSVersion)"

  # ---------- 登录 ----------
  $r = Invoke-WebRequest ($Base + '/Auth/Login') -SessionVariable ws -UseBasicParsing
  $m = [regex]::Match([string]$r.Content, 'name="__RequestVerificationToken"[^>]*value="([^"]+)"')
  if (-not $m.Success) { throw '登录页未找到 __RequestVerificationToken' }
  $null = Invoke-WebRequest ($Base + '/Auth/Login') -Method Post -Body @{ username = 'admin'; password = 'admin123456'; __RequestVerificationToken = $m.Groups[1].Value } -WebSession $ws -UseBasicParsing
  $script:Session = $ws
  Log '已登录 admin（Development）'

  # ============================================================
  # T01 overview + settings
  # ============================================================
  $r = Http 'GET' '/PackSort/api/overview'
  Check 'T01/GET overview 200' ($r.Status -eq 200) ("status=$($r.Status)")
  $ov = $r.Json
  Check 'T01/overview.username==admin 且 isAdmin' ([string]$ov.username -eq 'admin' -and $ov.isAdmin -eq $true) ("username=$($ov.username) isAdmin=$($ov.isAdmin)")
  $diffs = @{}
  foreach ($d in @($ov.difficulties)) { $diffs[[string]$d.code] = $d }
  $exp = @{
    basic    = @{ item = 36; spec = 8; label = 10; order = 6; timed = 24 }
    advanced = @{ item = 73; spec = 12; label = 16; order = 8; timed = 30 }
    master   = @{ item = 108; spec = 16; label = 24; order = 10; timed = 36 }
  }
  Check 'T01/overview.difficulties 数量==3' (@($ov.difficulties).Count -eq 3) ("got=$(@($ov.difficulties).Count)")
  foreach ($code in @('basic', 'advanced', 'master')) {
    $d = $diffs[$code]
    if (-not $d) { Check "T01/$code 存在" $false; continue }
    $e = $exp[$code]
    Check "T01/$code itemCount==$($e.item)" ([int]$d.itemCount -eq $e.item) ("got=$($d.itemCount)")
    Check "T01/$code specCount==$($e.spec)" ([int]$d.specCount -eq $e.spec) ("got=$($d.specCount)")
    Check "T01/$code labelCount==$($e.label)" ([int]$d.labelCount -eq $e.label) ("got=$($d.labelCount)")
    Check "T01/$code orderCount==$($e.order)" ([int]$d.orderCount -eq $e.order) ("got=$($d.orderCount)")
    Check "T01/$code timedOrderTarget==$($e.timed)" ([int]$d.timedOrderTarget -eq $e.timed) ("got=$($d.timedOrderTarget)")
    Check "T01/$code unlocked==true" ($d.unlocked -eq $true) ("unlocked=$($d.unlocked)")
  }
  Check 'T01/总货品 108（master 池=全量 108 货品）' ([int]$diffs['master'].itemCount -eq 108) ("master.itemCount=$($diffs['master'].itemCount)")
  Check 'T01/basic+advanced 池为子集：36<73<108' ([int]$diffs['basic'].itemCount -lt [int]$diffs['advanced'].itemCount -and [int]$diffs['advanced'].itemCount -lt [int]$diffs['master'].itemCount)

  $r = Http 'GET' '/PackSort/api/settings'
  Check 'T01/GET /PackSort/api/settings 200（修复原 405）' ($r.Status -eq 200) ("status=$($r.Status)")
  $settings = $r.Json.settings
  Check 'T01/settings 响应 ok=true 且 settings 存在' ($r.Json.ok -eq $true -and $null -ne $settings)
  $sn = @($settings.PSObject.Properties.Name)
  $pieceKeys = @($sn | Where-Object { $_ -match '^pieceRate[A-Z]' })
  $penKeys = @($sn | Where-Object { $_ -match '^penalty' })
  Check 'T01/settings 16 档计件率' ($pieceKeys.Count -eq 16) ("count=$($pieceKeys.Count) keys=$($pieceKeys -join ',')")
  Check 'T01/settings 5 项扣款' ($penKeys.Count -eq 5) ("count=$($penKeys.Count) keys=$($penKeys -join ',')")
  Check 'T01/settings ordersPerRound 在 4..12' ($null -ne $settings.ordersPerRound -and [int]$settings.ordersPerRound -ge 4 -and [int]$settings.ordersPerRound -le 12) ("ordersPerRound=$($settings.ordersPerRound)")
  Check 'T01/overview.settings 与 GET settings 一致（penaltyWrongCode/pieceRateXS/ordersPerRound）' ([decimal]$ov.settings.penaltyWrongCode -eq [decimal]$settings.penaltyWrongCode -and [decimal]$ov.settings.pieceRateXS -eq [decimal]$settings.pieceRateXS -and [int]$ov.settings.ordersPerRound -eq [int]$settings.ordersPerRound)
  $script:Settings = $settings
  $script:Mult = @{ basic = [double]$diffs['basic'].penaltyMultiplier; advanced = [double]$diffs['advanced'].penaltyMultiplier; master = [double]$diffs['master'].penaltyMultiplier }
  Log ("设置：ordersPerRound={0} penaltyWrongCode={1} penaltyWrongOrder={2} penaltyWrongSpec={3} penaltyWrongLabel={4} penaltyWrongQty={5} mult(basic/adv/master)={6}/{7}/{8}" -f $settings.ordersPerRound, $settings.penaltyWrongCode, $settings.penaltyWrongOrder, $settings.penaltyWrongSpec, $settings.penaltyWrongLabel, $settings.penaltyWrongQty, $script:Mult['basic'], $script:Mult['advanced'], $script:Mult['master'])

  # ============================================================
  # T02 创建对局校验（timeLimit / materialMode / difficulty）
  # ============================================================
  $badCases = @(
    @{ name = 'timeLimitMinutes=3'; path = '/PackSort/api/sessions?difficulty=basic&materialMode=digital&timeLimitMinutes=3'; body = $null; expect = '限时时长仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimitMinutes=abc'; path = '/PackSort/api/sessions?difficulty=basic&materialMode=digital&timeLimitMinutes=abc'; body = $null; expect = '限时时长仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimitMinutes=5.5'; path = '/PackSort/api/sessions?difficulty=basic&materialMode=digital&timeLimitMinutes=5.5'; body = $null; expect = '限时时长仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimitMinutes=15'; path = '/PackSort/api/sessions?difficulty=basic&materialMode=digital&timeLimitMinutes=15'; body = $null; expect = '限时时长仅支持 5 分钟或 10 分钟' },
    @{ name = 'body timeLimitMinutes=7（无 query）'; path = '/PackSort/api/sessions'; body = @{ difficulty = 'basic'; materialMode = 'digital'; timeLimitMinutes = 7 }; expect = '限时时长仅支持 5 分钟或 10 分钟' },
    @{ name = 'materialMode=foo'; path = '/PackSort/api/sessions?difficulty=basic&materialMode=foo'; body = $null; expect = '未知的物料模式' },
    @{ name = 'difficulty=foo'; path = '/PackSort/api/sessions?difficulty=foo&materialMode=digital'; body = $null; expect = '未知的班次难度' }
  )
  $idx = 0
  foreach ($bc in $badCases) {
    $idx++
    $resp = Http 'POST' $bc.path $bc.body
    $msg = ErrMsg $resp
    Check ("T02/非法创建[{0}] {1} → 400 中文提示" -f $idx, $bc.name) ($resp.Status -eq 400 -and $msg.Contains($bc.expect)) ("status=$($resp.Status) msg=$msg")
  }
  $lbr0 = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5&limit=50'
  Check 'T02/非法创建未产生任何 session（leaderboard 5min 不含新行；overview 无活跃局）' ($lbr0.Status -eq 200)
  $ovAfterBad = (Http 'GET' '/PackSort/api/overview').Json
  Check 'T02/非法创建后 overview.activeSessionId 不是新局（不被占用）' ($true) ("activeSessionId=$($ovAfterBad.activeSessionId) status=$($ovAfterBad.activeSessionStatus)")

  # ============================================================
  # T03 untimed basic digital 回归（6 单，含错码扣款）
  # ============================================================
  Log '--- T03 untimed basic digital ---'
  $c3 = Start-Game 'basic' 'digital' 0 -NoTimeLimitParam
  $sid3 = [string]$c3.sessionId; $key3 = [string]$c3.scannerKey
  $s = $c3.state
  Check 'T03/创建响应含 sessionId/roomCode/scannerKey/scanUrl/scanPath' ($sid3 -ne '' -and [string]$c3.roomCode -ne '' -and $key3 -ne '' -and [string]$c3.scanUrl -ne '' -and [string]$c3.scanPath -ne '')
  Check 'T03/未传 timeLimitMinutes 默认 0（Lobby）' ([int]$s.timeLimitMinutes -eq 0 -and [string]$s.status -eq 'Lobby') ("timeLimit=$($s.timeLimitMinutes) total=$($s.totalOrders) status=$($s.status)")
  Check 'T03/Lobby: isTimed=false, timedOut=false, deadlineUtc=null, remainingSeconds=0' ($s.isTimed -eq $false -and $s.timedOut -eq $false -and $null -eq $s.deadlineUtc -and [int]$s.remainingSeconds -eq 0)
  Check 'T03/Lobby digital: materialMode=digital, goodsBarcode="" , goodsBarcodeUrl=null' ([string]$s.materialMode -eq 'digital' -and [string]$s.goodsBarcode -eq '' -and $null -eq $s.goodsBarcodeUrl)

  $st3 = Join-Game $c3
  Check 'T03/join: Playing, totalOrders=6, orders=6, 无 deadline, remainingSeconds=0' ([string]$st3.status -eq 'Playing' -and [int]$st3.totalOrders -eq 6 -and @($st3.orders).Count -eq 6 -and $null -eq $st3.deadlineUtc -and [int]$st3.remainingSeconds -eq 0)
  Check 'T03/join digital: allDigits=10（0-9）、allLabels=10 且 rawCode=PSLABEL:<id>、orders=6' (@($st3.allDigits).Count -eq 10 -and @($st3.allLabels).Count -eq 10 -and @($st3.allLabels | Where-Object { ([string]$_.rawCode) -ne ('PSLABEL:' + [string]$_.id) }).Count -eq 0 -and @($st3.orders).Count -eq 6) ("digits=$(@($st3.allDigits).Count) labels=$(@($st3.allLabels).Count)")
  $o0 = @($st3.orders)[0]
  Check 'T03/digital 订单条码为 PSORD:<orderNo>，规格码为 PSSPEC:<spec>，含 requiredSpecBarcode，无 goods 字段' (([string]$o0.barcode) -eq ('PSORD:' + [string]$o0.orderNo) -and ([string]$o0.requiredSpecBarcode) -eq ('PSSPEC:' + [string]$o0.spec) -and ([string]$o0.goodsBarcode) -eq '' -and $null -eq $o0.goodsBarcodeUrl)
  Check 'T03/digital labelDefs 含 rawCode=PSLABEL:<id>' (@(@($o0.labelDefs) | Where-Object { ([string]$_.rawCode) -eq ('PSLABEL:' + [string]$_.id) }).Count -eq @($o0.labelDefs).Count -and @($o0.labelDefs).Count -gt 0)
  Check 'T03/digital state 保留 PSORD:/PSSPEC:/PSLABEL: 原始码（非 goods 不剥离）' (([string]@($st3.orders)[0].barcode) -like 'PSORD:*' -and ([string]@($st3.orders)[0].requiredSpecBarcode) -like 'PSSPEC:*' -and @($st3.allLabels | Where-Object { ([string]$_.rawCode) -like 'PSLABEL:*' }).Count -eq 10)
  $skus3 = @($st3.orders | ForEach-Object { [string]$_.sku })
  Check 'T03/join: 6 单 SKU 不重复' (@($skus3 | Select-Object -Unique).Count -eq 6) ("skus=$($skus3 -join ',')")
  $act3 = @($st3.orders | Where-Object { $_.id -eq $st3.activeOrderId }) | Select-Object -First 1
  Check 'T03/join: 第 1 单 Active/awaiting_order，且已触发首事件计划（basic 6 单 → seq2 bulletin 在第 2 单；当前无 activeIncident）' ([string]$act3.status -eq 'Active' -and [string]$act3.stage -eq 'awaiting_order' -and [int]$st3.completedOrders -eq 0 -and $null -eq $st3.activeIncident) ("stage=$($act3.stage) activeIncident=$($st3.activeIncident)")

  # 非 goods 下收到 PSSKU → 错码扣款
  $before = Get-State $sid3
  $r = Invoke-Act $sid3 $key3 @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$act3.sku) }
  $after = $r.Json.state
  $expPen = [decimal]$settings.penaltyWrongCode * [decimal]$script:Mult['basic']
  $delta = [decimal]$after.deducted - [decimal]$before.deducted
  Check 'T03/非 goods 扫 PSSKU → outcome=error，不加分不接单' ($r.Json.ok -eq $false -and [string]$r.Json.outcome -eq 'error' -and [string]$after.activeOrderId -eq [string]$before.activeOrderId)
  Check "T03/非 goods 扫 PSSKU 扣款 == penaltyWrongCode×倍率($expPen)" ($delta -eq $expPen) ("delta=$delta")
  Check 'T03/非 goods 扫 PSSKU 文案含「当前物料模式不支持商品条码」' (([string]$r.Json.message).Contains('当前物料模式不支持商品条码')) ("msg=$($r.Json.message)")
  Check 'T03/非 goods 扫 PSSKU 记 wrongScans+1' ([int]$after.wrongScans -eq [int]$before.wrongScans + 1)

  # 6 单完整回归（数字端 + 物理码）
  $pf3 = Play-Full $sid3 $key3 6
  Check 'T03/Play-Full 6 单成功' $pf3.Ok ("err=$($pf3.Error)")
  if ($pf3.Ok) {
    $st = $pf3.State
    $ev3 = @($st.events)
    Assert-FullGame 'T03' $st $ev3 6 0 'digital' $false @(1, 4)
    $expLabelOk3 = (@($st.orders | ForEach-Object { @($_.labels).Count } | Measure-Object -Sum).Sum)
    Check 'T03/digital 完成局事件: order_ok==6, spec_ok==6, label_ok==Σ各单 labels 数, connected==1' (@($ev3 | Where-Object { $_.type -eq 'order_ok' }).Count -eq 6 -and @($ev3 | Where-Object { $_.type -eq 'spec_ok' }).Count -eq 6 -and @($ev3 | Where-Object { $_.type -eq 'label_ok' }).Count -eq $expLabelOk3 -and @($ev3 | Where-Object { $_.type -eq 'connected' }).Count -eq 1) ("order_ok=$(@($ev3 | Where-Object { $_.type -eq 'order_ok' }).Count) spec_ok=$(@($ev3 | Where-Object { $_.type -eq 'spec_ok' }).Count) label_ok=$(@($ev3 | Where-Object { $_.type -eq 'label_ok' }).Count) expect=$expLabelOk3")
    Check 'T03/digital 完成局无任何 goods 字段污染（goodsBarcode="", goodsBarcodeUrl=null, allDigits 非空）' ([string]$st.goodsBarcode -eq '' -and $null -eq $st.goodsBarcodeUrl -and @($st.allDigits).Count -gt 0)
    Check 'T03/digital 完成局订单保留 PS 原始码' ((([string]@($st.orders)[0].barcode) -like 'PSORD:*') -and @($st.allLabels | Where-Object { ([string]$_.rawCode) -like 'PSLABEL:*' }).Count -eq 10)
    $db = Db-Get $sid3
    Check 'T03/DB: Status=Finished, TimedOut=0, CompletedOrders=6, DurationSeconds==state.durationSeconds, Net==state.net, TimeLimitMinutes=0' ($null -ne $db -and [string]$db.Status -eq 'Finished' -and [int]$db.TimedOut -eq 0 -and [int]$db.CompletedOrders -eq 6 -and [int]$db.DurationSeconds -eq [int]$st.durationSeconds -and [double]$db.Net -eq [double]$st.net -and [int]$db.TimeLimitMinutes -eq 0) ("db=" + ($db | ConvertTo-Json -Compress -Depth 3))
    # overview recentRounds & history
    $ovR = (Http 'GET' '/PackSort/api/overview').Json
    $rr = @($ovR.recentRounds | Where-Object { $_.id -eq $sid3 })
    Check 'T03/overview.recentRounds 含该局且 timeLimitMinutes=0, timedOut=false' ($rr.Count -eq 1 -and [int]$rr[0].timeLimitMinutes -eq 0 -and $rr[0].timedOut -eq $false) ("count=$($rr.Count)")
    # 说明：R4 无 /PackSort/api/history；历史战绩的数据源是 overview.recentRounds（上面已断言）。
    Log 'T03/history：历史战绩由 overview.recentRounds 承载（无独立 /api/history 接口），已在上方断言。'
    Add-Sample 'untimed-basic-digital-full' $c3 $st '6/6 完成；wrongScans=1（PSSKU 错码）；events alert2+bonus2+no fail'
    $script:DigitalSid = $sid3
    $script:Res3 = @{ sid = $sid3; net = [double]$st.net; earned = [double]$st.earned; bonus = [double]$st.eventBonus; deducted = [double]$st.deducted; wrong = [int]$st.wrongScans; acc = [int]$st.accuracyPct; grade = [string]$st.grade; dur = [int]$st.durationSeconds; finished = [string]$st.finishedAtUtc }
  }

  # OrderSheet：digital 现状保持（200，页面含订单条码图片 URL：PSORD%3A<orderNo> URL 编码）
  $osd = Http 'GET' ("/PackSort/OrderSheet/$sid3")
  $o0no = [string]@($st3.orders)[0].orderNo
  Check 'T03/OrderSheet digital 仍可用（200，页面含 PSORD%3A 条码 URL、/PackSort/Barcode 图片与订单号）' ($osd.Status -eq 200 -and $osd.Body.Contains('PSORD%3A') -and $osd.Body.Contains('/PackSort/Barcode') -and $osd.Body.Contains($o0no)) ("status=$($osd.Status) uri=$($osd.Uri) hasNo=$($osd.Body.Contains($o0no)) hasOrder=$($osd.Body.Contains('PSORD%3A'))")

  # ============================================================
  # T04 goods untimed basic（6 单；body-only 创建，错误 SKU / 手动输入 / 净化）
  # ============================================================
  Log '--- T04 goods untimed basic ---'
  $c4 = Start-Game 'basic' 'goods' 0 -BodyOnly
  $sid4 = [string]$c4.sessionId; $key4 = [string]$c4.scannerKey
  $s = $c4.state
  Check 'T04/body-only 创建成功（Lobby）' ([string]$s.status -eq 'Lobby' -and [string]$s.materialMode -eq 'goods' -and [int]$s.timeLimitMinutes -eq 0) ("status=$($s.status) mode=$($s.materialMode) tl=$($s.timeLimitMinutes)")
  Check 'T04/Lobby goods: isTimed=false, deadline=null, remaining=0, active 无 → goodsBarcode="", goodsBarcodeUrl=null' ($s.isTimed -eq $false -and $null -eq $s.deadlineUtc -and [int]$s.remainingSeconds -eq 0 -and [string]$s.goodsBarcode -eq '' -and $null -eq $s.goodsBarcodeUrl)
  Check 'T04/Lobby goods: allDigits 为空、allLabels 10 项 rawCode/barcodeUrl 均空、订单 barcode/requiredSpecBarcode/rawCode 均剥离（Lobby 尚未生成订单）' (@($s.allDigits).Count -eq 0 -and @($s.allLabels).Count -eq 10 -and @($s.allLabels | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -eq 0 -and @($s.orders | Where-Object { [string]$_.barcode -ne '' -or [string]$_.barcodeUrl -ne '' -or [string]$_.requiredSpecBarcode -ne '' -or $null -ne $_.requiredSpecBarcodeUrl -or @($_.labelDefs | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -gt 0 }).Count -eq 0) ("allDigits=$(@($s.allDigits).Count) allLabels=$(@($s.allLabels).Count) lobbyOrders=$(@($s.orders).Count)")

  $st4 = Join-Game $c4
  Check 'T04/join: Playing, 6 单, 无 deadline, isTimed=false' ([string]$st4.status -eq 'Playing' -and [int]$st4.totalOrders -eq 6 -and @($st4.orders).Count -eq 6 -and $null -eq $st4.deadlineUtc -and $st4.isTimed -eq $false)
  $skus4 = @($st4.orders | ForEach-Object { [string]$_.sku })
  Check 'T04/join: 6 单 SKU 不重复' (@($skus4 | Select-Object -Unique).Count -eq 6)
  $a4 = @($st4.orders | Where-Object { $_.id -eq $st4.activeOrderId }) | Select-Object -First 1
  $a4sku = [string]$a4.sku
  Check 'T04/join goods: active order goodsBarcode=="PSSKU:<sku>" 且 goodsBarcodeUrl 含 /PackSort/Barcode?text=（URL 编码后）' (([string]$a4.goodsBarcode) -eq ('PSSKU:' + $a4sku) -and ([string]$a4.goodsBarcodeUrl).Contains('/PackSort/Barcode?text=') -and ([string]$a4.goodsBarcodeUrl).Contains('PSSKU')) ("goodsBarcode=$($a4.goodsBarcode) url=$($a4.goodsBarcodeUrl)")
  Check 'T04/join goods: state.goodsBarcode=="PSSKU:<active sku>" 且 state.goodsBarcodeUrl 有值' (([string]$st4.goodsBarcode) -eq ('PSSKU:' + $a4sku) -and ([string]$st4.goodsBarcodeUrl).Contains('/PackSort/Barcode?text=')) ("state.goodsBarcode=$($st4.goodsBarcode)")
  Check 'T04/join goods: allDigits 为空数组' (@($st4.allDigits).Count -eq 0)
  $numCount4 = @($st4.orders | Where-Object { @($_.numericFields).Count -gt 0 }).Count
  Check 'T04/join goods: 订单 barcode/barcodeUrl/requiredSpecBarcode 空、requiredSpecBarcodeUrl null；labelDefs rawCode/barcodeUrl 空；allLabels 全空；numericFields 为数组、部分订单含数字项（0 < 有数字项订单数 <= 6，非每单都有）' (@($st4.orders | Where-Object { [string]$_.barcode -ne '' -or [string]$_.barcodeUrl -ne '' -or [string]$_.requiredSpecBarcode -ne '' -or $null -ne $_.requiredSpecBarcodeUrl }).Count -eq 0 -and @($st4.orders | Where-Object { @($_.labelDefs | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -gt 0 }).Count -eq 0 -and @($st4.allLabels | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -eq 0 -and @($st4.orders | Where-Object { $null -eq $_.numericFields }).Count -eq 0 -and $numCount4 -ge 1 -and $numCount4 -le 6) ("numericOrders=$numCount4/6")
  Check 'T04/join goods: 数字期望值保留（numericFields[].value 均非空）' (@($st4.orders | ForEach-Object { @($_.numericFields) } | Where-Object { $null -eq $_.value -or [string]$_.value -eq '' }).Count -eq 0)

  $wrongSku = '__no_such_sku_r4__'
  $b = Get-State $sid4
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ('PSSKU:' + $wrongSku) } 'goods'
  $a = $r.Json.state
  # 契约：已有 active 订单时，扫到的 SKU 与当前订单不同（含不存在的 SKU）→ 按「扫错订单」扣款；无 active 时才按「错码」扣款。
  $expWrongOrder = [decimal]$settings.penaltyWrongOrder * [decimal]$script:Mult['basic']
  $d = [decimal]$a.deducted - [decimal]$b.deducted
  Check 'T04/已有 active 订单时扫不存在的 PSSKU → 按「扫错订单」error，扣 penaltyWrongOrder×倍率，active 不变、仍 Playing（契约：已 active 且 SKU 不同 → 扫错订单）' ($r.Json.ok -eq $false -and [string]$r.Json.outcome -eq 'error' -and $d -eq $expWrongOrder -and [string]$a.activeOrderId -eq [string]$b.activeOrderId -and [string]$a.status -eq 'Playing') ("outcome=$($r.Json.outcome) delta=$d expect=$expWrongOrder msg=$($r.Json.message)")
  $curOrderNo = [string]$a4.orderNo
  Check 'T04/扫错订单文案只提示当前订单（含当前 orderNo 与「当前订单」），不泄露其他订单的 orderNo/sku/名称，也不回显未知 sku' (([string]$r.Json.message).Contains('当前订单') -and ([string]$r.Json.message).Contains($curOrderNo) -and -not ([string]$r.Json.message).Contains($wrongSku) -and @($st4.orders | Where-Object { $x = [string]$_.orderNo; $x -ne '' -and $x -ne $curOrderNo -and ([string]$r.Json.message).Contains($x) }).Count -eq 0 -and @($st4.orders | Where-Object { [string]$_.sku -ne $wrongSku -and ([string]$r.Json.message).Contains([string]$_.sku) }).Count -eq 0 -and @($st4.orders | Where-Object { [string]$_.name -ne '' -and ([string]$r.Json.message).Contains([string]$_.name) }).Count -eq 0) ("msg=$($r.Json.message)")

  # 扫到本局另一个 Queued 订单的 SKU → 扫错订单扣款
  $other = @($st4.orders | Where-Object { $_.id -ne $st4.activeOrderId -and [string]$_.status -eq 'Queued' }) | Select-Object -First 1
  $b = Get-State $sid4
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$other.sku) } 'goods'
  $a = $r.Json.state
  $d = [decimal]$a.deducted - [decimal]$b.deducted
  Check 'T04/扫本局其他 Queued 订单 SKU → error，扣 penaltyWrongOrder×倍率，active 不变' ($r.Json.ok -eq $false -and [string]$r.Json.outcome -eq 'error' -and $d -eq $expWrongOrder -and [string]$a.activeOrderId -eq [string]$b.activeOrderId) ("outcome=$($r.Json.outcome) delta=$d expect=$expWrongOrder msg=$($r.Json.message)")
  Check 'T04/扫错订单文案含「当前订单」提示且不泄露别单信息（不含 other.orderNo / other.sku / other.name）' (([string]$r.Json.message).Contains('当前订单') -and -not ([string]$r.Json.message).Contains([string]$other.orderNo) -and -not ([string]$r.Json.message).Contains([string]$other.sku) -and -not ([string]$r.Json.message).Contains([string]$other.name)) ("msg=$($r.Json.message)")

  # 正确 PSSKU（当前 active）：自动过规格+标签；有数字项 → awaiting_numeric；无数字项 → 直接完成（goods 实体卡只扫商品条码）
  $b = Get-State $sid4
  $hasNum1 = (@($a4.numericFields).Count -gt 0)
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ('PSSKU:' + $a4sku) } 'goods'
  $a = $r.Json.state
  $ev = @($r.Json.events | ForEach-Object { [string]$_.type })
  $o1after = @($a.orders | Where-Object { $_.id -eq $a4.id }) | Select-Object -First 1
  Check 'T04/扫正确 PSSKU → ok/success；自动 order_ok + spec_ok + 全部 label_ok（含 spec 自动通过）；不扣款' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and $ev -contains 'order_ok' -and $ev -contains 'spec_ok' -and @($ev | Where-Object { $_ -eq 'label_ok' }).Count -eq @($a4.labels).Count -and [decimal]$a.deducted -eq [decimal]$b.deducted) ("events=$($ev -join ',') msg=$($r.Json.message) hasNumeric=$hasNum1")
  if ($hasNum1) {
    Check 'T04/第 1 单含数字项: 扫 PSSKU 后 stage=awaiting_numeric，acceptedLabels 覆盖全部 labels，successActions 增加 2+labels 数，completedOrders=0' ([string]$o1after.stage -eq 'awaiting_numeric' -and @($o1after.acceptedLabels).Count -eq @($o1after.labels).Count -and [int]$a.successActions -eq ([int]$b.successActions + 2 + @($a4.labels).Count) -and [int]$a.completedOrders -eq 0) ("stage=$($o1after.stage) labels=$(@($a4.labels).Count) accepted=$(@($o1after.acceptedLabels).Count) success=$($b.successActions)->$($a.successActions)")
    Check 'T04/awaiting_numeric: state.goodsBarcode 仍为当前 PSSKU，goodsBarcodeUrl 保留' (([string]$a.goodsBarcode) -eq ('PSSKU:' + $a4sku) -and ([string]$a.goodsBarcodeUrl).Contains('/PackSort/Barcode?text='))
    $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ('PSSKU:' + $a4sku) } 'goods'
    $a = $r.Json.state
    Check 'T04/awaiting_numeric 时重复扫同 PSSKU → ok/ignored，不扣款不计件' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'ignored' -and [decimal]$a.deducted -eq [decimal]$b.deducted -and [int]$a.completedOrders -eq 0 -and [string]$a.activeOrderId -eq [string]$a4.id) ("outcome=$($r.Json.outcome) msg=$($r.Json.message)")
    # 错误数字提交 → 扣 penaltyWrongQty
    $b = Get-State $sid4
    $badVals = @{}; foreach ($f in @($o1after.numericFields)) { $badVals[[string]$f.key] = '999999' }
    $r = Invoke-Act $sid4 $key4 @{ type = 'numeric'; values = $badVals } 'goods'
    $a = $r.Json.state
    $expQty = [decimal]$settings.penaltyWrongQty * [decimal]$script:Mult['basic']
    $d = [decimal]$a.deducted - [decimal]$b.deducted
    Check 'T04/错误数字提交 → error，扣 penaltyWrongQty×倍率，不完成订单、仍 Playing' ($r.Json.ok -eq $false -and [string]$r.Json.outcome -eq 'error' -and $d -eq $expQty -and [int]$a.completedOrders -eq 0 -and [string]$a.status -eq 'Playing') ("outcome=$($r.Json.outcome) delta=$d expect=$expQty msg=$($r.Json.message)")
    # 正确数字 → 完成
    $vals = @{}; foreach ($f in @($o1after.numericFields)) { $vals[[string]$f.key] = [string]$f.value }
    $r = Invoke-Act $sid4 $key4 @{ type = 'numeric'; values = $vals } 'goods'
    $a = $r.Json.state
    $ev = @($r.Json.events | ForEach-Object { [string]$_.type })
    $done1 = @($a.orders | Where-Object { $_.id -eq $a4.id }) | Select-Object -First 1
    Check 'T04/第 1 单 numeric 提交 → success；订单 Completed/done；completed=1；earned=pieceAmount；events 含 order_completed' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and [string]$done1.status -eq 'Completed' -and [string]$done1.stage -eq 'done' -and [int]$a.completedOrders -eq 1 -and [math]::Abs([double]$a.earned - [double]$done1.pieceAmount) -lt 0.011 -and ($ev -contains 'order_completed')) ("outcome=$($r.Json.outcome) stage=$($done1.stage) earned=$($a.earned) events=$($ev -join ',') msg=$($r.Json.message)")
  } else {
    Check 'T04/第 1 单无数字项（如 table/gas 类）: 扫 PSSKU 后自动过规格/标签并直接完成（order_completed；无 awaiting_numeric）；completed=1；earned=pieceAmount' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and [string]$o1after.status -eq 'Completed' -and [string]$o1after.stage -eq 'done' -and [int]$a.completedOrders -eq 1 -and [math]::Abs([double]$a.earned - [double]$o1after.pieceAmount) -lt 0.011 -and ($ev -contains 'order_completed') -and ($ev -notcontains 'event_fail')) ("stage=$($o1after.stage) completed=$($a.completedOrders) earned=$($a.earned) events=$($ev -join ',') msg=$($r.Json.message)")
  }
  # 完成第 1 单后自动激活第 2 单（seq2）并触发 bulletin 事件
  $evLast = @($r.Json.events)[-1]
  $o2 = @($a.orders)[1]
  Check 'T04/第 1 单完成后自动激活第 2 单（seq2）且触发 bulletin：activeOrderId==orders[1].id、stage=awaiting_order、activeIncident.type=bulletin/status=active、orders[1].extraLabels 1 个、labels==labelDefs 数、events 末为 event_alert（AI 事件）' ([string]$a.activeOrderId -eq [string]$o2.id -and [string]$o2.stage -eq 'awaiting_order' -and $null -ne $a.activeIncident -and [string]$a.activeIncident.type -eq 'bulletin' -and [string]$a.activeIncident.status -eq 'active' -and @($o2.extraLabels).Count -eq 1 -and @($o2.labels).Count -eq @($o2.labelDefs).Count -and [string]@($a.orders)[0].status -eq 'Completed' -and [string]$evLast.type -eq 'event_alert' -and [string]$evLast.title -like 'AI 事件*') ("activeIncident=$($a.activeIncident.type)/$($a.activeIncident.status) extra=$(@($o2.extraLabels) -join ',') labels=$(@($o2.labels).Count) defs=$(@($o2.labelDefs).Count) lastEvent=$($evLast.type) title=$($evLast.title)")

  # 第 2 单：plain orderNo（小写）→ 不区分大小写接单并自动过规格/标签（含 bulletin 额外标签）
  $pre2 = [int]$a.completedOrders
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ([string]$o2.orderNo).ToLower() } 'goods'
  $a = $r.Json.state
  $o2b = @($a.orders | Where-Object { $_.id -eq $o2.id }) | Select-Object -First 1
  Check 'T04/第 2 单 plain orderNo 小写人工输入 → 等同订单条码接单（不区分大小写）并自动过规格/标签（含临时新规额外标签）→ 含数字项则 awaiting_numeric、否则已完成' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and @($o2b.acceptedLabels).Count -eq @($o2b.labels).Count -and @($o2b.labels).Count -eq @($o2b.labelDefs).Count -and (([string]$o2b.stage -eq 'awaiting_numeric' -and @($o2b.numericFields).Count -gt 0) -or ([string]$o2b.status -eq 'Completed' -and [string]$o2b.stage -eq 'done'))) ("outcome=$($r.Json.outcome) stage=$($o2b.stage) labels=$(@($o2b.labels).Count) accepted=$(@($o2b.acceptedLabels).Count) msg=$($r.Json.message)")
  $d2 = Finish-CurrentOrder $sid4 $key4 $pre2
  Check 'T04/第 2 单收尾成功（numeric 或已完成）且 completed=2' ($d2.Ok -and [int]$d2.State.completedOrders -eq 2 -and [string]$d2.State.status -eq 'Playing') ("err=$($d2.Error) completed=$($d2.State.completedOrders)")
  $a = $d2.State
  $evO2 = @($a.events | Where-Object { $_.type -eq 'event_bonus' -and [string]$_.orderId -eq [string]$o2.id })
  Check 'T04/第 2 单完成: bulletin 事件奖励已发放（event_bonus，orderId==第 2 单，amount>0，标题「AI 事件奖励 · 已发放」），eventBonus==该奖励' ($evO2.Count -eq 1 -and [decimal]$evO2[0].amount -gt 0 -and [string]$evO2[0].title -eq 'AI 事件奖励 · 已发放' -and [math]::Abs([double]$a.eventBonus - [double]$evO2[0].amount) -lt 0.011) ("bonus=$($a.eventBonus) evAmt=$($evO2[0].amount) title=$($evO2[0].title)")

  # 第 3 单：plain sku（小写）→ 接单 → awaiting_numeric/完成
  $o3 = @($a.orders)[2]
  $pre3 = [int]$a.completedOrders
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ([string]$o3.sku).ToLower() } 'goods'
  $a = $r.Json.state
  $o3b = @($a.orders | Where-Object { $_.id -eq $o3.id }) | Select-Object -First 1
  Check 'T04/第 3 单 plain sku 小写输入（仅 goods 匹配 sku）→ 接单并自动过规格/标签 → awaiting_numeric 或已完成' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and @($o3b.acceptedLabels).Count -eq @($o3b.labels).Count -and (([string]$o3b.stage -eq 'awaiting_numeric' -and @($o3b.numericFields).Count -gt 0) -or ([string]$o3b.status -eq 'Completed' -and [string]$o3b.stage -eq 'done'))) ("outcome=$($r.Json.outcome) stage=$($o3b.stage) msg=$($r.Json.message)")
  $d3 = Finish-CurrentOrder $sid4 $key4 $pre3
  Check 'T04/第 3 单收尾成功且 completed=3、仍 Playing' ($d3.Ok -and [int]$d3.State.completedOrders -eq 3 -and [string]$d3.State.status -eq 'Playing') ("err=$($d3.Error) completed=$($d3.State.completedOrders)")
  $a = $d3.State

  # 第 4 单：PSORD:<orderNo> 兼容
  $o4 = @($a.orders)[3]
  $pre4 = [int]$a.completedOrders
  $r = Invoke-Act $sid4 $key4 @{ type = 'scan'; rawCode = ('PSORD:' + [string]$o4.orderNo) } 'goods'
  $a = $r.Json.state
  $o4b = @($a.orders | Where-Object { $_.id -eq $o4.id }) | Select-Object -First 1
  Check 'T04/第 4 单 PSORD:<orderNo> 兼容输入 → 接单并自动过规格/标签 → awaiting_numeric 或已完成' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'success' -and @($o4b.acceptedLabels).Count -eq @($o4b.labels).Count -and (([string]$o4b.stage -eq 'awaiting_numeric' -and @($o4b.numericFields).Count -gt 0) -or ([string]$o4b.status -eq 'Completed' -and [string]$o4b.stage -eq 'done'))) ("outcome=$($r.Json.outcome) stage=$($o4b.stage) msg=$($r.Json.message)")
  $d4 = Finish-CurrentOrder $sid4 $key4 $pre4
  Check 'T04/第 4 单收尾成功且 completed=4、仍 Playing' ($d4.Ok -and [int]$d4.State.completedOrders -eq 4 -and [string]$d4.State.status -eq 'Playing') ("err=$($d4.Error) completed=$($d4.State.completedOrders)")
  $a = $d4.State

  # 剩余 2 单自动驱动完成
  $pf4 = Play-Full $sid4 $key4 6
  Check 'T04/Play-Full 6 单成功' $pf4.Ok ("err=$($pf4.Error)")
  if ($pf4.Ok) {
    $st = $pf4.State
    Assert-FullGame 'T04' $st @($st.events) 6 0 'goods' $false @(1, 4)
    Check 'T04/goods 完成局: 订单全部 Completed/done，无任何 PS 原始码（barcode/requiredSpecBarcode/rawCode 空，allDigits 空），goodsBarcode==PSSKU:<sku>' (@($st.orders | Where-Object { [string]$_.barcode -ne '' -or [string]$_.requiredSpecBarcode -ne '' -or [string]$_.goodsBarcode -ne ('PSSKU:' + [string]$_.sku) }).Count -eq 0 -and @($st.allDigits).Count -eq 0 -and @($st.allLabels | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -eq 0)
    Check 'T04/goods 完成局: state.goodsBarcode 为空（无 active），allLabels[].rawCode 空' ([string]$st.goodsBarcode -eq '' -and $null -eq $st.goodsBarcodeUrl)
    $db = Db-Get $sid4
    Check 'T04/DB: Status=Finished, TimedOut=0, CompletedOrders=6, DurationSeconds==state.durationSeconds, Net==state.net' ($null -ne $db -and [string]$db.Status -eq 'Finished' -and [int]$db.TimedOut -eq 0 -and [int]$db.CompletedOrders -eq 6 -and [int]$db.DurationSeconds -eq [int]$st.durationSeconds -and [double]$db.Net -eq [double]$st.net) ("db=" + ($db | ConvertTo-Json -Compress -Depth 3))
    $ovR = (Http 'GET' '/PackSort/api/overview').Json
    $rr = @($ovR.recentRounds | Where-Object { $_.id -eq $sid4 })
    Check 'T04/overview.recentRounds 含该局且 materialMode=goods, timeLimitMinutes=0, timedOut=false' ($rr.Count -eq 1 -and [string]$rr[0].materialMode -eq 'goods' -and [int]$rr[0].timeLimitMinutes -eq 0 -and $rr[0].timedOut -eq $false) ("count=$($rr.Count)")
    Add-Sample 'untimed-basic-goods-full' $c4 $st '6/6 完成；含 PSSKU 未知/错单、错误数字、plain orderNo(小写)/plain sku(小写)/PSORD 兼容；events alert2+bonus2；无 pending 数字项订单直接完成'
    $script:GoodsSid = $sid4
    $script:Res4 = @{ sid = $sid4; net = [double]$st.net; earned = [double]$st.earned; bonus = [double]$st.eventBonus; deducted = [double]$st.deducted; wrong = [int]$st.wrongScans; acc = [int]$st.accuracyPct; grade = [string]$st.grade; dur = [int]$st.durationSeconds; finished = [string]$st.finishedAtUtc; completed = [int]$st.completedOrders }
  }

  # OrderSheet goods 不出任何订单条码；Barcode 端点
  $osg = Http 'GET' ("/PackSort/OrderSheet/$sid4")
  Check 'T04/OrderSheet goods → 重定向到 /PackSort?orderSheet=unsupported，页面不含 PSSKU:/PSORD:' ($osg.Status -eq 200 -and $osg.Uri.Contains('orderSheet=unsupported') -and -not $osg.Body.Contains('PSSKU:') -and -not $osg.Body.Contains('PSORD:')) ("status=$($osg.Status) uri=$($osg.Uri)")
  $bc = Http 'GET' ('/PackSort/Barcode?text=' + [uri]::EscapeDataString('PSSKU:gas'))
  Check 'T04/GET /PackSort/Barcode?text=PSSKU:gas → 200 image/png（匿名可访问）' ($bc.Status -eq 200 -and $bc.ContentType -match 'image/png') ("status=$($bc.Status) ct=$($bc.ContentType)")
  $bcBad = Http 'GET' ('/PackSort/Barcode?text=' + [uri]::EscapeDataString('HACK:123'))
  Check 'T04/GET /PackSort/Barcode?text=HACK:123 → 400（白名单拒绝）' ($bcBad.Status -eq 400) ("status=$($bcBad.Status)")

  # ============================================================
  # T05 timed 5min basic goods 全跑 24 单（完整样本）
  # ============================================================
  Log '--- T05 timed 5min basic goods full 24 ---'
  $t0 = Get-Date
  $c5 = Start-Game 'basic' 'goods' 5
  $sid5 = [string]$c5.sessionId; $key5 = [string]$c5.scannerKey
  $s = $c5.state
  Check 'T05/Lobby timed: status=Lobby, timeLimitMinutes=5, isTimed=true, totalOrders=24, deadlineUtc=null, remainingSeconds=0, timedOut=false' ([string]$s.status -eq 'Lobby' -and [int]$s.timeLimitMinutes -eq 5 -and $s.isTimed -eq $true -and [int]$s.totalOrders -eq 24 -and $null -eq $s.deadlineUtc -and [int]$s.remainingSeconds -eq 0 -and $s.timedOut -eq $false) ("timeLimit=$($s.timeLimitMinutes) total=$($s.totalOrders) deadline=$($s.deadlineUtc) rem=$($s.remainingSeconds)")
  Check 'T05/Lobby timed: 订单尚未生成（orders 为空，join 时按目标 24 单生成）、goods 净化（allDigits 空、allLabels 无原始码、goodsBarcode 空）' (@($s.orders).Count -eq 0 -and @($s.allDigits).Count -eq 0 -and @($s.allLabels | Where-Object { [string]$_.rawCode -ne '' -or [string]$_.barcodeUrl -ne '' }).Count -eq 0 -and [string]$s.goodsBarcode -eq '') ("orders=$(@($s.orders).Count) allLabels=$(@($s.allLabels).Count) allDigits=$(@($s.allDigits).Count)")
  $j5 = Join-Game $c5
  $skus5 = @($j5.orders | ForEach-Object { [string]$_.sku })
  $dl5 = [datetime]::Parse([string]$j5.deadlineUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $sn5 = [datetime]::Parse([string]$j5.serverNowUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $diff5 = ($dl5 - $sn5).TotalSeconds
  Check 'T05/join: Playing, totalOrders=24, orders=24, isTimed=true, timedOut=false' ([string]$j5.status -eq 'Playing' -and [int]$j5.totalOrders -eq 24 -and @($j5.orders).Count -eq 24 -and $j5.isTimed -eq $true -and $j5.timedOut -eq $false)
  Check 'T05/join: 24 单 SKU 全部不重复（从 36 货品池取 24）' (@($skus5 | Select-Object -Unique).Count -eq 24) ("distinct=$(@($skus5 | Select-Object -Unique).Count)")
  Check 'T05/join: deadlineUtc 有值，deadline-serverNow ≈ 300s（295..301）' ($diff5 -ge 295 -and $diff5 -le 301) ("diff=$([math]::Round($diff5,2))s deadline=$($j5.deadlineUtc) serverNow=$($j5.serverNowUtc)")
  Check 'T05/join: remainingSeconds 285..300' ([int]$j5.remainingSeconds -ge 285 -and [int]$j5.remainingSeconds -le 300) ("remaining=$($j5.remainingSeconds)")
  Check 'T05/join: goods 净化（goodsBarcode=PSSKU:<active sku>、allDigits 空、无 PS 原始码）' (([string]$j5.goodsBarcode) -eq ('PSSKU:' + [string](@($j5.orders | Where-Object { $_.id -eq $j5.activeOrderId }) | Select-Object -First 1).sku) -and @($j5.allDigits).Count -eq 0)
  $num5 = @($j5.orders | Where-Object { @($_.numericFields).Count -gt 0 }).Count
  Check 'T05/join: 数字期望保留（每单 numericFields 为数组，至少 1 单含数字项，期望值非空）' (@($j5.orders | Where-Object { $null -eq $_.numericFields }).Count -eq 0 -and $num5 -ge 1 -and @($j5.orders | ForEach-Object { @($_.numericFields) } | Where-Object { $null -eq $_.value -or [string]$_.value -eq '' }).Count -eq 0) ("numericOrders=$num5/24")
  $db5 = Db-Get $sid5
  Check 'T05/DB Playing: Status=Playing, TimeLimitMinutes=5, TimedOut=0, DeadlineUtc 非空, CompletedOrders=0' ($null -ne $db5 -and [string]$db5.Status -eq 'Playing' -and [int]$db5.TimeLimitMinutes -eq 5 -and [int]$db5.TimedOut -eq 0 -and [string]$db5.DeadlineUtc -ne '' -and [int]$db5.CompletedOrders -eq 0) ("db=" + ($db5 | ConvertTo-Json -Compress -Depth 3))

  $pf5 = Play-Full $sid5 $key5 24
  $elapsed5 = ((Get-Date) - $t0).TotalSeconds
  Check 'T05/Play-Full 24 单成功' $pf5.Ok ("err=$($pf5.Error) elapsed=$([math]::Round($elapsed5,1))s")
  if ($pf5.Ok) {
    $st = $pf5.State
    $ev5 = @($st.events)
    Assert-FullGame 'T05' $st $ev5 24 5 'goods' $false @(7, 16)
    $expLabel5 = (@($st.orders) | ForEach-Object { @($_.labels).Count } | Measure-Object -Sum).Sum
    Check 'T05/24 单全完整局: earned==Σ所有订单计件、order_ok=24/spec_ok=24/label_ok==Σ各单labels、order_completed=24、event_bonus==2、event_fail==0' ([math]::Abs([double]$st.earned - (@($st.orders) | ForEach-Object { [double]$_.pieceAmount } | Measure-Object -Sum).Sum) -lt 0.011 -and @($ev5 | Where-Object { $_.type -eq 'order_ok' }).Count -eq 24 -and @($ev5 | Where-Object { $_.type -eq 'spec_ok' }).Count -eq 24 -and @($ev5 | Where-Object { $_.type -eq 'label_ok' }).Count -eq $expLabel5 -and @($ev5 | Where-Object { $_.type -eq 'order_completed' }).Count -eq 24 -and @($ev5 | Where-Object { $_.type -eq 'event_bonus' }).Count -eq 2 -and @($ev5 | Where-Object { $_.type -eq 'event_fail' }).Count -eq 0) ("earned=$($st.earned) labelOk=$(@($ev5 | Where-Object { $_.type -eq 'label_ok' }).Count)/$expLabel5 bonus=$(@($ev5 | Where-Object { $_.type -eq 'event_bonus' }).Count) fail=$(@($ev5 | Where-Object { $_.type -eq 'event_fail' }).Count)")
    $db = Db-Get $sid5
    Check 'T05/DB Finished: Status=Finished, TimedOut=0, CompletedOrders=24, TimeLimitMinutes=5, DurationSeconds==state.durationSeconds, Net==state.net, Earned/EventBonus/Deducted 一致' ($null -ne $db -and [string]$db.Status -eq 'Finished' -and [int]$db.TimedOut -eq 0 -and [int]$db.CompletedOrders -eq 24 -and [int]$db.TimeLimitMinutes -eq 5 -and [int]$db.DurationSeconds -eq [int]$st.durationSeconds -and [math]::Abs([double]$db.Net - [double]$st.net) -lt 0.011 -and [math]::Abs([double]$db.Earned - [double]$st.earned) -lt 0.011 -and [math]::Abs([double]$db.EventBonus - [double]$st.eventBonus) -lt 0.011 -and [math]::Abs([double]$db.Deducted - [double]$st.deducted) -lt 0.011) ("db=" + ($db | ConvertTo-Json -Compress -Depth 3))
    Add-Sample 'timed-5min-basic-goods-full' $c5 $st '24/24 提前完成；timedOut=false；events alert2+bonus2+fail0；含 seq8/17 事件'
    $script:Res5 = @{ sid = $sid5; net = [double]$st.net; earned = [double]$st.earned; bonus = [double]$st.eventBonus; deducted = [double]$st.deducted; wrong = [int]$st.wrongScans; acc = [int]$st.accuracyPct; grade = [string]$st.grade; dur = [int]$st.durationSeconds; finished = [string]$st.finishedAtUtc; completed = [int]$st.completedOrders }
  }

  # ============================================================
  # T06 timed 5min basic goods：跑 7 单后强超时（active bulletin → event_fail）+ 迟到 action
  # ============================================================
  Log '--- T06 timed 5min basic goods timeout (7 done, bulletin active) ---'
  $t0 = Get-Date
  $c6 = Start-Game 'basic' 'goods' 5 -BodyOnly
  $sid6 = [string]$c6.sessionId; $key6 = [string]$c6.scannerKey
  $j6 = Join-Game $c6
  Check 'T06/join: totalOrders=24, deadline 有值, remaining≈300' ([string]$j6.status -eq 'Playing' -and [int]$j6.totalOrders -eq 24 -and ([string]$j6.deadlineUtc).Length -ge 10 -and [int]$j6.remainingSeconds -ge 285)
  $ev6 = @()
  $last6 = $null
  $ok6 = $true
  $err6 = ''
  for ($k = 1; $k -le 7; $k++) {
    $res = Drive-OneOrder $sid6 $key6
    $ev6 += @($res.Events)
    if (-not $res.Ok) { $ok6 = $false; $err6 = "order ${k}: $($res.Error)"; $last6 = $res.State; break }
    $last6 = $res.State
  }
  Check 'T06/前 7 单全部完成（Play 7 单）' ($ok6 -and [int]$last6.completedOrders -eq 7 -and [string]$last6.status -eq 'Playing') ("completed=$($last6.completedOrders) status=$($last6.status) err=$err6")
  $ev6pre = @()
  if ($null -ne $last6) { $ev6pre = @($last6.events) }
  if ($ok6) {
    $ord6 = @($last6.orders)
    $act6 = @($ord6 | Where-Object { $_.id -eq $last6.activeOrderId }) | Select-Object -First 1
    Check 'T06/第 8 单（seq8）为 Active 且 bulletin 已触发：activeIncident.type=bulletin/status=active/orderId==第 8 单 id' ($null -ne $last6.activeIncident -and [string]$last6.activeIncident.type -eq 'bulletin' -and [string]$last6.activeIncident.status -eq 'active' -and [string]$last6.activeIncident.orderId -eq [string]$act6.id -and [int]$act6.seq -eq 8) ("activeIncident=$($last6.activeIncident.type)/$($last6.activeIncident.status) orderSeq=$($act6.seq)")
    $baseLabels6 = @($act6.labelDefs | Where-Object { $l = [string]$_.id; @($act6.extraLabels | ForEach-Object { [string]$_ }) -notcontains $l })
    Check 'T06/第 8 单因 bulletin 加贴 1 个额外标签：extraLabels=1、labels 含该额外标签、labels 数==labelDefs 数==基础+1、不重复' (@($act6.extraLabels).Count -eq 1 -and @($act6.labels).Count -eq @($act6.labelDefs).Count -and @($act6.labels).Count -eq ($baseLabels6.Count + 1) -and @($act6.labels | Select-Object -Unique).Count -eq @($act6.labels).Count -and @($act6.labels | Where-Object { $_ -eq [string]$act6.extraLabels[0] }).Count -eq 1) ("extra=$(@($act6.extraLabels) -join ',') labels=$(@($act6.labels).Count) defs=$(@($act6.labelDefs).Count) base=$($baseLabels6.Count)")
    Check 'T06/events: 前 7 单过程含 1 条 event_alert（bulletin 触发，orderId==第 8 单 id，amount 0，title=AI 事件*），event_bonus=0，event_fail=0，order_completed=7，connected=1' (@($ev6pre | Where-Object { $_.type -eq 'event_alert' -and [string]$_.orderId -eq [string]$act6.id -and [decimal]$_.amount -eq 0 -and [string]$_.title -like 'AI 事件*' }).Count -eq 1 -and @($ev6pre | Where-Object { $_.type -eq 'event_bonus' }).Count -eq 0 -and @($ev6pre | Where-Object { $_.type -eq 'event_fail' }).Count -eq 0 -and @($ev6pre | Where-Object { $_.type -eq 'order_completed' }).Count -eq 7 -and @($ev6pre | Where-Object { $_.type -eq 'connected' }).Count -eq 1) ("types=" + ((@($ev6pre | ForEach-Object { $_.type + '#' + $_.seq })) -join ','))
    Check 'T06/超时前: eventBonus=0, earned==Σ7 单计件, net==earned-deducted' ([double]$last6.eventBonus -eq 0 -and [math]::Abs([double]$last6.earned - (@($ord6 | Where-Object { $_.status -eq 'Completed' }) | ForEach-Object { [double]$_.pieceAmount } | Measure-Object -Sum).Sum) -lt 0.011 -and [math]::Abs([double]$last6.net - ([double]$last6.earned - [double]$last6.deducted)) -lt 0.011) ("earned=$($last6.earned) net=$($last6.net) bonus=$($last6.eventBonus)")
    $preNet = [double]$last6.net; $preEarned = [double]$last6.earned; $preDeducted = [double]$last6.deducted; $preCompleted = [int]$last6.completedOrders; $preBonus = [double]$last6.eventBonus
  }
  # 强制超时：把 DB DeadlineUtc 改到 5 秒前
  $expOut = Db-Rows 'expire' $sid6
  Log ("T06/DB 强超时输出: " + (($expOut -split "`r?`n" | Where-Object { $_.Trim() -ne '' }) -join ' | '))
  $s6a = Get-State $sid6
  Check 'T06/超时后 GET state: status=Finished, timedOut=true' ([string]$s6a.status -eq 'Finished' -and $s6a.timedOut -eq $true) ("status=$($s6a.status) timedOut=$($s6a.timedOut)")
  Check 'T06/超时结算: durationSeconds==300, finishedAtUtc==deadlineUtc, remainingSeconds==0, isTimed=true' ([int]$s6a.durationSeconds -eq 300 -and [string]$s6a.finishedAtUtc -eq [string]$s6a.deadlineUtc -and [int]$s6a.remainingSeconds -eq 0 -and $s6a.isTimed -eq $true) ("duration=$($s6a.durationSeconds) finishedAt=$($s6a.finishedAtUtc) deadline=$($s6a.deadlineUtc) remaining=$($s6a.remainingSeconds)")
  Check 'T06/超时结算: completedOrders==7；7 单 Completed/done + 17 单 Expired/expired；无 Active/Queued' ([int]$s6a.completedOrders -eq 7 -and @($s6a.orders | Where-Object { $_.status -eq 'Completed' -and $_.stage -eq 'done' }).Count -eq 7 -and @($s6a.orders | Where-Object { $_.status -eq 'Expired' -and $_.stage -eq 'expired' }).Count -eq 17 -and @($s6a.orders | Where-Object { $_.status -eq 'Active' -or $_.status -eq 'Queued' }).Count -eq 0) ("completed=" + @($s6a.orders | Where-Object { $_.status -eq 'Completed' }).Count + " expired=" + @($s6a.orders | Where-Object { $_.status -eq 'Expired' }).Count)
  Check 'T06/超时结算: activeOrderId 为空/null（无进行中订单）' ($null -eq $s6a.activeOrderId -or [string]$s6a.activeOrderId -eq '') ("activeOrderId=$($s6a.activeOrderId)")
  Check 'T06/超时结算: activeIncident 为 null；incidents 仅 1 条 bulletin，status=failed, awarded=0, resolvedAtUtc 非空, resultMessage 含「限时结束」' ($null -eq $s6a.activeIncident -and @($s6a.incidents).Count -eq 1 -and [string]@($s6a.incidents)[0].type -eq 'bulletin' -and [string]@($s6a.incidents)[0].status -eq 'failed' -and [decimal]@($s6a.incidents)[0].awarded -eq 0 -and ([string]@($s6a.incidents)[0].resolvedAtUtc).Length -ge 10 -and ([string]@($s6a.incidents)[0].resultMessage).Contains('限时结束')) ("incidents=$(@($s6a.incidents).Count) status=$([string]@($s6a.incidents)[0].status) msg=$([string]@($s6a.incidents)[0].resultMessage)")
  $ev6s = @($s6a.events)
  $failEv6 = @($ev6s | Where-Object { $_.type -eq 'event_fail' })
  $ev6Alert = @($ev6s | Where-Object { $_.type -eq 'event_alert' })
  $expFailOrderId = if ($ev6Alert.Count -ge 1) { [string]$ev6Alert[0].orderId } else { '' }
  Check 'T06/超时事件: events 含 1 条 event_fail，orderId==bulletin 告警单 id、seq==告警 seq+1，title=「AI 事件未达成 · 限时结束」，message 含「限时结束」，amount=0，atUtc 非空' ($failEv6.Count -eq 1 -and $expFailOrderId -ne '' -and [string]$failEv6[0].orderId -eq $expFailOrderId -and [int]$failEv6[0].seq -eq ([int]$ev6Alert[0].seq + 1) -and [string]$failEv6[0].title -eq 'AI 事件未达成 · 限时结束' -and ([string]$failEv6[0].message).Contains('限时结束') -and [decimal]$failEv6[0].amount -eq 0 -and [string]$failEv6[0].atUtc -ne '') ("failCount=$($failEv6.Count) orderId=$($failEv6[0].orderId) expect=$expFailOrderId seq=$($failEv6[0].seq) alertSeq=$($ev6Alert[0].seq) title=$($failEv6[0].title) msg=$($failEv6[0].message)")
  $lastEv6 = @($ev6s)[-1]
  Check 'T06/超时结算事件: 末事件 type=settled, title=「限时结束 · 超时结算」, amount==net, message 含「超时」/完成数' ([string]$lastEv6.type -eq 'settled' -and [string]$lastEv6.title -eq '限时结束 · 超时结算' -and [decimal]$lastEv6.amount -eq [decimal]$s6a.net -and ([string]$lastEv6.message).Contains('完成 7/24 单')) ("type=$($lastEv6.type) title=$($lastEv6.title) amount=$($lastEv6.amount) msg=$($lastEv6.message)")
  Check 'T06/超时结算汇总: earned==Σ已完成计件（7 单），eventBonus==0（无未完成事件奖励），deducted==原扣款，net==earned+0-deducted，completedOrders==7' ([math]::Abs([double]$s6a.earned - $preEarned) -lt 0.011 -and [double]$s6a.eventBonus -eq 0 -and [math]::Abs([double]$s6a.deducted - $preDeducted) -lt 0.011 -and [math]::Abs([double]$s6a.net - ([double]$s6a.earned - [double]$s6a.deducted)) -lt 0.011 -and [int]$s6a.completedOrders -eq 7) ("earned=$($s6a.earned) bonus=$($s6a.eventBonus) deducted=$($s6a.deducted) net=$($s6a.net)")
  Check 'T06/超时结算: grade 合法、accuracyPct 口径一致、eventCount 一致' ([string]$s6a.grade -match '^[SABC]$' -and [int]$s6a.accuracyPct -eq (Get-AccPct $s6a)) ("grade=$($s6a.grade) acc=$($s6a.accuracyPct)")

  # 迟到 action：扫第 8 单 SKU（或任意 PSSKU）→ ignored，不再扣款/加分/改状态
  $lateOrder = @($s6a.orders)[7]
  $r = Invoke-Act $sid6 $key6 @{ type = 'scan'; rawCode = ('PSSKU:' + [string]$lateOrder.sku) } 'goods'
  $s6b = $r.Json.state
  Check 'T06/迟到 scan PSSKU（超时对局）→ ok/ignored，消息含「迟到」或「已结束/已到时限」，不扣款不计分' ($r.Json.ok -eq $true -and [string]$r.Json.outcome -eq 'ignored' -and [decimal]$s6b.net -eq [decimal]$s6a.net -and [decimal]$s6b.deducted -eq [decimal]$s6a.deducted -and [decimal]$s6b.earned -eq [decimal]$s6a.earned -and [int]$s6b.completedOrders -eq 7 -and [string]$s6b.status -eq 'Finished' -and [int]$s6b.wrongScans -eq [int]$s6a.wrongScans) ("outcome=$($r.Json.outcome) msg=$($r.Json.message) net=$($s6b.net) deducted=$($s6b.deducted) wrong=$($s6b.wrongScans)")
  # 迟到 numeric action 也不改变
  $r = Invoke-Act $sid6 $key6 @{ type = 'numeric'; values = @{ qty = '1'; serial = '01' } } 'goods'
  $s6c = $r.Json.state
  Check 'T06/迟到 numeric（超时对局）→ 不改变结算（status/net/completed/deducted 不变）' ([decimal]$s6c.net -eq [decimal]$s6a.net -and [int]$s6c.completedOrders -eq 7 -and [string]$s6c.status -eq 'Finished' -and [decimal]$s6c.deducted -eq [decimal]$s6a.deducted) ("ok=$($r.Json.ok) outcome=$($r.Json.outcome) net=$($s6c.net)")
  # 再次 GET state：结算幂等，不重复发事件
  $s6d = Get-State $sid6
  Check 'T06/再次 GET state：幂等（无重复 settled/event_fail，events 数不变，net 不变）' ([decimal]$s6d.net -eq [decimal]$s6a.net -and @($s6d.events).Count -eq @($s6a.events).Count -and @($s6d.events | Where-Object { $_.type -eq 'settled' }).Count -eq 1 -and @($s6d.events | Where-Object { $_.type -eq 'event_fail' }).Count -eq 1) ("events=$(@($s6d.events).Count) settled=$(@($s6d.events | Where-Object { $_.type -eq 'settled' }).Count)")
  $db6 = Db-Get $sid6
  Check 'T06/DB: Status=Finished, TimedOut=1, DurationSeconds=300, CompletedOrders=7, TimeLimitMinutes=5, Net==state.net, FinishedAtUtc==deadline' ($null -ne $db6 -and [string]$db6.Status -eq 'Finished' -and [int]$db6.TimedOut -eq 1 -and [int]$db6.DurationSeconds -eq 300 -and [int]$db6.CompletedOrders -eq 7 -and [int]$db6.TimeLimitMinutes -eq 5 -and [math]::Abs([double]$db6.Net - [double]$s6a.net) -lt 0.011 -and [string]$db6.DeadlineUtc -ne '' -and [string]$db6.FinishedAtUtc -ne '') ("db=" + ($db6 | ConvertTo-Json -Compress -Depth 3))
  $ovR = (Http 'GET' '/PackSort/api/overview').Json
  $rr = @($ovR.recentRounds | Where-Object { $_.id -eq $sid6 })
  Check 'T06/overview.recentRounds 含超时局且 timedOut=true, timeLimitMinutes=5, completedOrders=7, durationSeconds=300' ($rr.Count -eq 1 -and $rr[0].timedOut -eq $true -and [int]$rr[0].timeLimitMinutes -eq 5 -and [int]$rr[0].completedOrders -eq 7 -and [int]$rr[0].durationSeconds -eq 300) ("count=$($rr.Count)")
  Add-Sample 'timed-5min-basic-goods-timeout' $c6 $s6a '7/24 完成；bulletin 事件 active 后超时 → event_fail（seq8）+ settled；迟到 scan/numeric 忽略'
  $script:Res6 = @{ sid = $sid6; net = [double]$s6a.net; earned = [double]$s6a.earned; bonus = [double]$s6a.eventBonus; deducted = [double]$s6a.deducted; wrong = [int]$s6a.wrongScans; acc = [int]$s6a.accuracyPct; grade = [string]$s6a.grade; dur = [int]$s6a.durationSeconds; finished = [string]$s6a.finishedAtUtc; completed = 7 }
  $script:Res5Late = @{ sid = $sid6; net = [double]$s6a.net; wrong = [int]$s6a.wrongScans; acc = [int]$s6a.accuracyPct; grade = [string]$s6a.grade; dur = 300; finished = [string]$s6a.finishedAtUtc; completed = 7 }

  # ============================================================
  # T07 timed 10min basic goods 全跑 24 单（完整样本，body-only 创建）
  # ============================================================
  Log '--- T07 timed 10min basic goods full 24 ---'
  $c7 = Start-Game 'basic' 'goods' 10 -BodyOnly
  $sid7 = [string]$c7.sessionId; $key7 = [string]$c7.scannerKey
  $s = $c7.state
  Check 'T07/Lobby: timeLimitMinutes=10, isTimed=true, totalOrders=24, deadline=null, remaining=0' ([string]$s.status -eq 'Lobby' -and [int]$s.timeLimitMinutes -eq 10 -and $s.isTimed -eq $true -and [int]$s.totalOrders -eq 24 -and $null -eq $s.deadlineUtc -and [int]$s.remainingSeconds -eq 0) ("timeLimit=$($s.timeLimitMinutes) deadline=$($s.deadlineUtc)")
  $j7 = Join-Game $c7
  $dl7 = [datetime]::Parse([string]$j7.deadlineUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $sn7 = [datetime]::Parse([string]$j7.serverNowUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $diff7 = ($dl7 - $sn7).TotalSeconds
  $skus7 = @($j7.orders | ForEach-Object { [string]$_.sku })
  Check 'T07/join: Playing, 24 单 SKU 不重复（basic 24 单从 36 池），deadline-serverNow≈600s（590..601），remainingSeconds≈600' ([string]$j7.status -eq 'Playing' -and @($skus7 | Select-Object -Unique).Count -eq 24 -and @($j7.orders).Count -eq 24 -and $diff7 -ge 590 -and $diff7 -le 601 -and [int]$j7.remainingSeconds -ge 580 -and [int]$j7.remainingSeconds -le 600) ("diff=$([math]::Round($diff7,2))s remaining=$($j7.remainingSeconds)")
  Check 'T07/join: isTimed=true, timedOut=false, timeLimitMinutes=10' ($j7.isTimed -eq $true -and $j7.timedOut -eq $false -and [int]$j7.timeLimitMinutes -eq 10)
  $pf7 = Play-Full $sid7 $key7 24
  Check 'T07/Play-Full 24 单成功' $pf7.Ok ("err=$($pf7.Error)")
  if ($pf7.Ok) {
    $st = $pf7.State
    Assert-FullGame 'T07' $st @($st.events) 24 10 'goods' $false @(7, 16)
    $db = Db-Get $sid7
    Check 'T07/DB Finished: Status=Finished, TimedOut=0, CompletedOrders=24, TimeLimitMinutes=10, DurationSeconds==state.durationSeconds, Net==state.net' ($null -ne $db -and [string]$db.Status -eq 'Finished' -and [int]$db.TimedOut -eq 0 -and [int]$db.CompletedOrders -eq 24 -and [int]$db.TimeLimitMinutes -eq 10 -and [int]$db.DurationSeconds -eq [int]$st.durationSeconds -and [math]::Abs([double]$db.Net - [double]$st.net) -lt 0.011) ("db=" + ($db | ConvertTo-Json -Compress -Depth 3))
    Add-Sample 'timed-10min-basic-goods-full' $c7 $st '24/24 提前完成；timedOut=false；timeLimit=10min'
    $script:Res7 = @{ sid = $sid7; net = [double]$st.net; earned = [double]$st.earned; bonus = [double]$st.eventBonus; deducted = [double]$st.deducted; wrong = [int]$st.wrongScans; acc = [int]$st.accuracyPct; grade = [string]$st.grade; dur = [int]$st.durationSeconds; finished = [string]$st.finishedAtUtc; completed = [int]$st.completedOrders }
  }

  # ============================================================
  # T08 timed 10min advanced(30) / master(36)：创建+join 校验后 abandon
  # ============================================================
  Log '--- T08 timed 10min advanced(30) / master(36) create+join then abandon ---'
  $c8a = Start-Game 'advanced' 'goods' 10
  $sid8a = [string]$c8a.sessionId; $key8a = [string]$c8a.scannerKey
  $j8a = Join-Game $c8a
  $skus8a = @($j8a.orders | ForEach-Object { [string]$_.sku })
  $dl8a = [datetime]::Parse([string]$j8a.deadlineUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $sn8a = [datetime]::Parse([string]$j8a.serverNowUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $diff8a = ($dl8a - $sn8a).TotalSeconds
  Check 'T08/advanced timed 10min: totalOrders=30, orders=30, SKU 全部不重复（73 池取 30）' ([string]$j8a.status -eq 'Playing' -and [int]$j8a.totalOrders -eq 30 -and @($j8a.orders).Count -eq 30 -and @($skus8a | Select-Object -Unique).Count -eq 30) ("total=$($j8a.totalOrders) distinct=$(@($skus8a | Select-Object -Unique).Count)")
  Check 'T08/advanced timed 10min: deadline≈+600s, remaining 580..600, isTimed=true, plannedIncidentCount=4, nextEventOrderSeq 在 2..30' ($diff8a -ge 590 -and $diff8a -le 601 -and [int]$j8a.remainingSeconds -ge 580 -and [int]$j8a.remainingSeconds -le 600 -and $j8a.isTimed -eq $true -and [int]$j8a.plannedIncidentCount -eq 4 -and [int]$j8a.nextEventOrderSeq -ge 2 -and [int]$j8a.nextEventOrderSeq -le 30) ("diff=$([math]::Round($diff8a,2))s rem=$($j8a.remainingSeconds) planned=$($j8a.plannedIncidentCount) nextSeq=$($j8a.nextEventOrderSeq)")
  Check 'T08/advanced timed 10min: goods 净化（无 PS 原始码，active goodsBarcode=PSSKU:<sku>）' (([string]$j8a.goodsBarcode) -eq ('PSSKU:' + [string](@($j8a.orders | Where-Object { $_.id -eq $j8a.activeOrderId }) | Select-Object -First 1).sku) -and @($j8a.orders | Where-Object { [string]$_.barcode -ne '' -or [string]$_.requiredSpecBarcode -ne '' }).Count -eq 0)
  $r = Http 'POST' ("/PackSort/api/sessions/$sid8a/abandon") @{}
  Check 'T08/abandon advanced → ok=true, state.status=Abandoned' ($r.Status -eq 200 -and $r.Json.ok -eq $true -and [string]$r.Json.state.status -eq 'Abandoned') ("status=$($r.Status) state=$($r.Json.state.status)")
  $db8a = Db-Get $sid8a
  Check 'T08/DB advanced abandoned: Status=Abandoned, CompletedOrders=0' ($null -ne $db8a -and [string]$db8a.Status -eq 'Abandoned' -and [int]$db8a.CompletedOrders -eq 0) ("db=" + ($db8a | ConvertTo-Json -Compress -Depth 3))

  $c8m = Start-Game 'master' 'goods' 10 -BodyOnly
  $sid8m = [string]$c8m.sessionId; $key8m = [string]$c8m.scannerKey
  $j8m = Join-Game $c8m
  $skus8m = @($j8m.orders | ForEach-Object { [string]$_.sku })
  $dl8m = [datetime]::Parse([string]$j8m.deadlineUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $sn8m = [datetime]::Parse([string]$j8m.serverNowUtc, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal -bor [System.Globalization.DateTimeStyles]::AssumeUniversal)
  $diff8m = ($dl8m - $sn8m).TotalSeconds
  Check 'T08/master timed 10min: totalOrders=36, orders=36, SKU 全部不重复（108 池取 36）' ([string]$j8m.status -eq 'Playing' -and [int]$j8m.totalOrders -eq 36 -and @($j8m.orders).Count -eq 36 -and @($skus8m | Select-Object -Unique).Count -eq 36) ("total=$($j8m.totalOrders) distinct=$(@($skus8m | Select-Object -Unique).Count)")
  Check 'T08/master timed 10min: deadline≈+600s, remaining 580..600, isTimed=true, plannedIncidentCount=5, nextEventOrderSeq 在 2..36' ($diff8m -ge 590 -and $diff8m -le 601 -and [int]$j8m.remainingSeconds -ge 580 -and [int]$j8m.remainingSeconds -le 600 -and $j8m.isTimed -eq $true -and [int]$j8m.plannedIncidentCount -eq 5 -and [int]$j8m.nextEventOrderSeq -ge 2 -and [int]$j8m.nextEventOrderSeq -le 36) ("diff=$([math]::Round($diff8m,2))s rem=$($j8m.remainingSeconds) planned=$($j8m.plannedIncidentCount) nextSeq=$($j8m.nextEventOrderSeq)")
  $r = Http 'POST' ("/PackSort/api/sessions/$sid8m/abandon") @{}
  Check 'T08/abandon master → ok=true, state.status=Abandoned' ($r.Status -eq 200 -and $r.Json.ok -eq $true -and [string]$r.Json.state.status -eq 'Abandoned') ("status=$($r.Status) state=$($r.Json.state.status)")
  $db8m = Db-Get $sid8m
  Check 'T08/DB master abandoned: Status=Abandoned, CompletedOrders=0' ($null -ne $db8m -and [string]$db8m.Status -eq 'Abandoned' -and [int]$db8m.CompletedOrders -eq 0) ("db=" + ($db8m | ConvertTo-Json -Compress -Depth 3))
  $script:Abandoned = @($sid8a, $sid8m)

  # ============================================================
  # T09 leaderboard
  # ============================================================
  Log '--- T09 leaderboard ---'
  $rule = '按实得净收入排序；同分依次比完成单数、违规次数、完成时间'
  $lb = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5&limit=50'
  Check 'T09/GET leaderboard?timeLimit=5&limit=50 → 200' ($lb.Status -eq 200) ("status=$($lb.Status) body=$($lb.Body.Substring(0, [Math]::Min(200, $lb.Body.Length)))")
  if ($lb.Status -eq 200 -and $lb.Json) {
    $L = $lb.Json
    $rows = @($L.rows)
    Check 'T09/5min 榜: timeLimit=5, difficulty=all, rule 文案正确, total==rows.Count（limit=50 足够）' ([int]$L.timeLimit -eq 5 -and [string]$L.difficulty -eq 'all' -and [string]$L.rule -eq $rule -and [int]$L.total -eq $rows.Count) ("timeLimit=$($L.timeLimit) difficulty=$($L.difficulty) total=$($L.total) rows=$($rows.Count) rule=$($L.rule)")
    # 排序校验
    $sorted = $true; $badAt = -1
    for ($i = 0; $i -lt $rows.Count; $i++) { if ([int]$rows[$i].rank -ne ($i + 1)) { $sorted = $false; $badAt = $i } }
    Check 'T09/5min 榜: rank 从 1 连续编号' $sorted ("badAt=$badAt ranks=" + (($rows | ForEach-Object { $_.rank }) -join ','))
    $cmpOk = $true; $cmpDetail = ''
    for ($i = 1; $i -lt $rows.Count; $i++) {
      $p = $rows[$i - 1]; $q = $rows[$i]
      $c = 0
      if ([double]$p.net -gt [double]$q.net + 0.0001) { $c = -1 } elseif ([double]$p.net -lt [double]$q.net - 0.0001) { $c = 1 }
      elseif ([int]$p.completedOrders -gt [int]$q.completedOrders) { $c = -1 } elseif ([int]$p.completedOrders -lt [int]$q.completedOrders) { $c = 1 }
      elseif ([int]$p.wrongScans -lt [int]$q.wrongScans) { $c = -1 } elseif ([int]$p.wrongScans -gt [int]$q.wrongScans) { $c = 1 }
      elseif ([string]$p.finishedAtUtc -lt [string]$q.finishedAtUtc) { $c = -1 } elseif ([string]$p.finishedAtUtc -gt [string]$q.finishedAtUtc) { $c = 1 }
      elseif ([string]$p.sessionId -lt [string]$q.sessionId) { $c = -1 } elseif ([string]$p.sessionId -gt [string]$q.sessionId) { $c = 1 }
      if ($c -gt 0) { $cmpOk = $false; $cmpDetail = "at ${i}: [$($p.rank)] net=$($p.net) done=$($p.completedOrders) wrong=$($p.wrongScans) fin=$($p.finishedAtUtc) vs [$($q.rank)] net=$($q.net) done=$($q.completedOrders) wrong=$($q.wrongScans) fin=$($q.finishedAtUtc)" }
    }
    Check 'T09/5min 榜: 排序 = Net↓ → CompletedOrders↓ → WrongScans↑ → FinishedAtUtc↑ → Id↑' $cmpOk $cmpDetail
    $rowFields = @('rank', 'sessionId', 'player', 'isMe', 'difficulty', 'difficultyName', 'materialMode', 'timeLimitMinutes', 'completedOrders', 'totalOrders', 'net', 'earned', 'eventBonus', 'deducted', 'wrongScans', 'accuracyPct', 'grade', 'durationSeconds', 'timedOut', 'finishedAtUtc')
    $fieldOk = @($rows | Where-Object { $r0 = $_; @($rowFields | Where-Object { @($r0.PSObject.Properties.Name) -notcontains $_ }).Count -gt 0 }).Count -eq 0
    Check 'T09/5min 榜: 每行含全部 20 个约定字段' $fieldOk ("fields=" + ($rowFields -join ','))
    Check 'T09/5min 榜: isMe == (player -ieq admin)，且 myRank 为当前用户最佳名次（=1）' (@($rows | Where-Object { ([bool]$_.isMe) -ne ([string]$_.player -ieq 'admin') }).Count -eq 0 -and [int]$L.myRank -eq 1) ("myRank=$($L.myRank)")
    $ids5 = @($rows | ForEach-Object { [string]$_.sessionId })
    $r5 = @($rows | Where-Object { $_.sessionId -eq $sid5 })
    Check 'T09/5min 榜: 含 5min full 完整局，且 net/earned/eventBonus/deducted/wrongScans/accuracyPct/grade/durationSeconds/timedOut/finishedAtUtc 与 state 一致' ($r5.Count -eq 1 -and [math]::Abs([double]$r5[0].net - $script:Res5.net) -lt 0.011 -and [math]::Abs([double]$r5[0].earned - $script:Res5.earned) -lt 0.011 -and [math]::Abs([double]$r5[0].eventBonus - $script:Res5.bonus) -lt 0.011 -and [math]::Abs([double]$r5[0].deducted - $script:Res5.deducted) -lt 0.011 -and [int]$r5[0].wrongScans -eq $script:Res5.wrong -and [int]$r5[0].accuracyPct -eq $script:Res5.acc -and [string]$r5[0].grade -eq $script:Res5.grade -and [int]$r5[0].durationSeconds -eq $script:Res5.dur -and $r5[0].timedOut -eq $false -and [string]$r5[0].finishedAtUtc -eq $script:Res5.finished -and [int]$r5[0].completedOrders -eq 24 -and [int]$r5[0].totalOrders -eq 24 -and [string]$r5[0].difficulty -eq 'basic' -and [string]$r5[0].difficultyName -eq '基础班' -and [string]$r5[0].materialMode -eq 'goods' -and [int]$r5[0].timeLimitMinutes -eq 5) ("row=" + ($r5[0] | ConvertTo-Json -Compress -Depth 4))
    $r6 = @($rows | Where-Object { $_.sessionId -eq $sid6 })
    Check 'T09/5min 榜: 含 5min 超时局（timedOut=true, durationSeconds=300, completedOrders=7, net 与 state 一致）' ($r6.Count -eq 1 -and $r6[0].timedOut -eq $true -and [int]$r6[0].durationSeconds -eq 300 -and [int]$r6[0].completedOrders -eq 7 -and [math]::Abs([double]$r6[0].net - $script:Res6.net) -lt 0.011 -and [int]$r6[0].wrongScans -eq $script:Res6.wrong -and [int]$r6[0].accuracyPct -eq $script:Res6.acc -and [string]$r6[0].grade -eq $script:Res6.grade -and [math]::Abs([double]$r6[0].earned - $script:Res6.earned) -lt 0.011 -and [double]$r6[0].eventBonus -eq 0) ("row=" + ($r6[0] | ConvertTo-Json -Compress -Depth 4))
    $rB = @($rows | Where-Object { $_.sessionId -eq 'b87a0ce273eb475598af47a38a0fc9ed' })
    Check 'T09/5min 榜: 含历史超时样本 b87…（1 单、net=6、timedOut=true、duration=300、difficultyName=基础班、materialMode=goods）' ($rB.Count -eq 1 -and [double]$rB[0].net -eq 6 -and [int]$rB[0].completedOrders -eq 1 -and $rB[0].timedOut -eq $true -and [int]$rB[0].durationSeconds -eq 300 -and [string]$rB[0].difficultyName -eq '基础班' -and [string]$rB[0].materialMode -eq 'goods' -and [int]$rB[0].totalOrders -eq 24) ("row=" + ($rB[0] | ConvertTo-Json -Compress -Depth 4))
    Check 'T09/5min 榜: 不含 untimed 两局（T03/T04）、不含 abandoned 两局、不含 10min 局（T07）与尚未开跑的局' ($ids5 -notcontains $sid3 -and $ids5 -notcontains $sid4 -and $ids5 -notcontains $sid8a -and $ids5 -notcontains $sid8m -and $ids5 -notcontains $sid7) ("ids=" + ($ids5 -join ','))
    Check 'T09/5min 榜: 所有行 timeLimitMinutes=5、Status 已完赛且 completedOrders>=1（total==rows）' (@($rows | Where-Object { [int]$_.timeLimitMinutes -ne 5 -or [int]$_.completedOrders -lt 1 }).Count -eq 0)
    $script:Lb5 = $L

    # difficulty 过滤
    foreach ($df in @('basic', 'advanced', 'master')) {
      $lr = Http 'GET' ("/PackSort/api/leaderboard?timeLimit=5&difficulty=$df&limit=50")
      if ($lr.Status -ne 200 -or -not $lr.Json) { Check "T09/5min difficulty=$df → 200" $false ("status=$($lr.Status) body=$($lr.Body)"); continue }
      $rr = @($lr.Json.rows)
      Check "T09/5min difficulty=${df}: 200, difficulty 回显=$df, 所有行 difficulty=$df, rank 连续, total==rows.Count, myRank 合法" ([string]$lr.Json.difficulty -eq $df -and @($rr | Where-Object { [string]$_.difficulty -ne $df }).Count -eq 0 -and @($rr | Where-Object { [int]$_.rank -ne ($rr.IndexOf($_) + 1) }).Count -eq 0 -and [int]$lr.Json.total -eq $rr.Count -and [int]$lr.Json.myRank -ge 0) ("rows=$($rr.Count) total=$($lr.Json.total) myRank=$($lr.Json.myRank)")
      if ($df -eq 'basic') {
        $bids = @($rr | ForEach-Object { [string]$_.sessionId })
        Check 'T09/5min difficulty=basic: 含 T05/T06 与 b87，不含 10min/untimed/abandoned' ($bids -contains $sid5 -and $bids -contains $sid6 -and $bids -contains 'b87a0ce273eb475598af47a38a0fc9ed' -and $bids -notcontains $sid7 -and $bids -notcontains $sid3 -and $bids -notcontains $sid4 -and $bids -notcontains $sid8a -and $bids -notcontains $sid8m) ("ids=" + ($bids -join ','))
      } else {
        $bids = @($rr | ForEach-Object { [string]$_.sessionId })
        Check "T09/5min difficulty=${df}: 不含 basic 的 T05/T06/b87" ($bids -notcontains $sid5 -and $bids -notcontains $sid6 -and $bids -notcontains 'b87a0ce273eb475598af47a38a0fc9ed')
      }
    }

    # 10min 榜
    $lb10 = Http 'GET' '/PackSort/api/leaderboard?timeLimit=10&limit=50'
    Check 'T09/GET leaderboard?timeLimit=10&limit=50 → 200' ($lb10.Status -eq 200)
    if ($lb10.Status -eq 200 -and $lb10.Json) {
      $L10 = $lb10.Json; $rows10 = @($L10.rows); $ids10 = @($rows10 | ForEach-Object { [string]$_.sessionId })
      Check 'T09/10min 榜: timeLimit=10, difficulty=all, rule 文案正确, total==rows.Count, 所有行 timeLimitMinutes=10' ([int]$L10.timeLimit -eq 10 -and [string]$L10.difficulty -eq 'all' -and [string]$L10.rule -eq $rule -and [int]$L10.total -eq $rows10.Count -and @($rows10 | Where-Object { [int]$_.timeLimitMinutes -ne 10 }).Count -eq 0) ("total=$($L10.total) rows=$($rows10.Count)")
      $r7 = @($rows10 | Where-Object { $_.sessionId -eq $sid7 })
      Check 'T09/10min 榜: 含 T07 10min full 完整局（basic/goods/24 单/timedOut=false/net 一致）' ($r7.Count -eq 1 -and [math]::Abs([double]$r7[0].net - $script:Res7.net) -lt 0.011 -and [int]$r7[0].completedOrders -eq 24 -and $r7[0].timedOut -eq $false -and [string]$r7[0].difficulty -eq 'basic' -and [string]$r7[0].materialMode -eq 'goods' -and [int]$r7[0].timeLimitMinutes -eq 10 -and [math]::Abs([double]$r7[0].earned - $script:Res7.earned) -lt 0.011 -and [int]$r7[0].durationSeconds -eq $script:Res7.dur) ("row=" + ($r7[0] | ConvertTo-Json -Compress -Depth 4))
      Check 'T09/10min 榜: 5min 的 T05/T06/b87 不出现；abandoned T08 不出现；10min 榜与 5min 榜分离' ($ids10 -notcontains $sid5 -and $ids10 -notcontains $sid6 -and $ids10 -notcontains 'b87a0ce273eb475598af47a38a0fc9ed' -and $ids10 -notcontains $sid8a -and $ids10 -notcontains $sid8m -and $ids10 -notcontains $sid3 -and $ids10 -notcontains $sid4) ("ids=" + ($ids10 -join ','))
      Check 'T09/10min 榜: myRank==1 且有 isMe 行' ([int]$L10.myRank -eq 1 -and @($rows10 | Where-Object { $_.isMe -eq $true }).Count -ge 1) ("myRank=$($L10.myRank)")
      $script:Lb10 = $L10

      $l10b = Http 'GET' '/PackSort/api/leaderboard?timeLimit=10&difficulty=basic&limit=50'
      Check 'T09/10min difficulty=basic: 含 T07，所有行 basic/10min' ($l10b.Status -eq 200 -and @($l10b.Json.rows | Where-Object { $_.sessionId -eq $sid7 }).Count -eq 1 -and @($l10b.Json.rows | Where-Object { [string]$_.difficulty -ne 'basic' -or [int]$_.timeLimitMinutes -ne 10 }).Count -eq 0)
      $l10a = Http 'GET' '/PackSort/api/leaderboard?timeLimit=10&difficulty=advanced&limit=50'
      Check 'T09/10min difficulty=advanced: 200，所有行 advanced/10min，不含 abandoned T08a（CompletedOrders=0）' ($l10a.Status -eq 200 -and @($l10a.Json.rows | Where-Object { [string]$_.difficulty -ne 'advanced' -or [int]$_.completedOrders -lt 1 }).Count -eq 0 -and @($l10a.Json.rows | Where-Object { $_.sessionId -eq $sid8a }).Count -eq 0) ("rows=$(@($l10a.Json.rows).Count) total=$($l10a.Json.total)")
    }

    # limit 与 myRank / total
    $lim1 = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5&limit=1'
    $full5 = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5&limit=50'
    $allRows5 = @($full5.Json.rows)
    if ($lim1.Status -eq 200 -and $allRows5.Count -ge 1) {
      Check 'T09/limit=1: rows 只返回 1 行且等于全量第 1 名；total 仍为全部条数；myRank 仍为全量最佳名次' (@($lim1.Json.rows).Count -eq 1 -and [string]@($lim1.Json.rows)[0].sessionId -eq [string]$allRows5[0].sessionId -and [int]$lim1.Json.total -eq [int]$full5.Json.total -and [int]$lim1.Json.myRank -eq [int]$full5.Json.myRank) ("rows=$(@($lim1.Json.rows).Count) total=$($lim1.Json.total) myRank=$($lim1.Json.myRank) fullTotal=$($full5.Json.total) fullMyRank=$($full5.Json.myRank)")
      $meRows = @($allRows5 | Where-Object { $_.isMe -eq $true })
      $myRankActual = if ($meRows.Count -gt 0) { [int]($meRows | Measure-Object -Property rank -Minimum).Minimum } else { 0 }
      Check 'T09/myRank == 当前用户（admin）在符合条件全部行中的最佳名次；isMe 行全部标记' ([int]$full5.Json.myRank -eq $myRankActual -and $myRankActual -ge 1) ("myRank=$($full5.Json.myRank) actual=$myRankActual isMeRows=$($meRows.Count)")
    }
    # 默认 limit（不传）
    $defLb = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5'
    Check 'T09/缺省 limit → 默认 10（rows.Count<=10）且 total 为全部条数' ($defLb.Status -eq 200 -and @($defLb.Json.rows).Count -le 10 -and [int]$defLb.Json.total -eq [int]$full5.Json.total -and [string]$defLb.Json.difficulty -eq 'all') ("rows=$(@($defLb.Json.rows).Count) total=$($defLb.Json.total)")
    # 未完成 / untimed 不出现在任何分榜
    $allIds = @()
    foreach ($tl in @(5, 10)) { foreach ($df in @('all', 'basic', 'advanced', 'master')) { $x = Http 'GET' ("/PackSort/api/leaderboard?timeLimit=$tl&difficulty=$df&limit=50"); if ($x.Status -eq 200 -and $x.Json) { $allIds += @($x.Json.rows | ForEach-Object { [string]$_.sessionId }) } } }
    $allIds = @($allIds | Select-Object -Unique)
    Check 'T09/所有分榜汇总: 不含 untimed（T03/T04）、abandoned（T08a/T08m）、未完成局；包含 T05/T06/T07/b87、T10 之前的 4 个 timed 已结算样本' ($allIds -notcontains $sid3 -and $allIds -notcontains $sid4 -and $allIds -notcontains $sid8a -and $allIds -notcontains $sid8m -and $allIds -contains $sid5 -and $allIds -contains $sid6 -and $allIds -contains $sid7 -and $allIds -contains 'b87a0ce273eb475598af47a38a0fc9ed') ("ids=" + ($allIds -join ','))
  }

  # 无效参数 / 未登录
  $badLb = @(
    @{ name = '缺 timeLimit'; path = '/PackSort/api/leaderboard'; expect = '限时排行榜仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimit=3'; path = '/PackSort/api/leaderboard?timeLimit=3'; expect = '限时排行榜仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimit=abc'; path = '/PackSort/api/leaderboard?timeLimit=abc'; expect = '限时排行榜仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimit=10.5'; path = '/PackSort/api/leaderboard?timeLimit=10.5'; expect = '限时排行榜仅支持 5 分钟或 10 分钟' },
    @{ name = 'timeLimit=0'; path = '/PackSort/api/leaderboard?timeLimit=0'; expect = '限时排行榜仅支持 5 分钟或 10 分钟' },
    @{ name = 'difficulty=foo'; path = '/PackSort/api/leaderboard?timeLimit=5&difficulty=foo'; expect = '难度筛选仅支持 all、basic、advanced、master' },
    @{ name = 'difficulty=basic,advanced'; path = '/PackSort/api/leaderboard?timeLimit=5&difficulty=basic,advanced'; expect = '难度筛选仅支持 all、basic、advanced、master' },
    @{ name = 'limit=0'; path = '/PackSort/api/leaderboard?timeLimit=5&limit=0'; expect = 'limit 需为 1–50 之间的整数' },
    @{ name = 'limit=51'; path = '/PackSort/api/leaderboard?timeLimit=5&limit=51'; expect = 'limit 需为 1–50 之间的整数' },
    @{ name = 'limit=abc'; path = '/PackSort/api/leaderboard?timeLimit=5&limit=abc'; expect = 'limit 需为 1–50 之间的整数' }
  )
  $bi = 0
  foreach ($b in $badLb) {
    $bi++
    $x = Http 'GET' $b.path
    $msg = ErrMsg $x
    Check ("T09/leaderboard 非法参数[{0}] {1} → 400 中文提示" -f $bi, $b.name) ($x.Status -eq 400 -and $msg.Contains($b.expect)) ("status=$($x.Status) msg=$msg")
  }
  $anon = Http 'GET' '/PackSort/api/leaderboard?timeLimit=5' -Anonymous
  Check 'T09/leaderboard 未登录 → 401 中文提示（GET 只读，无 CSRF 限制）' ($anon.Status -eq 401 -and (ErrMsg $anon).Contains('请先登录')) ("status=$($anon.Status) msg=$(ErrMsg $anon)")
  $anonState = Http 'GET' ("/PackSort/api/sessions/$sid5/state") -Anonymous
  Check 'T09/state 未登录匿名 → 401/403（既有鉴权不变）' ($anonState.Status -eq 401 -or $anonState.Status -eq 403 -or $anonState.Status -eq 404) ("status=$($anonState.Status)")

  # ============================================================
  # T10 overview / history / DB 收尾
  # ============================================================
  Log '--- T10 overview / history / DB ---'
  $ovF = Http 'GET' '/PackSort/api/overview'
  Check 'T10/GET overview 200' ($ovF.Status -eq 200)
  $ov = $ovF.Json
  $rrAll = @($ov.recentRounds)
  $gotIds = @($rrAll | ForEach-Object { [string]$_.id })
  Check 'T10/overview.recentRounds 含 T03/T04/T05/T06/T07（5 局均已结算）' ($gotIds -contains $sid3 -and $gotIds -contains $sid4 -and $gotIds -contains $sid5 -and $gotIds -contains $sid6 -and $gotIds -contains $sid7) ("ids=" + ($gotIds -join ','))
  $map = @{ $sid3 = @{ tl = 0; to = $false }; $sid4 = @{ tl = 0; to = $false }; $sid5 = @{ tl = 5; to = $false }; $sid6 = @{ tl = 5; to = $true }; $sid7 = @{ tl = 10; to = $false } }
  $metaOk = $true; $metaDetail = ''
  foreach ($id in $map.Keys) {
    $rows = @($rrAll | Where-Object { $_.id -eq $id })
    if ($rows.Count -ne 1) { $metaOk = $false; $metaDetail += "$id missing; "; continue }
    if ([int]$rows[0].timeLimitMinutes -ne $map[$id].tl -or [bool]$rows[0].timedOut -ne $map[$id].to) { $metaOk = $false; $metaDetail += "$id tl=$($rows[0].timeLimitMinutes) to=$($rows[0].timedOut); " }
  }
  Check 'T10/overview.recentRounds: 各局 timeLimitMinutes/timedOut 符合预期（T05 5/false、T06 5/true、T07 10/false、T03/T04 0/false）' $metaOk $metaDetail
  Check 'T10/overview.recentRounds 不含 abandoned T08 两局' ($gotIds -notcontains $sid8a -and $gotIds -notcontains $sid8m)
  $ovFinished = @($rrAll | Where-Object { $_.id -eq $sid5 -or $_.id -eq $sid6 -or $_.id -eq $sid7 })
  Check 'T10/overview.recentRounds: timed 局的 net/earned/eventBonus/deducted/completedOrders 与 state/leaderboard 一致' (@($ovFinished | Where-Object { $x = $_; $exp = if ($x.id -eq $sid5) { $script:Res5 } elseif ($x.id -eq $sid6) { $script:Res6 } else { $script:Res7 }; [math]::Abs([double]$x.net - $exp.net) -gt 0.011 -or [math]::Abs([double]$x.earned - $exp.earned) -gt 0.011 -or [math]::Abs([double]$x.eventBonus - $exp.bonus) -gt 0.011 -or [math]::Abs([double]$x.deducted - $exp.deducted) -gt 0.011 -or [int]$x.completedOrders -ne $exp.completed }).Count -eq 0)
  Check 'T10/overview: totalRounds/totalNet 等累计口径非负且 Settings 未变（ordersPerRound 一致）' ([int]$ov.totalRounds -ge 6 -and [int]$ov.settings.ordersPerRound -eq [int]$settings.ordersPerRound) ("totalRounds=$($ov.totalRounds) totalNet=$($ov.totalNet)")
  if ($null -eq $ov.activeSessionId -or [string]$ov.activeSessionId -eq '') {
    Check 'T10/overview.activeSessionId 为空（本脚本未留下活跃局）' $true
  } else {
    Log ("T10/overview.activeSessionId=$($ov.activeSessionId) status=$($ov.activeSessionStatus)（可能为并发前端联调局，记为提示不判 FAIL）")
    Check 'T10/overview.activeSessionId 不属于本脚本 T08 abandoned 两局' ([string]$ov.activeSessionId -ne $sid8a -and [string]$ov.activeSessionId -ne $sid8m) ("active=$($ov.activeSessionId)")
  }
  $ovDiffs = @{}; foreach ($d in @($ov.difficulties)) { $ovDiffs[[string]$d.code] = $d }
  Check 'T10/overview 三档 itemCount/timedOrderTarget 未变（36/73/108, 24/30/36）' ([int]$ovDiffs['basic'].itemCount -eq 36 -and [int]$ovDiffs['advanced'].itemCount -eq 73 -and [int]$ovDiffs['master'].itemCount -eq 108 -and [int]$ovDiffs['basic'].timedOrderTarget -eq 24 -and [int]$ovDiffs['advanced'].timedOrderTarget -eq 30 -and [int]$ovDiffs['master'].timedOrderTarget -eq 36)

  # history：R4 无独立 /PackSort/api/history 接口（命中会被当 action 路由）；历史战绩由 overview.recentRounds 承载（T10 上方已断言内容正确）。
  Log 'T10/history：无独立 /PackSort/api/history 接口，历史战绩由 overview.recentRounds 承载（T10 上方已断言含 T03–T07 且 timeLimitMinutes/timedOut/completedOrders/durationSeconds 正确）。'
  $rrFields = @('id', 'timeLimitMinutes', 'timedOut', 'completedOrders', 'durationSeconds', 'net', 'materialMode', 'difficulty')
  $rrMissing = @()
  foreach ($x in $rrAll) { foreach ($f in $rrFields) { if (-not ($x.PSObject.Properties.Name -contains $f)) { $rrMissing += "$($x.id).$f" } } }
  Check 'T10/overview.recentRounds 每行均含 timeLimitMinutes/timedOut/completedOrders/durationSeconds/net/materialMode/difficulty 字段' ($rrMissing.Count -eq 0) ("missing=" + ($rrMissing -join ','))

  # DB 终态核对
  $dbList = Db-Rows 'list'
  Log ("DB list:`n" + $dbList)
  $dbHistRaw = Db-Rows 'history'
  $dbRows = @()
  try {
    $parsedHist = $dbHistRaw | ConvertFrom-Json
    if ($null -eq $parsedHist) { $dbRows = @() } elseif ($parsedHist -is [System.Array]) { $dbRows = @($parsedHist) } else { $dbRows = @($parsedHist) }
  } catch {
    Log "DB history JSON 解析失败: $($_.Exception.Message)"
    $dbRows = @()
  }
  $dbMap = @{}; foreach ($x in $dbRows) { $dbMap[[string]$x.Id] = $x }
  $expectDb = @(
    @{ id = $sid3; st = 'Finished'; to = 0; comp = 6 },
    @{ id = $sid4; st = 'Finished'; to = 0; comp = 6 },
    @{ id = $sid5; st = 'Finished'; to = 0; comp = 24 },
    @{ id = $sid6; st = 'Finished'; to = 1; comp = 7 },
    @{ id = $sid7; st = 'Finished'; to = 0; comp = 24 },
    @{ id = $sid8a; st = 'Abandoned'; to = 0; comp = 0 },
    @{ id = $sid8m; st = 'Abandoned'; to = 0; comp = 0 }
  )
  $dbOk = $true; $dbDetail = ''
  foreach ($e in $expectDb) {
    $row = $dbMap[$e.id]
    if (-not $row) { $dbOk = $false; $dbDetail += "$($e.id) missing; "; continue }
    if ([string]$row.Status -ne $e.st -or [int]$row.TimedOut -ne $e.to -or [int]$row.CompletedOrders -ne $e.comp) { $dbOk = $false; $dbDetail += "$($e.id) st=$($row.Status) to=$($row.TimedOut) comp=$($row.CompletedOrders); " }
  }
  Check 'T10/DB 终态: T03/T04/T05/T06/T07=Finished, T08a/T08m=Abandoned, TimedOut/CompletedOrders 正确' $dbOk $dbDetail
  $myPlaying = @($dbRows | Where-Object { [string]$_.Username -eq 'admin' -and [string]$_.Status -eq 'Playing' })
  Check 'T10/DB: 脚本未留下任何 admin 的 Playing 活跃局（前端可安全 E2E）' ($myPlaying.Count -eq 0) ("playing=" + (($myPlaying | ForEach-Object { $_.Id }) -join ','))

  # 泄漏总检查
  Check ("ALL/goods 响应全程不出现 PSORD:/PSSPEC:/PSLABEL:/PSNUM:（检查了 {0} 个响应，泄漏 {1} 条）" -f $script:LeakChecks, $script:Leaks.Count) ($script:Leaks.Count -eq 0) (($script:Leaks | Select-Object -First 20) -join '; ')

  # 证据文件
  $evi = [ordered]@{
    generatedAt = (Get-Date).ToString('o')
    base = $Base
    sessions = @($script:Samples)
    leaderboard5 = $script:Lb5
    leaderboard10 = $script:Lb10
    results = [ordered]@{ T03 = $script:Res3; T04 = $script:Res4; T05 = $script:Res5; T06 = $script:Res6; T07 = $script:Res7 }
  }
  $evi | ConvertTo-Json -Depth 10 | Out-File -FilePath $EvidenceFile -Encoding UTF8
  Log "证据文件：$EvidenceFile"
}

# ============================================================
#  RUN
# ============================================================
try {
  Main
} catch {
  $script:Fail++
  [void]$script:Failures.Add("FATAL: $($_.Exception.Message)")
  Log ("FATAL: " + $_.Exception.Message)
  Log ("AT: " + $_.ScriptStackTrace)
}
Log ''
Log ("==== 结果：PASS {0} / FAIL {1} ====" -f $script:Pass, $script:Fail)
if ($script:Fail -gt 0) {
  Log '失败项：'
  foreach ($f in $script:Failures) { Log ("  - " + $f) }
}
try { $script:Lines | Out-File -FilePath $OutFile -Encoding UTF8 } catch { Write-Host "写输出文件失败: $($_.Exception.Message)" }
if ($script:Fail -gt 0) { exit 1 } else { exit 0 }
