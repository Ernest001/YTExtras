# Instructions for AI agents

You're probably here because someone asked you to **set up**, **update** or **fix** the YT Extras Chrome extension for them. Each has a section below. Read [README.md](README.md) for what the extension does and how it works.

## Ground rules

- **Never ask for, read or handle the person's API key.** If they want to use their own AI, they paste the key into the extension's settings themselves. Don't put a key in any file, command or commit.
- **Don't send anything about the person anywhere.** That includes their YouTube cookies or session, browsing history, and the videos they watch. When you test against YouTube, use public videos, and only in a browser the person has let you use.
- **Chrome won't let you install the extension for them.** `chrome://` pages can't be automated, and current Chrome builds ignore the `--load-extension` command-line flag. The person clicks through the steps; your job is to make them short and clear.
- **Keep the folder somewhere permanent.** Chrome loads an unpacked extension from its folder every time it starts. A folder in a temporary directory, or one that gets deleted, breaks the extension.

## Set it up

1. **Get the code** into a permanent folder the person agrees to, e.g. `~/Extensions/YTExtras` (or `%USERPROFILE%\Extensions\YTExtras` on Windows):

   ```sh
   git clone https://github.com/Ernest001/YTExtras.git ~/Extensions/YTExtras
   ```

   Without git, download `https://github.com/Ernest001/YTExtras/archive/refs/heads/main.zip` and unzip it there. Then make sure `manifest.json` is directly inside the folder you'll give them.
2. **Give them these steps**, with the folder's full path filled in:
   1. Open `chrome://extensions` (type it in the address bar).
   2. Turn on **Developer mode** (switch in the top-right corner).
   3. Click **Load unpacked** and choose `<the folder>`.
   4. Optional: click the puzzle-piece icon in the toolbar and pin **YT Extras**.
   5. Refresh any open YouTube tabs.

   For Edge or Brave, the page is `edge://extensions` or `brave://extensions`; the steps are the same.
3. **Check it works:** have them open a YouTube video and let it play. A *Summary* box should appear beside it and a row of ratings under the title, each marked with the extension's icon. Where YouTube doesn't offer its Ask feature (it depends on the video, account and country), those won't appear: that's expected. Then [Your own AI](README.md#your-own-ai) can cover it.
4. **Optional, their own AI:** tell them it's in the extension's settings (click its icon), under *Use my own AI when YouTube's can't answer*. They choose a provider, paste their key, and click **Test**. Point them to the README's [Your own AI](README.md#your-own-ai) section for where to get a key and what it costs.

If **Load unpacked** reports "Manifest file is missing or unreadable", they picked the wrong folder: it must be the one with `manifest.json` directly inside.

## Update it

1. In their copy, run `git pull`. Without git, download the ZIP again and replace the folder's files, keeping the same folder.
2. Have them open `chrome://extensions` and click the reload arrow ↻ on the **YT Extras** card, then refresh their YouTube tabs.

Settings are kept across updates.

## Fix it

When YouTube changes its page or private API, parts of the extension stop working. The extension's settings show which health checks failed, and the person may have pasted that list to you.

1. **Update first** (above). Someone may have fixed it already. Ask the person to check again after reloading: open a video, let it play, then look at the extension's settings. They can click **Clear** under *Health* to start the checks afresh.
2. **If it's still broken, find the failing part.** The README's [When it breaks](README.md#when-it-breaks) table maps each failed check to the function that depends on YouTube's internals. *Asking your own AI* failing is usually a wrong key or model name in the settings, which the person fixes themselves.
3. **See what YouTube changed.** Use a browser you're allowed to drive, signed in or not, on a public video, and compare what the code expects with what the page has now:
   - **Page data:** the watch page's data is in `window.ytInitialData`. Search it for text you can see on the page (e.g. "Summarize the video", "Ask a question...", "Show transcript") to find where things moved. The code's `findAll(value, key)` and `findKey(value, key)` search by key name at any depth, so a fix is often just a new key name.
   - **Requests:** to see what YouTube's own panels send, wrap `window.fetch` before using the feature by hand and log requests to `/youtubei/v1/`. Some request bodies are gzip-compressed `Request` objects: read them with `arrayBuffer()` and a `DecompressionStream("gzip")`, not `text()`.
   - **Markup:** for buttons and bars, look at the elements around where they used to go (`ytd-watch-metadata #title-row`, `#movie_player .ytp-left-controls`, the Subscribe button).
4. **Fix it in the smallest way,** keeping the old path as a fallback where that's cheap (see `summaryToken()` for an example). Keep the comments explaining why each YouTube-specific detail exists, and update the README's tables if a path changes.
5. **Test before you hand it back:**
   - `node --check` on every changed `.js` file.
   - In the browser, either have the person reload the extension and try it, or paste the changed function into the page's console on a watch page and call it. The page-world code is in `summarize.js`; the page's `ytcfg` and `ytInitialData` are what it reads.
   - Check that the matching health check passes: the toolbar icon's red **!** should clear after they click **Clear** and watch a video.
6. **Bump the version** in `manifest.json` (e.g. 1.8.0 → 1.8.1), and tell the person to reload the extension.
7. **Offer to share the fix.** If the person agrees, open a pull request to `https://github.com/Ernest001/YTExtras` so others get it too.

## Code map

| File | What it is |
|---|---|
| `manifest.json` | Manifest V3. The version lives here. |
| `settings.js` | Defaults, AI providers, health checks (`HEALTH_CHECKS`, `reportHealth`). Loaded by every part. |
| `content.js` | Isolated world, every YouTube frame: auto-pause, sharing settings with the page as `data-yt-*` attributes, the bridge to `background.js`, recording health results. |
| `summarize.js` | Page world: everything that uses YouTube's private API (summary, ratings, chapter notes, transcripts), and most health checks. |
| `thumbnail.js` | Isolated world: the thumbnail button. |
| `background.js` | Service worker: calls the person's own AI with their key; the red **!** badge. |
| `popup.html`, `popup.js` | Settings and health results. |
| `*.css` | Styles. Prefer `currentColor` and `inherit` over YouTube's color variables, which it renames. |

There's no build step and there are no dependencies: the files are loaded as they are.
