
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 03 : app.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   CORE APPLICATION ENGINE
========================================================= */

const APP_INFO = Object.freeze({
  name: "SILVER BIATHLON LAB PRO",
  shortName: "SBL PRO",
  version: "1.0.0",
  developer: "SILVER STAR",
  settingsKey: "sbl-pro-settings-v1"
});


/* =========================================================
   01. UTILITIES
========================================================= */

const $ = (id) => document.getElementById(id);

const $$ = (selector, root = document) =>
  Array.from(root.querySelectorAll(selector));

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

const isNumber = (value) =>
  typeof value === "number" && Number.isFinite(value);

function uid() {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  if (!value) return "--";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "--";

  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function formatTime(seconds) {
  if (!isNumber(seconds) || seconds < 0) {
    return "00:00.00";
  }

  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const fraction = Math.floor((seconds % 1) * 100);

  return [
    String(minutes).padStart(2, "0"),
    ":",
    String(secs).padStart(2, "0"),
    ".",
    String(fraction).padStart(2, "0")
  ].join("");
}

function formatNumber(value, digits = 1) {
  return isNumber(value)
    ? value.toFixed(digits)
    : "--";
}

function setText(id, value) {
  const element = $(id);

  if (element) {
    element.textContent = String(value ?? "--");
  }
}

function setValue(id, value) {
  const element = $(id);

  if (element) {
    element.value = value ?? "";
  }
}

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;

  return element;
}

function downloadFile(content, filename, type) {
  const blob = content instanceof Blob
    ? content
    : new Blob([content], { type });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;

  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => URL.revokeObjectURL(url), 15000);
}


/* =========================================================
   02. CONSTANTS
========================================================= */

const PAGE_NAMES = Object.freeze({
  dashboard: "대시보드",
  athletes: "선수 관리",
  camera: "영상 및 카메라 분석",
  motion3d: "2D · 3D 모션랩",
  ski: "스키 동작 분석",
  posture: "정적 신체 자세 관찰",
  comparison: "비교 분석",
  analytics: "스포츠과학 연구실",
  training: "훈련 및 컨디션",
  progress: "선수 성장 관리",
  records: "분석 기록",
  report: "전문 리포트",
  storage: "데이터 관리",
  settings: "환경 설정"
});

const TECHNIQUE_NAMES = Object.freeze({
  auto: "자동 분류",
  v1: "V1 · 오프셋",
  v2: "V2 · 원스케이트",
  v2a: "V2 Alternate",
  "double-pole": "더블 폴링",
  glide: "활주",
  static: "정적 자세",
  other: "기타"
});

const SPORT_NAMES = Object.freeze({
  biathlon: "바이애슬론",
  "cross-country": "크로스컨트리",
  "roller-ski": "롤러스키",
  other: "기타"
});


/* =========================================================
   03. DEFAULT SETTINGS
========================================================= */

const DEFAULT_SETTINGS = Object.freeze({
  defaultQuality: "advanced",
  cameraResolution: "1920x1080",
  targetFPS: 30,
  computeDelegate: "auto",
  poseSmoothingLevel: "medium",

  themeMode: "snow-dark",

  skeletonColor: "#38BDF8",
  jointColor: "#34D399",
  skeletonThickness: 3,

  enableAutosave: true,
  enableSessionRecovery: true,
  enableVoiceGuide: false,
  saveOriginalVideo: false,

  autosaveInterval: 30,

  confidenceThreshold: 0.6,
  trajectoryLength: 100
});


/* =========================================================
   04. APPLICATION STATE
========================================================= */

function createSession() {
  return {
    id: uid(),

    athleteId: "",
    title: "",
    date: localDate(),

    createdAt: new Date().toISOString(),
    updatedAt: null,

    technique: "other",
    view: "front",
    quality: "advanced",

    sourceType: null,
    sourceName: "",

    duration: 0,
    width: 0,
    height: 0,
    fps: null,

    frames: [],
    captures: [],
    annotations: [],
    equipment: [],

    metrics: {},
    skiMetrics: {},
    metadata: {},

    memo: "",
    coachMemo: "",

    originalVideo: null,
    motion3DImage: null,

    status: "idle",
    revision: 0,
    dirty: false
  };
}

const state = {
  ready: false,

  currentPage: "dashboard",
  activeAthleteId: "",

  athletes: [],
  sessions: [],
  reports: [],
  trainingRecords: [],

  currentSession: createSession(),

  settings: { ...DEFAULT_SETTINGS },

  modules: new Map(),
  moduleErrors: new Map(),

  autosaveTimer: null,
  lastAutosave: null,

  saving: false,
  initializing: false,

  initializedAt: null
};


/* =========================================================
   05. EVENT BUS
========================================================= */

class EventBus {

  constructor() {
    this.target = new EventTarget();
  }

  on(name, callback) {
    const listener = (event) => {
      try {
        const result = callback(event.detail);

        if (result?.catch) {
          result.catch(error => {
            console.error(`[EVENT] ${name}`, error);
          });
        }
      } catch (error) {
        console.error(`[EVENT] ${name}`, error);
      }
    };

    this.target.addEventListener(name, listener);

    return () => {
      this.target.removeEventListener(name, listener);
    };
  }

  emit(name, detail = null) {
    this.target.dispatchEvent(
      new CustomEvent(name, { detail })
    );
  }

}

const events = new EventBus();


/* =========================================================
   06. NOTIFICATION SYSTEM
========================================================= */

function toast(message, type = "info", duration = 3500) {
  const container = $("toastContainer");

  if (!container) {
    console.info(message);
    return;
  }

  const allowed = ["info", "success", "warning", "error"];

  if (!allowed.includes(type)) {
    type = "info";
  }

  const element = createElement("div", `toast ${type}`);

  const icons = {
    info: "ⓘ",
    success: "✓",
    warning: "!",
    error: "×"
  };

  const icon = createElement(
    "strong",
    "toast-icon",
    icons[type]
  );

  const text = createElement(
    "span",
    "toast-message",
    String(message)
  );

  element.append(icon, text);

  element.setAttribute(
    "role",
    type === "error" ? "alert" : "status"
  );

  container.append(element);

  while (container.children.length > 5) {
    container.firstElementChild.remove();
  }

  setTimeout(() => {
    element.remove();
  }, duration);
}

function showLoading(
  title = "시스템 준비 중",
  message = "",
  progress = 0
) {
  setText("loadingTitle", title);
  setText("loadingMessage", message);

  if ($("loadingProgress")) {
    $("loadingProgress").value =
      clamp(Number(progress) || 0, 0, 100);
  }

  if ($("loadingOverlay")) {
    $("loadingOverlay").hidden = false;
  }
}

function hideLoading() {
  if ($("loadingOverlay")) {
    $("loadingOverlay").hidden = true;
  }
}

function setSystemStatus(message, status = "ready") {
  setText("systemStatus", message);

  const dot = $("systemStatusDot");

  if (dot) {
    dot.className = `status-dot ${status}`;
  }
}

