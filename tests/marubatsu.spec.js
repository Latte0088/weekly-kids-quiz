const { test, expect } = require("@playwright/test");

async function gotoGame(page) {
  await page.goto("/games/marubatsu/");
  await expect(page.locator("#startBtn")).toBeVisible();
}

async function startPvp(page) {
  await gotoGame(page);
  await page.click('[data-mode="pvp"]');
  await page.click('[data-first="O"]');
  await page.click("#startBtn");
  await expect(page.locator("#board")).toBeVisible();
}

function cell(page, i) {
  return page.locator('[data-cell="' + i + '"]');
}

test("まるばつ: ゲーム一覧から辿れてタイトルが表示される", async ({ page }) => {
  await page.goto("/games/");
  await page.click('a[href="marubatsu/"]');
  await expect(page).toHaveURL(/\/games\/marubatsu\/$/);
  await expect(page.locator("#startBtn")).toBeVisible();
  await expect(page.locator('[data-mode="pvp"]')).toBeVisible();
  await expect(page.locator('[data-mode="cpu"]')).toBeVisible();
});

test("まるばつ: ふたり戦で横一列そろえたら勝ち、終了後は入力できない", async ({ page }) => {
  await startPvp(page);
  // 1P(◯): 0,1,2 / 2P(✕): 3,4
  for (const i of [0, 3, 1, 4, 2]) {
    await cell(page, i).click();
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await expect(cell(page, 0)).toHaveClass(/win/);
  await expect(cell(page, 1)).toHaveClass(/win/);
  await expect(cell(page, 2)).toHaveClass(/win/);
  await expect(page.locator("#score")).toContainText("1P 1");
  // 終了後に空きマスを押しても置けない
  await cell(page, 8).click();
  await expect(cell(page, 8)).toHaveText("");
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.over).toBe(true);
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
});

test("まるばつ: 引き分け判定とスコア", async ({ page }) => {
  await startPvp(page);
  // ◯ ✕ ◯ / ◯ ✕ ✕ / ✕ ◯ ◯ になる手順（途中で決着しない）
  for (const i of [0, 1, 2, 4, 3, 5, 7, 6, 8]) {
    await cell(page, i).click();
  }
  await expect(page.locator("#result")).toContainText("ひきわけ");
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.over).toBe(true);
  expect(st.score).toEqual({ p1: 0, p2: 0, draw: 1 });
});

test("まるばつ: 勝利判定は8ラインすべてで効く", async ({ page }) => {
  await gotoGame(page);
  const results = await page.evaluate(() => {
    const M = window.Marubatsu;
    return M.LINES.map((line) => {
      const board = Array(9).fill(null);
      line.forEach((i) => { board[i] = "X"; });
      const w = M.winnerOf(board);
      return w && w.mark === "X" && w.line.join(",") === line.join(",");
    });
  });
  expect(results).toEqual([true, true, true, true, true, true, true, true]);
});

test("まるばつ: CPUふつうは勝ち手を選び、相手のリーチを防ぐ", async ({ page }) => {
  await gotoGame(page);
  const moves = await page.evaluate(() => {
    const M = window.Marubatsu;
    const rand = () => 0;
    // CPU(✕)が 0,1 と並んでいて 2 で勝てる
    const winBoard = ["X", "X", null, "O", "O", null, null, null, null];
    // プレイヤー(◯)が 0,1 と並んでいて 2 を防ぐべき
    const blockBoard = ["O", "O", null, null, "X", null, null, null, "X"];
    return {
      win: M.chooseCpuMove(winBoard.slice(), "X", "normal", rand),
      block: M.chooseCpuMove(blockBoard.slice(), "X", "normal", rand),
    };
  });
  expect(moves.win).toBe(2);
  expect(moves.block).toBe(2);
});

