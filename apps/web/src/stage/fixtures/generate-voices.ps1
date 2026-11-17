param([Parameter(Mandatory=$true)][string]$SourceDirectory)
# 試しの部屋だけの音声。Windows内蔵の合成をファイルへ出し、外部サービスは呼ばない。
$ErrorActionPreference = 'Stop'
$outputDirectory = $PSScriptRoot
New-Item -ItemType Directory -Force -Path $SourceDirectory | Out-Null
$voice = New-Object -ComObject SAPI.SpVoice
$tokens = $voice.GetVoices()
for ($i=0; $i -lt $tokens.Count; $i++) { if ($tokens.Item($i).GetDescription() -like '*Haruka*') { $voice.Voice = $tokens.Item($i); break } }
$voice.Rate = 1
$lines = @{
  meet = 'はじめまして。今日は、あなたの好きなものを、一つ形にしたい。'
  question = '雨上がりの景色、いいね。どんな続きが好き？'
  complete = 'できました。あなたの言葉が、ちゃんと入っています。'
}
foreach ($name in $lines.Keys) {
  $wav = Join-Path $SourceDirectory ($name + '.wav')
  $stream = New-Object -ComObject SAPI.SpFileStream
  $format = New-Object -ComObject SAPI.SpAudioFormat
  $format.Type = 22
  $stream.Format = $format
  $stream.Open($wav, 3, $false)
  $voice.AudioOutputStream = $stream
  $null = $voice.Speak($lines[$name], 0)
  $stream.Close()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($stream) | Out-Null
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($format) | Out-Null
  & ffmpeg -nostdin -y -loglevel error -i $wav -c:a libopus -b:a 24k (Join-Path $outputDirectory ($name + '.ogg'))
  if ($LASTEXITCODE -ne 0) { throw '音声の変換に失敗しました。' }
}
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($voice) | Out-Null
Get-ChildItem -LiteralPath $outputDirectory -Filter '*.ogg' | Select-Object Name,Length
