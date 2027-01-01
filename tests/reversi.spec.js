const { test, expect } = require("@playwright/test");

async function gotoGame(page) {
  await page.goto("/games/reversi/");
  await expect(page.locator("#startBtn")).toBeVisible();
}

async function startPvp(page) {
  await gotoGame(page);
  await page.click('[data-mode="pvp"]');
  await page.click('[data-first="p1"]');
  await page.click("#startBtn");
  await expect(page.locator("#board")).toBeVisible();
}

function cell(page, row, col) {
  return page.locator('[data-row="' + row + '"][data-col="' + col + '"]');
}

test("ミニオセロ: ゲーム一覧から辿れて初期配置が正しい", async ({ page }) => {
  await page.goto("/games/");
  await page.click('a[href="reversi/"]');
  await expect(page).toHaveURL(/\/games\/reversi\/$/);
  await page.click('[data-mode="pvp"]');
  await page.click('[data-first="p1"]');
  await page.click("#startBtn");
  const st = await page.evaluate(() => window.Reversi.getState());
  expect(st.board[2][2]).toBe(2); // 白
  expect(st.board[2][3]).toBe(1); // 黒
  expect(st.board[3][2]).toBe(1); // 黒
  expect(st.board[3][3]).toBe(2); // 白
  expect(st.board.flat().filter((v) => v !== 0).length).toBe(4);
  await expect(page.locator("#stones")).toContainText("⚫ 1P 2");
  await expect(page.locator("#stones")).toContainText("⚪ 2P 2");
});

test("ミニオセロ: 挟み込み判定は8方向すべてで効く", async ({ page }) => {
  await gotoGame(page);
  const result = await page.evaluate(() => {
    const R = window.Reversi;
    const board = Array.from({ length: 6 }, () => Array(6).fill(0));
    const dirs = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
    dirs.forEach(([dr, dc]) => {
      board[2 + dr][2 + dc] = 2;       // 隣は白
      board[2 + dr * 2][2 + dc * 2] = 1; // その先に黒
    });
    const flips = R.getFlippableStones(board, 2, 2, 1);
    return {
      flipCount: flips.length,
      occupied: R.getFlippableStones(board, 2, 3, 1).length,
      noSandwich: R.getFlippableStones(board, 5, 5, 1).length,
    };
  });
  expect(result.flipCount).toBe(8);
  expect(result.occupied).toBe(0);
  expect(result.noSandwich).toBe(0);
});

test("ミニオセロ: ガイド表示が合法手と一致し、置けないマスは無効", async ({ page }) => {
  await startPvp(page);
  // 黒の合法手は (1,2)(2,1)(3,4)(4,3)
  for (const [r, c] of [[1, 2], [2, 1], [3, 4], [4, 3]]) {
    await expect(cell(page, r, c)).toHaveClass(/guide/);
  }
  await expect(page.locator("#board .guide")).toHaveCount(4);
  // 置けないマスを押しても何も起きない
  await cell(page, 0, 0).click();
  await page.waitForTimeout(400);
  let st = await page.evaluate(() => window.Reversi.getState());
  expect(st.board.flat().filter((v) => v !== 0).length).toBe(4);
  expect(st.turn).toBe(1);
  // 合法手に置くと裏返って手番が替わる
  await cell(page, 1, 2).click();
  await page.waitForFunction(() => !window.Reversi.getState().locked);
  st = await page.evaluate(() => window.Reversi.getState());
  expect(st.board[1][2]).toBe(1);
  expect(st.board[2][2]).toBe(1); // 裏返った
  expect(st.turn).toBe(2);
});

test("ミニオセロ: 置けるマスがなければパスして相手の手番が続く", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    // 全面黒、(0,0)だけ空き、(0,1)だけ白。白は置けず、黒は(0,0)に置ける
    const board = Array.from({ length: 6 }, () => Array(6).fill(1));
    board[0][0] = 0;
    board[0][1] = 2;
    window.Reversi.setBoardForTest(board, 2);
  });
  await expect(page.locator("#passBanner")).toBeVisible();
  await expect(page.locator("#passBanner")).toContainText("パス");
  // パス演出中はロックされている
  const during = await page.evaluate(() => window.Reversi.getState());
  expect(during.locked).toBe(true);
  await page.waitForFunction(() => {
    const st = window.Reversi.getState();
    return !st.locked && st.turn === 1;
  });
  await expect(page.locator("#passBanner")).toBeHidden();
  // 黒が最後の1マスに置いて終了、36-0で黒の勝ち
  await cell(page, 0, 0).click();
  await page.waitForFunction(() => window.Reversi.getState().over);
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await expect(page.locator("#result")).toContainText("⚫ 36 - ⚪ 0");
});

test("ミニオセロ: 両者とも置けなければその時点で終了し石数で勝敗が決まる", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    // 空きはあるが白石が1つもないので、どちらも置けない
    const board = Array.from({ length: 6 }, () => Array(6).fill(1));
    board[0][0] = 0;
    board[5][5] = 0;
    window.Reversi.setBoardForTest(board, 1);
  });
  await page.waitForFunction(() => window.Reversi.getState().over);
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await expect(page.locator("#result")).toContainText("⚫ 34 - ⚪ 0");
  const st = await page.evaluate(() => window.Reversi.getState());
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
});