function setTrackingStatus(message, status = "") {
  const element = $("trackingStatus");

  if (!element) return;

  element.textContent = message;
  element.className = `status-label ${status}`;
}

function handleError(error, message = "작업 중 오류가 발생했습니다.") {
  console.error("[SBL PRO]", error);

  toast(
    `${message} ${error?.message || ""}`.trim(),
    "error",
    6000
  );
}


/* =========================================================
   07. DIALOG MANAGEMENT
========================================================= */

function openDialog(id) {
  const dialog = $(id);

  if (!dialog) return false;

  if (typeof dialog.showModal !== "function") {
    toast(
      "이 브라우저는 대화상자를 지원하지 않습니다.",
      "warning"
    );

    return false;
  }

  if (!dialog.open) dialog.showModal();

  return true;
}

function closeDialog(id) {
  const dialog = $(id);

  if (dialog?.open) dialog.close();
}

let confirmationPending = false;

function confirmAction(
  message,
  title = "작업 확인"
) {
  if (confirmationPending) {
    return Promise.resolve(false);
  }

  const dialog = $("confirmDialog");
  const accept = $("confirmAcceptBtn");
  const cancel = $("confirmCancelBtn");

  if (!dialog || !accept || !cancel ||
      typeof dialog.showModal !== "function") {
    return Promise.resolve(window.confirm(message));
  }

  setText("confirmTitle", title);
  setText("confirmMessage", message);

  confirmationPending = true;

  return new Promise(resolve => {

    let resolved = false;

    function finish(result) {
      if (resolved) return;
      resolved = true;

      accept.removeEventListener("click", onAccept);
      cancel.removeEventListener("click", onCancel);
      dialog.removeEventListener("cancel", onEscape);
      dialog.removeEventListener("close", onClose);

      confirmationPending = false;

      if (dialog.open) dialog.close();

      resolve(result);
    }

    const onAccept = () => finish(true);
    const onCancel = () => finish(false);

    const onEscape = event => {
      event.preventDefault();
      finish(false);
    };

    const onClose = () => finish(false);

    accept.addEventListener("click", onAccept);
    cancel.addEventListener("click", onCancel);
    dialog.addEventListener("cancel", onEscape);
    dialog.addEventListener("close", onClose);

    try {
      dialog.showModal();
    } catch {
      finish(false);
    }

  });
}


/* =========================================================
   08. NAVIGATION
========================================================= */

function goToPage(pageName, options = {}) {
  const { scroll = true } = options;

  if (!Object.hasOwn(PAGE_NAMES, pageName)) {
    return false;
  }

  const target = $(`page-${pageName}`);

  if (!target) return false;

  const previousPage = state.currentPage;

  $$(".page").forEach(page => {
    const active = page.id === `page-${pageName}`;

    page.hidden = !active;
    page.classList.toggle("active", active);
  });

  $$(".nav-item").forEach(item => {
    const active = item.dataset.page === pageName;

    item.classList.toggle("active", active);

    if (active) {
      item.setAttribute("aria-current", "page");
    } else {
      item.removeAttribute("aria-current");
    }
  });

  state.currentPage = pageName;

  setText("pageTitle", PAGE_NAMES[pageName]);

  document.title =
    `${PAGE_NAMES[pageName]} | ${APP_INFO.shortName}`;

  closeSidebar();

  if (scroll) {
    window.scrollTo({
      top: 0,
      behavior: "auto"
    });
  }

  events.emit("page:changed", {
    page: pageName,
    previousPage
  });

  if (pageName === "dashboard") {
    renderDashboard();
  }

  if (pageName === "records") {
    renderRecords();
  }

  if (pageName === "settings") {
    renderDiagnostics();
  }

  requestAnimationFrame(() => {
    events.emit("layout:resize", {
      page: pageName
    });
  });

  return true;
}

function toggleSidebar() {
  const app = $("app");
  const sidebar = $("sidebar");
  const button = $("menuToggle");

  if (!app || !sidebar) return;

  const open = !app.classList.contains("sidebar-open");

  app.classList.toggle("sidebar-open", open);
  sidebar.classList.toggle("open", open);

  button?.setAttribute("aria-expanded", String(open));
}

function closeSidebar() {
  $("app")?.classList.remove("sidebar-open");
  $("sidebar")?.classList.remove("open");

  $("menuToggle")?.setAttribute(
    "aria-expanded",
    "false"
  );
}

function bindNavigation() {
  document.addEventListener("click", event => {
    const navigation = event.target.closest("[data-page]");
    const shortcut = event.target.closest("[data-go]");
    const closer = event.target.closest("[data-close-dialog]");

    if (navigation) {
      goToPage(navigation.dataset.page);
    }

    if (shortcut) {
      goToPage(shortcut.dataset.go);
    }

    if (closer) {
      closeDialog(closer.dataset.closeDialog);
    }
  });

  $("menuToggle")?.addEventListener(
    "click",
    toggleSidebar
  );

  $("mainContent")?.addEventListener("click", event => {
    if ($("app")?.classList.contains("sidebar-open") &&
        !event.target.closest("#menuToggle")) {

      closeSidebar();
    }
  });
}


/* =========================================================
   09. SETTINGS VALIDATION
========================================================= */

const SETTING_OPTIONS = {
  defaultQuality: ["basic", "advanced", "ultra"],

  cameraResolution: [
    "640x480",
    "1280x720",
    "1920x1080",
    "3840x2160"
  ],

  targetFPS: [15, 24, 30, 60],

  computeDelegate: ["auto", "CPU", "GPU"],

  poseSmoothingLevel: ["low", "medium", "high"],

  themeMode: ["snow-dark", "snow-light", "system"]
};

function validateSettings(input = {}) {
  const result = { ...DEFAULT_SETTINGS };

  Object.entries(DEFAULT_SETTINGS).forEach(
    ([key, defaultValue]) => {

      const value = input?.[key];

      if (value === undefined) return;

      if (SETTING_OPTIONS[key]) {
        const converted = typeof defaultValue === "number"
          ? Number(value)
          : value;

        if (SETTING_OPTIONS[key].includes(converted)) {
          result[key] = converted;
        }

        return;
      }

      if (typeof defaultValue === "boolean") {
        if (typeof value === "boolean") {
          result[key] = value;
        }

        return;
      }

      if (typeof defaultValue === "number") {
        const number = Number(value);

        if (Number.isFinite(number)) {
          result[key] = number;
        }

        return;
      }

      if (typeof defaultValue === "string") {
        if (typeof value === "string") {
          result[key] = value;
        }
      }

    }
  );

  result.autosaveInterval = clamp(
    result.autosaveInterval,
    10,
    300
  );

  result.skeletonThickness = clamp(
    result.skeletonThickness,
    1,
    8
  );

  result.confidenceThreshold = clamp(
    result.confidenceThreshold,
    0.3,
    0.95
  );

  result.trajectoryLength = clamp(
    result.trajectoryLength,
    10,
    300
  );

  ["skeletonColor", "jointColor"].forEach(key => {
    if (!/^#[0-9a-f]{6}$/i.test(result[key])) {
      result[key] = DEFAULT_SETTINGS[key];
    }
  });

  return result;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(APP_INFO.settingsKey);

    state.settings = validateSettings(
      raw ? JSON.parse(raw) : {}
    );

  } catch (error) {

    console.warn("설정 불러오기 실패", error);

    state.settings = { ...DEFAULT_SETTINGS };
  }
}

