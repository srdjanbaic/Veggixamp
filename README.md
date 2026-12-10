# Veggixamp Classic 1.1.3

A lightweight, Winamp-inspired desktop music player for Linux, built with Electron, HTML, CSS and JavaScript.

## Features

- Classic retro-inspired music player interface.
- Normal Mode with the standard player layout.
- Optional Winamp Mode.
- Main Player, Equalizer and Playlist in one window.
- Audio playback controls.
- Automatic scrolling to the active playlist track.
- Audio output device selection with saved preference.
- Track information and playback progress.
- Playlist creation, selection, renaming and deletion.
- Persistent playlists and player settings.
- Four-band equalizer.
- Audio visualization.
- Linux desktop integration and application icon.

## Installation

Download the latest release:

https://github.com/srdjanbaic/Veggixamp/releases/latest

### Debian 13 / Ubuntu (.deb)

Download the AMD64 package and install it:

    sudo apt install ./Veggixamp\ Classic-1.1.3-amd64.deb

Launch Veggixamp Classic from the application menu.

To uninstall:

    sudo apt remove veggixamp

### AppImage

Download the x86_64 AppImage:

    chmod +x "Veggixamp Classic-1.1.3-x86_64.AppImage"
    ./Veggixamp\ Classic-1.1.3-x86_64.AppImage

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

- HTML
- CSS
- JavaScript
- Electron
- electron-builder

## License

ISC

---

Veggixamp Classic — a classic music player inspired by Winamp.
