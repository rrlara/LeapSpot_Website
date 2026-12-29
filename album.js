// An album belongs to the open trip. Stable moment IDs already contain the
// trip name, so saved choices can be shared between views and browser tabs.
window.Album = (() => {
  "use strict";
  const dialog = document.getElementById("album");
  const triggers = document.querySelectorAll("button[data-album]");
  const storageKey = "leapspot.saved.v1";
  const find = (selector) => dialog.querySelector(selector);
  const hasPhoto = (point) => point.id !== "mexico-104";
  let points = [],
    saved = new Set();
  let openMoment, trigger, grid, observer, mode;
  const positions = new Map();
  let temporary = false;

  function updateHeart(button) {
    const active = saved.has(button.dataset.save);
    button.setAttribute("aria-pressed", active);
    button.title = active ? "Remove from saved" : "Save moment";
  }

  function syncHearts() {
    document.querySelectorAll(".save-moment[data-save]").forEach(updateHeart);
  }

  function readSaved() {
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey) || "[]");
      saved = new Set(Array.isArray(ids) ? ids : []);
    } catch {
      // Browsers can disallow storage entirely, even reading it.
      temporary = true;
    }
  }

  function toggle(point, button) {
    if (saved.has(point.id)) saved.delete(point.id);
    else saved.add(point.id);
    try {
      localStorage.setItem(storageKey, JSON.stringify([...saved]));
      temporary = false;
    } catch {
      temporary = true;
    }
    syncHearts();
    if (!dialog.open) return;
    if (mode === "saved") {
      const position = [...grid.children].indexOf(button.parentNode);
      render();
      const next = grid.children[Math.min(position, grid.children.length - 1)];
      (next?.querySelector(".save-moment") || find(".album-browse")).focus();
    } else updateCounts();
  }

  function heart(point) {
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = 0;
    button.className = "save-moment";
    button.dataset.save = point.id;
    button.innerHTML =
      '<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#heart"></use></svg>';
    button.setAttribute("aria-label", "Save moment " + (point.index + 1));
    updateHeart(button);
    button.onclick = (event) => {
      event.stopPropagation();
      toggle(point, button);
    };
    return button;
  }

  function tile(point) {
    const item = document.createElement("div");
    item.className = "album-item";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "album-open";
    button.tabIndex = -1;
    button.dataset.moment = point.id;
    button.innerHTML = `
      <span class="album-image"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#camera"></use></svg></span>
      <span class="album-date"></span>
      <span class="album-caption"></span>`;
    const frame = button.querySelector(".album-image");
    if (hasPhoto(point)) {
      const image = new Image();
      image.alt = "";
      image.decoding = "async";
      image.dataset.src = "photos/thumb/" + point.id + ".webp";
      image.onerror = () => (frame.textContent = "Photo unavailable");
      frame.append(image);
      observer.observe(image);
    } else frame.textContent = "Photo unavailable";
    button.querySelector(".album-date").textContent = point.date;
    button.querySelector(".album-caption").textContent = point.comment;
    button.title = point.comment;
    button.onclick = () => {
      hide();
      openMoment(point.id, visibleTrigger());
    };
    const save = heart(point);
    save.tabIndex = -1;
    item.append(button, save);
    return item;
  }

  function updateCounts() {
    const count = points.filter((p) => saved.has(p.id)).length;
    find(".album-saved-count").textContent = count;
    find(".album-note").textContent = temporary
      ? "Storage unavailable. Saved for this visit only."
      : mode === "saved"
        ? "Saved on this device"
        : points.filter(hasPhoto).length + " photos";
  }

  function render() {
    observer.disconnect();
    const choices = points.filter((p) =>
      mode === "saved" ? saved.has(p.id) : hasPhoto(p),
    );
    updateCounts();
    for (const tab of dialog.querySelectorAll("[data-collection]"))
      tab.setAttribute("aria-pressed", tab.dataset.collection === mode);
    find(".album-empty").hidden = choices.length > 0;
    grid.hidden = choices.length === 0;
    grid.replaceChildren(...choices.map(tile));
    const current = document.querySelector(".timeline-item.active");
    if (current)
      grid
        .querySelector('[data-moment="' + current.dataset.id + '"]')
        ?.setAttribute("aria-current", "true");
    if (grid.firstElementChild) setStop(grid.firstElementChild);
  }

  function remember() {
    if (!dialog.open || !mode) return;
    positions.set(mode, grid.scrollTop);
  }

  function setMode(collection) {
    remember();
    mode = collection;
    render();
    grid.scrollTop = positions.get(mode) || 0;
    if (!grid.children.length) return;
    const selected = grid.querySelector("[aria-current]");
    if (selected && !positions.has(mode))
      selected.scrollIntoView({ block: "nearest" });
    const top = grid.getBoundingClientRect().top;
    const firstVisible = [...grid.children].find(
      (item) => item.getBoundingClientRect().top >= top - 1,
    );
    if (firstVisible) setStop(firstVisible);
  }

  // The side rail and the mobile bar swap places on rotation.
  function visibleTrigger() {
    return (
      [...triggers].find(
        (button) =>
          button.dataset.album === trigger.dataset.album &&
          button.getClientRects().length,
      ) || trigger
    );
  }

  function hide() {
    remember();
    dialog.close();
  }

  // Keep one photo and its heart in the tab order. Arrow keys follow the
  // responsive grid, including after rotating a phone or resizing a window.
  function setStop(item) {
    const previous = grid.querySelector("[data-current]");
    if (previous) {
      previous.removeAttribute("data-current");
      for (const button of previous.children) button.tabIndex = -1;
    }
    item.dataset.current = "";
    for (const button of item.children) button.tabIndex = 0;
  }

  function move(event) {
    const button = event.target.closest("button");
    if (!button) return;
    const tiles = [...grid.children];
    const current = tiles.indexOf(button.parentNode);
    const columns =
      getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const jump = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current - columns,
      ArrowDown: current + columns,
      Home: 0,
      End: tiles.length - 1,
    };
    if (!Object.hasOwn(jump, event.key)) return;
    event.preventDefault();
    const target = tiles[jump[event.key]];
    if (target)
      target
        .querySelector(
          button.matches(".save-moment") ? ".save-moment" : ".album-open",
        )
        .focus();
  }

  function init({ onOpen }) {
    openMoment = onOpen;
    readSaved();
    dialog.setAttribute("aria-labelledby", "album-title");
    dialog.innerHTML = `
      <div class="album-bar">
        <div>
          <h2 id="album-title"></h2>
          <div class="album-note" role="status"></div>
        </div>
        <div class="album-switch" role="group" aria-label="Collection">
          <button tabindex="0" data-collection="photos"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#images"></use></svg> Photos</button>
          <button tabindex="0" data-collection="saved"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#heart"></use></svg> Saved <span class="album-saved-count"></span></button>
        </div>
        <button tabindex="0" id="album-close" aria-label="Close album" title="Close album"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#x"></use></svg></button>
      </div>
      <div class="album-grid" role="group" aria-label="Trip moments. Use arrow keys to browse." tabindex="-1"></div>
      <div class="album-empty" hidden>
        <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#heart"></use></svg>
        <h3>No saved moments yet</h3>
        <p>Tap a heart to keep a moment from this trip here.</p>
        <button tabindex="0" class="album-browse">Browse photos</button>
      </div>`;
    grid = find(".album-grid");
    observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting || !target.isConnected) continue;
          observer.unobserve(target);
          target.src = target.dataset.src;
        }
      },
      { root: grid, rootMargin: "160px 0px" },
    );
    grid.addEventListener("focusin", (event) => {
      const item = event.target.closest(".album-item");
      if (item && !item.hasAttribute("data-current")) setStop(item);
    });
    grid.onkeydown = move;
    for (const button of triggers) {
      button.disabled = true;
      button.tabIndex = 0;
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", "album");
      button.onclick = () => {
        trigger = button;
        dialog.showModal();
        setMode(button.dataset.album);
        find('[aria-pressed="true"]').focus();
      };
    }
    for (const button of dialog.querySelectorAll("[data-collection]"))
      button.onclick = () => setMode(button.dataset.collection);
    find(".album-browse").onclick = () => {
      setMode("photos");
      find("[data-current] .album-open")?.focus();
    };
    const close = () => {
      hide();
      visibleTrigger().focus({ preventScroll: true });
    };
    find("#album-close").onclick = close;
    dialog.oncancel = (event) => {
      event.preventDefault();
      close();
    };
    dialog.onclick = (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        close();
    };
    dialog.onkeydown = (event) => event.stopPropagation();
    dialog.onclose = () => {
      if (dialog.open) return;
      mode = null;
      observer.disconnect();
      grid.replaceChildren();
    };
    window.addEventListener("storage", (event) => {
      if (event.key !== storageKey && event.key !== null) return;
      readSaved();
      syncHearts();
      if (dialog.open) render();
    });
  }

  function setTrip(title, nextPoints) {
    if (dialog.open) dialog.close();
    positions.clear();
    points = nextPoints;
    find("#album-title").textContent = title;
    for (const button of triggers) button.disabled = !points.length;
  }
  return { init, setTrip, heart };
})();
