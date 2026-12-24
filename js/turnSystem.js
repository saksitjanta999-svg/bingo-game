/**
 * ระบบจัดการรอบการแข่งขันและระบบขานตัวเลข (TurnSystem)
 * - กดเริ่มเกม -> เล่นซาว Start game พร้อมแสดงข้อความ "เตรียมตัว" ให้ Screen Reader อ่าน
 * - เมื่อซาว Start game จบและเข้าสู่ตาราง (Focus Mode) ระบบจะขานตัวเลขแรกทันทีด้วยไฟล์เสียงใน Audio/calls/
 * - มีเวลาประมาณ 10 วินาทีต่อหมายเลข เมื่อครบ 10 วินาทีระบบขานตัวเลขถัดไปทันที
 * - แข่งขันระบบชนะ 2 ใน 3 รอบ:
 *   - รอบที่ยังไม่ตัดสินแชมป์รวม (รอบที่ 1 หรือ รอบที่ 2 ที่เสมอกัน 1-1):
 *     - ผู้เล่นชนะรอบ -> เล่นซาว Win 1.wav
 *     - ผู้เล่นแพ้รอบ -> เล่นซาว No2.wav
 *   - รอบที่ตัดสินผลแพ้ชนะรวมแล้ว (ชนะ/แพ้ 2 รอบติดในรอบ 2 หรือจบรอบตัดสินที่ 3):
 *     - ไม่เล่น Win 1 หรือ No2 ซ้ำ แต่เข้าหน้าสรุปเกมและเล่นซาว Win.mp3 หรือ Lose.mp3 ทันที
 */
