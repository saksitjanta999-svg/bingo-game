/**
 * ระบบจัดการเกมและระบบควบคุมคีย์บอร์ด/ทัชสกรีนสำหรับ Screen Reader ทุกแพลตฟอร์ม (GameManager)
 * - บน Windows (NVDA / JAWS): คงโครงสร้าง CSS Grid + role="application" เดิมไว้ 100%
 *   อ่านเฉพาะตัวเลข (เช่น "B5") หรือ "select B5" โดยไม่อ่านเลขแถว/เลขคอลัมน์ และเงียบสนิทเมื่อชนขอบตาราง
 * - บนสมาร์ทโฟน Android (TalkBack) และ iOS/iPadOS (VoiceOver):
 *   สร้างกระดานเป็น HTML <table> 5 แถว x 5 คอลัมน์ พร้อมปุ่ม <button> ในแต่ละช่อง <td>
 *   เพื่อให้ 1 นิ้วปัดซ้าย-ขวาสลับคอลัมน์ และ 1 นิ้วปัดขึ้น-ลงสำรวจตัวเลขในคอลัมน์นั้นๆ ได้ตามธรรมชาติ
 * - หน้าแรกออกแบบคลีน กระชับ พร้อมปุ่ม "อ่านวิธีการเล่น" เปิดหน้าต่างคำอธิบาย (ปิดได้ด้วยปุ่มปิด หรือกดปุ่ม Esc)
 */
