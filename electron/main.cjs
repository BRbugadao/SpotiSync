
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const { WebSocketServer, WebSocket } = require('ws');

let win;
let wss;
let spotifySocket = null;

let lastSearchKey = '';
let activeSearchKey = '';

const youtubeCache = new Map();

function findYtDlp() {
  const candidates = [];
  const pathEntries = String(process.env.PATH || '').split(path.delimiter);
  for (const entry of pathEntries) candidates.push(path.join(entry, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'));

  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  candidates.push(
    path.join(process.resourcesPath || '', 'yt-dlp.exe'),
    path.join(local, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
    path.join(roaming, 'Python', 'Scripts', 'yt-dlp.exe'),
    path.join(os.homedir(), 'scoop', 'shims', 'yt-dlp.exe'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'chocolatey', 'bin', 'yt-dlp.exe')
  );

  const wingetPackages = path.join(local, 'Microsoft', 'WinGet', 'Packages');
  try {
    for (const folder of fs.readdirSync(wingetPackages)) {
      if (folder.toLowerCase().startsWith('yt-dlp.')) {
        candidates.push(path.join(wingetPackages, folder, 'yt-dlp.exe'));
      }
    }
  } catch (_) {}

  return candidates.find(candidate => {
    try { return fs.statSync(candidate).isFile(); } catch (_) { return false; }
  }) || null;
}

function sendVideoStatus(message, status = 'info') {
  win?.webContents.send('youtube-status', { status, message });
}

function sendControlStatus(message, status = 'info') {
  win?.webContents.send('spotify-control-status', { status, message });
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getWords(text) {
  return normalize(text)
    .split(' ')
    .filter(word =>
      word.length > 2 &&
      !['the', 'and', 'feat', 'with', 'official'].includes(word)
    );
}

function scoreVideo(video, track) {
  const title = normalize(video.title);
  const artistWords = getWords(track.artist);
  const titleWords = getWords(track.title);

  let score = 0;

  for (const word of titleWords) {
    if (title.includes(word)) score += 3;
  }

  for (const word of artistWords) {
    if (title.includes(word)) score += 4;
  }

  if (title.includes('official music video')) score += 12;
  else if (title.includes('official video')) score += 9;
  else if (title.includes('music video')) score += 6;

  if (title.includes('official audio')) score -= 10;
  if (title.includes('lyrics')) score -= 5;
  if (title.includes('live')) score -= 4;
  if (title.includes('cover')) score -= 8;
  if (title.includes('karaoke')) score -= 10;
  if (title.includes('instrumental')) score -= 8;
  if (title.includes('reaction')) score -= 10;

  const trackDuration = Number(track.durationMs) / 1000;
  const videoDuration = Number(video.duration);

  if (trackDuration > 0 && videoDuration > 0) {
    const ratio = Math.abs(videoDuration - trackDuration) / trackDuration;

    if (ratio <= 0.05) score += 9;
    else if (ratio <= 0.15) score += 5;
    else if (ratio <= 0.30) score += 1;
    else score -= 5;
  }

  if (video.channel_is_verified) score += 3;

  const views = Number(video.view_count) || 0;

  if (views > 1000000) score += 4;
  else if (views > 100000) score += 2;
  else if (views > 10000) score += 1;

  return score;
}

function searchYoutube(track) {
  const title = String(track.title || '').trim();
  const artist = String(track.artist || '').trim();

  if (!title || !artist) return;

  const key = normalize(`${title} ${artist}`);

  if (key === lastSearchKey) return;

  lastSearchKey = key;
  activeSearchKey = key;

  if (youtubeCache.has(key)) {
    const cached = youtubeCache.get(key);

    if (cached) {
      win?.webContents.send('youtube-video', cached);
      sendVideoStatus('Videoclipe encontrado no cache.', 'success');
    } else {
      sendVideoStatus('Nenhum videoclipe encontrado anteriormente.', 'error');
    }

    return;
  }

  const ytDlpPath = findYtDlp();
  if (!ytDlpPath) {
    sendVideoStatus('yt-dlp não foi encontrado. Instale o yt-dlp e adicione-o ao PATH para buscar videoclipes.', 'error');
    return;
  }

  sendVideoStatus(`Procurando videoclipe de ${title}...`, 'loading');

  const query = `ytsearch8:${title} ${artist} official music video`;

  execFile(
    ytDlpPath,
    [
      query,
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
      '--no-call-home'
    ],
    {
      windowsHide: true,
      timeout: 60000,
      maxBuffer: 15 * 1024 * 1024,
      encoding: 'utf8'
    },
    (error, stdout) => {
      if (activeSearchKey !== key) return;

      if (error) {
        console.error('[YouTube] Erro:', error.message);
        sendVideoStatus('Falha ao pesquisar no YouTube.', 'error');
        return;
      }

      try {
        const result = JSON.parse(stdout.trim());
        const entries = Array.isArray(result.entries)
          ? result.entries
          : [result];

        const candidates = entries
          .filter(video => video?.id)
          .map(video => ({
            ...video,
            score: scoreVideo(video, track)
          }))
          .sort((a, b) => b.score - a.score);

        if (!candidates.length) {
          youtubeCache.set(key, null);
          sendVideoStatus('Nenhum videoclipe encontrado.', 'error');
          return;
        }

        const best = candidates[0];

        const selected = {
          id: best.id,
          title: best.title || title,
          channel: best.channel || best.uploader || '',
          url: `https://www.youtube.com/watch?v=${best.id}`,
          thumbnail: best.thumbnails?.length
            ? best.thumbnails[best.thumbnails.length - 1].url
            : ''
        };

        youtubeCache.set(key, selected);

        if (youtubeCache.size > 100) {
          const oldestKey = youtubeCache.keys().next().value;
          youtubeCache.delete(oldestKey);
        }

        win?.webContents.send('youtube-video', selected);
        sendVideoStatus(`Vídeo selecionado: ${selected.title}`, 'success');

        console.log('[YouTube] Selecionado:', selected.title);
      } catch (parseError) {
        console.error('[YouTube] Erro ao interpretar:', parseError);
        sendVideoStatus('Não foi possível interpretar os resultados.', 'error');
      }
    }
  );
}

// Recebe os comandos da interface e encaminha à extensão Spicetify.
ipcMain.on('spotify-command', (_event, command) => {
  if (
    !command ||
    typeof command.type !== 'string' ||
    !spotifySocket ||
    spotifySocket.readyState !== WebSocket.OPEN
  ) {
    sendControlStatus(
      'Spotify não está conectado à extensão Spicetify.',
      'error'
    );
    return;
  }

  const allowedCommands = [
    'play',
    'pause',
    'next',
    'previous',
    'seek',
    'repeat',
    'shuffle',
    'smartShuffle'
  ];

  if (!allowedCommands.includes(command.type)) {
    sendControlStatus('Comando não reconhecido.', 'error');
    return;
  }

  if (command.type === 'seek') {
    const position = Number(command.position);

    if (!Number.isFinite(position) || position < 0) return;

    command.position = Math.round(position);
  }

  if (command.type === 'repeat') {
    const mode = Number(command.mode);

    if (![0, 1, 2].includes(mode)) return;

    command.mode = mode;
  }

  if (
    command.type === 'shuffle' ||
    command.type === 'smartShuffle'
  ) {
    command.state = Boolean(command.state);
  }

  spotifySocket.send(JSON.stringify({
    type: 'command',
    command
  }));
});

// Criação da janela.
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#090b10',
    title: 'SpotiSync',

    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (!app.isPackaged) {
    win.loadURL('http://localhost:5173');
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.on('closed', () => {
    win = null;
  });
}

// Inicialização do servidor WebSocket.
function startBridgeServer() {
  wss = new WebSocketServer({
    host: '127.0.0.1',
    port: 43821
  });

  wss.on('listening', () => {
    console.log('[Bridge] Servidor ativo em 127.0.0.1:43821');
  });

  wss.on('connection', socket => {
    if (spotifySocket && spotifySocket.readyState === WebSocket.OPEN) {
      spotifySocket.close();
    }

    spotifySocket = socket;

    console.log('[Bridge] Extensão Spicetify conectada.');

    socket.on('close', () => {
      if (spotifySocket === socket) {
        spotifySocket = null;
      }

      console.log('[Bridge] Extensão desconectada.');
    });

    socket.on('error', error => {
      console.error('[Bridge] Erro no socket:', error);
    });

    socket.on('message', raw => {
      try {
        const msg = JSON.parse(String(raw));

        if (
          msg?.type === 'track' &&
          typeof msg.title === 'string' &&
          typeof msg.artist === 'string'
        ) {
          const track = {
            title: msg.title.slice(0, 200),
            artist: msg.artist.slice(0, 200),
            album: String(msg.album || '').slice(0, 200),
            durationMs: Number(msg.durationMs) || 0,
            positionMs: Number(msg.positionMs) || 0,
            paused: Boolean(msg.paused),
            repeatMode: Number(msg.repeatMode) || 0,
            shuffle: Boolean(msg.shuffle),
            smartShuffle: Boolean(msg.smartShuffle)
          };

          win?.webContents.send('spotify-track', track);
          searchYoutube(track);
        }
      } catch (error) {
        console.error('[Bridge] Mensagem inválida:', error);
      }
    });
  });

  wss.on('error', error => {
    console.error('[Bridge] Erro no servidor:', error);
  });
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.spotisync.desktop');
    startBridgeServer();
    createWindow();
  });
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (wss) {
    wss.close();
    wss = null;
  }

  if (process.platform !== 'darwin') {
    app.quit();
  }
});
