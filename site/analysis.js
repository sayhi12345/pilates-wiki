const planPhases = ["暖身", "主訓練", "收操"];
const planSides = ["雙側", "左側", "右側"];

function setupKey(text) {
  return text.replace(/[\s*]/g, "").replace(/。$/, "");
}

function setupChange(current, next) {
  if (!current || !next) return null;
  const from = byId.get(current.exerciseId);
  const to = byId.get(next.exerciseId);
  const before = current.apparatusSetup?.trim() || from?.setup || "";
  const after = next.apparatusSetup?.trim() || to?.setup || "";
  const machine = e => e?.sourceLabel.replace(/中高階|初級|中級/g, "") || "";
  const origin = machine(from);
  const destination = machine(to);
  const machineChanged = Boolean(origin && destination && origin !== destination);
  if (!machineChanged && setupKey(before) === setupKey(after)) return null;
  return { before, after, origin, destination, machineChanged };
}

function durationMs(item) {
  const ms = Math.round(item.minutes * 60000);
  return Number.isSafeInteger(ms) && ms > 0 ? ms : 0;
}

function analyzePlan(items, target) {
  const coverage = {};
  const minutes = { 暖身: 0, 主訓練: 0, 收操: 0, 未分類: 0 };
  const alerts = [];
  const sides = new Map();
  let changes = 0;
  let unknown = 0;
  let untimed = 0;
  items.forEach((item, i) => {
    const exercise = byId.get(item.exerciseId);
    minutes[item.phase || "未分類"] += Number(item.minutes) || 0;
    if (!durationMs(item)) untimed++;
    if (!exercise) unknown++;
    const change = setupChange(items[i - 1], item);
    if (change?.before && change.after) changes++;
    if (item.side === "左側" || item.side === "右側") {
      const balance = sides.get(item.exerciseId) || 0;
      sides.set(item.exerciseId, balance + (item.side === "左側" ? 1 : -1));
    } else if (!item.side && /每側|左右交替|換側|換腿|換邊/.test(exercise?.flow)) {
      alerts.push(`第 ${i + 1} 項「${exercise.title}」有換側提示，尚未標示練習側別。`);
    }
  });
  for (const [id, balance] of sides) {
    if (balance) alerts.push(`「${byId.get(id)?.title || id}」缺${balance > 0 ? "右側" : "左側"} ${Math.abs(balance)} 項。`);
  }
  for (const group of data.muscleGroups) {
    let run = 0;
    coverage[group.key] = 0;
    items.forEach((item, i) => {
      if (byId.get(item.exerciseId)?.muscleKeys.includes(group.key)) {
        coverage[group.key]++;
        run++;
      } else run = 0;
      if (run >= 3 && !byId.get(items[i + 1]?.exerciseId)?.muscleKeys.includes(group.key)) {
        alerts.push(`第 ${i + 2 - run}–${i + 1} 項連續 ${run} 個動作涵蓋${shortMuscleLabel(group.key, group.label)}。`);
      }
    });
  }
  const total = Object.values(minutes).reduce((sum, v) => sum + v, 0);
  if (unknown) alerts.unshift(`${unknown} 個動作已不在動作庫，肌群與器材資料可能不完整。`);
  if (untimed) alerts.unshift(`${untimed} 個動作尚未設定時間。`);
  if (target && total > target) alerts.unshift(`超過目標 ${Number((total - target).toFixed(2))} 分鐘。`);
  return { coverage, minutes, alerts, changes, total };
}

function renderAnalysis(items, target) {
  if (!items.length) return "";
  const { coverage, minutes, changes, total, alerts } = analyzePlan(items, target);
  const bar = (name, count, max, label) => `<div class="analysis-bar">
    <span>${name}</span><progress aria-label="${name}" value="${count}" max="${max || 1}"></progress>
    <b>${label}</b></div>`;
  return `
    <div class="analysis-grid">
      <section>
        <h3>肌群涵蓋率</h3>
        <small>占全課 ${items.length} 個動作的比例，同一動作可計入多個肌群。</small>
        ${data.muscleGroups.map(({ key, label }) =>
          bar(shortMuscleLabel(key, label), coverage[key], items.length, Math.round(coverage[key] / items.length * 100) + "%")
        ).join("")}
      </section>
      <section>
        <h3>時間分配 <span>共 ${Number(total.toFixed(2))} 分鐘</span></h3>
        ${Object.entries(minutes).map(([phase, value]) => bar(phase, value, total, Number(value.toFixed(2)) + " 分")).join("")}
        <h3 class="setup-count">器材切換 <span>${changes} 處設定差異</span></h3>
        <small>按相鄰動作的器械與設定文字比對，實際調整請逐項確認。</small>
      </section>
    </div>
    ${alerts.length === 1 ? `<div class="plan-checks">排課提醒 · ${escapeHtml(alerts[0])}</div>` : ""}
    ${alerts.length > 1 ? `<details class="plan-checks">
      <summary>排課提醒 · ${alerts.length} 項　${escapeHtml(alerts[0])}</summary>
      <ul>${alerts.slice(1).map(text => `<li>${escapeHtml(text)}</li>`).join("")}</ul>
    </details>` : ""}`;
}

function renderSetupChange(current, next, compact = false) {
  const change = setupChange(current, next);
  if (!change) return "";
  const { before, after, origin, destination, machineChanged } = change;
  if (!before || !after) return '<div class="setup-change">器材設定不完整，請核對前後動作。</div>';
  const heading = machineChanged ? `更換器械 · ${origin} → ${destination}` : "核對器材設定";
  function highlight(text, other) {
    if (text.includes("**")) return renderProse(text);
    const clauses = other.split(/[，。；\n]/).map(setupKey);
    return text.split(/([，。；\n])/).map(part =>
      /^[，。；\n]$/.test(part) || clauses.includes(setupKey(part))
        ? escapeHtml(part) : `<mark>${escapeHtml(part)}</mark>`
    ).join("");
  }
  return `<details class="setup-change" ${compact ? "" : "open"}>
    <summary>${escapeHtml(heading)}</summary>
    <div class="setup-pair">
      <div><b>前一項</b>${highlight(before, after)}</div>
      <div><b>下一項</b>${highlight(after, before)}</div>
    </div>
  </details>`;
}