test("まるばつ: CPUつよいは全手順を網羅しても負けない", async ({ page }) => {
  await gotoGame(page);
  const result = await page.evaluate(() => {
    const M = window.Marubatsu;
    const rand = () => 0; // 同点手の選択を固定して網羅する
    let games = 0;
    let cpuLosses = 0;

    // プレイヤーの全手順を列挙し、CPUは chooseCpuMove(hard) に従う
    function play(board, turnMark, cpuMark) {
      const w = M.winnerOf(board);
      if (w) {
        games++;
        if (!w.draw && w.mark !== cpuMark) cpuLosses++;
        return;
      }
      if (turnMark === cpuMark) {
        const idx = M.chooseCpuMove(board.slice(), cpuMark, "hard", rand);
        board[idx] = cpuMark;
        play(board, cpuMark === "O" ? "X" : "O", cpuMark);
        board[idx] = null;
      } else {
        for (let i = 0; i < 9; i++) {
          if (!board[i]) {
            board[i] = turnMark;
            play(board, cpuMark, cpuMark);
            board[i] = null;
          }
        }
      }
    }

    // CPUが後攻（✕）の場合と先攻（◯）の場合の両方
    play(Array(9).fill(null), "O", "X");
    play(Array(9).fill(null), "O", "O");
    return { games, cpuLosses };
  });
  expect(result.games).toBeGreaterThan(100);
  expect(result.cpuLosses).toBe(0);
});

test("まるばつ: CPU思考中は盤面がロックされる", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-level="easy"]');
  await page.click('[data-first="O"]');
  await page.click("#startBtn");
  // プレイヤーが置いた直後（CPUの待ち時間中）に別のマスを連打しても置けない
  await cell(page, 0).click();
  await cell(page, 1).click();
  await cell(page, 2).click();
  const during = await page.evaluate(() => window.Marubatsu.getState());
  expect(during.board.filter((c) => c === "O").length).toBe(1);
  // CPUが置き終わるのを待つ
  await page.waitForFunction(() => {
    const b = window.Marubatsu.getState().board;
    return b.filter((c) => c === "X").length === 1;
  });
  const after = await page.evaluate(() => window.Marubatsu.getState());
  expect(after.board.filter((c) => c === "O").length).toBe(1);
  expect(after.locked).toBe(false);
});

test("まるばつ: もういっかいで先攻が交代しスコアは維持される（ふたり戦）", async ({ page }) => {
  await startPvp(page);
  for (const i of [0, 3, 1, 4, 2]) {
    await cell(page, i).click();
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await page.click("#rematchBtn");
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.board.every((c) => c === null)).toBe(true);
  expect(st.starterMark).toBe("X"); // 先攻が✕（2P）に交代
  expect(st.turnMark).toBe("X");
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
  await expect(page.locator("#turn")).toContainText("2Pの ばん");
});

test("まるばつ: CPU戦のもういっかいでプレイヤーの記号が入れ替わる", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-level="hard"]');
  await page.click('[data-first="O"]');
  await page.click("#startBtn");
  // つよい相手に適当に置き続けて対戦を終わらせる
  for (let n = 0; n < 9; n++) {
    const st = await page.evaluate(() => window.Marubatsu.getState());
    if (st.over) break;
    if (st.turnMark === st.playerMark && !st.locked) {
      const empty = st.board.findIndex((c) => c === null);
      if (empty >= 0) await cell(page, empty).click();
    }
    await page.waitForTimeout(500);
  }
  await page.waitForFunction(() => window.Marubatsu.getState().over);
  const before = await page.evaluate(() => window.Marubatsu.getState());
  expect(before.playerMark).toBe("O");
  await page.click("#rematchBtn");
  const after = await page.evaluate(() => window.Marubatsu.getState());
  expect(after.playerMark).toBe("X");
  expect(after.score).toEqual(before.score);
});

test("まるばつ: 音ON/OFFが切り替わり保存される", async ({ page }) => {
  await gotoGame(page);
  const btn = page.locator("#soundBtn");
  const initial = await btn.getAttribute("aria-pressed");
  await btn.click();
  const toggled = await btn.getAttribute("aria-pressed");
  expect(toggled).not.toBe(initial);
  const saved = await page.evaluate(() => window.localStorage.getItem("marubatsu-sound"));
  expect(saved).toBe(toggled === "true" ? "on" : "off");
  // 再読み込みしても設定が残る
  await page.reload();
  await expect(page.locator("#soundBtn")).toHaveAttribute("aria-pressed", toggled);
});

