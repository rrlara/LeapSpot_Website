(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const trips = {
    sea: {
      title: "Southeast Asia",
      description: "A new year. A different corner of the world.",
      number: "01",
      cover: "Angkor Wat center",
    },
    mexico: {
      title: "Mexico",
      description: "Home for the holidays. Adventure in between.",
      number: "02",
      cover: "pyramid",
    },
  };
  const map = window.TravelMap;
  const photos = window.Photos;
  const mobile = matchMedia("(max-width: 760px)");
  const list = $("timeline-list");
  const search = $("search");
  const card = $("moment-card");
  const viewer = $("photo-viewer");
  const stage = document.querySelector(".map-stage");
  const cache = new Map();
  const dateFormat = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  let region,
    selected,
    returnTarget,
    loadVersion = 0;
  let points = [],
    results = [],
    phase = "initial";
  let desktopView = "split";

  function press(button, active) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active);
  }

  function reveal(row = list.querySelector(".active")) {
    if (!row || !list.clientHeight) return;
    const box = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    const heading = list.querySelector(".day-heading")?.offsetHeight || 0;
    const top = box.top + heading;
    if (item.top < top || item.bottom > box.bottom) {
      list.scrollTop +=
        item.top - top - Math.max(0, (box.height - heading - item.height) / 2);
    }
  }

  function mobileView(journal) {
    document.body.classList.toggle("journal-open", journal);
    press($("view-map"), !journal);
    press($("view-journal"), journal);
    if (journal) reveal();
  }

  function applyLayout() {
    const view = mobile.matches ? "split" : desktopView;
    document.body.dataset.view = view;
    for (const button of document.querySelectorAll("button[data-view]"))
      press(button, button.dataset.view === view);
    const host = view === "journal" ? $("journal-detail") : stage;
    if (card.parentElement !== host) host.append(card);
    mobileView(mobile.matches && desktopView === "journal");
    if ($("map").clientWidth) map?.map.invalidateSize();
    reveal();
  }
  function setView(view) {
    desktopView = view;
    applyLayout();
  }
  for (const button of document.querySelectorAll("button[data-view]"))
    button.onclick = () => setView(button.dataset.view);
  mobile.addEventListener("change", applyLayout);
  $("view-map").onclick = () => mobileView(false);
  $("view-journal").onclick = () => mobileView(true);
  new ResizeObserver(() => reveal()).observe(list);
  if (map)
    new ResizeObserver(() => {
      if ($("map").clientWidth) map.map.invalidateSize();
    }).observe($("map"));

  // Keep map movement in the current entry. Trips, moments and the viewer
  // are separate navigation steps. Search text stays private to this tab.
  function save(push = false) {
    const url = new URL(location.href);
    const params = url.searchParams;
    params.set("r", region);
    if (map) params.set("b", map.basemap);
    if (phase === "ready" && map) {
      const center = map.map.getCenter().wrap();
      params.set("lat", center.lat.toFixed(5));
      params.set("lng", center.lng.toFixed(5));
      params.set("z", Number(map.map.getZoom().toFixed(2)));
    } else if (phase !== "ready") {
      for (const key of ["lat", "lng", "z"]) params.delete(key);
    }
    if (selected) params.set("m", selected.id);
    else params.delete("m");
    const state = { query: search.value, photo: viewer.open };
    if (push) history.pushState(state, "", url);
    else if (
      url.href !== location.href ||
      state.query !== history.state?.query ||
      state.photo !== history.state?.photo
    )
      history.replaceState(state, "", url);
  }

  function setBasemap(key) {
    const buttons = [...document.querySelectorAll("button[data-basemap]")];
    if (!buttons.some((button) => button.dataset.basemap === key))
      key = "streets";
    if (!map || (key !== map.basemap && !map.changeBasemap(key))) return;
    for (const button of buttons) press(button, button.dataset.basemap === key);
  }
  function restoreCamera(params) {
    if (!map || !params) return false;
    const [lat, lng, z] = ["lat", "lng", "z"].map((key) =>
      params.get(key)?.trim() ? Number(params.get(key)) : NaN,
    );
    if (!(
      lat >= -85.05113 &&
      lat <= 85.05113 &&
      lng >= -180 &&
      lng <= 180 &&
      z >= 1 &&
      z <= 19
    ))
      return false;
    map.setView([lat, lng], z);
    return true;
  }
  map?.map.on("moveend", () => {
    if (phase === "ready") save();
  });
  for (const button of document.querySelectorAll("button[data-basemap]"))
    button.onclick = () => {
      setBasemap(button.dataset.basemap);
      save();
    };
  $("zoom-in").onclick = () => map.map.zoomIn();
  $("zoom-out").onclick = () => map.map.zoomOut();
  $("fit-trip").onclick = $("map-fit").onclick = () => {
    dismiss();
    if (document.body.dataset.view === "journal") setView("map");
    mobileView(false);
    map.fit();
    save();
  };

  function filterPoints(query) {
    if (!query) return points;
    const number = query.match(/^(?:moment\s*#?|#)\s*(\d+)$/);
    if (number) return points.filter((p) => p.index + 1 === Number(number[1]));
    const date = query.match(
      /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:,?\s+(\d{4}))?$/,
    );
    if (date) {
      const [, month, day, year] = date;
      return points.filter(
        (p) =>
          p.date.toLowerCase().startsWith(month + " " + Number(day) + ",") &&
          (!year || p.date.endsWith(year)),
      );
    }
    return points.filter((p) =>
      (p.comment + " " + p.date + " " + p.time + " " + p.timestamp.slice(0, 10))
        .toLowerCase()
        .includes(query),
    );
  }
  function updateNavigation() {
    if (!selected) return;
    const index = results.indexOf(selected);
    $("moment-prev").disabled = index <= 0;
    $("moment-next").disabled = index < 0 || index === results.length - 1;
    $("moment-position").textContent = search.value.trim()
      ? "Match " +
        (index + 1) +
        " / " +
        results.length +
        " · #" +
        (selected.index + 1)
      : String(selected.index + 1).padStart(2, "0") +
        " / " +
        points.length +
        " moments";
  }
  function setCurrent(row) {
    const previous = list.querySelector(".active");
    if (previous) {
      previous.classList.remove("active");
      previous.setAttribute("aria-current", "false");
    }
    if (row) {
      row.classList.add("active");
      row.setAttribute("aria-current", "true");
      tabStop(row);
      reveal(row);
    }
  }
  function tabStop(row) {
    const previous = list.querySelector('button[tabindex="0"]');
    if (previous) previous.tabIndex = -1;
    row.tabIndex = 0;
  }
  function renderTimeline() {
    const query = search.value.trim().toLowerCase();
    results = filterPoints(query);
    if (selected && !results.includes(selected)) dismiss();
    $("timeline-count").textContent =
      results.length +
      (query
        ? results.length === 1
          ? " match"
          : " matches"
        : results.length === 1
          ? " moment"
          : " moments");
    photos.clearThumbnails();
    const fragment = document.createDocumentFragment();
    let day;
    for (const point of results) {
      if (day !== point.date) {
        day = point.date;
        const label = document.createElement("div");
        label.className = "day-heading";
        label.textContent = day.toUpperCase();
        fragment.append(label);
      }
      const row = document.createElement("button");
      row.type = "button";
      row.className = "timeline-item";
      row.dataset.id = point.id;
      row.tabIndex = point === (selected || results[0]) ? 0 : -1;
      row.setAttribute("aria-current", point === selected);
      row.classList.toggle("active", point === selected);
      row.innerHTML =
        '<span class="timeline-dot"></span><span class="timeline-body"><span class="timeline-comment"></span><span class="timeline-time"></span></span><img class="timeline-thumb" loading="lazy" alt="">';
      row.querySelector(".timeline-dot").textContent = point.index + 1;
      row.querySelector(".timeline-comment").textContent = point.comment;
      row.querySelector(".timeline-time").textContent =
        point.time + " · Moment " + String(point.index + 1).padStart(2, "0");
      photos.thumbnail(row.querySelector("img"), point);
      fragment.append(row);
    }
    if (!results.length) {
      const message = document.createElement("p");
      message.className = "empty-state";
      message.textContent =
        "No moments found. Try another note, date, time or number.";
      fragment.append(message);
    }
    list.replaceChildren(fragment);
    list.scrollTop = 0;
    updateNavigation();
    if (!query) reveal();
  }
  search.oninput = () => {
    renderTimeline();
    save();
  };
  list.onclick = (event) => {
    const row = event.target.closest("button[data-id]");
    if (row) selectPoint(row.dataset.id, row);
  };
  list.onkeydown = (event) => {
    const row = event.target.closest("button[data-id]");
    if (!row || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
      return;
    event.preventDefault();
    const rows = [...list.querySelectorAll("button")];
    const target = {
      Home: rows[0],
      End: rows.at(-1),
      ArrowDown: rows[rows.indexOf(row) + 1],
      ArrowUp: rows[rows.indexOf(row) - 1],
    }[event.key];
    if (!target) return;
    tabStop(target);
    target.focus({ preventScroll: true });
    reveal(target);
  };

  function showPoint(point, move) {
    if (!results.includes(point)) {
      search.value = "";
      renderTimeline();
    }
    selected = point;
    card.hidden = false;
    $("moment-date").textContent = point.date + " · " + point.time;
    $("moment-comment").textContent = point.comment;
    $("moment-comment").scrollTop = 0;
    $("journal-detail").scrollTop = 0;
    updateNavigation();
    photos.select(point);
    setCurrent(list.querySelector('[data-id="' + point.id + '"]'));
    if (mobile.matches) mobileView(false);
    map?.focus(point.id, move);
  }
  function selectPoint(id, source) {
    const point = points.find((p) => p.id === id);
    if (!point) return;
    if (!selected) save(true);
    returnTarget = source;
    showPoint(point, true);
    save();
    card.focus({ preventScroll: true });
  }
  function dismiss() {
    selected = null;
    card.hidden = true;
    photos.reset();
    map?.focus(null, false);
    setCurrent(null);
  }
  function closeMoment() {
    const row = list.querySelector(".active");
    const source = returnTarget?.isConnected ? returnTarget : row;
    dismiss();
    save();
    if (mobile.matches && source?.closest(".journal")) mobileView(true);
    const target = source?.getClientRects().length
      ? source
      : row?.getClientRects().length
        ? row
        : $("map");
    target.focus({ preventScroll: true });
    if (list.contains(target)) {
      tabStop(target);
      reveal(target);
    }
  }
  $("moment-close").onclick = closeMoment;
  function step(direction) {
    const point = results[results.indexOf(selected) + direction];
    if (point) {
      showPoint(point, true);
      save();
      if (document.activeElement === document.body)
        card.focus({ preventScroll: true });
    }
  }
  $("moment-prev").onclick = () => step(-1);
  $("moment-next").onclick = () => step(1);

  $("moment-photo").onclick = () => {
    if (photos.open()) save(true);
  };
  function closeViewer() {
    viewer.close();
    $("moment-photo").focus({ preventScroll: true });
    if (history.state?.photo) history.back();
  }
  $("photo-close").onclick = closeViewer;
  viewer.oncancel = (event) => {
    event.preventDefault();
    closeViewer();
  };
  viewer.onclick = (event) => {
    if (event.target === viewer) closeViewer();
  };
  document.addEventListener("keydown", (event) => {
    if (
      viewer.open ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    if (
      event.key === "/" &&
      !search.disabled &&
      !event.target.matches("input,textarea,select")
    ) {
      event.preventDefault();
      if (mobile.matches) mobileView(true);
      else if (desktopView === "map") setView("journal");
      search.focus();
    } else if (event.key === "Escape") {
      if (event.target === search && search.value) {
        event.preventDefault();
        search.value = "";
        search.oninput();
      } else if (selected) closeMoment();
      else if (!mobile.matches && desktopView !== "split") {
        setView("split");
        document.querySelector('button[data-view="split"]').focus();
      }
    }
  });

  async function fetchTrip(key) {
    if (cache.has(key)) return cache.get(key);
    const response = await fetch("data/" + key + ".json", {
      cache: "no-cache",
    });
    if (!response.ok) throw new Error("Trip unavailable");
    const data = await response.json();
    const trip = data.features
      .flatMap((feature, index) => {
        const [lng, lat] = feature?.geometry?.coordinates || [];
        const timestamp = feature?.properties?.timestamp;
        if (
          !Number.isFinite(lat) ||
          Math.abs(lat) > 90 ||
          !Number.isFinite(lng) ||
          Math.abs(lng) > 180 ||
          !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d PST$/.test(timestamp) ||
          !Number.isFinite(Date.parse(timestamp.slice(0, 10)))
        )
          return [];
        return [
          {
            id: key + "-" + index,
            lat,
            lng,
            timestamp,
            comment: feature.properties.comment || "A moment along the way",
            date: dateFormat.format(new Date(timestamp.slice(0, 10))),
            time: timestamp.slice(11, 16) + " " + timestamp.slice(20),
            properties: feature.properties,
          },
        ];
      })
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map((point, index) => ({ ...point, index }));
    if (!trip.length) throw new Error("No moments");
    cache.set(key, trip);
    return trip;
  }
  function setPhase(next) {
    phase = next;
    stage.dataset.tripState = next;
    $("map").inert = next !== "ready" || !map;
    search.disabled = next !== "ready";
    $("fit-trip").disabled = $("map-fit").disabled = !map || search.disabled;
    $("journal-error").hidden = next !== "error";
    $("status").hidden = next === "loading" || (!!map && next !== "error");
    if (!$("status").hidden) {
      const failed = next === "error";
      const retry = document.createElement("button");
      retry.id = failed ? "retry" : "retry-map";
      retry.textContent = failed ? "Try again" : "Retry map";
      retry.onclick = failed ? () => loadTrip(region) : () => location.reload();
      $("status").replaceChildren(
        failed
          ? "Couldn’t load this journey."
          : "Map unavailable. The trip journal is still available.",
        retry,
      );
    }
    if (next !== "ready") {
      $("timeline-count").textContent =
        next === "error" ? "Unavailable" : "Loading…";
      $("trip-dates").textContent =
        next === "error" ? "JOURNEY UNAVAILABLE" : "LOADING JOURNEY";
      list.innerHTML =
        next === "error" ? "" : '<p class="empty-state">Loading moments…</p>';
      $("stat-stops").textContent = $("stat-days").textContent = "—";
    }
  }
  async function loadTrip(key, params, push = false) {
    const version = ++loadVersion;
    region = key;
    setPhase("loading");
    points = results = [];
    returnTarget = null;
    photos.stopHero();
    photos.clearThumbnails();
    dismiss();
    map?.clear();
    search.value = "";
    if (!params) save(push);
    const trip = trips[key];
    $("trip-title").textContent = trip.title;
    $("map-region").value = key;
    $("trip-description").textContent = trip.description;
    $("trip-number").textContent = trip.number;
    for (const button of document.querySelectorAll("button[data-region]"))
      press(button, button.dataset.region === key);
    let loaded;
    try {
      loaded = await fetchTrip(key);
    } catch {
      if (version !== loadVersion) return;
      setPhase("error");
      save();
      return;
    }
    if (version !== loadVersion) return;
    points = loaded;
    const first = points[0],
      last = points.at(-1);
    $("trip-dates").textContent = (
      first.date +
      " — " +
      last.date
    ).toUpperCase();
    $("stat-stops").textContent = points.length;
    $("stat-days").textContent =
      (Date.parse(last.timestamp.slice(0, 10)) -
        Date.parse(first.timestamp.slice(0, 10))) /
        86400000 +
      1;
    const cover =
      points.find((p) =>
        p.comment.toLowerCase().includes(trip.cover.toLowerCase()),
      ) || points[Math.floor(points.length / 2)];
    photos.startHero(cover, points, (id) => selectPoint(id, $("cover-open")));
    if (params) setBasemap(params.get("b"));
    map?.show(points, (id) => selectPoint(id, $("map")));
    if (params) search.value = history.state?.query || "";
    renderTimeline();
    const saved = restoreCamera(params);
    const moment = points.find((p) => p.id === params?.get("m"));
    const reopen = moment && history.state?.photo;
    if (moment) {
      showPoint(moment, !saved);
      returnTarget = list.querySelector(".active");
    }
    setPhase("ready");
    save();
    if (reopen) photos.restore(save);
  }
  function switchTrip(key) {
    if (key !== region || phase === "error")
      loadTrip(key, null, key !== region);
  }
  for (const button of document.querySelectorAll("button[data-region]"))
    button.onclick = () => switchTrip(button.dataset.region);
  $("map-region").onchange = (event) => switchTrip(event.target.value);
  $("journal-retry").onclick = () => loadTrip(region);

  function restoreVisit() {
    const params = new URLSearchParams(location.search);
    const key = params.get("r") === "mexico" ? "mexico" : "sea";
    if (key === region && selected && params.get("m") === selected.id) {
      if (history.state?.photo) photos.restore(save);
      else {
        if (viewer.open) viewer.close();
        $("moment-photo").focus({ preventScroll: true });
      }
      return;
    }
    if (viewer.open) viewer.close();
    loadTrip(key, params);
  }
  window.addEventListener("popstate", restoreVisit);
  if (!map) {
    for (const button of document.querySelectorAll(
      ".map-tools button,.map-styles button",
    ))
      button.disabled = true;
    $("map").tabIndex = -1;
    document.querySelector(".route-legend").hidden = true;
  }
  applyLayout();
  restoreVisit();
})();
