/**
 * What runs in the visitor's browser: flipping, searching, filtering and ordering the cards,
 * the pop-up that shows a card large, keyboard browsing and the submit form.
 * Every page works without this script, showing each card's newest caption.
 */
import type { Face } from '../lib/archive';
import { SITE_NAME } from '../lib/site';

/** The element matching a selector, which the page is known to contain. */
const need = <T extends Element = HTMLElement>(root: ParentNode, selector: string) => root.querySelector<T>(selector)!;

// ---------- remembered choices ----------

/** The visitor's search, site switches and order. */
interface View {
	q?: string;
	sources?: string[];
	oldest?: boolean;
}

// Remembered for this browser tab, so they stay the same from page to page. They are kept only
// on the visitor's own device, and forgotten when the tab closes.
function remembered(): View {
	try {
		return JSON.parse(sessionStorage.getItem('view') ?? '{}') || {};
	} catch {
		return {};
	}
}

function remember(view: View) {
	try {
		sessionStorage.setItem('view', JSON.stringify(view));
	} catch {
		/* private mode: carry on without */
	}
}

// ---------- the cards on the main page ----------
//
// Each card stands for one picture and holds every caption posted with it. The search box, the
// site switches under it, and the order button choose which captions count; a card shows the
// first of those, its arrows turn to the rest, and a card with none is hidden.

interface CardState {
	el: HTMLElement;
	/** Its place in the page as built: newest first. */
	index: number;
	/** Every caption of this card, newest first, undated last. */
	faces: Face[];
	/** The captions that count right now, in the chosen order. */
	list: Face[];
	/** Which of those is showing. */
	at: number;
}

