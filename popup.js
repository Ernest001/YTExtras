// Settings under a checkbox are greyed out while it's off.
const SUBS = { enabled: "sub", verdictBar: "verdictSub" };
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

chrome.storage.sync.get(DEFAULT_SETTINGS, (settings) => {
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const field = document.getElementById(key);
    if (typeof DEFAULT_SETTINGS[key] === "boolean") {
      field.checked = settings[key];
      field.addEventListener("change", () => {
        chrome.storage.sync.set({ [key]: field.checked });
        syncSubs();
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
      chrome.storage.sync.set({ [key]: value === fallback.trim() ? "" : value });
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
});

prompt.addEventListener("input", showLength);
valued.addEventListener("input", showLength);
document.getElementById("resetPrompt").addEventListener("click", () => {
  prompt.value = DEFAULT_VERDICT_PROMPT;
  savers.verdictPrompt?.();
  showLength();
});
