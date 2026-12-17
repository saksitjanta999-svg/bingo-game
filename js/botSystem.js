/**
 * ระบบ บอร์ด (BotSystem)
 * - คู่แข่งที่มีกระดาน 5x5 ของตนเองแบบซ่อนไว้ (ผู้เล่นไม่เห็นตัวเลขของบอร์ด และบอร์ดไม่เห็นตัวเลขของผู้เล่น)
 * - เมื่อระบบขานตัวเลข บอร์ดจะสำรวจกระดานของตัวเองโดยใช้เวลาค้นหาเสมือนผู้เล่นจริงภายในกรอบเวลา 10 วินาที
 * - หากบอร์ดมีตัวเลขที่ขานอยู่บนกระดาน บอร์ดจะวางตัวเลขพร้อมส่งเสียงวางตัวเลข (Yes.mp3) ให้ผู้เล่นได้ยิน
 */
(function () {
  "use strict";

  class BotSystem {
    /**
     * ตรวจสอบว่าบอร์ดมีตัวเลขที่ระบบกำลังขานอยู่บนกระดานหรือไม่
     * หากมี จะคืนค่าช่องที่พบและเวลาที่บอร์ดใช้ในการเลื่อนหา (3.8 - 6.8 วินาที) เพื่อให้ยุติธรรมและไม่ทับเสียงขานเลข
     */
    planPlacementForCalledBall(botBoard, calledNumber, boardSystem) {
      const targetCell = boardSystem.findUnmarkedCell(botBoard, calledNumber);
      if (!targetCell) {
        return null;
      }

      // จำลองเวลาที่บอร์ดไล่หาช่องบนตาราง 5x5 (ระหว่าง 3.8 ถึง 6.8 วินาที ภายในเวลาขาน 10 วินาที)
      const reactionDelayMs = Math.floor(3800 + Math.random() * 3000);

      return {
        row: targetCell.row,
        col: targetCell.col,
        cell: targetCell,
        delayMs: reactionDelayMs
      };
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.BotSystem = BotSystem;
})();
