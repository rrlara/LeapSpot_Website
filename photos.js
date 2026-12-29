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

if (typeof module !== "undefined") module.exports = originalPhotos;
else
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
    const pause = $("cover-pause");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let paused = motion.matches;
    let deck = [],
      index = 0,
      timer,
      cancelSlide;

    function updatePause() {
      pause.textContent = paused ? "▶" : "Ⅱ";
      pause.setAttribute(
        "aria-label",
        paused ? "Play cover slideshow" : "Pause cover slideshow",
      );
      pause.setAttribute("aria-pressed", String(paused));
    }

    function stopHero() {
      clearTimeout(timer);
      cancelSlide?.();
      deck = [];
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
          viewer.open ||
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
      const point = deck[index];
      cancelSlide = load([preview(point), thumb(point)], (image) => {
        if (!image) {
          if (skipped + 1 < Math.min(3, deck.length))
            showHero(index + direction, direction, skipped + 1);
          else schedule();
          return;
        }
        const front = cover.querySelector("img.is-current");
        const back =
          front === $("cover-image") ? "cover-image-next" : "cover-image";
        replaceImage(back, image);
        front?.classList.remove("is-current");
        image.classList.add("is-current");
        cover.dataset.moment = point.id;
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

    function startHero(first, points, selectPoint) {
      stopHero();
      const step = Math.max(1, Math.floor(points.length / 10));
      deck = [
        first,
        ...points.filter((point, i) => i % step === 0 && point.id !== first.id),
      ].filter(hasPhoto);
      if (!deck.length) return;
      $("cover-open").onclick = () => selectPoint(cover.dataset.moment);
      for (const id of ["cover-prev", "cover-next", "cover-pause"])
        $(id).disabled = deck.length < 2;
      showHero(0);
    }

    $("cover-prev").onclick = () => showHero(index - 1, -1);
    $("cover-next").onclick = () => showHero(index + 1);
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