function persistSettings() {
  try {
    localStorage.setItem(
      APP_INFO.settingsKey,
      JSON.stringify(state.settings)
    );

    return true;

  } catch (error) {

    handleError(error, "환경 설정 저장 실패");

    return false;
  }
}

function applySettings() {
  const settings = state.settings;

  document.documentElement.dataset.theme =
    settings.themeMode;

  document.documentElement.style.setProperty(
    "--skeleton-color",
    settings.skeletonColor
  );

  document.documentElement.style.setProperty(
    "--joint-color",
    settings.jointColor
  );

  setValue("analysisQuality", settings.defaultQuality);

  setValue(
    "confidenceThreshold",
    settings.confidenceThreshold
  );

  setText(
    "confidenceThresholdValue",
    settings.confidenceThreshold.toFixed(2)
  );

  setValue(
    "trajectoryLength",
    settings.trajectoryLength
  );

  startAutosave();

  events.emit("settings:changed", {
    ...settings
  });
}

function fillSettingsForm() {
  Object.entries(state.settings).forEach(
    ([key, value]) => {

      const element = $(key);

      if (!element) return;

      if (element.type === "checkbox") {
        element.checked = Boolean(value);
      } else {
        element.value = value;
      }

    }
  );
}

function readSettingsForm() {
  const values = { ...state.settings };

  Object.entries(DEFAULT_SETTINGS).forEach(
    ([key, defaultValue]) => {

      const element = $(key);

      if (!element) return;

      if (typeof defaultValue === "boolean") {
        values[key] = element.checked;

      } else if (typeof defaultValue === "number") {
        values[key] = Number(element.value);

      } else {
        values[key] = element.value;
      }

    }
  );

  return validateSettings(values);
}

function bindSettings() {
  $("settingsForm")?.addEventListener(
    "submit",
    event => {

      event.preventDefault();

      state.settings = readSettingsForm();

      applySettings();

      if (persistSettings()) {
        toast("환경 설정을 저장했습니다.", "success");
      }

    }
  );

  $("resetSettingsBtn")?.addEventListener(
    "click",
    async () => {

      const approved = await confirmAction(
        "모든 환경 설정을 기본값으로 복원할까요?"
      );

      if (!approved) return;

      state.settings = { ...DEFAULT_SETTINGS };

      fillSettingsForm();
      applySettings();

      if (persistSettings()) {
        toast("기본 설정으로 복원했습니다.", "success");
      }

    }
  );

  $("confidenceThreshold")?.addEventListener(
    "input",
    event => {

      const value = Number(event.target.value);

      state.settings.confidenceThreshold = clamp(
        value,
        0.3,
        0.95
      );

      setText(
        "confidenceThresholdValue",
        state.settings.confidenceThreshold.toFixed(2)
      );

      events.emit("settings:changed", {
        ...state.settings
      });

    }
  );

  $("trajectoryLength")?.addEventListener(
    "input",
    event => {

      state.settings.trajectoryLength = clamp(
        Number(event.target.value),
        10,
        300
      );

      events.emit("settings:changed", {
        ...state.settings
      });

    }
  );
}


/* =========================================================
   10. MODULE MANAGEMENT
========================================================= */

/*
  MODULE INTERFACE

  각 JavaScript 파일은 다음 구조를 사용한다.

  export async function init(context) {
    return {
      // 해당 모듈이 제공하는 공개 기능
    };
  }

  모든 모듈은 동일한 context를 공유한다.

  storage.js는 데이터 저장 및 불러오기를 담당한다.
  camera.js는 영상 재생 및 소스 관리를 담당한다.
  pose.js는 스키 영상 기반 인체 움직임을 추정한다.
*/

const MODULE_SPECS = [
  ["storage", "./storage.js", "데이터베이스"],
  ["athletes", "./athletes.js", "선수 관리"],
  ["camera", "./camera.js", "카메라 및 영상"],
  ["pose", "./pose.js", "AI 관절 추적"],
  ["motion3d", "./motion3d.js", "3D 모션랩"],
  ["ski", "./ski.js", "스키 움직임 분석"],
  ["analytics", "./analytics.js", "스포츠과학 통계"],
  ["training", "./training.js", "훈련 데이터"],
  ["report", "./report.js", "전문 리포트"]
];

function getModule(name) {
  return state.modules.get(name) || null;
}

async function callModule(name, method, ...args) {
  const module = getModule(name);

  if (!module) {
    throw new Error(`${name} 모듈이 준비되지 않았습니다.`);
  }

  if (typeof module[method] !== "function") {
    throw new Error(
      `${name}.${method} 기능이 연결되지 않았습니다.`
    );
  }

  return module[method](...args);
}

async function loadModule(name, path, label) {
  try {
    const imported = await import(path);

    if (typeof imported.init !== "function") {
      throw new Error("init(context) 함수가 없습니다.");
    }

    const api = await imported.init(context);

    if (!api || typeof api !== "object") {
      throw new Error("모듈 API가 반환되지 않았습니다.");
    }

    state.modules.set(name, api);
    state.moduleErrors.delete(name);

    console.info(`[SBL PRO] ${name} 준비 완료`);

    events.emit("module:ready", {
      name,
      label
    });

    return true;

  } catch (error) {

    state.moduleErrors.set(
      name,
      error?.message || String(error)
    );

    console.warn(`[SBL PRO] ${name} 로딩 실패`, error);

    events.emit("module:error", {
      name,
      label,
      error
    });

    return false;
  }
}

async function loadAllModules() {
  for (let index = 0; index < MODULE_SPECS.length; index++) {

    const [name, path, label] = MODULE_SPECS[index];

    showLoading(
      "SBL PRO 초기화",
      `${label} 모듈 준비 중`,
      ((index + 1) / MODULE_SPECS.length) * 85
    );

    await loadModule(name, path, label);
  }
}


/* =========================================================
   11. DATABASE STATE SYNCHRONIZATION
========================================================= */

/*
  storage 모듈 공개 API 계약:

  listAthletes()
  listSessions()
  listReports()
  listTrainingRecords()

  saveSession(session)
  deleteSession(id)

  saveDraft(session)
  loadDraft()
  clearDraft()
*/

let refreshQueue = Promise.resolve();

