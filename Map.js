/* Map rendering is kept separate from journal navigation and selection. */
window.TravelMap = (() => {
  if (!window.L?.markerClusterGroup) return null;

  const map = L.map("map", {
    zoomControl: false,
    minZoom: 1,
    maxZoom: 19,
    zoomSnap: 0.1,
    maxBoundsViscosity: 1,
    // Keep marker expansion synchronous when navigating quickly through memories.
    zoomAnimation: false,
  }).setView([15, 102], 5);
  const attribution =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
  // Overzoom imagery where needed. Marker clustering uses a common zoom range
  // so switching styles never collapses an expanded group of nearby memories.
  const layers = {
    streets: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution,
      maxZoom: 19,
    }),
    darkCanvas: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution,
      maxZoom: 19,
    }),
    aerial: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxZoom: 19, maxNativeZoom: 18 },
    ),
    terrain: L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap (CC-BY-SA)",
      maxZoom: 19,
      maxNativeZoom: 17,
    }),
  };
  let basemap = "streets",
    cluster,
    route,
    points = [],
    selected,
    west = 0;
  const markers = new Map();
  const arrows = L.layerGroup().addTo(map);
  const container = map.getContainer();
  const notice = document.createElement("div");
  notice.className = "tile-error";
  notice.hidden = true;
  notice.setAttribute("role", "status");
  notice.innerHTML =
    '<span></span><button type="button">Retry</button><button type="button" aria-label="Dismiss map warning">×</button>';
  container.after(notice);
  notice.querySelector("button").onclick = () => {
    notice.hidden = true;
    layers[basemap].redraw();
  };
  notice.lastChild.onclick = () => {
    notice.hidden = true;
  };
  for (const [key, layer] of Object.entries(layers)) {
    let failed = false;
    layer.on("loading", () => {
      failed = false;
    });
    layer.on("tileerror", () => {
      failed = true;
    });
    layer.on("load", () => {
      if (basemap !== key) return;
      const name = document
        .querySelector('button[data-basemap="' + key + '"]')
        .textContent.trim();
      notice.querySelector("span").textContent = name + " tiles unavailable.";
      notice.hidden = !failed;
    });
  }
  function changeBasemap(key) {
    if (!Object.hasOwn(layers, key)) return false;
    if (key === basemap) return true;
    map.removeLayer(layers[basemap]);
    basemap = key;
    notice.hidden = true;
    container.dataset.basemap = key;
    layers[key].addTo(map);
    return true;
  }
  layers[basemap].addTo(map);

  // Use one continuous world per trip. On the Pacific map, Seattle lies
  // east of Korea. Shared links still use standard -180..180 longitudes.
  function coordinates({ lat, lng }) {
    return [lat, L.Util.wrapNum(lng, [west, west + 360])];
  }
  let framed, regional;
  const routeButton = document.getElementById("map-fit");
  function setFrame(subset) {
    framed = subset;
    const full = framed === points && regional?.length < points.length;
    routeButton.title = full ? "Return to destination" : "Show entire trip";
    routeButton.setAttribute("aria-label", routeButton.title);
    routeButton.querySelector("span").textContent = full
      ? "Destination"
      : "Full route";
    routeButton
      .querySelector("use")
      .setAttribute("href", "assets/icons.svg#" + (full ? "map-pin" : "route"));
  }
  function setView([lat, lng], zoom) {
    setFrame(null);
    map.setView(coordinates({ lat, lng }), zoom, { animate: false });
  }
  function updateZoomControls() {
    document.getElementById("zoom-out").disabled =
      map.getZoom() <= map.getMinZoom() + 1e-6;
    document.getElementById("zoom-in").disabled =
      map.getZoom() >= map.getMaxZoom();
  }
  function setMinimumZoom() {
    const { x, y } = map.getSize();
    // Fractional limits let tall phone screens fit the Pacific crossing.
    const minimum = Math.ceil(Math.log2(Math.max(x, y) / 256) * 10) / 10;
    map.setMinZoom(Math.max(1, minimum));
    updateZoomControls();
  }
  // Refit automatic overviews on rotation. User-positioned maps keep their camera.
  map.on("dragstart zoomstart", () => {
    setFrame(null);
  });
  map.on("zoomend", updateZoomControls);
  map.on("resize", () => {
    const current = framed;
    setMinimumZoom();
    if (current && !selected && container.clientHeight) frame(current);
    const marker = markers.get(selected);
    if (marker?.getElement()) reveal(marker);
  });

  // Clip projected segments to the viewport before placing direction indicators.
  function clipSegment(a, b, width, height) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    let lo = 0,
      hi = 1;
    for (const [p, q] of [
      [-dx, a.x],
      [dx, width - a.x],
      [-dy, a.y],
      [dy, height - a.y],
    ]) {
      if (p === 0) {
        if (q < 0) return null;
        continue;
      }
      const t = q / p;
      if (p < 0) lo = Math.max(lo, t);
      else hi = Math.min(hi, t);
      if (lo > hi) return null;
    }
    return [
      L.point(a.x + lo * dx, a.y + lo * dy),
      L.point(a.x + hi * dx, a.y + hi * dy),
    ];
  }
  function renderArrows() {
    arrows.clearLayers();
    const size = map.getSize(),
      occupied = [];
    const projected = points.map((point) =>
      map.latLngToContainerPoint(coordinates(point)),
    );
    for (let i = 1; i < points.length; i++) {
      const a = projected[i - 1],
        b = projected[i];
      const segment = clipSegment(a, b, size.x, size.y);
      if (!segment || segment[0].distanceTo(segment[1]) < 28) continue;
      // Stagger arrows on parallel outbound and return legs.
      const delta = segment[1].subtract(segment[0]);
      const position = [0.5, 0.67, 0.33, 0.8, 0.2]
        .map((t) => segment[0].add(delta.multiplyBy(t)))
        .find((p) => occupied.every((other) => p.distanceTo(other) >= 44));
      if (!position) continue;
      occupied.push(position);
      const span = document.createElement("span");
      span.setAttribute("aria-hidden", "true");
      span.textContent = "➤";
      span.dataset.from = points[i - 1].id;
      span.dataset.to = points[i].id;
      span.style.transform =
        "rotate(" + (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + "deg)";
      L.marker(map.containerPointToLatLng(position), {
        interactive: false,
        keyboard: false,
        zIndexOffset: -1000,
        icon: L.divIcon({
          className: "route-direction",
          iconSize: [18, 18],
          html: span,
        }),
      }).addTo(arrows);
    }
  }
  map.on("moveend", renderArrows);

  function frame(subset) {
    const bounds = L.latLngBounds(subset.map(coordinates));
    // Journal focus can hide the map completely when switching trips.
    const width = container.clientWidth || 900;
    const height = container.clientHeight || 680;
    const northEast = map.project(bounds.getNorthEast(), 0);
    const southWest = map.project(bounds.getSouthWest(), 0);
    const span = northEast.subtract(southWest);
    const inset = width < 520 || height < 350 ? 68 : 45;
    const scale = Math.min(
      (width - 64) / span.x,
      (height - inset - 35) / -span.y,
    );
    // Leaflet clusters on integer zoom levels. Close to a half-step, its
    // next cluster grid can overlap. Keep the overview on the lower grid.
    let zoom = Math.floor(10 * Math.log2(Math.max(1, scale))) / 10;
    const fraction = zoom - Math.floor(zoom);
    if (fraction > 0.45 && fraction < 0.85) zoom = Math.floor(zoom) + 0.4;
    if (fraction > 0.85 && width > 550 && height > 395) zoom = Math.round(zoom);
    zoom = Math.min(13, Math.max(map.getMinZoom(), zoom));
    const center = northEast.add(southWest).divideBy(2);
    center.y -= (inset - 35) / 2 ** (zoom + 1);
    map.setView(map.unproject(center, 0), zoom, { animate: false });
    setFrame(subset);
  }
  function fit(toggle = false) {
    if (points.length)
      frame(toggle && framed === points && regional.length ? regional : points);
  }
  function clear() {
    if (cluster) map.removeLayer(cluster);
    if (route) map.removeLayer(route);
    setFrame(null);
    regional = [];
    markers.clear();
    arrows.clearLayers();
    points = [];
    selected = null;
  }

  // Leaflet recreates icons when groups split, merge or change state.
  const NamedIcon = L.DivIcon.extend({
    createIcon(old) {
      const icon = L.DivIcon.prototype.createIcon.call(this, old);
      icon.setAttribute("aria-label", this.options.label);
      if (this.options.id) icon.dataset.moment = this.options.id;
      return icon;
    },
  });
  function clusterIcon(group) {
    const { lat, lng } = group.getLatLng().wrap();
    const count = group.getChildCount();
    const active =
      selected && group.getAllChildMarkers().includes(markers.get(selected));
    return new NamedIcon({
      html: "<div>" + count + "</div>",
      label:
        "Zoom to " +
        count +
        " moments near " +
        lat.toFixed(4) +
        "°, " +
        lng.toFixed(4) +
        "°" +
        (active ? ", including selected moment" : ""),
      className: "marker-cluster" + (active ? " has-selection" : ""),
      iconSize: [42, 42],
    });
  }
  // Leaflet handles Enter on clusters. Add Space for both kinds of button
  // and Enter for individual memories, without scrolling the page.
  container.addEventListener("keydown", (event) => {
    const dot = event.target.closest(".moment-dot");
    if (!dot && !event.target.closest(".marker-cluster")) return;
    if (event.key !== " " && !(dot && event.key === "Enter")) return;
    event.preventDefault();
    event.stopPropagation();
    event.target.click();
  });
  function positionTooltip({ tooltip }) {
    const tip = tooltip.getElement();
    const bounds = container.getBoundingClientRect();
    tip.style.translate = "";
    const box = tip.getBoundingClientRect();
    const x = Math.max(
      bounds.left + 6 - box.left,
      Math.min(0, bounds.right - 6 - box.right),
    );
    const y = box.top < bounds.top + 6 ? box.height + 30 : 0;
    tip.style.translate = x + "px " + y + "px";
  }
  function addMarker(point, onSelect) {
    const caption =
      (point.index === 0
        ? "Start · "
        : point.index === points.length - 1
          ? "Finish · "
          : "") + (point.comment || "A moment along the way");
    const tip = document.createElement("span");
    tip.textContent = caption;
    const marker = L.marker(coordinates(point), {
      icon: new NamedIcon({
        id: point.id,
        label: "Open moment " + (point.index + 1) + ": " + caption,
        className: "moment-dot",
        iconSize: [28, 28],
      }),
    });
    marker.bindTooltip(tip, { direction: "top", offset: [0, -10] });
    marker.on("tooltipopen", positionTooltip);
    marker.on("click", () => onSelect(point.id));
    marker.on("add", () =>
      marker
        .getElement()
        .classList.toggle("is-selected", selected === point.id),
    );
    markers.set(point.id, marker);
    cluster.addLayer(marker);
  }
  function show(nextPoints, onSelect) {
    clear();
    // Drop the previous world's bounds before crossing the date line.
    // Leaflet would otherwise animate a correction from the old center
    // that continues to pan after the new destination has been framed.
    map.setMaxBounds(null);
    map.stop();
    points = nextPoints;
    const pacific = points[0]?.id.startsWith("sea-");
    west = pacific ? 0 : -270;
    // Generate cluster grids down to the smallest supported phone zoom
    // before applying the current viewport's more restrictive minimum.
    map.setMinZoom(1);
    cluster = L.markerClusterGroup({
      animate: false,
      showCoverageOnHover: false,
      maxClusterRadius: 35,
      iconCreateFunction: clusterIcon,
    });
    points.forEach((point) => addMarker(point, onSelect));
    route = L.polyline(points.map(coordinates), {
      color: "#0067e1",
      weight: 2.6,
      opacity: 0.89,
      dashArray: "4 7",
      interactive: false,
    }).addTo(map);
    cluster.addTo(map);
    setMinimumZoom();
    regional = points.filter((p) =>
      pacific
        ? p.lng > 60 && p.lng < 150 && p.lat > -15 && p.lat < 50
        : p.lng > -120 && p.lng < -85 && p.lat > 14 && p.lat < 33,
    );
    frame(regional.length ? regional : points);
    map.setMaxBounds([
      [-85.051129, west],
      [85.051129, west + 360],
    ]);
    renderArrows();
  }
  function reveal(marker) {
    const card = document.querySelector(
      ".map-stage #moment-card:not([hidden])",
    );
    if (!card || !container.clientWidth) return;
    const { x, y } = map.latLngToContainerPoint(marker.getLatLng());
    const left = card.offsetLeft,
      top = card.offsetTop;
    const onScreen =
      x > 24 &&
      x < container.clientWidth - 24 &&
      y > 68 &&
      y < container.clientHeight - 24;
    if (onScreen && (x < left - 24 || y < top - 24)) return;
    const offset =
      left > top
        ? [x - left / 2, y - container.clientHeight / 2]
        : [x - container.clientWidth / 2, y - (top + 50) / 2];
    map.panBy(offset, { animate: false });
  }
  function focus(id, move = true) {
    markers.get(selected)?.getElement()?.classList.remove("is-selected");
    selected = id;
    cluster?.refreshClusters();
    const marker = markers.get(id);
    if (!marker) return;
    marker.getElement()?.classList.add("is-selected");
    if (move) {
      setFrame(null);
      cluster.unspiderfy();
      map.setView(marker.getLatLng(), Math.max(map.getZoom(), 9), {
        animate: false,
      });
      // Expand only after the zoom has settled. The plugin collapses its
      // spider on zoomend, including one opened mid-zoom by zoomToShowLayer.
      let group = cluster.getVisibleParent(marker);
      while (group && group !== marker) {
        const zoom = map.getZoom();
        if (zoom === map.getMaxZoom()) {
          group.spiderfy();
          break;
        }
        group.zoomToBounds({ animate: false });
        if (map.getZoom() <= zoom) break;
        group = cluster.getVisibleParent(marker);
      }
      reveal(marker);
    }
  }
  return {
    map,
    show,
    clear,
    focus,
    fit,
    setView,
    coordinates,
    changeBasemap,
    get basemap() {
      return basemap;
    },
  };
})();
