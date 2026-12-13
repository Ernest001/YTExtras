// Shared by the popup, the content scripts and the background service worker.

const REPO_URL = "https://github.com/Ernest001/YTExtras";

// The parts that depend on YouTube's internals, checked as you use them. Each check
// only fails when YouTube clearly changed something, not when a video just lacks a
// feature. The popup lists the ones whose last result was a failure, with a prompt
// you can give your own AI agent to fix them.
const HEALTH_CHECKS = {
  "ask-tokens": "Finding YouTube's Ask on the page",
  "ask-answer": "Getting answers from YouTube's Ask",
  transcript: "Reading the video's transcript",
  "own-ai": "Asking your own AI",
  "bar-placement": "Placing the watch-value bar",
  "player-controls": "Placing the Chapter notes button",
  "chapter-tooltip": "Showing chapter notes on the timeline",
  "thumbnail-button": "Placing the thumbnail button",
};

// Records how a check went, in chrome.storage.local. Only ever holds the check's
// result and an error message: nothing about you or what you watch.
async function reportHealth(check, ok, detail = "") {
  if (!(check in HEALTH_CHECKS)) return;
  const { health } = await chrome.storage.local.get({ health: {} });
  const last = health[check];
  // Unchanged since less than an hour ago: nothing worth writing.
  if (last && last.ok === ok && last.detail === detail && Date.now() - last.at < 3_600_000) return;
  health[check] = { ok, detail: String(detail).slice(0, 300), at: Date.now(), version: chrome.runtime.getManifest().version };
  await chrome.storage.local.set({ health });
}

// AI you can bring for when YouTube's own Ask can't answer: when a video doesn't
// offer it, or its private API changes. Each provider's model is only a default;
// you can name any model it offers. `origin` is what the popup asks Chrome for
// access to when you test your key.
const AI_PROVIDERS = {
  anthropic: { label: "Anthropic (Claude)", model: "claude-opus-5-5", origin: "https://api.anthropic.com/*" },
  openai: { label: "OpenAI", model: "gpt-6-luna", origin: "https://api.openai.com/*" },
  gemini: { label: "Google Gemini", model: "gemini-flash-latest", origin: "https://generativelanguage.googleapis.com/*" },
  // OpenRouter, Ollama, LM Studio...: anything that speaks OpenAI's chat completions.
  custom: { label: "OpenAI-compatible (custom URL)", model: "", origin: null },
};

// The question behind the watch-value bar. Each "Label: Best/.../Worst - ..." line
// becomes a rating on the bar, colored from green (first option) to red (last).
// {valued} is replaced with what you find valuable; a line holding it is left out
// when you haven't said.
const DEFAULT_VERDICT_PROMPT = `Judge this video against its title's promise, for someone deciding whether to watch. Reply only with these lines, under 15 words after each dash:
Clickbait: No/Somewhat/Yes - why
Delivers on title: High/Medium/Low - what it delivers
Watch value: High/Medium/Low - who it's for
For me: Yes/Maybe/No - given I value: {valued}`;

const DEFAULT_SETTINGS = {
  enabled: true,
  // Muted plays are usually hover previews on the home/search pages.
  countMuted: false,
  // Plays in a tab you aren't looking at, e.g. the next playlist item.
  countBackground: false,
  // Show YouTube's "Summarize the video" answer for each video you start watching.
  autoSummarize: true,
  // A player button that loads what each chapter covers, shown under each chapter
  // title in the timeline tooltip.
  chapterSummaries: true,
  // Under the title: is the video clickbait, does it deliver on its title, is it
  // worth watching, and (if valuedVideos says what you value) is it for you.
  verdictBar: true,
  // Your own words on the videos you find worth your time. Empty: no "For me".
  valuedVideos: "",
  // The bar's question, as you've edited it. Empty: DEFAULT_VERDICT_PROMPT.
  verdictPrompt: "",
  // Your own AI, for when YouTube's can't answer. The API key isn't here: it's kept
  // in chrome.storage.local (this device only) as aiKey.
  ownAi: false,
  aiProvider: "anthropic",
  // Empty: the provider's default model.
  aiModel: "",
  // Only for the custom provider, e.g. https://openrouter.ai/api/v1 or
  // http://localhost:11434/v1 (Ollama).
  aiBaseUrl: "",
  // A button beside Subscribe that shows the video's thumbnail.
  thumbnailButton: true,
};
