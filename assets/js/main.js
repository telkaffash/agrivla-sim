(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const DRIFT_SPEED = 22;
  const rows = [];

  document.querySelectorAll(".example-row").forEach((row) => {
    const track = row.querySelector(".example-track");
    const originals = [...track.children];
    const cloneOf = (card) => {
      const copy = card.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      copy.tabIndex = -1;
      copy.classList.add("clone");
      return copy;
    };
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const setWidth = originals.reduce((w, card) => w + card.getBoundingClientRect().width + gap, 0) || 1;
    const needed = Math.max(window.innerWidth, screen.width || 0) * 1.1;
    const repeats = Math.max(1, Math.ceil(needed / setWidth));
    for (let r = 1; r < repeats; r++) originals.forEach((card) => track.appendChild(cloneOf(card)));
    [...track.children].forEach((card) => track.appendChild(cloneOf(card)));

    const state = {
      track,
      direction: row.classList.contains("reverse") ? -1 : 1,
      loopWidth: setWidth * repeats,
      position: 0,
      velocity: 0,
      hover: false,
      drag: null,
      moved: 0,
      idleUntil: 0,
    };
    if (state.direction < 0) state.position = state.loopWidth / 2;
    rows.push(state);

    row.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") state.hover = true;
    });
    row.addEventListener("pointerleave", () => (state.hover = false));
    row.addEventListener("focusin", () => (state.hover = true));
    row.addEventListener("focusout", () => (state.hover = false));

    row.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      state.drag = { x: e.clientX, y: e.clientY, last: e.clientX, time: performance.now(), axis: null };
      state.moved = 0;
      state.velocity = 0;
    });

    window.addEventListener("pointermove", (e) => {
      const drag = state.drag;
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (drag.axis === "x") {
          row.classList.add("dragging");
          try {
            row.setPointerCapture(e.pointerId);
          } catch (error) {}
        }
      }
      if (drag.axis !== "x") return;
      const now = performance.now();
      const step = e.clientX - drag.last;
      state.position -= step;
      state.moved += Math.abs(step);
      state.velocity = (-step / Math.max(1, now - drag.time)) * 1000;
      drag.last = e.clientX;
      drag.time = now;
    });

    const endDrag = () => {
      if (!state.drag) return;
      if (state.drag.axis !== "x") state.velocity = 0;
      state.drag = null;
      state.idleUntil = performance.now() + 1200;
      row.classList.remove("dragging");
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    row.addEventListener(
      "click",
      (e) => {
        if (state.moved > 6) {
          e.preventDefault();
          e.stopPropagation();
        }
        state.moved = 0;
      },
      true,
    );

    row.addEventListener(
      "wheel",
      (e) => {
        const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
        if (!dx) return;
        e.preventDefault();
        state.position += dx;
        state.velocity = 0;
        state.idleUntil = performance.now() + 1200;
      },
      { passive: false },
    );
  });

  if (rows.length) {
    let previous = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      rows.forEach((state) => {
        if (!state.drag) {
          if (Math.abs(state.velocity) > 5) {
            state.position += state.velocity * dt;
            state.velocity *= Math.pow(0.04, dt);
          } else {
            state.velocity = 0;
          }
          if (!reduceMotion && !state.hover && now > state.idleUntil) {
            state.position += state.direction * DRIFT_SPEED * dt;
          }
        }
        state.position = ((state.position % state.loopWidth) + state.loopWidth) % state.loopWidth;
        state.track.style.transform = "translate3d(" + (-state.position).toFixed(2) + "px,0,0)";
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function markMissing(box) {
    if (!box || box.classList.contains("placeholder") || box.classList.contains("still")) return;
    const video = box.querySelector("video");
    const poster = video && video.getAttribute("poster");
    if (poster && box.closest(".example")) {
      box.classList.add("still");
      box.innerHTML = '<img src="' + poster + '" alt="">';
      return;
    }
    box.classList.add("placeholder");
    const preset = box.closest(".example");
    const condition = box.closest(".condition");
    let label = "";
    if (preset) label = preset.dataset.uses.split(" ").join(" + ");
    else if (condition) {
      const info = condition.querySelector("template.condition-info");
      const key = info && info.content.querySelector(".params code");
      label = key ? key.textContent : condition.dataset.kind;
    }
    box.innerHTML = label ? '<span class="placeholder-label">' + label + "</span>" : "";
  }

  document.querySelectorAll(".media video").forEach((video) => {
    const source = video.querySelector("source");
    if (!source) return;
    const fail = () => markMissing(video.closest(".media"));
    source.addEventListener("error", fail);
    setTimeout(() => {
      if (!video.currentSrc && video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) fail();
    }, 2000);
  });

  const loopObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.play().catch(() => {});
        else entry.target.pause();
      });
    },
    { threshold: 0.25 },
  );

  document.querySelectorAll(".media.loop video").forEach((video) => {
    if (reduceMotion) video.controls = true;
    else loopObserver.observe(video);
  });

  document.querySelectorAll(".hero-media").forEach((box) => {
    const video = box.querySelector("video");
    const notes = [...box.querySelectorAll(".hero-notes p")];
    let keys = [];
    let start = 0;
    let end = 0;

    function readConfig() {
      keys = box.dataset.focus
        .trim()
        .split(/\s+/)
        .map((entry) => {
          const [time, point] = entry.split(":");
          const [x, y] = point.split(",").map(Number);
          return { t: +time, x, y };
        });
      start = 0;
      end = video.duration ? video.duration - 0.02 : 0;
    }

    function focusAt(time) {
      if (time <= keys[0].t) return keys[0];
      for (let i = 1; i < keys.length; i++) {
        if (time <= keys[i].t) {
          const a = keys[i - 1];
          const b = keys[i];
          const f = (time - a.t) / (b.t - a.t || 1);
          return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        }
      }
      return keys[keys.length - 1];
    }

    function fit(focusX) {
      const boxWidth = box.clientWidth;
      const boxHeight = box.clientHeight;
      const videoWidth = video.videoWidth || 1280;
      const videoHeight = video.videoHeight || 720;
      const scale = Math.max(boxWidth / videoWidth, boxHeight / videoHeight);
      const width = videoWidth * scale;
      const height = videoHeight * scale;
      const position =
        width > boxWidth ? Math.min(1, Math.max(0, (boxWidth / 2 - focusX * width) / (boxWidth - width))) : 0.5;
      return { position, height, offsetY: (boxHeight - height) / 2 };
    }

    function scrollEnd() {
      const last = focusAt(end);
      const layout = fit(last.x);
      const top = box.getBoundingClientRect().top + window.scrollY;
      return Math.max(1, top + layout.offsetY + last.y * layout.height - window.innerHeight / 2);
    }

    function place(time) {
      video.style.objectPosition = (fit(focusAt(time).x).position * 100).toFixed(2) + "% 50%";
    }

    let target = 0;
    let shown = 0;
    let ready = false;
    let ticking = false;
    let endY = 1;

    function frame() {
      shown += (target - shown) * 0.1;
      if (Math.abs(target - shown) < 0.0005) shown = target;
      const time = start + shown * (end - start);
      if (ready && Math.abs(video.currentTime - time) > 0.01) video.currentTime = time;
      place(time);
      notes.forEach((p) => p.classList.toggle("on", shown >= +p.dataset.from && shown < +p.dataset.to));
      if (shown !== target) requestAnimationFrame(frame);
      else ticking = false;
    }

    function update() {
      target = Math.min(1, Math.max(0, window.scrollY / endY));
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(frame);
      }
    }

    function measure() {
      readConfig();
      endY = scrollEnd();
      update();
    }

    if (reduceMotion) {
      video.addEventListener("loadedmetadata", () => {
        readConfig();
        video.currentTime = start;
        place(start);
      });
      return;
    }

    video.addEventListener("loadedmetadata", () => {
      ready = true;
      measure();
    });
    if (video.readyState >= 1) ready = true;
    video
      .play()
      .then(() => video.pause())
      .catch(() => {});

    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", measure);
    readConfig();
    measure();
  });

  const scrollHint = document.querySelector(".scroll-hint");
  if (scrollHint) {
    const toggle = () => scrollHint.classList.toggle("gone", window.scrollY > 40);
    window.addEventListener("scroll", toggle, { passive: true });
    toggle();
  }

  const noticeTimers = new Map();
  document.querySelectorAll("[data-soon]").forEach((button) => {
    const notice = document.getElementById(button.dataset.target || "soon");
    if (!notice) return;
    button.addEventListener("click", () => {
      clearTimeout(noticeTimers.get(notice));
      const show = () => {
        notice.textContent = button.dataset.soon;
        notice.classList.add("on");
        noticeTimers.set(
          notice,
          setTimeout(() => notice.classList.remove("on"), 3500),
        );
      };
      if (notice.classList.contains("on") && notice.textContent !== button.dataset.soon) {
        notice.classList.remove("on");
        setTimeout(show, 180);
      } else {
        show();
      }
    });
  });

  const bibCopy = document.getElementById("copy");
  if (bibCopy) {
    bibCopy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(document.getElementById("bib").innerText);
        bibCopy.textContent = "Copied";
      } catch (error) {
        bibCopy.textContent = "Select and copy";
      }
      setTimeout(() => (bibCopy.textContent = "Copy"), 1800);
    });
  }

  document.querySelectorAll("[data-copy]").forEach((button) => {
    const notice = button.parentElement.querySelector(".soon");
    let timer;
    button.addEventListener("click", async () => {
      const code = document.getElementById(button.dataset.copy);
      let message = "Copied. Paste it into your config file.";
      try {
        await navigator.clipboard.writeText(code.textContent);
      } catch (error) {
        message = "Select the config above and copy it.";
      }
      if (notice) {
        notice.textContent = message;
        notice.classList.add("on");
        clearTimeout(timer);
        timer = setTimeout(() => notice.classList.remove("on"), 3000);
      }
    });
  });

  const conditionNames = { light: "Light", terrain: "Terrain", rain: "Rain", wind: "Wind" };
  const exampleInfo = document.getElementById("example-info");
  const exampleCards = [...document.querySelectorAll(".example")];

  function showExample(key) {
    const card = exampleCards.find((c) => c.dataset.example === key && !c.classList.contains("clone"));
    if (!exampleInfo || !card) return;
    exampleCards.forEach((c) => c.classList.toggle("on", c.dataset.example === key));
    const data = card.dataset;
    document.getElementById("info-title").textContent = data.title;
    document.getElementById("info-where").textContent = "Scene: " + data.scene + ". Robot: " + data.robot + ".";
    const uses = document.getElementById("info-uses");
    uses.innerHTML = "";
    data.uses.split(" ").forEach((name, i) => {
      if (i) uses.appendChild(document.createTextNode(" + "));
      const linked = name in conditionNames;
      const part = document.createElement(linked ? "button" : "span");
      part.className = "info-part";
      part.textContent = name;
      if (linked) {
        part.type = "button";
        part.title = "See " + conditionNames[name];
        part.addEventListener("click", () => {
          const target = document.getElementById("condition-" + name);
          if (!target) return;
          target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
          target.classList.remove("flash");
          void target.offsetWidth;
          target.classList.add("flash");
        });
      }
      uses.appendChild(part);
    });
    document.getElementById("info-config").textContent = "conditions:\n  preset: " + key;
    const firstOpen = exampleInfo.hidden;
    exampleInfo.hidden = false;
    exampleInfo.classList.remove("in");
    void exampleInfo.offsetWidth;
    exampleInfo.classList.add("in");
    if (firstOpen) exampleInfo.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  }

  exampleCards.forEach((card) => card.addEventListener("click", () => showExample(card.dataset.example)));

  const view = document.getElementById("condition-view");
  if (view && view.showModal) {
    const viewMedia = view.querySelector(".view-media");
    const viewTitle = document.getElementById("view-title");
    const viewDetails = view.querySelector(".view-details");
    let opener = null;

    const open = (condition) => {
      opener = condition;
      const source = condition.querySelector("video source");
      const placeholder = condition.querySelector(".media.placeholder");
      viewMedia.className = "view-media media" + (placeholder ? " placeholder" : "");
      viewMedia.style.setProperty("--tint", getComputedStyle(condition).getPropertyValue("--tint"));
      if (placeholder) {
        viewMedia.innerHTML = placeholder.innerHTML;
      } else {
        const poster = condition.querySelector("video").getAttribute("poster");
        viewMedia.innerHTML =
          "<video muted loop playsinline autoplay" +
          (poster ? ' poster="' + poster + '"' : "") +
          '><source src="' +
          source.getAttribute("src") +
          '" type="video/mp4"></video>';
        const video = viewMedia.querySelector("video");
        if (reduceMotion) {
          video.removeAttribute("autoplay");
          video.controls = true;
        } else {
          video.play().catch(() => {});
        }
      }
      viewTitle.textContent = condition.querySelector("h3").textContent;
      viewDetails.innerHTML = "";
      viewDetails.appendChild(condition.querySelector("template.condition-info").content.cloneNode(true));
      view.showModal();
    };

    view.addEventListener("close", () => {
      viewMedia.innerHTML = "";
      if (opener) opener.focus();
    });
    view.querySelector(".view-close").addEventListener("click", () => view.close());
    view.addEventListener("click", (e) => {
      if (e.target === view) view.close();
    });

    document.querySelectorAll(".condition").forEach((condition) => {
      condition.tabIndex = 0;
      condition.setAttribute("role", "button");
      condition.setAttribute(
        "aria-label",
        "Show " + condition.querySelector("h3").textContent + " with its parameters",
      );
      condition.addEventListener("click", () => open(condition));
      condition.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open(condition);
        }
      });
    });
  }

  const figure = document.getElementById("system");
  if (figure) {
    const configCode = figure.querySelector(".config-code");
    const parts = {
      scene: ".input-scene",
      robot: ".input-robot",
      config: ".input-config",
      core: ".system-core",
      output: ".system-output",
    };
    const steps = [...document.querySelectorAll(".steps li")];
    const stepParts = ["scene", "robot", "config", "output"];

    const highlight = (part) => {
      Object.keys(parts).forEach((name) => figure.classList.toggle("highlight-" + name, name === part));
      const index = stepParts.indexOf(part);
      steps.forEach((step, i) => {
        step.classList.toggle("on", index === i);
        step.classList.toggle("dim", index !== -1 && index !== i);
      });
    };

    const bindHighlight = (element, part) => {
      element.addEventListener("pointerenter", () => highlight(part));
      element.addEventListener("focus", () => highlight(part));
      element.addEventListener("pointerleave", () => highlight(null));
      element.addEventListener("blur", () => highlight(null));
    };

    Object.entries(parts).forEach(([part, selector]) => bindHighlight(figure.querySelector(selector), part));
    steps.forEach((step, i) => {
      step.tabIndex = 0;
      bindHighlight(step, stepParts[i]);
    });

    const sceneStack = figure.querySelector(".scene-stack");
    figure.querySelector(".input-scene").addEventListener("click", () => {
      sceneStack.insertBefore(sceneStack.lastElementChild, sceneStack.firstElementChild);
    });

    const configs = [
      [
        ["seed", " 41"],
        ["conditions", ""],
        ["  rain", ""],
        ["    rate_mm_h", " [10, 25]"],
        ["  terrain", ""],
        ["    amplitude_m", " [0, 1.6]"],
      ],
      [
        ["seed", " 41"],
        ["conditions", ""],
        ["  preset", " rainstorm"],
      ],
    ];
    let current = window.matchMedia("(max-width: 860px)").matches ? 1 : 0;
    let typing = null;

    const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const length = (lines) => lines.reduce((total, [key, value]) => total + key.length + 1 + value.length, 0);
    const render = (lines, upTo) => {
      let html = "";
      let count = 0;
      for (const [key, value] of lines) {
        if (count >= upTo) break;
        const line = key + ":" + value;
        const take = Math.min(line.length, upTo - count);
        const keyEnd = Math.min(take, key.length + 1);
        html +=
          '<span class="config-key">' + escape(line.slice(0, keyEnd)) + "</span>" + escape(line.slice(keyEnd, take));
        count += take;
        if (take === line.length) html += "\n";
        else break;
      }
      return html;
    };
    const showConfig = (lines, animate) => {
      clearInterval(typing);
      const total = length(lines);
      if (!animate || reduceMotion) {
        configCode.innerHTML = render(lines, total);
        return;
      }
      let shown = 0;
      typing = setInterval(() => {
        shown += 2;
        configCode.innerHTML = render(lines, shown) + (shown < total ? '<span class="typing-caret"></span>' : "");
        if (shown >= total) clearInterval(typing);
      }, 28);
    };

    showConfig(configs[current], false);
    figure.querySelector(".input-config").addEventListener("click", () => {
      current = 1 - current;
      showConfig(configs[current], true);
    });

    if (!reduceMotion && "IntersectionObserver" in window) {
      figure.classList.add("before-enter");
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer.disconnect();
          figure.classList.remove("before-enter");
          figure.classList.add("entered");
          configCode.innerHTML = "";
          setTimeout(() => showConfig(configs[current], true), 350);
        },
        { threshold: 0.35 },
      );
      observer.observe(figure);
    }
  }
})();