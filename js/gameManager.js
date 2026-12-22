/**
 * ระบบจัดการเกมและระบบควบคุมสำหรับ Screen Reader ทุกแพลตฟอร์ม (GameManager)
 * - บน Windows (NVDA / JAWS): คงโครงสร้างและการควบคุมเดิมไว้ 100% ทุกประการ
 * - บนสมาร์ทโฟน (Android TalkBack / iOS VoiceOver):
 *   เมื่อระบบขานตัวเลขในคอลัมน์ใด จะแสดงหน้าต่างป๊อปอัพเฉพาะคอลัมน์นั้นขึ้นมาเท่านั้น
 *   (คอลัมน์ก่อนหน้าจะหายไปทันที) ให้ผู้เล่นปัดซ้ายหรือปัดขวาเพื่อสำรวจตัวเลขทั้ง 5 ช่องในคอลัมน์นั้น
 *   และแตะสองครั้งเพื่อวางตัวเลข
 * - หน้าสรุปเกม: ด้านบนสุดมีเฉพาะหัวข้อผลแพ้หรือชนะ ต่อลงมาเป็นรายละเอียด และปุ่มเล่นใหม่อีกครั้ง
 * - เมื่อกดเล่นใหม่อีกครั้ง: ด้านบนสุดของหน้าแรกมีเฉพาะชื่อเกม ไม่ประกาศข้อความ "กลับสู่หน้าจอหลัก"
 */
