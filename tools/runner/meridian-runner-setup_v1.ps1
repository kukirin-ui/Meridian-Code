<#
  Meridian's own GitHub Actions runner on a Windows laptop (x64). Jobs on your own runner use no GitHub Actions minutes.

  Run in PowerShell as Administrator:
    Set-ExecutionPolicy -Scope Process Bypass -Force
    .\meridian-runner-setup_v1.ps1

  What it does, in order, and it stops at the first problem:
    1. checks the laptop is x64 (Android's build tools exist only for x64 Linux)
    2. WSL with Ubuntu 24.04: installs it if missing (then you make a Ubuntu user, reboot if asked, and run this again)
    3. inside Ubuntu: Java 17, Python, cmake, ninja, git, gh, the Android SDK (platform 35, build-tools 35.0.0;
       the NDK is fetched by the Core workflow itself the first time) and the newest GitHub Actions runner
    4. a user "mfrunner" for the runner, allowed to use sudo without a password (the workflows run apt-get)
    5. signs in to GitHub with gh (it shows a code, you type it at github.com/login/device), registers the runner
       on the repo with the label "meridian" and sets the repo variable MF_RUNNER=meridian, so every workflow
       (chat, core, gaming, parallel, nullcloud, check, labs) runs on this laptop
    6. a Windows task that starts the runner when you log in, and starts it now

  Back to GitHub's runners (when the minutes are back): gh variable delete MF_RUNNER --repo kukirin-ui/Meridian-Code
  Remove everything:  .\meridian-runner-setup_v1.ps1 -Remove
  The family signing key is not used here: builds stay unsigned (and a throwaway-key test copy), as before.
#>
param(
  [string]$Repo = "kukirin-ui/Meridian-Code",
  [string]$Distro = "Ubuntu-24.04",
  [string]$Label = "meridian",
  [switch]$Remove
)
$ErrorActionPreference = "Stop"
function Say($t) { Write-Host "==> $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "ERROR: $t" -ForegroundColor Red; exit 1 }
$TaskName = "Meridian Actions runner"

# 0. Administrator (WSL install and the logon task need it)
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Fail "Open PowerShell with 'Run as administrator' and run this again." }

# 1. x64 only
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64") { Fail "This laptop is $($env:PROCESSOR_ARCHITECTURE). Android's build tools need an x64 (Intel or AMD) laptop." }

function Distros { (& wsl.exe -l -q 2>$null | Out-String) -replace "`0", "" -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ } }

if ($Remove) {
  Say "Stopping and removing the runner"
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  if ((Distros) -contains $Distro) {
    & wsl.exe -d $Distro -u root -- bash -c "pkill -f Runner.Listener || true; cd /home/mfrunner/actions-runner 2>/dev/null && su mfrunner -c 'T=`$(gh api -X POST repos/$Repo/actions/runners/remove-token --jq .token) && ./config.sh remove --token `$T' || true; su mfrunner -c 'gh variable delete MF_RUNNER --repo $Repo' || true"
  }
  Say "Done. Workflows run on GitHub's runners again. (WSL and Ubuntu stay installed.)"
  exit 0
}

# 2. WSL and Ubuntu 24.04
& wsl.exe --status *> $null
$haveWsl = ($LASTEXITCODE -eq 0)
if (-not $haveWsl -or -not ((Distros) -contains $Distro)) {
  Say "Installing WSL with $Distro"
  & wsl.exe --install -d $Distro
  Write-Host ""
  Write-Host "When Ubuntu opens, make a user name and password, then type 'exit'." -ForegroundColor Yellow
  Write-Host "If Windows asks to restart, restart. Then run this script again." -ForegroundColor Yellow
  exit 0
}
& wsl.exe --set-version $Distro 2 *> $null

# 3-5. Everything inside Ubuntu (one bash script, written with Linux line ends)
$sh = @'
#!/bin/bash
set -euo pipefail
REPO="$1"; LABEL="$2"
say() { printf '\n==> %s\n' "$*"; }
U=mfrunner; H=/home/$U; SDK=/opt/android-sdk; RD=$H/actions-runner

say "Ubuntu packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq openjdk-17-jdk-headless python3 python3-pip python3-venv python3-pil python3-numpy python3-cryptography \
  python3-yaml git gh curl wget unzip zip jq cmake ninja-build build-essential file ca-certificates sudo libicu74 > /dev/null

say "Runner user $U (sudo without a password, for the workflows' apt-get)"
id "$U" >/dev/null 2>&1 || useradd -m -s /bin/bash "$U"
echo "$U ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-$U && chmod 440 /etc/sudoers.d/90-$U

