function distributeTime(items, minutes) {
  items.forEach((item, i) => {
    item.minutes = Math.floor(minutes / items.length) + Number(i < minutes % items.length);
  });
}

function draftPools({ machine, people, level, targets }) {
  const eligible = data.exercises.filter(e => e.sourceLabel.startsWith(machine) &&
    (people === 1 || !/受訓|監督|專業人員|保護者/.test(e.setup)));
  const basic = eligible.filter(e => /初級|基礎/.test(e.difficulty));
  return {
    暖身: basic.filter(e => /^(五大基本原則|後卷|呼吸|腳部練習|第二種姿勢|腳踝練習)$/.test(e.title)),
    主訓練: eligible.filter(e => e.difficulty.replace(machine, "").replace("基礎", "初級") === level &&
      (!targets.length || targets.some(key => e.muscleKeys.includes(key)))),
    收操: basic.filter(e => /^(美人魚姿|美人魚跪姿|側伸展|伸展內收肌|單側大腿伸展|芭蕾伸展跪姿|站立落踵與提踵)$/.test(e.title)),
  };
}

function buildDraft(options, pools, previous) {
  const { minutes, people, targets, warm, cool, groupSetup } = options;
  const locked = previous.filter(item => item.locked);
  const used = new Set(locked.map(item => item.exerciseId));
  const count = Math.round(minutes / (people === 1 ? 4 : 5));
  const sections = { 暖身: [], 主訓練: [], 收操: [] };
  const missing = new Set(targets);
  const main = pools.主訓練;
  if (!main.length) return "沒有符合的主訓練，請調整難度或肌群。";
  for (const item of locked) {
    if (!pools[item.phase].some(e => e.id === item.exerciseId) ||
        (item.phase === "暖身" && !warm) || (item.phase === "收操" && !cool)) {
      return "新條件與鎖定項目衝突，請先解除鎖定。";
    }
    if (item.phase === "主訓練") byId.get(item.exerciseId).muscleKeys.forEach(key => missing.delete(key));
  }
  // Reserve the two end sections first so the main block cannot exhaust their choices.
  for (const phase of ["暖身", "收操", "主訓練"]) {
    const pool = pools[phase];
    const old = previous.filter(item => item.phase === phase);
    const rows = sections[phase];
    const pins = old.filter(item => item.locked);
    const size = phase === "主訓練"
      ? Math.max(1, count - Number(warm) - Number(cool), pins.length)
      : Number(phase === "暖身" ? warm : cool);
    for (let i = 0; i < size; i++) {
      if (old[i]?.locked || pins.length === size - i) {
        rows.push(pins.shift());
        continue;
      }
      const last = byId.get((rows.at(-1) || sections.暖身[0])?.exerciseId);
      const choices = pool.filter(e => !used.has(e.id));
      if (!choices.length) {
        rows.push(...pins);
        break;
      }
      const rank = e => {
        let score = Math.random();
        if (phase === "主訓練") {
          score += 10 * e.muscleKeys.filter(key => missing.has(key)).length;
          if (groupSetup && last) {
            if (e.setup === last.setup) score += 4;
            if (e.equipment === last.equipment) score += 2;
          }
        } else if (!main.includes(e)) score += 2;
        if (e.id === old[i]?.exerciseId) score -= 1;
        return score;
      };
      const pick = choices.map(e => ({ e, score: rank(e) })).sort((a, b) => b.score - a.score)[0].e;
      used.add(pick.id);
      if (phase === "主訓練") pick.muscleKeys.forEach(key => missing.delete(key));
      rows.push({ id: uid("draft"), exerciseId: pick.id, phase });
    }
    if (size && !rows.length) return "符合條件的動作不足，請調整課程結構或肌群。";
  }
  const result = [...sections.暖身, ...sections.主訓練, ...sections.收操];
  if (minutes < result.length) return "時間不足，請增加分鐘或減少鎖定項目。";
  distributeTime(result, minutes);
  return result;
}

function clockText(ms) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function advanceClock(session, now) {
  if (session.paused) return;
  session.left -= Math.max(0, now - session.last);
  session.last = now;
  while (session.left <= 0 && session.index < session.durations.length) {
    session.index++;
    session.left += session.durations[session.index] || 0;
  }
  session.left = Math.max(0, session.left);
}

