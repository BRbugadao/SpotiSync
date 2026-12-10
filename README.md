# SpotiSync

**A desktop companion for Spotify with YouTube music videos and synchronized lyrics.**

SpotiSync connects Spotify Desktop playback to matching YouTube videos and timed lyrics. Video playback stays muted so the audio continues to come from Spotify.

> SpotiSync is an independent, community-made project. It is not affiliated with, endorsed by, or sponsored by Spotify, YouTube, or Spicetify.

## Features

- Find and display YouTube videos for the currently playing Spotify track.
- Look up synchronized lyrics through LRCLIB.
- Keep video muted while Spotify handles audio playback.
- Send playback commands to Spotify through a local Spicetify extension.
- Remember per-track video timing adjustments.

## Requirements

- Windows 10 or Windows 11 (64-bit).
- Spotify Desktop installed and signed in.
- Spicetify CLI installed and applied to Spotify.
- `yt-dlp` available on `PATH` or in a supported Windows installation directory.
- An internet connection for YouTube video search and LRCLIB lyrics.

SpotiSync does not include or redistribute Spotify. When Spicetify is already configured, the installer attempts to install the `spotiSyncBridge.js` extension and apply the configuration. Existing extensions and settings are preserved; an existing bridge with the same name is backed up before replacement.

## Install SpotiSync

Download the latest `SpotiSync-Setup-*.exe` installer from the project's GitHub Releases page, run it, and follow the setup wizard. Node.js, npm, and development tools are **not** required on the end-user's computer.

## Build from source

These steps are for developers who want to build the application.

1. Install Node.js 22 or later.
2. Clone this repository.
3. Open a terminal in the project folder and run:

   ```bash
   npm install
   npm run dev
   ```

To create a Windows installer, run:

```bash
npm run dist
```

The installer is written to `release/SpotiSync-Setup-1.0.0.exe` (the version in the filename follows `package.json`). You can also double-click `build-windows.bat` on Windows to install dependencies and build the installer.

### GitHub Actions

The repository includes a Windows build workflow at `.github/workflows/build-windows.yml`.

- Open **Actions → Build SpotiSync for Windows → Run workflow** to build an installer artifact.
- Push a version tag such as `v1.0.0` to build the installer and attach it to a GitHub Release.

## Manual Spicetify extension setup

If the installer cannot detect Spicetify, copy `src/videoLyricsBridge.js` into your Spicetify `Extensions` directory, add `spotiSyncBridge.js` to the `extensions` list in `config-xpui.ini`, and run:

```powershell
spicetify apply
```

The installer normally performs this setup automatically while preserving other extensions and settings.

## yt-dlp

SpotiSync looks for `yt-dlp.exe` on `PATH`, in common WinGet, Python, Scoop, and Chocolatey locations, and in the application's resources directory. If it cannot be found, the app will display an installation notice. No user-specific absolute paths are hard-coded into the project.

## Privacy and technical notes

- The local control bridge listens only on `127.0.0.1:43821`.
- YouTube video playback is muted; Spotify remains the audio source.
- Lyrics are retrieved from LRCLIB. Availability depends on that service and your internet connection.
- Video search uses `yt-dlp` and publicly available YouTube results.
- The project does not bundle Spotify's internal application files or a full Spicetify backup.

## Credits

Created and maintained by **BRbugadao**. Contributions, bug reports, and suggestions are welcome.

## License

SpotiSync's original code is released under the [MIT License](LICENSE). Third-party dependencies and services remain subject to their own licenses and terms.
