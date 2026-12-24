/**
 * ระบบอ่านข้อความสำหรับ Screen Reader และระบบเสียงความหน่วงต่ำด้วย Web Audio API (SpeechSystem)
 * - ใช้ Web Audio API (AudioContext + AudioBuffer ในหน่วยความจำ) พร้อมตัดช่วงเงียบหัว-ท้ายอัตโนมัติ
 *   เพื่อแก้ปัญหาเสียงดีเลย์บน iOS Safari (โดยเฉพาะเสียง A2 / A1 หลังจบเสียงขานตัวเลข)
 *   และทำให้เพลงพื้นหลัง Sound game.mp3 เบาลงเหลือ 15% จริงบน iOS ผ่าน GainNode
 * - มีระบบสำรอง HTMLAudioElement อัตโนมัติหากเปิดไฟล์แบบออฟไลน์โดยตรง (file://)
 */
(function () {
  "use strict";

  const AUDIO_PATHS = {
    startGame: "./Audio/Start%20game.mp3",
    soundGame: "./Audio/Sound%20game.mp3",
    a1: "./Audio/A1.mp3",
    a2: "./Audio/A2.mp3",
    yes: "./Audio/Yes.mp3",
    win1: "./Audio/Win%201.wav",
    no2: "./Audio/No2.wav",
    win: "./Audio/Win.mp3",
    lose: "./Audio/Lose.mp3"
  };

  class SpeechSystem {
    constructor() {
      const cfg = window.BINGO_CONFIG || {};
      this.bgmVolume =
        typeof cfg.soundGameBgmVolume === "number" ? cfg.soundGameBgmVolume : 0.15;
      this.sfxVolume = 1.0;

      this.audioCtx = null;
      this._rawBufferCache = new Map();     // src -> Promise<ArrayBuffer | null>
      this._decodedBufferCache = new Map(); // src -> Promise<{ buffer, trimStart, trimDuration } | null>

      this.bgmEnabled = true;
      this.bgmActiveInMatch = false;
      this.bgmAudio = null;
      this.bgmSourceNode = null;
      this.bgmGainNode = null;

      this.activeOneShotAudio = null;
      this.activeOneShotSource = null;

      this.activeBallCallAudio = null;
      this.activeBallCallSource = null;

      this.activeHintAudio = null;
      this.activeHintSource = null;
      this._hintDelayTimer = null;

      this._srTimer = null;
      this._srAutoClearTimer = null;
      this._lastAnnounceAt = 0;
      this.lastAnnouncementText = "";

      this._bindUnlockGestures();
      this._prefetchCoreAudioAssets();
    }

    _bindUnlockGestures() {
      const unlockHandler = () => {
        this.unlockAudio();
      };
      document.addEventListener("touchstart", unlockHandler, { passive: true });
      document.addEventListener("pointerdown", unlockHandler, { passive: true });
      document.addEventListener("click", unlockHandler, { passive: true });
      document.addEventListener("keydown", unlockHandler, { passive: true });
    }

    _ensureAudioContext() {
      if (this.audioCtx) return this.audioCtx;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.audioCtx = new Ctx({ latencyHint: "interactive" });
      } catch (_) {
        try {
          this.audioCtx = new Ctx();
        } catch (__) {
          this.audioCtx = null;
        }
      }
      return this.audioCtx;
    }

    /**
     * ปลดล็อกระบบเสียง Web Audio API บน iOS ทันทีที่ผู้เล่นแตะหน้าจอหรือกดปุ่ม
     */
    unlockAudio() {
      if (typeof navigator !== "undefined" && "audioSession" in navigator) {
        try {
          navigator.audioSession.type = "playback";
        } catch (_) {}
      }

      const ctx = this._ensureAudioContext();
      if (!ctx) return;

      if (ctx.state === "suspended" || ctx.state === "interrupted") {
        try {
          const p = ctx.resume();
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch (_) {}
      }

      if (!this._unlockedSilentFrame) {
        try {
          const silentBuf = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = silentBuf;
          src.connect(ctx.destination);
          src.start(0);
          this._unlockedSilentFrame = true;
        } catch (_) {}
      }

      // เริ่มถอดรหัสไฟล์เสียงหลักเข้าหน่วยความจำล่วงหน้าทันที
      for (const key of Object.keys(AUDIO_PATHS)) {
        this._loadDecodedClip(AUDIO_PATHS[key], key === "a1" || key === "a2");
      }
    }

    _prefetchCoreAudioAssets() {
      // ดึงไฟล์เสียงที่ต้องใช้ทันทีเข้าแคชตั้งแต่วินาทีแรกที่เปิดหน้าเว็บ
      const priorityKeys = ["a1", "a2", "yes", "startGame", "soundGame", "win1", "no2", "win", "lose"];
      for (const key of priorityKeys) {
        const src = AUDIO_PATHS[key];
        if (src) {
          this._fetchArrayBuffer(src);
        }
      }
    }

    /**
     * พรีโหลดและถอดรหัสเสียงขานตัวเลขล่วงหน้าเข้า RAM เพื่อให้บน iOS เล่นได้ทันทีโดยไม่รอดาวน์โหลด
     */
    preloadBallCalls(ballCodes) {
      if (!Array.isArray(ballCodes)) return;
      for (const code of ballCodes) {
        if (!code) continue;
        const src = `./Audio/calls/${encodeURIComponent(code)}.mp3`;
        this._loadDecodedClip(src, true);
      }
    }

    _fetchArrayBuffer(src) {
      if (this._rawBufferCache.has(src)) {
        return this._rawBufferCache.get(src);
      }
      if (typeof window.fetch !== "function" || window.location.protocol === "file:") {
        const nullPromise = Promise.resolve(null);
        this._rawBufferCache.set(src, nullPromise);
        return nullPromise;
      }
      const p = window
        .fetch(src)
        .then((res) => (res && res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      this._rawBufferCache.set(src, p);
      return p;
    }

    /**
     * วิเคราะห์ขอบเขตเสียงจริงเพื่อตัดความเงียบส่วนเกินหัว-ท้ายไฟล์ (ช่วยลดดีเลย์ช่วงต่อระหว่างเสียงขานกับเสียง A1/A2 บน iOS)
     */
    _analyzeTrimBounds(audioBuffer, shouldTrim) {
      if (!audioBuffer) return null;
      if (!shouldTrim) {
        return {
          buffer: audioBuffer,
          trimStart: 0,
          trimDuration: audioBuffer.duration
        };
      }

      const sr = audioBuffer.sampleRate || 44100;
      const len = audioBuffer.length || 0;
      const channels = audioBuffer.numberOfChannels || 1;
      if (len === 0) {
        return { buffer: audioBuffer, trimStart: 0, trimDuration: audioBuffer.duration };
      }

      const threshold = 0.007;
      let firstSample = len;
      let lastSample = 0;

      for (let ch = 0; ch < channels; ch++) {
        const data = audioBuffer.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          if (Math.abs(data[i]) > threshold) {
            if (i < firstSample) firstSample = i;
            break;
          }
        }
        for (let i = len - 1; i >= 0; i--) {
          if (Math.abs(data[i]) > threshold) {
            if (i > lastSample) lastSample = i;
            break;
          }
        }
      }

      if (firstSample >= lastSample) {
        return {
          buffer: audioBuffer,
          trimStart: 0,
          trimDuration: audioBuffer.duration
        };
      }

      const preRoll = Math.floor(0.02 * sr);
      const postRoll = Math.floor(0.035 * sr);
      const startSample = Math.max(0, firstSample - preRoll);
      const endSample = Math.min(len, lastSample + postRoll);

      const trimStart = startSample / sr;
      const trimDuration = Math.max(0.05, (endSample - startSample) / sr);
      return {
        buffer: audioBuffer,
        trimStart,
        trimDuration
      };
    }

    _loadDecodedClip(src, shouldTrim = false) {
      const cacheKey = `${src}|${shouldTrim ? "trim" : "full"}`;
      if (this._decodedBufferCache.has(cacheKey)) {
        return this._decodedBufferCache.get(cacheKey);
      }

      const ctx = this._ensureAudioContext();
      if (!ctx) {
        return Promise.resolve(null);
      }

      const decodePromise = this._fetchArrayBuffer(src).then((rawBuf) => {
        if (!rawBuf) return null;
        return new Promise((resolve) => {
          try {
            const copy = rawBuf.slice(0);
            ctx.decodeAudioData(
              copy,
              (decoded) => resolve(this._analyzeTrimBounds(decoded, shouldTrim)),
              () => resolve(null)
            );
          } catch (_) {
            resolve(null);
          }
        });
      });

      decodePromise.then((res) => {
        if (res) {
          this._decodedBufferCache.set(`${src}|sync`, res);
        } else {
          this._decodedBufferCache.delete(cacheKey);
        }
      });

      this._decodedBufferCache.set(cacheKey, decodePromise);
      return decodePromise;
    }

    _getReadyClipSync(src) {
      return this._decodedBufferCache.get(`${src}|sync`) || null;
    }

    async startBackgroundMusic() {
      this.bgmActiveInMatch = true;
      if (!this.bgmEnabled) return;

      this._stopBgmNodesOnly();
      const ctx = this._ensureAudioContext();
      if (ctx) {
        if (ctx.state === "suspended" || ctx.state === "interrupted") {
          try {
            await ctx.resume();
          } catch (_) {}
        }
        const clip =
          this._getReadyClipSync(AUDIO_PATHS.soundGame) ||
          (await this._loadDecodedClip(AUDIO_PATHS.soundGame, false));

        if (!this.bgmActiveInMatch || !this.bgmEnabled) return;

        if (clip && clip.buffer && ctx.state === "running") {
          try {
            const gain = ctx.createGain();
            gain.gain.value = this.bgmVolume;
            const source = ctx.createBufferSource();
            source.buffer = clip.buffer;
            source.loop = true;
            source.connect(gain);
            gain.connect(ctx.destination);
            source.start(0);
            this.bgmSourceNode = source;
            this.bgmGainNode = gain;
            return;
          } catch (_) {}
        }
      }

      // ระบบสำรองกรณีไม่ได้รันผ่าน HTTP หรือ Web Audio ไม่พร้อม
      try {
        if (!this.bgmAudio) {
          this.bgmAudio = new Audio(AUDIO_PATHS.soundGame);
          this.bgmAudio.loop = true;
        }
        this.bgmAudio.volume = this.bgmVolume;
        if (this.bgmAudio.paused) {
          const p = this.bgmAudio.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
      } catch (_) {}
    }

    _stopBgmNodesOnly() {
      if (this.bgmSourceNode) {
        try {
          this.bgmSourceNode.stop(0);
          this.bgmSourceNode.disconnect();
        } catch (_) {}
        this.bgmSourceNode = null;
      }
      if (this.bgmGainNode) {
        try {
          this.bgmGainNode.disconnect();
        } catch (_) {}
        this.bgmGainNode = null;
      }
      if (this.bgmAudio) {
        try {
          this.bgmAudio.pause();
          this.bgmAudio.currentTime = 0;
        } catch (_) {}
      }
    }

    stopBackgroundMusic() {
      this.bgmActiveInMatch = false;
      this._stopBgmNodesOnly();
    }

    stopHintAudio() {
      if (this._hintDelayTimer) {
        window.clearTimeout(this._hintDelayTimer);
        this._hintDelayTimer = null;
      }
      if (this.activeHintSource) {
        try {
          this.activeHintSource.onended = null;
          this.activeHintSource.stop(0);
          this.activeHintSource.disconnect();
        } catch (_) {}
        this.activeHintSource = null;
      }
      if (this.activeHintAudio) {
        try {
          this.activeHintAudio.pause();
          this.activeHintAudio.currentTime = 0;
        } catch (_) {}
        this.activeHintAudio = null;
      }
    }

    stopBallCallAudio() {
      this.stopHintAudio();
      if (this.activeBallCallSource) {
        try {
          this.activeBallCallSource.onended = null;
          this.activeBallCallSource.stop(0);
          this.activeBallCallSource.disconnect();
        } catch (_) {}
        this.activeBallCallSource = null;
      }
      if (this.activeBallCallAudio) {
        try {
          this.activeBallCallAudio.pause();
          this.activeBallCallAudio.currentTime = 0;
        } catch (_) {}
        this.activeBallCallAudio = null;
      }
    }

    stopActiveSfx() {
      if (this.activeOneShotSource) {
        try {
          this.activeOneShotSource.onended = null;
          this.activeOneShotSource.stop(0);
          this.activeOneShotSource.disconnect();
        } catch (_) {}
        this.activeOneShotSource = null;
      }
      if (this.activeOneShotAudio) {
        try {
          this.activeOneShotAudio.pause();
          this.activeOneShotAudio.currentTime = 0;
        } catch (_) {}
        this.activeOneShotAudio = null;
      }
    }

    stopAllAudio() {
      this.stopBackgroundMusic();
      this.stopBallCallAudio();
      this.stopActiveSfx();
    }

    clearAnnouncer() {
      if (this._srTimer) {
        window.clearTimeout(this._srTimer);
        this._srTimer = null;
      }
      if (this._srAutoClearTimer) {
        window.clearTimeout(this._srAutoClearTimer);
        this._srAutoClearTimer = null;
      }
      const srEl = document.getElementById("sr-announcer");
      if (srEl) {
        srEl.textContent = "";
        srEl.setAttribute("aria-hidden", "true");
        srEl.classList.add("hidden");
      }
      const mobileSrEl = document.getElementById("mobile-sr-announcer");
      if (mobileSrEl) {
        mobileSrEl.textContent = "";
        mobileSrEl.setAttribute("aria-hidden", "true");
        mobileSrEl.classList.add("hidden");
      }
    }

    clearMobileAnnouncerIfSettled() {
      if (window.performance.now() - this._lastAnnounceAt < 650) {
        return;
      }
      const mobileSrEl = document.getElementById("mobile-sr-announcer");
      if (mobileSrEl && mobileSrEl.textContent !== "") {
        mobileSrEl.textContent = "";
        mobileSrEl.setAttribute("aria-hidden", "true");
        mobileSrEl.classList.add("hidden");
      }
    }

    _getActiveAnnouncerElement() {
      const mobilePopup = document.getElementById("mobile-column-popup");
      if (mobilePopup && !mobilePopup.classList.contains("hidden")) {
        const mobileSrEl = document.getElementById("mobile-sr-announcer");
        if (mobileSrEl) return mobileSrEl;
      }
      return document.getElementById("sr-announcer");
    }

    announce(message, alsoWriteBanner) {
      if (!message) return;
      const cleanMsg = String(message).replace(/[*!>]/g, "").trim();
      if (!cleanMsg) return;

      this.lastAnnouncementText = cleanMsg;
      this._lastAnnounceAt = window.performance.now();

      if (alsoWriteBanner !== false) {
        const banner = document.getElementById("live-status-display");
        if (banner) {
          banner.textContent = cleanMsg;
        }
      }

      const srEl = document.getElementById("sr-announcer");
      const mobileSrEl = document.getElementById("mobile-sr-announcer");
      const targetEl = this._getActiveAnnouncerElement();

      if (targetEl) {
        if (this._srTimer) {
          window.clearTimeout(this._srTimer);
        }
        if (this._srAutoClearTimer) {
          window.clearTimeout(this._srAutoClearTimer);
        }
        if (srEl) {
          srEl.textContent = "";
          if (srEl !== targetEl) {
            srEl.setAttribute("aria-hidden", "true");
            srEl.classList.add("hidden");
          }
        }
        if (mobileSrEl) {
          mobileSrEl.textContent = "";
          if (mobileSrEl !== targetEl) {
            mobileSrEl.setAttribute("aria-hidden", "true");
            mobileSrEl.classList.add("hidden");
          }
        }

        targetEl.classList.remove("hidden");
        targetEl.removeAttribute("aria-hidden");

        this._srTimer = window.setTimeout(() => {
          const activeTarget = this._getActiveAnnouncerElement() || targetEl;
          activeTarget.classList.remove("hidden");
          activeTarget.removeAttribute("aria-hidden");
          activeTarget.textContent = cleanMsg;
          this._lastAnnounceAt = window.performance.now();
          this._srAutoClearTimer = window.setTimeout(() => {
            if (activeTarget.textContent === cleanMsg) {
              activeTarget.textContent = "";
              activeTarget.setAttribute("aria-hidden", "true");
              activeTarget.classList.add("hidden");
            }
          }, 2600);
        }, 45);
      }
    }

    /**
     * เล่นเสียงขานตัวเลขแบบไร้ดีเลย์จากหน่วยความจำ (และตัดช่วงเงียบท้ายคลิปเพื่อให้ต่อเสียง A2/A1 ได้ทันทีบน iOS)
     */
    playBallCall(ballCode, fallbackSpokenText, onEndedCallback) {
      this.stopBallCallAudio();
      const src = `./Audio/calls/${encodeURIComponent(ballCode)}.mp3`;
      let callbackFired = false;

      const notifyEnded = () => {
        if (callbackFired) return;
        callbackFired = true;
        if (typeof onEndedCallback === "function") {
          onEndedCallback();
        }
      };

      const ctx = this._ensureAudioContext();
      if (ctx) {
        if (ctx.state === "suspended" || ctx.state === "interrupted") {
          try {
            ctx.resume();
          } catch (_) {}
        }

        const readyClip = this._getReadyClipSync(src);
        if (readyClip && readyClip.buffer && ctx.state === "running") {
          this._playClipViaWebAudio(readyClip, "ballCall", notifyEnded);
          return;
        }

        if (window.location.protocol !== "file:") {
          this._loadDecodedClip(src, true).then((loadedClip) => {
            if (callbackFired) return;
            if (loadedClip && loadedClip.buffer && ctx.state === "running") {
              this._playClipViaWebAudio(loadedClip, "ballCall", notifyEnded);
            } else {
              this._playBallCallHtmlFallback(src, fallbackSpokenText, notifyEnded);
            }
          });
          return;
        }
      }

      this._playBallCallHtmlFallback(src, fallbackSpokenText, notifyEnded);
    }

    _playClipViaWebAudio(clip, slotType, onEnded) {
      const ctx = this.audioCtx;
      if (!ctx || !clip || !clip.buffer) {
        if (onEnded) onEnded();
        return;
      }
      try {
        const source = ctx.createBufferSource();
        source.buffer = clip.buffer;
        source.connect(ctx.destination);

        if (slotType === "ballCall") {
          this.activeBallCallSource = source;
        } else if (slotType === "hint") {
          this.activeHintSource = source;
        } else if (slotType === "oneShot") {
          this.activeOneShotSource = source;
        }

        source.onended = () => {
          if (slotType === "ballCall" && this.activeBallCallSource === source) {
            this.activeBallCallSource = null;
          } else if (slotType === "hint" && this.activeHintSource === source) {
            this.activeHintSource = null;
          } else if (slotType === "oneShot" && this.activeOneShotSource === source) {
            this.activeOneShotSource = null;
          }
          if (onEnded) onEnded();
        };

        source.start(0, clip.trimStart || 0, clip.trimDuration || clip.buffer.duration);
      } catch (_) {
        if (onEnded) onEnded();
      }
    }

    _playBallCallHtmlFallback(src, fallbackSpokenText, notifyEnded) {
      try {
        const audio = new Audio(src);
        audio.volume = 1.0;
        this.activeBallCallAudio = audio;
        audio.onended = () => {
          if (this.activeBallCallAudio === audio) {
            this.activeBallCallAudio = null;
          }
          notifyEnded();
        };
        audio.onerror = () => {
          if (fallbackSpokenText) {
            this.announce(fallbackSpokenText, false);
          }
          notifyEnded();
        };
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            if (fallbackSpokenText) {
              this.announce(fallbackSpokenText, false);
            }
            notifyEnded();
          });
        }
      } catch (_) {
        if (fallbackSpokenText) {
          this.announce(fallbackSpokenText, false);
        }
        notifyEnded();
      }
    }

    /**
     * เล่นเสียงแจ้งผู้เล่นทันทีหลังจบเสียงขานตัวเลข (มีตัวเลข -> A2.mp3 | ไม่มีตัวเลข -> A1.mp3)
     * และเมื่อเสียง A2/A1 เล่นจบแล้ว จะเรียก onEndedCallback ทันทีโดยไม่ดีเลย์ เพื่อย้ายโฟกัสไปปุ่มแรกของกลุ่ม
     */
    playPlayerHaveStatusSound(hasNumber, onEndedCallback) {
      this.stopHintAudio();
      const src = hasNumber ? AUDIO_PATHS.a2 : AUDIO_PATHS.a1;
      const ctx = this._ensureAudioContext();

      let callbackFired = false;
      let safetyTimerId = null;
      const notifyHintEnded = () => {
        if (callbackFired) return;
        callbackFired = true;
        if (safetyTimerId) {
          window.clearTimeout(safetyTimerId);
          safetyTimerId = null;
        }
        if (typeof onEndedCallback === "function") {
          onEndedCallback();
        }
      };

      const startWebAudioClip = (clip) => {
        const durMs = Math.ceil((clip.trimDuration || clip.buffer.duration || 1.3) * 1000);
        safetyTimerId = window.setTimeout(notifyHintEnded, durMs + 120);
        this._playClipViaWebAudio(clip, "hint", notifyHintEnded);
      };

      if (ctx) {
        if (ctx.state === "suspended" || ctx.state === "interrupted") {
          try {
            ctx.resume();
          } catch (_) {}
        }
        const readyClip = this._getReadyClipSync(src);
        if (readyClip && readyClip.buffer && ctx.state === "running") {
          this._hintDelayTimer = window.setTimeout(() => {
            this._hintDelayTimer = null;
            startWebAudioClip(readyClip);
          }, 25);
          return;
        }

        if (window.location.protocol !== "file:") {
          this._loadDecodedClip(src, true).then((loadedClip) => {
            if (callbackFired) return;
            if (loadedClip && loadedClip.buffer && ctx.state === "running") {
              startWebAudioClip(loadedClip);
            } else {
              this._playHintHtmlFallback(src, notifyHintEnded);
            }
          });
          return;
        }
      }

      this._playHintHtmlFallback(src, notifyHintEnded);
    }

    _playHintHtmlFallback(src, notifyHintEnded) {
      let fallbackSafety = window.setTimeout(() => {
        if (notifyHintEnded) notifyHintEnded();
      }, 2500);
      const done = () => {
        if (fallbackSafety) {
          window.clearTimeout(fallbackSafety);
          fallbackSafety = null;
        }
        if (this.activeHintAudio) {
          this.activeHintAudio = null;
        }
        if (notifyHintEnded) notifyHintEnded();
      };
      try {
        const audio = new Audio(src);
        audio.volume = 1.0;
        this.activeHintAudio = audio;
        audio.onended = done;
        audio.onerror = done;
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => done());
        }
      } catch (_) {
        done();
      }
    }

    /**
     * เล่นเสียงการวางตัวเลข (Yes.mp3) ทันทีจาก RAM
     */
    playPlacementSound(stopHintFirst = false) {
      if (stopHintFirst) {
        this.stopHintAudio();
      }
      const src = AUDIO_PATHS.yes;
      const ctx = this._ensureAudioContext();

      if (ctx && ctx.state === "running") {
        const readyClip = this._getReadyClipSync(src);
        if (readyClip && readyClip.buffer) {
          try {
            const source = ctx.createBufferSource();
            source.buffer = readyClip.buffer;
            source.connect(ctx.destination);
            source.start(0);
            return;
          } catch (_) {}
        }
      }

      try {
        const audio = new Audio(src);
        audio.volume = 1.0;
        const p = audio.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (_) {}
    }

    /**
     * เล่นไฟล์เสียงเหตุการณ์หลักที่ความดังเต็ม 1.0
     * @param {"startGame"|"yes"|"win1"|"no2"|"win"|"lose"} key
     * @param {boolean} waitUntilEnded
     */
    playSound(key, waitUntilEnded = true) {
      const src = AUDIO_PATHS[key];
      if (!src) return Promise.resolve();

      this.stopActiveSfx();
      const ctx = this._ensureAudioContext();

      if (ctx && window.location.protocol !== "file:") {
        if (ctx.state === "suspended" || ctx.state === "interrupted") {
          try {
            ctx.resume();
          } catch (_) {}
        }
        return this._loadDecodedClip(src, false).then((clip) => {
          if (clip && clip.buffer && ctx.state === "running") {
            if (!waitUntilEnded) {
              this._playClipViaWebAudio(clip, "oneShot", null);
              return Promise.resolve();
            }
            return new Promise((resolve) => {
              let settled = false;
              const done = () => {
                if (settled) return;
                settled = true;
                resolve();
              };
              const safetyId = window.setTimeout(
                done,
                Math.ceil(clip.buffer.duration * 1000) + 600
              );
              this._playClipViaWebAudio(clip, "oneShot", () => {
                window.clearTimeout(safetyId);
                done();
              });
            });
          }
          return this._playSoundHtmlFallback(src, waitUntilEnded);
        });
      }

      return this._playSoundHtmlFallback(src, waitUntilEnded);
    }

    _playSoundHtmlFallback(src, waitUntilEnded) {
      return new Promise((resolve) => {
        let finished = false;
        let fallbackTimer = null;

        const done = () => {
          if (finished) return;
          finished = true;
          if (fallbackTimer) window.clearTimeout(fallbackTimer);
          if (this.activeOneShotAudio === audio) {
            this.activeOneShotAudio = null;
          }
          resolve();
        };

        let audio;
        try {
          audio = new Audio(src);
          audio.volume = 1.0;
          this.activeOneShotAudio = audio;
        } catch (_) {
          resolve();
          return;
        }

        if (!waitUntilEnded) {
          audio.onended = () => {
            if (this.activeOneShotAudio === audio) {
              this.activeOneShotAudio = null;
            }
          };
          const p = audio.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
          resolve();
          return;
        }

        fallbackTimer = window.setTimeout(done, 25000);
        audio.addEventListener("loadedmetadata", () => {
          if (!finished && Number.isFinite(audio.duration) && audio.duration > 0) {
            if (fallbackTimer) window.clearTimeout(fallbackTimer);
            fallbackTimer = window.setTimeout(
              done,
              Math.ceil(audio.duration * 1000) + 400
            );
          }
        });

        audio.onended = done;
        audio.onerror = done;

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => done());
        }
      });
    }

    waitMs(ms) {
      return new Promise((resolve) => window.setTimeout(resolve, ms));
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.SpeechSystem = SpeechSystem;
})();