(function () {
  "use strict";

  const CALL_WINDOW_SECONDS = 20;
  const CALL_WINDOW_MS = CALL_WINDOW_SECONDS * 1000;
  const FOCUS_LEAD_BEFORE_CALL_MS = 300;

  class TurnSystem {
    constructor(deps) {
      this.ballDrawSystem = deps.ballDrawSystem;
      this.boardSystem = deps.boardSystem;
      this.winCheckerSystem = deps.winCheckerSystem;
      this.botSystem = deps.botSystem;
      this.speechSystem = deps.speechSystem;

      this.isMobileOS = Boolean(deps.isMobileOS);
      this.onScreenChanged = deps.onScreenChanged || function () {};
      this.onStatusUpdated = deps.onStatusUpdated || function () {};
      this.onBallCalled = deps.onBallCalled || function () {};
      this.onBallCallAudioEnded = deps.onBallCallAudioEnded || function () {};
      this.onCellPlaced = deps.onCellPlaced || function () {};
      this.onLogEvent = deps.onLogEvent || function () {};

      // PRE_GAME | STARTING_INTRO | ROUND_READY | ROUND_PLAYING | ROUND_INTERMISSION | GAME_OVER
      this.phase = "PRE_GAME";
      this.matchToken = 0;
      this.roundToken = 0;

      this.currentRound = 1;
      this.maxRounds = 3;
      this.playerRoundWins = 0;
      this.botRoundWins = 0;

      this.playerBoard = null;
      this.botBoard = null;

      this.currentCalledBall = null;
      this.secondsRemaining = CALL_WINDOW_SECONDS;
      this.playerHasCurrentBall = false;
      this.playerPlacedThisBall = false;
      this.botPlacedThisBall = false;
      this.botTotalPlacedInRound = 1;

      this._ballTimeoutId = null;
      this._callLeadTimeoutId = null;
      this._countdownIntervalId = null;
      this._botTimeoutId = null;
      this._deckPreloadedForRound1 = false;

      this.matchWinner = null; // "PLAYER" | "BOT" | null
      this.resultTitleText = "";
      this.resultMessageText = "";
      this.lastOutcomeSummary = "ยังไม่ได้เริ่มเกม";
    }

    _clearRoundTimers() {
      if (this._callLeadTimeoutId) {
        window.clearTimeout(this._callLeadTimeoutId);
        this._callLeadTimeoutId = null;
      }
      if (this._ballTimeoutId) {
        window.clearTimeout(this._ballTimeoutId);
        this._ballTimeoutId = null;
      }
      if (this._countdownIntervalId) {
        window.clearInterval(this._countdownIntervalId);
        this._countdownIntervalId = null;
      }
      if (this._botTimeoutId) {
        window.clearTimeout(this._botTimeoutId);
        this._botTimeoutId = null;
      }
    }

    initPreGame() {
      this.matchToken++;
      this.roundToken++;
      this._clearRoundTimers();
      this.speechSystem.stopAllAudio();
      this.speechSystem.clearAnnouncer();

      this.phase = "PRE_GAME";
      this.currentRound = 1;
      this.playerRoundWins = 0;
      this.botRoundWins = 0;
      this.currentCalledBall = null;
      this.secondsRemaining = CALL_WINDOW_SECONDS;
      this.matchWinner = null;
      this.resultTitleText = "";
      this.resultMessageText = "";
      this.lastOutcomeSummary = "หน้าแรกเกมบิงโก";

      this.playerBoard = this.boardSystem.createBoard("player", "ผู้เล่น");
      this.botBoard = this.boardSystem.createBoard("bot", "บอร์ด");

      // ให้ด้านบนสุดมีเฉพาะชื่อเกม และไม่ประกาศข้อความ "กลับสู่หน้าจอหลัก" ซ้ำซ้อน
      this.onScreenChanged({
        rebuildBoard: false,
        focusTarget: "INTRO_TOP"
      });
    }

    /**
     * เมื่อกดปุ่ม "เข้าใจแล้ว เริ่มเกมบิงโก":
     * - แสดงข้อความ "เตรียมตัว" และให้โปรแกรม Screen Reader อ่านคำว่า "เตรียมตัว"
     * - เล่นซาว Start game จนจบ
     * - เมื่อเข้าสู่ตาราง Focus Mode แล้ว ให้ระบบขานตัวเลขแรกไปเลยทันที
     */
    async beginMatchWithStartSound() {
      if (this.phase === "STARTING_INTRO") return;
      const mToken = ++this.matchToken;
      this._clearRoundTimers();
      this.speechSystem.unlockAudio();
      this.speechSystem.stopAllAudio();

      this.currentRound = 1;
      this.playerRoundWins = 0;
      this.botRoundWins = 0;
      this.matchWinner = null;
      this.currentCalledBall = null;

      // เตรียมลำดับเลขที่จะขานของรอบที่ 1 และพรีโหลดเสียงขานเข้า RAM ล่วงหน้าระหว่างที่เพลง Start game กำลังเล่น
      this.ballDrawSystem.reset();
      this._deckPreloadedForRound1 = true;
      this.speechSystem.preloadBallCalls(
        this.ballDrawSystem.peekUpcomingCodes(8)
      );

      this.phase = "STARTING_INTRO";
      this.lastOutcomeSummary = "เตรียมตัว";
      this.onScreenChanged({
        rebuildBoard: false,
        focusTarget: "STARTING_BANNER"
      });

      // ให้โปรแกรม Screen Reader อ่านคำว่า "เตรียมตัว" ขณะซาว Start game กำลังเล่น
      window.setTimeout(() => {
        if (this.matchToken === mToken) {
          this.speechSystem.announce("เตรียมตัว", false);
        }
      }, 80);

      await this.speechSystem.playSound("startGame", true);
      if (this.matchToken !== mToken) return;

      // เปิดเพลงพื้นหลัง Sound game ความดัง 15% แล้วเข้าสู่รอบที่ 1 และขานตัวเลขแรกทันที
      this.speechSystem.startBackgroundMusic();
      await this.startRound(1, mToken, true);
    }

    /**
     * เริ่มรอบการแข่งขัน (รอบที่ 1 ขานตัวเลขแรกทันทีหลังเข้า Focus Mode)
     */
    async startRound(roundNum, mToken, callImmediately) {
      if (mToken !== this.matchToken) return;
      this._clearRoundTimers();
      const rToken = ++this.roundToken;

      this.currentRound = roundNum;
      if (roundNum === 1 && this._deckPreloadedForRound1) {
        this._deckPreloadedForRound1 = false;
      } else {
        this.ballDrawSystem.reset();
      }
      this.speechSystem.preloadBallCalls(
        this.ballDrawSystem.peekUpcomingCodes(8)
      );
      this.playerBoard = this.boardSystem.createBoard("player", "ผู้เล่น");
      this.botBoard = this.boardSystem.createBoard("bot", "บอร์ด");
      this.currentCalledBall = null;
      this.secondsRemaining = CALL_WINDOW_SECONDS;
      this.playerHasCurrentBall = false;
      this.playerPlacedThisBall = false;
      this.botPlacedThisBall = false;
      this.botTotalPlacedInRound = 1;

      this.lastOutcomeSummary = `รอบที่ ${roundNum} จาก 3`;
      this.onLogEvent(`=== เริ่มรอบที่ ${roundNum} จาก 3 ===`);

      if (callImmediately) {
        this.phase = "ROUND_PLAYING";
        if (this.isMobileOS) {
          // บนสมาร์ทโฟน เปิดป๊อปอัพปุ่มตัวเลขและชี้โฟกัสไปที่ตัวเลขแรกของกลุ่มที่ขานก่อนซ่อนหน้าเตรียมตัว
          this._callNextBall(mToken, rToken);
          this.onScreenChanged({
            rebuildBoard: true,
            focusTarget: "NONE"
          });
          return;
        }

        // บน Windows แสดงหน้าปุ่มตัวเลข B1-O75 แล้วขานตัวเลขแรกพร้อมชี้โฟกัสไปยังตัวเลขแรกของกลุ่มนั้นทันที
        this.onScreenChanged({
          rebuildBoard: true,
          focusTarget: "NONE"
        });
        this._callNextBall(mToken, rToken);
        return;
      } else {
        this.phase = "ROUND_READY";
        this.onScreenChanged({
          rebuildBoard: true,
          focusTarget: "INTERMISSION_STATUS"
        });
        const nextRoundNotice =
          roundNum === 3
            ? "เริ่มรอบตัดสินที่ 3"
            : `เริ่มรอบที่ ${roundNum}`;
        this.speechSystem.announce(nextRoundNotice);
        await this.speechSystem.waitMs(1800);
      }

      if (this.matchToken !== mToken || this.roundToken !== rToken) return;
      this.phase = "ROUND_PLAYING";
      this._callNextBall(mToken, rToken);
    }

    /**
     * ขานตัวเลขถัดไปด้วยไฟล์เสียงที่ตัดต่อจาก bingo_B1_to_O75_5s และจับเวลา 10 วินาที
     */
    _callNextBall(mToken, rToken) {
      if (
        this.matchToken !== mToken ||
        this.roundToken !== rToken ||
        this.phase !== "ROUND_PLAYING"
      ) {
        return;
      }

      this._clearRoundTimers();

      if (this.ballDrawSystem.isDeckEmpty()) {
        const pEval = this.winCheckerSystem.evaluateBoard(this.playerBoard);
        const bEval = this.winCheckerSystem.evaluateBoard(this.botBoard);
        const winner = pEval.totalLines >= bEval.totalLines ? "PLAYER" : "BOT";
        const rep = winner === "PLAYER" ? pEval : bEval;
        this._handleRoundEnd(winner, rep, mToken, rToken);
        return;
      }

      const ball = this.ballDrawSystem.callNextNumber();
      this.speechSystem.preloadBallCalls(
        this.ballDrawSystem.peekUpcomingCodes(6)
      );
      this.currentCalledBall = ball;
      this.secondsRemaining = CALL_WINDOW_SECONDS;
      this.playerHasCurrentBall = Boolean(
        this.boardSystem.findUnmarkedCell(this.playerBoard, ball.number)
      );
      this.playerPlacedThisBall = false;
      this.botPlacedThisBall = false;

      const availabilityNote = this.playerHasCurrentBall
        ? "คุณมีตัวเลขนี้"
        : "คุณไม่มีตัวเลขนี้";
      this.lastOutcomeSummary = `ขานตัวเลข ${ball.displayLabel} (${availabilityNote})`;
      this.onLogEvent(
        `ขานตัวเลขครั้งที่ ${ball.callOrder}: ${ball.displayLabel} — ${availabilityNote}`
      );
      // ชี้โฟกัสไปที่ตัวเลขแรกของกลุ่มที่ระบบขานทันที (เช่น ขานกลุ่ม N -> ชี้ที่ N31) ทั้งบน Windows และสมาร์ทโฟน
      this.onBallCalled(ball);
      if (!this.isMobileOS) {
        this.onStatusUpdated();
      }

      const startCallVoice = () => {
        if (
          this.matchToken !== mToken ||
          this.roundToken !== rToken ||
          this.phase !== "ROUND_PLAYING" ||
          !this.currentCalledBall ||
          this.currentCalledBall.number !== ball.number
        ) {
          return;
        }

        // เล่นไฟล์เสียงขานตัวเลข (เช่น Audio/calls/N38.mp3) และเมื่ออ่านจบแล้วจึงเล่น A2 (มีเลข) หรือ A1 (ไม่มีเลข)
        this.speechSystem.playBallCall(
          ball.displayLabel,
          `ขานตัวเลข ${ball.spokenLabel}`,
          () => {
            if (
              this.matchToken === mToken &&
              this.roundToken === rToken &&
              this.phase === "ROUND_PLAYING" &&
              this.currentCalledBall &&
              this.currentCalledBall.number === ball.number
            ) {
              if (!this.playerPlacedThisBall) {
                this.speechSystem.playPlayerHaveStatusSound(
                  this.playerHasCurrentBall
                );
              }
              this.onBallCallAudioEnded(ball);
            }
          }
        );
      };

      // บนสมาร์ทโฟน (iOS / Android) ไม่รัน setInterval แก้ไข DOM ทุก 1 วินาที เพื่อให้ VoiceOver ปัดลื่นไหลไม่หน่วง
      if (!this.isMobileOS) {
        this._countdownIntervalId = window.setInterval(() => {
          if (
            this.matchToken !== mToken ||
            this.roundToken !== rToken ||
            this.phase !== "ROUND_PLAYING"
          ) {
            return;
          }
          this.secondsRemaining = Math.max(0, this.secondsRemaining - 1);
          this.onStatusUpdated();
        }, 1000);
      }

      // จับเวลา 20 วินาทีเต็ม เมื่อครบ 20 วินาทีระบบจะขานตัวเลขใหม่ทันที
      this._ballTimeoutId = window.setTimeout(() => {
        if (
          this.matchToken !== mToken ||
          this.roundToken !== rToken ||
          this.phase !== "ROUND_PLAYING"
        ) {
          return;
        }
        this._callNextBall(mToken, rToken);
      }, CALL_WINDOW_MS);

      // ตรวจสอบว่าบอร์ดมีเลขนี้หรือไม่ หากมี บอร์ดจะใช้เวลาหาแล้ววางพร้อมเสียง Yes.mp3 (หลังเสียงขานและเสียง A1/A2 จบแล้ว)
      const botPlan = this.botSystem.planPlacementForCalledBall(
        this.botBoard,
        ball.number,
        this.boardSystem
      );

      if (botPlan) {
        this._botTimeoutId = window.setTimeout(() => {
          if (
            this.matchToken !== mToken ||
            this.roundToken !== rToken ||
            this.phase !== "ROUND_PLAYING" ||
            !this.currentCalledBall ||
            this.currentCalledBall.number !== ball.number
          ) {
            return;
          }

          const placed = this.boardSystem.placeCell(
            this.botBoard,
            botPlan.row,
            botPlan.col
          );
          if (placed) {
            this.botPlacedThisBall = true;
            this.botTotalPlacedInRound = this.botBoard.placedCount;
            this.speechSystem.playPlacementSound(false);
            if (!this.isMobileOS) {
              this.onLogEvent("บอร์ดวางตัวเลขลงในรอบนี้แล้ว 1 ช่อง");
              this.onStatusUpdated();
            }

            const botEval = this.winCheckerSystem.evaluateBoard(this.botBoard);
            if (botEval.isWinner) {
              this._handleRoundEnd("BOT", botEval, mToken, rToken);
            }
          }
        }, botPlan.delayMs + FOCUS_LEAD_BEFORE_CALL_MS);
      }

      // เว้นจังหวะสั้นๆ หลังย้ายโฟกัสไปปุ่มแรกของกลุ่ม เพื่อให้เสียงอ่านชื่อปุ่มแรกไม่ตีกับเสียงขานตัวเลข
      this._callLeadTimeoutId = window.setTimeout(
        startCallVoice,
        FOCUS_LEAD_BEFORE_CALL_MS
      );
    }

    /**
     * เมื่อผู้เล่นกด Enter หรือแตะสองครั้งบนปุ่มตัวเลข (1 ถึง 75 คือ B1 ถึง O75)
     */
    playerTryPlaceNumber(number) {
      if (this.phase !== "ROUND_PLAYING" || !this.currentCalledBall) {
        return;
      }

      const num = Number(number);
      if (!Number.isInteger(num) || num < 1 || num > 75 || !this.playerBoard) {
        return;
      }

      const category = this.ballDrawSystem.getCategoryForNumber(num);
      const codeLabel = `${category}${num}`;
      const activeBall = this.currentCalledBall;

      const existingCell = this.boardSystem.findCellByNumber(this.playerBoard, num);
      if (existingCell && existingCell.marked) {
        this.speechSystem.announce(`select ${codeLabel}`, false);
        return;
      }

      if (num !== activeBall.number) {
        const wrongMsg = `นี่ไม่ใช่ตัวเลขที่ขาน ตอนนี้ระบบกำลังขานเลข ${activeBall.displayLabel}`;
        this.lastOutcomeSummary = wrongMsg;
        if (!this.isMobileOS) {
          this.onStatusUpdated();
        }
        this.speechSystem.announce(wrongMsg, !this.isMobileOS);
        return;
      }

      if (!existingCell) {
        const missingMsg = `คุณไม่มีเลข ${activeBall.displayLabel} ในชุดตัวเลขรอบนี้`;
        this.lastOutcomeSummary = missingMsg;
        if (!this.isMobileOS) {
          this.onStatusUpdated();
        }
        this.speechSystem.announce(missingMsg, !this.isMobileOS);
        return;
      }

      const placedOk = this.boardSystem.placeCell(
        this.playerBoard,
        existingCell.row,
        existingCell.col
      );
      if (!placedOk) return;

      this.playerPlacedThisBall = true;
      this.speechSystem.playPlacementSound(true);

      const playerEval = this.winCheckerSystem.evaluateBoard(this.playerBoard);
      this.onCellPlaced(existingCell.row, existingCell.col, existingCell, playerEval);
      this.onLogEvent(`คุณกดวางตัวเลข ${existingCell.label} สำเร็จ`);
      this.onStatusUpdated();

      if (playerEval.isWinner) {
        this._handleRoundEnd("PLAYER", playerEval, this.matchToken, this.roundToken);
        return;
      }

      if (playerEval.totalLines === 1 && !this.playerBoard.announcedOneLine) {
        this.playerBoard.announcedOneLine = true;
        const msg = `select ${existingCell.label} ครบ 1 เส้นแล้ว เหลืออีก 1 เส้นเพื่อชนะรอบนี้`;
        this.lastOutcomeSummary = msg;
        this.onStatusUpdated();
        this.speechSystem.announce(msg, !this.isMobileOS);
      } else {
        const msg = `select ${existingCell.label}`;
        this.lastOutcomeSummary = msg;
        this.onStatusUpdated();
        this.speechSystem.announce(msg, !this.isMobileOS);
      }
    }

    /**
     * จัดการเมื่อจบรอบการแข่งขัน:
     * - หากยังไม่ได้ผู้ชนะครบ 2 ใน 3 รอบ:
     *   - ผู้เล่นชนะรอบ -> เล่น Win 1.wav
     *   - ผู้เล่นแพ้รอบ -> เล่น No2.wav
     * - หากได้ผู้ชนะครบ 2 ใน 3 รอบแล้ว (ชนะ/แพ้ 2 รอบติดกัน หรือจบรอบที่ 3):
     *   - ข้ามเสียงจบรอบ (ไม่เล่น No2 หรือ Win 1) และไปหน้าสรุปผลเล่น Lose.mp3 หรือ Win.mp3 ทันที!
     */
    async _handleRoundEnd(roundWinner, winReport, mToken, rToken) {
      if (this.matchToken !== mToken || this.roundToken !== rToken) return;
      if (this.phase !== "ROUND_PLAYING") return;

      this._clearRoundTimers();
      this.speechSystem.stopBallCallAudio();
      this.phase = "ROUND_INTERMISSION";
      this.roundToken++;

      const finishedRound = this.currentRound;
      if (roundWinner === "PLAYER") {
        this.playerRoundWins++;
      } else {
        this.botRoundWins++;
      }

      const isMatchDecided =
        this.playerRoundWins >= 2 || this.botRoundWins >= 2;

      if (isMatchDecided) {
        const overallWinner = this.playerRoundWins >= 2 ? "PLAYER" : "BOT";
        this._showMatchResultScreen(overallWinner, winReport, finishedRound, mToken);
        return;
      }

      // กรณียังต้องแข่งรอบถัดไป (จบรอบที่ 1 หรือจบรอบที่ 2 เสมอกัน 1 ต่อ 1)
      const roundSfxKey = roundWinner === "PLAYER" ? "win1" : "no2";
      let intermissionMsg = "";

      if (
        finishedRound === 2 &&
        this.playerRoundWins === 1 &&
        this.botRoundWins === 1
      ) {
        if (roundWinner === "PLAYER") {
          intermissionMsg =
            "บิงโก คุณชนะในรอบที่ 2 ต่างฝ่ายต่างชนะคนละ 1 รอบ เสมอกัน 1 ต่อ 1 ต้องไปตัดสินในรอบที่ 3";
        } else {
          intermissionMsg =
            "บอร์ดวางครบสองเส้นก่อน คุณแพ้ในรอบที่ 2 ต่างฝ่ายต่างชนะคนละ 1 รอบ เสมอกัน 1 ต่อ 1 ต้องไปตัดสินในรอบที่ 3";
        }
      } else {
        if (roundWinner === "PLAYER") {
          intermissionMsg = `บิงโก คุณชนะในรอบที่ ${finishedRound} คะแนนตอนนี้ คุณ ${this.playerRoundWins} บอร์ด ${this.botRoundWins} เตรียมเข้าสู่รอบที่ ${finishedRound + 1}`;
        } else {
          intermissionMsg = `บอร์ดวางครบสองเส้นก่อน คุณแพ้ในรอบที่ ${finishedRound} คะแนนตอนนี้ คุณ ${this.playerRoundWins} บอร์ด ${this.botRoundWins} เตรียมเข้าสู่รอบที่ ${finishedRound + 1}`;
        }
      }

      this.lastOutcomeSummary = intermissionMsg;
      this.onLogEvent(intermissionMsg);
      if (this.isMobileOS) {
        this.onScreenChanged({
          rebuildBoard: false,
          focusTarget: "INTERMISSION_STATUS"
        });
      } else {
        this.onStatusUpdated();
      }
      this.speechSystem.announce(intermissionMsg);

      await Promise.all([
        this.speechSystem.playSound(roundSfxKey, true),
        this.speechSystem.waitMs(5200)
      ]);
      if (this.matchToken !== mToken) return;

      await this.startRound(finishedRound + 1, mToken, false);
    }

    _showMatchResultScreen(overallWinner, lastWinReport, finishedRound, mToken) {
      if (this.matchToken !== mToken) return;
      this.speechSystem.stopBackgroundMusic();
      this.speechSystem.stopBallCallAudio();
      // ล้างข้อความใน live region ออกทั้งหมด เพื่อไม่ให้มีรายละเอียดไปซ้ำซ้อนอยู่เหนือหัวข้อผลแพ้ชนะ
      this.speechSystem.clearAnnouncer();

      this.phase = "GAME_OVER";
      this.matchWinner = overallWinner;

      if (overallWinner === "PLAYER") {
        this.resultTitleText = "คุณชนะการแข่งขัน";
        if (this.botRoundWins === 0) {
          this.resultMessageText = `ยอดเยี่ยมมาก! คุณเอาชนะบอร์ด 2 รอบติดกัน (คะแนน ${this.playerRoundWins} ต่อ ${this.botRoundWins} รอบ) ปิดเกมด้วย${lastWinReport.winPatternDescription} คว้าแชมป์บิงโกไปครอง!`;
        } else {
          this.resultMessageText = `สุดยอด! คุณเฉือนเอาชนะบอร์ดในรอบตัดสินที่ ${finishedRound} (คะแนนรวม ${this.playerRoundWins} ต่อ ${this.botRoundWins} รอบ) ปิดเกมด้วย${lastWinReport.winPatternDescription} คว้าแชมป์บิงโกไปครอง!`;
        }
        this.onScreenChanged({
          rebuildBoard: false,
          focusTarget: "RESULT_TOP"
        });
        this.speechSystem.playSound("win", false);
      } else {
        this.resultTitleText = "คุณพ่ายแพ้การแข่งขัน";
        if (this.playerRoundWins === 0) {
          this.resultMessageText = `บอร์ดวางตัวเลขครบ 2 เส้นก่อนและชนะ 2 รอบติดกัน (คะแนน ${this.playerRoundWins} ต่อ ${this.botRoundWins} รอบ) ลองแก้มือใหม่อีกครั้งในรอบหน้านะ`;
        } else {
          this.resultMessageText = `น่าเสียดาย! บอร์ดชิงวางตัวเลขครบ 2 เส้นก่อนในรอบตัดสินที่ ${finishedRound} (คะแนนรวม ${this.playerRoundWins} ต่อ ${this.botRoundWins} รอบ) ลองท้าดวลใหม่อีกครั้งนะ`;
        }
        this.onScreenChanged({
          rebuildBoard: false,
          focusTarget: "RESULT_TOP"
        });
        this.speechSystem.playSound("lose", false);
      }
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.TurnSystem = TurnSystem;
})();