(function () {
  "use strict";

  /**
   * ตรวจสอบว่าเป็นระบบปฏิบัติการสมาร์ทโฟน/แท็บเล็ต (Android หรือ iOS/iPadOS) หรือไม่
   * (บน Windows ทุกเครื่องจะได้ค่า false เสมอ เพื่อรักษาการทำงานบน Windows เดิมไว้ 100%)
   */
  function detectMobileScreenReaderOS() {
    // รองรับ query ?mobile=1 สำหรับการจำลองทดสอบบน Browser
    try {
      const params = new URLSearchParams(window.location.search || "");
      if (params.get("mobile") === "1") return true;
      if (params.get("mobile") === "0") return false;
    } catch (_) {}

    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod/i.test(ua)) {
      return true;
    }
    // iPadOS 13+ รายงานตัวเป็น Macintosh ที่มี multi-touch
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
          this.turnSystem.initPreGame(true);
        });
      }
    }

    /**
     * เปิดหน้าต่างอ่านวิธีการเล่น (ซ่อนหน้าแรกชั่วคราวเพื่อไม่ให้การปัดนิ้วบนสมาร์ทโฟนทะลุไปด้านหลัง)
     */
    openHowToPlayModal() {
      if (this.turnSystem.phase !== "PRE_GAME") return;
      this.howToPlayOpen = true;

      const introScreen = document.getElementById("intro-screen");
      const modal = document.getElementById("how-to-play-modal");
      if (introScreen) introScreen.classList.add("hidden");
      if (modal) modal.classList.remove("hidden");

      window.scrollTo(0, 0);
      this._focusListZone("HOWTO", 0);
    }

    /**
     * ปิดหน้าต่างวิธีการเล่น และกลับมายังหน้าแรกของเกมที่ปุ่ม "อ่านวิธีการเล่น"
     */
    closeHowToPlayModal() {
      if (!this.howToPlayOpen) return;
      this.howToPlayOpen = false;

      const modal = document.getElementById("how-to-play-modal");
      const introScreen = document.getElementById("intro-screen");
      if (modal) modal.classList.add("hidden");
      if (introScreen && this.turnSystem.phase === "PRE_GAME") {
        introScreen.classList.remove("hidden");
      }

      // กลับมาโฟกัสที่ปุ่ม "อ่านวิธีการเล่น" บนหน้าแรก (เลื่อนลงอีก 1 ครั้งจะเป็นปุ่ม "เข้าใจแล้ว เริ่มเกมบิงโก")
      this._focusListZone("INTRO", 2);
      this.speechSystem.announce("กลับสู่หน้าแรกของเกม", false);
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
      const cellEl = document.getElementById(`cell-player-${row}-${col}`);
      if (!cellEl) return false;

      this.navState.zone = "BOARD";
      this.navState.row = row;
      this.navState.col = col;

      // บน Windows ใช้ roving tabindex ตามเดิม; บนสมาร์ทโฟนปล่อยให้ <button> ทุกช่องโฟกัสด้วยการปัดนิ้วได้อิสระ
      if (!this.isMobileOS) {
        document
          .querySelectorAll("#player-bingo-table [data-cell='true']")
          .forEach((el) => {
            el.setAttribute("tabindex", el === cellEl ? "0" : "-1");
          });
        cellEl.setAttribute("tabindex", "0");
      }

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

          // รองรับปุ่ม Esc (Escape) เพื่อปิดหน้าต่างวิธีการเล่นได้ทันที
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

          // 1. กรณีเปิดหน้าต่างอ่านวิธีการเล่นอยู่ (#how-to-play-modal)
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
                // หากโฟกัสอยู่ที่หัวข้อหรือคำอธิบายย่อ กด Enter จะเลื่อนลงมาที่ปุ่มอ่านวิธีการเล่น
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

          // 4. หน้ากระดานแข่งขันหลัก (#game-screen)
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

          // เลื่อนลูกศรบนตาราง 5x5: เมื่อชนขอบตารางให้เงียบสนิท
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
        this._focusListZone("INTRO", 0);
      } else if (opts.focusTarget === "INTRO_START_BTN") {
        this._focusListZone("INTRO", 3);
      } else if (opts.focusTarget === "STARTING_BANNER") {
        const banner = document.getElementById("starting-message");
        if (banner) banner.focus();
      } else if (opts.focusTarget === "BOARD_CENTER") {
        this._focusBoardCell(2, 2);
      } else if (opts.focusTarget === "RESULT_RESTART_BTN") {
        this._focusListZone("RESULT", 2);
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
     * สร้างกระดาน 5x5 ของผู้เล่นตามระบบปฏิบัติการ:
     * - Windows: ใช้ CSS Grid + role="application" เดิม 100% (ไม่อ่านเลขแถว/เลขคอลัมน์)
     * - Android / iOS: ใช้ Semantic HTML <table> 5x5 พร้อม <button> ในแต่ละ <td>
     *   เพื่อให้ 1 นิ้วปัดซ้าย-ขวาสลับคอลัมน์ และ 1 นิ้วปัดขึ้น-ลงสำรวจตัวเลขในคอลัมน์นั้นๆ ได้โดยตรง
     */
    buildPlayerBoardTable() {
      const mount = document.getElementById("player-bingo-mount");
      const visualColHeaders = document.querySelector(".bingo-col-headers");
      const board = this.turnSystem.playerBoard;
      if (!mount || !board) return;

      mount.innerHTML = "";
      const evalRep = this.winCheckerSystem.evaluateBoard(board);

      if (this.isMobileOS) {
        if (visualColHeaders) {
          visualColHeaders.classList.add("hidden");
        }

        const table = document.createElement("table");
        table.id = "player-bingo-table";
        table.className = "bingo-mobile-table";
        table.setAttribute("role", "table");
        table.setAttribute("aria-label", "กระดานบิงโก");

        // ใส่ <th scope="col"> สั้นๆ (B I N G O) เพื่อให้ Safari (iOS VoiceOver) และ Chrome (Android TalkBack)
        // รับรู้ว่าเป็น Data Table เต็มรูปแบบ รองรับ 1 นิ้วปัดขึ้น-ลงเพื่อไล่ตัวเลขในคอลัมน์เดิมทันที
        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");
        for (const code of ["B", "I", "N", "G", "O"]) {
          const th = document.createElement("th");
          th.scope = "col";
          th.textContent = code;
          headTr.appendChild(th);
        }
        thead.appendChild(headTr);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        for (let r = 0; r < 5; r++) {
          const tr = document.createElement("tr");
          for (let c = 0; c < 5; c++) {
            const cell = board.grid[r][c];
            const td = document.createElement("td");

            const btn = document.createElement("button");
            btn.type = "button";
            btn.id = `cell-player-${r}-${c}`;
            btn.setAttribute("data-cell", "true");
            btn.setAttribute("data-row", String(r));
            btn.setAttribute("data-col", String(c));

            const inLine =
              evalRep.completedRows.includes(r + 1) ||
              evalRep.completedCols.some((cc) => cc.colIndex === c);

            this._populateCellContent(btn, cell, inLine);

            btn.addEventListener("click", () => {
              this.navState.zone = "BOARD";
              this.navState.row = r;
              this.navState.col = c;
              this.turnSystem.playerTryPlaceCell(r, c);
            });

            td.appendChild(btn);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        mount.appendChild(table);
        return;
      }

      // โหมด Windows / Desktop (คงเดิม 100% ไม่อ่านเลขแถว/เลขคอลัมน์)
      if (visualColHeaders) {
        visualColHeaders.classList.remove("hidden");
      }
      const gridContainer = document.createElement("div");
      gridContainer.id = "player-bingo-table";
      gridContainer.className = "bingo-css-grid";
      gridContainer.setAttribute("role", "application");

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
      mount.appendChild(gridContainer);
    }

    updatePlacedCellInPlace(row, col, cell, evalReport) {
      const board = this.turnSystem.playerBoard;
      if (!board) return;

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
