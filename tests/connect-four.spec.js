const { test, expect } = require("@playwright/test");

async function gotoGame(page) {
  await page.goto("/games/connect-four/");
  await expect(page.locator("#startBtn")).toBeVisible();
}

async function startPvp(page) {
  await gotoGame(page);
  await page.click('[data-mode="pvp"]');
  await page.click('[data-first="p1"]');
  await page.click("#startBtn");
  await expect(page.locator("#board")).toBeVisible();
}

// 列をタップして落下アニメーションが終わるまで待つ
async function dropCol(page, col) {
  await page.locator('[data-col="' + col + '"]').first().click();
  await page.waitForFunction(() => !window.ConnectFour.getState().locked);
}

test("よんもく: ゲーム一覧から辿れてタイトルが表示される", async ({ page }) => {
  await page.goto("/games/");
  await page.click('a[href="connect-four/"]');
  await expect(page).toHaveURL(/\/games\/connect-four\/$/);
  await expect(page.locator("#startBtn")).toBeVisible();
  await expect(page.locator('[data-mode="pvp"]')).toBeVisible();
  await expect(page.locator('[data-mode="cpu"]')).toBeVisible();
});

test("よんもく: コインは列の一番下に落ちて積み上がる", async ({ page }) => {
  await startPvp(page);
  await dropCol(page, 3); // 1P(赤)
  // どの段をタップしても同じ列に落ちる（最上段のセルを押す）
  await page.locator('[data-row="0"][data-col="3"]').click();
  await page.waitForFunction(() => !window.ConnectFour.getState().locked);
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.board[5][3]).toBe("R");
  expect(st.board[4][3]).toBe("Y");
  expect(st.board[3][3]).toBeNull();
  await expect(page.locator("#turn")).toContainText("1Pの ばん");
});

test("よんもく: 満杯の列には置けない", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    const board = Array.from({ length: 6 }, () => Array(7).fill(null));
    for (let r = 0; r < 6; r++) board[r][0] = r % 2 === 0 ? "R" : "Y";
    window.ConnectFour.setBoardForTest(board, "R");
  });
  await expect(page.locator('[data-row="0"][data-col="0"]')).toHaveClass(/col-full/);
  // 満杯の列も薄く表示されない
  const opacities = await page.evaluate(() => {
    const cell = document.querySelector('[data-row="0"][data-col="0"]');
    return [
      getComputedStyle(cell).opacity,
      getComputedStyle(cell.firstChild).opacity,
      getComputedStyle(cell.querySelector(".coin")).opacity,
    ];
  });
  expect(opacities).toEqual(["1", "1", "1"]);
  await page.locator('[data-col="0"]').first().click();
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.board.flat().filter(Boolean).length).toBe(6);
  expect(st.turn).toBe("R"); // 手番は進まない
  expect(st.over).toBe(false);
});

test("よんもく: 縦に4つそろえたら勝ち、終了後は入力できない", async ({ page }) => {
  await startPvp(page);
  for (const col of [0, 1, 0, 1, 0, 1, 0]) {
    await dropCol(page, col);
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  for (const r of [2, 3, 4, 5]) {
    await expect(page.locator('[data-row="' + r + '"][data-col="0"]')).toHaveClass(/win/);
  }
  await expect(page.locator("#score")).toContainText("1P 1");
  await page.locator('[data-col="6"]').first().click();
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.over).toBe(true);
  expect(st.board.flat().filter(Boolean).length).toBe(7);
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
});

test("よんもく: 横に4つそろえたら勝ち", async ({ page }) => {
  await startPvp(page);
  for (const col of [0, 0, 1, 1, 2, 2, 3]) {
    await dropCol(page, col);
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  for (const c of [0, 1, 2, 3]) {
    await expect(page.locator('[data-row="5"][data-col="' + c + '"]')).toHaveClass(/win/);
  }
});

test("よんもく: 勝利判定は斜め2方向でも効き、5枚並びは5枚とも返る", async ({ page }) => {
  await gotoGame(page);
  const results = await page.evaluate(() => {
    const C = window.ConnectFour;
    function boardWith(cells, mark) {
      const board = Array.from({ length: 6 }, () => Array(7).fill(null));
      cells.forEach(([r, c]) => { board[r][c] = mark; });
      return board;
    }
    // 右下がり斜め
    const diagDown = boardWith([[2, 0], [3, 1], [4, 2], [5, 3]], "R");
    const w1 = C.winnerFrom(diagDown, 5, 3);
    // 左下がり斜め
    const diagUp = boardWith([[5, 0], [4, 1], [3, 2], [2, 3]], "Y");
    const w2 = C.winnerFrom(diagUp, 2, 3);
    // 横5枚
    const five = boardWith([[5, 0], [5, 1], [5, 2], [5, 3], [5, 4]], "R");
    const w3 = C.winnerFrom(five, 5, 2);
    // 3枚では勝ちにならない
    const three = boardWith([[5, 0], [5, 1], [5, 2]], "R");
    const w4 = C.winnerFrom(three, 5, 2);
    return {
      diagDown: !!w1 && w1.mark === "R" && w1.cells.length === 4,
      diagUp: !!w2 && w2.mark === "Y" && w2.cells.length === 4,
      five: !!w3 && w3.cells.length === 5,
      three: w4 === null,
    };
  });
  expect(results).toEqual({ diagDown: true, diagUp: true, five: true, three: true });
});

test("よんもく: 42マス埋まって勝敗がなければ引き分け", async ({ page }) => {
  await startPvp(page);
  await page.evaluate(() => {
    // 4つ並ばない模様で最後の1マス（最上段・右端）だけ空ける
    const rows = [
      "RRYYRRY",
      "YYRRYYR",
      "RRYYRRY",
      "YYRRYYR",
      "RRYYRRY",
      "YYRRYYR",
    ];
    const board = rows.map((row) => row.split(""));
    board[0][6] = null;
    window.ConnectFour.setBoardForTest(board, "R");
  });
  await dropCol(page, 6);
  await expect(page.locator("#result")).toContainText("ひきわけ");
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.over).toBe(true);
  expect(st.score).toEqual({ p1: 0, p2: 0, draw: 1 });
});

