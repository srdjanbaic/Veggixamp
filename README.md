# Veggixamp Classic 1.1.0

Veggixamp Classic is an Electron desktop music player.

## Changes in 1.1.0
- Added a track information panel with current track, file format, duration, playback status and active playlist.
- Added playlist management: create, select, rename and delete playlists. Playlist data is saved locally and the number of playlists is not artificially limited.
- Reworked the equalizer to provide a master-volume slider in the first position and four EQ bands (250 Hz, 1 kHz, 4 kHz and 12 kHz).
- Preserved the existing single-playlist state by migrating it to the new Default playlist on first launch.
- Window size updated to accommodate the expanded layout.

## Requirements
- Debian/Linux desktop
- Node.js compatible with the installed Electron version
- npm

## Development
```bash
npm install
npm start
```

## Build Linux packages
```bash
npm run dist:linux
```

The audio metadata panel reports information available to the browser audio element (file extension and duration). Bitrate, codec profile and channel layout are not reliably exposed by the current playback API, so they are not guessed.