function refreshDatabase() {
  const run = async () => {

    const storage = getModule("storage");

    if (!storage) return false;

    const methods = [
      ["athletes", "listAthletes"],
      ["sessions", "listSessions"],
      ["reports", "listReports"],
      ["trainingRecords", "listTrainingRecords"]
    ];

    const results = await Promise.allSettled(
      methods.map(async ([key, method]) => {

        const records = await callModule(
          "storage",
          method
        );

        if (!Array.isArray(records)) {
          throw new Error(`${method} 결과가 배열이 아닙니다.`);
        }

        return [key, records];

      })
    );

    let success = true;

    results.forEach(result => {
      if (result.status === "fulfilled") {

        const [key, records] = result.value;
        state[key] = records;

      } else {

        success = false;
        console.error(result.reason);

      }
    });

    if (!state.athletes.some(
      athlete => athlete.id === state.activeAthleteId
    )) {

      state.activeAthleteId = "";
    }

    populateAthleteSelectors();
    populateSessionSelectors();

    renderDashboard();
    renderRecords();

    events.emit("database:updated", {
      athletes: state.athletes,
      sessions: state.sessions,
      reports: state.reports,
      trainingRecords: state.trainingRecords
    });

    return success;
  };

  refreshQueue = refreshQueue.then(run, run);

  return refreshQueue;
}


/* =========================================================
   12. ATHLETE SELECTION
========================================================= */

const ATHLETE_SELECTOR_IDS = [
  "activeAthlete",
  "analysisAthlete",
  "sessionAthlete",
  "trainingAthlete",
  "progressAthlete",
  "reportAthlete",
  "recordAthleteFilter"
];

function getAthlete(id = state.activeAthleteId) {
  return state.athletes.find(
    athlete => athlete.id === id
  ) || null;
}

function getAthleteName(id) {
  if (!id) return "게스트";

  return getAthlete(id)?.name || "미등록 선수";
}

function populateAthleteSelectors() {
  const athletes = [...state.athletes].sort(
    (a, b) => String(a.name || "").localeCompare(
      String(b.name || ""),
      "ko"
    )
  );

  ATHLETE_SELECTOR_IDS.forEach(id => {

    const select = $(id);

    if (!select) return;

    const previousValue = select.value;

    const emptyLabels = {
      recordAthleteFilter: "전체 선수",
      trainingAthlete: "선수 선택",
      progressAthlete: "선수 선택",
      reportAthlete: "현재 분석 대상"
    };

    select.replaceChildren(
      new Option(
        emptyLabels[id] || "게스트 분석",
        ""
      )
    );

    athletes.forEach(athlete => {

      const label = athlete.team
        ? `${athlete.name} · ${athlete.team}`
        : athlete.name;

      select.add(
        new Option(label, athlete.id)
      );

    });

    const validPrevious = athletes.some(
      athlete => athlete.id === previousValue
    );

    if (id === "recordAthleteFilter") {

      select.value = validPrevious
        ? previousValue
        : "";

    } else if (
      id === "activeAthlete" ||
      id === "analysisAthlete"
    ) {

      select.value = state.activeAthleteId;

    } else {

      select.value = validPrevious
        ? previousValue
        : state.activeAthleteId;

    }

  });
}

function selectAthlete(id) {
  if (id && !getAthlete(id)) {
    return false;
  }

  state.activeAthleteId = id || "";

  [
    "activeAthlete",
    "analysisAthlete",
    "sessionAthlete"
  ].forEach(selectorId => {
    setValue(selectorId, state.activeAthleteId);
  });

  /*
    분석 데이터가 이미 존재하면 기존 세션의
    선수 연결은 자동으로 변경하지 않는다.
  */

  if (!hasSessionData()) {
    state.currentSession.athleteId =
      state.activeAthleteId;
  }

  events.emit("athlete:selected", {
    id: state.activeAthleteId,
    athlete: getAthlete()
  });

  return true;
}

function bindAthleteSelection() {
  ["activeAthlete", "analysisAthlete"].forEach(id => {

    $(id)?.addEventListener("change", event => {

      if (!selectAthlete(event.target.value)) {

        setValue(id, state.activeAthleteId);

        toast("선수를 선택할 수 없습니다.", "warning");
      }

    });

  });
}


/* =========================================================
   13. SESSION STATE MANAGEMENT
========================================================= */

function hasSessionData(session = state.currentSession) {
  return Boolean(
    session.frames?.length ||
    session.captures?.length ||
    session.annotations?.length
  );
}

function markSessionDirty() {
  const session = state.currentSession;

  session.dirty = true;

  session.revision =
    (Number(session.revision) || 0) + 1;

  session.updatedAt = new Date().toISOString();
}

function updateSession(patch = {}, dirty = true) {
  Object.assign(state.currentSession, patch);

  if (dirty) {
    markSessionDirty();
  }

  events.emit("session:updated", state.currentSession);

  return state.currentSession;
}

function appendFrame(frame) {
  if (!frame || !isNumber(frame.time)) {
    return false;
  }

  if (frame.time < 0) return false;

  state.currentSession.frames.push(frame);

  markSessionDirty();

  events.emit("frame:added", frame);

  return true;
}

async function newSession(options = {}) {
  if (state.saving) {
    toast("저장 작업이 진행 중입니다.", "warning");
    return null;
  }

  if (state.currentSession.dirty && hasSessionData()) {
    const approved = await confirmAction(
      "저장되지 않은 분석이 있습니다. 새 세션을 시작할까요?"
    );

    if (!approved) return null;
  }

  events.emit("session:before-reset", state.currentSession);

  state.currentSession = {
    ...createSession(),

    athleteId: state.activeAthleteId,

    technique: $("analysisTechnique")?.value || "other",
    view: $("cameraView")?.value || "front",
    quality: $("analysisQuality")?.value || "advanced",

    ...options
  };

  events.emit("session:reset", state.currentSession);

  return state.currentSession;
}

function populateSessionSelectors() {
  const ids = [
    "compareSessionA",
    "compareSessionB",
    "reportSession"
  ];

  const sessions = [...state.sessions].sort(
    (a, b) => String(b.date || "").localeCompare(
      String(a.date || "")
    )
  );

  ids.forEach(id => {

    const select = $(id);

    if (!select) return;

    const previous = select.value;

    select.replaceChildren(
      new Option(
        id === "reportSession"
          ? "현재 분석 세션"
          : "기록 선택",
        ""
      )
    );

    sessions.forEach(session => {

      const label = [
        session.date || "",
        getAthleteName(session.athleteId),
        session.title || "제목 없음"
      ].join(" · ");

      select.add(new Option(label, session.id));

    });

    if (sessions.some(item => item.id === previous)) {
      select.value = previous;
    }

  });
}