const table = document.querySelector<HTMLElement>('.cards');
if (table) {
	const filters = need<HTMLFormElement>(document, '.filters');
	const empty = need(document, '.no-matches');
	const announce = need(document, '[data-announce]');
	const addSlot = need(table, '.card-add').parentElement!;
	const search = need<HTMLInputElement>(filters, 'input[type=search]');
	const chips = Array.from(filters.querySelectorAll<HTMLElement>('[data-source]'));
	const count = need(filters, '[data-count]');
	const flip = need<HTMLButtonElement>(filters, '[data-order]');

	const cards: CardState[] = Array.from(table.querySelectorAll<HTMLElement>('.card')).map((el, index) => ({
		el,
		index,
		faces: JSON.parse(need(el, "script[type='application/json']").textContent ?? '[]'),
		list: [],
		at: 0,
	}));
	/** Every caption in the archive. */
	const total = cards.reduce((sum, card) => sum + card.faces.length, 0);

	// A link that carries choices in its address wins; otherwise use what this tab remembers.
	const params = new URLSearchParams(location.search);
	const fromLink = params.has('q') || params.has('source') || params.has('order');
	const saved = remembered();
	const state = fromLink
		? {
				q: params.get('q') ?? '',
				// none chosen means every site
				sources: new Set((params.get('source') ?? '').split(',').filter(Boolean)),
				oldest: params.get('order') === 'oldest',
			}
		: { q: saved.q ?? '', sources: new Set(saved.sources ?? []), oldest: Boolean(saved.oldest) };

	/**
	 * Sets a caption's type size on a face. The build already chose a size that should fit its box;
	 * if a visitor's fonts run wider and it doesn't, the size steps down until it does. That check
	 * means measuring the page, which is slow, so each caption is measured once and the answer kept:
	 * a card is the same design at every size, so the answer holds for the small card and the large.
	 */
	const SIZES = [1, 0.9, 0.8, 0.72, 0.64, 0.56, 0.5, 0.45, 0.4];
	const fitted = new Map<Face, number>();
	function fit(root: HTMLElement, m: Face) {
		const box = need(root, '.c-text');
		const known = fitted.get(m);
		if (known !== undefined) return box.style.setProperty('--size', String(known));
		const spills = () => box.scrollHeight > box.clientHeight + 1;
		let i = Math.max(0, SIZES.indexOf(m.size));
		box.style.setProperty('--size', String(SIZES[i]));
		while (spills() && i < SIZES.length - 1) box.style.setProperty('--size', String(SIZES[++i]));
		fitted.set(m, SIZES[i]!);
	}

	/** The paragraphs of a caption. */
	const paragraphs = (m: Face) =>
		m.lines.map((line) => {
			const p = document.createElement('p');
			p.textContent = line;
			return p;
		});

	// So that no measuring is left to do when a card is turned, every caption is measured ahead of
	// time, a few at a time while the browser has nothing else to do, on a card nobody sees.
	function measureAhead() {
		const first = cards[0]?.el;
		if (!first) return;
		const ruler = first.cloneNode(true) as HTMLElement;
		ruler.removeAttribute('id');
		ruler.querySelector('script')?.remove();
		ruler.className = 'card c-ruler';
		ruler.inert = true;
		document.body.append(ruler);
		const waiting = cards.flatMap((card) => card.faces).filter((m) => !fitted.has(m));
		const some = () => {
			for (const m of waiting.splice(0, 6)) {
				need(ruler, '.c-text').replaceChildren(...paragraphs(m));
				fit(ruler, m);
			}
			if (waiting.length) later();
			else ruler.remove();
		};
		const later = () => ('requestIdleCallback' in window ? requestIdleCallback(some) : setTimeout(some, 60));
		later();
	}

	/** Puts a card's current caption on a face: the card's own, or its large copy in the pop-up. */
	function paint(root: HTMLElement, card: CardState) {
		const m = card.list[card.at]!;
		const many = card.list.length > 1;
		const big = root !== card.el;
		root.className = `card src-${m.skin}${many ? ' is-stack' : ''}${big ? ' is-big' : ''}`; // the frame's colour follows the site
		if (!big) need<HTMLAnchorElement>(root, '.c-art').href = m.page;
		need<HTMLImageElement>(root, '.c-art img').alt = m.lines.join(' ') || 'The picture, without a caption';
		need(root, '.c-text').replaceChildren(...paragraphs(m));
		const source = need<HTMLAnchorElement>(root, '.c-source');
		if (m.url) source.href = m.url;
		else source.removeAttribute('href');
		need(root, '.c-badge').title = m.source;
		need<SVGUseElement>(root, '.c-logo use').setAttribute('href', `#logo-${m.skin}`);
		need(root, '.c-name').textContent = m.by || 'Anonymous';
		need(root, '.c-date').textContent = m.dateUs || 'undated';
		need(root, '.c-count').textContent = `${card.at + 1} / ${card.list.length}`;
		need(root, '.c-prev').hidden = need(root, '.c-next').hidden = !many;
		// the deck under the card: one edge (a dark line and a light line) per caption behind this one, up to five
		const edges: string[] = [];
		for (let i = 1; i <= Math.min(card.list.length - 1, 5); i++) {
			edges.push(`${2 * i - 1}px ${2 * i - 1}px 0 var(--under)`, `${2 * i}px ${2 * i}px 0 var(--edge)`);
		}
		root.style.setProperty('--deck', edges.join(', ') || '0 0 0 transparent');
		fit(root, m);
	}

	// ---------- the pop-up: one card, large ----------
	//
	// Clicking a card opens a large copy of it over the page, with an arrow either side to the
	// previous and next picture. While it is open the address is that caption's own (/m/<name>/),
	// so the link can be copied or shared. That address is this same page built with the pop-up
	// already open, so a reload, or a visit from a shared link, lands in the same place. Closing
	// it, or going back, returns to the cards.

	const dialog = need<HTMLDialogElement>(document, '#zoom');
	const holder = need(dialog, '[data-zoom-card]');
	const prevPicture = need<HTMLAnchorElement>(dialog, '.zoom-prev');
	const nextPicture = need<HTMLAnchorElement>(dialog, '.zoom-next');
	/** The card that is open in the pop-up, and its large copy. */
	let zoomed: { card: CardState; el: HTMLElement } | undefined;
	/** The cards that are showing, in the order they are laid out. */
	let order: CardState[] = [];

	// On a caption's own address the page arrives with the pop-up open, as plain links. Take that
	// down; once the cards are dealt, the same caption is opened again from them (see the end).
	const startOn = dialog.dataset.card;
	dialog.removeAttribute('open');
	dialog.querySelector('.zoom-out')?.remove();
	holder.replaceChildren();

	/** A caption's name, as in its address: /m/<name>/. */
	const nameOf = (m: Face) => m.page.split('/')[2] ?? '';
	/** The card holding the caption of that name among those it is showing, turned to it. */
	function cardOf(name: string | undefined) {
		const card = cards.find((c) => c.list.some((m) => nameOf(m) === name));
		if (card) card.at = card.list.findIndex((m) => nameOf(m) === name);
		return card;
	}

	/** Puts a card's current caption on its face, and on its large copy if that is open. */
	function show(card: CardState) {
		paint(card.el, card);
		if (zoomed?.card !== card) return;
		paint(zoomed.el, card);
		const m = card.list[card.at]!;
		history.replaceState(history.state, '', m.page);
		document.title = `${SITE_NAME} · ${m.lines[0] ?? 'The picture'}`;
		// the arrows either side lead to the pictures before and after this one
		for (const [link, by] of [[prevPicture, -1], [nextPicture, 1]] as const) {
			const other = beside(card, by);
			link.classList.toggle('is-empty', !other);
			if (other) link.href = other.list[other.at]!.page;
			else link.removeAttribute('href');
		}
	}

	/** The card one place before or after another among those showing, going round at the ends. */
	function beside(card: CardState, by: number) {
		const at = order.indexOf(card);
		return at < 0 || order.length < 2 ? undefined : order[(at + by + order.length) % order.length];
	}

	/** Ends the move from one picture to another in the pop-up, if one is under way. */
	let arrived = () => {};

	/**
	 * Puts a large copy of a card in the pop-up. `by` says this is a move to the next picture (1)
	 * or the one before (-1), which is shown the same way as a turn to another caption, with the
	 * whole deck moving: see slide().
	 */
	function enlarge(card: CardState, by = 0) {
		arrived();
		const before = zoomed?.el;
		if (before) settle.get(before)?.();
		const el = card.el.cloneNode(true) as HTMLElement;
		el.removeAttribute('id');
		el.querySelector('script')?.remove();
		// the large copy shows the full picture; the small one, already loaded, stays until that has arrived
		const picture = need<HTMLImageElement>(el, '.c-art img');
		picture.loading = 'eager';
		const full = new Image();
		full.addEventListener('load', () => (picture.src = full.src));
		full.src = card.el.dataset.full ?? picture.src;
		need(el, '.c-art').removeAttribute('href'); // on the large card the picture leads nowhere
		need(el, '.c-prev').addEventListener('click', () => step(card, -1));
		need(el, '.c-next').addEventListener('click', () => step(card, 1));

		holder.replaceChildren(el);
		zoomed = { card, el };
		show(card);
		if (!by || !before || still()) return;

		// the deck that was showing stays for the length of the move, lying exactly over the new one
		before.classList.add('c-leaving');
		before.inert = true;
		holder.append(before);
		const mover = by > 0 ? before : el;
		mover.style.zIndex = '2';
		const moving = slide(mover, by);
		arrived = () => {
			moving.cancel();
			before.remove();
			el.style.zIndex = '';
			arrived = () => {};
		};
		moving.finished.then(() => arrived()).catch(() => {});
	}

	/**
	 * Opens the pop-up on a card. `visit` adds the caption's address to the browser's history, so
	 * that Back closes the pop-up; it is false when the address is already the caption's.
	 */
	function openZoom(card: CardState, visit = true) {
		if (visit) history.pushState({ zoom: true }, '', card.list[card.at]!.page);
		enlarge(card);
		if (dialog.open) return;
		dialog.showModal();
		// Opening a dialog puts the keyboard's focus on the first link inside it, which draws that
		// link's outline. Put it on the dialog itself; Tab still reaches the links.
		dialog.focus();
	}

	// the arrows either side: to the previous or next picture, without leaving the pop-up
	for (const [link, by] of [[prevPicture, -1], [nextPicture, 1]] as const) {
		link.addEventListener('click', (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // a new tab, as usual
			event.preventDefault();
			const other = zoomed && beside(zoomed.card, by);
			if (other) enlarge(other, by);
		});
	}

	table.addEventListener('click', (event) => {
		const target = event.target as Element;
		// anywhere on a card, except its arrows and the link to the post on its own site
		if (target.closest('button, a.c-source[href]')) return;
		const card = cards.find((c) => c.el.contains(target));
		if (!card || event.button !== 0) return;
		// With Ctrl (or Cmd) held, the caption's own page opens in a new tab, as a link would. The
		// picture is a real link and does that by itself; the rest of the card is given the same.
		if (event.metaKey || event.ctrlKey) {
			if (!target.closest('a[href]')) open(card.list[card.at]!.page, '_blank');
			return;
		}
		if (event.shiftKey || event.altKey) return;
		if (getSelection()?.toString()) return; // that was the end of selecting some text, not a click
		event.preventDefault();
		openZoom(card);
	});
	// the middle button does the same as Ctrl and a click
	table.addEventListener('auxclick', (event) => {
		const target = event.target as Element;
		const card = cards.find((c) => c.el.contains(target));
		if (!card || event.button !== 1 || target.closest('a[href], button')) return;
		event.preventDefault();
		open(card.list[card.at]!.page, '_blank');
	});
	dialog.addEventListener('click', (event) => {
		if (Date.now() - swipedAt < 500) return; // the end of a swipe is not a click
		if (event.target === dialog || event.target === need(dialog, '.zoom')) dialog.close(); // a click on the dimmed page
	});
	dialog.addEventListener('keydown', (event) => {
		if (!zoomed || zoomed.card.list.length < 2) return;
		if (event.key === 'ArrowLeft') step(zoomed.card, -1);
		if (event.key === 'ArrowRight') step(zoomed.card, 1);
	});
	dialog.addEventListener('close', () => {
		zoomed = undefined;
		holder.replaceChildren();
		document.title = SITE_NAME;
		// Return the address to the cards: by going back, if opening the pop-up added to the history;
		// otherwise (the visit began on the caption's address) by rewriting it in place.
		if (history.state?.zoom) history.back();
		else history.replaceState(null, '', home());
	});
	// Back while it is open closes it; Forward onto a caption's address opens it again.
	addEventListener('popstate', () => {
		const card = history.state?.zoom ? cardOf(location.pathname.split('/')[2]) : undefined;
		if (card) openZoom(card, false);
		else if (dialog.open) dialog.close();
	});

	// The cards arrive one after another in order, quickly, on first load and when the order is
	// flipped. Not while searching.
	let arrive = true;

	/** Chooses each card's captions, then lays the cards out in order. Returns how many captions are showing. */
	function deal(): number {
		const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
		const shown: CardState[] = [];
		for (const card of cards) {
			let list = card.faces.filter(
				(m) => (state.sources.size === 0 || state.sources.has(m.source)) && words.every((word) => m.find.includes(word)),
			);
			if (state.oldest) list = [...list.filter((m) => m.date).reverse(), ...list.filter((m) => !m.date)];
			card.list = list;
			card.at = 0;
			if (list.length) shown.push(card);
		}
		// a card sits where its showing caption's date puts it; undated go last; equal dates keep a steady order
		const when = (card: CardState) => card.list[0]!.date;
		const dated = shown
			.filter(when)
			.sort((a, b) =>
				state.oldest
					? when(a).localeCompare(when(b)) || b.index - a.index
					: when(b).localeCompare(when(a)) || a.index - b.index,
			);
		const inOrder = (order = [...dated, ...shown.filter((card) => !when(card))]);

		table!.classList.toggle('is-arriving', arrive);
		arrive = false;
		inOrder.forEach((card, i) => card.el.style.setProperty('--i', String(Math.min(i, 30)))); // later ones arrive together
		// each card in its slot; the empty slot stays last
		table!.replaceChildren(...inOrder.map((card) => card.el.parentElement!), addSlot);
		inOrder.forEach(show);
		empty.hidden = inOrder.length > 0;
		return inOrder.reduce((sum, card) => sum + card.list.length, 0);
	}

	/** The main page's address, carrying the choices so that a filtered view can be shared. */
	function home() {
		const query = new URLSearchParams();
		if (state.q) query.set('q', state.q);
		if (state.sources.size) query.set('source', [...state.sources].join(','));
		if (state.oldest) query.set('order', 'oldest');
		return `/${query.size ? `?${query}` : ''}`;
	}

	/** Shows the choices on the controls, keeps them in the address, and redeals. */
	function update() {
		search.value = state.q;
		for (const chip of chips) {
			const on = state.sources.has(chip.dataset.source ?? '');
			chip.classList.toggle('is-on', on);
			chip.setAttribute('aria-pressed', String(on)); // so screen readers announce on or off
		}
		flip.classList.toggle('is-oldest', state.oldest);
		flip.title = state.oldest ? 'Oldest first' : 'Newest first';
		flip.setAttribute('aria-label', `Order: ${state.oldest ? 'oldest' : 'newest'} first. Switch`);

		if (!dialog.open) history.replaceState(null, '', home());
		remember({ q: state.q, sources: [...state.sources], oldest: state.oldest });

		const showing = deal();
		// the count only appears, inside the search bar, while something narrows the cards
		count.hidden = state.sources.size === 0 && !state.q;
		count.textContent = `${showing} of ${total}`;
	}

	// The arrows on a card turn to its next or previous caption, going round at the ends.
	//
	// A turn is one short move, the same for captions and for pictures. Going forward, what was
	// showing slides off to the left and fades, uncovering the next, which is there from the first
	// moment. Going back, the one before slides in from the left and lands on top. Only position
	// and opacity are animated, which the graphics chip does without re-laying-out the page.
	const REST = { transform: 'none', opacity: 1 };
	const AWAY = { transform: 'translate(-38%, 0) rotate(-4deg)', opacity: 0 };
	/** Slides an element away (forward) or into place (back). */
	const slide = (el: HTMLElement, by: number) =>
		el.animate(by > 0 ? [REST, AWAY] : [AWAY, REST], { duration: 180, easing: by > 0 ? 'cubic-bezier(0.4, 0, 0.7, 1)' : 'cubic-bezier(0.2, 0.7, 0.3, 1)' });
	/** Whether the visitor has asked their device for less movement. */
	const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	/** For a card that is mid-turn: finishes the turn at once. */
	const settle = new WeakMap<HTMLElement, () => void>();

	function step(card: CardState, by: number) {
		if (card.list.length < 2) return;
		card.at = (card.at + by + card.list.length) % card.list.length;
		const now = card.list[card.at]!;
		announce.textContent = `Caption ${card.at + 1} of ${card.list.length}, from ${now.by || 'Anonymous'}: ${now.lines.join(' ')}`;
		// the card that is being looked at: the large copy if it is open, otherwise the card itself
		const root = zoomed?.card === card ? zoomed.el : card.el;
		settle.get(root)?.(); // a click during a turn: finish that turn first
		if (still()) return show(card);

		// Two faces for the length of the turn: a copy of the old caption, and the real face, which
		// takes the new caption straight away. Forward, the copy lies on top and leaves; back, the
		// real face lies on top and arrives.
		const face = need(root, '.c-face');
		const old = face.cloneNode(true) as HTMLElement;
		old.classList.add('c-ghost');
		old.inert = true;
		// its picture is already in memory: draw it in the copy's first frame, not a moment later
		const picture = need<HTMLImageElement>(old, '.c-art img');
		picture.loading = 'eager';
		picture.decoding = 'sync';
		show(card);
		root.append(old);
		const mover = by > 0 ? old : face;
		mover.style.zIndex = '2';
		root.style.zIndex = '3'; // above the cards beside it while it moves

		const moving = slide(mover, by);
		const finish = () => {
			moving.cancel();
			old.remove();
			face.style.zIndex = root.style.zIndex = '';
			settle.delete(root);
		};
		settle.set(root, finish);
		moving.finished.then(finish).catch(() => {}); // or finished early by a faster click
	}

	// On a touch screen, a swipe across the pop-up goes to another picture: to the left for the
	// next one, to the right for the one before. (The arrows either side, which do the same, are
	// hidden on a phone; the arrows on the card still turn through its captions.)
	let swipe: { x: number; y: number } | undefined;
	let swipedAt = 0;
	dialog.addEventListener(
		'touchstart',
		(event) => {
			const touch = event.touches.length === 1 ? event.touches[0] : undefined;
			swipe = touch && { x: touch.clientX, y: touch.clientY };
		},
		{ passive: true },
	);
	dialog.addEventListener(
		'touchend',
		(event) => {
			const touch = event.changedTouches[0];
			if (!swipe || !touch || !zoomed) return;
			const across = touch.clientX - swipe.x;
			const down = touch.clientY - swipe.y;
			swipe = undefined;
			// far enough, and clearly sideways: not a tap, and not a scroll of a long caption
			if (Math.abs(across) < 36 || Math.abs(across) < 1.5 * Math.abs(down)) return;
			swipedAt = Date.now();
			const by = across < 0 ? 1 : -1;
			const other = beside(zoomed.card, by);
			if (other) enlarge(other, by);
		},
		{ passive: true },
	);

	for (const card of cards) {
		need(card.el, '.c-prev').addEventListener('click', () => step(card, -1));
		need(card.el, '.c-next').addEventListener('click', () => step(card, 1));
	}

	search.addEventListener('input', () => {
		state.q = search.value;
		update();
	});
	// each site is a switch: click to add it to what is shown, click again to take it away
	for (const chip of chips) {
		chip.addEventListener('click', () => {
			const source = chip.dataset.source ?? '';
			if (!state.sources.delete(source)) state.sources.add(source);
			update();
		});
	}
	flip.addEventListener('click', () => {
		state.oldest = !state.oldest;
		arrive = true;
		update();
	});
	filters.addEventListener('submit', (event) => event.preventDefault());

	filters.removeAttribute('data-off');
	update();

	// A caption's own address: open the pop-up on it. If the remembered search or filters hide that
	// caption, they are cleared so it can be shown.
	if (startOn) {
		if (!cardOf(startOn)) {
			state.q = '';
			state.sources.clear();
			update();
		}
		const card = cardOf(startOn);
		if (card) openZoom(card, false);
	}
	measureAhead();
}

