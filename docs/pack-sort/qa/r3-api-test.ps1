param([string]$Base = 'http://127.0.0.1:5088')
$ErrorActionPreference = 'Stop'
$script:s = $null

function Login-Admin {
    $login = Invoke-WebRequest "$Base/Auth/Login" -SessionVariable s -UseBasicParsing
    $tok = [regex]::Match($login.Content, 'name="__RequestVerificationToken" type="hidden" value="([^"]+)"').Groups[1].Value
    if (-not $tok) { $tok = [regex]::Match($login.Content, 'name="__RequestVerificationToken" value="([^"]+)"').Groups[1].Value }
    $body = @{ username = 'admin'; password = 'admin123456'; __RequestVerificationToken = $tok }
    $null = Invoke-WebRequest "$Base/Auth/Login" -Method Post -Body $body -WebSession $s -UseBasicParsing
    $script:s = $s
}
function Api([string]$method, [string]$path, $body = $null) {
    $uri = "$Base/PackSort/api$path"
    if ($null -ne $body) {
        $json = $body | ConvertTo-Json -Depth 12 -Compress
        return Invoke-RestMethod -Method $method -Uri $uri -WebSession $script:s -ContentType 'application/json' -Body $json
    }
    return Invoke-RestMethod -Method $method -Uri $uri -WebSession $script:s
}
function New-Session([string]$difficulty, [string]$materialMode) {
    return Api POST "/sessions?difficulty=$difficulty&materialMode=$materialMode"
}
function Act-Order($sid, [string]$type, [string]$rawCode, $values = $null) {
    $payload = @{ type = $type; actionId = [guid]::NewGuid().ToString('N') }
    if ($script:activeKey) { $payload.key = $script:activeKey }
    if ($rawCode) { $payload.rawCode = $rawCode }
    if ($null -ne $values) { $payload.values = $values }
    return Api POST "/sessions/$sid/action" $payload
}
function Get-Active($state) {
    $id = $state.activeOrderId
    if (-not $id) { return $null }
    return ($state.orders | Where-Object { $_.id -eq $id } | Select-Object -First 1)
}
# 规则复算（与 PackSortCatalog.Recommend 对齐）：专用包装按 PackCode；其余按 state.specs 顺序选首个可装下的标准箱
function Get-RecommendSpec($specs, $order) {
    $packMap = @{ tablet = 'PADDED'; ssd = 'PADDED'; poster = 'TUBE'; poster_roll = 'TUBE'; coffee = 'BAG'; certificates = 'DOC'; icecream = 'COOL'; ring = 'GIFT'; figure = 'LUX'; powerstation = 'HAZ' }
    if ($packMap.ContainsKey([string]$order.sku)) {
        return ($specs | Where-Object { $_.code -eq $packMap[[string]$order.sku] } | Select-Object -First 1)
    }
    $dims = @($order.dimsCm | ForEach-Object { [double]$_ } | Sort-Object)
    $weight = [double]$order.weightKg
    $standard = @('XS', 'S', 'BAG', 'DOC', 'M', 'L', 'XL', 'XXL', 'CRATE', 'MEGA')
    foreach ($sp in $specs) {
        if ($sp.code -notin $standard) { continue }
        $b = @($sp.dimsCm | ForEach-Object { [double]$_ } | Sort-Object)
        if (($dims[0] + 1 -le $b[0]) -and ($dims[1] + 1 -le $b[1]) -and ($dims[2] + 1 -le $b[2]) -and ($weight -le [double]$sp.maxWeightKg)) {
            return $sp
        }
    }
    $fallback = $specs | Where-Object { $_.code -in $standard } | Select-Object -Last 1
    if (-not $fallback) { throw "no spec fits order $($order.orderNo)" }
    return $fallback
}
function Add-Events($bag, $res) {
    if ($res.events) { foreach ($e in $res.events) { $bag.Add($e) | Out-Null } }
    elseif ($res.event) { $bag.Add($res.event) | Out-Null }
}
function Run-Full($difficulty, $materialMode, [bool]$failAudit = $false) {
    $created = New-Session $difficulty $materialMode
    $sid = $created.sessionId
    $script:activeKey = $created.scannerKey
    $join = Api POST '/scan/join' @{ roomCode = $created.roomCode; key = $created.scannerKey }
    $state = $join.state
    $eventsAll = New-Object System.Collections.ArrayList
    $auditFailed = $false
    $orderTrail = @()
    Write-Host "=== RUN $difficulty / $materialMode  session=$sid room=$($created.roomCode) orders=$($state.orders.Count) specs=$($state.specs.Count) labels=$($state.allLabels.Count) plannedEvents=$($state.plannedIncidentCount) material=$($state.materialMode) ==="
    Write-Host ("  order specs: " + (($state.orders | ForEach-Object { "$($_.seq):$($_.spec)" }) -join ' '))
    if ($state.materialMode -ne $materialMode) { throw "materialMode mismatch" }
    $guard = 0
    while ($state.status -eq 'Playing' -and $guard -lt 120) {
        $guard++
        $order = Get-Active $state
        if (-not $order) { throw 'no active order during Playing' }
        $seq = $order.seq
        switch ($order.stage) {
            'awaiting_order' {
                $res = Act-Order $sid 'scan' $order.barcode
                Add-Events $eventsAll $res | Out-Null; $state = $res.state
                $ai = $state.activeIncident
                if ($ai) { Write-Host "  [order $seq] EVENT active: $($ai.type) / $($ai.title) / bonus=$($ai.bonus) / deadline=$($ai.deadlineSeconds)s" }
            }
            'awaiting_spec' {
                $specCode = $order.spec
                $hidden = [string]::IsNullOrEmpty($specCode)
                if ($hidden) { $specCode = (Get-RecommendSpec $state.specs $order).code }
                $res = Act-Order $sid 'scan' "PSSPEC:$specCode"
                Add-Events $eventsAll $res | Out-Null; $state = $res.state
                if ($hidden) { Write-Host "  [order $seq] hidden-spec judged: $specCode -> $($res.outcome)" }
            }
            'awaiting_labels' {
                $order = Get-Active $state
                $next = $order.labelDefs | Where-Object { $_.id -notin $order.acceptedLabels } | Select-Object -First 1
                if (-not $next) { throw "awaiting_labels but no pending labels (order $seq)" }
                $res = Act-Order $sid 'scan' "PSLABEL:$($next.id)"
                Add-Events $eventsAll $res | Out-Null; $state = $res.state
                $ne = @($res.events | Where-Object { $_.type -in @('event_alert','event_bonus','event_fail') })
                foreach ($e in $ne) { Write-Host "  [order $seq] after label $($next.id): $($e.type) $($e.title) amount=$($e.amount)" }
            }
            'awaiting_numeric' {
                if ($failAudit -and -not $auditFailed -and $state.activeIncident -and $state.activeIncident.type -eq 'audit') {
                    # 故意扫一个错误标签，让 VIP 巡检失败（并验证 event_fail）
                    $auditFailed = $true
                    $res = Act-Order $sid 'scan' 'PSLABEL:HAZMAT'   # 大师班专属标签，进阶班必然无效
                    Add-Events $eventsAll $res | Out-Null; $state = $res.state
                    $ne = @($res.events | Where-Object { $_.type -in @('event_alert','event_bonus','event_fail') })
                    foreach ($e in $ne) { Write-Host "  [order $seq] deliberate wrong scan: $($e.type) $($e.title) / $($e.message)" }
                    continue
                }
                $values = @{}
                foreach ($f in $order.numericFields) { $values[$f.key] = [string]$f.value }
                $res = Act-Order $sid 'numeric' $null $values
                Add-Events $eventsAll $res | Out-Null; $state = $res.state
                $ne = @($res.events | Where-Object { $_.type -in @('event_alert','event_bonus','event_fail','settled') })
                foreach ($e in $ne) { Write-Host "  [order $seq] numeric done: $($e.type) $($e.title) amount=$($e.amount)" }
            }
            default { throw "unexpected stage $($order.stage)" }
        }
    }
    if ($guard -ge 120) { throw 'guard exceeded' }
    if ($state.status -ne 'Finished') { throw "run did not finish: status=$($state.status)" }
    $inc = @($state.incidents)
    Write-Host ("  FINISHED: grade=$($state.grade) earned=$($state.earned) eventBonus=$($state.eventBonus) deducted=$($state.deducted) net=$($state.net) eventCount=$($state.eventCount) completed=$($state.completedOrders)/$($state.totalOrders)")
    Write-Host ("  incidents: " + (($inc | ForEach-Object { "$($_.seq):$($_.type):$($_.status):$($_.awarded)" }) -join ' '))
    foreach ($e in $eventsAll) {
        if ($e.type -in @('event_alert','event_bonus','event_fail')) {
            $rawHit = $e.message -match 'PSSPEC:|PSLABEL:|PSNUM:|PSORD:'
            Write-Host ("  EVENT $($e.type)/$($e.outcome) [raw=$rawHit] $($e.title) | $($e.message) | amount=$($e.amount)")
            if ($rawHit) { throw "raw code leaked in event message" }
        }
    }
    return [pscustomobject]@{ sessionId = $sid; room = $created.roomCode; state = $state; incidents = $inc; events = $eventsAll }
}

