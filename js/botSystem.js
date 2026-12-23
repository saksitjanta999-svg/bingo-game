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
     * ตรวจสอบว่าบอร์ดมีตัวเลขที่ระบบกำลังขานอยู่ในชุดตัวเลขของบอร์ดรอบนี้หรือไม่
     * หากมี จะคืนค่าช่องที่พบและเวลาที่บอร์ดใช้เลื่อนหาภายในเวลา 20 วินาที
     * โดยเว้นระยะให้เสียงขานตัวเลขและเสียงแจ้งสถานะ A1/A2 เล่นจบก่อนเสมอ ไม่ให้เสียงตีกัน
     */
    planPlacementForCalledBall(botBoard, calledNumber, boardSystem) {
      const targetCell = boardSystem.findUnmarkedCell(botBoard, calledNumber);
      if (!targetCell) {
        return null;
      }

      const offsetInGroup = Math.max(0, (calledNumber - 1) % 15);
      // จำลองเวลาที่บอร์ดเลื่อนปุ่มจากตัวเลขแรกของกลุ่มไปยังเลขที่ขาน (ประมาณ 5.2 ถึง 13.4 วินาที จากเวลาเต็ม 20 วินาที)
      const reactionDelayMs = Math.floor(
        5200 + offsetInGroup * 340 + Math.random() * 3400
      );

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
