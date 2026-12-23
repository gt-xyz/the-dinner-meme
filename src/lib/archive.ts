/**
 * The archive, worked out from src/content/entries.toml in a few steps:
 *
 *   complete   each entry as written     -> an entry with every field filled in or derived
 *   order      the entries               -> newest first, undated last
 *   group      entries sharing a picture -> stacks
 *   deal       entries + stacks          -> the main page's cards, one per picture
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import { getCollection, type CollectionEntry } from 'astro:content';
import { PLAIN_PHOTO } from './site';

/** Width of the copy of a picture used on a card; the full file only loads on an entry's own page. */
const CARD_WIDTH = 560;
/** Width of the copy that is blurred to fill the space beside a tall picture. */
const BLUR_WIDTH = 40;

const files = import.meta.glob<ImageMetadata>('../content/media/*.{jpg,jpeg,png,webp,avif,gif}', {
	eager: true,
	import: 'default',
});
/** Every picture in src/content/media/, by file name. */
const pictures = new Map(Object.entries(files).map(([path, picture]) => [path.split('/').pop()!, picture]));

export interface Entry {
	id: string;
	/** The picture's file name. Entries with the same one share a card. */
	image: string;
	picture: ImageMetadata;
	text: string;
	/** As written, e.g. 2015-08-22: used for sorting. Empty when unknown. */
	date: string;
	/** For display, month first: 08/22/15. */
	dateUs: string;
	by: string;
	source: string;
	url?: string;
	/** A description of the entry, for screen readers and link previews. */
	caption: string;
	/** The caption as paragraphs of card text, with typographic quotes. */
	lines: string[];
	/** The caption's type size on the card, as a share of the card's normal size: 1, or smaller for long text. */
	size: number;
	/** Whether the picture's shape differs from the card's art window, so that it needs a backdrop. */
	bars: boolean;
	/** The site's name as a class and icon name, e.g. "twitter"; "none" when unknown. */
	skin: string;
	/** Its own page. */
	page: string;
	/** The copy of its picture shown on a card. */
	thumb: string;
	/** The copy that is blurred as that card's backdrop. */
	small: string;
	/** The id of the card on the main page that holds it. */
	anchor: string;
	/** The stack it belongs to, when its picture has several captions. */
	stack?: Stack;
}

/** Entries that share a picture: the same template, wherever it was posted. */
export interface Stack {
	anchor: string;
	/** Oldest first; undated last. */
	members: Entry[];
	newest: Entry;
}

/** One caption of a card, as the page's script needs it to flip through, search and filter. */
export interface Face {
	by: string;
	source: string;
	skin: string;
	date: string;
	dateUs: string;
	lines: string[];
	size: number;
	page: string;
	/** A link to the original post, when known. */
	url: string;
	/** Everything searchable about it, in lower case. */
	find: string;
}

export interface Card {
	anchor: string;
	/** The caption the card starts on: its newest. */
	top: Entry;
	/** Where the frame's texture starts on this card, so each card's looks different. */
	shift: string;
	/** Newest first; undated last. */
	faces: Face[];
}

const slug = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

/** 2015-08-22 -> 08/22/15, month first. A month alone, 2020-11, becomes 11/2020. */
function american(date: string): string {
	const [year, month, day] = date.split('-');
	if (!year || !month) return date;
	return day ? `${month}/${day}/${year.slice(2)}` : `${month}/${year}`;
}

