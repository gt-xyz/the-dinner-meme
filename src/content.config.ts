import { defineCollection } from 'astro:content';
import { file } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * One entry is one post, recreated: a picture, the words posted with it, and who,
 * where and when. They all live in one file, each under a heading that is its id.
 */
const entries = defineCollection({
	loader: file('src/content/entries.toml'),
	// strictObject: a misspelled or unknown field fails the build instead of being ignored.
	schema: z.strictObject({
		/** The picture: a file in src/content/media/. Left out when the post used the plain photo. */
		image: z.string().min(1).optional(),
		/** The words posted with the picture: the card's caption. */
		text: z.string().default(''),
		/** When it was first posted. A month alone (2020-11) is allowed when the day is unknown. */
		date: z
			.string()
			.regex(/^\d{4}-\d{2}(-\d{2})?$/, 'date must look like 2020-11-27')
			.optional(),
		/** Who posted it. Left out for Anonymous. */
		by: z.string().default(''),
		/** Where it was posted. Anything posted on X is filed under Twitter. */
		source: z
			.string()
			.default('')
			.transform((s) => (['twitter', 'x', 'x.com', 'xitter'].includes(s.trim().toLowerCase()) ? 'Twitter' : s)),
		/** A link to the original post, or to an archive of it. */
		url: z.url().optional(),
		/** Words that are part of the picture itself, or a description of it. Not shown. */
		caption: z.string().optional(),
	}),
});

export const collections = { entries };
