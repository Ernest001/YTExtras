# YT Auto Pause

A Chrome extension that makes YouTube less of a time sink:

- **Auto-pause:** starting a video pauses YouTube videos playing in your other tabs.
- **Summary:** YouTube's own "Summarize the video" answer, shown beside the video. Timestamps in it are clickable.
- **Watch-value bar:** a row of ratings under the title, such as *Clickbait: Somewhat · Delivers on title: High · Watch value: Medium · For me: No*. Click the bar to see the reason for each rating. The question behind it is yours to edit.
- **Chapter notes:** for videos split into chapters ("Thing 1", "Thing 2"…), one click loads a sentence on what each chapter actually covers. The sentence appears under the chapter title as you hover over the timeline.
- **Thumbnail button:** a button beside Subscribe, on videos and Shorts, that shows the video's full-size thumbnail.

The AI features use **YouTube's own Ask feature** (the "Ask" button under videos). There's no API key, no server, and no account. Requests go to youtube.com and nowhere else, signed in as you, just as when you use Ask yourself.

> **Not affiliated with YouTube or Google.** The AI features rely on YouTube's *private* web API, which can change at any time without notice. When it does, those features stop working until the code is updated (see [When it breaks](#when-it-breaks)). They also only work where YouTube offers Ask, which depends on the video, your account and your country.

## Install

The extension isn't in the Chrome Web Store, so load it unpacked:

1. Download this repository (Code → Download ZIP) and unzip it, or `git clone` it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.
4. Open a YouTube video.

To update, replace the files (or `git pull`), click the reload icon on the extension's card in `chrome://extensions`, and refresh any open YouTube tabs.

It's a Manifest V3 extension, so it should also work in other Chromium browsers such as Edge and Brave. It has only been tested in Chrome.

## Settings

Click the extension's icon to open its settings. Changes apply straight away, including in open tabs.

| Setting | Default | What it does |
|---|---|---|
| Enabled | On | Starting a video pauses YouTube videos in other tabs. |
| Muted videos pause other tabs | Off | Off ignores the muted hover previews on the home and search pages. |
| Background autoplay pauses other tabs | Off | Off ignores videos that start in a tab you aren't looking at. |
| Auto-summarize videos | On | Shows YouTube's summary beside a video once it's playing in the tab you're looking at. |
| Chapter notes button | On | Adds a "Chapter notes" button to the player on videos with chapters. Nothing is requested until you click it. |
| Watch-value bar | On | Rates each video you watch, under its title. |
| Videos I find valuable | Empty | Optional. Your own words (up to 150 characters) on what's worth your time. Adds a "For me" rating. |
| Question asked about each video | Built in | The question behind the watch-value bar. See below. |
| Thumbnail button | On | The button beside Subscribe. |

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

## How many requests it sends

Each Ask answer is one request to YouTube, made from your account, so the extension tries to send few:

| Feature | Requests | When |
|---|---|---|
| Summary | 1 per video | Once the video plays in the tab you're looking at |
| Watch-value bar | 1 per video | Same |
| Chapter notes | 1 per video (a few for very long chapter lists) | Only when you click the button |

Background tabs that autoplay, hover previews, and videos you leave before they play send nothing. Moving on to another video cancels any request still in progress. Any limits YouTube puts on Ask apply to your account.

## Privacy

- The extension has no server and sends no analytics. The only permission it asks for is `storage`, for your settings, which Chrome syncs across your devices.
- Everything it sends goes to youtube.com, as Ask questions about the video you're watching. That includes your "videos I find valuable" text and your edited question, when the bar uses them.
- YouTube may keep these questions the same way it keeps ones you type into the Ask panel yourself.

## How it works

| File | Runs in | Does |
|---|---|---|
| `manifest.json` | – | Declares the scripts, all limited to `youtube.com`. |
| `settings.js` | Popup and content script | Default settings, including the default watch-value question. |
| `content.js` | Every YouTube frame (extension's isolated world) | Auto-pause: tabs tell each other about plays over a `BroadcastChannel`. Also copies your settings onto `<html>` as `data-yt-*` attributes for the other scripts. |
| `summarize.js` + `summarize.css` | The page's own world | Summary box, watch-value bar and chapter notes. It needs the page's `ytcfg` (client details) and the player's `seekTo`, which the isolated world can't reach. |
| `thumbnail.js` + `thumbnail.css` | Isolated world | Thumbnail button and its popup. Images come from `i.ytimg.com`, largest size first. |
| `popup.html` + `popup.js` | Extension popup | The settings. |

### The Ask API

`summarize.js` sends `POST /youtubei/v1/get_panel` requests, the same ones the Ask panel sends. Each request carries:

- a **continuation token** from the watch page's data (`ytInitialData`, or the navigation response after in-app navigation);
- the page's client context from `ytcfg`;
- the standard `SAPISIDHASH` authorization header, built from your session cookie, as YouTube's own requests are.

There are two tokens:

- **Summary:** the token in the "Summarize the video" suggested prompt, `suggestedPromptViewModel → … → continuationCommand.token`. It asks YouTube's built-in summary question.
- **Your own question:** the token behind the Ask text box, `chatInputViewModel → sendUserQueryCommand → … → continuationCommand.token`. The question goes in `formData.inputComposerFormData.userInputText`. Chapter notes and the watch-value bar use this one.

The answer is Markdown, at `onResponseReceivedCommand.listMutationCommand.operations.operations[0].insertItemSectionContent.contents[0].youChatItemViewModel.text.content`.

Chapters come from the player bar data (`chapterRenderer`: `title.simpleText`, `timeRangeStartMillis`). Chapter notes ask for lines like `M:SS | sentence`, and each note is matched to its chapter by start time.

## When it breaks

YouTube changes its page and API often. These are the parts that depend on YouTube's internals, so start here when something stops working:

| Symptom | Likely cause | Where |
|---|---|---|
| No summary | The summary token moved. This already happened once: `chipData` became `suggestedPromptViewModel`. | `summaryToken()` in `summarize.js` |
| No bar or chapter notes, and "Couldn't…" messages | The question token moved, or the request or response shape changed | `questionToken()`, `ask()` |
| A button or box is invisible in dark mode | YouTube renamed its color variables. This also happened once: `--yt-spec-*` became `--yt-sys-color-baseline--*`. Prefer `currentColor` and `inherit` where possible. | `*.css` |
| Chapter notes don't show on hover | The timeline tooltip's markup changed (`.ytp-tooltip-progress-bar-pill`) | `updateTooltip()` |
| No Chapter notes button | The player controls changed (`.ytp-left-controls`) | `placeButton()` |
| Bar missing | The title row moved (`ytd-watch-metadata #title-row`) | `placeVerdict()` |
| No thumbnail button | The Subscribe button or Shorts channel bar moved | `addButtons()` in `thumbnail.js` |

A quick way to investigate is to open DevTools on a watch page and search `ytInitialData` for the text you can see, such as "Summarize the video" or "Ask a question...". The extension logs failures to the console prefixed with `[YT Auto Pause]`.

## Contributing

Issues and pull requests are welcome, especially fixes for when YouTube changes something. There's no build step: edit the files, reload the extension in `chrome://extensions`, and refresh YouTube. The code is plain JavaScript and CSS, and comments explain why each YouTube-specific workaround exists. Please keep it that way.

## License

[MIT](LICENSE)
