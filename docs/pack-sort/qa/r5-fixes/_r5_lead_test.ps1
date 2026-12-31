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
    if ($null -ne $body) { $json = $body | ConvertTo-Json -Depth 12 -Compress; return Invoke-RestMethod -Method $method -Uri $uri -WebSession $script:s -ContentType 'application/json' -Body $json }
    return Invoke-RestMethod -Method $method -Uri $uri -WebSession $script:s
}
function Act($sid, [string]$type, [string]$rawCode = $null, $values = $null, [string]$key = $null) {
    $payload = @{ type = $type; actionId = [guid]::NewGuid().ToString('N') }
    if ($key) { $payload.key = $key }
    if ($rawCode) { $payload.rawCode = $rawCode }
    if ($null -ne $values) { $payload.values = $values }
    return Api POST "/sessions/$sid/action" $payload
}
function Active($state) { $id = $state.activeOrderId; if (-not $id) { return $null }; return ($state.orders | Where-Object { $_.id -eq $id } | Select-Object -First 1) }
$script:packMap = @{ tablet = 'PADDED'; ssd = 'PADDED'; poster = 'TUBE'; poster_roll = 'TUBE'; coffee = 'BAG'; certificates = 'DOC'; icecream = 'COOL'; ring = 'GIFT'; figure = 'LUX'; powerstation = 'HAZ' }
$script:newMap = @{}
$gjson = Get-Content (Join-Path $PSScriptRoot 'round4_goods.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($x in $gjson.new) { $script:newMap[[string]$x.sku] = [string]$x.targetSpec }
function Target-Spec($state, $order) {
    $sku = [string]$order.sku
    if ($script:newMap.ContainsKey($sku)) { return $script:newMap[$sku] }
    if ($script:packMap.ContainsKey($sku)) { return $script:packMap[$sku] }
    $dims = @($order.dimsCm | ForEach-Object { [double]$_ } | Sort-Object); $weight = [double]$order.weightKg
    $standard = @('XS', 'S', 'BAG', 'DOC', 'M', 'L', 'XL', 'XXL', 'CRATE', 'MEGA')
    foreach ($sp in $state.specs) {
        if ($sp.code -notin $standard) { continue }
        $b = @($sp.dimsCm | ForEach-Object { [double]$_ } | Sort-Object)
        if (($dims[0] + 1 -le $b[0]) -and ($dims[1] + 1 -le $b[1]) -and ($dims[2] + 1 -le $b[2]) -and ($weight -le [double]$sp.maxWeightKg)) { return [string]$sp.code }
    }
    return 'MEGA'
}
$script:fail = 0; $script:pass = 0
function Check([string]$name, [bool]$cond, [string]$info = '') { if ($cond) { $script:pass++; Write-Host "PASS $name $info" } else { $script:fail++; Write-Host "FAIL $name $info" } }

Login-Admin
Write-Host '=== T1 goods basic: scan goods -> awaiting_spec; wrong pick; right pick; labels; numeric/done ==='
$cr = Api POST '/sessions?difficulty=basic&materialMode=goods&timeLimitMinutes=0'
$sid = $cr.sessionId; $key = $cr.scannerKey
$j = Api POST '/scan/join' @{ roomCode = $cr.roomCode; key = $key }
$st = $j.state; $o = Active $st
Check 'T1.0 lobby->playing goods' ($st.status -eq 'Playing' -and $st.materialMode -eq 'goods' -and $st.difficulty -eq 'basic') "orders=$($st.orders.Count) activeStage=$($o.stage)"
Check 'T1.1 active starts awaiting_order' ($o.stage -eq 'awaiting_order') "stage=$($o.stage) sku=$($o.sku)"
Check 'T1.2 order barcode stripped' ([string]::IsNullOrEmpty($o.barcode) -and [string]::IsNullOrEmpty($o.requiredSpecBarcode) -and [string]::IsNullOrEmpty($o.requiredSpecBarcodeUrl)) "barcode='$($o.barcode)' specBar='$($o.requiredSpecBarcode)'"
Check 'T1.3 goodsBarcode present' ($o.goodsBarcode -eq ('PSSKU:' + $o.sku) -and $o.goodsBarcodeUrl -like '/PackSort/Barcode*') "goodsBarcode=$($o.goodsBarcode) url=$($o.goodsBarcodeUrl)"
$r = Act $sid 'scan' $o.goodsBarcode $null $key
$st = $r.state; $o = Active $st
Check 'T1.4 scan goods -> awaiting_spec (NOT numeric/done)' ($o.stage -eq 'awaiting_spec' -and $st.status -eq 'Playing') "stage=$($o.stage) completed=$($st.completedOrders) net=$($st.net)"
Check 'T1.5 order_ok event only' (@($r.events | Where-Object { $_.type -eq 'order_ok' }).Count -eq 1 -and @($r.events | Where-Object { $_.type -in @('spec_ok','label_ok','order_completed') }).Count -eq 0) ("events=" + (($r.events | ForEach-Object { $_.type }) -join ','))
Check 'T1.6 no raw leak in events' (-not (($r.events | ConvertTo-Json -Depth 8) -match 'PSSKU:|PSSPEC:|PSLABEL:|PSNUM:'))

$r = Act $sid 'scan' $o.goodsBarcode $null $key
$st = $r.state; $o = Active $st
Check 'T1.7 duplicate goods sku ignored' ($o.stage -eq 'awaiting_spec' -and [int]$st.wrongScans -eq 0 -and [double]$st.deducted -eq 0) "stage=$($o.stage) wrong=$($st.wrongScans) deducted=$($st.deducted)"
$wrongSpec = if ($o.spec -eq 'XS') { 'XXL' } else { 'XS' }
$r = Act $sid 'scan' ('PSSPEC:' + $wrongSpec) $null $key
$st = $r.state; $o = Active $st
Check 'T1.8 click wrong carton -> penalty, still awaiting_spec' ($o.stage -eq 'awaiting_spec' -and [int]$st.wrongScans -eq 1 -and [double]$st.deducted -eq 2.0) "stage=$($o.stage) wrong=$($st.wrongScans) deducted=$($st.deducted) events=" + (($r.events | ForEach-Object { $_.type }) -join ',')
$r = Act $sid 'scan' ('PSSPEC:' + $o.spec) $null $key
$st = $r.state; $o = Active $st
$hasLabels = @($o.labels).Count -gt 0
if ($hasLabels) { Check 'T1.9 click right carton -> awaiting_labels' ($o.stage -eq 'awaiting_labels' -and @($o.acceptedLabels).Count -eq 0) "stage=$($o.stage) labels=$(@($o.labels) -join ',') spec=$($o.spec)"
  $labels = @($o.labels)
  for ($i = 0; $i -lt $labels.Count; $i++) {
    $r = Act $sid 'scan' ('PSLABEL:' + $labels[$i]) $null $key
    $st = $r.state; $o = Active $st
    if ($i -lt $labels.Count - 1) { Check "T1.10.$i label click accepted -> awaiting_labels" ($o.stage -eq 'awaiting_labels' -and @($o.acceptedLabels).Count -eq ($i + 1)) "accepted=$(@($o.acceptedLabels).Count)/$($labels.Count)" }
    else { $expectStage = if (@($o.numericFields).Count -gt 0) { 'awaiting_numeric' } else { 'Complete' }; Check 'T1.11 last label -> numeric or done' (($expectStage -eq 'Complete' -and $st.status -eq 'Completed') -or ($expectStage -eq 'awaiting_numeric' -and $o.stage -eq 'awaiting_numeric')) "stage=$($o.stage) status=$($st.status) numericFields=$(@($o.numericFields).Count)" }
  }
} else { Check 'T1.9 no labels -> numeric or done' ($o.stage -in @('awaiting_numeric','done')) "stage=$($o.stage)" }

# finish remaining orders to ensure full flow & settlement
if ($st.status -eq 'Playing') {
  $guard = 0
  while ($st.status -eq 'Playing' -and $guard -lt 30) {
    $guard++; $o = Active $st
    switch ($o.stage) {
      'awaiting_order' { $r = Act $sid 'scan' $o.goodsBarcode $null $key }
      'awaiting_spec' { $r = Act $sid 'scan' ('PSSPEC:' + $o.spec) $null $key }
      'awaiting_labels' { $acc = @($o.acceptedLabels); $next = @($o.labels | Where-Object { $acc -notcontains $_ })[0]; $r = Act $sid 'scan' ('PSLABEL:' + $next) $null $key }
      'awaiting_numeric' { $vals = @{}; foreach ($f in $o.numericFields) { $vals[$f.key] = [string]$f.value }; $r = Act $sid 'numeric' $null $vals $key }
      default { $r = Act $sid 'numeric' $null @{} $key }
    }
    $st = $r.state
  }
  Check 'T1.12 goods basic full flow completed' ($st.status -eq 'Finished') "orders=$($st.completedOrders)/$($st.totalOrders) net=$($st.net) earned=$($st.earned) bonus=$($st.eventBonus) deducted=$($st.deducted) grade=$($st.grade)"
  Check 'T1.13 settlement = earned+bonus-deducted' ([math]::Abs([double]$st.net - ([double]$st.earned + [double]$st.eventBonus - [double]$st.deducted)) -lt 0.011) "net=$($st.net)"
  $raw = ($st | ConvertTo-Json -Depth 12)
  Check 'T1.14 state raw PSSKU not in orders after finish (no active leak)' (-not ($raw -match '"goodsBarcode":"PSSKU')) 'ok'
}

Write-Host '=== T2 digital advanced: scan order -> awaiting_spec (not auto); PSSPEC -> labels; PSLABEL -> numeric/done; then full round ==='
$cr = Api POST '/sessions?difficulty=advanced&materialMode=digital&timeLimitMinutes=0'
$sid2 = $cr.sessionId; $key2 = $cr.scannerKey
$j = Api POST '/scan/join' @{ roomCode = $cr.roomCode; key = $key2 }; $st2 = $j.state; $o = Active $st2
Check 'T2.0 advanced digital auto mode' ($st2.difficulty -eq 'advanced' -and $st2.materialMode -eq 'digital') "orders=$($st2.orders.Count)"
$r = Act $sid2 'scan' ('PSORD:' + $o.orderNo) $null $key2; $st2 = $r.state; $o = Active $st2
Check 'T2.1 PSORD -> awaiting_spec (auto-judge)' ($o.stage -eq 'awaiting_spec') "stage=$($o.stage)"
Check 'T2.2 auto mode returns no server spec barcode' ([string]::IsNullOrEmpty($o.requiredSpecBarcode) -and [string]::IsNullOrEmpty($o.requiredSpecBarcodeUrl)) "specBar='$($o.requiredSpecBarcode)' url='$($o.requiredSpecBarcodeUrl)'"
$spec = Target-Spec $st2 $o
$r = Act $sid2 'scan' ('PSSPEC:' + $spec) $null $key2; $st2 = $r.state; $o = Active $st2
Check 'T2.3 PSSPEC (clicked carton) -> awaiting_labels' ($o.stage -eq 'awaiting_labels') "chosen=$spec stage=$($o.stage) labels=$(@($o.labels).Count) deducted=$($st2.deducted)"
$guard = 0
while ($st2.status -eq 'Playing' -and $guard -lt 60) {
  $guard++; $o = Active $st2
  switch ($o.stage) {
    'awaiting_order' { $r = Act $sid2 'scan' ('PSORD:' + $o.orderNo) $null $key2 }
    'awaiting_spec' { $r = Act $sid2 'scan' ('PSSPEC:' + (Target-Spec $st2 $o)) $null $key2 }
    'awaiting_labels' { $acc = @($o.acceptedLabels); $next = @($o.labels | Where-Object { $acc -notcontains $_ })[0]; $r = Act $sid2 'scan' ('PSLABEL:' + $next) $null $key2 }
    'awaiting_numeric' { $vals = @{}; foreach ($f in $o.numericFields) { $vals[$f.key] = [string]$f.value }; $r = Act $sid2 'numeric' $null $vals $key2 }
  }
  $st2 = $r.state
}
Check 'T2.4 advanced digital round completed' ($st2.status -eq 'Finished') "orders=$($st2.completedOrders)/$($st2.totalOrders) net=$($st2.net) grade=$($st2.grade)"

Write-Host "=== RESULT pass=$($script:pass) fail=$($script:fail) ==="
if ($script:fail -gt 0) { exit 1 }
