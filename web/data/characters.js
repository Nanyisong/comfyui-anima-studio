// Character cards: what tells a character apart, kept under a name to be put into a
// prompt, a region or the reference.

// The cards as they can be used: the file may have been written by hand
export const cleanCharacters = (found) => Object.fromEntries(Object.entries(found ?? {})
    .filter(([, card]) => card && typeof card === 'object')
    .map(([name, { tags, loras, image }]) => [name, {
        tags: String(tags ?? ''),
        loras: Array.isArray(loras) ? loras.filter((lora) => typeof lora?.name === 'string') : [],
        image: image?.file ? image : null,
    }]));

// The LoRAs a card keeps of those of a generation
export const cardLoras = (loras) => loras.filter((lora) => lora.active)
    .map(({ name, strength, clipStrength }) => ({ name, strength, clipStrength }));

// The LoRAs of a generation with those of a card: one already there takes the card's strength
export function withLoras(loras, added) {
    const result = [...loras];
    for (const lora of added) {
        const at = result.findIndex((each) => each.name === lora.name);
        if (at >= 0) result[at] = lora;
        else result.push(lora);
    }
    return result;
}

// The reference takes two characters, a second one beside the first; Role Ref takes one
export const referenceSlot = ({ refOn, refKind, refImage, refImage2 }, image) =>
    (refOn && refKind !== 'roleref' && refImage && !refImage2 && refImage.file !== image.file ? 'refImage2' : 'refImage');

// Tags that say how many are in the picture, not who
const COUNT = /^(\d\+?(girl|boy|other)s?|solo)$/i;

// A name for a card made of a line of tags: the first tag that says who, as it is read,
// numbered when `cards` has one of that name
export function cardName(line, cards) {
    const tags = line.split(',').map((tag) => tag.replace(/\\([()])/g, '$1').trim()).filter(Boolean);
    const base = (tags.find((tag) => !COUNT.test(tag)) ?? tags[0] ?? '').slice(0, 60);
    let name = base;
    for (let number = 2; Object.hasOwn(cards, name); number++) name = `${base} ${number}`;
    return name;
}

// The card that was made of this line, undefined without one
export const cardWith = (cards, tags) => Object.keys(cards).find((name) => cards[name].tags === tags);

// The names of the cards that have every word of `query`, in their name or their tags
export function searchCards(cards, names, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return names.filter((name) => {
        const text = `${name}\n${cards[name].tags.replace(/\\([()])/g, '$1')}`.toLowerCase();
        return words.every((word) => text.includes(word));
    });
}