const assistant = document.getElementById("assistant");
const criteria = document.getElementById("criteria");
const draftList = document.getElementById("draftList");
const draftStatus = document.getElementById("draftStatus");
const applyDraft = document.getElementById("applyDraft");
let draft = [];
let pools;
let options;

document.getElementById("targets").insertAdjacentHTML("beforeend", data.muscleGroups.map(({ key, label }) =>
  `<label><input type="checkbox" name="target" value="${key}">${shortMuscleLabel(key, label)}</label>`).join(""));

function openAssistant() {
  draft = [];
  criteria.querySelector("button").textContent = "產生草稿";
  criteria.minutes.value = Math.max(3, Math.round(state.plan.durationTarget || 60));
  draftList.innerHTML = '<p class="empty-state">選好條件後，點「產生草稿」。<br>可鎖定、替換動作，再套用到課表。</p>';
  draftStatus.textContent = "套用前不會修改原課表。";
  applyDraft.disabled = true;
  assistant.showModal();
}

criteria.addEventListener("input", () => {
  const advanced = criteria.level.options[2];
  advanced.disabled = criteria.machine.value === "塑身機";
  if (advanced.disabled && advanced.selected) criteria.level.value = "中級";
  applyDraft.disabled = true;
  draftStatus.textContent = "請依新條件產生草稿。";
});
criteria.level.options[2].disabled = true;

criteria.addEventListener("submit", event => {
  event.preventDefault();
  const params = new FormData(criteria);
  const config = {
    minutes: Number(criteria.minutes.value), people: Number(criteria.people.value),
    machine: criteria.machine.value, level: criteria.level.value, targets: params.getAll("target"),
    warm: criteria.warm.checked, cool: criteria.cool.checked, groupSetup: criteria.groupSetup.checked,
  };
  const choices = draftPools(config);
  const rows = buildDraft(config, choices, draft);
  if (typeof rows === "string") {
    draftStatus.textContent = rows;
    return;
  }
  draft = rows;
  options = config;
  pools = choices;
  criteria.querySelector("button").textContent = "重新產生草稿";
  applyDraft.disabled = false;
  renderDraft();
  draftList.scrollIntoView({ block: "start" });
});

function renderDraft() {
  const used = new Set(draft.map(item => item.exerciseId));
  const expanded = draftList.querySelector(".draft-analysis")?.open;
  draftList.innerHTML = `<details class="draft-analysis" ${expanded ? "open" : ""}>
    <summary>查看草稿分析</summary>${renderAnalysis(draft, options.minutes)}
  </details>` + draft.map((item, i) => {
    const e = byId.get(item.exerciseId);
    const choices = pools[item.phase].filter(other => other === e || !used.has(other.id));
    return `
      ${draft[i - 1]?.phase !== item.phase ? `<h3>${item.phase}</h3>` : ""}
      ${renderSetupChange(draft[i - 1], item, true)}
      <div class="planner-item" draggable="true" data-item-id="${escapeAttr(item.id)}">
        <span class="drag-handle" aria-hidden="true">⋮⋮</span>
        <img src="${escapeAttr(e.images[0])}" alt="">
        <div>
          <select aria-label="替換第 ${i + 1} 個動作" ${item.locked || choices.length === 1 ? "disabled" : ""}>
            ${choices.map(other => `<option value="${escapeAttr(other.id)}" ${other === e ? "selected" : ""}>${escapeHtml(other.title)} · ${other.pageLabel}</option>`).join("")}
          </select>
          <small>${item.minutes} 分 · ${e.muscleKeys.map(key => shortMuscleLabel(key)).join("、")}</small>
          <details><summary>器材設定</summary>${renderProse(e.setup)}</details>
        </div>
        <label><input type="checkbox" aria-label="鎖定第 ${i + 1} 個動作" ${item.locked ? "checked" : ""}>鎖定</label>
        ${draft[i - 1]?.phase === item.phase || draft[i + 1]?.phase === item.phase
          ? `<div class="planner-item-actions">${moveButtons(draft, i, true)}</div>` : ""}
      </div>`;
  }).join("");
  if (applyDraft.disabled) return;
  const missing = options.targets.filter(key => !draft.some(item => item.phase === "主訓練" && byId.get(item.exerciseId).muscleKeys.includes(key)));
  const tips = [];
  if (missing.length) tips.push(`主訓練未涵蓋${missing.map(key => shortMuscleLabel(key)).join("、")}`);
  if (options.minutes > draft.length * 6) tips.push("候選動作少，請檢查每項時長或放寬條件");
  draftStatus.textContent = `${draft.length} 個動作 · ${options.minutes} 分鐘｜` +
    (tips.join("。") || "鎖定後可重新產生，也可在段內拖曳。");
}

