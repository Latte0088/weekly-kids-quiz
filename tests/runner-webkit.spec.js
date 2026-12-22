// ポヨンラン の古い iPad (iOS 15 以前の WebKit) 互換テスト
// - iPad版Chromeは中身が WebKit で、Canvas の roundRect() が iOS 16 からしか無い。
//   STAR STRIKER では未実装のまま呼んで例外になりゲームが止まったため、
//   ランナーにも同じポリフィルを入れた。roundRect を消した環境でも、
//   ポリフィルで角丸が描けて、スタートして遊べることを確認する。
// - localStorage が例外を投げる環境 (プライベートブラウズ等) でも止まらないこと。
const { test, expect } = require("@playwright/test");

// ポヨンランは横画面前提なので、横長ビューポートを使う
test.use({ viewport: { width: 1280, height: 720 } });

// メインループが回り続けていること (runTime が増え続ける) を確認する
async function expectLoopAlive(page) {
  const t1 = await page.evaluate(() => runTime);
  await page.waitForFunction((t) => runTime > t + 0.05, t1);
}

test("roundRect が無い環境でも、ポリフィルが入りスタートして遊べる", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // 古い WebKit の再現: ページ読み込み前に roundRect を未実装にする
  await page.addInitScript(() => {
    delete CanvasRenderingContext2D.prototype.roundRect;
  });
  await page.goto("/games/runner/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");

  // ポリフィルで roundRect が補われている
  const hasRoundRect = await page.evaluate(
    () => typeof CanvasRenderingContext2D.prototype.roundRect === "function"
  );
  expect(hasRoundRect).toBe(true);

  // タイトル画面のループが回り続けている (例外で止まっていない)
  await expectLoopAlive(page);

  // スタートして自動で右へ走る
  await page.click("#startBtn");
  await page.waitForFunction(() => gameState === "PLAYING");
  const x1 = await page.evaluate(() => player.x);
  await page.waitForTimeout(500);
  const x2 = await page.evaluate(() => player.x);
  expect(x2).toBeGreaterThan(x1 + 80);

  // タップ (クリック) でジャンプできる
  await page.locator("#gameCanvas").click({ position: { x: 400, y: 300 } });
  await page.waitForFunction(() => jumpsUsed === 1 && player.vy < 0);

  // 角丸を使うギミック描画が出る頃まで遊んでも落ちない
  await page.waitForTimeout(1200);
  await expectLoopAlive(page);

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
  await page.goto("/games/runner/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");
  await expectLoopAlive(page);

  await page.click("#startBtn");
  await page.waitForFunction(() => gameState === "PLAYING");
  await page.waitForTimeout(300);
  await expectLoopAlive(page);

  expect(errors).toEqual([]);
});