test("よんもく: CPUふつう・つよいは勝ち手を選び、相手のリーチを防ぐ", async ({ page }) => {
  await gotoGame(page);
  const moves = await page.evaluate(() => {
    const C = window.ConnectFour;
    const rand = () => 0;
    function boardWith(cells) {
      const board = Array.from({ length: 6 }, () => Array(7).fill(null));
      cells.forEach(([r, c, m]) => { board[r][c] = m; });
      return board;
    }
    // CPU(黄)が最下段 0,1,2 と並んでいて 3 で勝てる
    const winBoard = boardWith([[5, 0, "Y"], [5, 1, "Y"], [5, 2, "Y"], [5, 4, "R"], [5, 5, "R"]]);
    // プレイヤー(赤)が最下段 0,1,2 と並んでいて 3 を防ぐべき
    const blockBoard = boardWith([[5, 0, "R"], [5, 1, "R"], [5, 2, "R"], [5, 5, "Y"], [4, 5, "Y"]]);
    return {
      normalWin: C.chooseCpuMove(winBoard, "Y", "normal", rand),
      normalBlock: C.chooseCpuMove(blockBoard, "Y", "normal", rand),
      hardWin: C.chooseCpuMove(winBoard, "Y", "hard", rand),
      hardBlock: C.chooseCpuMove(blockBoard, "Y", "hard", rand),
    };
  });
  expect(moves).toEqual({ normalWin: 3, normalBlock: 3, hardWin: 3, hardBlock: 3 });
});

test("よんもく: 落下中・CPU思考中は盤面がロックされる", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-level="easy"]');
  await page.click('[data-first="p1"]');
  await page.click("#startBtn");
  // プレイヤーが落とした直後に連打しても置けない
  await page.locator('[data-col="0"]').first().click();
  await page.locator('[data-col="1"]').first().click();
  await page.locator('[data-col="2"]').first().click();
  const during = await page.evaluate(() => window.ConnectFour.getState());
  expect(during.board.flat().filter((c) => c === "R").length).toBe(1);
  // CPUが落とし終わるのを待つ
  await page.waitForFunction(() => {
    const st = window.ConnectFour.getState();
    return !st.locked && st.board.flat().filter((c) => c === "Y").length === 1;
  });
  const after = await page.evaluate(() => window.ConnectFour.getState());
  expect(after.board.flat().filter((c) => c === "R").length).toBe(1);
  expect(after.turn).toBe("R");
});

test("よんもく: もういっかいで先攻が交代しスコアは維持される", async ({ page }) => {
  await startPvp(page);
  for (const col of [0, 1, 0, 1, 0, 1, 0]) {
    await dropCol(page, col);
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await page.click("#rematchBtn");
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.board.flat().every((c) => c === null)).toBe(true);
  expect(st.starter).toBe("Y"); // 先攻が黄（2P）に交代、色は固定
  expect(st.turn).toBe("Y");
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
  await expect(page.locator("#turn")).toContainText("2Pの ばん");
});

test("よんもく: 音ON/OFFが切り替わり保存される", async ({ page }) => {
  await gotoGame(page);
  const btn = page.locator("#soundBtn");
  const initial = await btn.getAttribute("aria-pressed");
  await btn.click();
  const toggled = await btn.getAttribute("aria-pressed");
  expect(toggled).not.toBe(initial);
  const saved = await page.evaluate(() => window.localStorage.getItem("connect-four-sound"));
  expect(saved).toBe(toggled === "true" ? "on" : "off");
  await page.reload();
  await expect(page.locator("#soundBtn")).toHaveAttribute("aria-pressed", toggled);
});

test("よんもく: タイトルに戻るとスコアがリセットされタイマーが残らない", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-first="p2"]'); // プレイヤー後攻＝CPUが先に落とす
  await page.click("#startBtn");
  // CPUの待ち時間中にタイトルへ戻る
  await page.click("#backBtn");
  await expect(page.locator("#startBtn")).toBeVisible();
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => window.ConnectFour.getState());
  expect(st.screen).toBe("title");
  expect(st.board.flat().every((c) => c === null)).toBe(true);
  expect(st.score).toEqual({ p1: 0, p2: 0, draw: 0 });
});
