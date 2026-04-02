const STORAGE_KEY = "dual-wheel-match-tool-v1";
const EXPORT_APP_ID = "dual-wheel-match-tool";
const EXPORT_FORMAT_VERSION = 1;
const DEFAULT_TEXT_COLOR = "#16333d";
const DEFAULT_ROLE_NAMES = [
  "追踪者",
  "执行者",
  "复仇者",
  "守护者",
  "铁之眼",
  "无赖",
  "隐士",
  "学者",
  "女爵",
  "送葬者"
];
const DEFAULT_ITEM_NAMES = [
  "强化轻击",
  "双安定",
  "法术",
  "异常",
  "双小曲跳劈",
  "野兽祷告",
  "古龙信仰祷告",
  "盾推",
  "强化致命一击",
  "大弓"
];

const dom = {};
const imageCache = new Map();
const wheelRenderTokens = { role: 0, item: 0 };

const state = {
  roles: [],
  playstyles: [],
  settings: { backgroundImage: "" },
  history: [],
  ui: {
    isSpinning: false,
    roleEntries: [],
    itemEntries: [],
    currentRoleId: "",
    currentItemId: "",
    stage: "idle",
    rotations: { role: 0, item: 0 }
  }
};

document.addEventListener("DOMContentLoaded", init);

function init() {
  cacheDom();
  loadState();
  bindEvents();
  syncWheelPools();
  renderRoleManager();
  renderPlaystyleManager();
  renderSummary();
  renderHistory();
  applyBackground();
  renderResultState();
  renderWheelText();
  renderWheels();
  window.addEventListener("resize", debounce(renderWheels, 120));
}

function cacheDom() {
  dom.appShell = document.getElementById("appShell");
  dom.startButton = document.getElementById("startButton");
  dom.clearHistoryButton = document.getElementById("clearHistoryButton");
  dom.exportConfigButton = document.getElementById("exportConfigButton");
  dom.importConfigInput = document.getElementById("importConfigInput");
  dom.importConfigLabel = document.getElementById("importConfigLabel");
  dom.finalResult = document.getElementById("finalResult");
  dom.stageText = document.getElementById("stageText");
  dom.roleResultText = document.getElementById("roleResultText");
  dom.itemResultText = document.getElementById("itemResultText");
  dom.roleWheelCanvas = document.getElementById("roleWheelCanvas");
  dom.itemWheelCanvas = document.getElementById("itemWheelCanvas");
  dom.roleCompatibilityNote = document.getElementById("roleCompatibilityNote");
  dom.roleWheelCaption = document.getElementById("roleWheelCaption");
  dom.itemWheelCaption = document.getElementById("itemWheelCaption");
  dom.itemWheelHint = document.getElementById("itemWheelHint");
  dom.summaryStats = document.getElementById("summaryStats");
  dom.historyList = document.getElementById("historyList");
  dom.roleList = document.getElementById("roleList");
  dom.playstyleList = document.getElementById("playstyleList");
  dom.addPlaystyleForm = document.getElementById("addPlaystyleForm");
  dom.newPlaystyleName = document.getElementById("newPlaystyleName");
  dom.backgroundUpload = document.getElementById("backgroundUpload");
  dom.clearBackgroundButton = document.getElementById("clearBackgroundButton");
  dom.pageBackground = document.getElementById("pageBackground");
}

function createDefaultState() {
  return {
    roles: DEFAULT_ROLE_NAMES.map((name, index) => ({
      id: `role-${index + 1}`,
      name,
      enabled: true,
      image: "",
      textColor: DEFAULT_TEXT_COLOR
    })),
    playstyles: DEFAULT_ITEM_NAMES.map((name, index) => ({
      id: `item-${index + 1}`,
      name,
      enabled: true,
      image: "",
      textColor: DEFAULT_TEXT_COLOR,
      bindings: []
    })),
    settings: { backgroundImage: "" },
    history: []
  };
}

function loadState() {
  const defaults = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      applyLoadedState(withDefaultUiSnapshot(defaults));
      return;
    }
    applyLoadedState(normalizeStoredState(JSON.parse(raw), defaults));
  } catch (error) {
    console.warn("无法读取本地配置，已回退到默认配置。", error);
    applyLoadedState(withDefaultUiSnapshot(defaults));
  }
}

function applyLoadedState(loaded) {
  state.roles = loaded.roles;
  state.playstyles = loaded.playstyles;
  state.settings = loaded.settings;
  state.history = loaded.history;
  state.ui.currentRoleId = loaded.uiSnapshot.currentRoleId;
  state.ui.currentItemId = loaded.uiSnapshot.currentItemId;
  state.ui.stage = loaded.uiSnapshot.stage;
  state.ui.rotations = {
    role: loaded.uiSnapshot.rotations.role,
    item: loaded.uiSnapshot.rotations.item
  };
  state.ui.isSpinning = false;
  state.ui.roleEntries = [];
  state.ui.itemEntries = [];
}

