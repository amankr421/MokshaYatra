param(
    [ValidateRange(1024, 65535)][int]$Port = 4310,
    [ValidateRange(1024, 65535)][int]$MongoPort = 27118,
    [switch]$SetupAdmin
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if ($Port -eq $MongoPort) { throw 'Use different ports for the website and MongoDB.' }

$mongod = (Get-Command mongod.exe -ErrorAction SilentlyContinue).Source
if (!$mongod) {
    $install = Join-Path $env:ProgramFiles 'MongoDB/Server'
    if (Test-Path -LiteralPath $install) {
        $mongod = Get-ChildItem -LiteralPath $install -Filter 'mongod.exe' -Recurse -File |
            Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
}
if (!$mongod) { throw 'Install MongoDB Community locally or use your existing database through the normal setup.' }

$localDir = Join-Path $root '.local-demo'
$dataDir = Join-Path $localDir 'mongo'
$mongoLog = Join-Path $localDir 'mongo.log'
$jwtSecretFile = Join-Path $localDir 'jwt-secret'
New-Item -Path $dataDir -ItemType Directory -Force | Out-Null

$names = @('MONGODB_URI', 'JWT_SECRET', 'NODE_ENV', 'PORT', 'HOST', 'CLIENT_URL', 'VITE_API_URL',
    'PUBLIC_CUSTOMER_ACCOUNTS', 'AI_ENABLED', 'MANUAL_UPI_ENABLED', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ADMIN_NAME')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

$mongo = $null
try {
    $env:MONGODB_URI = "mongodb://127.0.0.1:$MongoPort/mokshayatra_local"
    if (!(Test-Path -LiteralPath $jwtSecretFile)) {
        $secret = & node.exe -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
        if ($LASTEXITCODE -ne 0) { throw 'Could not generate a local session secret.' }
        Set-Content -LiteralPath $jwtSecretFile -Value $secret -Encoding ASCII
    }
    $env:JWT_SECRET = (Get-Content -LiteralPath $jwtSecretFile -Raw).Trim()
    $env:NODE_ENV = 'development'
    $env:PORT = [string]$Port
    $env:HOST = '127.0.0.1'
    $env:CLIENT_URL = "http://localhost:$Port,http://127.0.0.1:$Port"
    $env:VITE_API_URL = '/'
    $env:PUBLIC_CUSTOMER_ACCOUNTS = 'true'
    $env:AI_ENABLED = 'false'
    $env:MANUAL_UPI_ENABLED = 'false'

    $mongo = Start-Process -FilePath $mongod -ArgumentList "--bind_ip 127.0.0.1 --port $MongoPort --dbpath `"$dataDir`" --logpath `"$mongoLog`" --logappend" -WindowStyle Hidden -PassThru

    Push-Location (Join-Path $root 'client')
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally { Pop-Location }

    Push-Location (Join-Path $root 'backend')
    try {
        & node.exe test-connection.js
        if ($LASTEXITCODE -ne 0 -or $mongo.HasExited) { throw "Local MongoDB did not start. Check $mongoLog" }

        if ($SetupAdmin) {
            $env:ADMIN_EMAIL = Read-Host 'Local admin email'
            $password = Read-Host 'Local admin password (at least 12 characters)' -AsSecureString
            try {
                $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $password).Password
                $env:ADMIN_NAME = 'Local admin'
                & node.exe scripts/seedAdmin.js
                if ($LASTEXITCODE -ne 0) { throw 'Local admin setup failed.' }
            } finally {
                $env:ADMIN_PASSWORD = $null
                $password.Dispose()
            }
        }

        Write-Host "Local website http://localhost:$Port"
        Write-Host "Local admin http://localhost:$Port/admin/login"
        Write-Host 'Bookings use the local database. Press Ctrl+C to stop.'
        & node.exe server.js
    } finally { Pop-Location }
} finally {
    if ($mongo -and !$mongo.HasExited) { Stop-Process -Id $mongo.Id -ErrorAction SilentlyContinue }
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
}
