param([ValidateRange(0, 65535)][int]$MongoPort = 0)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$oldMongoPort = $env:MOKSHAYATRA_TEST_MONGO_PORT

function Invoke-CheckedNpm {
    param([Parameter(Mandatory)][string[]]$Arguments)
    & npm.cmd @Arguments
    if ($LASTEXITCODE -ne 0) { throw "npm $($Arguments -join ' ') failed ($LASTEXITCODE)." }
}

try {
    if ($MongoPort) { $env:MOKSHAYATRA_TEST_MONGO_PORT = [string]$MongoPort }
    Push-Location (Join-Path $project 'backend')
    try { Invoke-CheckedNpm -Arguments @('test') } finally { Pop-Location }
    Push-Location (Join-Path $project 'client')
    try {
        Invoke-CheckedNpm -Arguments @('run', 'lint')
        Invoke-CheckedNpm -Arguments @('test')
        Invoke-CheckedNpm -Arguments @('run', 'build')
    } finally { Pop-Location }
} finally {
    $env:MOKSHAYATRA_TEST_MONGO_PORT = $oldMongoPort
}