say "Android SDK in $SDK"
mkdir -p "$SDK" && chown -R "$U:$U" "$SDK"
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  T=$(mktemp -d)
  curl -fsSL -o "$T/c.zip" https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  unzip -q "$T/c.zip" -d "$T"
  mkdir -p "$SDK/cmdline-tools" && rm -rf "$SDK/cmdline-tools/latest" && mv "$T/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$T"; chown -R "$U:$U" "$SDK"
fi
su "$U" -c "yes | $SDK/cmdline-tools/latest/bin/sdkmanager --licenses > /dev/null || true"
su "$U" -c "$SDK/cmdline-tools/latest/bin/sdkmanager --install 'platforms;android-35' 'build-tools;35.0.0' 'platform-tools' > /dev/null"

say "The newest GitHub Actions runner"
V=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//')
[ -n "$V" ] && [ "$V" != null ] || { echo "Could not read the runner's newest version."; exit 1; }
if [ ! -f "$RD/.runner_version_$V" ]; then
  pkill -f Runner.Listener || true
  mkdir -p "$RD"
  curl -fsSL -o /tmp/runner.tgz "https://github.com/actions/runner/releases/download/v$V/actions-runner-linux-x64-$V.tar.gz"
  tar -xzf /tmp/runner.tgz -C "$RD" && rm -f /tmp/runner.tgz
  touch "$RD/.runner_version_$V"
  "$RD/bin/installdependencies.sh" > /dev/null || true
fi
cat > "$RD/.env" <<EOF
ANDROID_HOME=$SDK
ANDROID_SDK_ROOT=$SDK
PIP_BREAK_SYSTEM_PACKAGES=1
LANG=C.UTF-8
EOF
chown -R "$U:$U" "$RD"

say "GitHub sign-in (gh shows a code: type it at github.com/login/device)"
su - "$U" -c "gh auth status -h github.com >/dev/null 2>&1 || gh auth login -h github.com -p https -w -s repo,workflow"
su - "$U" -c "gh api repos/$REPO --jq .full_name" >/dev/null || { echo "This GitHub account cannot see $REPO."; exit 1; }

say "Registering the runner on $REPO with the label $LABEL"
TOKEN=$(su - "$U" -c "gh api -X POST repos/$REPO/actions/runners/registration-token --jq .token")
su "$U" -c "cd $RD && ./config.sh --unattended --replace --url https://github.com/$REPO --token $TOKEN --name \"\$(hostname)-$LABEL\" --labels $LABEL --work _work"
su - "$U" -c "gh variable set MF_RUNNER --repo $REPO --body $LABEL"
say "Inside Ubuntu: done"
'@
$tmp = Join-Path $env:TEMP "meridian-runner-setup_v1.sh"
[IO.File]::WriteAllText($tmp, ($sh -replace "`r", ""), (New-Object Text.UTF8Encoding $false))
$wslPath = (& wsl.exe -d $Distro -u root -- wslpath -a ($tmp -replace '\\', '/')).Trim()
Say "Setting up Ubuntu (the first time this downloads about 1 GB; it takes a while)"
& wsl.exe -d $Distro -u root -- bash $wslPath $Repo $Label
if ($LASTEXITCODE -ne 0) { Fail "The Ubuntu part stopped (see the lines above). Fix that and run this again: what is done is kept." }
Remove-Item $tmp -ErrorAction SilentlyContinue

# 6. Start the runner at every logon, hidden, and now
Say "Windows task '$TaskName' (starts the runner when you log in)"
$cmd = "wsl.exe -d $Distro -u mfrunner -- bash -lc 'cd ~/actions-runner && exec ./run.sh'"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -Command `"$cmd`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
& wsl.exe -d $Distro -u root -- bash -c "pkill -f Runner.Listener || true"
Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 15

$state = (& wsl.exe -d $Distro -u mfrunner -- bash -lc "gh api repos/$Repo/actions/runners --jq '.runners[].status'" 2>$null | Out-String).Trim()
Write-Host ""
if ($state -match "online") { Say "Runner online: $state" } else { Write-Host "The runner is registered; GitHub shows: '$state'. It can take a minute to come online." -ForegroundColor Yellow }
Write-Host "Every workflow now runs on this laptop (repo variable MF_RUNNER=$Label). Keep the laptop on and logged in while builds run."
Write-Host "Try it: gh workflow run chat --repo $Repo   (or push a commit)"
