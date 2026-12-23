# Maintaining the site

Notes for running thedinner.meme: adding entries, handling submissions, publishing, and where everything lives.

## The short version

- The site shows exactly what is in `src/content/entries.toml`. Nothing else can put a card on it.
- Publishing is `git push`. GitHub checks and builds the site, then puts it live.
- Submissions from the form wait in a private store. They reach the site only if you collect them, look at them, and add them to `entries.toml` yourself.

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

3. Run `npm run dev` and look at the card.
4. Commit and push.

Entries that share a picture become one card, with arrows to turn between their captions. To remove an entry, delete its block (and its picture, if no other entry uses it) and push.

The build stops with a message if a field is misspelled, a date is malformed, two blocks share an id, or an entry names a picture that is not in `media/`. It warns about a picture no entry uses. The rules are in `src/content.config.ts`.

A new site (one not yet among 4chan, Imgflip, Instagram, Reddit, Threads and Twitter) shows as a grey card with no logo until it is given a colour in `src/styles/global.css` (the `.src-...` lines) and a logo in `src/icons/`.

## Running it

Needs Node 22 or newer. `nvm use` in the project folder picks the right one.

```
npm install        # once
npm run dev        # the site at http://localhost:4321, reloading as files change
npm run build      # writes the site to dist/
npm run preview    # serves dist/ as it will be published
npm run validate   # type-check, build, and check every link
```

## Publishing

Push to `main`. GitHub then runs `.github/workflows/deploy.yml`: it runs `npm run validate`, and publishes to GitHub Pages only if that passes. If it fails, the live site stays as it was; the Actions tab of the repository shows what went wrong.

Running `npm run validate` before pushing catches the same problems sooner.

## Submissions

### What happens to one

1. Someone sends a file or a link through the form at `/submit/`. It goes to the Worker, not to the site or the repository.
2. The Worker checks it (size, how many that visitor has sent this hour, that it came from the site) and stores it privately. Only the passphrase can list or read what is stored. Anything not collected within 30 days is deleted.
3. You collect what is waiting:

   ```
   python3 fetch_submissions.py
   ```

   Files are saved in `inbox/submissions/`, and their details are appended to `inbox/submissions/submissions.toml`, one block each, in the same shape as `entries.toml`. Collected items are removed from the Worker. `inbox/` is ignored by git.
4. You review them. Delete what you don't want.
5. For each one you approve, follow "Adding an entry" above: move the picture into `src/content/media/`, copy its block into `entries.toml`, check the details and the link, then commit and push.

The Worker has no access to the repository or the site. Step 5 is the only way a submission is published.

### Settings it needs

`fetch_submissions.py` reads the Worker's address and the passphrase from `.submissions.env` in the project folder (ignored by git):

```
URL=https://dinner-meme-submit.YOURNAME.workers.dev
KEY=the passphrase
```

The form's own target is `SUBMIT_URL` in `src/lib/site.ts`: the Worker's address ending in `/submit`. Empty means the form says uploads are switched off.

### Changing or redeploying the Worker

The Worker is `worker/src/index.js`; its settings are `worker/wrangler.toml`.

```
cd worker
npm install              # once
npx wrangler login       # once per machine
npx wrangler deploy      # put the current code live
npx wrangler secret put ADMIN_KEY   # change the passphrase (then update .submissions.env)
```

### Trying it on this machine

Two terminals. Nothing here touches the live Worker.

```
cd worker && npm run dev                                     # a local Worker, at http://localhost:8787
PUBLIC_SUBMIT_URL=http://localhost:8787/submit npm run dev   # the site, sending to it
```

Collect from the local Worker (its passphrase is in `worker/.dev.vars`):

```
SUBMISSIONS_URL=http://localhost:8787 SUBMISSIONS_KEY=local-test-key python3 fetch_submissions.py
```

## Where things are

- `src/content/` holds the collection: `entries.toml` and `media/`.
- `src/lib/site.ts` holds the settings: site name, description, the outside links, the Worker's address.
- `src/lib/archive.ts` turns the entries into cards: it fills in what can be derived, orders them, and gathers those that share a picture.
- `src/pages/` has one file per kind of page: `index.astro` (the cards), `m/[id].astro` (each caption's own address: the same cards, with that caption's card open large), `submit.astro` and `404.astro`.
- `src/layouts/Base.astro` is the frame every page shares; `src/components/` has the card, the gallery of cards with its pop-up, and the bar of buttons.
- `src/styles/global.css` is the stylesheet. The colours and fonts are the block at the top.
- `src/scripts/site.ts` runs in the browser: it flips, searches, filters and orders the cards, opens a card large, sizes each caption to its card, and runs the submit form. The pages work without it, showing each card's newest caption.
- `src/icons/` holds one logo per site, shown on a badge in that site's colour.
- `scripts/check-links.mjs` is the link check that `npm run validate` runs.
- `worker/` is the upload Worker; `fetch_submissions.py` collects from it.

## The accounts involved

- **Porkbun** holds the domain and its DNS records: four `A` and four `AAAA` records pointing the bare domain at GitHub Pages, a `CNAME` for `www`, and the `MX`/`TXT` records that run email forwarding (leave those alone).
- **GitHub** holds the repository and serves the site (Settings → Pages: source "GitHub Actions", custom domain `thedinner.meme`, HTTPS enforced).
- **Cloudflare** runs the Worker and its private store. The domain is not on Cloudflare.
