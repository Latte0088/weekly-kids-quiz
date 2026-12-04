const { test, expect } = require("@playwright/test");

async function openAnimal(page) {
  await page.goto("/age3/");
  await page.click('[data-goto="animal"]');
  await expect(page.locator("#view-animal")).toBeVisible();
}

async function answerCorrect(page) {
  const correctName = await page.evaluate(() => curAnimal.name);
  await page.locator(".choice-card", { hasText: correctName }).click();
}

async function answerWrong(page) {
  await page.evaluate(() => {
    const cards = document.querySelectorAll(".choice-card");
    for (const c of cards) {
      if (c.querySelector(".ch-name").textContent.trim() !== curAnimal.name) {
        c.click();
        return;
      }
    }
    throw new Error("wrong card not found");
  });
}

// 正解して「つぎへ」で進む、を n 回くりかえす（最終回は結果画面が出る）
async function playRounds(page, n) {
  for (let i = 0; i < n; i++) {
    await answerCorrect(page);
    await page.click("#nextBtn");
  }
}

test.describe("どうぶつ かくれんぼ", () => {
  test("星プログレスが10個表示される", async ({ page }) => {
    await openAnimal(page);
    await expect(page.locator("#progressDots .pstar")).toHaveCount(10);
  });

  test("正解すると星が1つ埋まる", async ({ page }) => {
    await openAnimal(page);
    await answerCorrect(page);
    await expect(page.locator("#progressDots .pstar.filled")).toHaveCount(1);
  });

  test("のりものモード：車庫シーンと乗り物の選択肢になり、正解で星が埋まる", async ({ page }) => {
    await openAnimal(page);
    await page.click("#modeVehicleBtn");
    await expect(page.locator("#view-animal")).toHaveClass(/veh-mode/);
    const names = await page.locator(".choice-card .ch-name").allTextContents();
    const vehicles = ["しんかんせん", "しょうぼうしゃ", "パトカー", "ショベルカー"];
    expect(names.length).toBe(3);
    for (const n of names) expect(vehicles).toContain(n.trim());
    await answerCorrect(page);
    await expect(page.locator("#progressDots .pstar.filled")).toHaveCount(1);
    // どうぶつモードに戻れる
    await page.click("#modeAnimalBtn");
    await expect(page.locator("#view-animal")).not.toHaveClass(/veh-mode/);
  });

  test("10問ぜんぶ正解すると結果が出て、「もういっかい」で最初に戻る", async ({ page }) => {
    await openAnimal(page);
    await playRounds(page, 10);
    await expect(page.locator("#animalResult")).toBeVisible();
    await expect(page.locator("#starsRow")).toHaveText("⭐".repeat(10));
    await expect(page.locator("#resultText")).toContainText("10もん");
    // もういっかい: 結果が消えて星も選択肢も初期状態に戻る
    await page.click("#animalAgainBtn");
    await expect(page.locator("#animalResult")).toBeHidden();
    await expect(page.locator("#progressDots .pstar.filled")).toHaveCount(0);
    await expect(page.locator(".choice-card")).toHaveCount(3);
  });

  test("まちがえた問題は星が埋まってもスコアに数えない", async ({ page }) => {
    await openAnimal(page);
    await answerWrong(page);
    // まちがえただけでは星は埋まらない
    await expect(page.locator("#progressDots .pstar.filled")).toHaveCount(0);
    await answerCorrect(page);
    // 星は埋まるが、スコアは満点から1つ引かれる
    await expect(page.locator("#progressDots .pstar.filled")).toHaveCount(1);
    await page.click("#nextBtn");
    await playRounds(page, 9);
    await expect(page.locator("#animalResult")).toBeVisible();
    await expect(page.locator("#resultText")).toContainText("9もん");
    await expect(page.locator("#starsRow")).toHaveText("⭐".repeat(9) + "☆");
  });
});