test("まるばつ: タイトルに戻るとスコアがリセットされCPUタイマーが残らない", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-mode="cpu"]');
  await page.click('[data-first="X"]'); // プレイヤー後攻＝CPUが先に置く
  await page.click("#startBtn");
  // CPUの待ち時間中にタイトルへ戻る
  await page.click("#backBtn");
  await expect(page.locator("#startBtn")).toBeVisible();
  await page.waitForTimeout(700);
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.screen).toBe("title");
  expect(st.board.every((c) => c === null)).toBe(true);
  expect(st.score).toEqual({ p1: 0, p2: 0, draw: 0 });
});

async function startPvpInfinity(page) {
  await gotoGame(page);
  await page.click('[data-rule="infinity"]');
  await page.click('[data-mode="pvp"]');
  await page.click('[data-first="O"]');
  await page.click("#startBtn");
  await expect(page.locator("#board")).toBeVisible();
}

test("きえる: ルール切替で正しく始まる", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-rule="infinity"]');
  await expect(page.locator("#ruleHint")).toBeVisible();
  await expect(page.locator("#ruleHint")).toContainText("きえる");
  await page.click('[data-mode="pvp"]');
  await page.click("#startBtn");
  let st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.settings.rule).toBe("infinity");
  // タイトルに戻ってふつうに戻す
  await page.click("#backBtn");
  await page.click('[data-rule="normal"]');
  await expect(page.locator("#ruleHint")).toBeHidden();
  await page.click("#startBtn");
  st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.settings.rule).toBe("normal");
});

test("きえる: 4個目を置くと最古の記号が消えて3個に保たれる", async ({ page }) => {
  await startPvpInfinity(page);
  // ◯:0,1,8 / ✕:3,4,6 のあと ◯が7に4個目
  for (const i of [0, 3, 1, 4, 8, 6, 7]) {
    await cell(page, i).click();
  }
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.board[0]).toBeNull();
  expect(st.board.filter((c) => c === "O").length).toBe(3);
  expect(st.moves.O).toEqual([1, 8, 7]);
  expect(st.over).toBe(false);
  // 消えたマス（0）に次のターンで置ける（✕の4個目で✕の最古3が消える）
  await cell(page, 0).click();
  const st2 = await page.evaluate(() => window.Marubatsu.getState());
  expect(st2.board[0]).toBe("X");
  expect(st2.board[3]).toBeNull();
  expect(st2.board.filter((c) => c === "X").length).toBe(3);
});

test("きえる: 消える記号を含めて揃えても勝ちにならない", async ({ page }) => {
  await startPvpInfinity(page);
  // ◯:0,1,8 / ✕:3,4,6 のあと ◯が2に置くと 0,1,2 だが0が消える
  for (const i of [0, 3, 1, 4, 8, 6, 2]) {
    await cell(page, i).click();
  }
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.over).toBe(false);
  expect(st.board[0]).toBeNull();
  await expect(page.locator("#result")).toHaveText("");
});

test("きえる: 消えた後の3個で揃えば勝ちになる", async ({ page }) => {
  await startPvpInfinity(page);
  // ◯:6,0,1 / ✕:3,4,8 のあと ◯が2に置くと6が消えて 0,1,2 で勝ち
  for (const i of [6, 3, 0, 4, 1, 8, 2]) {
    await cell(page, i).click();
  }
  await expect(page.locator("#result")).toContainText("1Pの かち");
  await expect(cell(page, 0)).toHaveClass(/win/);
  await expect(cell(page, 1)).toHaveClass(/win/);
  await expect(cell(page, 2)).toHaveClass(/win/);
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.board[6]).toBeNull();
  expect(st.score).toEqual({ p1: 1, p2: 0, draw: 0 });
});

