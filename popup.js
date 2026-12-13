// Settings under a checkbox are greyed out while it's off.
const SUBS = { enabled: "sub", verdictBar: "verdictSub", ownAi: "aiSub" };
const syncSubs = () => {
  for (const [key, id] of Object.entries(SUBS)) {
    document.getElementById(id).classList.toggle("disabled", !document.getElementById(key).checked);
  }
};

// Text settings shown with a default while you haven't changed them. The default
// is stored as "", so a better default in a later version still reaches you.
const TEXT_DEFAULTS = { verdictPrompt: DEFAULT_VERDICT_PROMPT };

// YouTube's Ask box takes at most this many characters, {valued} filled in.
const MAX_QUESTION = 500;
const prompt = document.getElementById("verdictPrompt");
const valued = document.getElementById("valuedVideos");
const promptLength = document.getElementById("promptLength");
const showLength = () => {
  const length = prompt.value.trim().replaceAll("{valued}", valued.value.trim()).length;
  promptLength.textContent = `${length}/${MAX_QUESTION} characters with your text filled in`;
  promptLength.classList.toggle("over", length > MAX_QUESTION);
};

const savers = {};

// ---- Your own AI ----
const provider = document.getElementById("aiProvider");
const model = document.getElementById("aiModel");
const baseUrl = document.getElementById("aiBaseUrl");
const aiKey = document.getElementById("aiKey");
const aiStatus = document.getElementById("aiStatus");
for (const [value, { label }] of Object.entries(AI_PROVIDERS)) provider.add(new Option(label, value));

const showProvider = () => {
  const custom = provider.value === "custom";
  model.placeholder = AI_PROVIDERS[provider.value]?.model || "the model's name, e.g. llama3.2";
  document.getElementById("baseUrlField").hidden = !custom;
  aiKey.placeholder = custom ? "Optional for local servers" : "";
};
provider.addEventListener("input", showProvider);

// The key goes in local storage, which isn't synced to your other devices.
chrome.storage.local.get({ aiKey: "" }, (stored) => {
  aiKey.value = stored.aiKey;
});
let keyTimer = null;
const saveKey = () => {
  clearTimeout(keyTimer);
  keyTimer = null;
  return chrome.storage.local.set({ aiKey: aiKey.value.trim() });
};
aiKey.addEventListener("input", () => {
  clearTimeout(keyTimer);
  keyTimer = setTimeout(saveKey, 400);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && keyTimer) saveKey();
});

// Chrome only lets the extension reach the provider's site once you've allowed
// it, and only asks you when you click something.
function aiOrigin() {
  if (provider.value !== "custom") return AI_PROVIDERS[provider.value].origin;
  try {
    return `${new URL(baseUrl.value.trim()).origin}/*`;
  } catch {
    return null;
  }
}
const allowAiSite = async () => {
  const origin = aiOrigin();
  return Boolean(origin) && chrome.permissions.request({ origins: [origin] });
};

document.getElementById("testAi").addEventListener("click", async () => {
  aiStatus.className = "";
  aiStatus.textContent = "Testing…";
  // Asks Chrome first, while the click still counts as yours.
  const allowed = await allowAiSite().catch(() => false);
  await Promise.all([saveKey(), ...Object.values(savers).map((save) => save())]);
  if (!allowed) {
    aiStatus.className = "error";
    aiStatus.textContent = aiOrigin() ? "Chrome wasn't allowed to reach the provider." : "The API URL isn't valid.";
    return;
  }
  const reply = await chrome.runtime.sendMessage({ type: "test" }).catch((error) => ({ error: error.message }));
  aiStatus.className = reply?.error ? "error" : "ok";
  aiStatus.textContent = reply?.error ? reply.error : `Works: "${reply.text.trim().slice(0, 80)}"`;
});