function openSessionSaveDialog() {
  const session = state.currentSession;

  if (!getModule("storage")) {
    toast(
      "데이터 저장 모듈이 연결되지 않았습니다.",
      "warning"
    );

    return;
  }

  if (!hasSessionData(session)) {
    toast("먼저 영상을 분석하세요.", "warning");
    return;
  }

  const technique =
    TECHNIQUE_NAMES[session.technique] || "동작";

  setValue(
    "sessionTitle",
    session.title || `${localDate()} ${technique} 분석`
  );

  setValue("sessionDate", session.date || localDate());

  setValue(
    "sessionAthlete",
    session.athleteId || state.activeAthleteId
  );

  setValue("sessionMemo", session.memo || "");

  if ($("sessionIncludeVideo")) {

    $("sessionIncludeVideo").checked =
      state.settings.saveOriginalVideo;

    $("sessionIncludeVideo").disabled =
      !session.originalVideo;
  }

  openDialog("sessionDialog");
}


/* =========================================================
   14. SAVE ANALYSIS SESSION
========================================================= */

async function saveCurrentSession() {
  if (state.saving) return false;

  const session = state.currentSession;

  if (!hasSessionData(session)) {
    toast("저장할 분석 데이터가 없습니다.", "warning");
    return false;
  }

  const title = $("sessionTitle")?.value.trim();

  if (!title) {
    toast("분석 제목을 입력하세요.", "warning");
    return false;
  }

  state.saving = true;

  const submit = $("sessionForm")
    ?.querySelector('button[type="submit"]');

  if (submit) submit.disabled = true;

  try {
    const athleteId = $("sessionAthlete")?.value || "";

    if (athleteId && !getAthlete(athleteId)) {
      throw new Error("등록되지 않은 선수입니다.");
    }

    const includeVideo =
      Boolean($("sessionIncludeVideo")?.checked);

    const revision = session.revision;

    const payload = {
      ...session,

      title,

      athleteId,

      date: $("sessionDate")?.value || localDate(),

      memo: $("sessionMemo")?.value || "",

      updatedAt: new Date().toISOString(),

      originalVideo: includeVideo
        ? session.originalVideo
        : null,

      frames: session.frames.slice(),
      captures: session.captures.slice(),
      annotations: session.annotations.slice(),

      status: session.status === "running"
        ? "partial"
        : "saved",

      dirty: false
    };

    /*
      실제 저장 완료 전에는 성공 알림을 표시하지 않는다.
    */

    await callModule(
      "storage",
      "saveSession",
      payload
    );

    if (state.currentSession === session) {

      session.title = payload.title;
      session.athleteId = payload.athleteId;
      session.date = payload.date;
      session.memo = payload.memo;

      if (session.revision === revision) {
        session.dirty = false;
      }
    }

    if (!session.dirty) {
      try {
        await callModule("storage", "clearDraft");
      } catch (error) {
        console.warn("임시 기록 정리 실패", error);
      }
    }

    closeDialog("sessionDialog");

    await refreshDatabase();

    events.emit("session:saved", payload);

    toast("분석 기록을 저장했습니다.", "success");

    return true;

  } catch (error) {

    handleError(error, "분석 기록 저장 실패");

    return false;

  } finally {

    state.saving = false;

    if (submit) submit.disabled = false;
  }
}

function bindSessionControls() {
  $("quickSaveBtn")?.addEventListener(
    "click",
    openSessionSaveDialog
  );

  $("sessionForm")?.addEventListener(
    "submit",
    async event => {

      event.preventDefault();

      await saveCurrentSession();
    }
  );

  $("analysisTechnique")?.addEventListener(
    "change",
    event => {

      if (hasSessionData()) {
        toast(
          "새 주법 설정은 다음 분석 세션부터 적용됩니다.",
          "info"
        );

        return;
      }

      updateSession({
        technique: event.target.value
      }, false);

    }
  );

  $("cameraView")?.addEventListener(
    "change",
    event => {

      if (!hasSessionData()) {
        updateSession({
          view: event.target.value
        }, false);
      }

    }
  );

  $("analysisQuality")?.addEventListener(
    "change",
    event => {

      events.emit(
        "analysis:quality-changed",
        event.target.value
      );

      if (!hasSessionData()) {
        updateSession({
          quality: event.target.value
        }, false);
      }

    }
  );
}


/* =========================================================
   15. AUTOSAVE ENGINE
========================================================= */

let autosaveInProgress = false;

async function autosave(options = {}) {
  const {
    silent = true,
    force = false
  } = options;

  if (!state.settings.enableAutosave && !force) {
    return false;
  }

  if (autosaveInProgress || state.saving) {
    return false;
  }

  const session = state.currentSession;
  const storage = getModule("storage");

  if (!storage?.saveDraft) return false;

  if (!hasSessionData(session)) return false;

  if (!session.dirty && !force) return false;

  autosaveInProgress = true;

  try {

    const snapshot = {
      ...session,

      frames: session.frames.slice(),
      captures: session.captures.slice(),
      annotations: session.annotations.slice(),

      originalVideo: state.settings.saveOriginalVideo
        ? session.originalVideo
        : null,

      updatedAt: new Date().toISOString()
    };

    await storage.saveDraft(snapshot);

    state.lastAutosave = new Date().toISOString();

    setText(
      "lastAutosave",
      new Date().toLocaleTimeString("ko-KR")
    );

    events.emit("autosave:completed", {
      time: state.lastAutosave,
      sessionId: session.id
    });

    /*
      임시저장은 정식 분석 저장과 구분한다.
      따라서 dirty 상태는 유지한다.
    */

    if (!silent) {
      toast("임시 분석 기록을 저장했습니다.", "success");
    }

    return true;

  } catch (error) {

    console.error("자동저장 실패", error);

    if (!silent) {
      handleError(error, "자동저장 실패");
    }

    return false;

  } finally {

    autosaveInProgress = false;
  }
}

function startAutosave() {
  if (state.autosaveTimer) {
    clearInterval(state.autosaveTimer);
    state.autosaveTimer = null;
  }

  if (!state.settings.enableAutosave) return;

  const interval = clamp(
    state.settings.autosaveInterval,
    10,
    300
  ) * 1000;

  state.autosaveTimer = setInterval(
    () => autosave(),
    interval
  );
}

async function recoverSession() {
  const storage = getModule("storage");

  if (!storage?.loadDraft) {
    toast("복구 모듈이 연결되지 않았습니다.", "warning");
    return false;
  }

  try {
    const draft = await storage.loadDraft();

    if (!draft || !hasSessionData(draft)) {
      toast("복구 가능한 분석이 없습니다.", "info");
      return false;
    }

    const approved = await confirmAction(
      "마지막 임시저장 분석을 복구할까요? 현재 분석을 대체합니다.",
      "분석 복구"
    );

    if (!approved) return false;

    state.currentSession = {
      ...createSession(),
      ...draft,
      dirty: true
    };

    selectAthlete(
      getAthlete(draft.athleteId)
        ? draft.athleteId
        : ""
    );

    events.emit(
      "session:loaded",
      state.currentSession
    );

    goToPage("camera");

    toast("임시 분석을 복구했습니다.", "success");

    return true;

  } catch (error) {

    handleError(error, "분석 복구 실패");

    return false;
  }
}

