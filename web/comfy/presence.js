// Which tabs of the studio are open, so that what a closed one has queued can be taken over.

const NAME = 'anima-studio';
// How long the other tabs have to answer
const ANSWER_MS = 1500;

// Holds the place of this tab; the returned call gives the ids of the open tabs among `asked`
export function presence(id) {
    if (globalThis.navigator?.locks) {
        // Held while the tab lives
        navigator.locks.request(`${NAME}:${id}`, () => new Promise(() => {}));
        return async () => {
            const held = new Set((await navigator.locks.query()).held.map((lock) => lock.name));
            return (asked) => held.has(`${NAME}:${asked}`);
        };
    }
    // Over plain HTTP there are no locks: the tabs are asked, and the open ones answer
    const channel = new BroadcastChannel(NAME);
    const listening = new Set();
    channel.onmessage = ({ data }) => {
        if (data.ask) channel.postMessage({ here: id });
        else for (const found of listening) found.add(data.here);
    };
    // Node, which runs the tests, would wait for the channel forever
    channel.unref?.();
    return async () => {
        const found = new Set();
        listening.add(found);
        channel.postMessage({ ask: true });
        await new Promise((done) => setTimeout(done, ANSWER_MS));
        listening.delete(found);
        return (asked) => found.has(asked);
    };
}
