# AI Business Chatbot setup guide

A website chatbot that answers only from a business's own documents. If the answer is not there, it says so and offers a contact form. One server can run many clients, each with separate data.

`demo/` is a sample website for a fictional clinic, Maple Dental Studio.

| Folder | What it holds |
|---|---|
| `clients/<client_id>/` | One client's settings and documents |
| `app/` | The server: ingest, chat, leads, admin |
| `widget/widget.js` | The chat bubble for any website |
| `tests/` | 30 test questions and the latest results |
| `storage/` | Search index, leads and chat logs (created when you run it, never commit it) |

## Quick start on Windows

Double-click `start.bat`. The first time, it installs what it needs, then asks you to choose an admin password. After that it loads the documents and opens the website. Keep the black window open while you use the site, and close it to stop.

You need Python 3.13 and a `.env` file with your Groq key first (see below).

## Local setup

You need Python 3.13 and a free API key from [console.groq.com](https://console.groq.com). Commands are for Windows PowerShell. On Mac or Linux, use `.venv/bin/python` instead of `.\.venv\Scripts\python`.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
```

Open `.env` and fill in:

| Setting | Meaning |
|---|---|
| `GROQ_API_KEY` | Your Groq key. It stays on the server. |
| `MODEL_NAME` | A Groq model that supports strict JSON schema output, such as `openai/gpt-oss-120b` |
| `ADMIN_PASSWORD` | Password for the admin page. If it is empty, the admin page is turned off. |

Then load the documents and start the server:

```powershell
.\.venv\Scripts\python -m app.ingest maple-dental
.\.venv\Scripts\python -m uvicorn app.main:app --port 8100
```

- Website: http://localhost:8100
- Admin: http://localhost:8100/admin

The first ingest downloads the embedding model (about 80 MB).

## Add a new client

1. Create `clients/<client_id>/`. Use lowercase letters, numbers and dashes, for example `green-garage`.
2. Copy `clients/maple-dental/config.json` into it and change the values (see below).
3. Put the client's files in `clients/<client_id>/data/`.
4. Run `.\.venv\Scripts\python -m app.ingest <client_id>`

No code changes or restart are needed. Run the same command again whenever the documents change. It updates changed text, removes old text and never creates duplicates.

**Files that work**

- `.md`: use `#` headings.
- `.txt`: put headings on their own line in CAPITALS.
- `.pdf`: must contain real text. Scanned images are not read. Headings are found by their larger font.
- `urls.txt`: one web page address per line. Pages that need JavaScript to show their text are not supported.

Short sections with clear headings give the best answers.

**config.json**

| Setting | Meaning |
|---|---|
| `business_name`, `welcome_message`, `suggested_questions`, `contact` | Text shown in the chat |
| `colors` | `primary` and `text_on_primary`, as hex codes. Pick a pair that is easy to read. |
| `lead_note` | Optional line in the contact form |
| `allowed_origins` | Websites that may use this chatbot, such as `https://www.example.com`. No slash at the end. List `www` and non-`www` separately. |
| `relevance_threshold` | How close a section must be to the question. Lower is stricter. 0.7 suits the demo. |
| `top_k` | The most sections sent to the model per question |
| `max_message_length`, `rate_limit_per_minute` | Limits per message and per visitor |

## Add the widget to a website

Paste this before `</body>`:

```html
<script src="https://YOUR-SERVER/widget.js" data-client="green-garage" defer></script>
```

Then add the website's address to `allowed_origins`. If the bubble does not appear, open the browser console: the widget prints the reason there.

Any button on the website can also open the chat. Add a question and it is sent straight away:

```html
<button data-chat-open>Ask a question</button>
<button data-chat-open="Do you accept walk-ins?">Do you accept walk-ins?</button>
```

## The demo website

`demo/` is plain HTML, CSS and JavaScript with no build step. `model.js` builds the 3D teeth in code, and `site.js` runs the motion. Prices on a tapped tooth are listed at the top of `site.js`, so change them together with the price list. Everything it uses is in the folder: Three.js (MIT), GSAP (free under its standard licence, see gsap.com/standard-license), and the Anybody and Figtree fonts (OFL). Browsers without 3D see a still picture, and visitors who prefer reduced motion skip the opening animation.

## Admin page

`/admin` shows leads (with CSV export), recent questions and unanswered questions. Unanswered questions tell you what to add to the documents. Times are in UTC.

## Tests

```powershell
.\.venv\Scripts\python tests\run_tests.py --retrieval    # search only, uses no Groq requests
.\.venv\Scripts\python tests\run_tests.py                # all 30, writes tests\results.md
.\.venv\Scripts\python tests\run_tests.py --only 3 19    # selected questions
```

A full run uses about 31 Groq requests and takes a few minutes, because it waits for Groq's per-minute limit. To tune `relevance_threshold`, run `--retrieval` and set it a little above the largest distance shown for an answerable question.

## Deployment

The server needs to run all the time and keep the `storage` folder, so use a VPS or a container host with a persistent disk. About 1 GB of memory is a sensible start.

```bash
docker build -t business-chatbot .
docker run -d --name chatbot --restart unless-stopped -p 127.0.0.1:8100:8100 --env-file .env -v chatbot-data:/srv/storage business-chatbot
```

The container loads all client documents each time it starts. After changing `clients/`, build and run it again. Leads and logs are kept in the `chatbot-data` volume.

Before going live:

1. Put it behind HTTPS, for example with Caddy: `chat.example.com { reverse_proxy 127.0.0.1:8100 }`. A widget on an `https` site cannot load from an `http` server.
2. Add the real website address, and the server's own address if you host the demo there, to `allowed_origins`.
3. Behind a proxy, set `FORWARDED_ALLOW_IPS` to the proxy's IP address. Otherwise all visitors share one rate limit.
4. Use a long `ADMIN_PASSWORD`.
5. Check your Groq plan. Limits differ by account, and a small daily limit runs out quickly on a busy site. When it does, visitors see a friendly message with the business's contact details.
6. Leads and chat logs contain personal data. Back up `storage`, limit who can see it, and agree with the client how long to keep it.

Run only one worker process, because rate limits and admin sign-ins are kept in memory.