function bindAutosave() {
  $("forceAutosaveBtn")?.addEventListener(
    "click",
    async () => {

      const saved = await autosave({
        silent: false,
        force: true
      });

      if (!saved) {
        toast(
          "임시저장 가능한 데이터 또는 저장소를 확인하세요.",
          "warning"
        );
      }

    }
  );

  $("recoverSessionBtn")?.addEventListener(
    "click",
    recoverSession
  );

  document.addEventListener(
    "visibilitychange",
    () => {

      if (document.visibilityState === "hidden") {
        autosave();
      }

    }
  );

  window.addEventListener(
    "beforeunload",
    event => {

      if (state.currentSession.dirty && hasSessionData()) {
        event.preventDefault();
        event.returnValue = "";
      }

    }
  );
}


/* =========================================================
   16. DASHBOARD
========================================================= */

function renderDashboard() {
  setText("statAthletes", state.athletes.length);
  setText("statSessions", state.sessions.length);
  setText("statReports", state.reports.length);

  const totalFrames = state.sessions.reduce(
    (total, session) =>
      total + (session.frames?.length || 0),
    0
  );

  setText(
    "statFrames",
    totalFrames.toLocaleString("ko-KR")
  );

  const recent = $("recentSessions");

  if (!recent) return;

  recent.replaceChildren();

  const sessions = [...state.sessions]
    .sort((a, b) =>
      String(b.updatedAt || b.date || "").localeCompare(
        String(a.updatedAt || a.date || "")
      )
    )
    .slice(0, 5);

  if (!sessions.length) {
    recent.classList.add("empty-state");
    recent.textContent = "아직 저장된 분석이 없습니다.";

  } else {

    recent.classList.remove("empty-state");

    sessions.forEach(session => {

      const item = createElement("div", "session-item");

      const content = createElement("div");

      const title = createElement(
        "strong",
        "",
        session.title || "제목 없는 분석"
      );

      const description = createElement(
        "p",
        "muted",
        [
          formatDate(session.date),
          getAthleteName(session.athleteId),
          TECHNIQUE_NAMES[session.technique] || "기타"
        ].join(" · ")
      );

      description.style.margin = "4px 0 0";

      content.append(title, description);

      const button = createElement(
        "button",
        "btn btn-secondary",
        "기록 보기"
      );

      button.type = "button";

      button.addEventListener("click", () => {
        loadSession(session.id);
      });

      item.append(content, button);

      recent.append(item);

    });

  }

  events.emit("dashboard:render", {
    athletes: state.athletes,
    sessions: state.sessions,
    reports: state.reports
  });
}


/* =========================================================
   17. ANALYSIS RECORDS
========================================================= */

function getFilteredSessions() {
  const query = (
    $("recordSearch")?.value || ""
  ).trim().toLowerCase();

  const athlete = $("recordAthleteFilter")?.value || "";

  const technique =
    $("recordTechniqueFilter")?.value || "";

  const sort = $("recordSort")?.value || "newest";

  return [...state.sessions]

    .filter(session => {

      const searchable = [
        session.title,
        session.memo,
        session.date,
        getAthleteName(session.athleteId),
        TECHNIQUE_NAMES[session.technique]
      ].join(" ").toLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (!athlete || session.athleteId === athlete) &&
        (!technique || session.technique === technique)
      );

    })

    .sort((a, b) => {

      const result =
        String(b.date || "").localeCompare(
          String(a.date || "")
        );

      return sort === "oldest"
        ? -result
        : result;

    });
}

function renderRecords() {
  const body = $("recordTableBody");

  if (!body) return;

  const sessions = getFilteredSessions();

  body.replaceChildren();

  if (!sessions.length) {

    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 7;
    cell.textContent = "조건에 맞는 분석 기록이 없습니다.";

    row.append(cell);
    body.append(row);

    return;
  }

  sessions.forEach(session => {

    const row = document.createElement("tr");

    const validFrames = (session.frames || []).filter(
      frame => frame.valid === true
    ).length;

    const values = [
      formatDate(session.date),

      getAthleteName(session.athleteId),

      session.title || "제목 없음",

      TECHNIQUE_NAMES[session.technique] || "기타",

      isNumber(session.duration)
        ? `${session.duration.toFixed(2)}초`
        : "--",

      validFrames.toLocaleString("ko-KR")
    ];

    values.forEach(value => {

      const cell = document.createElement("td");

      cell.textContent = value;

      row.append(cell);

    });

    const actions = document.createElement("td");

    const openButton = createElement(
      "button",
      "btn btn-secondary",
      "열기"
    );

    const reportButton = createElement(
      "button",
      "btn btn-ghost",
      "리포트"
    );

    const deleteButton = createElement(
      "button",
      "btn btn-danger",
      "삭제"
    );

    openButton.addEventListener("click", () => {
      loadSession(session.id);
    });

    reportButton.addEventListener("click", () => {

      goToPage("report");

      setValue("reportSession", session.id);

      events.emit("report:requested", {
        sessionId: session.id
      });

    });

    deleteButton.addEventListener("click", () => {
      deleteSession(session.id);
    });

    actions.append(
      openButton,
      reportButton,
      deleteButton
    );

    row.append(actions);

    body.append(row);

  });
}

async function loadSession(id) {
  const session = state.sessions.find(
    item => item.id === id
  );

  if (!session) {
    toast("분석 기록을 찾을 수 없습니다.", "warning");
    return false;
  }

  if (state.saving) return false;

  if (state.currentSession.dirty && hasSessionData()) {

    const approved = await confirmAction(
      "현재 분석에 저장되지 않은 변경사항이 있습니다. 다른 기록을 열까요?"
    );

    if (!approved) return false;
  }

  try {

    /*
      저장된 세션을 직접 수정하지 않도록 복제한다.
    */

    const copy = typeof structuredClone === "function"
      ? structuredClone(session)
      : {
          ...session,
          frames: (session.frames || []).map(
            frame => JSON.parse(JSON.stringify(frame))
          ),
          captures: (session.captures || []).map(
            capture => ({ ...capture })
          )
        };

    events.emit(
      "session:before-reset",
      state.currentSession
    );

    state.currentSession = {
      ...createSession(),
      ...copy,
      dirty: false
    };

    selectAthlete(
      getAthlete(session.athleteId)
        ? session.athleteId
        : ""
    );

    setValue("analysisTechnique", session.technique);
    setValue("analysisQuality", session.quality);
    setValue("cameraView", session.view);

    goToPage("camera");

    events.emit(
      "session:loaded",
      state.currentSession
    );

    toast("분석 기록을 불러왔습니다.", "success");

    return true;

  } catch (error) {

    handleError(error, "분석 기록 불러오기 실패");

    return false;
  }
}

