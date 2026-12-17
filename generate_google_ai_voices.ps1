<#
.SYNOPSIS
  สคริปต์สร้างไฟล์เสียงพากย์ภาษาไทยทั้งหมดจาก Google AI Studio (gemini-2.5-flash-preview-tts)
  บันทึกลงโฟลเดอร์ voices/ และสร้างไฟล์ voices/voices_manifest.js อัตโนมัติ เพื่อให้เกมเล่นออฟไลน์ได้ทันทีโดยไม่มีดีเลย์

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\generate_google_ai_voices.ps1 -ApiKey "AIzaSy..."
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ApiKey,
  [string]$VoiceName = "Kore",
  [string]$Model = "gemini-2.5-flash-preview-tts"
)

$ErrorActionPreference = "Stop"
$VoicesDir = Join-Path $PSScriptRoot "voices"
if (-not (Test-Path $VoicesDir)) {
  New-Item -ItemType Directory -Path $VoicesDir | Out-Null
}

function Write-Pcm16ToWav {
  param(
    [byte[]]$PcmBytes,
    [string]$OutPath,
    [int]$SampleRate = 24000
  )
  $numChannels = 1
  $bitsPerSample = 16
  $byteRate = $SampleRate * $numChannels * ($bitsPerSample / 8)
  $blockAlign = $numChannels * ($bitsPerSample / 8)
  $dataSize = $PcmBytes.Length
  $riffSize = 36 + $dataSize

  $ms = New-Object System.IO.MemoryStream
  $bw = New-Object System.IO.BinaryWriter($ms)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("RIFF"))
  $bw.Write([uint32]$riffSize)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("WAVE"))
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("fmt "))
  $bw.Write([uint32]16)
  $bw.Write([uint16]1)
  $bw.Write([uint16]$numChannels)
  $bw.Write([uint32]$SampleRate)
  $bw.Write([uint32]$byteRate)
  $bw.Write([uint16]$blockAlign)
  $bw.Write([uint16]$bitsPerSample)
  $bw.Write([System.Text.Encoding]::ASCII.GetBytes("data"))
  $bw.Write([uint32]$dataSize)
  $bw.Write($PcmBytes)
  $bw.Flush()
  [System.IO.File]::WriteAllBytes($OutPath, $ms.ToArray())
  $bw.Close()
  $ms.Close()
}

$Phrases = [ordered]@{
  "turn_player"         = "ถึงตาของคุณแล้ว"
  "choose_category"     = "เลือกหมวดตัวเลข"
  "choose_high_low"     = "เลือก HIGH หรือ LOW"
  "player_cat_B"        = "คุณเลือกหมวด B"
  "player_cat_I"        = "คุณเลือกหมวด I"
  "player_cat_N"        = "คุณเลือกหมวด N"
  "player_cat_G"        = "คุณเลือกหมวด G"
  "player_cat_O"        = "คุณเลือกหมวด O"
  "player_high"         = "คุณเลือก HIGH"
  "player_low"          = "คุณเลือก LOW"
  "drawing_number"      = "กำลังสุ่มตัวเลข"
  "player_correct_mark" = "ทายถูก คุณได้รับเครื่องหมายบนกระดาน"
  "player_correct_none" = "ทายถูก แต่ไม่มีเลขนี้บนกระดานของคุณ"
  "player_wrong"        = "ทายผิด คุณไม่ได้รับเครื่องหมายในตานี้"
  "player_one_line"     = "กระดานของคุณเหลืออีกหนึ่งแถวเพื่อชนะ"
  "turn_bot"            = "ถึงตาของบอร์ด"
  "bot_cat_B"           = "บอร์ด เลือกหมวด B"
  "bot_cat_I"           = "บอร์ด เลือกหมวด I"
  "bot_cat_N"           = "บอร์ด เลือกหมวด N"
  "bot_cat_G"           = "บอร์ด เลือกหมวด G"
  "bot_cat_O"           = "บอร์ด เลือกหมวด O"
  "bot_high"            = "บอร์ด เลือก HIGH"
  "bot_low"             = "บอร์ด เลือก LOW"
  "bot_correct_mark"    = "บอร์ดทายถูก บอร์ดได้รับเครื่องหมายบนกระดาน"
  "bot_correct_none"    = "บอร์ดทายถูก แต่ไม่มีเลขนี้บนกระดานของบอร์ด"
  "bot_wrong"           = "บอร์ดทายผิด บอร์ดไม่ได้รับเครื่องหมายในตานี้"
  "bot_one_line"        = "ระวัง กระดานของบอร์ดเหลืออีกหนึ่งแถวเพื่อชนะ"
  "press_enter_restart" = "กดปุ่ม Enter เพื่อเริ่มเล่นเกมใหม่"
}

