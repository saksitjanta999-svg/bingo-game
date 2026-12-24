/**
 * ระบบจัดการเกมและระบบควบคุมปุ่มตัวเลขประจำรอบสำหรับ Screen Reader ทุกแพลตฟอร์ม (GameManager)
 * - แสดงเฉพาะปุ่มตัวเลขที่ผู้เล่นมีจริงในชุดตัวเลขของรอบนั้น (24 ปุ่ม เรียงจากน้อยไปมาก B -> I -> N -> G -> O)
 * - บนสมาร์ทโฟน (Android TalkBack และ iOS VoiceOver):
 *   1) ใช้ plain <div> (ไม่มี <dialog> หรือ role="dialog") เพื่อไม่ให้ iOS VoiceOver อ่านว่า "หน้าต่างโต้ตอบบนเว็บ"
 *   2) ซ่อน #app-screens-root ด้วย display: none หลังย้ายโฟกัสเข้าปุ่มแรกของกลุ่ม เพื่อให้ใน Accessibility Tree
 *      มีเฉพาะปุ่มตัวเลข 24 ปุ่มเท่านั้น ปัดหยุดสุดที่ปุ่มแรกและปุ่มสุดท้าย และทำให้ WebKit (iOS) ปัดได้รวดเร็วไร้การหน่วง
 *   3) ใช้ปุ่ม <button> โหนดเดี่ยวไร้โหนดลูก (<span>) และไม่มีแอนิเมชันวิ่งค้างขณะเล่น
 * - บน Windows (NVDA / JAWS): กดลูกศรขึ้น-ลง เพียงอย่างเดียวเพื่อเลื่อนปุ่มในชุดตัวเลข และกด Enter เพื่อวางตัวเลข
 */
