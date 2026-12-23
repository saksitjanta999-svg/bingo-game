/**
 * ระบบกระดาน 5x5 (BoardSystem)
 * - สร้างกระดาน Bingo ขนาด 5 แถว x 5 คอลัมน์ (B, I, N, G, O) ฝ่ายละ 1 กระดานต่อรอบ
 * - ตัวเลขของแต่ละแถวในคอลัมน์จะถูกสุ่มและสลับลำดับกัน (ไม่เรียงจากน้อยไปมาก)
 *   เพื่อเพิ่มความท้าทายในการเลื่อนหาตัวเลข เช่น คอลัมน์ B อาจเรียงเป็น B5, B1, B7, B9, B3 เป็นต้น
 * - ช่องตรงกลางของคอลัมน์ N (แถวที่ 3 คอลัมน์ N) เป็นช่องฟรี FREE วางไว้แล้วตั้งแต่เริ่มรอบ
 */
(function () {
  "use strict";

  const COL_DEFS = [
    { code: "B", min: 1, max: 15 },
    { code: "I", min: 16, max: 30 },
    { code: "N", min: 31, max: 45 },
    { code: "G", min: 46, max: 60 },
    { code: "O", min: 61, max: 75 }
  ];

  function isMonotonic(arr) {
    let asc = true;
    let desc = true;
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] < arr[i - 1]) asc = false;
      if (arr[i] > arr[i - 1]) desc = false;
    }
    return asc || desc;
  }

  /**
   * สุ่มตัวเลขไม่ซ้ำ 5 ตัวในหมวดนั้น และบังคับสลับลำดับไม่ให้เรียงกัน
   */
  function pickUniqueShuffledNumbers(min, max, count) {
    const pool = [];
    for (let n = min; n <= max; n++) {
      pool.push(n);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const picked = pool.slice(0, count);
    // ป้องกันกรณีบังเอิญสุ่มได้เรียงจากน้อยไปมากหรือมากไปน้อย ให้สลับตำแหน่งทันที
    if (picked.length >= 3 && isMonotonic(picked)) {
      const tmp = picked[0];
      picked[0] = picked[2];
      picked[2] = tmp;
    }
    return picked;
  }

  class BoardSystem {
    createBoard(ownerKey, ownerLabel) {
      const columnsData = COL_DEFS.map((col) =>
        pickUniqueShuffledNumbers(col.min, col.max, 5)
      );

      const grid = [];
      for (let row = 0; row < 5; row++) {
        const rowCells = [];
        for (let col = 0; col < 5; col++) {
          const colCode = COL_DEFS[col].code;
          const isCenterFree = row === 2 && col === 2;
          if (isCenterFree) {
            rowCells.push({
              row,
              col,
              category: "N",
              number: null,
              isFree: true,
              label: "FREE",
              spokenLabel: "FREE",
              marked: true
            });
          } else {
            const num = columnsData[col][row];
            rowCells.push({
              row,
              col,
              category: colCode,
              number: num,
              isFree: false,
              label: `${colCode}${num}`,
              spokenLabel: `${colCode}${num}`,
              marked: false
            });
          }
        }
        grid.push(rowCells);
      }

      return {
        id: `${ownerKey}-board`,
        ownerKey,
        ownerLabel,
        boardNumber: 1,
        title: `กระดานของ${ownerLabel}`,
        grid,
        announcedOneLine: false,
        placedCount: 1
      };
    }

    /**
     * คืนค่ารายการปุ่มตัวเลขเฉพาะที่ผู้เล่นมีจริงในรอบนั้น (24 ปุ่ม ไม่รวมช่อง FREE และไม่แสดงตัวเลขที่ผู้เล่นไม่มี)
     * เรียงลำดับจากน้อยไปมากตามหมวด B -> I -> N -> G -> O ต่อเนื่องกัน
     */
    getSortedPlayerButtons(board) {
      if (!board || !board.grid) return [];
      const result = [];
      for (let c = 0; c < 5; c++) {
        const colCells = [];
        for (let r = 0; r < 5; r++) {
          const cell = board.grid[r][c];
          if (cell && !cell.isFree && typeof cell.number === "number") {
            colCells.push(cell);
          }
        }
        colCells.sort((a, b) => a.number - b.number);
        for (const item of colCells) {
          result.push(item);
        }
      }
      return result;
    }

    findCellByNumber(board, targetNumber) {
      if (!board || !targetNumber) return null;
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const cell = board.grid[r][c];
          if (!cell.isFree && cell.number === targetNumber) {
            return cell;
          }
        }
      }
      return null;
    }

    isNumberMarked(board, targetNumber) {
      const cell = this.findCellByNumber(board, targetNumber);
      return Boolean(cell && cell.marked);
    }

    findUnmarkedCell(board, targetNumber) {
      if (!board || !targetNumber) return null;
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const cell = board.grid[r][c];
          if (!cell.isFree && cell.number === targetNumber && !cell.marked) {
            return cell;
          }
        }
      }
      return null;
    }

    placeCell(board, row, col) {
      const cell = board && board.grid && board.grid[row] && board.grid[row][col];
      if (!cell || cell.marked) return false;
      cell.marked = true;
      board.placedCount = (board.placedCount || 1) + 1;
      return true;
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.BoardSystem = BoardSystem;
})();
