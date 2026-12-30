# Turn on the site's email, from a computer that is signed in to Azure (az login).
#
#   powershell -ExecutionPolicy Bypass -File deploy\vm\email.ps1
#
# It asks for the sending address and for a Gmail app password or a Brevo API
# key. The secret is not shown, is not kept on this computer, and goes only to
# the server's settings file (/opt/unistream/app.env).
param(
  [string]$ResourceGroup = 'unistream-bd',
  [string]$Vm = 'unistream-bd-api'
)
$ErrorActionPreference = 'Stop'

if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw 'The Azure command line (az) is not installed.' }

$from = (Read-Host 'Gmail address the emails should come from').Trim()
if ($from -notmatch '^[^\s@''"]+@[^\s@''"]+\.[^\s@''"]+$') { throw 'That is not an email address.' }
Write-Host ''
Write-Host '  1  Gmail app password  (emails come from the Gmail address itself)'
Write-Host '  2  Brevo API key       (Brevo changes a gmail.com sender to an address of its own)'
$choice = (Read-Host 'Choose 1 or 2').Trim()
if ($choice -notin '1', '2') { throw 'Choose 1 or 2.' }

$question = if ($choice -eq '1') { 'Gmail app password (16 letters)' } else { 'Brevo API key (starts with xkeysib-)' }
$secure = Read-Host "$question; it is not shown while you paste" -AsSecureString
$secret = (New-Object System.Net.NetworkCredential('', $secure)).Password -replace '\s', ''
if ($choice -eq '1' -and $secret -notmatch '^[a-zA-Z]{16}$') { throw 'A Gmail app password has 16 letters. The normal Gmail password does not work here.' }
if ($choice -eq '2' -and $secret -notmatch '^xkeysib-[A-Za-z0-9-]+$') { throw 'A Brevo API key starts with xkeysib- (an SMTP key, xsmtpsib-, does not work here).' }

$settings = if ($choice -eq '1') {
  "EMAIL_PROVIDER smtp SMTP_HOST smtp.gmail.com SMTP_PORT 587 SMTP_USER '$from' SMTP_PASSWORD '$secret' EMAIL_FROM '$from'"
} else {
  "EMAIL_PROVIDER brevo BREVO_API_KEY '$secret' EMAIL_FROM '$from'"
}

# In a file, so the secret is on no command line. Both copies are deleted.
$file = [IO.Path]::GetTempFileName()
try {
  [IO.File]::WriteAllText($file, "rm -f `"`$0`"`nsudo -iu azureuser /opt/unistream/src/deploy/vm/set.sh $settings`n")
  Write-Host 'Sending it to the server (about a minute)...'
  $answer = az vm run-command invoke -g $ResourceGroup -n $Vm --command-id RunShellScript --scripts "@$file" --query 'value[0].message' -o tsv
  if ($LASTEXITCODE -ne 0) { throw 'Azure refused the command. Is this computer signed in (az login)?' }
} finally {
  Remove-Item -Force $file
}
if (($answer -join "`n") -match 'Set: EMAIL_PROVIDER') {
  Write-Host 'Done. Now open the admin panel: Settings, Send test email.' -ForegroundColor Green
} else {
  Write-Host 'The server did not confirm it:' -ForegroundColor Red
  Write-Host ($answer -join "`n").Replace($secret, '***')
}