async function deleteSession(id) {
  const session = state.sessions.find(
    item => item.id === id
  );

  if (!session) return false;

  const approved = await confirmAction(
    `"${session.title || "분석 기록"}"을 삭제할까요?\n이 작업은 되돌릴 수 없습니다.`,
    "분석 기록 삭제"
  );

  if (!approved) return false;

  try {

    await callModule(
      "storage",
      "deleteSession",
      id
    );

    await refreshDatabase();

    events.emit("session:deleted", { id });

    toast("분석 기록을 삭제했습니다.", "success");

    return true;

  } catch (error) {

    handleError(error, "분석 기록 삭제 실패");

    return false;
  }
}

function bindRecordFilters() {
  [
    "recordAthleteFilter",
    "recordTechniqueFilter",
    "recordSort"
  ].forEach(id => {

    $(id)?.addEventListener(
      "change",
      renderRecords
    );

  });

  $("recordSearch")?.addEventListener(
    "input",
    renderRecords
  );
}


/* =========================================================
   18. SYSTEM DIAGNOSTICS
========================================================= */

function checkWebGL() {
  try {

    const canvas = document.createElement("canvas");

    const gl = canvas.getContext("webgl2") ||
      canvas.getContext("webgl");

    const supported = Boolean(gl);

    gl?.getExtension("WEBGL_lose_context")?.loseContext();

    return supported;

  } catch {

    return false;
  }
}

function getDeviceDiagnostics() {
  const touch = navigator.maxTouchPoints > 0;

  return {
    secureContext: window.isSecureContext,

    camera: Boolean(
      navigator.mediaDevices?.getUserMedia
    ),

    indexedDB: Boolean(window.indexedDB),

    webGL: checkWebGL(),

    webGPU: Boolean(navigator.gpu),

    canvas: Boolean(window.HTMLCanvasElement),

    videoFrameCallback: Boolean(
      HTMLVideoElement.prototype.requestVideoFrameCallback
    ),

    storageEstimate: Boolean(
      navigator.storage?.estimate
    ),

    touch,

    online: navigator.onLine,

    logicalProcessors:
      navigator.hardwareConcurrency || null,

    memory:
      navigator.deviceMemory || null,

    resolution: `${screen.width} × ${screen.height}`,

    pixelRatio: window.devicePixelRatio || 1,

    userAgent: navigator.userAgent,

    loadedModules: state.modules.size,

    expectedModules: MODULE_SPECS.length
  };
}

function renderDiagnostics() {
  const container = $("deviceDiagnostics");

  if (!container) return;

  const info = getDeviceDiagnostics();

  container.replaceChildren();

  const rows = [
    ["보안 연결", info.secureContext, true],
    ["카메라 API", info.camera, true],
    ["IndexedDB", info.indexedDB, true],
    ["WebGL", info.webGL, true],
    ["WebGPU", info.webGPU, true],
    ["영상 프레임 콜백", info.videoFrameCallback, true],
    ["저장소 용량 조회", info.storageEstimate, true],
    ["터치 화면", info.touch, true],
    ["네트워크 연결", info.online, true],

    [
      "논리 프로세서",
      info.logicalProcessors || "정보 없음"
    ],

    [
      "장치 메모리",
      info.memory ? `${info.memory} GB` : "정보 없음"
    ],

    ["화면 해상도", info.resolution],

    [
      "로드된 모듈",
      `${info.loadedModules}/${info.expectedModules}`
    ]
  ];

  rows.forEach(([label, value, boolean]) => {

    const row = createElement("div", "diagnostic-row");

    const title = createElement("span", "", label);

    const status = createElement(
      "strong",
      boolean
        ? value
          ? "text-success"
          : "text-warning"
        : "",
      boolean
        ? value
          ? "지원"
          : "미지원 또는 비활성"
        : String(value)
    );

    row.append(title, status);

    container.append(row);

  });

  MODULE_SPECS.forEach(([name, , label]) => {

    const loaded = state.modules.has(name);

    const row = createElement("div", "diagnostic-row");

    const title = createElement(
      "span",
      "",
      `${label} 모듈`
    );

    const value = createElement(
      "strong",
      loaded ? "text-success" : "text-warning",
      loaded ? "준비 완료" : "미연결"
    );

    if (!loaded && state.moduleErrors.has(name)) {
      value.title = state.moduleErrors.get(name);
    }

    row.append(title, value);

    container.append(row);

  });

  if (!info.secureContext) {

    container.append(
      createElement(
        "p",
        "muted",
        "실시간 카메라는 HTTPS 또는 localhost 환경에서 실행해야 합니다."
      )
    );

  }

  container.append(
    createElement(
      "p",
      "muted",
      "API 지원 여부는 실제 카메라 권한, AI 모델 실행 성공 또는 측정 정확도를 보장하지 않습니다."
    )
  );
}


/* =========================================================
   19. DATE AND NETWORK
========================================================= */

function updateClock() {
  const now = new Date();

  setText(
    "currentDate",
    new Intl.DateTimeFormat("ko-KR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "short"
    }).format(now)
  );
}

function updateNetworkStatus() {
  if (!navigator.onLine) {

    setSystemStatus(
      "오프라인 · 일부 기능 제한",
      "offline"
    );

  } else if (state.modules.size !== MODULE_SPECS.length) {

    setSystemStatus(
      `모듈 ${state.modules.size}/${MODULE_SPECS.length} 준비`,
      "warning"
    );

  } else {

    setSystemStatus("시스템 준비 완료", "ready");
  }
}

function bindNetwork() {
  window.addEventListener("online", () => {

    updateNetworkStatus();

    events.emit("network:changed", {
      online: true
    });

  });

  window.addEventListener("offline", () => {

    updateNetworkStatus();

    toast(
      "오프라인 상태입니다. 외부 AI 모델 로딩이 제한될 수 있습니다.",
      "warning"
    );

    events.emit("network:changed", {
      online: false
    });

  });
}


/* =========================================================
   20. KEYBOARD SHORTCUTS
========================================================= */

function isEditing(target) {
  return Boolean(
    target?.closest?.(
      "input, textarea, select, [contenteditable='true']"
    )
  );
}

function bindKeyboardShortcuts() {
  document.addEventListener("keydown", event => {

    const modifier = event.ctrlKey || event.metaKey;

    if (modifier && event.key.toLowerCase() === "s") {

      event.preventDefault();

      if (!$("sessionDialog")?.open) {
        openSessionSaveDialog();
      }

      return;
    }

    if (event.key === "Escape") {
      closeSidebar();
    }

    if (
      isEditing(event.target) ||
      event.target.closest?.("button") ||
      document.querySelector("dialog[open]")
    ) {
      return;
    }

    if (state.currentPage !== "camera") return;

    switch (event.code) {

      case "Space":
        event.preventDefault();
        $("playPauseBtn")?.click();
        break;

      case "ArrowLeft":
        event.preventDefault();
        $("prevFrameBtn")?.click();
        break;

      case "ArrowRight":
        event.preventDefault();
        $("nextFrameBtn")?.click();
        break;

      case "Home":
        event.preventDefault();
        $("firstFrameBtn")?.click();
        break;

      case "End":
        event.preventDefault();
        $("lastFrameBtn")?.click();
        break;

      case "KeyC":
        if (!modifier && !event.altKey) {
          $("captureFrameBtn")?.click();
        }
        break;

      default:
        break;

    }

  });
}