function normalizeStoredState(raw, defaults) {
  const payload = extractConfigPayload(raw);
  const roleMap = new Map(Array.isArray(payload.roles) ? payload.roles.map((role) => [role.id, role]) : []);
  const roles = defaults.roles.map((role) => {
    const saved = roleMap.get(role.id);
    return {
      ...role,
      enabled: saved?.enabled !== false,
      image: typeof saved?.image === "string" ? saved.image : "",
      textColor: normalizeColor(saved?.textColor)
    };
  });

  const playstyles = Array.isArray(payload.playstyles)
    ? payload.playstyles.map((item, index) => normalizePlaystyle(item, index, roles))
    : defaults.playstyles;

  return {
    roles,
    playstyles,
    settings: {
      backgroundImage: typeof payload.settings?.backgroundImage === "string" ? payload.settings.backgroundImage : ""
    },
    history: Array.isArray(payload.history)
      ? payload.history
          .filter((entry) => entry && typeof entry.combo === "string" && typeof entry.timestamp === "number")
          .slice(0, 5)
      : [],
    uiSnapshot: normalizeUiSnapshot(payload.uiSnapshot, roles, playstyles)
  };
}

function normalizePlaystyle(item, index, roles) {
  const validRoleIds = new Set(roles.map((role) => role.id));
  return {
    id: typeof item?.id === "string" && item.id ? item.id : `custom-${Date.now()}-${index}`,
    name: typeof item?.name === "string" ? item.name : `玩法 ${index + 1}`,
    enabled: item?.enabled !== false,
    image: typeof item?.image === "string" ? item.image : "",
    textColor: normalizeColor(item?.textColor),
    bindings: Array.isArray(item?.bindings) ? item.bindings.filter((id) => validRoleIds.has(id)) : []
  };
}

function withDefaultUiSnapshot(data) {
  return {
    ...data,
    uiSnapshot: {
      stage: "idle",
      currentRoleId: "",
      currentItemId: "",
      rotations: { role: 0, item: 0 }
    }
  };
}

function extractConfigPayload(raw) {
  if (raw?.appId === EXPORT_APP_ID && raw?.payload && typeof raw.payload === "object") {
    return raw.payload;
  }
  return raw || {};
}

function isExportConfigFile(raw) {
  return raw?.appId === EXPORT_APP_ID && typeof raw?.payload === "object";
}

function normalizeUiSnapshot(snapshot, roles, playstyles) {
  const roleId = typeof snapshot?.currentRoleId === "string" ? snapshot.currentRoleId : "";
  const itemId = typeof snapshot?.currentItemId === "string" ? snapshot.currentItemId : "";
  const role = roles.find((entry) => entry.id === roleId && entry.enabled);
  const item = playstyles.find((entry) => entry.id === itemId && entry.enabled);
  const isPairValid =
    Boolean(role) &&
    Boolean(item) &&
    (item.bindings.length === 0 || item.bindings.includes(role.id));

  return {
    stage: snapshot?.stage === "complete" && isPairValid ? "complete" : "idle",
    currentRoleId: snapshot?.stage === "complete" && isPairValid ? role.id : "",
    currentItemId: snapshot?.stage === "complete" && isPairValid ? item.id : "",
    rotations: {
      role: normalizeRotation(snapshot?.rotations?.role),
      item: normalizeRotation(snapshot?.rotations?.item)
    }
  };
}

function normalizeRotation(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return ((numeric % 360) + 360) % 360;
}

function buildPersistedState() {
  return {
    roles: state.roles,
    playstyles: state.playstyles,
    settings: state.settings,
    history: state.history.slice(0, 5),
    uiSnapshot: getUiSnapshot()
  };
}

function getUiSnapshot() {
  const isComplete =
    state.ui.stage === "complete" &&
    state.ui.currentRoleId &&
    state.ui.currentItemId;

  return {
    stage: isComplete ? "complete" : "idle",
    currentRoleId: isComplete ? state.ui.currentRoleId : "",
    currentItemId: isComplete ? state.ui.currentItemId : "",
    rotations: {
      role: normalizeRotation(state.ui.rotations.role),
      item: normalizeRotation(state.ui.rotations.item)
    }
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buildPersistedState()));
  } catch (error) {
    console.warn("保存本地配置失败，可能是浏览器存储空间不足。", error);
  }
}

function normalizeColor(value) {
  return /^#[\da-fA-F]{6}$/.test(String(value || "")) ? value : DEFAULT_TEXT_COLOR;
}

function getEnabledRoles() {
  return state.roles.filter((role) => role.enabled);
}

function getEnabledPlaystyles() {
  return state.playstyles.filter((item) => item.enabled);
}

function getEligiblePlaystyles(roleId) {
  return getEnabledPlaystyles().filter((item) => item.bindings.length === 0 || item.bindings.includes(roleId));
}

function getDrawableRoles() {
  return getEnabledRoles().filter((role) => getEligiblePlaystyles(role.id).length > 0);
}

function getDisplayName(entry) {
  return String(entry?.name || "").trim() || "未命名";
}

