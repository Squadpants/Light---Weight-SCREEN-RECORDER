const { app, BrowserWindow, session, desktopCapturer, ipcMain } = require('electron')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const os = require('os')

let server

function startServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const filePath = path.join(__dirname, 'screen-recorder.html')
      fs.readFile(filePath, (err, data) => {
        if (err) { res.writeHead(404); res.end('Not found'); return }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(data)
      })
    })
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

function getFfmpegPath() {
  try { return require('ffmpeg-static') } catch(e) { return null }
}

function convertToMp4(webmBuffer) {
  return new Promise((resolve, reject) => {
    const ffmpegPath = getFfmpegPath()
    if (!ffmpegPath) { reject(new Error('ffmpeg-static not found')); return }

    const tmpDir = os.tmpdir()
    const inputPath = path.join(tmpDir, `rec_in_${Date.now()}.webm`)
    const outputPath = path.join(tmpDir, `rec_out_${Date.now()}.mp4`)

    fs.writeFileSync(inputPath, Buffer.from(webmBuffer))

    // Try fast copy-mux first (no re-encode, instant)
    const args = ['-y', '-i', inputPath, '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', outputPath]
    const ffmpeg = spawn(ffmpegPath, args)
    let stderr = ''
    ffmpeg.stderr.on('data', d => { stderr += d.toString() })
    ffmpeg.on('close', (code) => {
      try { fs.unlinkSync(inputPath) } catch(e) {}
      if (code === 0 && fs.existsSync(outputPath)) {
        const mp4 = fs.readFileSync(outputPath)
        try { fs.unlinkSync(outputPath) } catch(e) {}
        resolve(mp4)
      } else {
        // Fallback: re-encode with libx264
        const inp2 = path.join(tmpDir, `rec_in2_${Date.now()}.webm`)
        const out2 = path.join(tmpDir, `rec_out2_${Date.now()}.mp4`)
        fs.writeFileSync(inp2, Buffer.from(webmBuffer))
        const args2 = ['-y', '-i', inp2, '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-c:a', 'aac', '-movflags', '+faststart', out2]
        const ff2 = spawn(ffmpegPath, args2)
        ff2.stderr.on('data', () => {})
        ff2.on('close', (c2) => {
          try { fs.unlinkSync(inp2) } catch(e) {}
          if (c2 === 0 && fs.existsSync(out2)) {
            const mp4 = fs.readFileSync(out2)
            try { fs.unlinkSync(out2) } catch(e) {}
            resolve(mp4)
          } else {
            reject(new Error('Conversion failed'))
          }
        })
        ff2.on('error', reject)
      }
    })
    ffmpeg.on('error', reject)
  })
}

function createWindow(port) {
  const win = new BrowserWindow({
    width: 680,
    height: 920,
    title: 'REC — Screen Recorder',
    backgroundColor: '#0a0a0b',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      preload: path.join(__dirname, 'preload.js')
    }
  })

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(true)
  })
  session.defaultSession.setPermissionCheckHandler(() => true)

  ipcMain.handle('get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false  // faster source enumeration
    })
    return sources.map(s => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL()
    }))
  })

  ipcMain.handle('convert-to-mp4', async (event, webmBuffer) => {
    try {
      const mp4 = await convertToMp4(webmBuffer)
      return { success: true, buffer: mp4 }
    } catch(e) {
      return { success: false, error: e.message }
    }
  })

  win.loadURL(`http://127.0.0.1:${port}`)
  win.setMenuBarVisibility(false)
}

// ── Performance & capture flags ──────────────────────────────────────────────
// Disable GPU blacklisting so Electron uses hardware acceleration for encoding
app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-zero-copy')                        // zero-copy texture capture = higher FPS
app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer,VaapiVideoEncoder,VaapiVideoDecoder,CanvasOopRasterization')
app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors')
app.commandLine.appendSwitch('allow-insecure-localhost')
app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', 'http://127.0.0.1')

// Prevent Electron from throttling background processes
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-background-timer-throttling')

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': ["default-src * 'unsafe-inline' 'unsafe-eval' data: blob:"]
      }
    })
  })

  const port = await startServer()
  console.log('Server on port:', port)
  createWindow(port)
})

app.on('window-all-closed', () => {
  if (server) server.close()
  if (process.platform !== 'darwin') app.quit()
})
