param(
    [ValidateSet('seed','serve','serve-loss','confirm','reopen-live','denied-live','surfaces','historical','upgrade-rs1','seed-rs1','check-rs1','read-capture')]
    [string] $Action = 'reopen-live',
    [string] $Record,
    [string] $McTenant = '1a3f4389-2f58-45a5-bf51-826cf419ea59'
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$runtime = Join-Path $env:TEMP 'graph-session1-ks-runtime'
$container = 'graph-session1-ks-pg'
$baseline = '538ab0562da1253f3cd8484fce30c097b3a2f1ef'
$install = '2d366c1c-462c-4976-a528-24b93fd45f9d'
$driver = Join-Path $PSScriptRoot '../tests/output-candidate.mjs'
if ($Action -in 'reopen-live','denied-live','surfaces','historical','seed-rs1','check-rs1','read-capture') {
    if ($Record) { node $driver $Action $Record } else { node $driver $Action }
    exit $LASTEXITCODE
}
Push-Location $root
try {
    $ownerPath = Join-Path $runtime 'admin'
    $servicePath = Join-Path $runtime 'ks-service'
    if ($Action -eq 'seed') {
        if ((Test-Path $ownerPath) -or (docker ps -a --filter "name=^/$container$" --format '{{.Names}}')) {
            throw 'This disposable fixture already exists. Use its current served receipt or resume its service.'
        }
        $null = New-Item $runtime -ItemType Directory -Force
        $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        Set-Content $ownerPath $password -NoNewline
        $env:POSTGRES_PASSWORD = $password
        try {
            docker run -d --name $container -e POSTGRES_PASSWORD -p 127.0.0.1:56971:5432 pgvector/pgvector:pg17
            if ($LASTEXITCODE) { throw 'Could not start the disposable KS database' }
        } finally { Remove-Item Env:POSTGRES_PASSWORD }
        for ($i = 0; $i -lt 60; $i++) {
            docker exec $container pg_isready -U postgres *> $null
            if (!$LASTEXITCODE) { break }
            Start-Sleep -Seconds 1
        }
        $archive = Join-Path $runtime 'baseline.zip'
        git archive --format=zip --output=$archive $baseline packages/knowledge-db-contract/component
        if ($LASTEXITCODE) { throw 'The verified 2.5.0 baseline is required' }
        $baselineTree = Join-Path $runtime 'baseline'
        Expand-Archive $archive $baselineTree
        $component = Join-Path $baselineTree 'packages/knowledge-db-contract/component'
        $env:KS_AIENG_DB_ADMIN_DSN = "postgresql://postgres:${password}@127.0.0.1:56971/postgres"
        node packages/knowledge-db-contract/dist/cli.js install --component-root $component --admin-dsn-env KS_AIENG_DB_ADMIN_DSN --installation-id $install --application ai-engineer --binding aiengineer-postgres
        if ($LASTEXITCODE) {throw '2.5.0 install failed'}
        $servicePassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
        "CREATE ROLE graph_session1_ks LOGIN PASSWORD '$servicePassword' NOINHERIT; GRANT knowledge_verification_reader, knowledge_verification_writer TO graph_session1_ks;" | docker exec -i $container psql -v ON_ERROR_STOP=1 -U postgres
        if ($LASTEXITCODE) {throw 'Fixture service login provisioning failed'}
        Set-Content $servicePath $servicePassword -NoNewline
    }
    if ($Action -eq 'upgrade-rs1') {
        $env:KS_AIENG_DB_ADMIN_DSN = "postgresql://postgres:$(Get-Content -Raw -LiteralPath $ownerPath)@127.0.0.1:56971/postgres"
        node packages/knowledge-db-contract/dist/cli.js install --admin-dsn-env KS_AIENG_DB_ADMIN_DSN --installation-id $install --application ai-engineer --binding aiengineer-postgres
        if ($LASTEXITCODE) { throw 'RS-1 component upgrade failed' }
        return
    }
    $servicePassword = Get-Content $servicePath -Raw
    if ($Action -in 'seed','confirm') {
        $password = Get-Content $ownerPath -Raw
        $env:KS_AIENG_DB_ADMIN_DSN = "postgresql://postgres:${password}@127.0.0.1:56971/postgres"
    }
    $env:KS_AIENG_DB_COMPONENT_DSN = "postgresql://graph_session1_ks:${servicePassword}@127.0.0.1:56971/postgres"
    $env:KS_PROOF_MC_TENANT = $McTenant
    if ($Action -eq 'seed') { node $driver prove }
    elseif ($Action -eq 'confirm') {
        if (!$Record) {throw 'Pass the exported MC revision in -Record'}
        node $driver confirm $Record
    } else { node $driver $Action }
    if ($LASTEXITCODE) {throw "Candidate fixture $Action failed"}
} finally {
    Pop-Location
}