function getRoleName(roleId) {
  return state.roles.find((role) => role.id === roleId)?.name || "";
}

function createPlaystyle(name) {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    enabled: true,
    image: "",
    textColor: DEFAULT_TEXT_COLOR,
    bindings: []
  };
}

function bindEvents() {
  dom.startButton.addEventListener("click", handleStartDraw);
  dom.clearHistoryButton.addEventListener("click", handleClearHistory);
  dom.exportConfigButton.addEventListener("click", handleExportConfig);
  dom.importConfigInput.addEventListener("change", handleImportConfig);
  dom.backgroundUpload.addEventListener("change", handleBackgroundUpload);
  dom.clearBackgroundButton.addEventListener("click", () => {
    state.settings.backgroundImage = "";
    saveState();
    applyBackground();
    renderSummary();
  });

  dom.addPlaystyleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = dom.newPlaystyleName.value.trim();
    state.playstyles.unshift(createPlaystyle(name || `自定义玩法 ${state.playstyles.length + 1}`));
    dom.newPlaystyleName.value = "";
    afterConfigChange();
  });

  dom.roleList.addEventListener("change", handleRoleListChange);
  dom.roleList.addEventListener("click", handleRoleListClick);
  dom.playstyleList.addEventListener("input", handlePlaystyleListInput);
  dom.playstyleList.addEventListener("change", handlePlaystyleListChange);
  dom.playstyleList.addEventListener("click", handlePlaystyleListClick);
}

function syncWheelPools() {
  const activeRole = state.roles.find((role) => role.id === state.ui.currentRoleId && role.enabled);
  state.ui.roleEntries = getEnabledRoles();
  state.ui.itemEntries = activeRole ? getEligiblePlaystyles(activeRole.id) : getEnabledPlaystyles();
  if (!state.ui.itemEntries.length) {
    state.ui.itemEntries = getEnabledPlaystyles();
  }
  dom.startButton.disabled = state.ui.isSpinning || getDrawableRoles().length === 0;
  dom.clearHistoryButton.disabled = state.ui.isSpinning || state.history.length === 0;
  dom.exportConfigButton.disabled = state.ui.isSpinning;
  dom.importConfigInput.disabled = state.ui.isSpinning;
  dom.importConfigLabel.classList.toggle("is-disabled", state.ui.isSpinning);
  dom.importConfigLabel.setAttribute("aria-disabled", String(state.ui.isSpinning));
  dom.appShell.classList.toggle("is-busy", state.ui.isSpinning);
}

function afterConfigChange() {
  reconcileResultSelection();
  saveState();
  resetWheelRotation("role");
  resetWheelRotation("item");
  syncWheelPools();
  renderRoleManager();
  renderPlaystyleManager();
  renderSummary();
  renderHistory();
  renderResultState();
  renderWheelText();
  renderWheels();
}

function reconcileResultSelection() {
  const role = state.roles.find((entry) => entry.id === state.ui.currentRoleId && entry.enabled);
  if (!role) {
    state.ui.currentRoleId = "";
    state.ui.currentItemId = "";
    state.ui.stage = "idle";
    return;
  }
  const item = state.playstyles.find((entry) => entry.id === state.ui.currentItemId && entry.enabled);
  const isItemEligible = Boolean(item) && (item.bindings.length === 0 || item.bindings.includes(role.id));
  if (!isItemEligible) {
    state.ui.currentItemId = "";
    state.ui.stage = "idle";
  }
}

function handleRoleListChange(event) {
  const roleCard = event.target.closest("[data-role-id]");
  if (!roleCard) {
    return;
  }
  const role = state.roles.find((entry) => entry.id === roleCard.dataset.roleId);
  if (!role) {
    return;
  }

  if (event.target.dataset.action === "toggle-role-enabled") {
    role.enabled = event.target.checked;
    afterConfigChange();
    return;
  }

  if (event.target.dataset.action === "role-text-color") {
    role.textColor = normalizeColor(event.target.value);
    saveState();
    renderWheels();
    return;
  }

  if (event.target.dataset.action === "upload-role-image") {
    handleImageInput(event.target.files?.[0], async (dataUrl) => {
      role.image = dataUrl;
      saveState();
      renderRoleManager();
      renderWheels();
    }).finally(() => {
      event.target.value = "";
    });
  }
}

function handleRoleListClick(event) {
  if (event.target.dataset.action !== "clear-role-image") {
    return;
  }
  const roleCard = event.target.closest("[data-role-id]");
  const role = state.roles.find((entry) => entry.id === roleCard?.dataset.roleId);
  if (!role) {
    return;
  }
  role.image = "";
  saveState();
  renderRoleManager();
  renderWheels();
}

function handlePlaystyleListInput(event) {
  const itemCard = event.target.closest("[data-item-id]");
  if (!itemCard) {
    return;
  }
  const item = state.playstyles.find((entry) => entry.id === itemCard.dataset.itemId);
  if (!item) {
    return;
  }
  if (event.target.dataset.action === "item-name") {
    item.name = event.target.value;
    saveState();
    renderResultState();
    renderWheelText();
    renderWheels();
  }
}

