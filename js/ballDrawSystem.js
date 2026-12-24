/**
 * ระบบขานตัวเลข 75 ลูก (BallDrawSystem)
 * - จัดการชุดตัวเลขบิงโกมาตรฐาน 75 ลูก (B 1-15, I 16-30, N 31-45, G 46-60, O 61-75)
 * - สลับลำดับแบบสุ่มไม่ซ้ำกันในแต่ละรอบเพื่อให้ระบบขานตัวเลขทีละหมายเลขโดยอัตโนมัติ
 */
(function () {
  "use strict";

  const CATEGORIES = {
    B: { code: "B", index: 0, min: 1, max: 15 },
    I: { code: "I", index: 1, min: 16, max: 30 },
    N: { code: "N", index: 2, min: 31, max: 45 },
    G: { code: "G", index: 3, min: 46, max: 60 },
    O: { code: "O", index: 4, min: 61, max: 75 }
  };

  const CATEGORY_ORDER = ["B", "I", "N", "G", "O"];

  class BallDrawSystem {
    constructor() {
      this.deck = [];
      this.calledHistory = [];
      this.reset();
    }

    reset() {
      const pool = [];
      for (let num = 1; num <= 75; num++) {
        pool.push(num);
      }
      // Fisher-Yates shuffle เพื่อจัดลำดับการขานตัวเลขทั้ง 75 ลูกแบบไม่ซ้ำ
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }
      this.deck = pool;
      this.calledHistory = [];
    }

    getCategories() {
      return CATEGORIES;
    }

    getCategoryOrder() {
      return CATEGORY_ORDER.slice();
    }

    getCategoryForNumber(num) {
      for (const code of CATEGORY_ORDER) {
        const info = CATEGORIES[code];
        if (num >= info.min && num <= info.max) {
          return code;
        }
      }
      return "B";
    }

    isDeckEmpty() {
      return this.deck.length === 0;
    }

    getRemainingCount() {
      return this.deck.length;
    }

    getCalledCount() {
      return this.calledHistory.length;
    }

    /**
     * ดูรหัสตัวเลขที่จะถูกขานล่วงหน้า (เช่น ["N38", "B5", ...]) เพื่อพรีโหลดไฟล์เสียงเข้าหน่วยความจำล่วงหน้าบน iOS
     */
    peekUpcomingCodes(count = 6) {
      const codes = [];
      const total = this.deck.length;
      const limit = Math.min(count, total);
      for (let i = 1; i <= limit; i++) {
        const num = this.deck[total - i];
        const cat = this.getCategoryForNumber(num);
        codes.push(`${cat}${num}`);
      }
      return codes;
    }

    /**
     * ดึงตัวเลขถัดไปขึ้นมาขาน และนำออกจากกองทันที (ไม่ขานซ้ำในรอบเดิม)
     */
    callNextNumber() {
      if (this.deck.length === 0) return null;
      const number = this.deck.pop();
      const category = this.getCategoryForNumber(number);
      const record = {
        callOrder: this.calledHistory.length + 1,
        number,
        category,
        displayLabel: `${category}${number}`,
        hyphenLabel: `${category}-${number}`,
        spokenLabel: `${category} ${number}`
      };
      this.calledHistory.push(record);
      return record;
    }
  }

  window.BingoModules = window.BingoModules || {};
  window.BingoModules.BallDrawSystem = BallDrawSystem;
})();
