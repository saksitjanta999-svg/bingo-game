/**
 * การตั้งค่าระดับเสียงของเกม BINGO
 * - เบาเสียงเฉพาะเพลงพื้นหลัง Sound game.mp3 เพียงไฟล์เดียวเพื่อให้คลอเบาๆ ไม่รบกวน NVDA
 * - เสียงเอฟเฟกต์อื่นๆ ทั้งหมด (Start game, Yes, No, Win, Lose) ใช้ความดังปกติ 100% (1.0)
 */
window.BINGO_CONFIG = {
  soundGameBgmVolume: 0.15,
  sfxVolume: 1.0
};
