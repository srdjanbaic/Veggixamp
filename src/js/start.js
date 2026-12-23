// Pokretanje: učitava se poslednji, kada su svi delovi spremni.
async function start() {
    initializeAudioSystem();
    animateVisualizer();
    window.veggixamp.getVersion().then(version => { $('app-version').textContent = `VEGGIXAMP v${version}`; });

    const media = {
        play: () => playButton.click(), pause: () => audio.pause(), stop: () => stopButton.click(),
        nexttrack: () => nextButton.click(), previoustrack: () => previousButton.click()
    };
    Object.entries(media).forEach(([action, handler]) => {
        try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* Nije podržano. */ }
    });

    try { await restoreState(); }
    catch (error) {
        console.error('State restoration error:', error);
        showMessage('RESTORE ERROR', 10000);
    }
    window.veggixamp.onOpenFiles(openFromSystem);
    openFromSystem(await window.veggixamp.ready());
}
start();
