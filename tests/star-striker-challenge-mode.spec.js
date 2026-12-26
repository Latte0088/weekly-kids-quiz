// STAR STRIKER チャレンジモード（九九スタート）のテスト
// - スタート画面に「つうじょうモード」と「チャレンジモード」の2ボタンがある
// - 通常モードは従来どおりそのままシューティングが始まる（パワーアップなし）
// - チャレンジモードは、負けたときと同じ九九チャレンジ（9問）を
//   ゲーム開始時点から挑戦でき、クリアするとパワーアップ
//   （シールド＋3WAY＋マグネット）がチャージされ、その状態で出撃できる
// - クリアせずに戻ってきた場合はパワーアップなしで通常開始できる
// - ゲームオーバー後の九九チャレンジ自体の詳細は
//   star-striker-powerup.spec.js で確認する
const { test, expect } = require("@playwright/test");

async function canvasClick(page, fx, fy) {
  const box = await page.locator("#gameCanvas").boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

// canvas 座標 (360x640) のボタンの中心をクリックする
async function clickRectCenter(page, rect) {
  await canvasClick(page, (rect.x + rect.w / 2) / 360, (rect.y + rect.h / 2) / 640);
}

async function gotoTitle(page) {
  await page.goto("/games/star-striker/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");
}

// 九九の現在の式にテンキーで答える（1問分）
async function answerOne(page) {
  const a = parseInt(await page.locator("#qA").textContent(), 10);
  const b = parseInt(await page.locator("#qB").textContent(), 10);
  for (const d of String(a * b)) {
    await page.click(`#tenkey button[data-digit="${d}"]`);
  }
  await page.waitForTimeout(150);
}

test("スタート画面: 通常モードとチャレンジモードの2ボタンがある", async ({ page }) => {
  await gotoTitle(page);
  const rects = await page.evaluate(() => ({
    normal: titleNormalBtnRect(),
    challenge: titleChallengeBtnRect(),
  }));
  // どちらも子どもがタップしやすい大きさ（高さ48px以上）で、重なっていない
  expect(rects.normal.h).toBeGreaterThanOrEqual(48);
  expect(rects.challenge.h).toBeGreaterThanOrEqual(48);
  expect(rects.normal.y + rects.normal.h).toBeLessThanOrEqual(rects.challenge.y);
  // ボタン以外の場所をタップしても始まらない（誤タップ防止）
  await canvasClick(page, 0.5, 250 / 640);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => gameState)).toBe("TITLE");
});

test("通常モード: 従来どおりそのまま始まり、パワーアップは付かない", async ({ page }) => {
  await gotoTitle(page);
  const rect = await page.evaluate(() => titleNormalBtnRect());
  await clickRectCenter(page, rect);
  await page.waitForFunction(() => gameState === "PLAYING");
  expect(await page.evaluate(() => runPowered)).toBe(false);
  expect(await page.evaluate(() => player.hasShield)).toBe(false);
});

test("チャレンジモード: 最初に九九が出て、クリアでパワーアップ状態で出撃できる", async ({ page }) => {
  await gotoTitle(page);
  const rect = await page.evaluate(() => titleChallengeBtnRect());
  await clickRectCenter(page, rect);

  // シューティングではなく、負けたときと同じ九九チャレンジが先に出る
  await expect(page).toHaveURL(/\/kuku\/\?challenge=star-striker&t=\d+$/);
  await expect(page.locator("#challengeBanner")).toBeVisible();
  await expect(page.locator("#challengeBanner")).toContainText("パワーアップ ちょうせん");
  await page.click("#startBtn");
  await expect(page.locator("#view-game")).toBeVisible();
  await expect(page.locator("#statQ")).toHaveText("1 / 9");

  // まちがえても同じ問題のまま（クリア判定は既存どおり全9問を解き切ること）
  const a = parseInt(await page.locator("#qA").textContent(), 10);
  const b = parseInt(await page.locator("#qB").textContent(), 10);
  const wrong = String(a * b + 1).padStart(String(a * b).length, "0");
  for (const d of wrong) {
    await page.click(`#tenkey button[data-digit="${d}"]`);
  }
  await page.waitForTimeout(200);
  await expect(page.locator("#statQ")).toHaveText("1 / 9");
  expect(await page.evaluate(() => localStorage.getItem("starStrikerPowerUp"))).toBe(null);

  // 9問解き切るとパワーアップがチャージされる
  for (let i = 0; i < 9; i++) await answerOne(page);
  await expect(page.locator("#view-result")).toBeVisible();
  await expect(page.locator("#challengeResult")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("starStrikerPowerUp"))).toBe("1");

  // ゲームに戻ってスタートすると、パワーアップ状態で出撃し、フラグは消費される
  await page.click("#toGameChallengeBtn");
  await expect(page).toHaveURL(/\/games\/star-striker\/$/);
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");
  const normalRect = await page.evaluate(() => titleNormalBtnRect());
  await clickRectCenter(page, normalRect);
  await page.waitForFunction(() => gameState === "PLAYING");
  expect(await page.evaluate(() => runPowered)).toBe(true);
  expect(await page.evaluate(() => player.hasShield)).toBe(true);
  expect(await page.evaluate(() => player.invincibleTimer)).toBeGreaterThan(0);
  expect(await page.evaluate(() => localStorage.getItem("starStrikerPowerUp"))).toBe(null);
});

test("チャレンジモード: クリアせずに戻ったらパワーアップなしで通常開始できる", async ({ page }) => {
  await gotoTitle(page);
  const rect = await page.evaluate(() => titleChallengeBtnRect());
  await clickRectCenter(page, rect);
  await expect(page).toHaveURL(/\/kuku\/\?challenge=star-striker&t=\d+$/);

  // 解かずにゲームへ戻る（チャージはされていない）
  await page.goto("/games/star-striker/");
  await page.waitForFunction(() => typeof gameState !== "undefined" && gameState === "TITLE");
  expect(await page.evaluate(() => localStorage.getItem("starStrikerPowerUp"))).toBe(null);

  const normalRect = await page.evaluate(() => titleNormalBtnRect());
  await clickRectCenter(page, normalRect);
  await page.waitForFunction(() => gameState === "PLAYING");
  expect(await page.evaluate(() => runPowered)).toBe(false);
  expect(await page.evaluate(() => player.hasShield)).toBe(false);
});
