// Tells that the work is done: a short sound, a mark in the tab's title and, with the tab
// out of sight, a notification of the browser.

const MARK = '✓ ';

let audio = null;

function beep() {
    audio ??= new AudioContext();
    // Two short notes, the second higher
    for (const [index, pitch] of [660, 880].entries()) {
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        const start = audio.currentTime + index * 0.14;
        tone.frequency.value = pitch;
        volume.gain.setValueAtTime(0.12, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.14);
    }
}

// A browser lets a page make a sound only after a click on it: asked for at the click
export function allowNotices() {
    audio ??= new AudioContext();
    audio.resume();
    if (globalThis.Notification?.permission === 'default') Notification.requestPermission();
}

export function announce(text) {
    beep();
    if (!document.hidden) return;
    if (!document.title.startsWith(MARK)) document.title = MARK + document.title;
    if (globalThis.Notification?.permission === 'granted') new Notification('Anima Studio', { body: text, tag: 'anima-studio' });
}

globalThis.document?.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.title.startsWith(MARK)) document.title = document.title.slice(MARK.length);
});
