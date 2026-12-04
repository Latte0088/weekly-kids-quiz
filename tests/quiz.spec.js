const { test, expect } = require("@playwright/test");

test("クイズ第1回を全問正解して結果まで進める", async ({ page }) => {
  await page.goto("/quiz/quiz-001.html");
  const total = await page.evaluate(() => QUIZ_DATA.length);
  expect(total).toBe(5);
  for (let i = 0; i < total; i++) {
    // 選択肢は表示時にシャッフルされるため、正解の「文言」でボタンを探して押す
    await page.evaluate((qi) => {
      const correct = QUIZ_DATA[qi].choices.find((c) => c.ok);
      const probe = document.createElement("div");
      probe.innerHTML = correct.t;
      const target = probe.textContent.trim();
      const btns = document.querySelectorAll("#choices .choice-btn");
      for (const b of btns) {
        if (b.textContent.trim() === target) { b.click(); return; }
      }
      throw new Error("correct choice button not found");
    }, i);
    await expect(page.locator("#correctArea")).toBeVisible();
    await page.click("#nextBtn");
  }
  await expect(page.locator("#view-result")).toBeVisible();
});

async function clickChoiceByOk(page, qi, ok) {
  await page.evaluate(
    ({ qi, ok }) => {
      const choice = QUIZ_DATA[qi].choices.find((c) => c.ok === ok);
      const probe = document.createElement("div");
      probe.innerHTML = choice.t;
      const target = probe.textContent.trim();
      const btns = document.querySelectorAll("#choices .choice-btn");
      for (const b of btns) {
        if (b.textContent.trim() === target) {
          b.click();
          return;
        }
      }
      throw new Error("choice button not found");
    },
    { qi, ok }
  );
}

async function playToResult(page, wrongFirstTry) {
  const total = await page.evaluate(() => QUIZ_DATA.length);
  for (let i = 0; i < total; i++) {
    if (wrongFirstTry.includes(i)) await clickChoiceByOk(page, i, false);
    await clickChoiceByOk(page, i, true);
    await expect(page.locator("#correctArea")).toBeVisible();
    await page.click("#nextBtn");
  }
  await expect(page.locator("#view-result")).toBeVisible();
  return total;
}

test("まちがえるとヒントが出て、その問題は ぎんの星 になる（結果は ぎんメダル）", async ({ page }) => {
  await page.goto("/quiz/quiz-001.html");
  // 1問目でわざとまちがえる
  await clickChoiceByOk(page, 0, false);
  await expect(page.locator("#feedbackTry")).toBeVisible();
  await expect(page.locator("#hintText")).not.toBeEmpty();
  await expect(page.locator("#correctArea")).toBeHidden();
  // まちがえた選択肢は押せなくなり、正解するまで次へ進めない
  const disabled = await page.evaluate(
    () => document.querySelectorAll("#choices .choice-btn:disabled").length
  );
  expect(disabled).toBe(1);
  await clickChoiceByOk(page, 0, true);
  await expect(page.locator("#correctArea")).toBeVisible();
  // 1回まちがえた問題は ぎんの星、まだ解いていない問題は消灯のまま
  await expect(page.locator("#progressStars .silver")).toHaveCount(1);
  await expect(page.locator("#progressStars .on")).toHaveCount(0);
  await page.click("#nextBtn");
  const total = await page.evaluate(() => QUIZ_DATA.length);
  for (let i = 1; i < total; i++) {
    await clickChoiceByOk(page, i, true);
    await expect(page.locator("#correctArea")).toBeVisible();
    await page.click("#nextBtn");
  }
  await expect(page.locator("#view-result")).toBeVisible();
  await expect(page.locator("#resultStars .on")).toHaveCount(total - 1);
  await expect(page.locator("#resultStars .silver")).toHaveCount(1);
  await expect(page.locator("#medalName")).toContainText("ぎんメダル");
});

test("3問まちがえると結果は どうメダルになる", async ({ page }) => {
  await page.goto("/quiz/quiz-001.html");
  const total = await playToResult(page, [0, 1, 2]);
  await expect(page.locator("#resultStars .on")).toHaveCount(total - 3);
  await expect(page.locator("#resultStars .silver")).toHaveCount(3);
  await expect(page.locator("#medalName")).toContainText("どうメダル");
});

test("結果画面の「もういちど」で最初から遊び直せる", async ({ page }) => {
  await page.goto("/quiz/quiz-001.html");
  const total = await playToResult(page, []);
  await page.click("#againBtn");
  await expect(page.locator("#view-quiz")).toBeVisible();
  await expect(page.locator("#view-result")).toBeHidden();
  await expect(page.locator("#qCount")).toContainText(`1 / ${total}`);
  await expect(page.locator("#progressStars .on")).toHaveCount(0);
  await expect(page.locator("#progressStars .silver")).toHaveCount(0);
  await expect(page.locator("#progressStars .off")).toHaveCount(total);
});

test("クイズ目次に公開済みの回が並んでいる", async ({ page }) => {
  await page.goto("/quiz/");
  // 最新ボタンと一覧カードの両方からリンクされるため「存在すること」だけを見る
  await expect(page.locator('a[href="quiz-001.html"]').first()).toBeAttached();
  await expect(page.locator('a[href="quiz-002.html"]').first()).toBeAttached();
});
