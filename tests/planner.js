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

const app = fs.readFileSync("site/app.js", "utf8");
eval(fs.readFileSync("site/analysis.js", "utf8"));
eval(app.slice(app.indexOf("function planTotalMinutes"), app.indexOf("function setPlannerStatus")));
eval(app.slice(app.indexOf("function renderDuration"), app.indexOf("function renderPlanner()")));
const state = { plan: { items: [{ minutes: 30 }, { minutes: "" }], durationTarget: 30 } };
assert.match(renderDuration(), /1 項待填時間/);
assert.doesNotMatch(renderDuration(), /符合目標/);
for (const minutes of [0, -1, 1e-8, 1e20]) {
  state.plan.items[1].minutes = minutes;
  assert.match(renderDuration(), /1 項待填時間/);
  assert.equal(durationMs({ minutes }), 0);
}
assert.equal(durationMs({ minutes: 0.5 }), 30000);
state.plan.items[1].minutes = 5;
assert.match(renderDuration(), /超出 5 分鐘/);
state.plan.durationTarget = 35;
assert.match(renderDuration(), /符合目標/);
assert.match(renderDuration(), /value="35" max="35"/);
state.plan.durationTarget = 0;
assert.doesNotMatch(renderDuration(), /<progress/);

eval(app.slice(app.indexOf("function shortMuscleLabel"), app.indexOf("function filteredExercises")));
const step = { exerciseId: "chair-side-step-down", minutes: 4, phase: "主訓練" };
const left = { ...step, side: "左側" };
const right = { ...step, side: "右側" };
const warm = { exerciseId: "reformer_beginner-footwork", minutes: 2, phase: "暖身" };
const cool = { exerciseId: "reformer_beginner-adductor-stretch", minutes: 1, phase: "收操" };
eval(app.slice(app.indexOf("function phaseHeadings"), app.indexOf("function renderPlanEditor")));
assert.deepEqual(phaseHeadings([warm, left, right, cool, left]), [
  "暖身 · 2 分", "主訓練 · 8 分", "", "收操 · 1 分", "主訓練 · 4 分",
]);
assert.deepEqual(phaseHeadings([{ minutes: "" }, { minutes: 4 }]), ["未分類 · 4 分", ""]);
const report = analyzePlan([warm, left, right, cool], 9);
assert.equal(report.coverage.core, 2);
assert.equal(report.coverage.hips_legs, 4);
assert.equal(report.changes, 2);
assert.equal(report.minutes.主訓練, 8);
assert.equal(report.minutes.暖身, 2);
assert.equal(report.minutes.收操, 1);
assert.ok(report.alerts.some(text => text.includes("超過目標 2 分鐘")));
assert.ok(report.alerts.some(text => text.includes("髖腿") && text.includes("1–4")));
assert.ok(!report.alerts.some(text => text.includes("側向下階")));
assert.ok(analyzePlan([left], 4).alerts.some(text => text.includes("缺右側")));
assert.ok(analyzePlan([step], 4).alerts.some(text => text.includes("未標示")));
assert.equal(analyzePlan([{ ...step, side: "雙側" }], 4).alerts.length, 0);
assert.equal(analyzePlan([left, right, step], 20).changes, 0);
assert.equal(analyzePlan([warm, { exerciseId: "old", minutes: 3 }, warm], 8).minutes.未分類, 3);
assert.equal(analyzePlan([], 10).changes, 0);
assert.equal(setupChange(warm, { ...warm, apparatusSetup: "腳踏桿1號位，掛3或4根彈簧，依個人需要調整頭墊。" }), null);
assert.ok(setupChange(warm, { ...step, apparatusSetup: byId.get(warm.exerciseId).setup }).machineChanged);
assert.equal(setupChange(step, { ...step, apparatusSetup: "低位 2 根重彈簧" }).after, "低位 2 根重彈簧");
