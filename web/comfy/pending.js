// Queued runs without a result yet: prompt id -> what they were queued with. Kept in the
// browser's storage, so that a reload does not lose them.

const PENDING_KEY = 'anima_studio_pending';

export const loadPending = () => JSON.parse(localStorage.getItem(PENDING_KEY)) ?? {};

const write = (pending) => localStorage.setItem(PENDING_KEY, JSON.stringify(pending));

export function addPending(id, run) {
    write({ ...loadPending(), [id]: run });
}

export function removePending(id) {
    const { [id]: removed, ...rest } = loadPending();
    write(rest);
}