// ---------- the submit form ----------
//
// Shows the chosen file, then sends the form without leaving the page.

const form = document.querySelector<HTMLFormElement>('form.submit-form');
if (form) {
	const MAX_BYTES = 25 * 1024 * 1024; // a safety cap, only mentioned when someone hits it
	const input = need<HTMLInputElement>(form, 'input[type=file]');
	const link = need<HTMLInputElement>(form, 'input[name=url]');
	const preview = need<HTMLImageElement>(form, '.drop-preview');
	const title = need(form, '.drop-title');
	const button = need<HTMLButtonElement>(form, 'button[type=submit]');
	const note = need(form, '[data-note]');
	const titleText = title.textContent;
	const say = (message: string) => {
		note.hidden = false;
		note.textContent = message;
	};

	input.addEventListener('change', () => {
		const file = input.files?.[0];
		note.hidden = true;
		if (!file) return;
		if (file.size > MAX_BYTES) {
			input.value = '';
			say('That file is over 25 MB. Paste a link to it instead.');
			return;
		}
		title.textContent = file.name;
		preview.hidden = !file.type.startsWith('image/');
		if (!preview.hidden) preview.src = URL.createObjectURL(file);
	});

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (!input.files?.length && link.value.trim() === '') return say('Add a file or a link first.');
		const target = form.getAttribute('action');
		if (!target) return say('Uploads are not switched on yet.');

		button.disabled = true;
		say('Sending...');
		try {
			const response = await fetch(target, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
			const result: { ok: boolean; message: string } = await response.json();
			say(result.message);
			if (result.ok) {
				form.reset();
				title.textContent = titleText;
				preview.hidden = true;
			}
		} catch {
			say("Couldn't send it. Check your connection and try again.");
		} finally {
			button.disabled = false;
		}
	});
}
