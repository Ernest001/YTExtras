// A button beside the Subscribe button, on watch pages and Shorts, that shows the
// video's thumbnail in a popup. YouTube re-renders these rows as you navigate (and
// as Shorts scroll), so a MutationObserver puts the button back whenever it's gone.
(() => {
  const BUTTON_CLASS = "yt-auto-thumb-button";
  const MODAL_ID = "yt-auto-thumb-modal";
  // Biggest first. i.ytimg.com answers a missing size with a 120x90 placeholder,
  // which may load rather than error, so anything that small counts as missing too.
  // Shorts have vertical thumbnails (oar2 is 1080x1920); older ones may not.
  const VIDEO_SIZES = ["maxresdefault", "sddefault", "hqdefault"];
  const SHORT_SIZES = ["oar2", "oardefault", ...VIDEO_SIZES];

  // A picture icon. Built node by node: YouTube enforces Trusted Types, which
  // rejects innerHTML strings.
  function icon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "24");
    svg.setAttribute("height", "24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("fill", "currentColor");
    path.setAttribute(
      "d",
      "M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 16H5V5h14v14Zm-5.04-6.71-2.75 3.54-1.96-2.36L6.5 17h11l-3.54-4.71Z",
    );
    svg.append(path);
    return svg;
  }

  // Read at click time: only the Short on screen can be clicked, and it's the
  // one in the URL.
  function currentVideo() {
    if (location.pathname === "/watch") {
      return { id: new URLSearchParams(location.search).get("v"), short: false };
    }
    const id = location.pathname.match(/^\/shorts\/([\w-]+)/)?.[1];
    return { id, short: true };
  }

  function createButton(extraClass) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `${BUTTON_CLASS} ${extraClass}`;
    button.title = "Show thumbnail";
    button.setAttribute("aria-label", "Show thumbnail");
    // The extension's icon in the corner, so it's not mistaken for YouTube's own.
    const badge = document.createElement("span");
    badge.className = "yt-extras-mark yt-extras-badge";
    button.append(icon(), badge);
    button.addEventListener("click", (event) => {
      // Clicks on the Shorts overlay would otherwise pause or play the Short.
      event.stopPropagation();
      const { id, short } = currentVideo();
      if (id) openModal(id, short);
    });
    return button;
  }

  function closeModal() {
    document.getElementById(MODAL_ID)?.remove();
    document.removeEventListener("keydown", onKeydown, true);
  }

  function onKeydown(event) {
    if (event.key !== "Escape") return;
    // Don't let YouTube also act on it, e.g. by leaving full screen.
    event.stopPropagation();
    event.preventDefault();
    closeModal();
  }

  function openModal(id, short) {
    closeModal();
    const modal = document.createElement("div");
    modal.id = MODAL_ID;
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal();
    });

    const frame = document.createElement("div");
    frame.className = "yt-auto-thumb-frame";

    const img = document.createElement("img");
    img.alt = "Video thumbnail";
    img.hidden = true;

    const status = document.createElement("div");
    status.className = "yt-auto-thumb-status";
    status.textContent = "Loading…";

    const actions = document.createElement("div");
    actions.className = "yt-auto-thumb-actions";
    const open = document.createElement("a");
    open.target = "_blank";
    open.rel = "noopener";
    open.textContent = "Open full size";
    open.hidden = true;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", closeModal);
    actions.append(open, close);

    const sizes = short ? SHORT_SIZES : VIDEO_SIZES;
    let next = 0;
    const tryNext = () => {
      if (next >= sizes.length) {
        status.textContent = "No thumbnail for this video.";
        return;
      }
      img.src = `https://i.ytimg.com/vi/${id}/${sizes[next++]}.jpg`;
    };
    img.addEventListener("error", tryNext);
    img.addEventListener("load", () => {
      if (img.naturalWidth <= 120) return tryNext();
      img.hidden = false;
      status.remove();
      open.href = img.src;
      open.hidden = false;
    });
    tryNext();

    frame.append(img, status, actions);
    modal.append(frame);
    document.body.append(modal);
    document.addEventListener("keydown", onKeydown, true);
    close.focus();
  }

  function addButtons() {
    // Watch page: the Subscribe button (which holds the notifications bell once
    // you're subscribed) is the last item on the channel row.
    const subscribe = document.querySelector("ytd-watch-metadata #owner > #subscribe-button");
    if (subscribe && !subscribe.nextElementSibling?.classList.contains(BUTTON_CLASS)) {
      subscribe.after(createButton("yt-auto-thumb-watch"));
    }
    // Shorts: the channel bar under each Short, after Subscribe (and Join, if any).
    for (const bar of document.querySelectorAll("yt-reel-channel-bar-view-model")) {
      if (!bar.querySelector(`:scope > .${BUTTON_CLASS}`)) {
        bar.append(createButton("yt-auto-thumb-short"));
      }
    }
  }

  // YouTube mutates the page constantly, so check at most a few times a second.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      addButtons();
    }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true });

  // The thumbnail belongs to the video you were on.
  document.addEventListener("yt-navigate-start", closeModal);

  // Health check (see HEALTH_CHECKS in settings.js): by 10 seconds after a watch
  // page loads, the button should be beside Subscribe.
  let checkTimer = null;
  document.addEventListener("yt-navigate-finish", () => {
    clearTimeout(checkTimer);
    if (location.pathname !== "/watch") return;
    checkTimer = setTimeout(() => {
      if (location.pathname !== "/watch" || document.hidden) return;
      if (!document.documentElement.hasAttribute("data-yt-thumbnail-button")) return;
      const placed = Boolean(document.querySelector(`.${BUTTON_CLASS}.yt-auto-thumb-watch`)?.isConnected);
      reportHealth(
        "thumbnail-button",
        placed,
        "No Subscribe button to put the button beside (ytd-watch-metadata #owner > #subscribe-button).",
      );
    }, 10000);
  });

  addButtons();
})();