function handlePlaystyleListChange(event) {
  const itemCard = event.target.closest("[data-item-id]");
  if (!itemCard) {
    return;
  }
  const item = state.playstyles.find((entry) => entry.id === itemCard.dataset.itemId);
  if (!item) {
    return;
  }

  if (event.target.dataset.action === "toggle-item-enabled") {
    item.enabled = event.target.checked;
    afterConfigChange();
    return;
  }

  if (event.target.dataset.action === "item-text-color") {
    item.textColor = normalizeColor(event.target.value);
    saveState();
    renderWheels();
    return;
  }

  if (event.target.dataset.action === "binding-role-id") {
    const roleId = event.target.value;
    if (event.target.checked) {
      if (!item.bindings.includes(roleId)) {
        item.bindings.push(roleId);
      }
    } else {
      item.bindings = item.bindings.filter((id) => id !== roleId);
    }
    afterConfigChange();
    return;
  }

  if (event.target.dataset.action === "upload-item-image") {
    handleImageInput(event.target.files?.[0], async (dataUrl) => {
      item.image = dataUrl;
      saveState();
      renderPlaystyleManager();
      renderWheels();
    }).finally(() => {
      event.target.value = "";
    });
  }
}

function handlePlaystyleListClick(event) {
  const itemCard = event.target.closest("[data-item-id]");
  if (!itemCard) {
    return;
  }
  const item = state.playstyles.find((entry) => entry.id === itemCard.dataset.itemId);
  if (!item) {
    return;
  }
  if (event.target.dataset.action === "delete-item") {
    state.playstyles = state.playstyles.filter((entry) => entry.id !== item.id);
    afterConfigChange();
    return;
  }
  if (event.target.dataset.action === "clear-item-image") {
    item.image = "";
    saveState();
    renderPlaystyleManager();
    renderWheels();
  }
}

function renderSummary() {
  const enabledRoles = getEnabledRoles();
  const enabledPlaystyles = getEnabledPlaystyles();
  const rows = [
    ["启用角色", `${enabledRoles.length} / ${state.roles.length}`],
    ["可实际参与抽取角色", `${getDrawableRoles().length}`],
    ["启用玩法/武器", `${enabledPlaystyles.length}`],
    ["已设置绑定规则玩法", `${enabledPlaystyles.filter((item) => item.bindings.length).length}`],
    ["背景图", state.settings.backgroundImage ? "已设置" : "未设置"]
  ];

  dom.summaryStats.innerHTML = rows
    .map(
      ([label, value]) => `
        <div class="stats-row">
          <dt>${label}</dt>
          <dd>${value}</dd>
        </div>
      `
    )
    .join("");
}