chrome.storage.sync.get(DEFAULT_SETTINGS, (settings) => {
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const field = document.getElementById(key);
    if (typeof DEFAULT_SETTINGS[key] === "boolean") {
      field.checked = settings[key];
      field.addEventListener("change", () => {
        chrome.storage.sync.set({ [key]: field.checked });
        syncSubs();
        // Turning on your own AI is a click, so Chrome can ask about its site now.
        if (key === "ownAi" && field.checked) allowAiSite().catch(() => {});
      });
      continue;
    }
    // Text is saved once you pause typing (sync storage limits how often it's
    // written), or straight away if the popup closes first.
    const fallback = TEXT_DEFAULTS[key] ?? "";
    field.value = settings[key] || fallback;
    let timer = null;
    const save = () => {
      clearTimeout(timer);
      timer = null;
      const value = field.value.trim();
      return chrome.storage.sync.set({ [key]: value === fallback.trim() ? "" : value });
    };
    savers[key] = save;
    field.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && timer) save();
    });
  }
  syncSubs();
  showLength();
  showProvider();
});

prompt.addEventListener("input", showLength);
valued.addEventListener("input", showLength);
document.getElementById("resetPrompt").addEventListener("click", () => {
  prompt.value = DEFAULT_VERDICT_PROMPT;
  savers.verdictPrompt?.();
  showLength();
});

// ---- Health ----
// The checks in HEALTH_CHECKS (settings.js) whose last result was a failure, and a
// prompt to fix them that you can give your own AI agent.
const health = document.getElementById("health");
const copyFix = document.getElementById("copyFix");
const clearHealth = document.getElementById("clearHealth");
const version = chrome.runtime.getManifest().version;
document.getElementById("version").textContent = `Version ${version}`;
document.getElementById("repoLink").href = REPO_URL;

const when = (time) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function fixPrompt(failing) {
  return [
    `My YT Extras browser extension (${REPO_URL}) isn't working properly: YouTube has probably changed something.`,
    `Please fix it by following the "Fix it" section of AGENTS.md in that repository: update my copy first, and if it's still broken, find what changed and fix it.`,
    "Ask me where my copy of the extension is if you don't know.",
    "",
    `Version: ${version}`,
    "Failed checks:",
    ...failing.map(([check, result]) => `- ${HEALTH_CHECKS[check]} (${check}), ${when(result.at)}: ${result.detail || "failed"}`),
  ].join("\n");
}

function showHealth({ health: results = {} }) {
  const failing = Object.entries(results)
    .filter(([check, result]) => !result.ok && check in HEALTH_CHECKS)
    .sort((a, b) => b[1].at - a[1].at);
  const passed = Object.values(results).filter((result) => result.ok).length;
  copyFix.hidden = clearHealth.hidden = !failing.length;
  if (!failing.length) {
    health.replaceChildren(
      Object.assign(document.createElement("small"), {
        textContent: passed
          ? `All ${passed} checks passed on the videos you've watched.`
          : "Nothing checked yet: watch a video first.",
      }),
    );
    return;
  }
  const intro = Object.assign(document.createElement("small"), {
    textContent:
      "Not working, probably because YouTube changed something. Get the latest version, or copy the fix prompt and give it to your AI agent.",
  });
  const list = document.createElement("ul");
  for (const [check, result] of failing) {
    const item = document.createElement("li");
    item.className = "bad";
    item.textContent = `${HEALTH_CHECKS[check]}: ${result.detail || "failed"}`;
    item.title = when(result.at);
    list.append(item);
  }
  health.replaceChildren(intro, list);
  copyFix.onclick = async () => {
    await navigator.clipboard.writeText(fixPrompt(failing));
    copyFix.textContent = "Copied";
    setTimeout(() => (copyFix.textContent = "Copy fix prompt"), 1500);
  };
}

chrome.storage.local.get({ health: {} }, showHealth);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.health) showHealth({ health: changes.health.newValue ?? {} });
});
// After a fix, to see whether the checks pass again.
clearHealth.addEventListener("click", () => chrome.storage.local.remove("health"));
