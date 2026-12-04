const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

// 公開済みの全回（quiz/quiz-*.html）を対象にしたデータ検証と通しプレイ。
// 週次で新しい回が増えるため、対象ファイルはディレクトリから動的に拾う。
// 各回は「5問・4択・正解はちょうど1つ・ヒントと豆知識が入っている」前提で
// 作られているので、データの崩れをここで検出する。
const QUIZ_DIR = path.join(__dirname, "..", "quiz");
const ROUND_FILES = fs
  .readdirSync(QUIZ_DIR)
  .filter((f) => /^quiz-\d+\.html$/.test(f))
  .sort();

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

for (const file of ROUND_FILES) {
  test(`クイズ ${file}: データが正しく、全問正解で金メダルになる`, async ({ page }) => {
    await page.goto(`/quiz/${file}`);
    const problems = await page.evaluate(() => {
      const out = [];
      if (!Array.isArray(QUIZ_DATA)) return ["QUIZ_DATA が配列でない"];
      if (QUIZ_DATA.length !== 5) out.push(`問題数が ${QUIZ_DATA.length}（5でない）`);
      QUIZ_DATA.forEach((q, i) => {
        const n = `${i + 1}問目`;
        if (!q.q || !String(q.q).trim()) out.push(`${n}: 問題文が空`);
        if (!Array.isArray(q.choices) || q.choices.length !== 4) {
          out.push(`${n}: 選択肢が4つでない`);
        } else if (q.choices.filter((c) => c.ok).length !== 1) {
          out.push(`${n}: 正解がちょうど1つでない`);
        }
        if (!q.hint || !String(q.hint).trim()) out.push(`${n}: ヒントが空`);
        if (!q.fact || !String(q.fact).trim()) out.push(`${n}: 豆知識が空`);
      });
      return out;
    });
    expect(problems).toEqual([]);

    const total = await page.evaluate(() => QUIZ_DATA.length);
    for (let i = 0; i < total; i++) {
      await clickChoiceByOk(page, i, true);
      await expect(page.locator("#correctArea")).toBeVisible();
      await page.click("#nextBtn");
    }
    await expect(page.locator("#view-result")).toBeVisible();
    await expect(page.locator("#resultStars .on")).toHaveCount(total);
    await expect(page.locator("#medalName")).toContainText("きんメダル");
  });
}

test("クイズ目次に全回へのリンクがある", async ({ page }) => {
  await page.goto("/quiz/");
  for (const file of ROUND_FILES) {
    await expect(page.locator(`a[href="${file}"]`).first()).toBeAttached();
  }
});

test("ランダムプールが全回の問題と一致する（tools/build_questions.py の生成結果）", async ({ page }) => {
  const roundQs = [];
  for (const file of ROUND_FILES) {
    await page.goto(`/quiz/${file}`);
    roundQs.push(...(await page.evaluate(() => QUIZ_DATA.map((q) => q.q))));
  }
  await page.goto("/quiz/random.html");
  const poolQs = await page.evaluate(() => ALL_QUESTIONS.map((q) => q.q));
  // プール内に同じ問題が重複していないこと
  expect(new Set(poolQs).size).toBe(poolQs.length);
  // プールは全回の問題の和集合とちょうど一致すること（生成し忘れ検出）
  expect([...poolQs].sort()).toEqual([...roundQs].sort());
});