function renderRoleManager() {
  dom.roleList.innerHTML = state.roles
    .map((role) => {
      const hasImage = Boolean(role.image);
      return `
        <article class="manager-card" data-role-id="${role.id}">
          <div class="card-main">
            <div class="card-head">
              <div>
                <h4>${escapeHtml(role.name)}</h4>
                <p class="card-subtitle">基础角色固定，可启用/禁用，并支持上传转盘分区图片。</p>
              </div>
              <label class="toggle">
                <input type="checkbox" data-action="toggle-role-enabled" ${role.enabled ? "checked" : ""}>
                <span>${role.enabled ? "已启用" : "已禁用"}</span>
              </label>
            </div>
            <div class="form-row">
              <label>
                文字颜色
                <input type="color" data-action="role-text-color" value="${role.textColor}">
              </label>
              <div class="action-group">
                <label class="upload-btn">
                  上传角色图
                  <input type="file" accept="image/*" data-action="upload-role-image" hidden>
                </label>
                <button class="ghost-btn" type="button" data-action="clear-role-image" ${hasImage ? "" : "disabled"}>清除图片</button>
              </div>
            </div>
          </div>
          <div class="thumb-preview"${hasImage ? ` style="background-image: url(${role.image});"` : ""}>
            <span>${hasImage ? "已设置角色图片" : "未设置角色图片"}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderPlaystyleManager() {
  dom.playstyleList.innerHTML = state.playstyles
    .map((item) => {
      const hasImage = Boolean(item.image);
      const bindingNote = item.bindings.length
        ? `仅 ${item.bindings.map((roleId) => getRoleName(roleId)).filter(Boolean).join("、")} 可抽到`
        : "未绑定时，所有角色都可抽到";
      return `
        <article class="manager-card" data-item-id="${item.id}">
          <div class="card-main">
            <div class="card-head">
              <div>
                <h4>${escapeHtml(getDisplayName(item))}</h4>
                <p class="card-subtitle">可自定义名称、启用状态、图片、文字颜色与绑定角色。</p>
              </div>
              <label class="toggle">
                <input type="checkbox" data-action="toggle-item-enabled" ${item.enabled ? "checked" : ""}>
                <span>${item.enabled ? "已启用" : "已禁用"}</span>
              </label>
            </div>
            <div class="form-row">
              <label>
                名称
                <input type="text" maxlength="24" data-action="item-name" value="${escapeHtml(item.name || "")}" placeholder="输入玩法/武器名称">
              </label>
              <label>
                文字颜色
                <input type="color" data-action="item-text-color" value="${item.textColor}">
              </label>
            </div>
            <div class="form-row">
              <div class="action-group">
                <label class="upload-btn">
                  上传图片
                  <input type="file" accept="image/*" data-action="upload-item-image" hidden>
                </label>
                <button class="ghost-btn" type="button" data-action="clear-item-image" ${hasImage ? "" : "disabled"}>清除图片</button>
                <button class="ghost-btn danger-btn" type="button" data-action="delete-item">删除该项</button>
              </div>
            </div>
            <div class="binding-block">
              <span class="binding-title">绑定角色</span>
              <div class="binding-grid">
                ${state.roles
                  .map(
                    (role) => `
                      <label class="binding-pill">
                        <input type="checkbox" data-action="binding-role-id" value="${role.id}" ${item.bindings.includes(role.id) ? "checked" : ""}>
                        <span>${escapeHtml(role.name)}</span>
                      </label>
                    `
                  )
                  .join("")}
              </div>
              <p class="binding-note">${escapeHtml(bindingNote)}</p>
            </div>
          </div>
          <div class="thumb-preview"${hasImage ? ` style="background-image: url(${item.image});"` : ""}>
            <span>${hasImage ? "已设置玩法图片" : "未设置玩法图片"}</span>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderHistory() {
  if (!state.history.length) {
    dom.historyList.innerHTML = `<li class="history-item"><strong class="history-empty">还没有抽取记录</strong><time>点击“开始抽取”后，这里会保留最近 5 次结果。</time></li>`;
    return;
  }
  dom.historyList.innerHTML = state.history
    .map(
      (entry) => `
        <li class="history-item">
          <strong>${escapeHtml(entry.combo)}</strong>
          <time>${formatTimestamp(entry.timestamp)}</time>
        </li>
      `
    )
    .join("");
}

function renderResultState() {
  const role = state.roles.find((entry) => entry.id === state.ui.currentRoleId);
  const item = state.playstyles.find((entry) => entry.id === state.ui.currentItemId);

  dom.roleResultText.textContent = role ? getDisplayName(role) : "未抽取";
  dom.itemResultText.textContent = item ? getDisplayName(item) : "未抽取";

  if (state.ui.stage === "spinning-role") {
    dom.finalResult.textContent = "角色抽取中...";
    dom.stageText.textContent = "第一阶段：角色转盘正在转动。";
    return;
  }
  if (state.ui.stage === "spinning-item") {
    dom.finalResult.textContent = role ? `${getDisplayName(role)} + ...` : "玩法 / 武器抽取中...";
    dom.stageText.textContent = "第二阶段：玩法 / 武器转盘正在自动转动。";
    return;
  }
  if (state.ui.stage === "complete" && role && item) {
    dom.finalResult.textContent = `${getDisplayName(role)} + ${getDisplayName(item)}`;
    dom.stageText.textContent = "抽取完成，结果已写入最近历史记录。";
    return;
  }

  dom.finalResult.textContent = "等待开始抽取";
  dom.stageText.textContent = "角色转盘与玩法/武器转盘已就绪。";
}

function renderWheelText() {
  const enabledRoles = getEnabledRoles();
  const blockedRoles = enabledRoles.filter((role) => getEligiblePlaystyles(role.id).length === 0);
  const activeRole = state.roles.find((role) => role.id === state.ui.currentRoleId && role.enabled);
  const enabledPlaystyles = getEnabledPlaystyles();

  dom.roleWheelCaption.textContent = enabledRoles.length
    ? `当前展示 ${enabledRoles.length} 个启用角色`
    : "当前没有启用角色";
  dom.roleCompatibilityNote.textContent = blockedRoles.length
    ? `以下启用角色因暂无可匹配玩法，本轮不会被抽到：${blockedRoles.map((role) => role.name).join("、")}`
    : "当前所有启用角色都存在可匹配玩法，可以正常参与抽取。";
  dom.itemWheelCaption.textContent = activeRole
    ? `${activeRole.name} 当前可匹配 ${getEligiblePlaystyles(activeRole.id).length} 个玩法 / 武器`
    : enabledPlaystyles.length
      ? `当前展示 ${enabledPlaystyles.length} 个启用玩法 / 武器`
      : "当前没有启用玩法 / 武器";
  dom.itemWheelHint.textContent = "若玩法未绑定任何角色，则默认所有角色都可抽到。";
}

function applyBackground() {
  dom.pageBackground.style.backgroundImage = state.settings.backgroundImage
    ? `url(${state.settings.backgroundImage})`
    : "none";
  dom.clearBackgroundButton.disabled = !state.settings.backgroundImage;
}

async function handleBackgroundUpload(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }
  await handleImageInput(file, async (dataUrl) => {
    state.settings.backgroundImage = dataUrl;
    saveState();
    applyBackground();
    renderSummary();
  });
  event.target.value = "";
}

function handleClearHistory() {
  if (!state.history.length || state.ui.isSpinning) {
    return;
  }
  state.history = [];
  saveState();
  syncWheelPools();
  renderHistory();
}

async function handleExportConfig() {
  if (state.ui.isSpinning) {
    return;
  }

  const exportData = {
    appId: EXPORT_APP_ID,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    payload: buildPersistedState()
  };

  try {
    const saved = await saveConfigFile(
      `dual-wheel-config-${formatFileTimestamp(Date.now())}.json`,
      JSON.stringify(exportData, null, 2)
    );
    if (!saved) {
      return;
    }
  } catch (error) {
    console.warn("导出配置失败。", error);
    window.alert("导出配置失败，请重试。");
  }
}

async function handleImportConfig(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }

  try {
    const importedText = await file.text();
    const importedData = JSON.parse(importedText);
    if (!isExportConfigFile(importedData)) {
      throw new Error("invalid-config-file");
    }
    const normalized = normalizeStoredState(importedData, createDefaultState());

    imageCache.clear();
    applyLoadedState(normalized);
    syncWheelPools();
    applyBackground();
    renderRoleManager();
    renderPlaystyleManager();
    renderSummary();
    renderHistory();
    renderResultState();
    renderWheelText();
    renderWheels();
    saveState();
  } catch (error) {
    console.warn("导入配置失败。", error);
    window.alert("导入配置失败，请确认所选文件是本工具导出的 JSON 配置。");
  } finally {
    event.target.value = "";
  }
}

async function saveConfigFile(fileName, content) {
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const fileHandle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: "JSON 配置文件",
            accept: {
              "application/json": [".json"]
            }
          }
        ]
      });
      const writable = await fileHandle.createWritable();
      await writable.write(content);
      await writable.close();
      return true;
    } catch (error) {
      if (error?.name === "AbortError") {
        return false;
      }
      throw error;
    }
  }

  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