draftList.addEventListener("change", event => {
  const id = event.target.closest(".planner-item").dataset.itemId;
  const item = draft.find(row => row.id === id);
  if (event.target.type === "checkbox") item.locked = event.target.checked;
  else item.exerciseId = event.target.value;
  renderDraft();
  draftList.querySelector(`[data-item-id="${id}"] ${event.target.localName}`).focus({ preventScroll: true });
});

applyDraft.addEventListener("click", () => {
  if (state.plan.items.length && !window.confirm("套用草稿會取代目前課表與備註。確認取代？")) return;
  const { minutes, machine, level, people } = options;
  removedItem = null;
  state.plan = {
    ...createDefaultPlan(), title: `${machine}${level} · ${people === 1 ? "一對一" : people + " 人課"} · ${minutes} 分鐘`,
    durationTarget: minutes,
    items: draft.map(item => ({ ...planItem(byId.get(item.exerciseId), item.minutes), phase: item.phase })),
  };
  assistant.close();
  state.plannerTab = "edit";
  schedulePlanSave("已套用草稿，仍可調整時間與順序。");
  render();
});

const player = document.getElementById("player");
const lesson = document.getElementById("lesson");
const FLOW_STORAGE_KEY = "pilatesWiki.lessonFlowOpen";
let flowOpen = true;
try {
  flowOpen = localStorage.getItem(FLOW_STORAGE_KEY) !== "false";
} catch {
  // Keep the default when browser storage is blocked.
}

lesson.addEventListener("toggle", event => {
  const flow = event.target;
  if (!flow.matches(".lesson-flow") || flow.open === flowOpen) return;
  flowOpen = flow.open;
  try {
    localStorage.setItem(FLOW_STORAGE_KEY, String(flowOpen));
  } catch {
    // The preference still applies until the page is reloaded.
  }
}, true);

const voice = document.getElementById("voice");
const pause = document.getElementById("pause");
const progress = document.getElementById("classProgress");
const wakeStatus = document.getElementById("wakeStatus");
let session;
let wakeLock;
let interval;
voice.disabled = !window.speechSynthesis || !window.SpeechSynthesisUtterance;

async function keepAwake() {
  if (!player.open || document.hidden || session.done || (wakeLock && !wakeLock.released)) return;
  wakeStatus.textContent = "未保持螢幕常亮";
  if (!navigator.wakeLock) return;
  try {
    const lock = await navigator.wakeLock.request("screen");
    if (!player.open || session.done || (wakeLock && !wakeLock.released)) return lock.release();
    wakeLock = lock;
    wakeStatus.textContent = "螢幕常亮";
    lock.addEventListener("release", () => {
      if (wakeLock === lock) wakeStatus.textContent = "未保持螢幕常亮";
    });
  } catch {
    wakeStatus.textContent = "未保持螢幕常亮";
  }
}

function announce(text) {
  if (!voice.checked || voice.disabled) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "zh-TW";
  speech.onerror = event => {
    if (!["canceled", "interrupted"].includes(event.error)) {
      voice.checked = false;
      voice.parentElement.lastChild.textContent = "語音無法播放";
    }
  };
  speechSynthesis.speak(speech);
}

function startClass() {
  const items = state.plan.items;
  const durations = items.map(durationMs);
  const invalid = durations.indexOf(0);
  if (invalid !== -1) {
    window.alert(`請先設定第 ${invalid + 1} 個動作的有效分鐘數，或選「平均分配時間」。`);
    return;
  }
  session = { items, durations, index: 0, left: durations[0], last: Date.now(), paused: false };
  document.getElementById("className").textContent = state.plan.title;
  pause.parentElement.hidden = false;
  pause.textContent = "暫停";
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    session.fullscreen = true;
    document.documentElement.requestFullscreen().catch(() => {});
  }
  player.showModal();
  keepAwake();
  showExercise();
  tick();
  interval = setInterval(tick, 200);
}