# เพิ่มเสียงขานลูกบอลทั้ง 75 ลูก (ทั้งตาผู้เล่นและตาบอร์ด)
$CatRanges = @(
  @{ Code = "B"; Min = 1;  Max = 15 },
  @{ Code = "I"; Min = 16; Max = 30 },
  @{ Code = "N"; Min = 31; Max = 45 },
  @{ Code = "G"; Min = 46; Max = 60 },
  @{ Code = "O"; Min = 61; Max = 75 }
)
foreach ($cr in $CatRanges) {
  for ($n = $cr.Min; $n -le $cr.Max; $n++) {
    $ball = "$($cr.Code)-$n"
    $Phrases["ball_player_$($cr.Code)_$n"] = "ลูกบอลที่ออกคือ $ball"
    $Phrases["ball_bot_$($cr.Code)_$n"]    = "บอร์ด ได้ตัวเลข $ball"
  }
}

$Endpoint = "https://generativelanguage.googleapis.com/v1beta/models/$($Model):generateContent?key=$ApiKey"
$ManifestEntries = @()
$Idx = 0
$Total = $Phrases.Count

foreach ($key in $Phrases.Keys) {
  $Idx++
  $text = $Phrases[$key]
  $wavFile = "$key.wav"
  $outPath = Join-Path $VoicesDir $wavFile

  if (-not (Test-Path $outPath)) {
    Write-Host "[$Idx/$Total] Generating: $text -> $wavFile"
    $bodyObj = @{
      contents = @(
        @{ parts = @( @{ text = $text } ) }
      )
      generationConfig = @{
        responseModalities = @("AUDIO")
        speechConfig = @{
          voiceConfig = @{
            prebuiltVoiceConfig = @{ voiceName = $VoiceName }
          }
        }
      }
    }
    $jsonBody = $bodyObj | ConvertTo-Json -Depth 10 -Compress
    $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)
    $resp = Invoke-RestMethod -Uri $Endpoint -Method Post -ContentType "application/json; charset=utf-8" -Body $utf8Bytes
    $b64 = $resp.candidates[0].content.parts[0].inlineData.data
    $pcm = [System.Convert]::FromBase64String($b64)
    Write-Pcm16ToWav -PcmBytes $pcm -OutPath $outPath -SampleRate 24000
    Start-Sleep -Milliseconds 350
  } else {
    Write-Host "[$Idx/$Total] Exists: $wavFile"
  }

  $escapedText = $text.Replace('\', '\\').Replace('"', '\"')
  $ManifestEntries += "  `"$escapedText`": `"./voices/$wavFile`""
}

$ManifestJs = "window.BINGO_PREGENERATED_VOICES = {`r`n" + ($ManifestEntries -join ",`r`n") + "`r`n};`r`n"
$ManifestPath = Join-Path $VoicesDir "voices_manifest.js"
[System.IO.File]::WriteAllText($ManifestPath, $ManifestJs, [System.Text.Encoding]::UTF8)

Write-Host "สร้างไฟล์เสียง Google AI Studio ทั้งหมดเรียบร้อยแล้ว! บันทึกที่ $VoicesDir"