async function handleImageInput(file, onSuccess) {
  if (!file) {
    return;
  }
  try {
    const dataUrl = await compressImage(file);
    await onSuccess(dataUrl);
  } catch (error) {
    console.warn("处理图片失败。", error);
  }
}

async function compressImage(file) {
  const dataUrl = await readAsDataURL(file);
  if (file.type === "image/svg+xml") {
    return dataUrl;
  }

  const image = await loadRawImage(dataUrl);
  const maxSide = 1000;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/webp", 0.82);
}

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadRawImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function loadImage(src) {
  if (!src) {
    return Promise.resolve(null);
  }
  const cached = imageCache.get(src);
  if (cached?.status === "loaded") {
    return Promise.resolve(cached.image);
  }
  if (cached?.status === "loading") {
    return cached.promise;
  }

  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      imageCache.set(src, { status: "loaded", image, promise: Promise.resolve(image) });
      resolve(image);
    };
    image.onerror = (error) => {
      imageCache.delete(src);
      reject(error);
    };
    image.src = src;
  });

  imageCache.set(src, { status: "loading", promise });
  return promise;
}

function renderWheels() {
  renderWheelCanvas("role", state.ui.roleEntries, "角色池");
  renderWheelCanvas("item", state.ui.itemEntries, state.ui.currentRoleId ? "匹配池" : "玩法池");
  applyWheelRotation("role");
  applyWheelRotation("item");
}

async function renderWheelCanvas(type, entries, centerLabel) {
  const token = ++wheelRenderTokens[type];
  const canvas = type === "role" ? dom.roleWheelCanvas : dom.itemWheelCanvas;

  await Promise.all(
    entries
      .filter((entry) => entry.image)
      .map((entry) =>
        loadImage(entry.image).catch(() => {
          entry.image = "";
          saveState();
          return null;
        })
      )
  );

  if (token !== wheelRenderTokens[type]) {
    return;
  }

  const ctx = canvas.getContext("2d");
  const size = Math.max(260, Math.floor(canvas.parentElement.clientWidth));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const radius = size / 2;
  drawWheelBackdrop(ctx, radius);

  if (!entries.length) {
    drawEmptyWheel(ctx, radius, centerLabel);
    return;
  }

  const sliceAngle = (Math.PI * 2) / entries.length;
  const baseAngle = -Math.PI / 2 - sliceAngle / 2;
  for (let index = 0; index < entries.length; index += 1) {
    const startAngle = baseAngle + index * sliceAngle;
    drawSegment(ctx, entries[index], index, entries.length, radius, startAngle, startAngle + sliceAngle, size);
  }
  drawCenterLabel(ctx, radius, centerLabel);
}