function Test-MaterialMode {
    $c = New-Session 'basic' 'physical'
    $script:activeKey = $c.scannerKey
    $join = Api POST '/scan/join' @{ roomCode = $c.roomCode; key = $c.scannerKey }
    $s = $join.state
    Write-Host "=== MATERIAL physical: session=$($c.sessionId) material=$($s.materialMode) orders=$($s.orders.Count) ==="
    $o = Get-Active $s
    $r = Act-Order $c.sessionId 'scan' $o.barcode
    Write-Host "  physical order scan -> $($r.outcome) stage=$((Get-Active $r.state).stage)"
    $r2 = Act-Order $c.sessionId 'scan' ("PSSPEC:" + (Get-Active $r.state).spec)
    Write-Host "  physical spec scan -> $($r2.outcome) stage=$((Get-Active $r2.state).stage)"
    $ab = Api POST "/sessions/$($c.sessionId)/abandon"
    Write-Host "  abandoned: $($ab.ok) status=$($ab.state.status)"
}

Login-Admin
$ov = Api GET '/overview'
Write-Host ("LOGIN ok user=$($ov.username) rates16=" + (@($ov.settings.PSObject.Properties.Name | Where-Object { $_ -like 'pieceRate*' }).Count) + " active=$($ov.activeSessionId) status=$($ov.activeSessionStatus)")
$diffInfo = $ov.difficulties | ForEach-Object { $d = $_; "$($d.code):$($d.name)/$($d.orderCount)orders/$($d.specCount)specs/$($d.labelCount)labels/unlocked=$($d.unlocked)" }
Write-Host ("DIFFS " + ($diffInfo -join ' | '))

