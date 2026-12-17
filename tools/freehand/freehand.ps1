# Freehand をコンテナで起動する（ネイティブ Windows は未対応のため）。
#   ./tools/freehand/freehand.ps1                  対話
#   ./tools/freehand/freehand.ps1 -p "タスク"      ヘッドレス
#   $env:FREEHAND_WORK = 'C:/path'                 見せるフォルダを変える
# キーは az から都度取得し、ファイルには残さない。
$ErrorActionPreference = 'Stop'
# FREEHAND_WORK で見せるフォルダを差し替えられる（評価データの一部を隠すときなど）
$root     = (Resolve-Path ($env:FREEHAND_WORK ?? "$PSScriptRoot/../..")).Path
$resource = $env:FREEHAND_AZURE_RESOURCE   ?? 'aif-kuruma-draft-jpe'
$group    = $env:FREEHAND_AZURE_GROUP      ?? 'rg-kuruma-draft'
$model    = $env:FREEHAND_AZURE_DEPLOYMENT ?? 'gpt-6.2-sol'

docker image inspect freehand:0.1.5 *> $null
if ($LASTEXITCODE -ne 0) { docker build -t freehand:0.1.5 $PSScriptRoot; if ($LASTEXITCODE) { exit 1 } }

# 末尾の CR/LF が残ると Freehand が落ちてキーを表示する（Issue #667）ので必ず Trim する
$env:AZURE_OPENAI_API_KEY = "$(az cognitiveservices account keys list -n $resource -g $group --query key1 -o tsv)".Trim()
if (-not $env:AZURE_OPENAI_API_KEY) { throw 'Azure のキーを取得できません。az login を確認してください。' }
try {
  $tty = if ([Console]::IsInputRedirected -or $args -contains '-p') { @() } else { @('-it') }
  $envArgs = @('-e', 'AZURE_OPENAI_API_KEY')
  foreach ($n in 'DECISION_ENDPOINT', 'DECISION_KEY') { if (Test-Path "env:$n") { $envArgs += @('-e', $n) } }
  docker run --rm @tty -v "${root}:/work" -v freehand-home:/freehand-home @envArgs freehand:0.1.5 `
    --provider openai-responses --api-base "https://$resource.openai.azure.com/openai/v1" `
    --api-key-env AZURE_OPENAI_API_KEY --model $model @args
  exit $LASTEXITCODE
} finally { Remove-Item env:AZURE_OPENAI_API_KEY -ErrorAction SilentlyContinue }
