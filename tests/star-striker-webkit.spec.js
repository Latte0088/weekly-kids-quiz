// STAR STRIKER の古い iPad (iOS 15 以前の WebKit) 互換テスト
// - iPad版Chromeは中身が WebKit で、Canvas の roundRect() が iOS 16 からしか無い。
//   無いまま呼ぶと例外でメインループが止まり「タイトルで固まって動かない」事故が
//   起きたため、roundRect を消した環境でも遊べることを確認する。
// - localStorage が例外を投げる環境 (プライベートブラウズ等) でも止まらないこと。
// - タッチイベントでスタート・移動できること (実機のタッチ操作の代わり)。
const { test, expect } = require("@playwright/test");

// canvas 上の相対位置 (0..1) にタッチイベントを送る
async function dispatchTouch(page, type, fx, fy) {
  await page.evaluate(
    ([type, fx, fy]) => {
      const c = document.getElementById("gameCanvas");
      const rect = c.getBoundingClientRect();
      const t = new Touch({
        identifier: 1,
        target: c,
        clientX: rect.left + rect.width * fx,
        clientY: rect.top + rect.height * fy,
      });
      c.dispatchEvent(
        new TouchEvent(type, {
          touches: type === "touchend" ? [] : [t],
          changedTouches: [t],
          bubbles: true,
          cancelable: true,
        })
      );
    },
    [type, fx, fy]
  );
}

async function expectLoopAlive(page) {
  const fc1 = await page.evaluate(() => frameCount);
  await page.waitForFunction((fc) => frameCount > fc + 5, fc1);
}

test("roundRect が無い環境でも、タッチでスタートして遊べる", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // 古い WebKit の再現: ページ読み込み前に roundRect を未実装にする
  await page.addInitScript(() => {
    delete CanvasRenderingContext2D.prototype.roundRect;
  });
  await page.goto("/games/star-striker/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");

  // タイトル画面のループが回り続けている (例外で止まっていない)
  await expectLoopAlive(page);

  // タッチでスタート (スタートボタン中心 y=415/640)
  await dispatchTouch(page, "touchstart", 0.5, 415 / 640);
  await page.waitForFunction(() => gameState === "PLAYING");

  // タッチドラッグで自機が指の位置へ動く
  const before = await page.evaluate(() => ({ x: player.x, y: player.y }));
  await dispatchTouch(page, "touchmove", 0.8, 0.4);
  const after = await page.evaluate(() => ({ x: player.x, y: player.y }));
  expect(after.x).toBeGreaterThan(before.x);
  await dispatchTouch(page, "touchend", 0.8, 0.4);

  // 弾の描画 (roundRect を使うスプライト) が出る時間まで遊んでも落ちない
  await dispatchTouch(page, "touchstart", 0.5, 0.6);
  await page.waitForTimeout(1200);
  await expectLoopAlive(page);
  await dispatchTouch(page, "touchend", 0.5, 0.6);

  expect(errors).toEqual([]);
});

test("localStorage が例外を投げる環境でもゲームが始まる", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    const blocked = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
      removeItem() { throw new Error("blocked"); },
    };
    Object.defineProperty(window, "localStorage", { value: blocked, configurable: true });
  });
  await page.goto("/games/star-striker/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");
  await expectLoopAlive(page);

  await dispatchTouch(page, "touchstart", 0.5, 415 / 640);
  await page.waitForFunction(() => gameState === "PLAYING");
  await dispatchTouch(page, "touchend", 0.5, 415 / 640);

  expect(errors).toEqual([]);
});