$basic = Run-Full 'basic' 'digital'
$adv = Run-Full 'advanced' 'digital'
$advFail = Run-Full 'advanced' 'digital' $true
Test-MaterialMode
$master = Run-Full 'master' 'digital'

$ov2 = Api GET '/overview'
Write-Host ("OVERVIEW after: rounds=$($ov2.totalRounds) totalEventBonus=$($ov2.totalEventBonus) totalEventCount=$($ov2.totalEventCount) active='$($ov2.activeSessionId)'")
if ($ov2.recentRounds) { foreach ($h in $ov2.recentRounds) { Write-Host "  hist $($h.difficulty) mat=$($h.materialMode) grade=$($h.grade) net=$($h.net) ev=$($h.eventBonus)/$($h.eventCount)" } }

# 汇总断言
$fails = @()
function Check($name, $cond) { if ($cond) { Write-Host "PASS $name" } else { Write-Host "FAIL $name"; $script:fails += $name } }
Check 'basic 6 orders' ($basic.state.totalOrders -eq 6)
Check 'basic finished S' ($basic.state.grade -eq 'S')
Check 'basic events success' ((@($basic.incidents | Where-Object { $_.status -eq 'success' })).Count -eq 2)
Check 'basic eventBonus > 0' ([decimal]$basic.state.eventBonus -gt 0)
Check 'basic net formula' ([decimal]$basic.state.net -eq ([decimal]$basic.state.earned + [decimal]$basic.state.eventBonus - [decimal]$basic.state.deducted))
Check 'advanced 8 orders' ($adv.state.totalOrders -eq 8)
Check 'advanced finished S' ($adv.state.grade -eq 'S')
Check 'advanced events 4 success' ((@($adv.incidents | Where-Object { $_.status -eq 'success' })).Count -eq 4)
Check 'advanced net formula' ([decimal]$adv.state.net -eq ([decimal]$adv.state.earned + [decimal]$adv.state.eventBonus - [decimal]$adv.state.deducted))
Check 'advanced audit-ok' ((@($adv.incidents | Where-Object { $_.type -eq 'audit' -and $_.status -eq 'success' })).Count -eq 1)
Check 'advanced-fail has failed audit' ((@($advFail.incidents | Where-Object { $_.type -eq 'audit' -and $_.status -eq 'failed' })).Count -eq 1)
Check 'advanced-fail event_fail fired' ((@($advFail.events | Where-Object { $_.type -eq 'event_fail' })).Count -ge 1)
Check 'master 10 orders' ($master.state.totalOrders -eq 10)
Check 'master finished S' ($master.state.grade -eq 'S')
Check 'master 5 events success' ((@($master.incidents | Where-Object { $_.status -eq 'success' })).Count -eq 5)
Check 'master net formula' ([decimal]$master.state.net -eq ([decimal]$master.state.earned + [decimal]$master.state.eventBonus - [decimal]$master.state.deducted))
Check 'overview totalEventBonus matches' ([decimal]$ov2.totalEventBonus -eq ([decimal]$basic.state.eventBonus + [decimal]$adv.state.eventBonus + [decimal]$advFail.state.eventBonus + [decimal]$master.state.eventBonus))
if ($fails.Count -gt 0) { Write-Host "RESULT FAILED: $($fails -join ', ')"; exit 1 } else { Write-Host 'RESULT ALL PASSED' }