(function () {
  "use strict";

  const CATEGORY_TO_COL = { B: 0, I: 1, N: 2, G: 3, O: 4 };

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
      this.speechSystem = new M.SpeechSystem();
      this.ballDrawSystem = new M.BallDrawSystem();
      this.boardSystem = new M.BoardSystem();
      this.winCheckerSystem = new M.WinCheckerSystem();
      this.botSystem = new M.BotSystem();

      this.isMobileOS = detectMobileScreenReaderOS();
      this.howToPlayOpen = false;
      this.activeMobileColIndex = null;
      this.eventLogs = [];

      this.navState = {
        zone: "INTRO", // "INTRO" | "HOWTO" | "STARTING" | "BOARD" | "RESULT"
        index: 0,
        row: 2,
        col: 2
      };

      this.turnSystem = new M.TurnSystem({
        ballDrawSystem: this.ballDrawSystem,
        boardSystem: this.boardSystem,
        winCheckerSystem: this.winCheckerSystem,
        botSystem: this.botSystem,
        speechSystem: this.speechSystem,
        onScreenChanged: (meta) => this.handleScreenChanged(meta),
        onStatusUpdated: () => this.renderStatusOnly(),
        onBallCalled: (ball) => this.handleNewBallCalled(ball),
        onBallCallAudioEnded: (ball) => this.handleBallCallAudioEnded(ball),
        onCellPlaced: (row, col, cell, evalReport) =>
          this.updatePlacedCellInPlace(row, col, cell, evalReport),
        onLogEvent: (msg) => this.addLog(msg)
      });
    }

    init() {
      this._bindButtons();
      this._bindKeyboardController();
      this.turnSystem.initPreGame();
    }

    addLog(message) {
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
      if (introScreen) introScreen.classList.add("hidden");
      if (modal) modal.classList.remove("hidden");

      window.scrollTo(0, 0);
      this._focusListZone("HOWTO", 0);
    }

    closeHowToPlayModal() {
      if (!this.howToPlayOpen) return;
      this.howToPlayOpen = false;
      this.speechSystem.clearAnnouncer();

      const modal = document.getElementById("how-to-play-modal");
      const introScreen = document.getElementById("intro-screen");
      if (modal) modal.classList.add("hidden");
      if (introScreen && this.turnSystem.phase === "PRE_GAME") {
        introScreen.classList.remove("hidden");
      }

      this._focusListZone("INTRO", 2);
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

    _focusBoardCell(row, col) {
      if (this.isMobileOS) return false;
      const cellEl = document.getElementById(`cell-player-${row}-${col}`);
      if (!cellEl) return false;

      this.navState.zone = "BOARD";
      this.navState.row = row;
      this.navState.col = col;

      document
        .querySelectorAll("#player-bingo-table [data-cell='true']")
        .forEach((el) => {
          el.setAttribute("tabindex", el === cellEl ? "0" : "-1");
        });
      cellEl.setAttribute("tabindex", "0");
      cellEl.focus({ preventScroll: false });
      return true;
    }

    _bindKeyboardController() {
      this._suppressNativeKbdClickUntil = 0;
      this._enterKeyHeld = false;

      document.addEventListener(
        "click",
        (e) => {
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

          // 4. กรณีโหมดสมาร์ทโฟนและผู้เล่นต่อคีย์บอร์ดภายนอก (เลื่อนเฉพาะ 5 ปุ่มในป๊อปอัพคอลัมน์ปัจจุบัน)
          if (this.isMobileOS) {
            const popupBtns = Array.from(
              document.querySelectorAll("#mobile-popup-cells button")
            );
            if (popupBtns.length === 0) return;

            e.preventDefault();
            e.stopImmediatePropagation();

            let idx = popupBtns.indexOf(document.activeElement);
            if (idx === -1) idx = 0;

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;
              popupBtns[idx].click();
              return;
            }

            if (key === "ArrowRight" || key === "ArrowDown") {
              if (idx < popupBtns.length - 1) {
                popupBtns[idx + 1].focus();
              }
            } else if (key === "ArrowLeft" || key === "ArrowUp") {
              if (idx > 0) {
                popupBtns[idx - 1].focus();
              }
            }
            return;
          }

          // 5. หน้ากระดานแข่งขันหลักบน Windows / Desktop (คงเดิม 100%)
          e.preventDefault();
          e.stopImmediatePropagation();

          const activeEl = document.activeElement;
          const isFocusedOnBoardCell =
            activeEl && activeEl.id && activeEl.id.startsWith("cell-player-");

          if (!isFocusedOnBoardCell) {
            this._focusBoardCell(this.navState.row, this.navState.col);
            if (isArrow) return;
          } else {
            this._syncBoardActiveCoords();
          }

          if (isEnter) {
            if (e.repeat || this._enterKeyHeld) return;
            this._enterKeyHeld = true;
            this._suppressNativeKbdClickUntil = window.performance.now() + 280;

            this.turnSystem.playerTryPlaceCell(this.navState.row, this.navState.col);
            return;
          }

          const { row, col } = this.navState;

          if (key === "ArrowLeft") {
            if (col === 0) return;
            this._focusBoardCell(row, col - 1);
          } else if (key === "ArrowRight") {
            if (col === 4) return;
            this._focusBoardCell(row, col + 1);
          } else if (key === "ArrowUp") {
            if (row === 0) return;
            this._focusBoardCell(row - 1, col);
          } else if (key === "ArrowDown") {
            if (row === 4) return;
            this._focusBoardCell(row + 1, col);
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

    _syncBoardActiveCoords() {
      const el = document.activeElement;
      if (!el || !el.id || !el.id.startsWith("cell-player-")) return;
      const r = parseInt(el.getAttribute("data-row") || "2", 10);
      const c = parseInt(el.getAttribute("data-col") || "2", 10);
      this.navState.zone = "BOARD";
      this.navState.row = r;
      this.navState.col = c;
    }

    /**
     * ซ่อนหรือเปิดการเข้าถึงพื้นหลังบนสมาร์ทโฟน เพื่อให้ขณะป๊อปอัพคอลัมน์เปิดอยู่
     * การปัดซ้าย-ขวาของ Android TalkBack และ iOS VoiceOver จะอ่านเฉพาะตัวเลขในป๊อปอัพของคอลัมน์ปัจจุบันเท่านั้น
     */
    _setMobilePopupBackdropIsolation(isPopupOpen) {
      const bgInfo = document.getElementById("game-background-info");
      const footerInfo = document.getElementById("desktop-footer-info");
      if (bgInfo) {
        if (isPopupOpen) bgInfo.setAttribute("aria-hidden", "true");
        else bgInfo.removeAttribute("aria-hidden");
      }
      if (footerInfo) {
        if (isPopupOpen) footerInfo.setAttribute("aria-hidden", "true");
        else footerInfo.removeAttribute("aria-hidden");
      }
    }

    _hideMobileColumnPopup() {
      const popup = document.getElementById("mobile-column-popup");
      const cellsBox = document.getElementById("mobile-popup-cells");
      if (popup) popup.classList.add("hidden");
      if (cellsBox) cellsBox.innerHTML = "";
      this.activeMobileColIndex = null;
      this._setMobilePopupBackdropIsolation(false);
    }

    /**
     * บนสมาร์ทโฟน: เมื่อระบบขานตัวเลขใหม่ ให้ลบคอลัมน์ก่อนหน้าออกทันที
     * และแสดงหน้าต่างป๊อปอัพเฉพาะคอลัมน์ปัจจุบันที่กำลังขานอยู่เท่านั้น (5 ตัวเลขของคอลัมน์นั้น)
     */
    handleNewBallCalled(ball) {
      if (!this.isMobileOS || !ball) return;

      const board = this.turnSystem.playerBoard;
      const popup = document.getElementById("mobile-column-popup");
      const popupCard = document.getElementById("mobile-popup-card");
      const titleEl = document.getElementById("mobile-popup-col-title");
      const cellsBox = document.getElementById("mobile-popup-cells");
      if (!board || !popup || !titleEl || !cellsBox) return;

      const colIdx = CATEGORY_TO_COL[ball.category];
      if (typeof colIdx !== "number") return;

      this.activeMobileColIndex = colIdx;

      // ล้างป๊อปอัพคอลัมน์ก่อนหน้าออกทั้งหมด ให้เหลือเฉพาะคอลัมน์ที่กำลังขานปัจจุบันเท่านั้น
      cellsBox.innerHTML = "";
      titleEl.textContent = `คอลัมน์ ${ball.category}`;
      popup.setAttribute("aria-label", `คอลัมน์ ${ball.category}`);

      const evalRep = this.winCheckerSystem.evaluateBoard(board);

      for (let r = 0; r < 5; r++) {
        const cell = board.grid[r][colIdx];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = `cell-player-${r}-${colIdx}`;
        btn.setAttribute("data-cell", "true");
        btn.setAttribute("data-row", String(r));
        btn.setAttribute("data-col", String(colIdx));

        const inLine =
          evalRep.completedRows.includes(r + 1) ||
          evalRep.completedCols.some((cc) => cc.colIndex === colIdx);

        this._populateCellContent(btn, cell, inLine);

        btn.addEventListener("click", () => {
          this.turnSystem.playerTryPlaceCell(r, colIdx);
        });

        cellsBox.appendChild(btn);
      }

      this._setMobilePopupBackdropIsolation(true);
      popup.classList.remove("hidden");

      // รีเซ็ตแอนิเมชันเด้งป๊อปอัพเล็กน้อยเมื่อเปลี่ยนคอลัมน์ใหม่
      if (popupCard) {
        popupCard.style.animation = "none";
        void popupCard.offsetWidth;
        popupCard.style.animation = "";
      }

      this._updateMobilePopupMeta();
    }

    /**
     * เมื่อเสียงขานตัวเลข (เช่น B12.mp3) พูดจบ ให้ย้ายโฟกัสเข้าสู่ช่องแรกของป๊อปอัพคอลัมน์นั้นอัตโนมัติ
     * (หากผู้เล่นยังไม่ได้เริ่มปัดเข้าไปเองก่อน) เพื่อให้ปัดซ้าย-ขวาหาเลขต่อได้ทันทีโดยไม่ทับเสียงขาน
     */
    handleBallCallAudioEnded(ball) {
      if (!this.isMobileOS || !ball) return;
      if (this.turnSystem.phase !== "ROUND_PLAYING") return;

      const popup = document.getElementById("mobile-column-popup");
      const cellsBox = document.getElementById("mobile-popup-cells");
      if (!popup || popup.classList.contains("hidden") || !cellsBox) return;

      if (popup.contains(document.activeElement)) {
        return;
      }

      const firstBtn = cellsBox.querySelector("button");
      if (firstBtn) {
        firstBtn.focus({ preventScroll: true });
      }
    }

    _updateMobilePopupMeta() {
      if (!this.isMobileOS) return;
      const metaEl = document.getElementById("mobile-popup-meta");
      if (!metaEl) return;
      const ts = this.turnSystem;
      const ballLabel = ts.currentCalledBall ? ts.currentCalledBall.displayLabel : "—";
      const evalRep = ts.playerBoard
        ? this.winCheckerSystem.evaluateBoard(ts.playerBoard)
        : { totalLines: 0 };
      metaEl.textContent = `ขาน: ${ballLabel} | เวลา: ${ts.secondsRemaining} วินาที | ครบ ${evalRep.totalLines}/2 เส้น`;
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

      introScreen.classList.toggle(
        "hidden",
        phase !== "PRE_GAME" || this.howToPlayOpen
      );
      if (howToModal) {
        howToModal.classList.toggle(
          "hidden",
          !(phase === "PRE_GAME" && this.howToPlayOpen)
        );
      }
      startingScreen.classList.toggle("hidden", phase !== "STARTING_INTRO");
      gameScreen.classList.toggle(
        "hidden",
        phase === "PRE_GAME" || phase === "STARTING_INTRO" || phase === "GAME_OVER"
      );
      resultScreen.classList.toggle("hidden", phase !== "GAME_OVER");

      // บนสมาร์ทโฟนซ่อนตารางเต็ม 5x5 และใช้เฉพาะป๊อปอัพคอลัมน์ปัจจุบัน; บน Windows แสดงตาราง 5x5 ตามเดิม
      if (desktopBoardSec) {
        desktopBoardSec.classList.toggle("hidden", this.isMobileOS);
      }
      if (desktopFooterInfo) {
        desktopFooterInfo.classList.toggle("hidden", this.isMobileOS);
      }

      if (phase !== "ROUND_PLAYING") {
        this._hideMobileColumnPopup();
      }

      if (phase === "GAME_OVER") {
        this._renderResultScreen();
      } else if (phase !== "PRE_GAME" && phase !== "STARTING_INTRO") {
        if (opts.rebuildBoard && !this.isMobileOS) {
          this.buildPlayerBoardTable();
        }
        this.renderStatusOnly();
        this._renderLogs();
      }

      if (opts.focusTarget === "INTRO_TOP") {
        window.scrollTo(0, 0);
        this._focusListZone("INTRO", 0);
      } else if (opts.focusTarget === "STARTING_BANNER") {
        const banner = document.getElementById("starting-message");
        if (banner) banner.focus();
      } else if (opts.focusTarget === "BOARD_CENTER") {
        if (!this.isMobileOS) {
          this._focusBoardCell(2, 2);
        }
      } else if (opts.focusTarget === "RESULT_TOP") {
        window.scrollTo(0, 0);
        this._focusListZone("RESULT", 0);
      }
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
        this._hideMobileColumnPopup();
      } else {
        this._updateMobilePopupMeta();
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
          calledText.textContent = `เลขที่ขาน: ${ts.currentCalledBall.displayLabel} (ครั้งที่ ${ts.currentCalledBall.callOrder})`;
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
        botLine.textContent = `สถานะคู่แข่ง (บอร์ด): ซ่อนตัวเลขอยู่ (วางตัวเลขบนกระดานแล้ว ${ts.botTotalPlacedInRound} ช่อง${lastAction})`;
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

    _formatCellAriaLabel(cell) {
      if (cell.marked) {
        return `select ${cell.label}`;
      }
      return cell.label;
    }

    _populateCellContent(cellEl, cell, isCompletedLine) {
      cellEl.className = cell.marked
        ? "bingo-cell cell-marked"
        : "bingo-cell cell-unmarked";
      if (isCompletedLine) {
        cellEl.classList.add("cell-in-completed-line");
      }

      const spokenText = this._formatCellAriaLabel(cell);
      cellEl.setAttribute("aria-label", spokenText);

      if (cell.marked) {
        cellEl.innerHTML = `<span class="sr-only">select </span><span class="cell-main-text"><span aria-hidden="true">✓ </span>${cell.label}</span><span class="cell-sub-status" aria-hidden="true">select</span>`;
      } else {
        cellEl.innerHTML = `<span class="cell-main-text">${cell.label}</span>`;
      }
    }

    /**
     * ตาราง 5x5 บน Windows / Desktop (คงเดิม 100%)
     */
    buildPlayerBoardTable() {
      const gridContainer = document.getElementById("player-bingo-table");
      const board = this.turnSystem.playerBoard;
      if (!gridContainer || !board) return;

      gridContainer.innerHTML = "";
      const evalRep = this.winCheckerSystem.evaluateBoard(board);

      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const cell = board.grid[r][c];
          const cellDiv = document.createElement("div");
          cellDiv.id = `cell-player-${r}-${c}`;
          cellDiv.setAttribute("data-cell", "true");
          cellDiv.setAttribute("data-row", String(r));
          cellDiv.setAttribute("data-col", String(c));
          cellDiv.setAttribute("tabindex", r === 2 && c === 2 ? "0" : "-1");

          const inLine =
            evalRep.completedRows.includes(r + 1) ||
            evalRep.completedCols.some((cc) => cc.colIndex === c);

          this._populateCellContent(cellDiv, cell, inLine);

          cellDiv.addEventListener("click", () => {
            this._focusBoardCell(r, c);
            this.turnSystem.playerTryPlaceCell(r, c);
          });

          gridContainer.appendChild(cellDiv);
        }
      }
    }

    updatePlacedCellInPlace(row, col, cell, evalReport) {
      const board = this.turnSystem.playerBoard;
      if (!board) return;

      if (this.isMobileOS) {
        if (this.activeMobileColIndex !== col) return;
        for (let r = 0; r < 5; r++) {
          const btn = document.getElementById(`cell-player-${r}-${col}`);
          if (!btn) continue;
          const cellObj = board.grid[r][col];
          const inLine =
            evalReport.completedRows.includes(r + 1) ||
            evalReport.completedCols.some((cc) => cc.colIndex === col);
          if (r === row || inLine) {
            this._populateCellContent(btn, cellObj, inLine);
          }
        }
        return;
      }

      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const cellEl = document.getElementById(`cell-player-${r}-${c}`);
          if (!cellEl) continue;
          const cellObj = board.grid[r][c];
          const inLine =
            evalReport.completedRows.includes(r + 1) ||
            evalReport.completedCols.some((cc) => cc.colIndex === c);
          if ((r === row && c === col) || inLine) {
            this._populateCellContent(cellEl, cellObj, inLine);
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
