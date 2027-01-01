/* Same-World Log interactive helpers:
   theme toggle, Contents rail/popover toggle, hero dark-stage showcase,
   synchronized 5-model P2 lab, P4 revision tabs, scroll-spy chapters, BibTeX copy. */

(function () {
  const body = document.body;
  const themeBtn = document.getElementById("theme-toggle");
  const tocBtn = document.getElementById("toc-toggle");
  const sideToc = document.querySelector(".side-toc");
  const zh = document.documentElement.lang.startsWith("zh");
  const PLAY_SVG = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2.2v9.6L11.5 7Z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2.6" y="2.2" width="3.1" height="9.6" rx=".7"/><rect x="8.3" y="2.2" width="3.1" height="9.6" rx=".7"/></svg>';

  // 1. Light / Dark Mode Toggle
  let saved;
  try { saved = localStorage.getItem("pref-theme"); } catch {}
  if (saved === "dark") body.classList.add("dark");

  function updateThemeLabel() {
    if (!themeBtn) return;
    const dark = body.classList.contains("dark");
    const action = dark
      ? (zh ? "切换到浅色模式" : "Switch to light mode")
      : (zh ? "切换到深色模式" : "Switch to dark mode");
    themeBtn.setAttribute("aria-label", action);
    themeBtn.title = action;
  }
  updateThemeLabel();
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      body.classList.toggle("dark");
      try { localStorage.setItem("pref-theme", body.classList.contains("dark") ? "dark" : "light"); } catch {}
      updateThemeLabel();
    });
  }

  // 2. Contents Sidebar Toggle (Desktop collapse / Mobile floating popover)
  const narrowMq = matchMedia("(max-width: 1100px)");
  if (tocBtn && sideToc) {
    function syncTocAria() {
      const open = narrowMq.matches
        ? body.classList.contains("toc-mobile-open")
        : !body.classList.contains("toc-off");
      tocBtn.setAttribute("aria-expanded", String(open));
    }
    tocBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (narrowMq.matches) {
        body.classList.toggle("toc-mobile-open");
      } else {
        body.classList.toggle("toc-off");
      }
      syncTocAria();
    });
    document.addEventListener("click", (e) => {
      if (narrowMq.matches && body.classList.contains("toc-mobile-open")) {
        if (!sideToc.contains(e.target) && e.target !== tocBtn) {
          body.classList.remove("toc-mobile-open");
          syncTocAria();
        }
      }
    });
    sideToc.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        if (narrowMq.matches) {
          body.classList.remove("toc-mobile-open");
          syncTocAria();
        }
      });
    });
    narrowMq.addEventListener("change", () => {
      body.classList.remove("toc-mobile-open");
      syncTocAria();
    });
    syncTocAria();
  }

  // KaTeX auto-render (preserves Unicode fallback if CDN unavailable)
  document.addEventListener("DOMContentLoaded", () => {
    if (!window.katex || !window.renderMathInElement) return;
    document.querySelectorAll("[data-tex]").forEach((el) => {
      const span = document.createElement("span");
      span.textContent = "$$" + el.dataset.tex + "$$";
      renderMathInElement(span, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
      });
      if (span.querySelector(".katex")) el.replaceChildren(...span.childNodes);
    });
  });

  // 3. Scroll Progress, Back-to-Top, and Left Chapter Scroll-Spy
  const progress = document.getElementById("reading-progress");
  const topLink = document.getElementById("top-link");
  const links = Array.from(document.querySelectorAll(".side-toc a"));
  const headings = links.map((link) => document.getElementById(link.hash.slice(1)));
  let activeLink, scheduled = false;

  function markSection() {
    let current = links[0];
    for (const [i, heading] of headings.entries()) {
      if (!heading || heading.getBoundingClientRect().top > innerHeight * 0.28) break;
      current = links[i];
    }
    if (current === activeLink) return;
    activeLink?.removeAttribute("aria-current");
    current?.setAttribute("aria-current", "location");
    activeLink = current;
  }

  if ("IntersectionObserver" in window) {
    const spy = new IntersectionObserver(markSection, { rootMargin: "0px 0px -60% 0px" });
    headings.forEach((heading) => heading && spy.observe(heading));
  }

  function trackReading() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const y = window.scrollY;
      const distance = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      if (progress) progress.style.transform = `scaleX(${Math.min(1, Math.max(0, y / distance))})`;
      if (topLink) topLink.classList.toggle("visible", y > 420);
      markSection();
    });
  }

  window.addEventListener("scroll", trackReading, { passive: true });
  window.addEventListener("resize", trackReading);
  if ("ResizeObserver" in window) new ResizeObserver(trackReading).observe(body);
  trackReading();

  // 4. BibTeX Copy Button (code2video-style #bib-copy + #bib-entry)
  const copyBib = document.getElementById("bib-copy");
  const bibEntry = document.getElementById("bib-entry");
  if (copyBib && bibEntry) {
    const original = copyBib.textContent.trim();
    let copyTimer;
    copyBib.addEventListener("click", async () => {
      clearTimeout(copyTimer);
      let ok = false;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await Promise.race([
            navigator.clipboard.writeText(bibEntry.textContent),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 250)),
          ]);
          ok = true;
        } catch {}
      }
      if (!ok) {
        const range = document.createRange();
        range.selectNodeContents(bibEntry);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        try { ok = document.execCommand("copy"); } catch {}
        if (ok) sel.removeAllRanges();
      }
      copyBib.textContent = ok ? (zh ? "已复制" : "Copied") : (zh ? "已选中" : "Selected");
      copyTimer = setTimeout(() => { copyBib.textContent = original; }, 2000);
    });
  }

  // 5. Hero Dark-Stage Dual-Video Showcase
  document.querySelectorAll("[data-hero-sync]").forEach((card) => {
    const videos = Array.from(card.querySelectorAll("video"));
    const playBtn = card.querySelector("[data-hero-play]");
    const scrubber = card.querySelector("input[type='range']");
    const timeLabel = card.querySelector("[data-hero-time]");
    const hintLabel = card.querySelector("[data-hero-hint]");
    const pills = Array.from(card.querySelectorAll("[data-hero-seek]"));
    const master = videos[0];
    const duration = 6;
    let playing = false, raf = 0, epoch = 0, targetTime = 4.5;

    function hintText(phase) {
      const sceneName = zh ? "室内涂鸦房间" : "Interior Graffiti Room";
      if (playing) return zh ? `${sceneName} · 同步播放中` : `${sceneName} · playing`;
      if (phase === "0") return zh ? `${sceneName} · 0.0s 共同前缀` : `${sceneName} · 0.0s prefix`;
      if (phase === "1.5") return zh ? `${sceneName} · 1.5s 相机分叉` : `${sceneName} · 1.5s fork`;
      return zh ? `${sceneName} · 4.5s 同刻会合` : `${sceneName} · 4.5s reunion`;
    }

    function updateUI(sec) {
      const clamped = Math.max(0, Math.min(duration, sec));
      const pct = (clamped / duration) * 100;
      scrubber.value = String(pct);
      scrubber.style.setProperty("--pos", pct.toFixed(2) + "%");
      timeLabel.textContent = `${clamped.toFixed(2)}s / ${duration.toFixed(2)}s`;
      const phase = clamped < 1.45 ? "0" : clamped < 4.45 ? "1.5" : "4.5";
      pills.forEach((p) => p.classList.toggle("active", p.dataset.heroSeek === phase));
      if (hintLabel) hintLabel.textContent = hintText(phase);
    }

    function canSeekTo(v, sec) {
      if (v.readyState < 2) return false;
      for (let i = 0; i < v.seekable.length; i++) {
        if (sec >= v.seekable.start(i) && sec <= v.seekable.end(i)) return true;
      }
      return v.readyState >= 4;
    }

    function applySeek(v, sec) {
      if (canSeekTo(v, sec)) {
        try { v.currentTime = sec; } catch {}
      } else {
        v.preload = "auto";
        if (v.readyState === 0) v.load();
      }
    }

    function seek(sec) {
      targetTime = sec;
      videos.forEach((v) => applySeek(v, sec));
      updateUI(sec);
    }

    function step() {
      if (!playing) return;
      targetTime = master.currentTime;
      updateUI(master.currentTime);
      for (const v of videos.slice(1)) {
        if (v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - master.currentTime) > 0.065) {
          v.currentTime = master.currentTime;
        }
      }
      raf = requestAnimationFrame(step);
    }

    function setPlaying(next) {
      const token = ++epoch;
      playing = next;
      cancelAnimationFrame(raf);
      playBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      playBtn.setAttribute("aria-label", playing ? (zh ? "暂停对比视频" : "Pause comparison") : (zh ? "播放对比视频" : "Play comparison"));
      if (playing) raf = requestAnimationFrame(step);
      updateUI(master.readyState >= 2 ? master.currentTime : targetTime);
      videos.forEach((v) => {
        if (playing) {
          v.play().catch(() => {
            if (token === epoch) setPlaying(false);
          });
        } else {
          v.pause();
        }
      });
    }

    videos.forEach((v) => {
      const syncBuffered = () => {
        if (!playing && v.readyState >= 1 && Math.abs(v.currentTime - targetTime) > 0.08) {
          try { v.currentTime = targetTime; } catch {}
        }
      };
      ["loadedmetadata", "durationchange", "loadeddata", "canplay", "canplaythrough", "progress"].forEach((ev) =>
        v.addEventListener(ev, syncBuffered)
      );
      setTimeout(syncBuffered, 250);
      setTimeout(syncBuffered, 900);
      if (v.readyState >= 1) syncBuffered();
    });

    playBtn.addEventListener("click", () => {
      if (!playing && (master.ended || master.currentTime >= duration - 0.12)) seek(0);
      setPlaying(!playing);
    });
    scrubber.addEventListener("input", () => {
      setPlaying(false);
      seek((scrubber.valueAsNumber / 100) * duration);
    });
    pills.forEach((pill) => {
      pill.addEventListener("click", () => {
        setPlaying(false);
        seek(parseFloat(pill.dataset.heroSeek));
      });
    });
    master.addEventListener("ended", () => {
      setPlaying(false);
      updateUI(duration);
    });
    updateUI(4.5);
  });

  // 6. Full 5-Model P2 Synchronized Probe Widget
  document.querySelectorAll(".probe-widget[data-sync-group]").forEach((widget) => {
    const videos = Array.from(widget.querySelectorAll("video"));
    const playBtn = widget.querySelector("[data-action='play-toggle']");
    const resetBtn = widget.querySelector("[data-action='reset']");
    const scrubber = widget.querySelector("input[type='range']");
    const timeLabel = widget.querySelector("[data-role='time-label']");
    const sceneSelect = widget.querySelector("select[data-role='scene-select']");
    const condition = widget.querySelector(".scene-condition");
    const jumpBtn = widget.querySelector("[data-action='jump-reunion']");
    const badge = widget.querySelector("[data-role='phase']");
    const phases = zh ? { prefix: "前缀", fork: "分叉", reunion: "会合" }
                      : { prefix: "Prefix", fork: "Fork", reunion: "Reunion" };
    const master = videos[0];
    const duration = 6;
    let playing = false, animation, epoch = 0;

    function follow() {
      if (!playing) return;
      showTime(master.currentTime);
      for (const v of videos.slice(1)) {
        if (v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - master.currentTime) > 0.065) {
          v.currentTime = master.currentTime;
        }
      }
      animation = requestAnimationFrame(follow);
    }

    function setPlayState(next) {
      const token = ++epoch;
      playing = next;
      cancelAnimationFrame(animation);
      if (playing) animation = requestAnimationFrame(follow);
      if (playBtn) playBtn.textContent = playing ? (zh ? "⏸ 暂停" : "⏸ Pause") : (zh ? "▶ 同步播放" : "▶ Play Sync");
      videos.forEach((v) => {
        if (playing) {
          v.play().catch(() => {
            if (token === epoch) {
              setPlayState(false);
              timeLabel.textContent = zh ? "播放失败，请重试" : "Playback failed. Retry.";
            }
          });
        } else {
          v.pause();
        }
      });
    }

    function showTime(seconds) {
      const phase = seconds < 1.5 ? "prefix" : seconds < 4.5 ? "fork" : "reunion";
      if (phase !== badge.dataset.phase) {
        badge.dataset.phase = phase;
        badge.textContent = phases[phase];
      }
      const pct = (seconds / duration) * 100;
      scrubber.value = String(pct);
      scrubber.style.setProperty("--pos", pct.toFixed(2) + "%");
      const time = `${seconds.toFixed(2)}s / ${duration.toFixed(2)}s`;
      timeLabel.textContent = time;
      scrubber.setAttribute("aria-valuetext", time + " · " + phases[phase]);
    }

    const pending = new Map();
    function canSeekTo(video, sec) {
      if (video.readyState < 2) return false;
      for (let i = 0; i < video.seekable.length; i++) {
        if (sec >= video.seekable.start(i) && sec <= video.seekable.end(i)) return true;
      }
      return video.readyState >= 4;
    }
    for (const video of videos) {
      const flush = () => {
        if (!pending.has(video)) return;
        const target = pending.get(video);
        if (canSeekTo(video, target)) {
          pending.delete(video);
          try { video.currentTime = target; } catch {}
        }
      };
      video.addEventListener("loadeddata", flush);
      video.addEventListener("canplay", flush);
      video.addEventListener("canplaythrough", flush);
      video.addEventListener("progress", flush);
    }

    function seek(seconds) {
      for (const video of videos) {
        if (canSeekTo(video, seconds)) {
          pending.delete(video);
          try { video.currentTime = seconds; } catch {}
        } else {
          pending.set(video, seconds);
          if (video.preload !== "auto") {
            video.preload = "auto";
            video.load();
          }
        }
      }
      showTime(seconds);
    }

    playBtn.addEventListener("click", () => {
      if (master.ended) seek(0);
      setPlayState(!playing);
    });
    resetBtn.addEventListener("click", () => {
      setPlayState(false);
      seek(0);
    });
    jumpBtn.addEventListener("click", () => {
      setPlayState(false);
      seek(4.5);
    });
    scrubber.addEventListener("input", () => seek((scrubber.valueAsNumber * duration) / 100));
    master.addEventListener("ended", () => {
      setPlayState(false);
      showTime(duration);
    });
    sceneSelect.addEventListener("change", () => {
      setPlayState(false);
      pending.clear();
      condition.textContent = sceneSelect.selectedOptions[0].dataset.condition;
      for (const video of videos) {
        video.src = video.dataset[sceneSelect.value];
        video.load();
      }
      showTime(0);
    });
    showTime(0);
  });

  // 7. P4 Revision Round Tabs
  document.querySelectorAll("[data-tab-group]").forEach((group) => {
    const btns = group.querySelectorAll(".probe-btn[data-tab]");
    const panels = group.querySelectorAll(".revision-panel[data-panel]");
    btns.forEach((btn, i) => {
      btn.tabIndex = i === 0 ? 0 : -1;
      btn.addEventListener("keydown", (event) => {
        if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
        event.preventDefault();
        const next = btns[(i + (event.key === "ArrowLeft" ? -1 : 1) + btns.length) % btns.length];
        next.focus();
        next.click();
      });
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab");
        btns.forEach((b) => {
          b.tabIndex = b === btn ? 0 : -1;
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", String(b === btn));
        });
        panels.forEach((p) => p.classList.toggle("active", p.getAttribute("data-panel") === target));
      });
    });
  });
})();
