<# Windows PowerShell equivalent of scripts/backup.sh (PostgreSQL + media + Redis). Run from the repository root.
   .\scripts\backup.ps1 [-Dest .\backups]#>
param([string]$Dest = ".\backups")
$ErrorActionPreference = "Stop"
$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
New-Item -ItemType Directory -Force $Dest | Out-Null
$c = @("compose", "--env-file", ".env.production", "-f", "docker-compose.prod.yml")
# cmd /c keeps the binary stream intact (PowerShell pipes would re-encode it).
cmd /c "docker $($c -join ' ') exec -T postgres pg_dump -U postgres -d zema --format=custom --no-owner --compress=6 > `"$Dest\zema-$stamp.dump`""
cmd /c "docker $($c -join ' ') exec -T api tar -czf - -C /app/.storage . > `"$Dest\media-$stamp.tar.gz`""
cmd /c "docker $($c -join ' ') exec -T redis sh -c `"redis-cli BGREWRITEAOF >/dev/null; sleep 2; tar -czf - -C /data .`" > `"$Dest\redis-$stamp.tar.gz`""
Write-Host "Backup complete: $stamp"
