# YT Extras

A Chrome extension that adds the YouTube features YouTube doesn't have, and makes it less of a time sink.

**Contents:** [Features](#features) · [Install](#install) · [Let your AI agent set it up](#let-your-ai-agent-set-it-up) · [Settings](#settings) · [Your own AI](#your-own-ai) · [Health check](#health-check) · [Privacy](#privacy) · [How it works](#how-it-works) · [When it breaks](#when-it-breaks)

> **Not affiliated with YouTube or Google.** The AI features rely on YouTube's *private* web API, which can change at any time without notice. When it does, those features stop working until the code is updated. The extension notices this itself (see [Health check](#health-check)), and you can [bring your own AI](#your-own-ai) to cover what YouTube's can't do.

## Features

Everything the extension adds to a YouTube page carries its icon, so you can tell its buttons from YouTube's own. The watch-value bar has one icon for the whole bar.

- **Auto-pause.** Starting a video pauses YouTube videos playing in your other tabs. Muted hover previews and videos that autoplay in background tabs are ignored unless you turn them on.
- **Summary.** A summary of the video beside it, once it starts playing. Its timestamps are clickable and jump the video to that point.
- **Watch-value bar.** A row of ratings under the title, such as *Clickbait: Somewhat · Delivers on title: High · Watch value: Medium · For me: No*. Each has a dot from green to red. Click the bar to see the reason for each rating.
  - **For me** rates the video against what you've said you find valuable, if you have.
  - **The question behind the bar is yours to edit**, so you can add your own ratings (see [below](#editing-the-watch-value-question)).
- **Chapter notes.** For videos split into chapters ("Thing 1", "Thing 2"…), a **Chapter notes** button in the player loads a sentence on what each chapter actually covers. The sentence appears under the chapter title as you hover over the timeline. Nothing is requested until you click.
- **Thumbnail button.** A button beside Subscribe, on videos and Shorts, that shows the video's full-size thumbnail, with a link to open it.
- **Your own AI, as a fallback.** Where YouTube's own AI can't answer (the video doesn't offer it, or YouTube changed its API), the summary, ratings and chapter notes can come from Claude, OpenAI, Gemini, or any OpenAI-compatible server such as OpenRouter or Ollama. Your AI gets the video's transcript, title and description. Off by default.
- **Health check.** The extension checks the parts that depend on YouTube's internals as you use them. When one breaks, the toolbar icon shows a red **!**, and the settings list what failed, with a link to updates and a **fix prompt** you can give your own AI agent.

The AI features use **YouTube's own Ask feature** first (the "Ask" button under videos). That needs no API key, server or account: requests go to youtube.com, signed in as you, just as when you use Ask yourself. Ask only exists where YouTube offers it, which depends on the video, your account and your country.

## Install

The extension isn't in the Chrome Web Store. You load it into Chrome yourself, which Chrome calls loading it "unpacked". It takes a minute:

1. **Get the files.** Either:
   - on this page, click the green **Code** button → **Download ZIP**, then unzip it; or
   - run `git clone https://github.com/Ernest001/YTExtras.git`.

   Put the folder somewhere permanent, such as your Documents folder, not Downloads or a temporary folder. **Chrome loads the extension from this folder every time it starts, so don't move or delete it afterwards.**
2. **Open Chrome's extensions page.** Type `chrome://extensions` in the address bar and press Enter. Or use the menu: **⋮ → Extensions → Manage Extensions**.
3. **Turn on Developer mode,** with the switch in the top-right corner of that page. Three buttons appear at the top left.
4. **Click Load unpacked,** and choose the folder that contains `manifest.json`. If you downloaded the ZIP, that's the folder inside the one you unzipped, usually called `YTExtras-main`.
5. **Pin it** (optional): click the puzzle-piece icon in Chrome's toolbar, then the pin next to **YT Extras**. Its icon opens the settings.
6. **Open or refresh a YouTube video.** Tabs that were already open need a refresh before the extension works in them.

**Updating:** download the files again (or run `git pull` in the folder), then on `chrome://extensions` click the **reload** arrow ↻ on the YT Extras card, and refresh your YouTube tabs.

**If it says "Manifest file is missing or unreadable"**, you chose the wrong folder: pick the one that has `manifest.json` directly inside it.

Chrome may show a banner about extensions in developer mode when it starts. That's expected for extensions loaded this way. It's a Manifest V3 extension, so it should also work in other Chromium browsers such as Edge and Brave (their extensions pages are `edge://extensions` and `brave://extensions`). It has only been tested in Chrome.

## Let your AI agent set it up

If you use an AI coding agent (Claude Code, Codex, Cursor and the like), you can give it this prompt:

```text
Set up the YT Extras Chrome extension for me from https://github.com/Ernest001/YTExtras.
Follow the instructions in AGENTS.md in that repository.
```

The agent downloads the files to a permanent folder and walks you through the clicks in Chrome. Browsers don't let agents load extensions on your behalf, so you'll still do the clicking. [AGENTS.md](AGENTS.md) also tells agents how to update the extension, and how to fix it when YouTube changes something.

## Settings

Click the extension's icon to open its settings. Changes apply straight away, including in open tabs.

| Setting | Default | What it does |
|---|---|---|
| Enabled | On | Starting a video pauses YouTube videos in other tabs. |
| Muted videos pause other tabs | Off | Off ignores the muted hover previews on the home and search pages. |
| Background autoplay pauses other tabs | Off | Off ignores videos that start in a tab you aren't looking at. |
| Auto-summarize videos | On | Shows a summary beside a video once it's playing in the tab you're looking at. |
| Chapter notes button | On | Adds a "Chapter notes" button to the player on videos with chapters. |
| Watch-value bar | On | Rates each video you watch, under its title. |
| Videos I find valuable | Empty | Optional. Your own words (up to 150 characters) on what's worth your time. Adds a "For me" rating. |
| Question asked about each video | Built in | The question behind the watch-value bar. See below. |
| Use my own AI when YouTube's can't answer | Off | See [Your own AI](#your-own-ai). |
| Provider, API key, Model, API URL | Anthropic, empty | Which AI to use. The API URL is only for OpenAI-compatible servers. |
| Thumbnail button | On | The button beside Subscribe. |

At the bottom, **Health** shows the results of the [health check](#health-check), the version, and a link to this page.

### Editing the watch-value question

The bar is built from whatever question you write:

- **Each line like `Label: Best/…/Worst - what to say` becomes a rating.** The chip is green for the first option, red for the last, and amber for anything in between. For example, add `Sponsor-heavy: No/Yes - how much of it is ads` to get a new rating. Options must be single words.
- **`{valued}`** is replaced with your "videos I find valuable" text. A line containing it is left out while that box is empty.
- **No rating lines?** Then the bar shows the answer as plain text, so a free-form question like "Is this worth watching? One sentence." works too.
- YouTube's Ask box takes at most **500 characters**, `{valued}` filled in. The popup shows the count, and your valued text is trimmed to fit.
- **Reset** restores the built-in question.

The built-in question is:

```text
Judge this video against its title's promise, for someone deciding whether to watch. Reply only with these lines, under 15 words after each dash:
Clickbait: No/Somewhat/Yes - why
Delivers on title: High/Medium/Low - what it delivers
Watch value: High/Medium/Low - who it's for
For me: Yes/Maybe/No - given I value: {valued}
```

AI ratings vary: the same video can get *Medium* one time and *High* the next. Treat the bar as a quick guide, not a score.

## Your own AI

YouTube's Ask is free and needs no setup, but it isn't offered on every video or in every country, and YouTube can break it at any time. Your own AI covers those gaps: whenever Ask can't answer, the same question goes to your AI instead. Where Ask works, your AI is never asked.

To set it up:

1. Get an API key from your provider: [Anthropic](https://console.anthropic.com/settings/keys), [OpenAI](https://platform.openai.com/api-keys) or [Google AI Studio](https://aistudio.google.com/apikey). For a local model, run an OpenAI-compatible server such as [Ollama](https://ollama.com), which needs no key.
2. In the extension's settings, turn on **Use my own AI when YouTube's can't answer**, choose the provider and paste the key.
3. Click **Test**. Chrome asks once to let the extension reach that provider's site. If the settings close when Chrome asks, open them and click **Test** again.

| Provider | Default model | Notes |
|---|---|---|
| Anthropic (Claude) | `claude-opus-5-5` | Claude's best general model. For lower cost, enter `claude-haiku-5-5` as the model. |
| OpenAI | `gpt-6-luna` | OpenAI's model for high-volume tasks. |
| Google Gemini | `gemini-flash-latest` | Always Google's newest Flash model. |
| OpenAI-compatible | You choose | Set the API URL, e.g. `https://openrouter.ai/api/v1`, or `http://localhost:11434/v1` for Ollama. |

Things to know:

- **It uses your API credits.** A transcript is about 1,500 tokens per 5 minutes of talk (an 18-minute video's was about 5,000), sent once per question. With the summary and the bar on, that's up to two questions per video you watch that Ask can't answer, plus one when you click Chapter notes. Watching many such videos with a large model adds up; a small model costs a fraction.
- **At most 60 requests an hour** go to your AI, however they're triggered.
- **Your key stays on this device.** It's stored in Chrome's local extension storage, which isn't synced to your other devices. It's sent only to the provider you chose, by the extension's background worker: it never enters YouTube's page.
- **Transcripts come from YouTube's transcript panel.** Videos without captions have no transcript. Then your AI answers from the title and description alone.

## Health check

YouTube changes its page and private API often, and each change can quietly break a feature. So the extension checks, as you use YouTube:

| Check | Fails when |
|---|---|
| Finding YouTube's Ask on the page | The page has the Ask panel, but its question token isn't where it used to be |
| Getting answers from YouTube's Ask | An Ask request is rejected or comes back without an answer |
| Reading the video's transcript | The transcript request fails, or its answer has no lines in the expected place |
| Asking your own AI | Your AI's request fails (often a wrong key or model name) |
| Placing the watch-value bar | There's no title row to put it under |
| Placing the Chapter notes button | The player's controls aren't where they used to be |
| Showing chapter notes on the timeline | The timeline tooltip has no chapter title |
| Placing the thumbnail button | There's no Subscribe button to put it beside |

A video that simply doesn't have a feature (no Ask, no chapters, no captions) doesn't count as a failure.

When a check's latest result is a failure, the toolbar icon shows a red **!**, and the settings list what failed. From there:

1. **Update first:** someone may have fixed it already. Use **Updates and help** to get the latest version ([how](#install)).
2. **Still broken?** Click **Copy fix prompt** and give it to your AI agent. The prompt points the agent at [AGENTS.md](AGENTS.md) and lists the failed checks: only check names and error messages, nothing about you or what you watch.
3. After a fix, click **Clear** to start the checks afresh.

## Privacy

- The extension has no server and sends no analytics.
- With YouTube's Ask, everything goes to youtube.com, as Ask questions about the video you're watching. That includes your "videos I find valuable" text and your edited question, when the bar uses them. YouTube may keep these the same way it keeps questions you type into the Ask panel yourself.
- With your own AI, the video's title, channel, description and transcript go to the provider you chose, along with the question. Nothing else does.
- Permissions: `storage` for your settings (synced through your Chrome account; your API key and the health results are kept on this device only). Access to your AI provider's site is optional, and Chrome asks you for it when you click **Test**.
- The health check only stores, on this device, each check's last result and error message.

## How it works

| File | Runs in | Does |
|---|---|---|
| `manifest.json` | – | Declares the scripts. Content scripts only run on `youtube.com`. |
| `settings.js` | Everywhere | Default settings, the default watch-value question, AI providers, and the health checks. |
| `content.js` | Every YouTube frame (extension's isolated world) | Auto-pause: tabs tell each other about plays over a `BroadcastChannel`. Copies your settings onto `<html>` as `data-yt-*` attributes for the other scripts. Passes `summarize.js`'s questions for your own AI to `background.js`, and records health results. |
| `summarize.js` + `summarize.css` | The page's own world | Summary box, watch-value bar and chapter notes. It needs the page's `ytcfg` (client details) and the player's `seekTo`, which the isolated world can't reach. Also fetches transcripts and runs most health checks. The CSS holds the extension icon used on the page. |
| `thumbnail.js` + `thumbnail.css` | Isolated world | Thumbnail button and its popup. Images come from `i.ytimg.com`, largest size first. |
| `background.js` | Service worker | Calls your own AI with your key, limits how often, and shows the red **!** when a health check fails. |
| `popup.html` + `popup.js` | Extension popup | The settings and the health results. |

### YouTube's private API

`summarize.js` sends `POST /youtubei/v1/get_panel` requests, the same ones YouTube's own panels send. Each carries the page's client context from `ytcfg`, and the standard `SAPISIDHASH` authorization header built from your session cookie, as YouTube's own requests are.

**Ask.** The request carries a continuation token from the watch page's data (`ytInitialData`, or the navigation response after in-app navigation). There are two tokens:

- **Summary:** the token in the "Summarize the video" suggested prompt, `suggestedPromptViewModel → … → continuationCommand.token`. It asks YouTube's built-in summary question. Without it, the summary is asked for in words with the other token.
- **Your own question:** the token behind the Ask text box, `chatInputViewModel → sendUserQueryCommand → … → continuationCommand.token`. The question goes in `formData.inputComposerFormData.userInputText` (at most 500 characters). Chapter notes and the watch-value bar use this one.

The answer is Markdown, at `onResponseReceivedCommand.listMutationCommand.operations.operations[0].insertItemSectionContent.contents[0].youChatItemViewModel.text.content`.

**Transcript.** The "Show transcript" button's command, `updateEngagementPanelContentCommand` with a `contentSourcePanelIdentifier.tag` containing "transcript", gives a `panelId` and `params` (from `globalConfiguration.params`) to send to the same endpoint. The lines are `timelineItemViewModel` items: the time in `timestamp`, the words in `contentItems[].transcriptSegmentViewModel.simpleText`. (The older `get_transcript` endpoint now answers "Precondition check failed".)

**Chapters** come from the player bar data (`chapterRenderer`: `title.simpleText`, `timeRangeStartMillis`). Chapter notes ask for lines like `M:SS | sentence`, and each note is matched to its chapter by start time.

### Your own AI

`summarize.js` can't reach the extension from the page's world, so it posts each question with `window.postMessage`. `content.js` passes it to `background.js` with `chrome.runtime.sendMessage`, and the answer comes back the same way. Only `background.js` reads the API key. It calls Anthropic's Messages API, OpenAI's Responses API, Gemini's `generateContent`, or `/chat/completions` on an OpenAI-compatible server.

## When it breaks

These are the parts that depend on YouTube's internals. The health check names the one that failed, and this table says where to look:

| Symptom or failed check | Likely cause | Where |
|---|---|---|
| No summary | The summary token moved. This already happened once: `chipData` became `suggestedPromptViewModel`. | `summaryToken()` in `summarize.js` |
| *Finding YouTube's Ask on the page* | The question token moved | `questionToken()` |
| *Getting answers from YouTube's Ask* | The request or response shape changed | `ask()`, `getPanel()` |
| *Reading the video's transcript* | The transcript panel's command or its lines changed. This happened once: `get_transcript` stopped working. | `transcriptRequest()`, `fetchTranscript()` |
| *Asking your own AI* | Usually a wrong key or model name; otherwise the provider's API changed | Settings, or `CALLERS` in `background.js` |
| A button or box is invisible in dark mode | YouTube renamed its color variables. This also happened once: `--yt-spec-*` became `--yt-sys-color-baseline--*`. Prefer `currentColor` and `inherit` where possible. | `*.css` |
| *Showing chapter notes on the timeline* | The timeline tooltip's markup changed (`.ytp-tooltip-progress-bar-pill`) | `updateTooltip()` |
| *Placing the Chapter notes button* | The player controls changed (`.ytp-left-controls`) | `placeButton()` |
| *Placing the watch-value bar* | The title row moved (`ytd-watch-metadata #title-row`) | `placeVerdict()` |
| *Placing the thumbnail button* | The Subscribe button or Shorts channel bar moved | `addButtons()` in `thumbnail.js` |

To investigate, open DevTools on a watch page and search `ytInitialData` for text you can see, such as "Summarize the video" or "Ask a question...". The extension logs failures to the console, prefixed with `[YT Extras]`. [AGENTS.md](AGENTS.md) has the step-by-step version.

## Contributing

Issues and pull requests are welcome, especially fixes for when YouTube changes something. There's no build step: edit the files, reload the extension in `chrome://extensions`, and refresh YouTube. The code is plain JavaScript and CSS, and comments explain why each YouTube-specific workaround exists. Please keep it that way, and bump the version in `manifest.json` with each change.

## License

[MIT](LICENSE)
