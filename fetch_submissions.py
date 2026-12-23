#!/usr/bin/env python3
"""Collect pending submissions from the upload Worker into inbox/submissions/.

Each file is saved there, its details are appended to inbox/submissions/submissions.toml
as a block headed by its id (the same shape as src/content/entries.toml, ready to check and copy across),
and it is then removed from the Worker. Link-only submissions are listed in the same file.

Needs the Worker's address and the admin passphrase, from a file named .submissions.env:

    URL=https://dinner-meme-submit.yourname.workers.dev
    KEY=the passphrase you set

or from the environment variables SUBMISSIONS_URL and SUBMISSIONS_KEY.
Usage:  python3 fetch_submissions.py
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "inbox" / "submissions"


def settings():
    values = {}
    env_file = ROOT / ".submissions.env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    url = os.environ.get("SUBMISSIONS_URL", values.get("URL", "")).rstrip("/")
    key = os.environ.get("SUBMISSIONS_KEY", values.get("KEY", ""))
    if not url or not key:
        sys.exit("Set URL and KEY in .submissions.env first (see the top of this file).")
    return url, key


def call(url, key, path, method="GET"):
    request = urllib.request.Request(url + path, method=method, headers={
        "Authorization": f"Bearer {key}",
        "User-Agent": "fetch-submissions",
    })
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def quote(text):
    return '"' + str(text).replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    url, key = settings()
    pending = json.loads(call(url, key, "/pending"))
    if not pending:
        print("Nothing waiting.")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    log = OUT / "submissions.toml"
    for item in pending:
        # written as a block headed by its id, ready to check and paste into src/content/entries.toml
        lines = [f"[{item['id']}]"]
        if item.get("ext"):
            name = f"{item['id']}.{item['ext']}"
            (OUT / name).write_bytes(call(url, key, f"/pending/{item['id']}"))
            lines.append(f"image = {quote(name)}")
        else:
            name = f"link-{item['id']}"            # nothing to download: only a link was sent
            lines.insert(0, "# Only a link was sent. Save the picture from `url` into src/content/media/ and add an `image` line.")
        for field in ("date", "by", "source", "url"):
            if item.get(field):
                lines.append(f"{field} = {quote(item[field])}")
        lines.append(f"# received {item.get('received', '')}")
        with log.open("a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n\n")
        call(url, key, f"/pending/{item['id']}", method="DELETE")   # only after it is safely saved
        print("saved", name)
    print(f"{len(pending)} collected into {OUT}")


if __name__ == "__main__":
    main()
