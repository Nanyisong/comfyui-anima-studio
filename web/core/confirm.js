// A second click confirms, in place of a popup

const armed = new WeakMap();

export function disarm(button) {
    if (!armed.has(button)) return;
    const { text, timer } = armed.get(button);
    clearTimeout(timer);
    button.textContent = text;
    armed.delete(button);
}

// True on the second click; the first one only asks
export function confirmed(button, question) {
    if (armed.has(button)) {
        disarm(button);
        return true;
    }
    armed.set(button, { text: button.textContent, timer: setTimeout(() => disarm(button), 3000) });
    button.textContent = question;
    return false;
}
