// Small helpers over the document.

export const $ = (id) => document.getElementById(id);

export const element = (tag, properties = {}) => Object.assign(document.createElement(tag), properties);

export function button(text, run) {
    const made = element('button', { type: 'button', textContent: text });
    made.addEventListener('click', run);
    return made;
}

export function fill(select, values, selected) {
    select.replaceChildren(...values.map((value) => new Option(value, value)));
    if (values.includes(selected)) select.value = selected;
}

export function readAsData(blob) {
    return new Promise((done, failed) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => done(reader.result));
        reader.addEventListener('error', () => failed(reader.error));
        reader.readAsDataURL(blob);
    });
}
