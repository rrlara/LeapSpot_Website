// El río del Carrizo has a zero-byte file in the archive with no alternate.
const missingTimestamp = "2013-12-23 11:34:47 PST";

// The journal and the image build use the same names from the original archive.
function originalPhotos(timestamp) {
  if (timestamp === missingTimestamp) return [];
  const names = [timestamp];
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d PST$/.test(timestamp)) {
    // Some camera files used the CST clock, two hours ahead of the recorded PST.
    const cst = new Date(timestamp.slice(0, 19).replace(" ", "T") + "Z");
    cst.setUTCHours(cst.getUTCHours() + 2);
    const localName = cst.toISOString().slice(0, 19).replace("T", " ") + " CST";
    // Try the actual camera clock first, keeping the alternative as a fallback.
    if (
      timestamp >= "2013-12-22" &&
      timestamp < "2013-12-30 16:00" &&
      timestamp !== "2013-12-30 13:21:18 PST"
    )
      names.unshift(localName);
    else names.push(localName);
  }
  const base = "https://s3-us-west-2.amazonaws.com/travels2013/";
  return names.flatMap((name) =>
    [".jpg", ".JPG", ""].map((ext) => base + encodeURI(name) + ext),
  );
}

// Each entry pairs an original GeoJSON feature with its vertical focal point.
// scripts/covers.cjs uses the same framing to produce the wide WebP files.
const covers = {
  sea: [
    [75, 38, "Angkor Wat, Cambodia"],
    [83, 18, "Angkor Thom, Cambodia"],
    [118, 48, "Chiang Mai, Thailand"],
    [60, 43, "Siem Reap, Cambodia"],
    [5, 22, "Seoul, South Korea"],
    [19, 61, "Koh Chang, Thailand"],
  ],
  mexico: [
    [112, 42, "Colima, Mexico"],
    [4, 35, "Lake Cajititlán, Mexico"],
    [40, 20, "San Juan de los Lagos, Mexico"],
    [12, 45, "Lake Cajititlán, Mexico"],
    [65, 28, "Lake Chapala, Mexico"],
    [9, 38, "Cajititlán, Mexico"],
  ],
};

