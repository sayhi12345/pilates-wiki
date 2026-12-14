const assert = require("node:assert/strict");
const fs = require("node:fs");
global.window = {};
require("../site/data.js");
const data = window.PILATES_DATA;
const byId = new Map(data.exercises.map(e => [e.id, e]));
let serial = 0;
const uid = () => String(++serial);
const source = fs.readFileSync("site/planner.js", "utf8");
eval(source.slice(0, source.indexOf("const assistant =")));

const config = { minutes: 51, people: 1, targets: ["hips_legs", "core"], warm: true, cool: true, groupSetup: true };
for (const machine of ["平衡椅", "塑身機", "凱迪拉克"]) {
  for (const level of ["初級", "中級", "高階"]) {
    for (const people of [1, 4]) {
      const options = { ...config, machine, level, people };
      const pools = draftPools(options);
      const rows = buildDraft(options, pools, []);
      if (machine === "塑身機" && level === "高階") {
        assert.match(rows, /沒有符合/);
        continue;
      }
      assert.equal(rows[0].phase, "暖身");
      assert.equal(rows.at(-1).phase, "收操");
      assert.equal(new Set(rows.map(row => row.exerciseId)).size, rows.length);
      assert.equal(rows.reduce((total, row) => total + row.minutes, 0), 51);
      const main = rows.slice(1, -1).map(row => byId.get(row.exerciseId));
      for (const e of main) {
        assert.ok(e.sourceLabel.startsWith(machine));
        assert.ok(e.difficulty.replace("基礎", "初級").endsWith(level));
        assert.ok(config.targets.some(key => e.muscleKeys.includes(key)));
        if (people > 1) assert.doesNotMatch(e.setup, /受訓|監督|專業人員/);
      }
      for (const key of config.targets) assert.ok(main.some(e => e.muscleKeys.includes(key)));
      rows[2].locked = true;
      assert.equal(buildDraft(options, pools, rows)[2].exerciseId, rows[2].exerciseId);
      rows[0].locked = true;
      assert.match(buildDraft({ ...options, warm: false }, pools, rows), /鎖定/);
    }
  }
}

const options = { ...config, minutes: 12, warm: false, cool: false, targets: [] };
const pool = ["a", "b", "c"].map((id, i) => ({ id, setup: i < 2 ? "same" : "other", muscleKeys: [] }));
pool.forEach(e => byId.set(e.id, e));
const rows = buildDraft(options, { 主訓練: pool }, [{ phase: "主訓練", locked: true, exerciseId: "a" }]);
assert.deepEqual(rows.map(item => item.minutes), [4, 4, 4]);
assert.deepEqual(rows.map(item => item.exerciseId), ["a", "b", "c"]);

const session = { durations: [60000, 30000, 90000], left: 60000, last: 0, index: 0 };
advanceClock(session, 500);
assert.equal(clockText(session.left), "01:00");
session.paused = true;
advanceClock(session, 50000);
assert.equal(session.left, 59500);
session.paused = false;
session.last = 50000;
advanceClock(session, 140000);
assert.equal(session.index, 2);
assert.equal(session.left, 89500);
advanceClock(session, 235000);
assert.equal(session.index, 3);
assert.equal(clockText(session.left), "00:00");
