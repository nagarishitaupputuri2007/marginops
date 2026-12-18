# Run all MarginOps test suites and build validation gates
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   MarginOps System Verification & Test Suite Runner       " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$RepoRoot = Split-Path -Parent $PSScriptRoot

# 1. Backend Pytest Suite
Write-Host "`n[1/4] Running Backend Pytest Suite..." -ForegroundColor Yellow
Set-Location "$RepoRoot\backend"
& ".\.venv\Scripts\python.exe" -m pytest -q
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nBackend tests FAILED!" -ForegroundColor Red
    Set-Location $RepoRoot
    exit 1
}
Write-Host "Backend tests PASSED!" -ForegroundColor Green

# 2. Frontend TypeScript Check & Vite Build
Write-Host "`n[2/4] Running Frontend TypeScript Check & Vite Build..." -ForegroundColor Yellow
Set-Location "$RepoRoot\frontend"
& npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nFrontend build FAILED!" -ForegroundColor Red
    Set-Location $RepoRoot
    exit 1
}
Write-Host "Frontend build PASSED!" -ForegroundColor Green

# 3. Frontend Vitest Component Suite
Write-Host "`n[3/4] Running Frontend Vitest Suite..." -ForegroundColor Yellow
& npm test
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nFrontend Vitest suite FAILED!" -ForegroundColor Red
    Set-Location $RepoRoot
    exit 1
}
Write-Host "Frontend Vitest suite PASSED!" -ForegroundColor Green

# 4. Frontend Utility Unit Tests
Write-Host "`n[4/4] Running Frontend Health Status Unit Tests..." -ForegroundColor Yellow
& node --experimental-strip-types --test src/utils/healthStatus.test.ts
if ($LASTEXITCODE -ne 0) {
    Write-Host "`nFrontend unit tests FAILED!" -ForegroundColor Red
    Set-Location $RepoRoot
    exit 1
}
Write-Host "Frontend unit tests PASSED!" -ForegroundColor Green

Set-Location $RepoRoot
Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "   ALL VERIFICATION GATES PASSED (100% OPERATIONAL)        " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
