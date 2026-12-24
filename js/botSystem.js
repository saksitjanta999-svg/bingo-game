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
     * หากมี จะคืนค่าช่องที่พบและเวลาที่บอร์ดใช้เลื่อนหาภายในกรอบเวลา 15 วินาที
     * โดยเว้นระยะให้เสียงขานตัวเลข เสียงแจ้งสถานะ A1/A2 และเสียงอ่านโฟกัสปุ่มแรกจบก่อนเสมอ
     */
    planPlacementForCalledBall(botBoard, calledNumber, boardSystem) {
      const targetCell = boardSystem.findUnmarkedCell(botBoard, calledNumber);
      if (!targetCell) {
        return null;
      }

      const offsetRatio = ((calledNumber - 1) % 15) / 14;
      // จำลองเวลาที่บอร์ดเลื่อนปุ่มและกดวางภายในเวลา 15 วินาที (ประมาณ 4.6 ถึง 11.2 วินาที)
      const reactionDelayMs = Math.floor(
        4600 + offsetRatio * 3200 + Math.random() * 3400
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
