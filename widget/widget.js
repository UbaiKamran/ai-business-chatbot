/* Business data chatbot widget.
   <script src="https://YOUR-SERVER/widget.js" data-client="client-id" defer></script>
   Everything lives in a shadow root, so host site styles and widget styles never mix.
   All text is added with textContent, never as HTML. */
(function () {
  "use strict";
  const script = document.currentScript;
  const clientId = script && script.dataset.client;
  if (!clientId) return console.error("Chat widget: add data-client to the script tag.");
  if (document.querySelector("business-chat")) return;
  const server = new URL(script.src).origin;

  const CSS = `
:host { all: initial !important; display: block !important; direction: ltr !important;
  --primary: #1f5f8b; --on-primary: #fff; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
[hidden] { display: none !important; }
svg { display: block; }
button, input, textarea { font-size: 15px; line-height: 1.4; margin: 0; }
button { cursor: pointer; }
:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }

.bubble { position: fixed; right: 24px; bottom: 24px; z-index: 2147483000; width: 60px; height: 60px;
  border: 0; border-radius: 50%; background: var(--primary); color: var(--on-primary);
  box-shadow: 0 0 0 2px var(--on-primary), 0 6px 20px rgba(15, 30, 35, .28); display: grid; place-items: center; transition: transform .15s; }
.bubble:hover { transform: scale(1.06); }
.bubble:focus-visible { outline-color: #fff; box-shadow: 0 0 0 6px var(--primary); }
.bubble svg { width: 28px; height: 28px; }

.panel { position: fixed; right: 24px; bottom: 98px; z-index: 2147483001; width: 384px; max-width: calc(100vw - 32px);
  height: 600px; max-height: calc(100vh - 122px); display: flex; flex-direction: column; overflow: hidden;
  background: #fff; color: #1d2a2c; border-radius: 16px; box-shadow: 0 16px 48px rgba(15, 30, 35, .26);
  font-size: 15px; line-height: 1.45; animation: open .42s cubic-bezier(.2, .8, .2, 1); }
@keyframes open { from { clip-path: circle(0 at calc(100% - 30px) calc(100% + 44px)); } to { clip-path: circle(150% at calc(100% - 30px) calc(100% + 44px)); } }
.head { display: flex; align-items: center; gap: 12px; padding: 14px 12px 14px 18px; background: var(--primary); color: var(--on-primary); }
.head div { flex: 1; min-width: 0; }
.title { font-size: 16px; font-weight: 650; }
.subtitle { font-size: 13px; }
.close { width: 40px; height: 40px; padding: 8px; border: 0; border-radius: 8px; background: none; color: inherit; }
.close:hover { background: rgba(255, 255, 255, .16); }
.close:focus-visible { outline-color: currentColor; outline-offset: -3px; }

.log { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 18px 16px; display: flex; flex-direction: column; gap: 10px; }
.msg { max-width: 86%; padding: 10px 14px; border-radius: 14px; white-space: pre-line; overflow-wrap: anywhere; }
.msg, .lead { animation: arrive .28s cubic-bezier(.2, .8, .2, 1); }
@keyframes arrive { from { opacity: 0; transform: translateY(8px) scale(.97); } }
.bot { align-self: flex-start; background: #eef2f2; border-bottom-left-radius: 4px; }
.user { align-self: flex-end; background: var(--primary); color: var(--on-primary); border-bottom-right-radius: 4px; }
.source { align-self: flex-start; max-width: 86%; margin: -4px 0 4px 4px; font-size: 12.5px; color: #536466; overflow-wrap: anywhere; }
.source a { color: inherit; }
.typing { display: flex; gap: 5px; padding: 15px 14px; }
.typing i { width: 7px; height: 7px; border-radius: 50%; background: #6d7f81; animation: blink 1.2s infinite; }
.typing i:nth-child(2) { animation-delay: .18s; }
.typing i:nth-child(3) { animation-delay: .36s; }
@keyframes blink { 0%, 60%, 100% { opacity: .3; } 30% { opacity: 1; } }

.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chips button { padding: 8px 13px; border: 1px solid var(--primary); border-radius: 18px; background: #fff; color: #1d2a2c; font-size: 14px; text-align: left; }
.chips button:hover { background: #eef2f2; }

.lead { display: grid; gap: 10px; padding: 14px; border: 1px solid #cfd9d9; border-radius: 14px; }
.lead b { font-size: 15px; font-weight: 650; }
.lead label { display: grid; gap: 4px; font-size: 13.5px; color: #34474a; }
.lead input:not([type=checkbox]), .lead textarea { width: 100%; padding: 9px 11px; border: 1px solid #93a4a6; border-radius: 8px; background: #fff; color: #1d2a2c; resize: vertical; }
.lead .pair { display: grid; grid-template-columns: 1fr 1.25fr; gap: 10px; }
.lead .consent { grid-template-columns: 18px 1fr; gap: 9px; align-items: start; }
.lead .consent input { width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--primary); }
.lead .note { margin: 0; font-size: 13px; color: #536466; }
.lead .error { margin: 0; font-size: 14px; color: #a32a1e; }
.lead .send { padding: 10px 14px; border: 0; border-radius: 8px; background: var(--primary); color: var(--on-primary); font-weight: 600; }

.ask { display: flex; gap: 8px; padding: 12px; border-top: 1px solid #dde4e4; }
.ask input { flex: 1; min-width: 0; padding: 10px 14px; border: 1px solid #93a4a6; border-radius: 10px; background: #fff; color: #1d2a2c; }
.ask input:focus-visible, .lead input:focus-visible, .lead textarea:focus-visible { outline-width: 2px; outline-offset: -1px; }
.ask input::placeholder { color: #5f7072; }
.ask button { width: 44px; flex: none; padding: 10px; border: 0; border-radius: 10px; background: var(--primary); color: var(--on-primary); }
button:disabled { opacity: .5; cursor: default; }

@media (max-width: 520px) {
  .panel { inset: 0; width: 100%; max-width: none; height: 100vh; height: 100dvh; max-height: none; border-radius: 0; }
  .open .bubble { display: none; }
  .bubble { right: 16px; bottom: 16px; }
  button, input, textarea, .lead input:not([type=checkbox]), .lead textarea { font-size: 16px; } /* stops iOS zooming in */
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } .typing i { opacity: .7; } }`;

  const ICONS = {
    chat: "M4 5.5h16v11H11l-5 4v-4H4z",
    close: "M6 6l12 12M18 6L6 18",
    send: "M5 12h13M12.5 6l6 6-6 6",
  };

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }

  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const attributes = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2,
      "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
    for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    return svg;
  }

  // crypto.randomUUID is missing on plain http sites, so build the id by hand.
  const sessionId = Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (b) => b.toString(16).padStart(2, "0")).join("");

  async function post(path, data) {
    let response, body;
    try {
      response = await fetch(server + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_id: clientId, ...data }),
        signal: AbortSignal.timeout(60000),
      });
      body = await response.json();
    } catch {
      throw new Error("Sorry, I can't connect right now. Please try again in a moment.");
    }
    if (!response.ok) {
      throw new Error(typeof body.detail === "string" ? body.detail : "Sorry, something went wrong. Please try again.");
    }
    return body;
  }

  function start(config) {
    const host = document.createElement("business-chat");
    const root = host.attachShadow({ mode: "open" });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet];
    } catch {
      root.append(el("style", { textContent: CSS })); // older browsers
    }
    const colors = config.colors || {};
    if (CSS_ok(colors.primary)) host.style.setProperty("--primary", colors.primary);
    if (CSS_ok(colors.text_on_primary)) host.style.setProperty("--on-primary", colors.text_on_primary);

    const log = el("div", { className: "log", role: "log", "aria-live": "polite", tabIndex: 0, "aria-label": "Conversation" });
    const input = el("input", { type: "text", maxLength: config.max_message_length, autocomplete: "off",
      placeholder: "Type your question", "aria-label": "Your question", dir: "auto" });
    const send = el("button", { type: "submit", "aria-label": "Send" }, icon("send"));
    const ask = el("form", { className: "ask" }, input, send);
    const close = el("button", { type: "button", className: "close", "aria-label": "Close chat" }, icon("close"));
    const panel = el("div", { className: "panel", role: "dialog", "aria-label": `Chat with ${config.business_name}`, hidden: true },
      el("div", { className: "head" },
        el("div", {},
          el("div", { className: "title", textContent: config.business_name }),
          el("div", { className: "subtitle", textContent: "Automated assistant" })),
        close),
      log, ask);
    const bubble = el("button", { type: "button", className: "bubble", "aria-label": "Open chat", "aria-expanded": "false" }, icon("chat"));
    const wrap = el("div", {}, panel, bubble);
    root.append(wrap);
    document.body.append(host);

    const touch = matchMedia("(pointer: coarse)").matches;

    function toggle(open) {
      panel.hidden = !open;
      wrap.classList.toggle("open", open);
      bubble.replaceChildren(icon(open ? "close" : "chat"));
      bubble.setAttribute("aria-expanded", String(open));
      bubble.setAttribute("aria-label", open ? "Close chat" : "Open chat");
      if (!open) bubble.focus();
      else if (!touch) input.focus(); // on phones this would cover the chat with the keyboard
    }

    function add(node) {
      log.append(node);
      log.scrollTop = log.scrollHeight;
      return node;
    }

    const say = (text, who) => add(el("div", { className: `msg ${who}`, textContent: text, dir: "auto" }));

    function showSources(sources) {
      const line = el("div", { className: "source" }, sources.length > 1 ? "Sources: " : "Source: ");
      sources.slice(0, 3).forEach((s, i) => {
        if (i) line.append("; ");
        if (/^https?:\/\//.test(s.source)) {
          line.append(el("a", { href: s.source, target: "_blank", rel: "noopener", textContent: s.section }));
        } else {
          const file = s.source.split("/").pop().replace(/\.\w+$/, "").replace(/[-_]+/g, " ");
          line.append(`${file.charAt(0).toUpperCase()}${file.slice(1)}, “${s.section}”`);
        }
      });
      add(line);
    }

    let openForm = null;

    function showLeadForm(message) {
      if (openForm) return add(openForm); // keep what the visitor already typed
      const field = (label, node) => el("label", {}, label, node);
      const name = el("input", { type: "text", autocomplete: "name", maxLength: 100, required: true });
      const contact = el("input", { type: "text", maxLength: 150, required: true });
      const text = el("textarea", { rows: 2, maxLength: 1000, value: message, dir: "auto" });
      const consent = el("input", { type: "checkbox", required: true });
      const error = el("p", { className: "error", role: "alert", hidden: true });
      const button = el("button", { type: "submit", className: "send", textContent: "Send my details" });
      const form = el("form", { className: "lead", noValidate: true },
        el("b", { textContent: "Leave your contact details" }),
        el("div", { className: "pair" }, field("Name", name), field("Phone or email", contact)),
        field("Message", text));
      if (config.lead_note) form.append(el("p", { className: "note", textContent: config.lead_note }));
      form.append(
        el("label", { className: "consent" }, consent,
          `I agree that ${config.business_name} may use these details to reply to me.`),
        error, button);

      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        button.disabled = true;
        error.hidden = true;
        try {
          const reply = await post("/leads", { name: name.value, contact: contact.value, message: text.value, consent: consent.checked });
          form.remove();
          openForm = null;
          say(reply.message, "bot");
          if (!touch) input.focus();
        } catch (problem) {
          error.textContent = problem.message;
          error.hidden = false;
          button.disabled = false;
          log.scrollTop = log.scrollHeight;
        }
      });
      openForm = form;
      add(form);
    }

    let busy = false;

    async function submit(question) {
      question = question.trim();
      if (!question || busy) return;
      busy = send.disabled = true;
      const chips = log.querySelector(".chips");
      if (chips) chips.remove();
      say(question, "user");
      input.value = "";
      const typing = add(el("div", { className: "msg bot typing", role: "status", "aria-label": "Typing" }, el("i"), el("i"), el("i")));
      try {
        const reply = await post("/chat", { session_id: sessionId, message: question });
        typing.remove();
        const answer = say(reply.answer, "bot");
        if (reply.sources.length) showSources(reply.sources);
        // Health questions are not copied into the form.
        if (reply.offer_contact) {
          showLeadForm(reply.status === "medical" ? "" : question);
          log.scrollTop = answer.offsetTop - log.offsetTop - 12; // keep the answer in view above the form
        }
      } catch (problem) {
        typing.remove();
        say(problem.message, "bot");
      }
      busy = send.disabled = false;
    }

    bubble.addEventListener("click", () => toggle(panel.hidden));
    close.addEventListener("click", () => toggle(false));
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") toggle(false);
      event.stopPropagation(); // do not trigger the host site's keyboard shortcuts
    });
    ask.addEventListener("submit", (event) => {
      event.preventDefault();
      submit(input.value);
    });

    // Host page buttons can open the chat: <button data-chat-open="Optional question">
    document.addEventListener("click", (event) => {
      const opener = event.target instanceof Element && event.target.closest("[data-chat-open]");
      if (!opener) return;
      toggle(true);
      submit(opener.dataset.chatOpen);
    });

    say(config.welcome_message, "bot");
    if (config.suggested_questions.length) {
      add(el("div", { className: "chips" }, ...config.suggested_questions.map((question) => {
        const chip = el("button", { type: "button", textContent: question });
        chip.addEventListener("click", () => submit(question));
        return chip;
      })));
    }
  }

  const CSS_ok = (value) => /^#[0-9a-f]{3,8}$/i.test(value || "");

  fetch(`${server}/widget-config/${encodeURIComponent(clientId)}`)
    .then((response) => {
      if (!response.ok) throw new Error(`server answered ${response.status}. Check data-client and allowed_origins.`);
      return response.json();
    })
    .then((config) => {
      if (document.body) start(config);
      else addEventListener("DOMContentLoaded", () => start(config));
    })
    .catch((error) => console.error("Chat widget:", error.message));
})();