if (typeof module !== "undefined") {
  module.exports = originalPhotos;
  module.exports.covers = covers;
} else
  window.Photos = (() => {
    "use strict";
    const $ = (id) => document.getElementById(id);
    const preview = (point) => "photos/preview/" + point.id + ".webp";
    const thumb = (point) => "photos/thumb/" + point.id + ".webp";
    const hasPhoto = (point) => point.timestamp !== missingTimestamp;

    // Load offscreen and only swap the actual, successfully loaded image into
    // the page. A slow response from a previous selection can never replace it.
    function load(sources, done) {
      const image = new Image();
      let index = 0;
      const timeout = setTimeout(() => finish(null), 15000);
      function cancel() {
        clearTimeout(timeout);
        image.onload = image.onerror = null;
      }
      function finish(result) {
        cancel();
        done(result);
      }
      image.onload = () => finish(image);
      image.onerror = () => {
        if (++index < sources.length && navigator.onLine)
          image.src = sources[index];
        else finish(null);
      };
      image.src = sources[0];
      return cancel;
    }

    function replaceImage(id, image, alt = "") {
      image.id = id;
      image.alt = alt;
      $(id).replaceWith(image);
    }

    // Native lazy loading can fetch dozens of rows inside a nested scroller.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting || !target.isConnected) continue;
          observer.unobserve(target);
          target.src = target.dataset.thumb;
        }
      },
      { root: $("timeline-list"), rootMargin: "100px 0px" },
    );

    function thumbnail(image, point) {
      if (!hasPhoto(point)) {
        image.hidden = true;
        return;
      }
      image.onerror = () => {
        image.hidden = true;
      };
      image.dataset.thumb = thumb(point);
      observer.observe(image);
    }

    const viewer = $("photo-viewer");
    const button = $("moment-photo");
    const label = button.querySelector("span");
    const retry = document.createElement("button");
    retry.className = "moment-photo";
    retry.id = "photo-retry";
    retry.hidden = true;
    retry.textContent = "Photo unavailable. Retry";
    button.after(retry);
    let selected, cancelPreview, cancelFull, pendingRestore;
    retry.onclick = () => select(selected);

    function photoState(text, enabled = false) {
      button.disabled = !enabled;
      button.setAttribute(
        "aria-label",
        enabled ? "View full size photo" : text,
      );
      label.textContent = text;
    }

    function reset() {
      cancelPreview?.();
      cancelFull?.();
      pendingRestore = null;
      selected = null;
      retry.hidden = true;
      button.hidden = false;
      $("moment-image").hidden = true;
      $("moment-image").removeAttribute("src");
      photoState("Loading photo…");
    }

    function select(point) {
      const retrying = document.activeElement === retry;
      reset();
      selected = point;
      if (!hasPhoto(point)) {
        photoState("Photo unavailable");
        return;
      }
      cancelPreview = load([preview(point), thumb(point)], (image) => {
        if (image) {
          replaceImage(
            "moment-image",
            image,
            point.comment || "Travel photograph",
          );
          photoState("View photo", true);
          if (pendingRestore) restore(pendingRestore);
        } else {
          button.hidden = true;
          retry.hidden = false;
        }
        if (retrying && document.activeElement === document.body)
          (image ? button : retry).focus();
      });
    }

    function restore(save) {
      if (!selected || !hasPhoto(selected) || !retry.hidden) return;
      if (button.disabled) {
        pendingRestore = save;
        return;
      }
      pendingRestore = null;
      if (open()) save();
    }

    function open() {
      if (!selected || button.disabled || viewer.open) return false;
      cancelFull?.();
      const caption = $("moment-comment").textContent;
      $("photo-caption").textContent = caption;
      // The loaded preview remains visible while the original downloads.
      replaceImage("full-photo", $("moment-image").cloneNode(), caption);
      viewer.showModal();
      $("photo-close").focus();
      const status = document.createElement("span");
      status.id = "photo-status";
      status.setAttribute("role", "status");
      $("photo-caption").append(status);
      const sources = originalPhotos(selected.timestamp);
      function requestFull() {
        status.textContent = "Loading full size…";
        cancelFull = load(sources, (image) => {
          if (!viewer.open) return;
          if (image) {
            replaceImage("full-photo", image, caption);
            status.remove();
          } else {
            status.textContent = "Full size unavailable. Showing preview. ";
            const retryFull = document.createElement("button");
            retryFull.textContent = "Retry";
            retryFull.onclick = () => {
              $("photo-close").focus();
              requestFull();
            };
            status.append(retryFull);
          }
        });
      }
      requestFull();
      return true;
    }
    viewer.addEventListener("close", () => {
      if (!viewer.open) {
        cancelFull?.();
        $("full-photo").removeAttribute("src");
      }
    });

    const cover = document.querySelector(".trip-cover");
    const dots = $("cover-dots");
    const locationLabel = $("cover-location");
    const pause = $("cover-pause");
    const coverOpen = $("cover-open");
    let swipe;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let paused = motion.matches;
    let deck = [],
      index = 0,
      timer,
      cancelSlide;

    function updatePause() {
      pause.title = paused ? "Play cover slideshow" : "Pause cover slideshow";
      pause.setAttribute("aria-label", pause.title);
      pause.setAttribute("aria-pressed", String(paused));
    }

    function stopHero() {
      clearTimeout(timer);
      swipe = null;
      cancelSlide?.();
      deck = [];
      dots.replaceChildren();
      locationLabel.textContent = "";
      delete cover.dataset.moment;
      for (const id of [
        "cover-open",
        "cover-prev",
        "cover-next",
        "cover-pause",
      ])
        $(id).disabled = true;
      for (const image of cover.querySelectorAll("img")) {
        image.classList.remove("is-current");
        image.hidden = true;
      }
      $("cover-open").onclick = null;
      $("cover-open").setAttribute("aria-label", "Explore this cover moment");
    }

    function schedule() {
      clearTimeout(timer);
      if (paused || deck.length < 2) return;
      timer = setTimeout(() => {
        // Explicit Play must work even while its button keeps keyboard focus.
        if (
          document.hidden ||
          document.querySelector("dialog[open]") ||
          !cover.getClientRects().length ||
          (matchMedia("(hover: hover)").matches &&
            cover.matches(":hover") &&
            !pause.matches(":hover")) ||
          (cover.matches(":focus-within") && document.activeElement !== pause)
        )
          schedule();
        else showHero(index + 1);
      }, 5000);
    }

    function showHero(next, direction = 1, skipped = 0) {
      clearTimeout(timer);
      cancelSlide?.();
      index = (next + deck.length) % deck.length;
      const { point, position, place, picker } = deck[index];
      const sources = [preview(point), thumb(point)];
      if (position) sources.unshift("assets/covers/" + point.id + ".webp");
      cancelSlide = load(sources, (image) => {
        if (!image) {
          if (skipped + 1 < Math.min(3, deck.length))
            showHero(index + direction, direction, skipped + 1);
          else schedule();
          return;
        }
        const front = cover.querySelector("img.is-current");
        const back =
          front === $("cover-image") ? "cover-image-next" : "cover-image";
        image.style.objectPosition = "50% " + (position || 50) + "%";
        replaceImage(back, image);
        front?.classList.remove("is-current");
        image.classList.add("is-current");
        cover.dataset.moment = point.id;
        locationLabel.textContent = place;
        for (const slide of deck) {
          const active = slide.picker === picker;
          slide.picker.classList.toggle("active", active);
          slide.picker.setAttribute("aria-pressed", active);
        }
        $("cover-open").disabled = false;
        $("cover-open").setAttribute(
          "aria-label",
          "Explore moment " +
            (point.index + 1) +
            " · " +
            (point.comment || point.timestamp),
        );
        schedule();
      });
    }

    function startHero(points, selectPoint) {
      stopHero();
      const region = points[0]?.id.split("-")[0];
      for (const [feature, position, place] of covers[region] || []) {
        const point = points.find((p) => p.id === region + "-" + feature);
        if (point && hasPhoto(point)) deck.push({ point, position, place });
      }
      if (!deck.length) {
        const point = points.find(hasPhoto);
        if (point) deck.push({ point, place: point.comment });
      }
      if (!deck.length) return;
      deck.forEach((slide, i) => {
        const picker = document.createElement("button");
        picker.type = "button";
        picker.title = slide.place;
        picker.setAttribute(
          "aria-label",
          "Show cover photo " +
            (i + 1) +
            " of " +
            deck.length +
            " · " +
            slide.place,
        );
        picker.setAttribute("aria-pressed", false);
        picker.onclick = () => showHero(i);
        slide.picker = picker;
        dots.append(picker);
      });
      $("cover-open").onclick = () => selectPoint(cover.dataset.moment);
      for (const id of ["cover-prev", "cover-next", "cover-pause"])
        $(id).disabled = deck.length < 2;
      showHero(0);
    }

    $("cover-prev").onclick = () => showHero(index - 1, -1);
    $("cover-next").onclick = () => showHero(index + 1);
    coverOpen.addEventListener(
      "touchstart",
      (event) => {
        swipe = event.touches.length === 1 ? event.touches[0] : null;
      },
      { passive: true },
    );
    coverOpen.addEventListener("touchcancel", () => {
      swipe = null;
    });
    coverOpen.addEventListener(
      "touchend",
      (event) => {
        if (!swipe) return;
        const end = event.changedTouches[0];
        const dx = end.clientX - swipe.clientX;
        const dy = end.clientY - swipe.clientY;
        swipe = null;
        if (deck.length < 2 || Math.abs(dx) < Math.max(36, Math.abs(dy) * 1.5))
          return;
        // A swipe changes the image. Only a tap should open the moment.
        event.preventDefault();
        const direction = dx < 0 ? 1 : -1;
        showHero(index + direction, direction);
      },
      { passive: false },
    );
    coverOpen.onkeydown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      showHero(index + direction, direction);
    };
    pause.onclick = () => {
      paused = !paused;
      updatePause();
      schedule();
    };
    motion.addEventListener("change", () => {
      paused = motion.matches;
      updatePause();
      schedule();
    });
    updatePause();
    return {
      thumbnail,
      clearThumbnails: () => observer.disconnect(),
      select,
      reset,
      open,
      restore,
      startHero,
      stopHero,
    };
  })();
