// YT Extras' AI features: three uses of YouTube's Ask feature, all without opening
// the Ask panel:
//  - once you start watching a video, the "Summarize the video" answer, in a box
//    beside the video;
//  - at the same time, a bar under the title rating it: clickbait or not, does it
//    deliver on its title, is it worth watching, and, if you've said in the popup
//    what you find valuable, is it for you;
//  - for videos split into chapters, when you click "Chapter notes" in the player, a
//    sentence on what each chapter covers, shown under the chapter title when you
//    hover over the timeline.
// Runs in the page's world (see manifest.json) because it needs the page's ytcfg
// and the player's seekTo.
//
// This calls YouTube's private API, so it can break whenever they change it. Videos
// without the Ask feature have no tokens to ask with, so nothing happens for them,
// unless you've set up your own AI in the popup: then whatever Ask can't answer
// goes to it instead, with the video's transcript (see background.js).
(() => {
  const BOX_ID = "yt-auto-summary";
  const NOTE_CLASS = "yt-auto-chapter-note";
  const BUTTON_CLASS = "yt-auto-chapter-button";
  const VERDICT_ID = "yt-auto-verdict";
  const TIMESTAMP = /\d{1,2}:\d{2}(?::\d{2})?/;
  // The Ask box takes at most this many characters, so longer chapter lists are
  // asked about in parts.
  const MAX_QUESTION = 500;

  let lastVideoId = null;
  // Aborts the current video's requests when you move to another.
  let request = new AbortController();
  // The current video: its page data and Ask tokens (null where it has no Ask).
  let current = null;
  // Whether the current video's summary and ratings are still to be asked for.
  let pendingSummary = false;
  let pendingVerdict = false;
  // The current video's chapters and the token for asking about them, until their
  // notes have loaded.
  let chapterQuery = null;
  // What each chapter of the current video covers, by start time in seconds.
  let chapterNotes = new Map();

  // Marks what this extension adds to the page, so it's easy to tell from YouTube's
  // own buttons. The icon itself is in summarize.css.
  function mark() {
    const icon = document.createElement("span");
    icon.className = "yt-extras-mark";
    icon.title = "Added by YT Extras";
    return icon;
  }

  // Tells content.js how a part that depends on YouTube's internals went, for the
  // health check in the popup (see HEALTH_CHECKS in settings.js). Only the result
  // and an error message: nothing about you or the video. Repeats aren't re-sent.
  const reported = new Map();
  function report(check, ok, detail = "") {
    const key = `${ok}|${detail}`;
    if (reported.get(check) === key) return;
    reported.set(check, key);
    window.postMessage({ source: "yt-extras-health", check, ok, detail: String(detail) }, location.origin);
  }

  function findKey(value, key) {
    if (!value || typeof value !== "object") return null;
    if (value[key]) return value[key];
    for (const child of Object.values(value)) {
      const found = findKey(child, key);
      if (found) return found;
    }
    return null;
  }

  function findAll(value, key, found = []) {
    if (!value || typeof value !== "object") return found;
    for (const [name, child] of Object.entries(value)) {
      if (name === key) found.push(child);
      findAll(child, key, found);
    }
    return found;
  }

  // The token that asks the Ask panel for the "Summarize the video" answer, or null
  // for videos without the Ask feature.
  function summaryToken(page) {
    // Newer pages: a prompt card whose tap command ends in the request.
    const prompt = findAll(page, "suggestedPromptViewModel").find((p) => /summar/i.test(p.text?.content));
    if (prompt) return findKey(prompt, "continuationCommand")?.token ?? null;
    // Older pages: a chip.
    const chip = findKey(page, "chipData")?.find?.((c) => /summar/i.test(c.text?.content));
    return chip?.continuation ?? null;
  }

  // The token the Ask panel's text box sends your own questions with.
  function questionToken(page) {
    const input = findAll(page, "chatInputViewModel")[0];
    return findKey(input, "sendUserQueryCommand")?.innertubeCommand?.continuationCommand?.token ?? null;
  }

  // The chapters on the player's timeline, in order. The page lists them more than
  // once, so keep one per start time.
  function chaptersOf(page) {
    const byStart = new Map();
    for (const chapter of findAll(page, "chapterRenderer")) {
      const start = Math.floor((chapter.timeRangeStartMillis ?? 0) / 1000);
      const title = chapter.title?.simpleText;
      if (title && !byStart.has(start)) byStart.set(start, title);
    }
    return [...byStart].sort((a, b) => a[0] - b[0]).map(([start, title]) => ({ start, title }));
  }

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = String(seconds % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  function parseTime(label) {
    return label.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  }

  // The same session hash YouTube's own requests send, built from the page's
  // cookie. It only ever goes back to youtube.com.
  async function authorization() {
    const sapisid = document.cookie.match(/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)/)?.[1];
    const time = Math.floor(Date.now() / 1000);
    const bytes = new TextEncoder().encode(`${time} ${sapisid} ${location.origin}`);
    const digest = await crypto.subtle.digest("SHA-1", bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `SAPISIDHASH ${time}_${hex}`;
  }

  // A request to YouTube's get_panel, signed in as you, the way the page's own are.
  async function getPanel(body, signal) {
    const cfg = window.ytcfg;
    const response = await fetch("/youtubei/v1/get_panel?prettyPrint=false", {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        authorization: await authorization(),
        "x-origin": location.origin,
        "x-goog-authuser": String(cfg.get("SESSION_INDEX") ?? 0),
        "x-goog-visitor-id": cfg.get("VISITOR_DATA"),
        "x-youtube-client-name": String(cfg.get("INNERTUBE_CONTEXT_CLIENT_NAME")),
        "x-youtube-client-version": cfg.get("INNERTUBE_CLIENT_VERSION"),
      },
      body: JSON.stringify({ context: cfg.get("INNERTUBE_CONTEXT"), ...body }),
    });
    if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
    return response.json();
  }

  // One Ask request, answered in Markdown. `question` is left out for the built-in
  // prompts, whose token already says what they ask.
  async function ask(continuation, signal, question) {
    const inputComposerFormData = {
      clientMessageId: crypto.randomUUID().replaceAll("-", "").slice(0, 21),
      playerOffsetMs: "0",
    };
    if (question) inputComposerFormData.userInputText = question;
    const data = await getPanel({ continuation, formData: { inputComposerFormData } }, signal);
    return data.onResponseReceivedCommand?.listMutationCommand?.operations?.operations?.[0]
      ?.insertItemSectionContent?.contents?.[0]?.youChatItemViewModel?.text?.content;
  }

  // ---- Your own AI, for when Ask can't answer ----

  const ownAiOn = () => document.documentElement.hasAttribute("data-yt-own-ai");

  // What the summary box asks your own AI; YouTube's own summary needs no question.
  const SUMMARY_QUESTION =
    "Summarize this video in Markdown: one sentence on what it is, then its key points " +
    "as a bulleted list, each starting with the [M:SS] time it begins. Under 200 words.";

  // The transcript panel's request, from the page's "Show transcript" button.
  function transcriptRequest(page) {
    const command = findAll(page, "updateEngagementPanelContentCommand").find(
      (c) => /transcript/i.test(c.contentSourcePanelIdentifier?.tag ?? "") && c.globalConfiguration?.params,
    );
    return command && {
      panelId: command.contentSourcePanelIdentifier.tag,
      params: command.globalConfiguration.params,
    };
  }

  // The video's transcript as "[M:SS] words" lines, or "" if it has none.
  async function fetchTranscript(page, signal) {
    const panel = transcriptRequest(page);
    if (!panel) return "";
    const data = await getPanel(panel, signal);
    const lines = findAll(data, "timelineItemViewModel")
      .map((item) => {
        const words = (item.contentItems ?? [])
          .map((content) => content.transcriptSegmentViewModel?.simpleText)
          .filter(Boolean)
          .join(" ");
        return words && `[${item.timestamp}] ${words}`;
      })
      .filter(Boolean);
    report(
      "transcript",
      lines.length > 0,
      "The transcript panel answered, but no lines were found in it (timelineItemViewModel → transcriptSegmentViewModel).",
    );
    return lines.join("\n");
  }

  const textOf = (value) => value?.simpleText ?? value?.content ?? value?.runs?.map((run) => run.text).join("") ?? "";

  // What your own AI is told about the current video. Fetched once per video, the
  // first time it's needed.
  function videoContext(signal) {
    if (current.context) return current.context;
    const { page } = current;
    const context = fetchTranscript(page, signal)
      .catch((error) => {
        if (signal.aborted) throw error;
        console.warn("[YT Extras] Transcript failed:", error);
        report("transcript", false, `Transcript request failed: ${error.message}`);
        return "";
      })
      .then((transcript) => ({
        title: textOf(findKey(page, "videoPrimaryInfoRenderer")?.title) || document.title.replace(/ - YouTube$/, ""),
        channel: textOf(findKey(page, "videoOwnerRenderer")?.title),
        description: textOf(findKey(page, "attributedDescription")).slice(0, 5000),
        transcript,
      }));
    current.context = context;
    return context;
  }

  // summarize.js runs in the page, which can't reach the extension: content.js
  // passes the question on to background.js, which holds your key, and posts the
  // answer back. The key itself never comes into the page.
  const waiting = new Map();
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "yt-extras-answer") return;
    waiting.get(event.data.id)?.(event.data);
    waiting.delete(event.data.id);
  });

  async function askOwnAi(question, signal) {
    const payload = { question, ...(await videoContext(signal)) };
    signal.throwIfAborted();
    const id = crypto.randomUUID();
    const reply = await new Promise((resolve, reject) => {
      waiting.set(id, resolve);
      signal.addEventListener("abort", () => {
        waiting.delete(id);
        reject(signal.reason);
      }, { once: true });
      window.postMessage({ source: "yt-extras-ask", id, payload }, location.origin);
    });
    report("own-ai", !reply.error, reply.error ?? "");
    if (reply.error) throw new Error(reply.error);
    return reply.text;
  }

  // Ask YouTube; if it can't answer, and you've set up your own AI, ask that.
  // `question` is null for the built-in summary, and `ownQuestion` is what your own
  // AI is asked in its place.
  async function answer(token, question, signal, ownQuestion = question) {
    let failure = new Error("This video doesn't offer Ask");
    if (token) {
      try {
        const text = (await ask(token, signal, question ?? undefined))?.trim();
        if (text) {
          report("ask-answer", true);
          return text;
        }
        failure = new Error("Ask gave no answer (onResponseReceivedCommand → … → youChatItemViewModel.text.content was empty)");
      } catch (error) {
        if (signal.aborted) throw error;
        failure = error;
      }
      report("ask-answer", false, failure.message);
    }
    if (!ownAiOn()) throw failure;
    console.info(`[YT Extras] ${failure.message}; asking your own AI instead.`);
    return (await askOwnAi(ownQuestion, signal)).trim();
  }

  function seekButton(label) {
    const button = document.createElement("button");
    button.className = "yt-auto-summary-time";
    button.textContent = label;
    button.addEventListener("click", () => document.getElementById("movie_player")?.seekTo(parseTime(label)));
    return button;
  }

  // **bold**, *italic* and timestamps, which become buttons that seek the video.
  function appendInline(parent, text) {
    const pattern = new RegExp(`(\\*\\*.+?\\*\\*|\\*[^*\\s][^*]*\\*|${TIMESTAMP.source})`);
    for (const part of text.split(pattern)) {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        const bold = document.createElement("strong");
        appendInline(bold, part.slice(2, -2));
        parent.append(bold);
      } else if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        const italic = document.createElement("em");
        appendInline(italic, part.slice(1, -1));
        parent.append(italic);
      } else if (new RegExp(`^${TIMESTAMP.source}$`).test(part)) {
        parent.append(seekButton(part));
      } else if (part) {
        parent.append(part);
      }
    }
  }

  // The answer is Markdown, but only ever headings, nested bullets and paragraphs.
  function renderMarkdown(parent, markdown) {
    parent.textContent = "";
    for (const line of markdown.split("\n")) {
      if (!line.trim()) continue;
      const row = document.createElement("div");
      const heading = line.match(/^#+\s+(.*)/);
      const bullet = line.match(/^(\s*)[*-]\s+(.*)/);
      if (heading) {
        row.className = "yt-auto-summary-heading";
        appendInline(row, heading[1]);
      } else if (bullet) {
        row.className = "yt-auto-summary-bullet";
        row.style.setProperty("--depth", Math.floor(bullet[1].length / 4));
        appendInline(row, bullet[2]);
      } else {
        row.className = "yt-auto-summary-text";
        appendInline(row, line);
      }
      parent.append(row);
    }
  }

  function createBox() {
    const box = document.createElement("details");
    box.id = BOX_ID;
    box.open = true;
    const title = document.createElement("summary");
    title.append(mark(), "Summary");
    const body = document.createElement("div");
    body.className = "yt-auto-summary-body";
    body.textContent = "Summarizing…";
    box.append(title, body);
    // Narrow windows hide the right column, so fall back to under the video.
    const column = document.querySelector("ytd-watch-flexy #secondary-inner");
    const target = column?.offsetParent ? column : document.querySelector("ytd-watch-flexy #below");
    target?.prepend(box);
    return body;
  }

  // Without the "Summarize the video" prompt, ask for a summary in words instead.
  async function summarize({ summaryToken, questionToken }, signal) {
    const body = createBox();
    try {
      const markdown = summaryToken
        ? await answer(summaryToken, null, signal, SUMMARY_QUESTION)
        : await answer(questionToken, SUMMARY_QUESTION, signal);
      if (!markdown) throw new Error("No summary in response");
      renderMarkdown(body, markdown);
    } catch (error) {
      if (signal.aborted) return;
      console.warn("[YT Extras] Summary failed:", error);
      body.textContent = "Couldn't get a summary for this video.";
    }
  }

  // The bar's question, as set in the popup (see DEFAULT_VERDICT_PROMPT in
  // settings.js), with what you value put in for {valued}. A line holding {valued}
  // is left out while you haven't said, and what you've said is cut to fit the
  // Ask box.
  function verdictQuestion(prompt, valued) {
    if (!valued) {
      return prompt.split("\n").filter((line) => !line.includes("{valued}")).join("\n");
    }
    const holes = prompt.split("{valued}").length - 1;
    const room = MAX_QUESTION - prompt.replaceAll("{valued}", "").length;
    return prompt.replaceAll("{valued}", valued.slice(0, Math.max(0, Math.floor(room / holes))));
  }

  // The ratings a question asks for: each line like "Label: Best/.../Worst - ...".
  function askedRatings(question) {
    const ratings = [];
    for (const line of question.split("\n")) {
      const match = line.match(/^\s*([^:\n]{1,40}?)\s*:\s*(\w+(?:\s*\/\s*\w+)+)\s*[-–—]/);
      if (!match) continue;
      const scale = match[2].split("/").map((option) => option.trim().toLowerCase());
      ratings.push({ label: match[1], scale });
    }
    return ratings;
  }

  // The answer's line for each rating, in the question's order, skipping any that
  // didn't come back with one of the options. The first option is best, the last
  // worst.
  function parseVerdict(answer, ratings) {
    const rows = [];
    for (const { label, scale } of ratings) {
      const name = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(`^[\\s*-]*${name}\\**:\\**\\s*(\\w+)\\**\\s*[-–—:]?\\s*(.*)$`, "im");
      const match = answer.match(pattern);
      const option = scale.indexOf(match?.[1].toLowerCase());
      if (option < 0) continue;
      const level = option === 0 ? "good" : option === scale.length - 1 ? "bad" : "mid";
      const rating = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
      rows.push({ label, rating, level, reason: match[2].replaceAll("*", "").trim() });
    }
    return rows;
  }

  // The current video's ratings bar. On a fresh page load the video can start
  // before YouTube has built the title row, so the bar waits for it, and goes back
  // if YouTube ever takes it out.
  let verdictBar = null;
  function placeVerdict() {
    if (!verdictBar || verdictBar.isConnected) return;
    document.querySelector("ytd-watch-metadata #title-row")?.after(verdictBar);
    if (verdictBar.isConnected) report("bar-placement", true);
  }
  new MutationObserver(placeVerdict).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  // A row of ratings under the title, each with a dot from green (best) to red
  // (worst). Click it for the reasons. A question with no rating lines gets its
  // answer shown as text instead.
  async function rateVideo(token, signal) {
    // content.js shares the question once it has read your settings.
    const prompt = document.documentElement.getAttribute("data-yt-verdict-prompt");
    if (!prompt) return;
    const bar = document.createElement("details");
    bar.id = VERDICT_ID;
    const chips = document.createElement("summary");
    // One icon for the whole bar, kept when the chips replace the text.
    const icon = mark();
    const setText = (text) => chips.replaceChildren(icon, text);
    setText("Rating this video…");
    bar.append(chips);
    verdictBar = bar;
    placeVerdict();
    // The page is built by now, so a bar still waiting for its place won't get one.
    setTimeout(() => {
      if (verdictBar === bar && !bar.isConnected && !signal.aborted) {
        report("bar-placement", false, "No title row to put the bar under (ytd-watch-metadata #title-row).");
      }
    }, 15000);

    const valued = document.documentElement.getAttribute("data-yt-valued-videos")?.trim();
    const question = verdictQuestion(prompt, valued);
    try {
      const reply = await answer(token, question, signal);
      if (!reply) throw new Error("No answer in response");
      const rows = parseVerdict(reply, askedRatings(question));
      if (!rows.length) {
        setText(reply.replaceAll("*", ""));
        chips.className = "yt-auto-verdict-text";
        return;
      }
      setText("");
      const reasons = document.createElement("div");
      reasons.className = "yt-auto-verdict-reasons";
      for (const { label, rating, level, reason } of rows) {
        const chip = document.createElement("span");
        chip.className = `yt-auto-verdict-chip yt-auto-verdict-${level}`;
        chip.textContent = `${label}: ${rating}`;
        chip.title = reason;
        chips.append(chip);
        const row = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = `${label}: ${rating}`;
        row.append(name);
        if (reason) row.append(` – ${reason}`);
        reasons.append(row);
      }
      const why = document.createElement("span");
      why.className = "yt-auto-verdict-why";
      why.textContent = "Why?";
      chips.append(why);
      bar.append(reasons);
    } catch (error) {
      if (signal.aborted) return;
      console.warn("[YT Extras] Rating failed:", error);
      setText("Couldn't rate this video.");
    }
  }

  // Chapter titles like "Thing 1" say where a section starts, not what's in it, so
  // ask what each one covers. One question per batch of chapters that fits the box;
  // your own AI has no such limit, so it gets them all at once.
  function chapterQuestions(chapters, maxLength = MAX_QUESTION) {
    const intro =
      "For each chapter below, say in one short sentence what it actually covers: name the " +
      'specific thing, don\'t repeat the title. Answer only with lines "M:SS | sentence", one ' +
      "per chapter, in the same order.";
    const questions = [];
    let lines = [];
    for (const { start, title } of chapters) {
      const line = `${formatTime(start)} ${title.slice(0, 60)}`;
      if (lines.length && [intro, ...lines, line].join("\n").length > maxLength) {
        questions.push([intro, ...lines].join("\n"));
        lines = [];
      }
      lines.push(line);
    }
    if (lines.length) questions.push([intro, ...lines].join("\n"));
    return questions;
  }

  // What each chapter covers, by start time. A batch that fails is left out.
  async function describeChapters({ token, chapters }, signal) {
    const starts = new Set(chapters.map((c) => c.start));
    const notes = new Map();
    for (const question of chapterQuestions(chapters, token ? MAX_QUESTION : Infinity)) {
      try {
        const reply = await answer(token, question, signal);
        for (const line of reply.split("\n")) {
          const match = line.match(new RegExp(`(${TIMESTAMP.source})\\**\\s*\\|\\s*(.+)`));
          if (!match) continue;
          const start = parseTime(match[1]);
          // Markdown emphasis means nothing in a tooltip.
          if (starts.has(start)) notes.set(start, match[2].replaceAll("*", "").trim());
        }
      } catch (error) {
        if (signal.aborted) return notes;
        console.warn("[YT Extras] Chapter notes failed:", error);
      }
    }
    return notes;
  }

  // "Chapter notes", at the end of the player's left-hand controls beside the
  // chapter name. Nothing is asked about chapters until you click it.
  const notesButton = document.createElement("button");
  notesButton.type = "button";
  notesButton.className = BUTTON_CLASS;
  let buttonState = null;
  const BUTTON_LABELS = {
    ready: ["Chapter notes", "Show what each chapter covers when you hover over the timeline"],
    loading: ["Loading notes…", "Asking about this video's chapters"],
    failed: ["Retry chapter notes", "Couldn't get chapter notes for this video"],
  };

  // null hides the button, as it is once the notes have loaded.
  function setButton(state) {
    buttonState = state;
    notesButton.hidden = !state;
    if (!state) return;
    const [label, title] = BUTTON_LABELS[state];
    notesButton.replaceChildren(mark(), label);
    notesButton.title = title;
    notesButton.disabled = state === "loading";
    placeButton();
  }

  // The player may not be built yet when a video's page is, and is replaced now and
  // then, so this is tried again whenever a video plays.
  function placeButton() {
    if (!buttonState || notesButton.isConnected) return;
    document.querySelector("#movie_player .ytp-left-controls")?.append(notesButton);
    if (notesButton.isConnected) report("player-controls", true);
  }

  notesButton.addEventListener("click", async () => {
    if (!chapterQuery || buttonState === "loading") return;
    const { signal } = request;
    setButton("loading");
    const notes = await describeChapters(chapterQuery, signal);
    // You've moved on to another video, which has its own button.
    if (signal.aborted) return;
    if (!notes.size) return setButton("failed");
    chapterNotes = notes;
    chapterQuery = null;
    setButton(null);
    watchTooltip();
  });

  // The note under the chapter title in the timeline tooltip. There's one player,
  // so one note, moved into whichever tooltip is showing.
  const note = document.createElement("div");
  note.className = NOTE_CLASS;
  // YouTube nudges the title's "pill" down out of its place in the layout, so the
  // note hangs from the pill (see summarize.css) and takes up no room. Lift the
  // whole tooltip by the note's height instead, so the note doesn't cover the
  // timeline you're hovering over. 0 when the tooltip or the note is hidden.
  new ResizeObserver(() => {
    const tooltip = note.closest(".ytp-tooltip");
    if (tooltip) tooltip.style.translate = note.offsetHeight ? `0 -${note.offsetHeight + 6}px` : "";
  }).observe(note);

  function removeNote() {
    const tooltip = note.closest(".ytp-tooltip");
    note.remove();
    if (tooltip) tooltip.style.translate = "";
  }

  // The tooltip shows the hovered time and chapter title in the pill; whenever they
  // change, show that chapter's note.
  function updateTooltip(tooltip) {
    const pill = tooltip.querySelector(".ytp-tooltip-progress-bar-pill");
    report(
      "chapter-tooltip",
      Boolean(pill),
      "The timeline tooltip has no chapter title pill (.ytp-tooltip-progress-bar-pill).",
    );
    const time = pill?.querySelector(".ytp-tooltip-progress-bar-pill-time-stamp")?.textContent;
    const hovered = time?.match(TIMESTAMP)?.[0];
    let start = -1;
    if (hovered) {
      for (const s of chapterNotes.keys()) if (s <= parseTime(hovered) && s > start) start = s;
    }
    const text = chapterNotes.get(start);
    if (!text) return removeNote();
    if (note.parentElement !== pill) pill.append(note);
    if (note.textContent !== text) note.textContent = text;
    // As wide as the preview above it.
    const width = `${Math.max(tooltip.offsetWidth, 200)}px`;
    if (note.style.width !== width) note.style.width = width;
  }

  // The player makes its tooltip the first time you hover over it, and usually keeps
  // it across videos.
  let observedTooltip = null;
  const tooltipObserver = new MutationObserver(() => updateTooltip(observedTooltip));
  function watchTooltip() {
    const tooltip = document.querySelector("#movie_player .ytp-tooltip");
    if (!tooltip || tooltip === observedTooltip) return;
    tooltipObserver.disconnect();
    // Moving the note in is a change too, but updateTooltip leaves it be once it's right.
    tooltipObserver.observe(tooltip, { childList: true, subtree: true, characterData: true });
    observedTooltip = tooltip;
    updateTooltip(tooltip);
  }
  document.addEventListener("pointerover", (event) => {
    if (event.target.closest?.("#movie_player")) placeButton();
  });
  // YouTube builds the tooltip while handling the first hover, after we'd hear of
  // it, so keep looking on every move until we've found it.
  document.addEventListener("pointermove", (event) => {
    if (!chapterNotes.size || observedTooltip?.isConnected) return;
    if (event.target.closest?.("#movie_player")) watchTooltip();
  });

  // Only spend requests on a video you're actually watching: background tabs can
  // autoplay, so playing isn't enough, and #movie_player skips hover previews.
  function askIfWatching() {
    placeButton();
    if (document.hidden) return;
    const video = document.querySelector("#movie_player video");
    if (!video || video.paused) return;
    // The player is built once its video plays, so the button should have a place.
    if (buttonState && !notesButton.isConnected) {
      report("player-controls", false, "No player controls to put the button in (#movie_player .ytp-left-controls).");
    }
    const root = document.documentElement;

    if (pendingVerdict && root.hasAttribute("data-yt-verdict-bar")) {
      pendingVerdict = false;
      rateVideo(current.questionToken, request.signal);
    }
    if (pendingSummary && root.hasAttribute("data-yt-auto-summarize")) {
      pendingSummary = false;
      summarize(current, request.signal);
    }
  }

  // "play" doesn't bubble, so listen in the capture phase.
  document.addEventListener("play", askIfWatching, true);
  // A video that started while its tab was hidden won't fire "play" again.
  document.addEventListener("visibilitychange", askIfWatching);

  // The next video can start playing before yt-navigate-finish, and must not spend
  // the tokens of a video you left without playing.
  document.addEventListener("yt-navigate-start", () => {
    pendingSummary = false;
    pendingVerdict = false;
  });

  document.addEventListener("yt-navigate-finish", (event) => {
    const videoId =
      location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null;
    // Same video again (e.g. a timestamp link): nothing new to ask about.
    if (videoId === lastVideoId) return;
    lastVideoId = videoId;

    request.abort();
    request = new AbortController();
    document.getElementById(BOX_ID)?.remove();
    verdictBar?.remove();
    verdictBar = null;
    removeNote();
    chapterNotes = new Map();
    chapterQuery = null;
    setButton(null);
    current = null;
    pendingSummary = false;
    pendingVerdict = false;
    if (!videoId) return;

    // Not ytd-watch-flexy's data: at this point that's still the previous video's.
    const page = event.detail?.response?.response ?? window.ytInitialData;
    current = { page, summaryToken: summaryToken(page), questionToken: questionToken(page) };
    // Videos without the Ask feature have no tokens, so nothing is requested for
    // them, unless your own AI can answer instead.
    // A page with Ask's panel but no question token means YouTube moved it.
    const hasAsk = findAll(page, "engagementPanelSectionListRenderer").some((panel) =>
      /youchat/i.test(panel.panelIdentifier ?? panel.targetId ?? ""),
    );
    if (hasAsk) {
      report(
        "ask-tokens",
        Boolean(current.questionToken),
        "The page has YouTube's Ask panel, but no question token in it (chatInputViewModel → sendUserQueryCommand).",
      );
    }
    const own = ownAiOn();
    pendingSummary = Boolean(current.summaryToken || current.questionToken || own);
    pendingVerdict = Boolean(current.questionToken || own);
    const chapters = chaptersOf(page);
    if ((current.questionToken || own) && chapters.length > 1) {
      chapterQuery = { token: current.questionToken, chapters };
      setButton("ready");
    }

    // The video may already have started before this event.
    askIfWatching();
  });
})();
