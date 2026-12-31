const data = window.PILATES_DATA || { muscleGroups: [], exercises: [], tagCounts: {} };

const state = {
  mode: "index",
  plannerTab: "edit",
  muscle: "all",
  tag: "",
  query: "",
  source: "all",
  selectedId: "",
  detailOpen: false,
  lightbox: null,
  plan: null,
  draggedItemId: "",
  previewExpandedItemId: "",
  plannerStatus: "",
};

let lastLightboxTrigger = null;
let lightboxTouchStart = null;
let saveTimer = null;
let removedItem = null;
let pointerDrag = null;

const PLAN_STORAGE_KEY = "pilatesWiki.activeClassPlan.v1";
const PLAN_SCHEMA_VERSION = 1;
const SHARE_HASH_PREFIX = "#plan=";
const SHARE_HASH_LIMIT = 1800;

const els = {
  exerciseCount: document.getElementById("exerciseCount"),
  activeFilter: document.getElementById("activeFilter"),
  plannerCount: document.getElementById("plannerCount"),
  indexModeButton: document.getElementById("indexModeButton"),
  plannerModeButton: document.getElementById("plannerModeButton"),
  muscleFilters: document.getElementById("muscleFilters"),
  tagFilters: document.getElementById("tagFilters"),
  filterDrawer: document.getElementById("filterDrawer"),
  activeTags: document.getElementById("activeTags"),
  exerciseList: document.getElementById("exerciseList"),
  exerciseDetail: document.getElementById("exerciseDetail"),
  plannerPanel: document.querySelector(".planner-panel"),
  plannerView: document.getElementById("plannerView"),
  planImportInput: document.getElementById("planImportInput"),
  searchInput: document.getElementById("searchInput"),
  sourceFilter: document.getElementById("sourceFilter"),
  imageLightbox: document.getElementById("imageLightbox"),
  lightboxImage: document.getElementById("lightboxImage"),
  lightboxCaption: document.getElementById("lightboxCaption"),
  lightboxClose: document.getElementById("lightboxClose"),
  lightboxPrev: document.getElementById("lightboxPrev"),
  lightboxNext: document.getElementById("lightboxNext"),
};

const byId = new Map(data.exercises.map((exercise) => [exercise.id, exercise]));

state.plan = loadInitialPlan();

