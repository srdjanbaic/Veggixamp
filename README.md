# Veggixamp Classic 1.1.1

Veggixamp Classic is a classic Winamp-inspired Electron desktop music player for Linux.

## Features

- Classic retro-inspired music player interface.
- Audio playback controls.
- Track information panel displaying the current track, file format, duration, playback status and active playlist.
- Unlimited playlists with create, select, rename and delete functionality.
- Persistent playlist data stored locally.
- Master volume control using the first equalizer slider.
- Four equalizer bands: 250 Hz, 1 kHz, 4 kHz and 12 kHz.
- Audio visualization.
- Track progress and duration display.
- Persistent player settings.
- Linux application icon integration, including XFCE taskbar support.

## Requirements

- Debian 13 or another compatible Linux distribution.
- Node.js 22 or newer.
- npm.

## Installation

Download the latest release from:

https://github.com/srdjanbaic/Veggixamp/releases

### Debian / Ubuntu (.deb)

Download `Veggixamp Classic-1.1.1-amd64.deb` and install it:

```bash
sudo apt install ./Veggixamp\ Classic-1.1.1-amd64.deb
```

### AppImage

Download `Veggixamp Classic-1.1.1-x86_64.AppImage`, then run:

```bash
chmod +x "Veggixamp Classic-1.1.1-x86_64.AppImage"
./Veggixamp\ Classic-1.1.1-x86_64.AppImage
```

On Debian 13, AppImage may require FUSE support:

```bash
sudo apt install libfuse2t64
```

## Development

Clone the repository:

```bash
git clone https://github.com/srdjanbaic/Veggixamp.git
cd Veggixamp
```

Install dependencies:

```bash
npm install
```

Start the application:

```bash
npm start
```

Run syntax checks:

```bash
npm test
```

Build Linux packages:

```bash
npm run dist:linux
```

The generated packages are placed in the `dist` directory.

## Audio information

The track information panel displays metadata available through the browser audio element, including file extension and duration. Bitrate, codec profile and channel layout are not reliably exposed by the current playback API and are therefore not guessed.

## Technology

- HTML
- CSS
- JavaScript
- Electron
- electron-builder

## License

ISC

---

**Veggixamp Classic** — a classic music player inspired by Winamp.
