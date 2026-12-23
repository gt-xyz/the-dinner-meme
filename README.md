# The Dinner Meme

The source for [thedinner.meme](https://thedinner.meme), a collection of the variants of one meme: a family at a dinner table, turning to welcome you back.

Each variant is shown as a trading card. A picture is one card, and every caption posted with that picture is a face of it. Each card names who posted it, where and when, and links to the original post.

## Know a variant that's missing?

Send it through the form at [thedinner.meme/submit](https://thedinner.meme/submit/): a file or a link, with whatever you know about where it came from. Submissions are reviewed by hand before anything is added.

The collection is curated, not complete.

## How it's built

A static site made with [Astro](https://astro.build). The whole collection is one data file, `src/content/entries.toml`, plus the pictures in `src/content/media/`; the build turns them into plain HTML. There is no database, no tracking and no ads. The submit form posts to a small Cloudflare Worker (`worker/`) that holds uploads privately until they are reviewed.

To run it on your own machine, with Node 22 or newer:

```
npm install
npm run dev
```

[MAINTAINING.md](MAINTAINING.md) has the rest: adding entries, handling submissions and publishing.

## Credits

The pictures and captions belong to the people who made and posted them; each card links to its source. Most of the site logos are from [Simple Icons](https://simpleicons.org).
