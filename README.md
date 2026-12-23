# The Dinner Meme

Source for [thedinner.meme](https://thedinner.meme), an archive of the dinner meme.

The site is a collection of trading cards. Each picture is one card; each caption posted with that picture is a face of it, and arrows on the card turn between them. Clicking a card shows it large.

## How it works

It is a static site built with [Astro](https://astro.build). One data file goes in and a folder of plain HTML comes out.

```
src/content/entries.toml   every entry: one block each, headed by its id
src/content/media/         the pictures those entries use
        |
   npm run build           checks the data, resizes the pictures, writes the pages
        |
      dist/                the finished site
```

## Adding an entry

Each entry is one post, recreated by the site: a picture, the words posted with it, and who, where and when.

1. Put the picture in `src/content/media/`, cropped to the picture alone, with no screenshot around it. Skip this if the post used the plain photo.
2. Add a block to `src/content/entries.toml`. Only the heading is required.

```toml
[2020-11-27-how-was-your-walk]             # its id, and its address: thedinner.meme/m/2020-11-27-how-was-your-walk/
image = "2020-11-27-how-was-your-walk.jpg" # a file in media/; leave out for the plain photo
text = "\"How was your walk?\" \"Good\""    # the words posted with it: the card's caption
date = "2020-11-27"                        # shown as 11/27/20; the cards sort by it, undated entries go last
by = "@kewlshrek"                          # who posted it; shown as Anonymous when left out
source = "Twitter"                         # where it was posted; also picks the card's colour and logo
url = "https://..."                        # a link to the original post
caption = "..."                            # words inside the picture, or a description; not shown, used for search
```

Entries that share a picture become one card on the main page, with arrows to turn between their captions.

The build stops with a message if a field is misspelled, a date is malformed, two blocks share an id, or an entry names a picture that is not in `media/`. It warns about a picture no entry uses. The rules are in `src/content.config.ts`.

## Running it

Needs Node 22 or newer (`nvm use` picks the right one).

```
npm install        # once
npm run dev        # the site at http://localhost:4321, reloading as files change
npm run build      # writes the site to dist/
npm run preview    # serves dist/ as it will be published
npm run validate   # type-check, build, and check every link; run before publishing
```

## Where things are

- `src/content/` holds the archive: `entries.toml` and `media/`.
- `src/lib/site.ts` holds the settings: site name, description, the outside links, the Worker's address.
- `src/lib/archive.ts` turns the entries into cards: it fills in what can be derived, orders them, and gathers those that share a picture.
- `src/pages/` has one file per kind of page: `index.astro` (the cards), `m/[id].astro` (each caption's own address: the same cards, with that caption's card open large), `submit.astro` and `404.astro`.
- `src/layouts/Base.astro` is the frame every page shares; `src/components/` has the card, the gallery of cards with its pop-up, and the bar of buttons.
- `src/styles/global.css` is the stylesheet. The colours and fonts are the block at the top.
- `src/scripts/site.ts` runs in the browser: it flips, searches, filters and orders the cards, opens a card large, sizes each caption to its card, and runs the submit form. The pages work without it, showing each card's newest caption.
- `src/icons/` holds one logo per site, shown on a badge in that site's colour (set in the stylesheet).

## Submissions

The submit form sends to a small Cloudflare Worker (`worker/src/index.js`). It checks each upload and holds it privately; nothing is published until it is added to the archive by hand.

Try it on this machine, in two terminals:

```
cd worker && npm install && npm run dev                      # the Worker, at http://localhost:8787
PUBLIC_SUBMIT_URL=http://localhost:8787/submit npm run dev   # the site, sending to it
```

Collect what has been submitted into `inbox/submissions/`:

```
SUBMISSIONS_URL=http://localhost:8787 SUBMISSIONS_KEY=local-test-key python3 fetch_submissions.py
```

For the live site, put the Worker's address in `SUBMIT_URL` in `src/lib/site.ts`, and put its address and passphrase in `.submissions.env`, which is not committed (see the top of `fetch_submissions.py`).

## Publishing

Push to `main`. GitHub builds the site and publishes it to GitHub Pages, which serves it at thedinner.meme (`.github/workflows/deploy.yml`). The build runs `npm run validate` first; if that fails, nothing is published and the live site stays as it was.