/** Straight quotes become curly ones, and three dots an ellipsis, as on a printed card. */
const typeset = (line: string) =>
	line
		.replace(/\.\.\./g, '…')
		// a run of quotes all turns the same way, so """word""" becomes “““word”””
		.replace(/(^|[\s(\[*])("+)/g, (_, before: string, quotes: string) => before + '“'.repeat(quotes.length))
		.replace(/"/g, '”')
		.replace(/(^|[\s(\[*“])'/g, '$1‘')
		.replace(/'/g, '’');

/**
 * A caption as paragraphs of card text, one per line of the post.
 * 4chan posters start lines with ">"; that mark is dropped. Empty lines are dropped too.
 */
const captionLines = (text: string) =>
	text
		.split('\n')
		.map((line) => (line.startsWith('>') && !line.startsWith('>>') ? line.slice(1) : line).trim())
		.filter(Boolean)
		.map(typeset);

/** The art window on a card is 3 wide by 2 tall. */
const ART_SHAPE = 3 / 2;
/** Caption type sizes, largest first. Most captions are set at the first; long ones step down. */
const SIZES = [1, 0.9, 0.8, 0.72, 0.64, 0.56, 0.5, 0.45, 0.4];
/** At full size, a card's caption box holds about this many characters a line, and this much height. */
const LINE_CHARS = 24;
const BOX_HEIGHT = 6;

/**
 * The largest type size at which a caption fits its box. Every card has the same proportions at
 * any size, so this can be worked out here, once, instead of measured in the browser.
 * (The page's script still steps down a size if a visitor's fonts run wide.)
 */
function captionSize(lines: string[]): number {
	for (const size of SIZES) {
		const perLine = Math.floor(LINE_CHARS / size);
		const rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
		if (rows * 1.25 * size + (lines.length - 1) * 0.35 * size <= BOX_HEIGHT) return size;
	}
	return SIZES.at(-1)!;
}

/** A post's opening line, tidied, to describe it where the whole text won't fit. */
function firstLine(text: string): string {
	const line = text.split('\n').find((l) => l.trim() && !l.startsWith('>>')) ?? '';
	return line.replace(/^>+/, '').trim().replace(/^"|"$/g, '').slice(0, 120);
}

/** The address of a smaller copy of a picture. Animated pictures are used as they are. */
async function resized(picture: ImageMetadata, width: number): Promise<string> {
	if (picture.format === 'gif' || picture.width <= width) return picture.src;
	return (await getImage({ src: picture, width, format: 'webp' })).src;
}

async function complete({ id, data }: CollectionEntry<'entries'>): Promise<Entry> {
	const image = data.image ?? PLAIN_PHOTO;
	const picture = pictures.get(image);
	if (!picture) throw new Error(`entries.toml: [${id}] names the picture "${image}", which is not in src/content/media/`);
	const date = data.date ?? '';
	const lines = captionLines(data.text);
	return {
		id,
		image,
		picture,
		text: data.text,
		date,
		dateUs: american(date),
		by: data.by,
		source: data.source,
		url: data.url,
		caption: data.caption || firstLine(data.text) || image.replace(/\.\w+$/, '').replace(/[-_]/g, ' '),
		lines,
		size: captionSize(lines),
		bars: Math.abs(picture.width / picture.height / ART_SHAPE - 1) > 0.04,
		skin: slug(data.source) || 'none',
		page: `/m/${id}/`,
		thumb: await resized(picture, CARD_WIDTH),
		small: await resized(picture, BLUR_WIDTH),
		anchor: id,
	};
}

/** Newest first; entries without a date go last. */
function order(entries: Entry[]): Entry[] {
	const dated = entries.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
	const undated = entries.filter((e) => !e.date).sort((a, b) => a.id.localeCompare(b.id));
	return [...dated, ...undated];
}

/** Gathers entries that share a picture, and points each member at its stack. A picture used once stays single. */
function group(entries: Entry[]): void {
	const byPicture = Map.groupBy(entries, (e) => e.image);
	for (const [image, members] of byPicture) {
		if (members.length < 2) continue;
		const oldestFirst = order(members).reverse();
		const dated = oldestFirst.filter((e) => e.date);
		const stack: Stack = {
			anchor: `stack-${slug(image.replace(/\.\w+$/, ''))}`,
			members: [...dated, ...oldestFirst.filter((e) => !e.date).reverse()],
			newest: dated.at(-1) ?? oldestFirst[0]!,
		};
		for (const entry of stack.members) {
			entry.stack = stack;
			entry.anchor = stack.anchor;
		}
	}
}

/** The main page's cards, in order: one per picture. A card lists its captions newest first. */
function deal(entries: Entry[]): Card[] {
	const cards: Card[] = [];
	for (const entry of entries) {
		// a stack is dealt when we reach its newest caption
		if (entry.stack && entry.stack.newest !== entry) continue;
		const members = entry.stack ? order(entry.stack.members) : [entry];
		cards.push({
			anchor: entry.anchor,
			top: members[0]!,
			shift: `${(cards.length * 173) % 480}px ${(cards.length * 311) % 480}px`,
			faces: members.map((m) => ({
				by: m.by,
				source: m.source,
				skin: m.skin,
				date: m.date,
				dateUs: m.dateUs,
				lines: m.lines,
				size: m.size,
				page: m.page,
				url: m.url ?? '',
				find: `${m.by || 'anonymous'} ${m.source} ${m.caption} ${m.text}`.toLowerCase(),
			})),
		});
	}
	return cards;
}

export interface Archive {
	/** Every entry, newest first. */
	entries: Entry[];
	cards: Card[];
	/** The entries whose picture has only one caption, newest first. */
	singles: Entry[];
	/** Each site that has entries, with how many, by name. */
	sources: { name: string; count: number }[];
}

async function load(): Promise<Archive> {
	const written = await getCollection('entries');
	const entries = order(await Promise.all(written.map(complete)));

	const used = new Set(entries.map((e) => e.image));
	for (const name of pictures.keys()) {
		if (!used.has(name) && name !== PLAIN_PHOTO) console.warn(`warning: src/content/media/${name} is not used by any entry`);
	}

	group(entries);
	const counts = Map.groupBy(
		entries.filter((e) => e.source),
		(e) => e.source,
	);
	return {
		entries,
		cards: deal(entries),
		singles: entries.filter((e) => !e.stack),
		sources: [...counts]
			.map(([name, list]) => ({ name, count: list.length }))
			.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
	};
}

let archive: Promise<Archive> | undefined;
/** The archive, worked out once per build. */
export const getArchive = () => (archive ??= load());