function showExercise() {
  const { index, items } = session;
  const item = items[index];
  const next = items[index + 1];
  const exercise = byId.get(item?.exerciseId);
  const upcoming = byId.get(next?.exerciseId);
  const title = exercise?.title || item?.exerciseTitleSnapshot || "課程完成";
  if (!item) {
    session.done = true;
    clearInterval(interval);
    wakeLock?.release();
    wakeStatus.textContent = "";
    pause.parentElement.hidden = true;
    lesson.innerHTML = '<div class="class-finish" role="status"><h2>課程完成</h2><form method="dialog"><button class="planner-action">回到課表</button></form></div>';
    announce("課程完成");
    return;
  }
  const setup = item.apparatusSetup?.trim() || exercise?.setup;
  const nextSetup = next?.apparatusSetup?.trim() || upcoming?.setup;
  document.getElementById("previous").disabled = index === 0;
  document.getElementById("next").textContent = next ? "下一個" : "完成";
  lesson.innerHTML = `
    <article>
      <div class="lesson-heading" aria-live="polite">
        <b>動作 ${index + 1} / ${items.length}${item.phase ? " · " + item.phase : ""}${item.side ? " · " + item.side : ""}</b>
        <h2>${escapeHtml(title)}</h2>
        <span>${escapeHtml(exercise?.english || "動作庫中找不到")}</span>
      </div>
      <div class="lesson-images" tabindex="0" role="region" aria-label="動作示範圖，可左右捲動">${(exercise?.images || []).map((src, i) =>
        `<img src="${escapeAttr(src)}" alt="${escapeAttr(title)} 圖 ${i + 1}">`).join("")}</div>
      <div class="lesson-copy">
        ${item.note ? renderProse(item.note) : ""}
        ${setup ? `<h3>器材設定</h3>${renderProse(setup)}` : ""}
        <h3>教學提示</h3>${renderProse(item.cues || exercise?.keyPoints || "未填寫")}
        ${exercise ? `<details class="lesson-flow" ${flowOpen ? "open" : ""}><summary>動作流程</summary>${renderProse(exercise.flow)}</details>` : ""}
        ${item.alternatives ? `<h3>替代動作</h3>${renderProse(item.alternatives)}` : ""}
        <aside><strong>${next ? "下一個 · " + escapeHtml(upcoming?.title || next.exerciseTitleSnapshot) : "最後一個動作"}${next?.side ? " · " + next.side : ""}</strong>
          ${setup && nextSetup && renderSetupChange(item, next) || (nextSetup ? renderProse(nextSetup) : "")}
        </aside>
      </div>
    </article>`;
  lesson.scrollTop = 0;
  if (!session.paused) announce(title);
}

function tick() {
  const before = session.index;
  advanceClock(session, Date.now());
  if (before !== session.index) showExercise();
  const { durations, index, left } = session;
  const remaining = durations.slice(index + 1).reduce((sum, ms) => sum + ms, left);
  progress.max = durations.reduce((sum, ms) => sum + ms, 0);
  progress.value = progress.max - remaining;
  document.getElementById("countdown").textContent = clockText(left);
  document.getElementById("remaining").textContent = clockText(remaining);
}

function moveClass(delta) {
  if (session.done || session.index + delta < 0) return;
  session.index += delta;
  session.left = session.durations[session.index] || 0;
  session.last = Date.now();
  showExercise();
  tick();
}

document.getElementById("previous").onclick = () => moveClass(-1);
document.getElementById("next").onclick = () => moveClass(1);
document.getElementById("extend").onclick = () => {
  session.durations[session.index] += 30000;
  session.left += 30000;
  tick();
};
pause.onclick = () => {
  tick();
  if (session.done) return;
  session.paused = !session.paused;
  session.last = Date.now();
  pause.textContent = session.paused ? "繼續" : "暫停";
  if (session.paused && voice.checked) speechSynthesis.cancel();
};
voice.onchange = () => {
  if (voice.checked) {
    voice.parentElement.lastChild.textContent = "語音提醒";
    announce(lesson.querySelector("h2").textContent);
  } else speechSynthesis.cancel();
};
document.addEventListener("visibilitychange", () => {
  if (player.open && !document.hidden) {
    tick();
    keepAwake();
  }
});
player.addEventListener("close", () => {
  clearInterval(interval);
  wakeLock?.release();
  if (voice.checked) speechSynthesis.cancel();
  if (session.fullscreen && document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