(function () {
  "use strict";

  const PLAYER_BUTTON_COUNT = 24;

  function detectMobileScreenReaderOS() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("mobile") === "1") return true;
      if (params.get("mobile") === "0") return false;
    } catch (_) {}

    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod/i.test(ua)) {
      return true;
    }
    if (
      /Macintosh/i.test(ua) &&
      typeof navigator.maxTouchPoints === "number" &&
      navigator.maxTouchPoints > 1
    ) {
      return true;
    }
    return false;
  }

  class GameManager {
    constructor() {
      const M = window.BingoModules;
      this.isMobileOS = detectMobileScreenReaderOS();

      this.speechSystem = new M.SpeechSystem();
      this.ballDrawSystem = new M.BallDrawSystem();
      this.boardSystem = new M.BoardSystem();
      this.winCheckerSystem = new M.WinCheckerSystem();
      this.botSystem = new M.BotSystem();

      this.howToPlayOpen = false;
      this.eventLogs = [];
      this.currentPlayerCells = [];

      this.navState = {
        zone: "INTRO",
        index: 0,
        slotIndex: 0
      };

      this.turnSystem = new M.TurnSystem({
        isMobileOS: this.isMobileOS,
        ballDrawSystem: this.ballDrawSystem,
        boardSystem: this.boardSystem,
        winCheckerSystem: this.winCheckerSystem,
        botSystem: this.botSystem,
        speechSystem: this.speechSystem,
        onScreenChanged: (meta) => this.handleScreenChanged(meta),
        onStatusUpdated: () => this.renderStatusOnly(),
        onBallCalled: (ball) => this.handleNewBallCalled(ball),
        onBallCallAudioEnded: (ball) => this.handleBallCallAudioEnded(ball),
        onFocusCalledGroup: (ball) => this.focusCalledBallGroup(ball),
        onCellPlaced: (row, col, cell, evalReport) =>
          this.updatePlacedCellInPlace(row, col, cell, evalReport),
        onLogEvent: (msg) => this.addLog(msg)
      });
    }

    init() {
      this._buildPersistentSlotButtons();
      this._bindButtons();
      this._bindKeyboardController();
      this.turnSystem.initPreGame();
    }

    /**
     * สร้างปุ่มถาวร 24 ปุ่มครั้งเดียว โดยบนสมาร์ทโฟนใช้ปุ่ม <button> โหนดเดี่ยวล้วนๆ (ไม่มี <span> ซ้อนด้านใน)
     * เพื่อให้ iOS VoiceOver คำนวณ Accessibility Tree ได้เบาและปัดได้ลื่นที่สุด
     */
    _buildPersistentSlotButtons() {
      const desktopPad = document.getElementById("player-bingo-table");
      const mobilePad = document.getElementById("mobile-popup-cells");
      const mobileScreen = document.getElementById("mobile-column-popup");

      if (mobileScreen) {
        mobileScreen.addEventListener(
          "touchstart",
          () => {
            this.speechSystem.clearMobileAnnouncerIfSettled();
          },
          { passive: true }
        );
      }

      if (desktopPad) {
        desktopPad.innerHTML = "";
        for (let slot = 0; slot < PLAYER_BUTTON_COUNT; slot++) {
          const btn = this._createDesktopSlotButton(slot, slot === 0);
          desktopPad.appendChild(btn);
        }
        desktopPad.addEventListener("click", (e) => {
          const btn = e.target && e.target.closest
            ? e.target.closest("button[data-slot]")
            : null;
          if (!btn) return;
          const slot = parseInt(btn.getAttribute("data-slot") || "0", 10);
          this._focusDesktopSlotButton(slot, false);
          this._activateSlot(slot);
        });
      }

      if (mobilePad) {
        mobilePad.innerHTML = "";
        for (let slot = 0; slot < PLAYER_BUTTON_COUNT; slot++) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = `mobile-slot-${slot}`;
          btn.className = "bingo-cell cell-unmarked";
          btn.setAttribute("data-slot", String(slot));
          mobilePad.appendChild(btn);
        }
        mobilePad.addEventListener("click", (e) => {
          const btn = e.target && e.target.closest
            ? e.target.closest("button[data-slot]")
            : null;
          if (!btn) return;
          const slot = parseInt(btn.getAttribute("data-slot") || "0", 10);
          this.navState.slotIndex = slot;
          this._activateSlot(slot);
        });
      }
    }

    _createDesktopSlotButton(slot, allowNaturalTab) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = `desktop-slot-${slot}`;
      btn.className = "bingo-cell cell-unmarked";
      btn.setAttribute("data-slot", String(slot));
      btn.setAttribute("tabindex", allowNaturalTab ? "0" : "-1");

      const mainSpan = document.createElement("span");
      mainSpan.className = "cell-main-text";
      mainSpan.setAttribute("aria-hidden", "true");

      const subSpan = document.createElement("span");
      subSpan.className = "cell-sub-status";
      subSpan.setAttribute("aria-hidden", "true");

      btn.appendChild(mainSpan);
      btn.appendChild(subSpan);
      return btn;
    }

    _activateSlot(slot) {
      const cell = this.currentPlayerCells[slot];
      if (!cell || typeof cell.number !== "number") return;
      if (this.isMobileOS && this.turnSystem.phase === "ROUND_PLAYING") {
        this._focusMobileSlotButton(slot, false);
        this._setAppRootHiddenForMobileKeypad(true);
      }
      this.turnSystem.playerTryPlaceNumber(cell.number);
    }

    _applyDesktopSlotState(btn, cell, isCompletedLine) {
      if (!btn || !cell) return;
      const code = cell.label;
      const isMarked = Boolean(cell.marked);

      btn.className = isMarked
        ? "bingo-cell cell-marked"
        : "bingo-cell cell-unmarked";
      if (isCompletedLine) {
        btn.classList.add("cell-in-completed-line");
      }

      btn.setAttribute("data-num", String(cell.number));
      btn.setAttribute("aria-label", isMarked ? `select ${code}` : code);

      const mainSpan = btn.querySelector(".cell-main-text");
      const subSpan = btn.querySelector(".cell-sub-status");
      if (mainSpan) {
        mainSpan.textContent = isMarked ? `✓ ${code}` : code;
      }
      if (subSpan) {
        subSpan.textContent = isMarked ? "select" : "";
      }
    }

    _applyMobileSlotState(btn, cell, isCompletedLine) {
      if (!btn || !cell) return;
      const code = cell.label;
      const isMarked = Boolean(cell.marked);

      const nextClass = isMarked
        ? isCompletedLine
          ? "bingo-cell cell-marked cell-in-completed-line"
          : "bingo-cell cell-marked"
        : "bingo-cell cell-unmarked";
      if (btn.className !== nextClass) {
        btn.className = nextClass;
      }

      const spokenText = isMarked ? `select ${code}` : code;
      if (btn.textContent !== spokenText) {
        btn.textContent = spokenText;
      }
      if (btn.getAttribute("aria-label") !== spokenText) {
        btn.setAttribute("aria-label", spokenText);
      }
    }

    refreshAllNumberButtons() {
      const board = this.turnSystem.playerBoard;
      if (!board) return;

      this.currentPlayerCells = this.boardSystem.getSortedPlayerButtons(board);
      const evalRep = this.winCheckerSystem.evaluateBoard(board);

      for (let slot = 0; slot < this.currentPlayerCells.length; slot++) {
        const cell = this.currentPlayerCells[slot];
        const inLine =
          cell.marked &&
          (evalRep.completedRows.includes(cell.row + 1) ||
            evalRep.completedCols.some((cc) => cc.colIndex === cell.col));

        if (!this.isMobileOS) {
          this._applyDesktopSlotState(
            document.getElementById(`desktop-slot-${slot}`),
            cell,
            inLine
          );
        } else {
          this._applyMobileSlotState(
            document.getElementById(`mobile-slot-${slot}`),
            cell,
            inLine
          );
        }
      }
    }

    _getFirstSlotForCategory(category) {
      const idx = this.currentPlayerCells.findIndex(
        (c) => c && c.category === category
      );
      return idx !== -1 ? idx : 0;
    }

    addLog(message) {
      if (
        this.isMobileOS &&
        this.turnSystem &&
        this.turnSystem.phase === "ROUND_PLAYING"
      ) {
        return;
      }
      const clean = String(message).trim();
      if (!clean) return;
      this.eventLogs.push(clean);
      if (this.eventLogs.length > 60) {
        this.eventLogs.shift();
      }
      this._renderLogs();
    }

    _bindButtons() {
      const howToBtn = document.getElementById("how-to-play-btn");
      if (howToBtn) {
        howToBtn.addEventListener("click", () => {
          this.openHowToPlayModal();
        });
      }

      const closeHowToBtn = document.getElementById("close-howto-btn");
      if (closeHowToBtn) {
        closeHowToBtn.addEventListener("click", () => {
          this.closeHowToPlayModal();
        });
      }

      const startBtn = document.getElementById("start-btn");
      if (startBtn) {
        startBtn.addEventListener("click", () => {
          this.speechSystem.unlockAudio();
          this.howToPlayOpen = false;
          const modal = document.getElementById("how-to-play-modal");
          if (modal) modal.classList.add("hidden");
          this.eventLogs = [];
          this._renderLogs();
          this.turnSystem.beginMatchWithStartSound();
        });
      }

      const restartBtn = document.getElementById("restart-btn");
      if (restartBtn) {
        restartBtn.addEventListener("click", () => {
          this.speechSystem.unlockAudio();
          this.eventLogs = [];
          this._renderLogs();
          this.turnSystem.initPreGame();
        });
      }
    }

    openHowToPlayModal() {
      if (this.turnSystem.phase !== "PRE_GAME") return;
      this.howToPlayOpen = true;
      this.speechSystem.clearAnnouncer();

      const introScreen = document.getElementById("intro-screen");
      const modal = document.getElementById("how-to-play-modal");
      if (modal) modal.classList.remove("hidden");

      window.scrollTo(0, 0);
      this._focusListZone("HOWTO", 0);
      if (introScreen) introScreen.classList.add("hidden");
    }

    closeHowToPlayModal() {
      if (!this.howToPlayOpen) return;
      this.howToPlayOpen = false;
      this.speechSystem.clearAnnouncer();

      const modal = document.getElementById("how-to-play-modal");
      const introScreen = document.getElementById("intro-screen");
      if (introScreen && this.turnSystem.phase === "PRE_GAME") {
        introScreen.classList.remove("hidden");
      }

      this._focusListZone("INTRO", 2);
      if (modal) modal.classList.add("hidden");
    }

    _getIntroItems() {
      return [
        document.getElementById("intro-title"),
        document.getElementById("intro-short-desc"),
        document.getElementById("how-to-play-btn"),
        document.getElementById("start-btn")
      ].filter(Boolean);
    }

    _getHowToItems() {
      return [
        document.getElementById("howto-modal-title"),
        document.getElementById("howto-modal-body"),
        document.getElementById("close-howto-btn")
      ].filter(Boolean);
    }

    _getResultItems() {
      return [
        document.getElementById("result-title"),
        document.getElementById("result-message"),
        document.getElementById("restart-btn")
      ].filter(Boolean);
    }

    _getListByZone(zoneName) {
      if (zoneName === "INTRO") return this._getIntroItems();
      if (zoneName === "HOWTO") return this._getHowToItems();
      if (zoneName === "RESULT") return this._getResultItems();
      return [];
    }

    _focusListZone(zoneName, index) {
      const list = this._getListByZone(zoneName);
      if (list.length === 0) return;
      const clamped = Math.max(0, Math.min(list.length - 1, index));
      this.navState.zone = zoneName;
      this.navState.index = clamped;
      list[clamped].focus({ preventScroll: false });
    }

    _focusDesktopSlotButton(slot, forceRefocusEvent = false) {
      if (this.isMobileOS) return false;
      const maxIdx = Math.max(0, this.currentPlayerCells.length - 1);
      const clamped = Math.max(0, Math.min(maxIdx, slot));
      const targetBtn = document.getElementById(`desktop-slot-${clamped}`);
      if (!targetBtn) return false;

      const prevBtn = document.getElementById(
        `desktop-slot-${this.navState.slotIndex}`
      );
      if (prevBtn && prevBtn !== targetBtn) {
        prevBtn.setAttribute("tabindex", "-1");
      }

      this.navState.zone = "KEYPAD";
      this.navState.slotIndex = clamped;
      targetBtn.setAttribute("tabindex", "0");

      if (forceRefocusEvent && document.activeElement === targetBtn) {
        const altSlot = clamped === 0 ? maxIdx : 0;
        const altBtn = document.getElementById(`desktop-slot-${altSlot}`);
        if (altBtn) {
          altBtn.focus({ preventScroll: true });
        }
      }

      targetBtn.scrollIntoView({ block: "nearest" });
      targetBtn.focus({ preventScroll: true });
      return true;
    }

    _focusMobileSlotButton(slot, forceRefocusEvent = false) {
      const maxIdx = Math.max(0, this.currentPlayerCells.length - 1);
      const clamped = Math.max(0, Math.min(maxIdx, slot));
      const targetBtn = document.getElementById(`mobile-slot-${clamped}`);
      if (!targetBtn) return false;

      this.navState.zone = "KEYPAD";
      this.navState.slotIndex = clamped;

      if (forceRefocusEvent && document.activeElement === targetBtn) {
        const altSlot = clamped === 0 ? maxIdx : 0;
        const altBtn = document.getElementById(`mobile-slot-${altSlot}`);
        if (altBtn) {
          altBtn.focus({ preventScroll: true });
        }
      }

      targetBtn.focus({ preventScroll: true });
      return true;
    }

    _bindKeyboardController() {
      this._suppressNativeKbdClickUntil = 0;
      this._enterKeyHeld = false;

      document.addEventListener(
        "click",
        (e) => {
          if (this._suppressNativeKbdClickUntil === 0) return;
          if (
            e.isTrusted &&
            e.detail === 0 &&
            window.performance.now() < this._suppressNativeKbdClickUntil
          ) {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
        },
        true
      );

      document.addEventListener(
        "keypress",
        (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopImmediatePropagation();
          }
        },
        true
      );

      document.addEventListener(
        "keyup",
        (e) => {
          if (e.key === "Enter") {
            this._enterKeyHeld = false;
            e.preventDefault();
            e.stopImmediatePropagation();
          }
        },
        true
      );

      document.addEventListener(
        "keydown",
        (e) => {
          const key = e.key;

          if (key === "Escape" || key === "Esc") {
            if (this.howToPlayOpen) {
              e.preventDefault();
              e.stopImmediatePropagation();
              this.closeHowToPlayModal();
            } else if (
              this.isMobileOS &&
              this.turnSystem.phase === "ROUND_PLAYING"
            ) {
              e.preventDefault();
              e.stopImmediatePropagation();
            }
            return;
          }

          const isArrow =
            key === "ArrowUp" ||
            key === "ArrowDown" ||
            key === "ArrowLeft" ||
            key === "ArrowRight";
          const isEnter = key === "Enter";

          if (!isArrow && !isEnter) return;

          const phase = this.turnSystem.phase;

          if (phase === "STARTING_INTRO") {
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }

          // 1. หน้าต่างอ่านวิธีการเล่น (#how-to-play-modal)
          if (phase === "PRE_GAME" && this.howToPlayOpen) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncListActiveIndex("HOWTO");

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;

              const closeBtn = document.getElementById("close-howto-btn");
              if (document.activeElement === closeBtn) {
                closeBtn.click();
              } else {
                this._focusListZone("HOWTO", 2);
              }
              return;
            }

            if (key === "ArrowDown" || key === "ArrowRight") {
              this._focusListZone("HOWTO", this.navState.index + 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              this._focusListZone("HOWTO", this.navState.index - 1);
            }
            return;
          }

          // 2. หน้าแรกของเกม (#intro-screen)
          if (phase === "PRE_GAME") {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncListActiveIndex("INTRO");

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;

              const howToBtn = document.getElementById("how-to-play-btn");
              const startBtn = document.getElementById("start-btn");

              if (document.activeElement === howToBtn) {
                howToBtn.click();
              } else if (document.activeElement === startBtn) {
                startBtn.click();
              } else {
                this._focusListZone("INTRO", 2);
              }
              return;
            }

            if (key === "ArrowDown" || key === "ArrowRight") {
              this._focusListZone("INTRO", this.navState.index + 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              this._focusListZone("INTRO", this.navState.index - 1);
            }
            return;
          }

          // 3. หน้าสรุปผลการแข่งขัน (#result-screen)
          if (phase === "GAME_OVER") {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncListActiveIndex("RESULT");

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;

              const restartBtn = document.getElementById("restart-btn");
              if (restartBtn) {
                restartBtn.click();
              }
              return;
            }

            if (key === "ArrowDown" || key === "ArrowRight") {
              this._focusListZone("RESULT", this.navState.index + 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              this._focusListZone("RESULT", this.navState.index - 1);
            }
            return;
          }

          const maxSlot = Math.max(0, this.currentPlayerCells.length - 1);

          // 4. โหมดสมาร์ทโฟนกรณีต่อคีย์บอร์ดภายนอก (เลื่อนเฉพาะปุ่มที่มีในชุดตัวเลข หยุดสุดที่ปุ่มแรกและปุ่มสุดท้าย)
          if (this.isMobileOS) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncActiveKeypadSlot("mobile-slot-");

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;
              this._activateSlot(this.navState.slotIndex);
              return;
            }

            if (key === "ArrowRight" || key === "ArrowDown") {
              if (this.navState.slotIndex < maxSlot) {
                this._focusMobileSlotButton(this.navState.slotIndex + 1, false);
              }
            } else if (key === "ArrowLeft" || key === "ArrowUp") {
              if (this.navState.slotIndex > 0) {
                this._focusMobileSlotButton(this.navState.slotIndex - 1, false);
              }
            }
            return;
          }

          // 5. หน้าปุ่มตัวเลขบน Windows (กดเฉพาะลูกศรขึ้น และ ลูกศรลง เท่านั้น และ Enter เพื่อวางตัวเลข)
          e.preventDefault();
          e.stopImmediatePropagation();

          const activeEl = document.activeElement;
          const isFocusedOnDesktopBtn =
            activeEl && activeEl.id && activeEl.id.startsWith("desktop-slot-");

          if (!isFocusedOnDesktopBtn) {
            this._focusDesktopSlotButton(this.navState.slotIndex, false);
            if (isArrow) return;
          } else {
            this._syncActiveKeypadSlot("desktop-slot-");
          }

          if (isEnter) {
            if (e.repeat || this._enterKeyHeld) return;
            this._enterKeyHeld = true;
            this._suppressNativeKbdClickUntil = window.performance.now() + 280;
            this._activateSlot(this.navState.slotIndex);
            return;
          }

          if (key === "ArrowDown") {
            if (this.navState.slotIndex >= maxSlot) return;
            this._focusDesktopSlotButton(this.navState.slotIndex + 1, false);
          } else if (key === "ArrowUp") {
            if (this.navState.slotIndex <= 0) return;
            this._focusDesktopSlotButton(this.navState.slotIndex - 1, false);
          }
        },
        true
      );
    }

    _syncListActiveIndex(zoneName) {
      const list = this._getListByZone(zoneName);
      const idx = list.indexOf(document.activeElement);
      if (idx !== -1) {
        this.navState.zone = zoneName;
        this.navState.index = idx;
      }
    }

    _syncActiveKeypadSlot(prefix) {
      const el = document.activeElement;
      if (!el || !el.id || !el.id.startsWith(prefix)) return;
      const s = parseInt(el.getAttribute("data-slot") || "0", 10);
      if (
        Number.isInteger(s) &&
        s >= 0 &&
        s < Math.max(1, this.currentPlayerCells.length)
      ) {
        this.navState.zone = "KEYPAD";
        this.navState.slotIndex = s;
      }
    }

    /**
     * ซ่อน #app-screens-root ด้วย display: none + aria-hidden + inert ขณะหน้าปุ่มบนสมาร์ทโฟนเปิดอยู่
     * โดยไม่ต้องใช้ <dialog> เพื่อให้ iOS VoiceOver ไม่อ่านคำว่า "หน้าต่างโต้ตอบบนเว็บ" และปัดลื่นไหลไม่หน่วง
     */
    _setAppRootHiddenForMobileKeypad(isHidden) {
      const appRoot = document.getElementById("app-screens-root");
      if (!appRoot) return;
      if (isHidden) {
        appRoot.classList.add("hidden");
        appRoot.inert = true;
        appRoot.setAttribute("inert", "");
        appRoot.setAttribute("aria-hidden", "true");
      } else {
        appRoot.classList.remove("hidden");
        appRoot.inert = false;
        appRoot.removeAttribute("inert");
        appRoot.removeAttribute("aria-hidden");
      }
    }

    _closeMobileKeypadScreen() {
      const mobileScreen = document.getElementById("mobile-column-popup");
      this._setAppRootHiddenForMobileKeypad(false);
      if (mobileScreen) {
        mobileScreen.classList.add("hidden");
      }
    }

    /**
     * เมื่อระบบเริ่มขานตัวเลขใหม่:
     * - อัปเดตหน้าจอและข้อความเลขที่ขานโดย "ยังไม่ย้ายโฟกัส" ในจังหวะนี้
     *   เพื่อไม่ให้ TalkBack / VoiceOver อ่านปุ่มแรกของกลุ่มทับหรือกดเสียง (Audio Ducking) ขณะระบบขานตัวเลขและเล่นเสียง A2/A1
     */
    handleNewBallCalled(ball) {
      if (!ball) return;

      this.speechSystem.clearAnnouncer();

      if (ball.callOrder === 1 || this.currentPlayerCells.length === 0) {
        this.refreshAllNumberButtons();
      }

      if (!this.isMobileOS) {
        return;
      }

      const firstSlotInGroup = this._getFirstSlotForCategory(ball.category);
      const firstCellInGroup = this.currentPlayerCells[firstSlotInGroup];
      const board = this.turnSystem.playerBoard;
      const mobileScreen = document.getElementById("mobile-column-popup");
      const titleEl = document.getElementById("mobile-popup-col-title");
      const metaEl = document.getElementById("mobile-popup-meta");
      if (!board || !mobileScreen) return;

      if (titleEl) {
        const startCode = firstCellInGroup ? firstCellInGroup.label : ball.category;
        titleEl.textContent = `กลุ่ม ${ball.category} (เริ่มที่ ${startCode})`;
      }
      if (metaEl) {
        const evalRep = this.winCheckerSystem.evaluateBoard(board);
        metaEl.textContent = `ขาน: ${ball.displayLabel} | ครบ ${evalRep.totalLines}/2 เส้น`;
      }

      // แสดงหน้าปุ่มตัวเลขบนสมาร์ทโฟนไว้พร้อมใช้งาน โดยยังไม่ย้ายโฟกัสจนกว่าเสียงขานและเสียง A2/A1 จะเล่นจบ
      mobileScreen.classList.remove("hidden");
    }

    /**
     * เรียกทันทีที่เสียงบอกสถานะว่ามีหรือไม่มีตัวเลข (A2 / A1) เล่นจบแล้ว:
     * - ย้ายโฟกัสไปชี้ที่ตัวเลขแรกของกลุ่มที่ระบบขานทันทีโดยไม่ดีเลย์ ทั้งบนสมาร์ทโฟนและบน Windows
     */
    focusCalledBallGroup(ball) {
      if (!ball || this.turnSystem.phase !== "ROUND_PLAYING") return;

      const startingScreen = document.getElementById("starting-screen");
      const firstSlotInGroup = this._getFirstSlotForCategory(ball.category);

      if (!this.isMobileOS) {
        this._focusDesktopSlotButton(firstSlotInGroup, true);
        if (startingScreen) {
          startingScreen.classList.remove("focus-anchor-hold");
          startingScreen.classList.add("hidden");
        }
        return;
      }

      const mobileScreen = document.getElementById("mobile-column-popup");
      if (mobileScreen) {
        mobileScreen.classList.remove("hidden");
      }

      this._focusMobileSlotButton(firstSlotInGroup, true);
      if (startingScreen) {
        startingScreen.classList.remove("focus-anchor-hold");
        startingScreen.classList.add("hidden");
      }
      this._setAppRootHiddenForMobileKeypad(true);
    }

    handleBallCallAudioEnded() {
      // เสียงขานตัวเลขจบแล้ว TurnSystem จะเล่นเสียง A2 หรือ A1 ต่อทันที และเมื่อจบจะเรียก focusCalledBallGroup
    }

    handleScreenChanged(meta) {
      const opts = meta || {};
      const phase = this.turnSystem.phase;

      if (phase !== "PRE_GAME") {
        this.howToPlayOpen = false;
      }

      const introScreen = document.getElementById("intro-screen");
      const howToModal = document.getElementById("how-to-play-modal");
      const startingScreen = document.getElementById("starting-screen");
      const gameScreen = document.getElementById("game-screen");
      const desktopBoardSec = document.getElementById("desktop-board-section");
      const desktopFooterInfo = document.getElementById("desktop-footer-info");
      const resultScreen = document.getElementById("result-screen");

      const showIntro = phase === "PRE_GAME" && !this.howToPlayOpen;
      const showHowTo = phase === "PRE_GAME" && this.howToPlayOpen;
      const showStarting = phase === "STARTING_INTRO";
      const holdStartingFocusAnchor =
        opts.focusTarget === "DEFER_UNTIL_HINT_END" &&
        startingScreen &&
        !startingScreen.classList.contains("hidden");
      const showGame =
        phase !== "PRE_GAME" &&
        phase !== "STARTING_INTRO" &&
        phase !== "GAME_OVER";
      const showResult = phase === "GAME_OVER";

      if (phase !== "ROUND_PLAYING") {
        this._setAppRootHiddenForMobileKeypad(false);
      }

      if (showIntro) introScreen.classList.remove("hidden");
      if (showHowTo && howToModal) howToModal.classList.remove("hidden");
      if (showStarting && startingScreen) {
        startingScreen.classList.remove("focus-anchor-hold");
        startingScreen.classList.remove("hidden");
      }
      if (showGame) gameScreen.classList.remove("hidden");
      if (showResult) resultScreen.classList.remove("hidden");

      if (desktopBoardSec) {
        desktopBoardSec.classList.toggle("hidden", this.isMobileOS);
      }
      if (desktopFooterInfo) {
        desktopFooterInfo.classList.toggle("hidden", this.isMobileOS);
      }

      if (phase === "GAME_OVER") {
        this._renderResultScreen();
      } else if (phase !== "PRE_GAME" && phase !== "STARTING_INTRO") {
        if (opts.rebuildBoard) {
          this.refreshAllNumberButtons();
        }
        if (!this.isMobileOS || phase !== "ROUND_PLAYING") {
          this.renderStatusOnly();
          this._renderLogs();
        }
      }

      if (opts.focusTarget === "INTRO_TOP") {
        window.scrollTo(0, 0);
        this._focusListZone("INTRO", 0);
      } else if (opts.focusTarget === "STARTING_BANNER") {
        const banner = document.getElementById("starting-message");
        if (banner) banner.focus();
      } else if (opts.focusTarget === "INTERMISSION_STATUS") {
        const roundTitle = document.getElementById("round-title");
        if (roundTitle) roundTitle.focus({ preventScroll: true });
      } else if (opts.focusTarget === "RESULT_TOP") {
        window.scrollTo(0, 0);
        this._focusListZone("RESULT", 0);
      }

      if (phase !== "ROUND_PLAYING") {
        const mobileScreen = document.getElementById("mobile-column-popup");
        if (mobileScreen) mobileScreen.classList.add("hidden");
      }

      if (!showIntro) introScreen.classList.add("hidden");
      if (!showHowTo && howToModal) howToModal.classList.add("hidden");
      if (!showStarting && startingScreen) {
        if (holdStartingFocusAnchor) {
          // พักหน้าเตรียมตัวแบบซ่อนสายตาชั่วคราว (ไม่ใช้ display: none) จนกว่าเสียงขานลูกแรกและ A2/A1 จะเล่นจบแล้วย้ายโฟกัสเข้าปุ่ม
          // เพื่อป้องกันไม่ให้เบราว์เซอร์เด้งโฟกัสกลับไปอ่านชื่อหน้าเว็บทับเสียงขานลูกแรก
          startingScreen.classList.add("focus-anchor-hold");
        } else {
          startingScreen.classList.remove("focus-anchor-hold");
          startingScreen.classList.add("hidden");
        }
      }
      if (!showGame) gameScreen.classList.add("hidden");
      if (!showResult) resultScreen.classList.add("hidden");
    }

    _renderResultScreen() {
      const titleEl = document.getElementById("result-title");
      const msgEl = document.getElementById("result-message");
      const ts = this.turnSystem;

      titleEl.textContent = ts.resultTitleText || "";
      msgEl.textContent = ts.resultMessageText || "";
      titleEl.className =
        ts.matchWinner === "PLAYER"
          ? "result-heading result-win"
          : "result-heading result-lose";
    }

    renderStatusOnly() {
      const ts = this.turnSystem;

      if (ts.phase !== "ROUND_PLAYING") {
        this._closeMobileKeypadScreen();
      }

      if (this.isMobileOS && ts.phase === "ROUND_PLAYING") {
        return;
      }

      const roundTitle = document.getElementById("round-title");
      if (roundTitle) {
        const extra =
          ts.currentRound === 3 ? " (รอบตัดสินแชมป์ เสมอกัน 1 ต่อ 1)" : "";
        roundTitle.textContent = `การแข่งขันรอบที่ ${ts.currentRound} จาก 3${extra}`;
      }

      const calledText = document.getElementById("called-ball-text");
      if (calledText) {
        if (ts.currentCalledBall) {
          const haveText = ts.playerHasCurrentBall
            ? "คุณมีตัวเลขนี้"
            : "คุณไม่มีตัวเลขนี้";
          calledText.textContent = `เลขที่ขาน: ${ts.currentCalledBall.displayLabel} (${haveText} | ครั้งที่ ${ts.currentCalledBall.callOrder})`;
        } else {
          calledText.textContent = "เลขที่ขาน: เตรียมพร้อมฟังเสียงขาน...";
        }
      }

      const timerEl = document.getElementById("timer-display");
      if (timerEl) {
        timerEl.textContent =
          ts.phase === "ROUND_PLAYING"
            ? `เวลาวาง: ${ts.secondsRemaining} วินาที`
            : "รอเริ่มขานเลข";
      }

      const scoreLine = document.getElementById("score-status-line");
      if (scoreLine) {
        scoreLine.textContent = `คะแนนรอบ (ชนะ 2 ใน 3): คุณชนะ ${ts.playerRoundWins} รอบ | บอร์ดชนะ ${ts.botRoundWins} รอบ`;
      }

      const botLine = document.getElementById("bot-hidden-status-line");
      if (botLine) {
        const lastAction = ts.botPlacedThisBall
          ? " — บอร์ดเพิ่งวางตัวเลขในรอบขานนี้!"
          : "";
        botLine.textContent = `สถานะคู่แข่ง (บอร์ด): ซ่อนตัวเลขอยู่ (วางตัวเลขแล้ว ${ts.botTotalPlacedInRound} ช่อง${lastAction})`;
      }

      if (ts.playerBoard) {
        const evalRep = this.winCheckerSystem.evaluateBoard(ts.playerBoard);
        const lineBadge = document.getElementById("player-line-status");
        if (lineBadge) {
          lineBadge.textContent =
            evalRep.totalLines === 1
              ? "ทำครบแล้ว 1 / 2 เส้น (ขาดอีก 1 เส้นจะชนะรอบนี้!)"
              : `ทำครบแล้ว ${evalRep.totalLines} / 2 เส้น`;
        }
      }

      const liveEl = document.getElementById("live-status-display");
      if (liveEl) {
        liveEl.textContent = ts.lastOutcomeSummary;
      }
    }

    updatePlacedCellInPlace(row, col, cell, evalReport) {
      if (!cell || this.currentPlayerCells.length === 0) return;

      if (this.isMobileOS && this.turnSystem.currentCalledBall) {
        const metaEl = document.getElementById("mobile-popup-meta");
        if (metaEl) {
          metaEl.textContent = `ขาน: ${this.turnSystem.currentCalledBall.displayLabel} | ครบ ${evalReport.totalLines}/2 เส้น`;
        }
      }

      for (let slot = 0; slot < this.currentPlayerCells.length; slot++) {
        const slotCell = this.currentPlayerCells[slot];
        if (!slotCell) continue;
        const inLine =
          slotCell.marked &&
          (evalReport.completedRows.includes(slotCell.row + 1) ||
            evalReport.completedCols.some((cc) => cc.colIndex === slotCell.col));

        if (slotCell.number === cell.number || inLine) {
          if (!this.isMobileOS) {
            this._applyDesktopSlotState(
              document.getElementById(`desktop-slot-${slot}`),
              slotCell,
              inLine
            );
          } else {
            this._applyMobileSlotState(
              document.getElementById(`mobile-slot-${slot}`),
              slotCell,
              inLine
            );
          }
        }
      }
    }

    _renderLogs() {
      const box = document.getElementById("battle-log");
      if (!box) return;
      box.innerHTML = "";
      for (const msg of this.eventLogs) {
        const p = document.createElement("p");
        p.className = "log-item";
        p.textContent = msg;
        box.appendChild(p);
      }
      box.scrollTop = box.scrollHeight;
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.GameManager = GameManager;

  window.addEventListener("DOMContentLoaded", () => {
    const manager = new GameManager();
    window.bingoGame = manager;
    manager.init();
  });
})();
