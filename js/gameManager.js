/**
 * ระบบจัดการเกมและระบบควบคุมคีย์บอร์ดสำหรับ Screen Reader (GameManager)
 * - ช่องที่วางตัวเลขแล้วจะอ่านว่า "select <รหัสตัวเลข>" เช่น "select B2" (ช่องที่ยังไม่วางอ่าน "B2")
 * - เมื่อกดปุ่มลูกศรขึ้น-ลง-ซ้าย-ขวา ชนขอบตารางท้ายคอลัมน์หรือท้ายแถว ระบบจะเงียบทันที (ไม่อ่านข้อความใดๆ)
 *   เพื่อให้ผู้เล่นรู้ได้ทันทีว่าอยู่ขอบสุดของตารางแล้ว
 */
(function () {
  "use strict";

  const COL_HEADERS = [
    { code: "B", range: "1 ถึง 15" },
    { code: "I", range: "16 ถึง 30" },
    { code: "N", range: "31 ถึง 45" },
    { code: "G", range: "46 ถึง 60" },
    { code: "O", range: "61 ถึง 75" }
  ];

  class GameManager {
    constructor() {
      const M = window.BingoModules;
      this.speechSystem = new M.SpeechSystem();
      this.ballDrawSystem = new M.BallDrawSystem();
      this.boardSystem = new M.BoardSystem();
      this.winCheckerSystem = new M.WinCheckerSystem();
      this.botSystem = new M.BotSystem();

      this.eventLogs = [];

      this.navState = {
        zone: "INTRO",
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
        onCellPlaced: (row, col, cell, evalReport) =>
          this.updatePlacedCellInPlace(row, col, cell, evalReport),
        onLogEvent: (msg) => this.addLog(msg)
      });
    }

    init() {
      this._bindButtons();
      this._bindKeyboardController();
      this.turnSystem.initPreGame(false);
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
      const startBtn = document.getElementById("start-btn");
      if (startBtn) {
        startBtn.addEventListener("click", () => {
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
          this.turnSystem.initPreGame(true);
        });
      }
    }

    _getIntroItems() {
      return [
        document.getElementById("intro-title"),
        document.getElementById("intro-rules"),
        document.getElementById("start-btn")
      ].filter(Boolean);
    }

    _getResultItems() {
      return [
        document.getElementById("result-title"),
        document.getElementById("result-message"),
        document.getElementById("restart-btn")
      ].filter(Boolean);
    }

    _focusIntroOrResultItem(zoneName, index) {
      const list =
        zoneName === "INTRO" ? this._getIntroItems() : this._getResultItems();
      if (list.length === 0) return;
      const clamped = Math.max(0, Math.min(list.length - 1, index));
      this.navState.zone = zoneName;
      this.navState.index = clamped;
      list[clamped].focus({ preventScroll: false });
    }

    _focusBoardCell(row, col) {
      const cellEl = document.getElementById(`cell-player-${row}-${col}`);
      if (!cellEl) return false;

      this.navState.zone = "BOARD";
      this.navState.row = row;
      this.navState.col = col;

      document.querySelectorAll("#player-bingo-table [data-cell='true']").forEach((el) => {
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

          // 1. หน้าอธิบายเกม (#intro-screen)
          if (phase === "PRE_GAME") {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncIntroResultActiveIndex("INTRO");

            if (isEnter) {
              if (e.repeat || this._enterKeyHeld) return;
              this._enterKeyHeld = true;
              this._suppressNativeKbdClickUntil = window.performance.now() + 280;

              const startBtn = document.getElementById("start-btn");
              if (document.activeElement === startBtn) {
                startBtn.click();
              } else {
                this._focusIntroOrResultItem("INTRO", 2);
              }
              return;
            }

            if (key === "ArrowDown" || key === "ArrowRight") {
              this._focusIntroOrResultItem("INTRO", this.navState.index + 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              this._focusIntroOrResultItem("INTRO", this.navState.index - 1);
            }
            return;
          }

          // 2. หน้าสรุปผลการแข่งขัน (#result-screen)
          if (phase === "GAME_OVER") {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._syncIntroResultActiveIndex("RESULT");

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
              this._focusIntroOrResultItem("RESULT", this.navState.index + 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              this._focusIntroOrResultItem("RESULT", this.navState.index - 1);
            }
            return;
          }

          // 3. หน้ากระดานแข่งขันหลัก (#game-screen)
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

          // เลื่อนลูกศรบนตาราง 5x5:
          // เมื่ออยู่ที่ขอบตารางแล้วกดไปทางขอบเดิม ให้เงียบสนิท (ไม่ย้ายโฟกัสและไม่อ่านข้อความใดๆ)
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

    _syncIntroResultActiveIndex(zoneName) {
      const list =
        zoneName === "INTRO" ? this._getIntroItems() : this._getResultItems();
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

    handleScreenChanged(meta) {
      const opts = meta || {};
      const phase = this.turnSystem.phase;

      const introScreen = document.getElementById("intro-screen");
      const startingScreen = document.getElementById("starting-screen");
      const gameScreen = document.getElementById("game-screen");
      const resultScreen = document.getElementById("result-screen");

      introScreen.classList.toggle("hidden", phase !== "PRE_GAME");
      startingScreen.classList.toggle("hidden", phase !== "STARTING_INTRO");
      gameScreen.classList.toggle(
        "hidden",
        phase === "PRE_GAME" || phase === "STARTING_INTRO" || phase === "GAME_OVER"
      );
      resultScreen.classList.toggle("hidden", phase !== "GAME_OVER");

      if (phase === "GAME_OVER") {
        this._renderResultScreen();
      } else if (phase !== "PRE_GAME" && phase !== "STARTING_INTRO") {
        if (opts.rebuildBoard) {
          this.buildPlayerBoardTable();
        }
        this.renderStatusOnly();
        this._renderLogs();
      }

      if (opts.focusTarget === "INTRO_TOP") {
        window.scrollTo(0, 0);
        this._focusIntroOrResultItem("INTRO", 0);
      } else if (opts.focusTarget === "INTRO_START_BTN") {
        this._focusIntroOrResultItem("INTRO", 2);
      } else if (opts.focusTarget === "STARTING_BANNER") {
        const banner = document.getElementById("starting-message");
        if (banner) banner.focus();
      } else if (opts.focusTarget === "BOARD_CENTER") {
        this._focusBoardCell(2, 2);
      } else if (opts.focusTarget === "RESULT_RESTART_BTN") {
        this._focusIntroOrResultItem("RESULT", 2);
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

    /**
     * กำหนดคำอ่านสำหรับ Screen Reader:
     * - หากช่องนั้นวางตัวเลขแล้ว ให้อ่าน "select <ตัวเลข>" เช่น "select B2" หรือ "select FREE"
     * - หากยังไม่วาง ให้อ่านเฉพาะตัวเลข เช่น "B2"
     */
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

    buildPlayerBoardTable() {
      const gridContainer = document.getElementById("player-bingo-table");
      const board = this.turnSystem.playerBoard;
      if (!gridContainer || !board) return;

      gridContainer.innerHTML = "";
      const evalRep = this.winCheckerSystem.evaluateBoard(board);

      // สร้างช่อง 5x5 แบบ CSS Grid โดยไม่ใช้ <table> หรือ role="grid"
      // เพื่อไม่ให้ Screen Reader อ่านพิกัดแถวหรือคอลัมน์ (เช่น "แถว 2 row 3") พ่วงท้ายตัวเลข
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

      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const td = document.getElementById(`cell-player-${r}-${c}`);
          if (!td) continue;
          const cellObj = board.grid[r][c];
          const inLine =
            evalReport.completedRows.includes(r + 1) ||
            evalReport.completedCols.some((cc) => cc.colIndex === c);
          if ((r === row && c === col) || inLine) {
            this._populateCellContent(td, cellObj, inLine);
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
