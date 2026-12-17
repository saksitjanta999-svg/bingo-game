/**
 * ระบบตรวจสอบชัยชนะ (WinCheckerSystem)
 * - ใช้กติกา DOUBLE LINE BINGO: ต้องทำเครื่องหมายครบ 2 เส้นภายในกระดานใบเดียวกัน
 * - รูปแบบที่อนุญาต:
 *   1) แนวนอน 2 แถว
 *   2) แนวตั้ง 2 คอลัมน์
 *   3) แนวนอน 1 แถว และแนวตั้ง 1 คอลัมน์
 * - ห้ามนำช่องที่ทำเครื่องหมายจากคนละกระดานมารวมกัน และไม่นับแนวทแยง
 */
(function () {
  "use strict";

  const COL_LETTERS = ["B", "I", "N", "G", "O"];

  class WinCheckerSystem {
    /**
     * ประเมินผลกระดาน 1 ใบอย่างละเอียด
     */
    evaluateBoard(board) {
      const completedRows = []; // 1-based row numbers
      const completedCols = []; // { index, letter }
      const nearRows = []; // แถวที่ขาดอีก 1 ช่อง
      const nearCols = []; // คอลัมน์ที่ขาดอีก 1 ช่อง

      // ตรวจสอบแนวนอนทั้ง 5 แถว
      for (let r = 0; r < 5; r++) {
        let markedInRow = 0;
        const missingCells = [];
        for (let c = 0; c < 5; c++) {
          if (board.grid[r][c].marked) {
            markedInRow++;
          } else {
            missingCells.push(board.grid[r][c]);
          }
        }
        if (markedInRow === 5) {
          completedRows.push(r + 1);
        } else if (markedInRow === 4) {
          nearRows.push({ row: r + 1, missingCell: missingCells[0] });
        }
      }

      // ตรวจสอบแนวตั้งทั้ง 5 คอลัมน์ (B, I, N, G, O)
      for (let c = 0; c < 5; c++) {
        let markedInCol = 0;
        const missingCells = [];
        for (let r = 0; r < 5; r++) {
          if (board.grid[r][c].marked) {
            markedInCol++;
          } else {
            missingCells.push(board.grid[r][c]);
          }
        }
        if (markedInCol === 5) {
          completedCols.push({ colIndex: c, letter: COL_LETTERS[c] });
        } else if (markedInCol === 4) {
          nearCols.push({
            colIndex: c,
            letter: COL_LETTERS[c],
            missingCell: missingCells[0]
          });
        }
      }

      const totalLines = completedRows.length + completedCols.length;
      const isWinner = totalLines >= 2;

      let winPatternDescription = "";
      if (isWinner) {
        if (completedRows.length >= 2 && completedCols.length === 0) {
          winPatternDescription = `แนวนอน 2 แถว (แถวที่ ${completedRows.slice(0, 2).join(" และ ")})`;
        } else if (completedCols.length >= 2 && completedRows.length === 0) {
          winPatternDescription = `แนวตั้ง 2 คอลัมน์ (คอลัมน์ ${completedCols
            .slice(0, 2)
            .map((x) => x.letter)
            .join(" และ ")})`;
        } else {
          winPatternDescription = `แนวนอน ${completedRows.length} แถว (แถวที่ ${completedRows.join(
            ", "
          )}) และแนวตั้ง ${completedCols.length} คอลัมน์ (คอลัมน์ ${completedCols
            .map((x) => x.letter)
            .join(", ")})`;
        }
      }

      return {
        boardId: board.id,
        boardNumber: board.boardNumber,
        boardTitle: board.title,
        completedRows,
        completedCols,
        nearRows,
        nearCols,
        totalLines,
        linesRemainingToWin: Math.max(0, 2 - totalLines),
        isWinner,
        winPatternDescription
      };
    }

    /**
     * ตรวจสอบทั้ง 3 กระดานของฝ่ายใดฝ่ายหนึ่ง (โดยแยกตรวจทีละกระดาน ห้ามรวมข้ามกระดาน)
     */
    evaluateSideBoards(boards) {
      const boardReports = boards.map((b) => this.evaluateBoard(b));
      const winningReport = boardReports.find((r) => r.isWinner) || null;

      // ตรวจหากระดานที่เพิ่งทำสำเร็จครบ 1 เส้นเป็นครั้งแรก (เหลืออีก 1 แถว/คอลัมน์เพื่อชนะ)
      const newlyOneLineBoards = [];
      for (let i = 0; i < boards.length; i++) {
        if (boardReports[i].totalLines === 1 && !boards[i].announcedOneLine) {
          boards[i].announcedOneLine = true;
          newlyOneLineBoards.push(boardReports[i]);
        }
      }

      return {
        hasWon: Boolean(winningReport),
        winningReport,
        newlyOneLineBoards,
        boardReports
      };
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.WinCheckerSystem = WinCheckerSystem;
})();