test("きえる: 消える予告が両プレイヤー分出てガイドも表示される", async ({ page }) => {
  await startPvpInfinity(page);
  // ◯:0,1,8 / ✕:3,4,6 まで置くと次は◯の番
  for (const i of [0, 3, 1, 4, 8, 6]) {
    await cell(page, i).click();
  }
  // 手番の◯の最古（0）は濃く、相手✕の最古（3）は薄く予告
  await expect(cell(page, 0)).toHaveClass(/soon-mine/);
  await expect(cell(page, 3)).toHaveClass(/soon-other/);
  await expect(page.locator("#guide")).toContainText("きえるよ");
});

test("きえる: CPUふつうは消えた後も揃う勝ち手を取り、相手の勝ちを防ぐ", async ({ page }) => {
  await gotoGame(page);
  const moves = await page.evaluate(() => {
    const M = window.Marubatsu;
    const rand = () => 0;
    // CPU(✕)のキュー[6,0,1]：2に置くと6が消えて0,1,2で勝ち
    const winBoard = ["X", "X", null, "O", "O", null, "X", null, "O"];
    const winMoves = { O: [3, 4, 8], X: [6, 0, 1] };
    // プレイヤー(◯)のキュー[6,0,1]：次に2で勝つので防ぐ
    const blockBoard = ["O", "O", null, "X", null, "X", "O", "X", null];
    const blockMoves = { O: [6, 0, 1], X: [3, 5, 7] };
    return {
      win: M.chooseCpuMove(winBoard.slice(), "X", "normal", rand, "infinity", winMoves),
      block: M.chooseCpuMove(blockBoard.slice(), "X", "normal", rand, "infinity", blockMoves),
    };
  });
  expect(moves.win).toBe(2);
  expect(moves.block).toBe(2);
});

test("きえる: CPUつよいは即勝ち手を取り、相手の即勝ちを防ぐ", async ({ page }) => {
  await gotoGame(page);
  const moves = await page.evaluate(() => {
    const M = window.Marubatsu;
    const rand = () => 0;
    const winBoard = ["X", "X", null, "O", "O", null, "X", null, "O"];
    const winMoves = { O: [3, 4, 8], X: [6, 0, 1] };
    const blockBoard = ["O", "O", null, "X", null, "X", "O", "X", null];
    const blockMoves = { O: [6, 0, 1], X: [3, 5, 7] };
    return {
      win: M.chooseCpuMove(winBoard.slice(), "X", "hard", rand, "infinity", winMoves),
      block: M.chooseCpuMove(blockBoard.slice(), "X", "hard", rand, "infinity", blockMoves),
    };
  });
  expect(moves.win).toBe(2);
  expect(moves.block).toBe(2);
});

test("きえる: CPU戦でも対戦が進み記号が3個を超えない", async ({ page }) => {
  await gotoGame(page);
  await page.click('[data-rule="infinity"]');
  await page.click('[data-mode="cpu"]');
  await page.click('[data-level="normal"]');
  await page.click('[data-first="O"]');
  await page.click("#startBtn");
  for (let n = 0; n < 8; n++) {
    const st = await page.evaluate(() => window.Marubatsu.getState());
    if (st.over) break;
    expect(st.board.filter((c) => c === "O").length).toBeLessThanOrEqual(3);
    expect(st.board.filter((c) => c === "X").length).toBeLessThanOrEqual(3);
    if (st.turnMark === st.playerMark && !st.locked) {
      const empty = st.board.findIndex((c) => c === null);
      if (empty >= 0) await cell(page, empty).click();
    }
    await page.waitForTimeout(500);
  }
  const st = await page.evaluate(() => window.Marubatsu.getState());
  expect(st.settings.rule).toBe("infinity");
  expect(st.board.filter((c) => c === "O").length).toBeLessThanOrEqual(3);
  expect(st.board.filter((c) => c === "X").length).toBeLessThanOrEqual(3);
});
