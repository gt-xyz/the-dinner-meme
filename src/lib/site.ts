/** Site-wide settings. The live address is `site` in astro.config.mjs. */

export const SITE_NAME = 'The Dinner Meme';

/** Shown in search results, and under the title when a link is pasted into a chat. */
export const DESCRIPTION = 'A collection of variants.';

/**
 * Where the submit form sends uploads: the address of the Worker, ending in /submit.
 * Empty (the '' at the end) means uploads are switched off; the live Worker's address goes there.
 * PUBLIC_SUBMIT_URL overrides it for one run, e.g. to test against the Worker on this machine.
 */
export const SUBMIT_URL: string =
	import.meta.env.PUBLIC_SUBMIT_URL ?? 'https://dinner-meme-submit.gt-xyz.workers.dev/submit';

/** Buttons shown in the bar on the main page, next to "Submit a meme". */
export const LINKS = [
	{
		label: 'Know Your Meme',
		url: 'https://knowyourmeme.com/memes/white-family-welcoming-you-back-to-the-table-look-who-decided-to-come-out-of-their-room',
	},
];

/** The original photo, in src/content/media/: the picture of every entry that names none. */
export const PLAIN_PHOTO = '2013-09-03-original.jpg';
