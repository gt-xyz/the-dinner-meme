/**
 * The site logos in src/icons/: one single-shape SVG per site, named after it.
 * Each is reduced to its drawing data, keyed by site: { twitter: "M23.9 4.5c..." }.
 */
const files = import.meta.glob<string>('../icons/*.svg', { eager: true, query: '?raw', import: 'default' });

export const ICONS: Record<string, string> = Object.fromEntries(
	Object.entries(files).flatMap(([path, svg]) => {
		const drawing = svg.match(/<path d="([^"]+)"/)?.[1];
		const name = path.split('/').pop()!.replace(/\.svg$/, '');
		return drawing ? [[name, drawing]] : [];
	}),
);