/* =========================================================
   21. OPTIONAL VOICE GUIDANCE
========================================================= */

function speak(text) {
  if (!state.settings.enableVoiceGuide) return;

  if (
    !("speechSynthesis" in window) ||
    typeof SpeechSynthesisUtterance !== "function"
  ) {
    return;
  }

  try {

    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(String(text));

    utterance.lang = "ko-KR";
    utterance.rate = 0.95;
    utterance.pitch = 1;

    window.speechSynthesis.speak(utterance);

  } catch (error) {

    console.warn("음성 안내를 실행할 수 없습니다.", error);
  }
}


/* =========================================================
   22. MODULE SHARED CONTEXT
========================================================= */

/*
  나머지 모듈들은 이 context를 통해
  공통 상태 및 시스템 기능에 접근한다.

  서로 다른 모듈을 직접 import할 필요가 없다.
*/

const context = Object.freeze({

  info: APP_INFO,

  state,
  events,

  constants: {
    pages: PAGE_NAMES,
    techniques: TECHNIQUE_NAMES,
    sports: SPORT_NAMES,
    defaults: DEFAULT_SETTINGS
  },

  utils: {
    $,
    $$,
    uid,
    clamp,
    isNumber,
    localDate,
    formatDate,
    formatTime,
    formatNumber,
    escapeHTML,
    createElement,
    setText,
    setValue,
    downloadFile
  },

  ui: {
    toast,
    showLoading,
    hideLoading,
    openDialog,
    closeDialog,
    confirmAction,
    setSystemStatus,
    setTrackingStatus,
    handleError,
    speak
  },

  navigation: {
    goToPage,
    closeSidebar
  },

  athletes: {
    get: getAthlete,
    getName: getAthleteName,
    select: selectAthlete,
    populateSelectors: populateAthleteSelectors
  },

  session: {
    get: () => state.currentSession,

    create: newSession,

    update: updateSession,

    appendFrame,

    markDirty: markSessionDirty,

    hasData: hasSessionData,

    load: loadSession,

    save: saveCurrentSession,

    openSaveDialog: openSessionSaveDialog
  },

  database: {
    refresh: refreshDatabase
  },

  settings: {
    get: () => ({ ...state.settings }),

    apply: applySettings,

    save: persistSettings,

    defaults: DEFAULT_SETTINGS
  },

  modules: {
    get: getModule,
    call: callModule
  },

  autosave: {
    save: autosave,
    recover: recoverSession
  },

  dashboard: {
    render: renderDashboard
  }

});


/* =========================================================
   23. GLOBAL ERROR HANDLING
========================================================= */

function bindErrorHandling() {
  window.addEventListener("error", event => {

    console.error(
      "[SBL PRO] 실행 오류",
      event.error || event.message
    );

  });

  window.addEventListener(
    "unhandledrejection",
    event => {

      console.error(
        "[SBL PRO] 비동기 오류",
        event.reason
      );

    }
  );
}


/* =========================================================
   24. APPLICATION INITIALIZATION
========================================================= */

async function initialize() {
  if (state.initializing || state.ready) return;

  state.initializing = true;

  showLoading(
    "SILVER BIATHLON LAB PRO",
    "시스템 초기화 중",
    5
  );

  try {

    bindErrorHandling();

    loadSettings();

    bindNavigation();
    bindSettings();
    bindAthleteSelection();
    bindSessionControls();
    bindRecordFilters();
    bindAutosave();
    bindKeyboardShortcuts();
    bindNetwork();

    $("runDiagnosticsBtn")?.addEventListener(
      "click",
      renderDiagnostics
    );

    setValue("trainingDate", localDate());
    setValue("sessionDate", localDate());

    updateClock();

    fillSettingsForm();
    applySettings();

    await loadAllModules();

    showLoading(
      "SBL PRO 초기화",
      "저장된 선수 및 분석 데이터 확인 중",
      95
    );

    if (getModule("storage")) {
      await refreshDatabase();
    }

    renderDashboard();
    renderDiagnostics();

    state.ready = true;

    state.initializedAt = new Date().toISOString();

    goToPage("dashboard");

    updateNetworkStatus();

    events.emit("app:ready", {
      info: APP_INFO,
      loadedModules: [...state.modules.keys()],
      failedModules: [...state.moduleErrors.keys()]
    });

    hideLoading();

    if (state.moduleErrors.size > 0) {

      toast(
        `기본 화면 준비 완료. ${state.moduleErrors.size}개 모듈이 아직 연결되지 않았습니다.`,
        "warning",
        6000
      );

    } else {

      toast(
        "SILVER BIATHLON LAB PRO 준비 완료",
        "success"
      );

    }

    if (
      state.settings.enableSessionRecovery &&
      getModule("storage")?.loadDraft
    ) {

      try {

        const draft = await callModule(
          "storage",
          "loadDraft"
        );

        if (draft && hasSessionData(draft)) {

          toast(
            "복구 가능한 임시 분석이 있습니다. 데이터 관리에서 복구할 수 있습니다.",
            "info",
            6500
          );

        }

      } catch (error) {

        console.warn("임시저장 확인 실패", error);
      }

    }

  } catch (error) {

    setSystemStatus("초기화 오류", "error");

    handleError(error, "프로그램 초기화 실패");

  } finally {

    state.initializing = false;
    hideLoading();
  }
}


/* =========================================================
   25. RESPONSIVE LAYOUT EVENTS
========================================================= */

let resizeFrame = null;

window.addEventListener("resize", () => {

  if (resizeFrame !== null) {
    cancelAnimationFrame(resizeFrame);
  }

  resizeFrame = requestAnimationFrame(() => {

    resizeFrame = null;

    if (window.innerWidth > 1100) {
      closeSidebar();
    }

    events.emit("layout:resize", {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio || 1
    });

  });

});


/* =========================================================
   26. PUBLIC APPLICATION INTERFACE
========================================================= */

window.SBL = Object.freeze({

  info: APP_INFO,

  goToPage,

  selectAthlete,

  getCurrentSession: () => state.currentSession,

  getSettings: () => ({ ...state.settings }),

  getDiagnostics: getDeviceDiagnostics,

  refreshDatabase,

  getModuleStatus: () => ({

    loaded: [...state.modules.keys()],

    failed: [...state.moduleErrors.entries()]

  })

});


/* =========================================================
   27. START APPLICATION
========================================================= */

if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    initialize,
    { once: true }
  );

} else {

  initialize();

}

export {
  context,
  events,
  state,
  APP_INFO
};


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   CORE APPLICATION ENGINE V1.0.0
========================================================= */