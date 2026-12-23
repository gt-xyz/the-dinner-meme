// The upload relay for thedinner.meme. It runs on Cloudflare Workers.
//
//   POST   /submit          public: take a file or a link, check it, hold it privately
//   GET    /pending         admin:  list what is waiting
//   GET    /pending/<id>    admin:  download one file
//   DELETE /pending/<id>    admin:  remove one after it has been downloaded
//
// Nothing here is ever public. Submissions sit in a private key-value store
// (the SUBMISSIONS binding) until fetch_submissions.py collects them, or for 30 days.

const MAX_FILE_BYTES = 25 * 1024 * 1024;   // the store's limit for one item
const MAX_PER_HOUR = 10;                   // submissions allowed per visitor per hour
const KEEP_SECONDS = 30 * 24 * 60 * 60;    // unclaimed submissions expire after 30 days
const MAX_META_BYTES = 1000;               // the store allows 1024 bytes of details per item

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/submit") {
        if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request, env) });
        if (request.method === "POST") return await submit(request, env);
        return text("Use the form on the site.", 405);
      }
      if (url.pathname === "/pending" || url.pathname.startsWith("/pending/")) {
        if (!isAdmin(request, env)) return text("Not allowed.", 401);
        const id = decodeURIComponent(url.pathname.slice("/pending/".length));
        if (url.pathname === "/pending" && request.method === "GET") return await listPending(env);
        if (id && request.method === "GET") return await getPending(env, id);
        if (id && request.method === "DELETE") return await deletePending(env, id);
      }
      return text("Not found.", 404);
    } catch (error) {
      console.error(error);
      return text("Something went wrong.", 500);
    }
  },
};

// ---------- the public part ----------

async function submit(request, env) {
  // Only accept forms sent from the site itself.
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins(env).includes(origin)) return reply(request, env, 403, "This form only works from the site.");

  // Refuse oversized uploads before reading them.
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > MAX_FILE_BYTES + 100_000) return reply(request, env, 413, "That file is over 25 MB. Paste a link to it instead.");

  // No more than a few submissions per visitor per hour.
  const visitor = await rateKey(request, env);
  const count = Number((await env.SUBMISSIONS.get(visitor)) || 0);
  if (count >= MAX_PER_HOUR) return reply(request, env, 429, "That's a lot of memes. Try again in an hour.");

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(request, env, 400, "That didn't arrive as a form.");
  }

  // A hidden field people never see. Only bots fill it in; pretend it worked and drop it.
  if (clean(form.get("website"), 200)) return reply(request, env, 200, "Got it. Thanks!");

  const file = form.get("file");
  const hasFile = file && typeof file !== "string" && file.size > 0;
  const link = clean(form.get("url"), 400);
  if (!hasFile && !link) return reply(request, env, 400, "Add a file or a link first.");
  if (link && !/^https?:\/\/[^\s]+$/i.test(link)) return reply(request, env, 400, "That link doesn't look right. It should start with https://");

  let bytes = new ArrayBuffer(0);
  let extension = "";
  if (hasFile) {
    if (file.size > MAX_FILE_BYTES) return reply(request, env, 413, "That file is over 25 MB. Paste a link to it instead.");
    bytes = await file.arrayBuffer();
    extension = sniff(new Uint8Array(bytes.slice(0, 16)));
    if (!extension) return reply(request, env, 415, "That isn't an image or video we can take.");
  }

  const date = clean(form.get("date"), 10);
  const details = {
    received: new Date().toISOString(),
    ext: extension,                       // "" means the submission is only a link
    size: bytes.byteLength,
    url: link,
    by: clean(form.get("by"), 80),
    source: clean(form.get("source"), 60),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
  };
  if (new TextEncoder().encode(JSON.stringify(details)).length > MAX_META_BYTES) {
    return reply(request, env, 400, "Those details are too long. Shorten them a little.");
  }

  const id = `${details.received.replace(/[-:.TZ]/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 8)}`;
  await env.SUBMISSIONS.put(`sub:${id}`, bytes, { metadata: details, expirationTtl: KEEP_SECONDS });
  await env.SUBMISSIONS.put(visitor, String(count + 1), { expirationTtl: 3600 });

  return reply(request, env, 200, "Got it. Thanks!");
}

// Trim a text field and cap its length. Anything that isn't text becomes "".
function clean(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

// Work out the real file type from its first bytes, not from its name. "" means not accepted.
function sniff(b) {
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (ascii(0, 4) === "GIF8") return "gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand.startsWith("avi")) return "avif";
    if (brand.startsWith("qt")) return "mov";
    return "mp4";
  }
  return "";
}

// A per-visitor, per-hour counter name. The address is scrambled together with a secret,
// so the stored name can't be turned back into an IP address.
async function rateKey(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const hour = new Date().toISOString().slice(0, 13);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${env.ADMIN_KEY || ""}|${ip}|${hour}`));
  const hex = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, "0")).join("");
  return `rate:${hex.slice(0, 32)}`;
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function cors(request, env) {
  const origin = request.headers.get("Origin");
  return origin && allowedOrigins(env).includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Accept", Vary: "Origin" }
    : {};
}

// Answer the form. The site's script asks for JSON and shows the message in place.
// A browser with scripts turned off gets a plain page with the message and a way back.
function reply(request, env, status, message) {
  if ((request.headers.get("Accept") || "").includes("application/json")) {
    return new Response(JSON.stringify({ ok: status === 200, message }), {
      status,
      headers: { "Content-Type": "application/json", ...cors(request, env) },
    });
  }
  const back = env.SITE_URL ? `<p><a href="${env.SITE_URL}/">Back to the site</a></p>` : "";
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${message}</title><body style="font-family: arial, sans-serif; margin: 3rem auto; max-width: 30rem; padding: 0 1rem"><h1>${message}</h1>${back}</body>`;
  return new Response(page, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function text(message, status = 200) {
  return new Response(message + "\n", { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

// ---------- the admin part, used by fetch_submissions.py ----------

function isAdmin(request, env) {
  const given = request.headers.get("Authorization") || "";
  const wanted = `Bearer ${env.ADMIN_KEY || ""}`;
  if (!env.ADMIN_KEY || given.length !== wanted.length) return false;
  let difference = 0;                       // compare every character, so timing reveals nothing
  for (let i = 0; i < wanted.length; i++) difference |= given.charCodeAt(i) ^ wanted.charCodeAt(i);
  return difference === 0;
}

async function listPending(env) {
  const items = [];
  let cursor;
  do {
    const page = await env.SUBMISSIONS.list({ prefix: "sub:", cursor });
    for (const key of page.keys) items.push({ id: key.name.slice(4), ...key.metadata });
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return new Response(JSON.stringify(items), { headers: { "Content-Type": "application/json" } });
}

async function getPending(env, id) {
  const bytes = await env.SUBMISSIONS.get(`sub:${id}`, "arrayBuffer");
  if (bytes === null) return text("Not found.", 404);
  return new Response(bytes, { headers: { "Content-Type": "application/octet-stream" } });
}

async function deletePending(env, id) {
  await env.SUBMISSIONS.delete(`sub:${id}`);
  return text("Deleted.");
}
