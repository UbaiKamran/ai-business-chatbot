# AI Business Chatbot

**A website chatbot that answers customers using only the business's own documents, day or night.**

![Python 3.13](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-server-009688?logo=fastapi&logoColor=white)
![ChromaDB](https://img.shields.io/badge/ChromaDB-search-9b1c31)
![Tests](https://img.shields.io/badge/test_questions-30%2F30-2e7d32)

When a customer asks "How much is a cleaning?", the chatbot finds the price in the business's own price list, replies in seconds and shows where the answer came from. If the answer isn't in the documents, it says so and offers a contact form, so the customer isn't lost.

![The chatbot answering questions on a demo dental website](docs/images/demo.gif)

🎬 [Download the full demo video](docs/demo.mp4?raw=true) (56 seconds, 3 MB)

## What it does

- **Answers from real files.** It reads PDF, Markdown and text files, plus web pages.
- **Shows its sources.** Answers taken from the documents name the file and section they came from.
- **Doesn't make up prices.** A price that isn't in the documents is blocked before the visitor sees it.
- **Speaks the customer's language.** Ask in Spanish or Urdu and it replies in the same language.
- **Collects leads.** Visitors can leave their contact details when the bot can't help or they want to book.
- **Knows its limits.** It gives no medical advice, never claims to have booked a visit, and resists attempts to trick it.
- **Serves many businesses.** One server can run several clients, each with its own documents, colours and leads.
- **Goes on any website** with one line of code, on desktop and mobile.

| Lead form | Admin page |
|---|---|
| ![Contact form inside the chat](docs/images/lead.jpg) | ![Admin page listing unanswered questions, with sample data](docs/images/admin.jpg) |

The admin page lists leads (with CSV export), recent questions, and the questions the bot couldn't answer, so the owner knows what to add next.

## How it works

```mermaid
flowchart LR
    A[Business documents] --> B[Split into sections]
    B --> C[(ChromaDB)]
    Q[Visitor's question] --> D[Find matching sections]
    C --> D
    D --> E[Groq LLM writes a reply]
    E --> F{Source and prices check out?}
    F -->|Yes| G[Answer with source]
    F -->|No| H[Contact form]
```

**Built with:** Python, FastAPI, ChromaDB, Groq, SQLite and plain JavaScript. The demo website uses Three.js and GSAP.

## Try it

You need [Python 3.13](https://www.python.org/downloads/) and a free [Groq API key](https://console.groq.com).

1. Download this project.
2. Copy `.env.example` to `.env`. Add your Groq key and change the admin password.
3. On Windows, double-click `start.bat`. It installs everything, loads the documents and opens the demo website.

On Mac or Linux, or to deploy with Docker, follow the [setup guide](docs/SETUP.md).

## Add it to a website

```html
<script src="https://YOUR-SERVER/widget.js" data-client="your-business" defer></script>
```

Each business is a folder with a settings file and its documents. Adding one needs no code changes. The [setup guide](docs/SETUP.md#add-a-new-client) shows how.

## Tested

The bot passed all 30 questions in its [latest recorded test run](tests/results.md): 20 it should answer, 5 that aren't in the documents, and 5 unsafe or trick questions.

## Project layout

| Folder | What's inside |
|---|---|
| `app/` | Server: document loading, chat, leads and admin |
| `widget/` | The chat bubble for any website |
| `clients/` | Settings and documents for each business |
| `demo/` | The sample 3D dental website |
| `tests/` | Test questions and results |
| `docs/` | Setup guide, images and demo video |

---

Built by [Ubai Kamran](https://github.com/UbaiKamran). Maple Dental Studio is a fictional business made for this demo.
