/**
 * ระบบอ่านข้อความสำหรับ Screen Reader (NVDA) และระบบเสียงประกอบเกม (SpeechSystem)
 * ไฟล์เสียงที่ใช้:
 *   - Start game.mp3      : เล่นเมื่อกดปุ่มเริ่มเกม พร้อมแสดงข้อความ "เตรียมตัว" ให้ Screen Reader อ่าน (ความดัง 100%)
 *   - Sound game.mp3      : เพลงพื้นหลังขณะเล่นเกม (ความดัง 15% คลอเบาๆ ไม่เล่นในหน้าอธิบายเกม)
 *   - calls/B1..O75.mp3   : เสียงขานตัวเลข B1 ถึง O75 ที่ตัดต่อจากไฟล์ bingo_B1_to_O75_5s (ความดัง 100%)
 *   - Yes.mp3             : เสียงวางตัวเลขบนกระดาน ทั้งของผู้เล่นและของบอร์ด (ความดัง 100%)
 *   - Win 1.wav           : เล่นตอนจบรอบเมื่อผู้เล่นชนะในรอบนั้น และยังต้องแข่งรอบถัดไป (ความดัง 100%)
 *   - No2.wav             : เล่นตอนจบรอบเมื่อผู้เล่นแพ้ในรอบนั้น และยังต้องแข่งรอบถัดไป (ความดัง 100%)
 *   - Win.mp3             : เล่นทันทีเมื่อผู้เล่นชนะการแข่งขันครบ 2 ใน 3 รอบ โดยไม่เล่น Win 1 ซ้ำ (ความดัง 100%)
 *   - Lose.mp3            : เล่นทันทีเมื่อผู้เล่นแพ้การแข่งขันครบ 2 ใน 3 รอบ โดยไม่เล่น No2 ซ้ำ (ความดัง 100%)
 */
(function () {
  "use strict";

  const AUDIO_PATHS = {
    startGame: "./Audio/Start%20game.mp3",
    soundGame: "./Audio/Sound%20game.mp3",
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

      this.bgmEnabled = true;
      this.bgmActiveInMatch = false;
      this.bgmAudio = null;
      this.activeOneShotAudio = null;
      this.activeBallCallAudio = null;
      this._srTimer = null;
      this.lastAnnouncementText = "";

      this._initBgm();
    }

    _initBgm() {
      try {
        this.bgmAudio = new Audio(AUDIO_PATHS.soundGame);
        this.bgmAudio.loop = true;
        this.bgmAudio.volume = this.bgmVolume;
        this.bgmAudio.preload = "metadata";
      } catch (_) {
        this.bgmAudio = null;
      }
    }

    startBackgroundMusic() {
      this.bgmActiveInMatch = true;
      if (!this.bgmAudio || !this.bgmEnabled) return;
      try {
        this.bgmAudio.volume = this.bgmVolume;
        if (this.bgmAudio.paused) {
          const p = this.bgmAudio.play();
          if (p && typeof p.catch === "function") {
            p.catch(() => {});
          }
        }
      } catch (_) {}
    }

    stopBackgroundMusic() {
      this.bgmActiveInMatch = false;
      if (!this.bgmAudio) return;
      try {
        this.bgmAudio.pause();
        this.bgmAudio.currentTime = 0;
      } catch (_) {}
    }

    stopBallCallAudio() {
      if (this.activeBallCallAudio) {
        try {
          this.activeBallCallAudio.pause();
          this.activeBallCallAudio.currentTime = 0;
        } catch (_) {}
        this.activeBallCallAudio = null;
      }
    }

    stopActiveSfx() {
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

    /**
     * ส่งข้อความให้โปรแกรม Screen Reader (NVDA) อ่านโดยตรงผ่าน #sr-announcer
     */
    announce(message, alsoWriteBanner) {
      if (!message) return;
      const cleanMsg = String(message).replace(/[*!>]/g, "").trim();
      if (!cleanMsg) return;

      this.lastAnnouncementText = cleanMsg;

      if (alsoWriteBanner !== false) {
        const banner = document.getElementById("live-status-display");
        if (banner) {
          banner.textContent = cleanMsg;
        }
      }

      const srEl = document.getElementById("sr-announcer");
      if (srEl) {
        if (this._srTimer) {
          window.clearTimeout(this._srTimer);
        }
        srEl.textContent = "";
        this._srTimer = window.setTimeout(() => {
          srEl.textContent = cleanMsg;
        }, 45);
      }
    }

    /**
     * เล่นเสียงขานตัวเลขที่ตัดต่อจาก bingo_B1_to_O75_5s (เช่น ./Audio/calls/B5.mp3)
     * หากไฟล์เสียงเล่นไม่สำเร็จจะให้ Screen Reader อ่านสำรองอัตโนมัติ
     */
    playBallCall(ballCode, fallbackSpokenText) {
      this.stopBallCallAudio();
      const src = `./Audio/calls/${encodeURIComponent(ballCode)}.mp3`;
      try {
        const audio = new Audio(src);
        audio.volume = 1.0;
        this.activeBallCallAudio = audio;
        audio.onended = () => {
          if (this.activeBallCallAudio === audio) {
            this.activeBallCallAudio = null;
          }
        };
        audio.onerror = () => {
          if (fallbackSpokenText) {
            this.announce(fallbackSpokenText, false);
          }
        };
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            if (fallbackSpokenText) {
              this.announce(fallbackSpokenText, false);
            }
          });
        }
      } catch (_) {
        if (fallbackSpokenText) {
          this.announce(fallbackSpokenText, false);
        }
      }
    }

    /**
     * เล่นเสียงการวางตัวเลข (Yes.mp3)
     */
    playPlacementSound() {
      try {
        const audio = new Audio(AUDIO_PATHS.yes);
        audio.volume = 1.0;
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {});
        }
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
          if (p && typeof p.catch === "function") {
            p.catch(() => {});
          }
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
