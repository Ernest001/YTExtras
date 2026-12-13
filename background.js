// Your own AI, for when YouTube's Ask can't answer. summarize.js (in the page)
// sends a question with the video's title, description and transcript through
// content.js; this asks your provider and sends back the answer as text.
//
// The API key is only ever read here, from chrome.storage.local, and only ever
// sent to the provider you chose. Pages never see it.
importScripts("settings.js");

// Anything on youtube.com can post to content.js, so a script there could ask
// in your name. Cap how often that can spend your credits.
const MAX_REQUESTS_PER_HOUR = 60;
// About 100k tokens: hours of talk. Longer transcripts are cut, and the model is
// told where.
const MAX_TRANSCRIPT = 400_000;
const TIMEOUT_MS = 120_000;

// Claude models that can retry a declined request on another model by themselves.
const SERVER_FALLBACK_MODELS = new Set([
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
]);

const SYSTEM_PROMPT =
  "You answer questions about one YouTube video for someone deciding whether, and " +
  "how, to watch it. Use only the video's title, channel, description and transcript " +
  "below; transcript lines start with the [M:SS] time they're spoken. If there's no " +
  "transcript, say what you can from the rest. Follow the question's answer format " +
  "exactly, with no preamble.";

// Kept in session storage: Chrome stops this worker when it's idle, which would
// reset a count kept in memory.
async function overLimit() {
  const hourAgo = Date.now() - 3_600_000;
  const { aiRequests = [] } = await chrome.storage.session.get("aiRequests");
  const recent = aiRequests.filter((time) => time > hourAgo);
  if (recent.length >= MAX_REQUESTS_PER_HOUR) return true;
  await chrome.storage.session.set({ aiRequests: [...recent, Date.now()] });
  return false;
}

// The site the provider's API is on, which you allow in the popup.
function originOf(provider, baseUrl) {
  if (provider !== "custom") return AI_PROVIDERS[provider].origin;
  try {
    return `${new URL(baseUrl).origin}/*`;
  } catch {
    throw new Error("The custom provider's URL isn't valid.");
  }
}

async function readSettings() {
  const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const { aiKey } = await chrome.storage.local.get({ aiKey: "" });
  return { ...settings, aiKey };
}

function videoPrompt({ question, title, channel, description, transcript }) {
  let text = transcript || "";
  if (text.length > MAX_TRANSCRIPT) {
    const cut = text.lastIndexOf("\n", MAX_TRANSCRIPT);
    const lastTime = text.slice(0, cut).match(/\[([\d:]+)\][^\n]*$/)?.[1] ?? "this point";
    text = `${text.slice(0, cut)}\n[The transcript is cut here, at ${lastTime}; the video goes on.]`;
  }
  return [
    `Title: ${title || "(unknown)"}`,
    `Channel: ${channel || "(unknown)"}`,
    `Description:\n${description || "(none)"}`,
    `Transcript:\n${text || "(none available)"}`,
    `Question:\n${question}`,
  ].join("\n\n");
}

async function postJson(url, headers, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message ?? data.message ?? `HTTP ${response.status}`;
    throw new Error(`${response.status}: ${message}`);
  }
  return data;
}

const CALLERS = {
  // Messages API, https://docs.anthropic.com/en/api/messages
  async anthropic({ model, key, system, user }) {
    const headers = {
      "x-api-key": key,
      "anthropic-version": "2026-10-21",
      // Required for calls that don't come from a server, which this is.
      "anthropic-dangerous-direct-browser-access": "true",
    };
    const body = { model, max_tokens: 16000, system, messages: [{ role: "user", content: user }] };
    if (SERVER_FALLBACK_MODELS.has(model)) {
      headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
      body.fallbacks = "default";
    }
    const data = await postJson("https://api.anthropic.com/v1/messages", headers, body);
    if (data.stop_reason === "refusal") throw new Error("The model declined to answer.");
    return (data.content ?? []).filter((block) => block.type === "text").map((block) => block.text).join("");
  },

  // Responses API
  async openai({ model, key, system, user }) {
    const data = await postJson(
      "https://api.openai.com/v1/responses",
      { authorization: `Bearer ${key}` },
      { model, instructions: system, input: user },
    );
    return (data.output ?? [])
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text)
      .join("");
  },

  async gemini({ model, key, system, user }) {
    const data = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": key },
      {
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
      },
    );
    if (data.promptFeedback?.blockReason) {
      throw new Error(`Gemini blocked the request (${data.promptFeedback.blockReason}).`);
    }
    return (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
  },

  // Chat completions, which OpenRouter, Ollama, LM Studio and others speak. A key
  // is optional: local servers don't need one.
  async custom({ model, key, system, user, baseUrl }) {
    const data = await postJson(
      `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
      key ? { authorization: `Bearer ${key}` } : {},
      {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
    );
    return data.choices?.[0]?.message?.content ?? "";
  },
};

async function callProvider(settings, system, user) {
  const provider = AI_PROVIDERS[settings.aiProvider] ? settings.aiProvider : "anthropic";
  const model = settings.aiModel.trim() || AI_PROVIDERS[provider].model;
  if (!model) throw new Error("Set a model name in the extension's settings.");
  if (!settings.aiKey && provider !== "custom") throw new Error("Add your API key in the extension's settings.");
  if (provider === "custom" && !settings.aiBaseUrl.trim()) {
    throw new Error("Set the custom provider's URL in the extension's settings.");
  }
  const origin = originOf(provider, settings.aiBaseUrl.trim());
  if (!(await chrome.permissions.contains({ origins: [origin] }))) {
    throw new Error(`Chrome hasn't allowed access to ${origin.slice(0, -2)}: click "Test" in the extension's settings.`);
  }
  const text = await CALLERS[provider]({
    model,
    key: settings.aiKey,
    system,
    user,
    baseUrl: settings.aiBaseUrl.trim(),
  });
  if (!text.trim()) throw new Error("The model's answer was empty.");
  return text;
}

async function handle(message) {
  const settings = await readSettings();
  if (message.type === "test") {
    return callProvider(settings, "Reply with one short sentence.", "Say that the connection works.");
  }
  if (message.type === "ai") {
    if (!settings.ownAi) throw new Error("Your own AI is turned off in the extension's settings.");
    if (await overLimit()) throw new Error(`Over ${MAX_REQUESTS_PER_HOUR} requests to your own AI this hour.`);
    return callProvider(settings, SYSTEM_PROMPT, videoPrompt(message.payload ?? {}));
  }
  throw new Error(`Unknown request: ${message.type}`);
}

// A red "!" on the toolbar icon while any health check's last result was a failure.
async function showHealth() {
  const { health } = await chrome.storage.local.get({ health: {} });
  const failing = Object.values(health).some((check) => !check.ok);
  await chrome.action.setBadgeText({ text: failing ? "!" : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#d93025" });
  await chrome.action.setTitle({
    title: failing ? "YT Extras: something isn't working. Click for details." : "YT Extras",
  });
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.health) showHealth();
});
chrome.runtime.onStartup.addListener(showHealth);
chrome.runtime.onInstalled.addListener(showHealth);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only the popup (no tab) and the extension's own content scripts on YouTube.
  const fromYouTube = sender.url?.startsWith("https://www.youtube.com/");
  if (sender.id !== chrome.runtime.id || (sender.tab && !fromYouTube)) return false;
  handle(message).then(
    (text) => sendResponse({ text }),
    (error) => sendResponse({ error: error.message || String(error) }),
  );
  // The answer comes later.
  return true;
});