function uid(prefix) {
  if (window.crypto?.randomUUID) return `${prefix}-${window.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createDefaultPlan() {
  return {
    id: uid("class"),
    title: "60 分鐘器械流動課",
    durationTarget: 60,
    items: [],
    updatedAt: new Date().toISOString(),
    schemaVersion: PLAN_SCHEMA_VERSION,
  };
}

function normalizePlan(raw) {
  const base = raw && typeof raw === "object" ? raw : {};
  const warnings = [];
  const ids = new Set();
  const items = Array.isArray(base.items) ? base.items.map((item) => {
    const exerciseId = String(item.exerciseId || "");
    const exercise = byId.get(exerciseId);
    if (exerciseId && !exercise) {
      warnings.push("部分動作在目前動作庫中找不到。");
    }
    // Older generated plans stored the section name as the entire note.
    const legacyPhase = item.phase === undefined && planPhases.includes(item.note);
    let id = String(item.id || uid("item"));
    if (ids.has(id)) id = uid("item");
    ids.add(id);
    return {
      id,
      exerciseId,
      exerciseTitleSnapshot: String(item.exerciseTitleSnapshot || exercise?.title || "動作庫中找不到"),
      minutes: sanitizeMinutes(item.minutes),
      phase: legacyPhase ? item.note : planPhases.includes(item.phase) ? item.phase : "",
      side: planSides.includes(item.side) ? item.side : "",
      note: legacyPhase ? "" : String(item.note || ""),
      cues: String(item.cues || ""),
      apparatusSetup: String(item.apparatusSetup || ""),
      alternatives: String(item.alternatives || ""),
    };
  }) : [];
  return {
    plan: {
      id: String(base.id || uid("class")),
      title: String(base.title || "60 分鐘器械流動課"),
      durationTarget: sanitizeMinutes(base.durationTarget, 60),
      items,
      updatedAt: String(base.updatedAt || new Date().toISOString()),
      schemaVersion: PLAN_SCHEMA_VERSION,
    },
    warnings: [...new Set(warnings)],
  };
}

function loadInitialPlan() {
  const shared = readSharedPlan();
  if (shared) return shared;
  try {
    const saved = localStorage.getItem(PLAN_STORAGE_KEY);
    if (saved) return normalizePlan(JSON.parse(saved)).plan;
  } catch (error) {
    state.plannerStatus = "讀取本機課表失敗，已建立新課表。";
  }
  return createDefaultPlan();
}

function readSharedPlan() {
  if (!location.hash.startsWith(SHARE_HASH_PREFIX)) return null;
  try {
    const hasLocalPlan = Boolean(localStorage.getItem(PLAN_STORAGE_KEY));
    if (hasLocalPlan && !window.confirm("偵測到分享課表，要用它取代目前本機課表嗎？")) {
      state.plannerStatus = "已保留本機課表。";
      return null;
    }
    const encoded = location.hash.slice(SHARE_HASH_PREFIX.length);
    const json = decodeURIComponent(escape(atob(encoded)));
    const { plan, warnings } = normalizePlan(JSON.parse(json));
    state.plannerStatus = warnings.length
      ? `已從分享連結載入，${warnings.join(" ")}`
      : "已從分享連結載入課表。";
    return plan;
  } catch (error) {
    state.plannerStatus = "分享連結無法讀取，已保留本機課表。";
    return null;
  }
}

function sanitizeMinutes(value, fallback = "") {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

function planTotalMinutes() {
  return state.plan.items.reduce((total, item) => total + (Number(item.minutes) || 0), 0);
}

function setPlannerStatus(message) {
  state.plannerStatus = message;
}

function schedulePlanSave(message = "已自動儲存。") {
  state.plan.updatedAt = new Date().toISOString();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(state.plan));
      setPlannerStatus(message);
    } catch (error) {
      setPlannerStatus("本機儲存失敗，請先匯出 JSON 備份。");
      if (state.mode === "index") window.alert(state.plannerStatus);
    }
    els.plannerView.querySelector(".planner-status").textContent = state.plannerStatus;
  }, 160);
}

function muscleCount(key) {
  if (key === "all") return data.exercises.length;
  return data.exercises.filter((exercise) => exercise.muscleKeys.includes(key)).length;
}

function shortMuscleLabel(key, label) {
  const labels = {
    all: "全部",
    core: "核心",
    spine: "脊椎",
    scapula: "肩胛",
    lat: "背闊",
    arms: "手臂",
    hips_legs: "髖腿",
    mobility: "伸展",
  };
  return labels[key] || label.slice(0, 2);
}

function filteredExercises() {
  const query = state.query.trim().toLowerCase();
  return data.exercises.filter((exercise) => {
    const matchesMuscle = state.muscle === "all" || exercise.muscleKeys.includes(state.muscle);
    const matchesTag = !state.tag || exercise.tags.includes(state.tag);
    const matchesSource = state.source === "all" || exercise.source === state.source;
    const haystack = [
      exercise.title,
      exercise.english,
      exercise.equipment,
      exercise.summary,
      exercise.pageLabel,
      exercise.tags.join(" "),
      exercise.muscles.join(" "),
    ].join(" ").toLowerCase();
    return matchesMuscle && matchesTag && matchesSource && (!query || haystack.includes(query));
  });
}

function button(label, className, onClick, options = {}) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.textContent = label;
  if (options.pressed !== undefined) {
    el.setAttribute("aria-pressed", String(options.pressed));
  }
  if (options.title) {
    el.title = options.title;
  }
  el.addEventListener("click", onClick);
  return el;
}

function renderMuscles() {
  els.muscleFilters.innerHTML = "";
  const groups = [{ key: "all", label: "全部肌群" }, ...data.muscleGroups];
  groups.forEach((group) => {
    const el = button("", `muscle-button ${state.muscle === group.key ? "is-active" : ""}`, () => {
      els.filterDrawer.close();
      state.muscle = group.key;
      state.detailOpen = false;
      closeLightbox();
      render();
    }, { pressed: state.muscle === group.key });
    el.innerHTML = `
      <span>${escapeHtml(group.label)}</span>
      <span class="count">${muscleCount(group.key)}</span>
    `;
    els.muscleFilters.appendChild(el);
  });
}

function renderTags() {
  els.tagFilters.innerHTML = "";
  Object.entries(data.tagCounts)
    .slice(0, 28)
    .forEach(([tag, count]) => {
      const el = button(`${tag} ${count}`, `tag-button ${state.tag === tag ? "is-active" : ""}`, () => {
        els.filterDrawer.close();
        state.tag = state.tag === tag ? "" : tag;
        state.detailOpen = false;
        closeLightbox();
        render();
      }, { pressed: state.tag === tag });
      els.tagFilters.appendChild(el);
    });
}

function renderActiveTags() {
  els.activeTags.innerHTML = "";
  if (!state.tag) return;
  const clear = button(`標籤 · ${state.tag} ×`, "clear-button", () => {
    state.tag = "";
    state.detailOpen = false;
    closeLightbox();
    render();
  });
  els.activeTags.appendChild(clear);
}

function renderList(exercises) {
  els.exerciseList.innerHTML = "";
  if (!exercises.length) {
    state.selectedId = "";
    state.detailOpen = false;
    els.exerciseList.innerHTML = `<div class="empty-state">沒有符合條件的動作</div>`;
    return;
  }

  if (!state.selectedId || !exercises.some((exercise) => exercise.id === state.selectedId)) {
    state.selectedId = exercises[0].id;
  }

  const counts = new Map();
  for (const item of state.plan.items) {
    counts.set(item.exerciseId, (counts.get(item.exerciseId) || 0) + 1);
  }
  exercises.forEach((exercise) => {
    const row = document.createElement("article");
    row.className = `exercise-row ${state.selectedId === exercise.id ? "is-active" : ""}`;
    row.innerHTML = `
      <button class="row-select" type="button" aria-pressed="${state.selectedId === exercise.id}" title="${escapeAttr(exercise.title)}">
        ${exercise.images.length ? `<img class="thumb" loading="lazy" src="${escapeAttr(exercise.images[0])}" alt="">` : '<span class="thumb"></span>'}
        <span class="row-main">
          <span class="row-title">${escapeHtml(exercise.title)}</span>
          <span class="row-subtitle">${escapeHtml(exercise.english || exercise.equipment)}</span>
          <span class="row-source">${escapeHtml(exercise.sourceLabel)} · ${escapeHtml(exercise.pageLabel)}</span>
        </span>
      </button>
      <button class="row-add" type="button" data-count="${counts.get(exercise.id) || 0}" aria-label="加入 ${escapeAttr(exercise.title)} 到課表" title="加入課表">＋</button>
    `;
    row.querySelector(".row-select").addEventListener("click", () => {
      openDetail(exercise.id);
    });
    row.querySelector(".row-add").addEventListener("click", (event) => {
      addExerciseToPlan(exercise.id, event.currentTarget);
    });
    els.exerciseList.appendChild(row);
  });
}

function renderSupportSection(title, value) {
  if (!proseSentences(value).length) return "";
  return `
    <details class="info-block support-section">
      <summary>${escapeHtml(title)}</summary>
      ${renderProse(value)}
    </details>
  `;
}

function renderDetail() {
  const exercise = byId.get(state.selectedId);
  if (!exercise) {
    els.exerciseDetail.innerHTML = `<div class="empty-state">請選擇動作</div>`;
    return;
  }

  const metadata = new Set([exercise.sourceLabel, exercise.difficulty, exercise.equipment, exercise.pageLabel]);
  const tagRank = (tag) => tag === state.tag ? 0 : metadata.has(tag) ? 2 : 1;
  const tags = [...exercise.tags].sort((a, b) => tagRank(a) - tagRank(b)).map((tag) => {
    const active = state.tag === tag ? " is-active" : "";
    return `<button type="button" class="tag-button${active}" aria-pressed="${state.tag === tag}" data-tag="${escapeAttr(tag)}">${escapeHtml(tag)}</button>`;
  });

  const images = exercise.images.map((src, index) => `
    <figure class="figure">
      <button class="figure-button" type="button" data-lightbox-index="${index}">
        <img src="${escapeAttr(src)}" alt="${escapeAttr(`${exercise.title} 動作圖 ${index + 1}`)}" loading="lazy">
      </button>
      <figcaption>${escapeHtml(exercise.pageLabel)} · 圖 ${index + 1} / ${exercise.images.length}</figcaption>
    </figure>
  `).join("");
  const supportSections = [
    renderSupportSection("原理", exercise.principles),
    renderSupportSection("要點", exercise.keyPoints),
    renderSupportSection("動作調整", exercise.modifications),
  ].join("");

  els.exerciseDetail.innerHTML = `
    <div class="detail-nav">
      <button type="button" class="detail-close">‹ 返回${state.mode === "planner" ? "預覽" : "索引"}</button>
      <span class="detail-path">動作索引　/　${escapeHtml(exercise.title)}</span>
      <details class="chapters">
        <summary>章節</summary>
        <nav aria-label="本頁目錄"></nav>
      </details>
      <span class="detail-feedback" role="status"></span>
      <button class="detail-add" type="button" aria-label="加入 ${escapeAttr(exercise.title)} 到課表">＋ 加入課表</button>
    </div>
    <div class="detail-head">
      <h2>${escapeHtml(exercise.title)}</h2>
      ${exercise.english ? `<p class="english-title">${escapeHtml(exercise.english)}</p>` : ""}
    </div>
    <div class="detail-kicker">
      <span class="property-name">教材</span>
      <span>${escapeHtml([...metadata].filter(Boolean).join(" · "))}</span>
    </div>
    <div class="detail-tags">
      <span class="property-name">標籤</span>
      ${tags.slice(0, 2).join("")}
      ${tags.length > 2 ? `<details>
        <summary class="tag-button">更多 +${tags.length - 2}</summary>
        ${tags.slice(2).join("")}
      </details>` : ""}
    </div>
    <p class="summary">${escapeHtml(exercise.summary || "")}</p>
    <div class="image-grid">${images}</div>
    <div class="detail-grid">
      <section class="info-block">
        <h3>器材設置</h3>
        ${renderProse(exercise.setup)}
      </section>
      <section class="info-block">
        <h3>起始姿勢</h3>
        ${renderProse(exercise.startPosition)}
      </section>
      <section class="info-block flow-section">
        <h3>動作流程</h3>
        ${renderProse(exercise.flow)}
      </section>
      ${supportSections}
    </div>
  `;

  const chapters = els.exerciseDetail.querySelector(".chapters");
  chapters.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !chapters.contains(event.relatedTarget)) {
      chapters.open = false;
    }
  });
  const outline = chapters.querySelector("nav");
  els.exerciseDetail.querySelectorAll(".detail-head, .info-block").forEach((section) => {
    const heading = section.querySelector("h3, summary");
    outline.appendChild(button(heading?.textContent || "動作概覽", "chapter-link", () => {
      chapters.open = false;
      if (section.matches("details")) section.open = true;
      const target = heading || section.querySelector("h2");
      if (!target.matches("summary")) target.tabIndex = -1;
      target.focus({ preventScroll: true });
      section.scrollIntoView({ block: "start" });
    }));
  });

  els.exerciseDetail.querySelectorAll("[data-tag]").forEach((tagButton) => {
    tagButton.addEventListener("click", () => {
      const tag = tagButton.getAttribute("data-tag") || "";
      state.tag = state.tag === tag ? "" : tag;
      state.mode = "index";
      closeDetail();
    });
  });

  els.exerciseDetail.querySelectorAll("[data-lightbox-index]").forEach((imageButton) => {
    imageButton.addEventListener("click", () => {
      const index = Number(imageButton.getAttribute("data-lightbox-index"));
      const src = exercise.images[index];
      if (!src) return;
      openLightbox(exercise, index, imageButton);
    });
  });

  els.exerciseDetail.querySelector(".detail-close").addEventListener("click", closeDetail);

  els.exerciseDetail.querySelector(".detail-add").addEventListener("click", (event) => {
    addExerciseToPlan(exercise.id, event.currentTarget);
  });
}

function planItem(exercise, minutes = "") {
  return {
    id: uid("item"),
    exerciseId: exercise.id,
    exerciseTitleSnapshot: exercise.title,
    minutes,
    phase: "",
    note: "",
    cues: "",
    apparatusSetup: exercise.setup || "",
    alternatives: "",
  };
}

function addExerciseToPlan(exerciseId, trigger) {
  const exercise = byId.get(exerciseId);
  if (!exercise || trigger.hasAttribute("aria-disabled")) return;
  state.plan.items.push(planItem(exercise));
  const rowAdd = trigger.matches(".row-add") ? trigger : els.exerciseList.querySelector(".is-active .row-add");
  if (rowAdd && state.mode === "index") rowAdd.dataset.count = Number(rowAdd.dataset.count) + 1;
  setPlannerStatus(`已加入「${exercise.title}」。`);
  schedulePlanSave(state.plannerStatus);
  renderPlannerCount();
  renderPlanner();
  const label = trigger.textContent;
  const feedback = trigger.closest(".detail")?.querySelector(".detail-feedback");
  if (feedback && mobileDetail.matches) feedback.textContent = "已加入課表";
  trigger.textContent = feedback ? "✓ 已加入" : "✓";
  trigger.setAttribute("aria-disabled", "true");
  window.setTimeout(() => {
    trigger.textContent = label;
    if (feedback) feedback.textContent = "";
    trigger.removeAttribute("aria-disabled");
  }, 1000);
}

function renderDuration() {
  const total = planTotalMinutes();
  const target = Number(state.plan.durationTarget) || 0;
  const delta = target ? total - target : 0;
  const deltaText = target
    ? delta === 0 ? "符合目標" : `${delta > 0 ? "超出" : "還差"} ${Math.abs(delta)} 分鐘`
    : "未設定目標";
  const untimed = state.plan.items.filter(item => !durationMs(item)).length;
  return `<span>已安排 ${state.plan.items.length} 個動作</span>
    <strong>${total} 分鐘</strong>
    <em>${untimed ? `${untimed} 項待填時間` : deltaText}</em>
    ${target ? `<progress aria-label="課程時間進度" value="${Math.min(total, target)}" max="${target}"></progress>` : ""}`;
}

function renderPlanner() {
  const plan = state.plan;
  const canPlay = plan.items.length && plan.items.every(durationMs);
  const showAnalysis = document.getElementById("planAnalysis")?.open ?? !mobileDetail.matches;
  const tabs = `
    <div class="planner-tabs" role="group" aria-label="排課表分頁">
      <button class="planner-tab ${state.plannerTab === "edit" ? "is-active" : ""}" type="button" aria-pressed="${state.plannerTab === "edit"}" data-planner-action="tab" data-tab="edit">課表</button>
      <button class="planner-tab ${state.plannerTab === "preview" ? "is-active" : ""}" type="button" aria-pressed="${state.plannerTab === "preview"}" data-planner-action="tab" data-tab="preview">預覽</button>
    </div>
  `;
  els.plannerView.innerHTML = `
    <div class="planner-head">
      <h2>排課表</h2>
      <p class="planner-subtitle">課表自動儲存在此裝置。短課表可用連結分享。</p>
    </div>

    <div class="class-tools">
      ${tabs}
      <div class="planner-actions">
        <button class="planner-action" data-planner-action="assist">智慧排課<span>助手</span></button>
        <button class="planner-action" data-planner-action="balance" ${plan.items.length ? "" : "disabled"}>平均分配<span>時間</span></button>
        <button class="planner-action is-primary" data-planner-action="play" ${canPlay ? "" : "disabled"}>開始上課</button>
        <details class="planner-more">
          <summary class="planner-action">更多</summary>
          <div class="planner-actions">
            <button type="button" class="planner-action" data-planner-action="print">列印</button>
            <button type="button" class="planner-action" data-planner-action="export">匯出 JSON</button>
            <button type="button" class="planner-action" data-planner-action="import">匯入 JSON</button>
            <button type="button" class="planner-action" data-planner-action="share">分享連結</button>
          </div>
        </details>
      </div>
    </div>

    <div class="plan-settings">
      <div class="planner-summary">
        <label>
          <span>課表名稱</span>
          <input value="${escapeAttr(plan.title)}" data-plan-field="title">
        </label>
        <label>
          <span>目標分鐘</span>
          <input type="number" min="0" step="1" value="${escapeAttr(plan.durationTarget)}" data-plan-field="durationTarget">
        </label>
        <div class="duration-card" role="status">${renderDuration()}</div>
      </div>

      <div class="planner-status" role="status">${escapeHtml(state.plannerStatus || (mobileDetail.matches ? "課表自動儲存在此裝置。" : ""))}</div>
      ${plan.items.length ? `<details id="planAnalysis" ${showAnalysis ? "open" : ""}>
        <summary>課表分析<span>有排課提醒</span></summary>
        <div>${renderAnalysis(plan.items, plan.durationTarget)}</div>
      </details>` : ""}
    </div>

    ${state.plannerTab === "preview" ? renderPlanPreview() : renderPlanEditor()}
  `;
}

function phaseHeadings(items) {
  let minutes = 0;
  const headings = Array(items.length).fill("");
  for (let i = items.length - 1; i >= 0; i--) {
    minutes += Number(items[i].minutes) || 0;
    if (i && items[i - 1].phase === items[i].phase) continue;
    headings[i] = `${items[i].phase || "未分類"} · ${Number(minutes.toFixed(2))} 分`;
    minutes = 0;
  }
  return headings;
}

function renderPlanEditor() {
  const headings = phaseHeadings(state.plan.items);
  return `
    <div class="planner-editor" aria-label="課表動作排序">
      ${removedItem ? `<div class="undo-row" role="status">
        已移除「${escapeHtml(removedItem.item.exerciseTitleSnapshot)}」
        <button class="planner-action" data-planner-action="undo">復原</button>
      </div>` : ""}
      <div class="planner-list">
        ${state.plan.items.length
          ? state.plan.items.map((item, index) => renderPlanItem(item, index, headings[index])).join("")
          : `<div class="empty-state">從動作索引加入動作，或用智慧排課助手產生草稿。</div>`}
      </div>
    </div>
  `;
}

function renderPlanItem(item, index, heading) {
  const exercise = byId.get(item.exerciseId);
  const title = exercise?.title || item.exerciseTitleSnapshot || "動作庫中找不到";
  const subtitle = exercise ? `${exercise.english || exercise.equipment} · ${exercise.pageLabel}` : "動作庫中找不到";
  const image = exercise?.images?.[0] || "";
  const missing = exercise ? "" : `<span class="planner-warning">動作庫中找不到</span>`;
  const select = (field, label, empty, values) => `<label>${label}
    <select data-item-field="${field}">
      <option value="">${empty}</option>
      ${values.map(value => `<option ${item[field] === value ? "selected" : ""}>${value}</option>`).join("")}
    </select>
  </label>`;
  return `
    <h3 class="phase-heading">${heading}</h3>
    ${index ? `<div class="plan-transition">${renderSetupChange(state.plan.items[index - 1], item, true)}</div>` : ""}
    <article class="planner-item ${state.draggedItemId === item.id ? "is-dragging" : ""}" data-item-id="${escapeAttr(item.id)}" draggable="true">
      <details class="item-editor">
        <summary>
          <span class="planner-drag-row">
            <span class="drag-handle" aria-hidden="true">⋮⋮</span>
            <span class="planner-order">${index + 1}</span>
          </span>
          <span class="planner-item-main">
            ${image ? `<img class="planner-thumb" loading="lazy" src="${escapeAttr(image)}" alt="">` : ""}
            <span class="planner-item-copy">
              <strong>${escapeHtml(title)}</strong>
              <span>${escapeHtml(subtitle)}</span>
              ${missing}
            </span>
          </span>
          <span class="item-time">${durationMs(item) ? item.minutes + " 分" : "待填時間"}</span>
        </summary>
        <div class="planner-item-fields">
          <label>
            <span>分鐘</span>
            <input type="number" min="0" step="any" required aria-invalid="${!durationMs(item)}" value="${escapeAttr(item.minutes)}" data-item-field="minutes">
          </label>
          ${select("phase", "課程階段", "未分類", planPhases)}
          ${select("side", "練習側別", "未標示", planSides)}
          <label class="planner-note-field">
            <span>備註</span>
            <textarea rows="2" data-item-field="note" placeholder="教學重點、節奏或限制">${escapeHtml(item.note)}</textarea>
          </label>
        </div>
        <details class="advanced-fields">
          <summary>進階欄位</summary>
          <label>
            <span>教學提示</span>
            <textarea data-item-field="cues">${escapeHtml(item.cues)}</textarea>
          </label>
          <label>
            <span>器材設定</span>
            <textarea data-item-field="apparatusSetup">${escapeHtml(item.apparatusSetup)}</textarea>
          </label>
          <label>
            <span>替代動作</span>
            <textarea data-item-field="alternatives">${escapeHtml(item.alternatives)}</textarea>
          </label>
        </details>
        <div class="planner-item-actions">
          ${moveButtons(state.plan.items, index)}
          <button type="button" data-planner-action="remove" data-item-id="${escapeAttr(item.id)}">移除</button>
        </div>
      </details>
    </article>
  `;
}

function renderPrintTitle() {
  return `
    <h2>${escapeHtml(state.plan.title)}</h2>
    <p>目標 ${Number(state.plan.durationTarget) || 0} 分鐘 · 目前 ${planTotalMinutes()} 分鐘</p>
  `;
}

function renderPlanPreview() {
  if (!state.plan.items.some((item) => item.id === state.previewExpandedItemId)) {
    state.previewExpandedItemId = "";
  }
  return `
    <div class="plan-preview">
      <div class="print-title">${renderPrintTitle()}</div>
      ${state.plan.items.length ? `
        <section class="print-section">
          <h3>課表順序 · ${state.plan.items.length} 個動作</h3>
          ${state.plan.items.map((item, index) => renderPreviewItem(item, index)).join("")}
        </section>
      ` : `<div class="empty-state">課表還沒有任何動作</div>`}
    </div>
  `;
}

function renderPreviewItem(item, index) {
  const exercise = byId.get(item.exerciseId);
  const title = exercise?.title || item.exerciseTitleSnapshot || "動作庫中找不到";
  const image = exercise?.images?.[0] || "";
  const expanded = state.previewExpandedItemId === item.id;
  const minutes = durationMs(item) ? ` · ${escapeHtml(item.minutes)} 分鐘` : " · 待填時間";
  return `
    ${renderSetupChange(state.plan.items[index - 1], item)}
    <article class="preview-item ${expanded ? "is-expanded" : ""}">
      <button class="preview-item-summary" type="button" data-planner-action="toggle-preview-item" data-item-id="${escapeAttr(item.id)}" aria-expanded="${expanded}">
        ${image ? `<img src="${escapeAttr(image)}" alt="${escapeAttr(title)}">` : `<span class="preview-image-empty"></span>`}
        <span class="preview-copy">
          <strong>${index + 1}. ${escapeHtml(title)}${minutes}${item.phase ? " · " + item.phase : ""}${item.side ? " · " + item.side : ""}</strong>
          ${exercise ? `<span>${escapeHtml(exercise.english || exercise.equipment)} · ${escapeHtml(exercise.pageLabel)}</span>` : ""}
        </span>
        <span class="preview-toggle">${expanded ? "收合" : "展開"}</span>
      </button>
      <div class="preview-item-notes">
        ${item.note ? `<div>${renderProse(item.note)}</div>` : ""}
        ${item.apparatusSetup && (!expanded || !exercise) ? `<div><b>器材設定</b>${renderProse(item.apparatusSetup)}</div>` : ""}
        ${item.cues ? `<div><b>教學提示</b>${renderProse(item.cues)}</div>` : ""}
        ${item.alternatives ? `<div><b>替代動作</b>${renderProse(item.alternatives)}</div>` : ""}
      </div>
      <div class="preview-item-actions">
        ${exercise ? `<button class="preview-open-exercise" type="button" data-planner-action="open-exercise" data-exercise-id="${escapeAttr(exercise.id)}">查看動作</button>` : ""}
      </div>
      ${expanded && exercise ? renderPreviewExerciseDetail(item, exercise) : ""}
    </article>
  `;
}

function renderPreviewExerciseDetail(item, exercise) {
  const tags = exercise.tags.map((tag) => `
    <button type="button" class="tag-button" data-planner-action="open-tag" data-tag="${escapeAttr(tag)}">${escapeHtml(tag)}</button>
  `).join("");
  const images = exercise.images.map((src, index) => `
    <figure>
      <img src="${escapeAttr(src)}" alt="${escapeAttr(`${exercise.title} 動作圖 ${index + 1}`)}" loading="lazy">
      <figcaption>${escapeHtml(exercise.pageLabel)} · 圖 ${index + 1} / ${exercise.images.length}</figcaption>
    </figure>
  `).join("");
  return `
    <div class="preview-exercise-detail">
      <div class="preview-detail-tags">${tags}</div>
      <div class="preview-detail-grid">
        <section>
          <h4>器材設置</h4>
          ${renderProse(item.apparatusSetup || exercise.setup || "")}
        </section>
        <section>
          <h4>起始姿勢</h4>
          ${renderProse(exercise.startPosition || "")}
        </section>
        <section class="flow-section">
          <h4>動作流程</h4>
          ${renderProse(exercise.flow || "")}
        </section>
      </div>
      ${images ? `<div class="preview-detail-images">${images}</div>` : ""}
    </div>
  `;
}

function updatePlanField(field, value) {
  if (field === "durationTarget") {
    state.plan.durationTarget = sanitizeMinutes(value, "");
    updateAnalysis();
  } else {
    state.plan[field] = value;
  }
  schedulePlanSave();
  els.plannerView.querySelector(".duration-card").innerHTML = renderDuration();
  if (state.plannerTab === "preview") {
    els.plannerView.querySelector(".print-title").innerHTML = renderPrintTitle();
  }
}

function updateAnalysis() {
  const panel = document.querySelector("#planAnalysis > div");
  if (!panel) return;
  const expanded = panel.querySelector("details")?.open;
  panel.innerHTML = renderAnalysis(state.plan.items, state.plan.durationTarget);
  const checks = panel.querySelector("details");
  if (checks && expanded) checks.open = true;
}

function updatePlanItem(itemId, field, value) {
  const { items } = state.plan;
  const index = items.findIndex(candidate => candidate.id === itemId);
  const item = items[index];
  if (!item) return;
  item[field] = field === "minutes" ? sanitizeMinutes(value, "") : value;
  schedulePlanSave();
  if (["minutes", "phase", "side", "apparatusSetup"].includes(field)) updateAnalysis();
  if (field === "apparatusSetup") {
    const transitions = els.plannerView.querySelectorAll(".plan-transition");
    for (const i of [index - 1, index]) {
      if (transitions[i]) transitions[i].innerHTML = renderSetupChange(items[i], items[i + 1], true);
    }
  }
  if (field === "phase" || field === "minutes") {
    const headings = phaseHeadings(items);
    els.plannerView.querySelectorAll(".phase-heading").forEach((heading, i) => {
      heading.textContent = headings[i];
    });
  }
  if (field === "minutes") {
    const row = els.plannerView.querySelectorAll(".item-editor")[index];
    row.querySelector(".item-time").textContent = durationMs(item) ? item.minutes + " 分" : "待填時間";
    row.querySelector("input").setAttribute("aria-invalid", !durationMs(item));
    els.plannerView.querySelector('[data-planner-action="play"]').disabled = !items.every(durationMs);
    els.plannerView.querySelector(".duration-card").innerHTML = renderDuration();
    renderPlannerCount();
  }
}

function moveButtons(items, index, withinPhase = false) {
  const canMove = i => items[i] && (!withinPhase || items[i].phase === items[index].phase);
  return `<button type="button" data-move="-1" ${canMove(index - 1) ? "" : "disabled"}>上移</button>
    <button type="button" data-move="1" ${canMove(index + 1) ? "" : "disabled"}>下移</button>`;
}

function reorderPlanItem(draggedId, targetId) {
  if (!draggedId || !targetId || draggedId === targetId) return;
  const items = assistant.open ? draft : state.plan.items;
  const fromIndex = items.findIndex((item) => item.id === draggedId);
  const toIndex = items.findIndex((item) => item.id === targetId);
  if (fromIndex < 0 || toIndex < 0) return;
  if (assistant.open && items[fromIndex].phase !== items[toIndex].phase) return;
  const [item] = items.splice(fromIndex, 1);
  items.splice(toIndex, 0, item);
  state.draggedItemId = "";
  if (assistant.open) return renderDraft();
  schedulePlanSave();
  render();
}

function clearPlannerDropTargets() {
  els.plannerPanel.querySelectorAll(".is-drop-target").forEach((item) => {
    item.classList.remove("is-drop-target");
  });
}

function endPointerDrag(targetId = "") {
  const draggedId = pointerDrag?.itemId || "";
  pointerDrag = null;
  state.draggedItemId = "";
  clearPlannerDropTargets();
  if (targetId) {
    reorderPlanItem(draggedId, targetId);
    return;
  }
  if (assistant.open) renderDraft();
  else render();
}

function removePlanItem(itemId) {
  const index = state.plan.items.findIndex(item => item.id === itemId);
  if (index < 0) return;
  const [item] = state.plan.items.splice(index, 1);
  removedItem = { item, index };
  if (state.previewExpandedItemId === itemId) state.previewExpandedItemId = "";
  schedulePlanSave();
  render();
  els.plannerView.querySelector('[data-planner-action="undo"]').focus();
}

function exportPlan() {
  const blob = new Blob([JSON.stringify(state.plan, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const filename = `${state.plan.title || "pilates-class-plan"}.json`.replace(/[\\/:*?"<>|]+/g, "-");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setPlannerStatus("已匯出 JSON。");
  render();
}

function importPlanFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
        throw new Error("invalid plan shape");
      }
      const { plan, warnings } = normalizePlan(parsed);
      if (!window.confirm(`匯入「${plan.title}」（${plan.items.length} 個動作）會取代目前課表與備註。確認取代？`)) return;
      removedItem = null;
      state.previewExpandedItemId = "";
      state.plan = plan;
      setPlannerStatus(warnings.length ? `已匯入，${warnings.join(" ")}` : "已匯入課表。");
      schedulePlanSave(state.plannerStatus);
      render();
    } catch (error) {
      setPlannerStatus("檔案格式不正確。");
      render();
    } finally {
      els.planImportInput.value = "";
    }
  });
  reader.readAsText(file);
}

function sharePlan() {
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(state.plan))));
  const hash = `${SHARE_HASH_PREFIX}${encoded}`;
  if (hash.length > SHARE_HASH_LIMIT) {
    setPlannerStatus("課表太長，請改用 JSON 匯出。");
    render();
    return;
  }
  const url = `${location.origin}${location.pathname}${hash}`;
  navigator.clipboard?.writeText(url).then(() => {
    setPlannerStatus("分享連結已複製。");
    location.hash = hash;
    render();
  }).catch(() => {
    setPlannerStatus("分享連結已產生，請從網址列複製。");
    location.hash = hash;
    render();
  });
}

function handlePlannerAction(action, target) {
  if (action === "assist") return openAssistant();
  if (action === "play") return startClass();
  if (action === "balance") {
    const { items, durationTarget } = state.plan;
    if (!Number.isInteger(durationTarget) || durationTarget < items.length) {
      return window.alert("請設定整數目標分鐘，每個動作至少 1 分鐘。");
    }
    if (items.some(item => item.minutes) && !window.confirm("依目標分鐘重新分配所有動作時間？")) return;
    distributeTime(items, durationTarget);
    schedulePlanSave();
    render();
    return;
  }
  if (action === "tab") {
    state.plannerTab = target.dataset.tab || "edit";
    render();
    return;
  }
  if (action === "toggle-preview-item") {
    const itemId = target.dataset.itemId || "";
    state.previewExpandedItemId = state.previewExpandedItemId === itemId ? "" : itemId;
    render();
    return;
  }
  if (action === "open-exercise") {
    const exerciseId = target.dataset.exerciseId || "";
    if (!byId.has(exerciseId)) {
      setPlannerStatus("動作庫中找不到這個動作。");
      render();
      return;
    }
    if (mobileDetail.matches) return openDetail(exerciseId);
    state.mode = "index";
    if (!filteredExercises().some((exercise) => exercise.id === exerciseId)) {
      state.tag = "";
      state.muscle = "all";
      state.query = els.searchInput.value = "";
      state.source = els.sourceFilter.value = "all";
    }
    openDetail(exerciseId);
    return;
  }
  if (action === "open-tag") {
    state.mode = "index";
    state.tag = target.dataset.tag || "";
    state.detailOpen = false;
    closeLightbox();
    render();
    return;
  }
  if (action === "undo" && removedItem) {
    const { item, index } = removedItem;
    state.plan.items.splice(index, 0, item);
    removedItem = null;
    schedulePlanSave("已復原動作。");
    render();
    els.plannerView.querySelectorAll(".item-editor > summary")[index].focus();
    return;
  }
  if (action === "remove") {
    removePlanItem(target.dataset.itemId);
    return;
  }
  if (action === "print") {
    state.plannerTab = "preview";
    render();
    window.setTimeout(() => window.print(), 80);
    return;
  }
  if (action === "export") {
    exportPlan();
    return;
  }
  if (action === "import") {
    els.planImportInput.click();
    return;
  }
  if (action === "share") {
    sharePlan();
  }
}

function openLightbox(exercise, index, trigger) {
  state.lightbox = {
    title: exercise.title,
    pageLabel: exercise.pageLabel,
    images: exercise.images.slice(),
    index,
  };
  lastLightboxTrigger = trigger || null;
  renderLightbox();
}

function closeLightbox() {
  if (!state.lightbox) return;
  state.lightbox = null;
  lightboxTouchStart = null;
  renderLightbox();
  if (lastLightboxTrigger?.isConnected) {
    lastLightboxTrigger.focus();
  }
  lastLightboxTrigger = null;
}

function renderLightbox() {
  if (!state.lightbox) {
    els.imageLightbox.hidden = true;
    els.lightboxImage.removeAttribute("src");
    els.lightboxImage.alt = "";
    els.lightboxCaption.textContent = "";
    els.lightboxPrev.disabled = true;
    els.lightboxNext.disabled = true;
    els.lightboxPrev.hidden = true;
    els.lightboxNext.hidden = true;
    document.body.classList.remove("lightbox-open");
    return;
  }

  const shouldFocusClose = els.imageLightbox.hidden;
  const { title, pageLabel, images, index } = state.lightbox;
  const total = images.length;
  const src = images[index];
  els.lightboxImage.src = src;
  els.lightboxImage.alt = `${title} 動作圖 ${index + 1}`;
  els.lightboxCaption.textContent = `${title} · ${pageLabel} · 圖 ${index + 1} / ${total}`;
  els.lightboxPrev.disabled = index <= 0;
  els.lightboxNext.disabled = index >= total - 1;
  els.lightboxPrev.hidden = total <= 1;
  els.lightboxNext.hidden = total <= 1;
  els.imageLightbox.hidden = false;
  document.body.classList.add("lightbox-open");
  if (shouldFocusClose) {
    els.lightboxClose.focus();
  }
}

function showLightboxImage(delta) {
  if (!state.lightbox) return;
  const nextIndex = state.lightbox.index + delta;
  if (nextIndex < 0 || nextIndex >= state.lightbox.images.length) return;
  state.lightbox.index = nextIndex;
  renderLightbox();
}

function renderPlannerCount() {
  els.plannerCount.textContent = `課表 ${state.plan.items.length} 動作 · ${planTotalMinutes()} 分鐘`;
}

function renderStats(exercises) {
  els.exerciseCount.textContent = exercises.length === data.exercises.length
    ? `共 ${exercises.length} 個動作`
    : `${exercises.length} / ${data.exercises.length} 動作`;
  const muscleLabel = state.muscle === "all"
    ? "全部肌群"
    : data.muscleGroups.find((group) => group.key === state.muscle)?.label || "全部肌群";
  els.activeFilter.textContent = muscleLabel;
  renderPlannerCount();
  els.indexModeButton.classList.toggle("is-active", state.mode === "index");
  els.plannerModeButton.classList.toggle("is-active", state.mode === "planner");
  els.indexModeButton.setAttribute("aria-pressed", String(state.mode === "index"));
  els.plannerModeButton.setAttribute("aria-pressed", String(state.mode === "planner"));
}

const mobileDetail = window.matchMedia("(max-width: 920px)");

els.exerciseDetail.addEventListener("click", (event) => {
  if (event.target.closest(".chapters")) return;
  const chapters = els.exerciseDetail.querySelector(".chapters");
  if (chapters) chapters.open = false;
});

document.getElementById("openFilters").addEventListener("click", () => {
  els.filterDrawer.appendChild(document.querySelector(".sidebar"));
  els.filterDrawer.showModal();
});

els.filterDrawer.addEventListener("close", () => {
  els.filterDrawer.after(document.querySelector(".sidebar"));
});

function syncDetailFocus() {
  const open = mobileDetail.matches && document.body.classList.contains("detail-open");
  const list = document.querySelector(".list-panel");
  const wasOpen = list.inert;
  list.inert = open;
  document.querySelector(".app-header").inert = open;
  document.querySelector(".sidebar").inert = open;
  if (state.lightbox) return;
  if (open) {
    els.exerciseDetail.querySelector(".detail-close").focus();
  } else if (wasOpen && state.mode === "index") {
    els.exerciseList.querySelector(".is-active .row-select")?.focus({ preventScroll: true });
  } else if (wasOpen && state.mode === "planner") {
    els.plannerView.querySelector(".planner-tab.is-active")?.focus({ preventScroll: true });
  }
}

function openDetail(id) {
  if (mobileDetail.matches) history.pushState({ detail: id, mode: state.mode }, "");
  state.selectedId = id;
  state.detailOpen = true;
  closeLightbox();
  render();
  els.exerciseDetail.parentElement.scrollTop = 0;
}

function closeDetail() {
  if (history.state?.detail) {
    history.back();
    return;
  }
  state.detailOpen = false;
  closeLightbox();
  render();
}

function restoreDetail() {
  const id = history.state?.detail;
  if (!id && !state.detailOpen) return;
  closeLightbox();
  state.detailOpen = Boolean(id);
  if (id) {
    state.mode = history.state.mode;
    if (state.mode === "planner") state.plannerTab = "preview";
    state.selectedId = id;
  }
  render();
}

window.addEventListener("popstate", restoreDetail);

mobileDetail.addEventListener("change", () => {
  els.filterDrawer.close();
  if (!mobileDetail.matches && history.state?.detail) return history.back();
  if (state.detailOpen && mobileDetail.matches) {
    history.pushState({ detail: state.selectedId, mode: state.mode }, "");
  }
  syncDetailFocus();
});

function render() {
  const exercises = filteredExercises();
  document.body.classList.toggle("planner-open", state.mode === "planner" && !state.detailOpen);
  renderMuscles();
  renderTags();
  renderActiveTags();
  if (state.mode === "index") renderList(exercises);
  document.body.classList.toggle("detail-open", state.detailOpen);
  renderDetail();
  renderPlanner();
  syncDetailFocus();
  renderLightbox();
  renderStats(exercises);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function proseSentences(value) {
  return String(value || "")
    .replace(/(?:^[ \t]*(?:\d+\.|[-*•])[ \t]+)?(?:\*\*準備，吸氣[.。…⋯]*\*\*|準備，吸氣)[.。…⋯]*/gm, "\n$&\n")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function proseSentenceClass(sentence) {
  return /重複練習|整套動作練習/.test(sentence)
    ? "prose-sentence is-repetition-cue" : "prose-sentence";
}

function renderHighlightedSentence(sentence) {
  return escapeHtml(sentence)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/準備，吸氣|吸氣|呼氣/g, '<mark class="breath-cue">$&</mark>');
}

function renderProse(value) {
  const blocks = [];
  let list = "";
  for (const line of proseSentences(value)) {
    const marker = line.match(/^(\d+\.|[-*•])\s+/);
    const next = marker ? (/^\d/.test(marker[1]) ? "ol" : "ul") : "";
    if (list !== next) {
      if (list) blocks.push(`</${list}>`);
      list = next;
      if (list) blocks.push(`<${list}>`);
    }
    const tag = list ? "li" : "p";
    const text = marker ? line.slice(marker[0].length) : line;
    blocks.push(`<${tag} class="${proseSentenceClass(text)}">${renderHighlightedSentence(text)}</${tag}>`);
  }
  if (list) blocks.push(`</${list}>`);
  return `<div class="prose-text">${blocks.join("")}</div>`;
}

els.searchInput.addEventListener("input", (event) => {
  state.query = event.target.value;
  state.detailOpen = false;
  closeLightbox();
  render();
});

els.sourceFilter.addEventListener("change", (event) => {
  state.source = event.target.value;
  state.detailOpen = false;
  closeLightbox();
  render();
});

els.indexModeButton.addEventListener("click", () => {
  state.mode = "index";
  state.detailOpen = false;
  closeLightbox();
  render();
});

els.plannerModeButton.addEventListener("click", () => {
  state.mode = "planner";
  state.plannerTab = "edit";
  state.detailOpen = false;
  closeLightbox();
  render();
});

els.plannerView.addEventListener("click", (event) => {
  if (!event.target.closest(".planner-more summary")) {
    els.plannerView.querySelector(".planner-more").open = false;
  }
  const actionTarget = event.target.closest("[data-planner-action]");
  if (!actionTarget) return;
  handlePlannerAction(actionTarget.dataset.plannerAction, actionTarget);
});

els.plannerPanel.addEventListener("click", event => {
  const move = event.target.closest("[data-move]");
  if (!move) return;
  const items = assistant.open ? draft : state.plan.items;
  const id = move.closest(".planner-item").dataset.itemId;
  const to = items.findIndex(item => item.id === id) + Number(move.dataset.move);
  reorderPlanItem(id, items[to].id);
  const container = assistant.open ? draftList : els.plannerView;
  const row = container.querySelectorAll(".planner-item")[to];
  const editor = row.querySelector(".item-editor");
  if (editor) editor.open = true;
  const same = row.querySelector(`[data-move="${move.dataset.move}"]`);
  (same.disabled ? row.querySelector("[data-move]:enabled") : same).focus();
});

els.plannerPanel.addEventListener("dragstart", (event) => {
  const item = event.target.closest(".planner-item");
  if (!item) return;
  state.draggedItemId = item.dataset.itemId || "";
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", state.draggedItemId);
  item.classList.add("is-dragging");
});

els.plannerPanel.addEventListener("dragover", (event) => {
  const item = event.target.closest(".planner-item");
  if (!item || !state.draggedItemId || item.dataset.itemId === state.draggedItemId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  item.classList.add("is-drop-target");
});

els.plannerPanel.addEventListener("dragleave", (event) => {
  event.target.closest(".planner-item")?.classList.remove("is-drop-target");
});

els.plannerPanel.addEventListener("drop", (event) => {
  const item = event.target.closest(".planner-item");
  if (!item) return;
  event.preventDefault();
  reorderPlanItem(state.draggedItemId || event.dataTransfer.getData("text/plain"), item.dataset.itemId);
});

els.plannerPanel.addEventListener("dragend", () => {
  state.draggedItemId = "";
  els.plannerPanel.querySelectorAll(".is-dragging, .is-drop-target").forEach((item) => {
    item.classList.remove("is-dragging", "is-drop-target");
  });
});

els.plannerPanel.addEventListener("pointerdown", (event) => {
  const handle = event.target.closest(".drag-handle");
  if (!handle) return;
  const item = handle.closest(".planner-item");
  if (!item) return;
  event.preventDefault();
  pointerDrag = {
    itemId: item.dataset.itemId || "",
    pointerId: event.pointerId,
    targetId: "",
  };
  state.draggedItemId = pointerDrag.itemId;
  item.classList.add("is-dragging");
  handle.setPointerCapture?.(event.pointerId);
});

els.plannerPanel.addEventListener("pointermove", (event) => {
  if (!pointerDrag) return;
  event.preventDefault();
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const item = element?.closest?.(".planner-item");
  clearPlannerDropTargets();
  if (!item || item.dataset.itemId === pointerDrag.itemId) {
    pointerDrag.targetId = "";
    return;
  }
  pointerDrag.targetId = item.dataset.itemId || "";
  item.classList.add("is-drop-target");
});

els.plannerPanel.addEventListener("pointerup", (event) => {
  if (!pointerDrag) return;
  const targetId = pointerDrag.targetId;
  event.target.releasePointerCapture?.(event.pointerId);
  endPointerDrag(targetId);
});

els.plannerPanel.addEventListener("pointercancel", () => {
  if (!pointerDrag) return;
  endPointerDrag();
});

els.plannerView.addEventListener("input", (event) => {
  const target = event.target;
  if (target.type === "number" && Number(target.value) < 0) target.value = "";
  if (target.matches("[data-plan-field]")) {
    updatePlanField(target.dataset.planField, target.value);
    return;
  }
  if (target.matches("[data-item-field]")) {
    const item = target.closest("[data-item-id]");
    if (!item) return;
    updatePlanItem(item.dataset.itemId, target.dataset.itemField, target.value);
  }
});

els.planImportInput.addEventListener("change", (event) => {
  importPlanFile(event.target.files?.[0]);
});

document.addEventListener("keydown", (event) => {
  if (state.lightbox) {
    if (event.key === "Escape") {
      closeLightbox();
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showLightboxImage(-1);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      showLightboxImage(1);
      return;
    }
  }
  if (event.key !== "Escape") return;
  const more = els.plannerView.querySelector(".planner-more[open]");
  if (more) {
    more.open = false;
    more.querySelector("summary").focus();
    return;
  }
  const chapters = els.exerciseDetail.querySelector(".chapters");
  if (chapters?.open) {
    chapters.open = false;
    chapters.querySelector("summary").focus();
    return;
  }
  if (state.detailOpen) closeDetail();
});

els.lightboxClose.addEventListener("click", closeLightbox);
els.lightboxPrev.addEventListener("click", () => showLightboxImage(-1));
els.lightboxNext.addEventListener("click", () => showLightboxImage(1));

els.imageLightbox.addEventListener("click", (event) => {
  if (event.target === els.imageLightbox) {
    closeLightbox();
  }
});

els.imageLightbox.addEventListener("touchstart", (event) => {
  if (!state.lightbox || state.lightbox.images.length <= 1) return;
  const touch = event.changedTouches[0];
  lightboxTouchStart = {
    x: touch.clientX,
    y: touch.clientY,
  };
}, { passive: true });

els.imageLightbox.addEventListener("touchend", (event) => {
  if (!state.lightbox || !lightboxTouchStart) return;
  const touch = event.changedTouches[0];
  const deltaX = touch.clientX - lightboxTouchStart.x;
  const deltaY = touch.clientY - lightboxTouchStart.y;
  lightboxTouchStart = null;
  if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;
  showLightboxImage(deltaX < 0 ? 1 : -1);
}, { passive: true });

if (history.state?.detail) restoreDetail();
else render();