test("ミニオセロ: 石数が同じなら引き分け", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    const board = Array.from({ length: 6 }, (_, r) =>
      Array.from({ length: 6 }, () => (r < 3 ? 1 : 2)));
    window.Reversi.setBoardForTest(board, 1);
  });
  await page.waitForFunction(() => window.Reversi.getState().over);
  await expect(page.locator("#result")).toContainText("ひきわけ");
  await expect(page.locator("#result")).toContainText("⚫ 18 - ⚪ 18");
});

test("ミニオセロ: CPUふつうは角を取り、つよいは不利な角の隣を避ける", async ({ page }) => {
  await gotoGame(page);
  const moves = await page.evaluate(() => {
    const R = window.Reversi;
    const rand = () => 0;
    function empty() {
      return Array.from({ length: 6 }, () => Array(6).fill(0));
    }
    // 白(CPU)が角(0,0)を取れる局面
    const cornerBoard = empty();
    cornerBoard[0][1] = 1;
    cornerBoard[0][2] = 2;
    cornerBoard[2][2] = 2;
    cornerBoard[2][3] = 1;
    cornerBoard[3][2] = 1;
    cornerBoard[3][3] = 2;
    const normal = R.chooseCpuMove(cornerBoard, 2, "normal", rand);
    // 白が (1,1)=角の隣(X打ち) に置くと、黒に角(0,0)を取られてしまう局面
    const xBoard = empty();
    xBoard[3][3] = 2;
    xBoard[0][5] = 2;
    xBoard[2][2] = 1;
    xBoard[0][4] = 1;
    xBoard[4][4] = 1;
    xBoard[5][5] = 1;
    const hard = R.chooseCpuMove(xBoard, 2, "hard", rand);
    const legal = R.legalMoves(xBoard, 2).map((m) => m.row + "," + m.col).sort();
    return { normal, hard, legal };
  });
  expect(moves.normal).toEqual(expect.objectContaining({ row: 0, col: 0 }));
  expect(moves.legal).toContain("1,1");
  expect(moves.hard).not.toEqual(expect.objectContaining({ row: 1, col: 1 }));
});

test("ミニオセロ: アニメーション中・CPU思考中は盤面がロックされる", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-level="easy"]');
  await page.click('[data-first="p1"]');
  await page.click("#startBtn");
  // プレイヤーが置いた直後に連打しても置けない
  await cell(page, 1, 2).click();
  await cell(page, 2, 1).click();
  await cell(page, 3, 4).click();
  const during = await page.evaluate(() => window.Reversi.getState());
  expect(during.board.flat().filter((v) => v === 1).length).toBe(4); // 初期2+配置1+反転1
  // CPUが置き終わるのを待つ
  await page.waitForFunction(() => {
    const st = window.Reversi.getState();
    return !st.locked && st.turn === 1 &&
      st.board.flat().filter((v) => v !== 0).length === 6;
  });
});

test("ミニオセロ: もういっかいで先攻が交代しスコアは維持される", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    const board = Array.from({ length: 6 }, () => Array(6).fill(1));
    board[0][0] = 0;
    board[0][1] = 2;
    window.Reversi.setBoardForTest(board, 1);
  });
  await cell(page, 0, 0).click();
  await page.waitForFunction(() => window.Reversi.getState().over);
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await page.click("#rematchBtn");
  const st = await page.evaluate(() => window.Reversi.getState());
  expect(st.starter).toBe(2); // 先攻が白（2P）に交代、色は固定
  expect(st.turn).toBe(2);
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
  expect(st.board[2][2]).toBe(2);
  await expect(page.locator("#turn")).toContainText("2Pの ばん");
});

test("ミニオセロ: 音ON/OFFが切り替わり保存される", async ({ page }) => {
  await gotoGame(page);
  const btn = page.locator("#soundBtn");
  const initial = await btn.getAttribute("aria-pressed");
  await btn.click();
  const toggled = await btn.getAttribute("aria-pressed");
  expect(toggled).not.toBe(initial);
  const saved = await page.evaluate(() => window.localStorage.getItem("reversi-sound"));
  expect(saved).toBe(toggled === "true" ? "on" : "off");
  await page.reload();
  await expect(page.locator("#soundBtn")).toHaveAttribute("aria-pressed", toggled);
});

test("ミニオセロ: タイトルに戻るとスコアがリセットされタイマーが残らない", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-first="p2"]'); // プレイヤー後攻＝CPU（白）が先に置く
  await page.click("#startBtn");
  await page.click("#backBtn");
  await expect(page.locator("#startBtn")).toBeVisible();
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => window.Reversi.getState());
  expect(st.screen).toBe("title");
  expect(st.board.flat().filter((v) => v !== 0).length).toBe(4);
  expect(st.score).toEqual({ p1: 0, p2: 0, draw: 0 });
});