function drawWheelBackdrop(ctx, radius) {
  ctx.save();
  const glow = ctx.createRadialGradient(radius, radius, radius * 0.14, radius, radius, radius);
  glow.addColorStop(0, "rgba(255,255,255,0.18)");
  glow.addColorStop(1, "rgba(11, 35, 42, 0.14)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(radius, radius, radius - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEmptyWheel(ctx, radius, centerLabel) {
  ctx.save();
  ctx.translate(radius, radius);
  ctx.beginPath();
  ctx.arc(0, 0, radius - 10, 0, Math.PI * 2);
  const gradient = ctx.createLinearGradient(-radius, -radius, radius, radius);
  gradient.addColorStop(0, "rgba(255,255,255,0.96)");
  gradient.addColorStop(1, "rgba(226,241,243,0.96)");
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.setLineDash([10, 10]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(38, 76, 84, 0.2)";
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#5d7680";
  ctx.textAlign = "center";
  ctx.font = `700 ${Math.max(18, radius * 0.1)}px "Microsoft YaHei UI", sans-serif`;
  ctx.fillText("暂无可用项", 0, -10);
  ctx.font = `500 ${Math.max(12, radius * 0.058)}px "Microsoft YaHei UI", sans-serif`;
  ctx.fillText(centerLabel, 0, 20);
  ctx.restore();
}

function drawSegment(ctx, entry, index, total, radius, startAngle, endAngle, size) {
  const midAngle = (startAngle + endAngle) / 2;
  const image = entry.image ? imageCache.get(entry.image)?.image : null;
  const edgeRadius = radius - 8;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(radius, radius);
  ctx.arc(radius, radius, edgeRadius, startAngle, endAngle);
  ctx.closePath();

  if (image) {
    ctx.save();
    ctx.clip();
    drawCoverImage(ctx, image, 0, 0, size, size);
    ctx.restore();
    ctx.fillStyle = "rgba(8, 27, 35, 0.24)";
    ctx.fill();
  } else {
    ctx.fillStyle = createSegmentGradient(ctx, index, total, radius);
    ctx.fill();
  }

  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.stroke();
  ctx.restore();

  drawSegmentText(ctx, entry, midAngle, edgeRadius, total, Boolean(image), radius);
}

function drawSegmentText(ctx, entry, midAngle, edgeRadius, total, hasImage, radius) {
  const normalized = normalizeAngle(midAngle);
  let rotation = midAngle + Math.PI / 2;
  if (normalized > Math.PI / 2 && normalized < Math.PI * 1.5) {
    rotation += Math.PI;
  }
  const fontSize = Math.max(13, Math.min(24, radius * (total > 12 ? 0.074 : 0.086)));
  const textRadius = edgeRadius * (total > 12 ? 0.68 : 0.73);
  const lines = splitLabel(getDisplayName(entry), total > 12 ? 3 : 4);

  ctx.save();
  ctx.translate(radius + Math.cos(midAngle) * textRadius, radius + Math.sin(midAngle) * textRadius);
  ctx.rotate(rotation);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = entry.textColor || DEFAULT_TEXT_COLOR;
  ctx.font = `700 ${fontSize}px "Microsoft YaHei UI", sans-serif`;
  ctx.shadowColor = hasImage ? "rgba(0,0,0,0.42)" : "rgba(255,255,255,0)";
  ctx.shadowBlur = hasImage ? 10 : 0;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, (idx - (lines.length - 1) / 2) * (fontSize + 3));
  });
  ctx.restore();
}

