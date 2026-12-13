// Pause YouTube videos in other tabs when a video starts playing in this one.
// All youtube.com tabs share an origin, so a BroadcastChannel reaches them all.
const channel = new BroadcastChannel("yt-auto-pause");
const id = Math.random().toString(36).slice(2);

let settings = { ...DEFAULT_SETTINGS };

// summarize.js runs in the page's world, which can't read chrome.storage, and
// thumbnail.css hides its button with the same kind of attribute. What you find
// valuable, and the question asked about each video, go along too: they're only
// ever sent to YouTube, as that question.
const shareSettings = () => {
  document.documentElement.toggleAttribute("data-yt-auto-summarize", settings.autoSummarize);
  document.documentElement.toggleAttribute("data-yt-chapter-summaries", settings.chapterSummaries);
  document.documentElement.toggleAttribute("data-yt-verdict-bar", settings.verdictBar);
  const valued = settings.valuedVideos?.trim();
  if (valued) document.documentElement.setAttribute("data-yt-valued-videos", valued);
  else document.documentElement.removeAttribute("data-yt-valued-videos");
  const prompt = settings.verdictPrompt?.trim() || DEFAULT_VERDICT_PROMPT;
  document.documentElement.setAttribute("data-yt-verdict-prompt", prompt);
  document.documentElement.toggleAttribute("data-yt-thumbnail-button", settings.thumbnailButton);
};

chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
  settings = stored;
  shareSettings();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const [key, { newValue }] of Object.entries(changes)) settings[key] = newValue;
  shareSettings();
});

function announce(video) {
  if (!settings.enabled || !(video instanceof HTMLVideoElement)) return;
  if (video.paused || (video.muted && !settings.countMuted)) return;
  if (document.hidden && !settings.countBackground) return;
  channel.postMessage({ type: "playing", from: id });
}

// "play" doesn't bubble, so listen in the capture phase to catch every <video>,
// including the ones YouTube swaps in during in-app navigation.
document.addEventListener("play", (e) => announce(e.target), true);

// A video that started while this tab was in the background (e.g. opened with
// Ctrl+click) was ignored above, and won't fire "play" again when you switch to
// it. Treat bringing the tab to the front with a video playing as starting it.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) document.querySelectorAll("video").forEach(announce);
});

channel.onmessage = ({ data }) => {
  if (!settings.enabled || data?.type !== "playing" || data.from === id) return;
  for (const video of document.querySelectorAll("video")) {
    if (!video.paused) video.pause();
  }
};
