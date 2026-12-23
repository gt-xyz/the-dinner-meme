// Checks the built site in dist/: every link and picture address on every page must lead to a
// file that exists. Run after a build; `npm run validate` does both. Exits with an error if not.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const DIST = 'dist';

/** Every file under a folder. */
function walk(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? walk(path) : [path];
	});
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();

const pages = walk(DIST).filter((path) => path.endsWith('.html'));
const problems = [];
let links = 0;
for (const page of pages) {
	const html = readFileSync(page, 'utf8');
	for (const [, address] of html.matchAll(/(?:href|src)="([^"#?]+)/g)) {
		if (/^[a-z]+:/i.test(address)) continue; // an outside link
		links++;
		const base = address.startsWith('/') ? DIST : dirname(page);
		const target = join(base, decodeURIComponent(address));
		if (!isFile(target) && !isFile(join(target, 'index.html'))) {
			problems.push(`${relative(DIST, page)}: broken link ${address}`);
		}
	}
}

console.log(`${pages.length} pages, ${links} links checked`);
for (const problem of problems) console.error('PROBLEM:', problem);
process.exit(problems.length ? 1 : 0);
