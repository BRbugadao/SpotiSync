
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  onTrack: (callback) => {
    const listener = (_event, track) => callback(track);
    ipcRenderer.on('spotify-track', listener);

    return () => {
      ipcRenderer.removeListener('spotify-track', listener);
    };
  },

  onVideo: (callback) => {
    const listener = (_event, video) => callback(video);
    ipcRenderer.on('youtube-video', listener);

    return () => {
      ipcRenderer.removeListener('youtube-video', listener);
    };
  },

  onVideoStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('youtube-status', listener);

    return () => {
      ipcRenderer.removeListener('youtube-status', listener);
    };
  },

  sendCommand: (command) => {
    ipcRenderer.send('spotify-command', command);
  },

  onControlStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('spotify-control-status', listener);

    return () => {
      ipcRenderer.removeListener('spotify-control-status', listener);
    };
  }
});