function drawCenterLabel(ctx, radius, centerLabel) {
  const innerRadius = radius * 0.22;
  ctx.save();
  ctx.translate(radius, radius);
  ctx.beginPath();
  ctx.arc(0, 0, radius - 6, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(255,255,255,0.76)";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, innerRadius, 0, Math.PI * 2);
  const centerGradient = ctx.createRadialGradient(-12, -12, 10, 0, 0, innerRadius + 14);
  centerGradient.addColorStop(0, "rgba(255,255,255,0.96)");
  centerGradient.addColorStop(1, "rgba(224,239,243,0.96)");
  ctx.fillStyle = centerGradient;
  ctx.shadowColor = "rgba(16, 42, 50, 0.16)";
  ctx.shadowBlur = 20;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.stroke();
  ctx.fillStyle = "#2a4c58";
  ctx.font = `700 ${Math.max(12, radius * 0.085)}px "Microsoft YaHei UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(centerLabel, 0, 0);
  ctx.restore();
}

function createSegmentGradient(ctx, index, total, radius) {
  const hue = Math.round(164 + ((index * 22) % 80));
  const gradient = ctx.createLinearGradient(0, 0, radius * 2, radius * 2);
  gradient.addColorStop(0, `hsla(${hue}, 74%, 94%, 0.98)`);
  gradient.addColorStop(0.55, `hsla(${hue}, 72%, 84%, 0.98)`);
  gradient.addColorStop(1, `hsla(${(hue + 14) % 360}, 70%, ${total > 10 ? 78 : 74}%, 0.98)`);
  return gradient;
}

function drawCoverImage(ctx, image, x, y, width, height) {
  const imageRatio = image.width / image.height;
  const targetRatio = width / height;
  let drawWidth = width;
  let drawHeight = height;
  let offsetX = x;
  let offsetY = y;

  if (imageRatio > targetRatio) {
    drawWidth = height * imageRatio;
    offsetX = x - (drawWidth - width) / 2;
  } else {
    drawHeight = width / imageRatio;
    offsetY = y - (drawHeight - height) / 2;
  }
  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
}

function splitLabel(text, maxCharsPerLine) {
  const chars = Array.from(String(text || "未命名").trim() || "未命名");
  const lines = [];
  for (let index = 0; index < chars.length; index += maxCharsPerLine) {
    lines.push(chars.slice(index, index + maxCharsPerLine).join(""));
  }
  return lines.slice(0, 3);
}

function normalizeAngle(angle) {
  const fullCircle = Math.PI * 2;
  return ((angle % fullCircle) + fullCircle) % fullCircle;
}

async function handleStartDraw() {
  if (state.ui.isSpinning) {
    return;
  }

  const visibleRoles = getEnabledRoles();
  const drawableRoles = getDrawableRoles();
  if (!drawableRoles.length) {
    state.ui.stage = "idle";
    renderResultState();
    dom.stageText.textContent = "当前没有可用的角色与玩法组合，请先启用至少一个可匹配的组合。";
    syncWheelPools();
    return;
  }

  state.ui.isSpinning = true;
  state.ui.stage = "spinning-role";
  state.ui.currentRoleId = "";
  state.ui.currentItemId = "";
  syncWheelPools();
  renderResultState();

  const role = pickRandom(drawableRoles);
  const roleIndex = visibleRoles.findIndex((entry) => entry.id === role.id);
  state.ui.roleEntries = visibleRoles;
  await renderWheelCanvas("role", visibleRoles, "角色池");
  await spinWheel("role", roleIndex, visibleRoles.length, 4200);

  state.ui.currentRoleId = role.id;
  renderResultState();
  renderWheelText();

  const eligibleItems = getEligiblePlaystyles(role.id);
  state.ui.itemEntries = eligibleItems;
  resetWheelRotation("item");
  await renderWheelCanvas("item", eligibleItems, "匹配池");

  state.ui.stage = "spinning-item";
  renderResultState();
  const item = pickRandom(eligibleItems);
  const itemIndex = eligibleItems.findIndex((entry) => entry.id === item.id);
  await spinWheel("item", itemIndex, eligibleItems.length, 4600);

  state.ui.currentItemId = item.id;
  state.ui.stage = "complete";
  state.ui.isSpinning = false;
  pushHistory(`${getDisplayName(role)} + ${getDisplayName(item)}`);
  syncWheelPools();
  saveState();
  renderSummary();
  renderResultState();
  renderWheelText();
}

function resetWheelRotation(type) {
  const canvas = type === "role" ? dom.roleWheelCanvas : dom.itemWheelCanvas;
  state.ui.rotations[type] = 0;
  canvas.style.transition = "none";
  canvas.style.transform = "rotate(0deg)";
  void canvas.offsetWidth;
  canvas.style.transition = "";
}

function applyWheelRotation(type) {
  const canvas = type === "role" ? dom.roleWheelCanvas : dom.itemWheelCanvas;
  canvas.style.transition = "none";
  canvas.style.transform = `rotate(${normalizeRotation(state.ui.rotations[type])}deg)`;
  void canvas.offsetWidth;
  canvas.style.transition = "";
}

async function spinWheel(type, targetIndex, total, duration) {
  const canvas = type === "role" ? dom.roleWheelCanvas : dom.itemWheelCanvas;
  const currentRotation = state.ui.rotations[type];
  const sliceDegrees = 360 / total;
  const landingOffset = total > 1 ? (Math.random() - 0.5) * Math.min(8, sliceDegrees * 0.18) : 0;
  const targetRotation = ((-targetIndex * sliceDegrees) % 360 + 360) % 360 + landingOffset;
  const delta = ((targetRotation - currentRotation) % 360 + 360) % 360;
  const finalRotation = currentRotation + delta + (type === "role" ? 8 : 9) * 360;

  canvas.style.transition = `transform ${duration}ms cubic-bezier(0.12, 0.78, 0.16, 1)`;
  canvas.style.transform = `rotate(${finalRotation}deg)`;
  await wait(duration + 80);

  state.ui.rotations[type] = ((finalRotation % 360) + 360) % 360;
  canvas.style.transition = "none";
  canvas.style.transform = `rotate(${state.ui.rotations[type]}deg)`;
  void canvas.offsetWidth;
  canvas.style.transition = "";
}

function pushHistory(combo) {
  state.history.unshift({ combo, timestamp: Date.now() });
  state.history = state.history.slice(0, 5);
  saveState();
  renderHistory();
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function wait(duration) {
  return new Promise((resolve) => window.setTimeout(resolve, duration));
}

function debounce(fn, delay) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString("zh-CN", {
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatFileTimestamp(timestamp) {
  const date = new Date(timestamp);
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0")
  ];
  return `${parts[0]}${parts[1]}${parts[2]}-${parts[3]}${parts[4]}${parts[5]}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
