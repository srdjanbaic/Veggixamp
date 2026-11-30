# Veggixamp Classic

A classic Winamp-inspired desktop music player for Linux, built with HTML, CSS, JavaScript and Electron.

## Features

- Classic two-panel player layout
- Music playlist management
- Audio playback controls
- Equalizer
- Audio visualization
- Volume control
- Track progress and duration display
- Persistent player settings
- Custom application icon
- Debian DEB and Linux AppImage packages

## Supported audio formats

MP3, WAV, OGG, FLAC, M4A, AAC, OPUS and WMA.

## Installation

Download the latest release from the GitHub Releases page.

### Debian / Ubuntu

Download the DEB package and install it with:

    sudo apt install ./Veggixamp-Classic-1.0.0-amd64.deb

### Other Linux distributions

Download the AppImage package and run:

    chmod +x Veggixamp-Classic-1.0.0-x86_64.AppImage
    ./Veggixamp-Classic-1.0.0-x86_64.AppImage

## Development

Requirements: Node.js and npm.

Install dependencies:

    npm install

Run the application:

    npm start

Check JavaScript syntax:

    npm test

Build Linux packages:

    npm run dist:linux

## Technology

- HTML
- CSS
- JavaScript
- Electron
- electron-builder
