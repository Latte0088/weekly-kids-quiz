// 3さいの あそび の古い iPad (iOS 15 以前の WebKit) 互換テスト
// - 古い WebKit は dvh 単位を知らないため、dvh だけの宣言は丸ごと無効になり、
//   body の高さ・どうぶつ場面の高さ・おべんとうの幅が崩れる。
//   PR #36 / #37 と同じ流儀で、各 dvh 宣言の直前に vh 版を併記してある。
// - ここでは (1) CSS の構造として全 dvh 宣言に vh 版が併記されていること、
//   (2) dvh 宣言を剥がした (= 古い WebKit が解釈する結果と同じ) ページでも
//   レイアウト寸法が vh フォールバックで保たれることを確認する。
const { test, expect } = require("@playwright/test");

test("dvh を使う宣言すべてに vh フォールバックが併記されている", async ({ request }) => {
  const res = await request.get("/age3/");
  const html = await res.text();
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const decls = style.match(/[a-z-]+:[^;{}]*dvh[^;{}]*/g) || [];
  // body / confetti / scene / bento-wrap x2 の 5 か所
  expect(decls.length).toBe(5);
  for (const d of decls) {
    const vhTwin = d.replace(/dvh/g, "vh");
    expect(style).toContain(`${vhTwin}; ${d};`);
  }
});

// 古い WebKit の再現: dvh を含む宣言は解釈できず捨てられるので、
// 配信 HTML から dvh 宣言を取り除いたものが、その環境での適用結果になる。
async function gotoWithoutDvh(page) {
  await page.route("**/age3/", async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/[a-z-]+:[^;{}]*dvh[^;{}]*;?/g, "");
    await route.fulfill({ response: res, body });
  });
  await page.goto("/age3/");
}

test("dvh が無い環境でも body と場面の高さが vh で保たれる", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await gotoWithoutDvh(page);

  // body { height: 100vh } でビューポート (900x1100) の高さいっぱいになる
  const bodyH = await page.evaluate(() => document.body.getBoundingClientRect().height);
  expect(Math.round(bodyH)).toBe(1100);

  // どうぶつ かくれんぼ: .scene { height: min(46vh, 320px) } = 320px
  await page.click('[data-goto="animal"]');
  await expect(page.locator("#view-animal")).toBeVisible();
  const sceneH = await page.evaluate(
    () => document.querySelector(".scene").getBoundingClientRect().height
  );
  expect(Math.round(sceneH)).toBe(320);

  expect(errors).toEqual([]);
});

test("dvh が無い環境でも、おべんとうの幅が vh で絞られる", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await gotoWithoutDvh(page);
  await page.click('[data-goto="bento"]');
  await expect(page.locator("#view-bento")).toBeVisible();

  // max-height:560px 時: width: min(92vw, 340px, 54vh) = min(828, 340, 270) = 270px
  const w1 = await page.evaluate(
    () => document.querySelector("#view-bento .bento-wrap").getBoundingClientRect().width
  );
  expect(Math.round(w1)).toBe(270);

  // max-height:480px 時: width: min(92vw, 300px, 46vh) = min(828, 300, 211.6) ≒ 212px
  await page.setViewportSize({ width: 900, height: 460 });
  const w2 = await page.evaluate(
    () => document.querySelector("#view-bento .bento-wrap").getBoundingClientRect().width
  );
  expect(Math.abs(w2 - 211.6)).toBeLessThan(1.5);
});
