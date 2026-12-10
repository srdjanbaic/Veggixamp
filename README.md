# Veggixamp Classic 1.2.1

A lightweight, Winamp-inspired desktop music player for Linux, built with Electron, HTML, CSS and JavaScript.

Veggixamp Classic brings the nostalgic feel of classic desktop music players to modern Linux systems.

## Features

- Classic retro-inspired music player interface.
- Normal Mode with the standard player layout.
- Optional Winamp Mode.
- Main Player, Equalizer and Playlist in one window.
- Audio playback controls.
- Automatic scrolling to the active playlist track.
- Audio output device selection with saved preference.
- Track information and playback progress.
- Dynamic desktop taskbar title showing the current track number and title.
- Playlist creation, selection, renaming and deletion.
- Persistent playlists and player settings.
- Four-band equalizer.
- Audio visualization.
- Improved audio playback stability with playback latency optimization.
- Linux desktop integration and application icon.

## Installation

Download the latest release:

https://github.com/srdjanbaic/Veggixamp/releases/latest

### Debian 13 / Ubuntu (.deb)

Download the AMD64 package and install it:

    sudo apt install "./Veggixamp Classic-1.2.1-amd64.deb"

Launch Veggixamp Classic from the application menu.

To uninstall:

    sudo apt remove veggixamp

### AppImage

Download the x86_64 AppImage:

    chmod +x "Veggixamp Classic-1.2.1-x86_64.AppImage"
    ./Veggixamp\ Classic-1.2.1-x86_64.AppImage

On Debian 13, FUSE support may be required:

    sudo apt install libfuse2t64

## Development

Clone the repository:

    git clone https://github.com/srdjanbaic/Veggixamp.git
    cd Veggixamp

Install dependencies:

    npm install

Start the application:

    npm start

Run tests:

    npm test

Build Linux packages:

    npm run dist:linux

Packages are generated in the dist directory.

## Technology

- HTML5
- CSS3
- JavaScript
- Electron
- electron-builder
- Node.js

## License

ISC

---

Veggixamp Classic 1.2.1 — A classic music player inspired by Winamp, built for Linux.
