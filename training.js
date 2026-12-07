
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 10 : training.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   TRAINING CONDITION & ATHLETE JOURNAL ENGINE
========================================================= */

const CONFIG = Object.freeze({
  maxImportBytes: 20 * 1024 * 1024,
  maxHeartRateSamples: 100000,
  maxMemoLength: 5000,
  maxChartPoints: 1500,
  maxHistoryRecords: 100
});

const MOODS = Object.freeze({
  happy: "기쁨",
  confident: "자신감",
  calm: "편안함",
  normal: "평소와 비슷함",
  nervous: "긴장",
  disappointed: "아쉬움",
  frustrated: "답답함",
  tired: "피곤함",
  other: "기타"
});

const TRAINING_TYPES = Object.freeze({
  technique: "스키 기술 훈련",
  endurance: "지구력 훈련",
  interval: "인터벌 훈련",
  strength: "근력 훈련",
  recovery: "회복 활동",
  competition: "대회",
  rest: "휴식",
  other: "기타"
});

const COLORS = Object.freeze({
  heartRate: "#FB7185",
  sleep: "#38BDF8",
  fatigue: "#F59E0B",
  focus: "#34D399",
  rpe: "#A78BFA",
  duration: "#0EA5E9"
});


/* =========================================================
   01. MATHEMATICAL UTILITIES
========================================================= */

function finite(value) {
  return typeof value === "number" &&
    Number.isFinite(value);
}

function optionalNumber(value) {
  if (
    value === "" ||
    value === null ||
    value === undefined
  ) return null;

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : null;
}

function mean(values) {
  const data = values.filter(finite);

  if (!data.length) return null;

  return data.reduce(
    (total, value) => total + value,
    0
  ) / data.length;
}

function summarize(values) {
  const data = values.filter(finite);

  if (!data.length) {
    return {
      count: 0,
      min: null,
      max: null,
      mean: null,
      sd: null
    };
  }

  let min = Infinity;
  let max = -Infinity;

  data.forEach(value => {
    min = Math.min(min, value);
    max = Math.max(max, value);
  });

  const average = mean(data);

  return {
    count: data.length,

    min,
    max,

    mean: average,

    sd: data.length >= 2
      ? Math.sqrt(
          data.reduce(
            (total, value) =>
              total + (value - average) ** 2,
            0
          ) / (data.length - 1)
        )
      : null
  };
}

function cleanText(value, limit = 5000) {
  return String(value ?? "")
    .trim()
    .slice(0, limit);
}


/* =========================================================
   02. CSV PARSER

   쉼표, 세미콜론, 탭 구분 형식 및
   큰따옴표가 포함된 CSV를 처리한다.
========================================================= */

export function parseCSV(text, delimiter = ",") {

  const rows = [];

  let row = [];
  let cell = "";
  let quoted = false;

  text = String(text).replace(/^\uFEFF/, "");

  for (let i = 0; i < text.length; i++) {

    const character = text[i];

    if (character === '"') {

      if (quoted && text[i + 1] === '"') {

        cell += '"';
        i++;

      } else if (quoted || cell === "") {

        quoted = !quoted;

      } else {

        cell += character;
      }

      continue;
    }

    if (!quoted && character === delimiter) {

      row.push(cell.trim());
      cell = "";

      continue;
    }

    if (
      !quoted &&
      (character === "\n" || character === "\r")
    ) {

      if (
        character === "\r" &&
        text[i + 1] === "\n"
      ) i++;

      row.push(cell.trim());

      if (row.some(value => value !== "")) {
        rows.push(row);
      }

      row = [];
      cell = "";

      continue;
    }

    cell += character;
  }

  if (quoted) {
    throw new Error("CSV 따옴표 형식이 올바르지 않습니다.");
  }

  if (cell !== "" || row.length) {

    row.push(cell.trim());

    if (row.some(value => value !== "")) {
      rows.push(row);
    }
  }

  return rows;
}


/* =========================================================
   03. HEADER RECOGNITION
========================================================= */

function normalizeHeader(value) {

  return String(value ?? "")

    .normalize("NFKC")

    .toLowerCase()

    .replace(/[\s_()[\]./-]+/g, "");

}

function isHeartRateHeader(value) {

  const name = normalizeHeader(value);

  return [
    "hr",
    "hrbpm",
    "heartrate",
    "heartratebpm",
    "bpm",
    "심박수",
    "심박수bpm"
  ].includes(name);
}

function isTimeHeader(value) {

  const name = normalizeHeader(value);

  return [
    "time",
    "times",
    "timesec",
    "timeseconds",
    "timems",
    "timestamp",
    "elapsed",
    "elapsedtime",
    "elapsedtimes",
    "elapsedseconds",
    "elapsedtimems",
    "duration",
    "seconds",
    "시간",
    "시간초",
    "경과시간",
    "경과시간초",
    "측정시간"
  ].includes(name);
}

function findCSVHeader(rows) {

  for (
    let i = 0;
    i < Math.min(rows.length, 200);
    i++
  ) {

    const hr = rows[i].findIndex(isHeartRateHeader);

    const time = rows[i].findIndex(isTimeHeader);

    if (hr >= 0 && time >= 0) {

      return {
        row: i,
        hr,
        time,
        timeHeader: rows[i][time]
      };
    }
  }

  return null;
}


/* =========================================================
   04. TIME PARSING
========================================================= */

function parseTime(value, header = "") {

  const text = String(value ?? "").trim();

  if (!text) return null;

  /* 숫자 시간: 기본 단위 초 */

  if (/^\d+(?:[.,]\d+)?$/.test(text)) {

    const number = Number(text.replace(",", "."));

    const milliseconds =
      normalizeHeader(header).endsWith("ms");

    return milliseconds
      ? number / 1000
      : number;
  }

  /* HH:MM:SS 또는 MM:SS */

  if (/^\d+(?::\d{1,2}){1,2}(?:[.,]\d+)?$/.test(text)) {

    const parts = text
      .replace(",", ".")
      .split(":")
      .map(Number);

    if (
      parts.slice(1).some(
        part => part < 0 || part >= 60
      )
    ) return null;

    return parts.reduce(
      (total, part) => total * 60 + part,
      0
    );
  }

  /* 날짜가 포함된 타임스탬프 */

  if (/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text)) {

    const timestamp = Date.parse(text);

    return Number.isFinite(timestamp)
      ? timestamp / 1000
      : null;
  }

  return null;
}

function parseHeartRate(value) {

  const text = String(value ?? "")
    .trim()
    .replace(",", ".");

  if (!text) return null;

  const number = Number(text);

  /*
    파일 형식 검증용 범위이다.
    개인의 건강 상태를 판단하는 기준은 아니다.
  */

  return finite(number) &&
    number > 0 &&
    number <= 300
      ? number
      : null;
}


/* =========================================================
   05. HEART RATE SERIES NORMALIZATION
========================================================= */

function normalizeSamples(samples) {

  const valid = samples

    .filter(point =>
      finite(point.time) &&
      finite(point.hr) &&
      point.hr > 0 &&
      point.hr <= 300
    )

    .sort((a, b) => a.time - b.time);

  if (!valid.length) return [];

  const start = valid[0].time;

  const output = [];

  valid.forEach(point => {

    const time = point.time - start;

    const previous = output[output.length - 1];

    if (previous && time === previous.time) {
      return;
    }

    output.push({
      time,
      hr: point.hr
    });
  });

  if (output.length > CONFIG.maxHeartRateSamples) {

    throw new Error(
      "심박수 데이터가 너무 많습니다. 파일을 나누어 불러오세요."
    );
  }

  return output;
}


/* =========================================================
   06. CSV HEART RATE IMPORT
========================================================= */

export function parseHeartRateCSV(text) {

  for (const delimiter of [",", ";", "\t"]) {

    const rows = parseCSV(text, delimiter);

    const header = findCSVHeader(rows);

    if (!header) continue;

    const points = [];

    let skipped = 0;
    let previousTime = null;

    for (
      let i = header.row + 1;
      i < rows.length;
      i++
    ) {

      const row = rows[i];

      const time = parseTime(
        row[header.time],
        header.timeHeader
      );

      const hr = parseHeartRate(
        row[header.hr]
      );

      if (!finite(time) || !finite(hr)) {

        skipped++;

        continue;
      }

      if (
        previousTime !== null &&
        time < previousTime
      ) {

        throw new Error(
          "시간이 역순으로 변경되는 데이터가 있습니다. 날짜가 포함된 시간 열을 사용하세요."
        );
      }

      previousTime = time;

      points.push({
        time,
        hr
      });
    }

    const samples = normalizeSamples(points);

    if (!samples.length) {

      throw new Error(
        "유효한 심박수와 시간 데이터가 없습니다."
      );
    }

    return {
      format: "CSV",

      samples,

      skippedRows: skipped,

      timeReference: "first-valid-heart-rate-sample"
    };
  }

  throw new Error(
    "Time 및 Heart rate 열을 찾지 못했습니다."
  );
}


/* =========================================================
   07. GPX HEART RATE IMPORT

   GPX의 시간 및 심박수 확장 데이터만 사용한다.
   위도·경도 등 위치 정보는 저장하지 않는다.
========================================================= */

export function parseHeartRateGPX(text) {

  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {

    throw new Error(
      "지원하지 않는 XML 문서 형식입니다."
    );
  }

  const parser = new DOMParser();

  const document = parser.parseFromString(
    text,
    "application/xml"
  );

  if (document.querySelector("parsererror")) {

    throw new Error("GPX 파일 형식이 올바르지 않습니다.");
  }

  const points = Array.from(
    document.getElementsByTagNameNS("*", "trkpt")
  );

  const samples = [];

  let skipped = 0;

  points.forEach(point => {

    const timeNode =
      point.getElementsByTagNameNS("*", "time")[0];

    const hrNode =
      point.getElementsByTagNameNS("*", "hr")[0];

    const timestamp = Date.parse(
      timeNode?.textContent || ""
    );

    const hr = parseHeartRate(
      hrNode?.textContent
    );

    if (!Number.isFinite(timestamp) || !finite(hr)) {

      skipped++;

      return;
    }

    samples.push({
      time: timestamp / 1000,
      hr
    });
  });

  const normalized = normalizeSamples(samples);

  if (!normalized.length) {

    throw new Error(
      "이 GPX 파일에는 사용할 수 있는 심박수 정보가 없습니다."
    );
  }

  return {
    format: "GPX",

    samples: normalized,

    skippedRows: skipped,

    timeReference: "first-valid-heart-rate-sample"
  };
}


/* =========================================================
   08. HEART RATE STATISTICS
========================================================= */

export function calculateHeartRate(samples = []) {

  const valid = samples.filter(point =>

    finite(point.time) &&

    finite(point.hr) &&

    point.hr > 0 &&

    point.hr <= 300

  );

  const statistics = summarize(
    valid.map(point => point.hr)
  );

  let start = Infinity;
  let end = -Infinity;

  valid.forEach(point => {

    start = Math.min(start, point.time);
    end = Math.max(end, point.time);

  });

  return {

    ...statistics,

    duration: valid.length
      ? end - start
      : null,

    method: "sample-statistics",

    unit: "bpm"

  };
}


/* =========================================================
   09. MODULE INITIALIZATION
========================================================= */

export async function init(context) {

  const {
    state,
    events,
    utils,
    ui,
    session,
    database,
    modules
  } = context;

  const {
    $,
    uid,
    localDate,
    formatDate,
    formatTime,
    setText,
    setValue,
    createElement,
    downloadFile
  } = utils;

  const page = $("page-training");

  if (!page) {
    throw new Error("훈련 기록 화면을 찾을 수 없습니다.");
  }

  let editingId = null;

  let heartRate = [];

  let importMetadata = null;

  let importGeneration = 0;

  let importing = false;

  let saving = false;

  let renderRequest = null;


  /* =======================================================
     10. FORM ACCESS & COMPATIBILITY
  ======================================================= */

  function element(id) {

    const target = $(id);

    return target && page.contains(target)
      ? target
      : null;
  }

  function getValue(id) {
    return element(id)?.value ?? "";
  }

  function putValue(id, value) {

    const target = element(id);

    if (target) {
      target.value = value ?? "";
    }
  }

  function ensureField(form, id, label, type, options = {}) {

    const existing = element(id);

    if (existing) return existing;

    const wrapper = createElement("div", "field");

    const labelElement = createElement(
      "label",
      "",
      label
    );

    labelElement.htmlFor = id;

    let field;

    if (type === "select") {

      field = document.createElement("select");

      Object.entries(options.values || {})
        .forEach(([value, text]) => {

          field.add(new Option(text, value));

        });

    } else if (type === "textarea") {

      field = document.createElement("textarea");

      field.maxLength = CONFIG.maxMemoLength;

    } else {

      field = document.createElement("input");

      field.type = type;

      if (options.min !== undefined) {
        field.min = options.min;
      }

      if (options.max !== undefined) {
        field.max = options.max;
      }

      if (options.step !== undefined) {
        field.step = options.step;
      }

      if (options.accept) {
        field.accept = options.accept;
      }
    }

    field.id = id;

    field.name = id;

    if (options.required) {
      field.required = true;
    }

    wrapper.append(labelElement, field);

    form.append(wrapper);

    return field;
  }

  function makeButton(id, label, callback, type = "secondary") {

    const button = createElement(
      "button",
      `btn btn-${type}`,
      label
    );

    button.id = id;
    button.type = "button";

    if (callback) {
      button.addEventListener("click", callback);
    }

    return button;
  }

  function ensureContainer(id, className = "") {

    const existing = element(id);

    if (existing) return existing;

    const container = createElement("div", className);

    container.id = id;

    page.append(container);

    return container;
  }


  /* =======================================================
     11. TRAINING FORM
  ======================================================= */

  function ensureTrainingForm() {

    let form = element("trainingForm");

    if (!form) {

      form = document.createElement("form");

      form.id = "trainingForm";

      form.className = "panel";

      form.append(
        createElement("h3", "", "훈련 및 컨디션 기록")
      );

      page.append(form);
    }

    ensureField(
      form,
      "trainingAthlete",
      "선수",
      "select",
      {
        values: {
          "": "선수 선택"
        },
        required: true
      }
    );

    ensureField(
      form,
      "trainingDate",
      "훈련 날짜",
      "date",
      {
        required: true
      }
    );

    ensureField(
      form,
      "trainingType",
      "훈련 종류",
      "select",
      {
        values: TRAINING_TYPES
      }
    );

    ensureField(
      form,
      "trainingDuration",
      "훈련 시간 (분)",
      "number",
      {
        min: 0,
        max: 1440,
        step: 1
      }
    );

    ensureField(
      form,
      "trainingLocation",
      "훈련 장소 (선택)",
      "text"
    );

    ensureField(
      form,
      "trainingMood",
      "감정 상태",
      "select",
      {
        values: {
          "": "기록하지 않음",
          ...MOODS
        }
      }
    );

    ensureField(
      form,
      "sleepHours",
      "수면 시간 (시간)",
      "number",
      {
        min: 0,
        max: 24,
        step: 0.1
      }
    );

    ensureField(
      form,
      "fatigue",
      "피로도 (0~10)",
      "number",
      {
        min: 0,
        max: 10,
        step: 1
      }
    );

    ensureField(
      form,
      "focus",
      "집중도 (0~10)",
      "number",
      {
        min: 0,
        max: 10,
        step: 1
      }
    );

    ensureField(
      form,
      "rpe",
      "운동 자각 강도 RPE (0~10)",
      "number",
      {
        min: 0,
        max: 10,
        step: 1
      }
    );

    ensureField(
      form,
      "trainingMemo",
      "선수 훈련 메모",
      "textarea"
    );

    ensureField(
      form,
      "coachMemo",
      "지도자 피드백",
      "textarea"
    );

    ensureField(
      form,
      "trainingSession",
      "연결할 자세분석 기록",
      "select",
      {
        values: {
          "": "연결하지 않음"
        }
      }
    );

    ensureField(
      form,
      "trainingHeartRateInput",
      "심박수 파일 (CSV / GPX)",
      "file",
      {
        accept: ".csv,.gpx,text/csv,application/gpx+xml"
      }
    );

    if (!element("trainingImportStatus")) {

      const status = createElement(
        "div",
        "muted",
        "불러온 심박수 파일이 없습니다."
      );

      status.id = "trainingImportStatus";

      form.append(status);
    }

    const toolbar = createElement("div", "toolbar");

    if (!element("clearHeartRateBtn")) {

      toolbar.append(
        makeButton(
          "clearHeartRateBtn",
          "심박수 파일 초기화",
          clearHeartRate
        )
      );
    }

    if (!form.querySelector('button[type="submit"]')) {

      const button = makeButton(
        "saveTrainingBtn",
        "훈련 기록 저장",
        null,
        "primary"
      );

      button.type = "submit";

      toolbar.append(button);
    }

    if (!element("newTrainingRecordBtn")) {

      toolbar.append(
        makeButton(
          "newTrainingRecordBtn",
          "새 기록",
          () => resetForm(true)
        )
      );
    }

    if (toolbar.children.length) {
      form.append(toolbar);
    }

    return form;
  }


  /* =======================================================
     12. TRAINING RECORD STRUCTURE
  ======================================================= */

  function createRecord() {

    return {

      id: uid(),

      athleteId: "",

      sessionId: null,

      date: localDate(),

      type: "other",

      duration: null,

      location: "",

      mood: "",

      sleepHours: null,

      fatigue: null,

      focus: null,

      rpe: null,

      memo: "",

      coachMemo: "",

      heartRate: [],

      heartRateStats: null,

      importMetadata: null,

      createdAt: new Date().toISOString(),

      updatedAt: new Date().toISOString()

    };
  }

  function getRecords(athleteId = "") {

    return state.trainingRecords

      .filter(record =>
        !athleteId || record.athleteId === athleteId
      )

      .slice()

      .sort((a, b) =>

        String(b.date || "").localeCompare(
          String(a.date || "")
        ) ||

        String(b.updatedAt || "").localeCompare(
          String(a.updatedAt || "")
        )

      );
  }

  function readForm() {

    const existing = state.trainingRecords.find(
      record => record.id === editingId
    );

    return {

      ...(existing || createRecord()),

      athleteId: getValue("trainingAthlete"),

      sessionId: getValue("trainingSession") || null,

      date: getValue("trainingDate") || localDate(),

      type: getValue("trainingType") || "other",

      duration: optionalNumber(
        getValue("trainingDuration")
      ),

      location: cleanText(
        getValue("trainingLocation"),
        150
      ),

      mood: cleanText(
        getValue("trainingMood"),
        60
      ),

      sleepHours: optionalNumber(
        getValue("sleepHours")
      ),

      fatigue: optionalNumber(
        getValue("fatigue")
      ),

      focus: optionalNumber(
        getValue("focus")
      ),

      rpe: optionalNumber(
        getValue("rpe")
      ),

      memo: cleanText(
        getValue("trainingMemo")
      ),

      coachMemo: cleanText(
        getValue("coachMemo")
      ),

      heartRate: heartRate.map(point => ({ ...point })),

      heartRateStats:
        calculateHeartRate(heartRate),

      importMetadata:
        importMetadata ? { ...importMetadata } : null,

      updatedAt: new Date().toISOString()

    };
  }


  /* =======================================================
     13. DATA VALIDATION
  ======================================================= */

  function validateRecord(record) {

    if (!state.athletes.some(
      athlete => athlete.id === record.athleteId
    )) {

      return "등록된 선수를 선택하세요.";
    }

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(record.date) ||
      Number.isNaN(
        Date.parse(`${record.date}T00:00:00`)
      ) ||
      record.date > localDate()
    ) {

      return "훈련 날짜를 확인하세요.";
    }

    const limits = [

      ["duration", 0, 1440, "훈련 시간"],

      ["sleepHours", 0, 24, "수면 시간"],

      ["fatigue", 0, 10, "피로도"],

      ["focus", 0, 10, "집중도"],

      ["rpe", 0, 10, "운동 자각 강도"]

    ];

    for (const [key, min, max, label] of limits) {

      const value = record[key];

      if (
        value !== null &&
        (
          !finite(value) ||
          value < min ||
          value > max
        )
      ) {

        return `${label} 입력 범위를 확인하세요.`;
      }
    }

    if (record.sessionId) {

      const linked = state.sessions.find(
        item => item.id === record.sessionId
      );

      if (
        !linked ||
        linked.athleteId !== record.athleteId
      ) {

        return "같은 선수의 분석 기록만 연결할 수 있습니다.";
      }
    }

    return null;
  }


  /* =======================================================
     14. HEART RATE FILE IMPORT
  ======================================================= */

  async function importFile(file) {

    if (!(file instanceof Blob)) return false;

    if (file.size > CONFIG.maxImportBytes) {

      ui.toast(
        "20MB 이하의 심박수 파일을 사용하세요.",
        "warning"
      );

      return false;
    }

    const generation = ++importGeneration;

    importing = true;

    try {

      setText(
        "trainingImportStatus",
        "심박수 데이터 불러오는 중"
      );

      const text = await file.text();

      const isGPX =

        /\.gpx$/i.test(file.name || "") ||

        /<gpx(?:\s|>)/i.test(text.slice(0, 500));

      const result = isGPX

        ? parseHeartRateGPX(text)

        : parseHeartRateCSV(text);

      if (generation !== importGeneration) {
        return false;
      }

      heartRate = result.samples;

      importMetadata = {

        filename: cleanText(
          file.name || "심박수 파일",
          200
        ),

        format: result.format,

        sampleCount: result.samples.length,

        skippedRows: result.skippedRows,

        timeReference: result.timeReference,

        importedAt: new Date().toISOString()

      };

      renderHeartRateSummary();

      renderHeartRateChart();

      ui.toast(
        `${heartRate.length.toLocaleString("ko-KR")}개 심박수 데이터를 불러왔습니다.`,
        "success"
      );

      return true;

    } catch (error) {

      if (generation === importGeneration) {

        renderHeartRateSummary();

        ui.handleError(
          error,
          "심박수 파일 분석 실패"
        );

      }

      return false;

    } finally {

      if (generation === importGeneration) {
        importing = false;
      }
    }
  }

  function clearHeartRate() {

    importGeneration++;

    importing = false;

    heartRate = [];

    importMetadata = null;

    putValue("trainingHeartRateInput", "");

    renderHeartRateSummary();

    renderHeartRateChart();
  }


  /* =======================================================
     15. HEART RATE SUMMARY
  ======================================================= */

  function format(value, digits = 1, unit = "") {

    return finite(value)
      ? `${value.toFixed(digits)}${unit}`
      : "--";
  }

  function renderHeartRateSummary() {

    const statistics = calculateHeartRate(heartRate);

    setText(
      "trainingAvgHR",
      format(statistics.mean, 1, " bpm")
    );

    setText(
      "trainingMaxHR",
      format(statistics.max, 0, " bpm")
    );

    setText(
      "trainingMinHR",
      format(statistics.min, 0, " bpm")
    );

    const container = element("trainingImportStatus");

    if (!container) return;

    container.replaceChildren();

    if (!heartRate.length) {

      container.textContent =
        "불러온 심박수 파일이 없습니다.";

      return;
    }

    const rows = [

      ["파일", importMetadata?.filename || "저장된 데이터"],

      ["유효 표본", statistics.count.toLocaleString("ko-KR")],

      ["평균 심박수", format(statistics.mean, 1, " bpm")],

      ["최대 심박수", format(statistics.max, 0, " bpm")],

      ["최소 심박수", format(statistics.min, 0, " bpm")],

      ["표준편차", format(statistics.sd, 1, " bpm")],

      [
        "기록 시간 범위",
        finite(statistics.duration)
          ? formatTime(statistics.duration)
          : "--"
      ],

      ["제외된 행", importMetadata?.skippedRows ?? 0]

    ];

    const list = createElement("dl", "info-list");

    rows.forEach(([label, value]) => {

      list.append(

        createElement("dt", "", label),

        createElement("dd", "", String(value))

      );
    });

    container.append(list);

    container.append(

      createElement(

        "p",

        "muted",

        "시간축은 첫 유효 심박수 표본을 기준으로 합니다. 평균은 표본 평균이며, 영상 시간과 자동 동기화된 값은 아닙니다."

      )

    );
  }


  /* =======================================================
     16. NATIVE CANVAS CHART ENGINE
  ======================================================= */

  function ensureChart(id, title) {

    const existing = element(id);

    if (existing) return existing;

    const panel = createElement("article", "panel");

    panel.append(
      createElement("h3", "", title)
    );

    const wrapper = createElement("div", "chart-box");

    const canvas = document.createElement("canvas");

    canvas.id = id;

    wrapper.append(canvas);

    panel.append(wrapper);

    page.append(panel);

    return canvas;
  }

  function drawChart(canvas, datasets, options = {}) {

    if (!canvas) return;

    const width = options.width ||
      canvas.parentElement?.clientWidth ||
      0;

    const height = options.height || 260;

    if (width < 100) return;

    const ratio = options.export

      ? 1.5

      : Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * ratio);

    canvas.height = Math.round(height * ratio);

    if (!options.export) {

      canvas.style.width = `${width}px`;

      canvas.style.height = `${height}px`;
    }

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const css = getComputedStyle(
      document.documentElement
    );

    const textColor = options.export

      ? "#172B40"

      : css.getPropertyValue("--text").trim() ||
        "#EDF5FF";

    const muted = options.export

      ? "#64748B"

      : css.getPropertyValue("--muted").trim() ||
        "#8296AE";

    const grid = options.export

      ? "#DCE5ED"

      : css.getPropertyValue("--border").trim() ||
        "#334155";

    if (options.export) {

      ctx.fillStyle = "#FFFFFF";

      ctx.fillRect(0, 0, width, height);
    }

    const points = datasets

      .flatMap(dataset => dataset.points)

      .filter(point =>
        finite(point.x) && finite(point.y)
      );

    if (!points.length) {

      ctx.fillStyle = muted;

      ctx.font = "12px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(

        "표시할 기록이 없습니다.",

        width / 2,

        height / 2

      );

      return;
    }

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;

    points.forEach(point => {

      xMin = Math.min(xMin, point.x);

      xMax = Math.max(xMax, point.x);

      yMin = Math.min(yMin, point.y);

      yMax = Math.max(yMax, point.y);
    });

    if (finite(options.yMin)) {

      yMin = Math.min(yMin, options.yMin);

    } else {

      yMin -= Math.max(1, (yMax - yMin) * 0.08);
    }

    if (finite(options.yMax)) {

      yMax = Math.max(yMax, options.yMax);

    } else {

      yMax += Math.max(1, (yMax - yMin) * 0.08);
    }

    if (xMin === xMax) {

      xMin -= 0.5;
      xMax += 0.5;
    }

    if (yMin === yMax) {
      yMax = yMin + 1;
    }

    const columns = width < 420 ? 2 : 3;

    const legendHeight =
      Math.ceil(datasets.length / columns) * 18 + 15;

    const left = 55;
    const right = width - 20;
    const top = legendHeight + 15;
    const bottom = height - 35;

    if (right <= left || bottom <= top) return;

    const px = value =>

      left +

      (value - xMin) /

      (xMax - xMin) *

      (right - left);

    const py = value =>

      bottom -

      (value - yMin) /

      (yMax - yMin) *

      (bottom - top);

    /* 그래프 축 및 눈금 */

    ctx.font = "10px sans-serif";

    for (let i = 0; i <= 4; i++) {

      const value = yMin +
        (yMax - yMin) * i / 4;

      const y = py(value);

      ctx.strokeStyle = grid;

      ctx.beginPath();

      ctx.moveTo(left, y);

      ctx.lineTo(right, y);

      ctx.stroke();

      ctx.fillStyle = muted;

      ctx.textAlign = "right";

      ctx.fillText(

        `${value.toFixed(1)}${options.unit || ""}`,

        left - 5,

        y + 3

      );

      const time = xMin +
        (xMax - xMin) * i / 4;

      ctx.textAlign = "center";

      ctx.fillText(

        options.xFormatter

          ? options.xFormatter(time)

          : `${Math.max(0, time).toFixed(0)}초`,

        px(time),

        height - 13

      );
    }

    /* 데이터 표시 */

    datasets.forEach((dataset, index) => {

      ctx.strokeStyle = dataset.color;

      ctx.fillStyle = dataset.color;

      ctx.lineWidth = 2;

      ctx.lineJoin = "round";

      let previous = null;

      const stride = Math.max(

        1,

        Math.ceil(
          dataset.points.length /
          CONFIG.maxChartPoints
        )

      );

      ctx.beginPath();

      dataset.points.forEach((point, i) => {

        if (!finite(point.x) || !finite(point.y)) {

          previous = null;

          return;
        }

        if (
          i % stride !== 0 &&
          i !== dataset.points.length - 1
        ) return;

        const x = px(point.x);

        const y = py(point.y);

        if (

          !previous ||

          point.x - previous.x >

            (options.maximumGap ?? Infinity)

        ) {

          ctx.moveTo(x, y);

        } else {

          ctx.lineTo(x, y);
        }

        previous = point;

      });

      ctx.stroke();

      if (dataset.points.length <= 100) {

        dataset.points.forEach(point => {

          if (!finite(point.x) || !finite(point.y)) {
            return;
          }

          ctx.beginPath();

          ctx.arc(
            px(point.x),
            py(point.y),
            3,
            0,
            Math.PI * 2
          );

          ctx.fill();
        });
      }

      const columnWidth = width / columns;

      const lx = 10 +
        (index % columns) * columnWidth;

      const ly = 10 +
        Math.floor(index / columns) * 18;

      ctx.fillRect(lx, ly, 10, 10);

      ctx.fillStyle = textColor;

      ctx.font = "11px sans-serif";

      ctx.textAlign = "left";

      ctx.fillText(

        dataset.label,

        lx + 15,

        ly + 9,

        columnWidth - 25

      );

    });
  }


  /* =======================================================
     17. HEART RATE CHART
  ======================================================= */

  function heartRateDataset(samples) {

    return [

      {

        label: "심박수",

        color: COLORS.heartRate,

        points: samples.map(point => ({

          x: point.time,

          y: point.hr

        }))

      }

    ];
  }

  function renderHeartRateChart() {

    if (state.currentPage !== "training") return;

    drawChart(

      element("heartRateChart"),

      heartRateDataset(heartRate),

      {

        unit: "",

        maximumGap: 30,

        xFormatter: time =>

          `${Math.max(0, time / 60).toFixed(1)}분`

      }
    );
  }


  /* =======================================================
     18. HISTORICAL CONDITION DATA
  ======================================================= */

  function historyDataset(records, key, label, color) {

    return {

      label,

      color,

      points: records.map((record, index) => ({

        x: index,

        y: finite(record[key])
          ? record[key]
          : null

      }))

    };
  }

  function renderConditionCharts() {

    if (state.currentPage !== "training") return;

    const athleteId = getValue("trainingAthlete");

    const records = athleteId

      ? getRecords(athleteId)
          .slice(0, 30)
          .reverse()

      : [];

    const options = {

      maximumGap: Infinity,

      xFormatter: index =>

        records[Math.round(index)]?.date?.slice(5) || ""

    };

    drawChart(

      element("conditionChart"),

      [

        historyDataset(
          records,
          "fatigue",
          "피로도",
          COLORS.fatigue
        ),

        historyDataset(
          records,
          "focus",
          "집중도",
          COLORS.focus
        )

      ],

      {

        ...options,

        yMin: 0,

        yMax: 10

      }

    );

    drawChart(

      element("sleepChart"),

      [

        historyDataset(
          records,
          "sleepHours",
          "수면 시간",
          COLORS.sleep
        )

      ],

      {

        ...options,

        yMin: 0,

        unit: "h"

      }

    );

    drawChart(

      element("trainingLoadChart"),

      [

        historyDataset(
          records,
          "rpe",
          "기록된 운동 자각 강도",
          COLORS.rpe
        )

      ],

      {

        ...options,

        yMin: 0,

        yMax: 10

      }

    );

    drawChart(

      element("trainingDurationChart"),

      [

        historyDataset(
          records,
          "duration",
          "훈련 시간",
          COLORS.duration
        )

      ],

      {

        ...options,

        yMin: 0,

        unit: "분"

      }

    );
  }


  /* =======================================================
     19. SESSION LINK MANAGEMENT
  ======================================================= */

  function populateSessionSelect() {

    const select = element("trainingSession");

    if (!select) return;

    const athleteId = getValue("trainingAthlete");

    const previous = select.value;

    select.replaceChildren(
      new Option("연결하지 않음", "")
    );

    if (!athleteId) return;

    const records = state.sessions

      .filter(item => item.athleteId === athleteId)

      .sort((a, b) =>

        String(b.date || "").localeCompare(
          String(a.date || "")
        )

      );

    records.forEach(record => {

      select.add(

        new Option(

          `${record.date || ""} · ${record.title || "자세분석"}`,

          record.id

        )

      );
    });

    if (records.some(item => item.id === previous)) {

      select.value = previous;
    }
  }


  /* =======================================================
     20. TRAINING RECORD SAVE
  ======================================================= */

  async function saveRecord(event) {

    event?.preventDefault();

    if (saving || importing) {

      ui.toast(
        "현재 파일 또는 기록을 처리하고 있습니다.",
        "info"
      );

      return false;
    }

    const record = readForm();

    const error = validateRecord(record);

    if (error) {

      ui.toast(error, "warning");

      return false;
    }

    const storage = modules.get("storage");

    if (!storage?.saveTrainingRecord) {

      ui.toast(
        "데이터 저장 모듈을 연결해야 합니다.",
        "warning"
      );

      return false;
    }

    saving = true;

    const button = element("trainingForm")

      ?.querySelector('button[type="submit"]');

    if (button) button.disabled = true;

    try {

      const isNew = !editingId;

      await storage.saveTrainingRecord(record);

      editingId = record.id;

      await database.refresh();

      renderHistory();

      renderConditionCharts();

      events.emit(

        isNew
          ? "training:created"
          : "training:updated",

        record

      );

      ui.toast(

        isNew
          ? "훈련 기록을 저장했습니다."
          : "훈련 기록을 수정했습니다.",

        "success"

      );

      return true;

    } catch (error) {

      ui.handleError(error, "훈련 기록 저장 실패");

      return false;

    } finally {

      saving = false;

      if (button) button.disabled = false;
    }
  }


  /* =======================================================
     21. RECORD EDITING
  ======================================================= */

  function editRecord(id) {

    if (saving) return false;

    const record = state.trainingRecords.find(
      item => item.id === id
    );

    if (!record) return false;

    editingId = id;

    importGeneration++;

    importing = false;

    const values = {

      trainingAthlete: record.athleteId,

      trainingDate: record.date,

      trainingType: record.type,

      trainingDuration: record.duration,

      trainingLocation: record.location,

      trainingMood: record.mood,

      sleepHours: record.sleepHours,

      fatigue: record.fatigue,

      focus: record.focus,

      rpe: record.rpe,

      trainingMemo: record.memo,

      coachMemo: record.coachMemo

    };

    Object.entries(values).forEach(
      ([id, value]) => putValue(id, value)
    );

    populateSessionSelect();

    putValue("trainingSession", record.sessionId);

    heartRate = Array.isArray(record.heartRate)

      ? record.heartRate.map(point => ({ ...point }))

      : [];

    importMetadata = record.importMetadata

      ? { ...record.importMetadata }

      : null;

    updateRangeOutputs();

    renderHeartRateSummary();

    renderHeartRateChart();

    renderConditionCharts();

    element("trainingForm")?.scrollIntoView({

      behavior: "smooth",

      block: "start"

    });

    return true;
  }


  /* =======================================================
     22. NEW TRAINING RECORD
  ======================================================= */

  async function resetForm(confirmReset = false) {

    if (saving) return false;

    if (confirmReset) {

      const approved = await ui.confirmAction(

        "현재 입력 내용을 초기화하고 새 기록을 작성할까요?"

      );

      if (!approved) return false;
    }

    const athleteId = getValue("trainingAthlete") ||
      state.activeAthleteId;

    element("trainingForm")?.reset();

    editingId = null;

    clearHeartRate();

    putValue("trainingAthlete", athleteId);

    putValue("trainingDate", localDate());

    populateSessionSelect();

    putValue("trainingSession", "");

    updateRangeOutputs();

    renderHistory();

    renderConditionCharts();

    return true;
  }


  /* =======================================================
     23. TRAINING RECORD DELETE
  ======================================================= */

  async function deleteRecord(id) {

    if (saving) return false;

    const record = state.trainingRecords.find(
      item => item.id === id
    );

    if (!record) return false;

    const storage = modules.get("storage");

    if (!storage?.deleteTrainingRecord) {

      ui.toast(
        "삭제 모듈이 연결되지 않았습니다.",
        "warning"
      );

      return false;
    }

    saving = true;

    try {

      const approved = await ui.confirmAction(

        `${record.date} 훈련 기록을 삭제할까요?`

      );

      if (!approved) return false;

      await storage.deleteTrainingRecord(id);

      await database.refresh();

      if (editingId === id) {

        editingId = null;

        clearHeartRate();

        element("trainingForm")?.reset();

        putValue("trainingDate", localDate());

        updateRangeOutputs();
      }

      renderHistory();

      renderConditionCharts();

      events.emit("training:deleted", { id });

      ui.toast("훈련 기록을 삭제했습니다.", "success");

      return true;

    } catch (error) {

      ui.handleError(error, "훈련 기록 삭제 실패");

      return false;

    } finally {

      saving = false;
    }
  }


  /* =======================================================
     24. HISTORY SEARCH & FILTER
  ======================================================= */

  function ensureHistoryControls() {

    if (!element("trainingHistorySearch")) {

      const toolbar = createElement("div", "toolbar");

      const search = document.createElement("input");

      search.id = "trainingHistorySearch";

      search.type = "search";

      search.placeholder = "날짜·종목·메모 검색";

      toolbar.append(search);

      const list = ensureContainer(
        "trainingHistory",
        "table-wrap"
      );

      list.before(toolbar);
    }
  }

  function getFilteredRecords() {

    const athleteId = getValue("trainingAthlete");

    if (!athleteId) return [];

    const query = getValue("trainingHistorySearch")

      .trim()

      .toLowerCase();

    return getRecords(athleteId).filter(record => {

      const text = [

        record.date,

        TRAINING_TYPES[record.type],

        MOODS[record.mood],

        record.location,

        record.memo,

        record.coachMemo

      ].join(" ").toLowerCase();

      return !query || text.includes(query);
    });
  }


  /* =======================================================
     25. TRAINING HISTORY TABLE
  ======================================================= */

  function renderHistory() {

    const container = element("trainingHistory");

    if (!container) return;

    container.replaceChildren();

    const records = getFilteredRecords();

    if (!records.length) {

      container.append(

        createElement(

          "div",

          "empty-state",

          "표시할 훈련 기록이 없습니다."

        )

      );

      return;
    }

    const table = document.createElement("table");

    table.className = "data-table";

    const head = document.createElement("thead");

    const header = document.createElement("tr");

    [

      "날짜",
      "훈련 종류",
      "시간",
      "감정",
      "수면",
      "피로도",
      "집중도",
      "RPE",
      "평균 심박수",
      "관리"

    ].forEach(label => {

      header.append(
        createElement("th", "", label)
      );

    });

    head.append(header);

    const body = document.createElement("tbody");

    records.slice(0, CONFIG.maxHistoryRecords)

      .forEach(record => {

        const row = document.createElement("tr");

        const hr = calculateHeartRate(
          record.heartRate || []
        );

        const values = [

          formatDate(record.date),

          TRAINING_TYPES[record.type] || record.type,

          format(record.duration, 0, "분"),

          MOODS[record.mood] || record.mood || "--",

          format(record.sleepHours, 1, "h"),

          format(record.fatigue, 0),

          format(record.focus, 0),

          format(record.rpe, 0),

          format(hr.mean, 1, " bpm")

        ];

        values.forEach(value => {

          row.append(
            createElement("td", "", String(value))
          );

        });

        const actions = document.createElement("td");

        actions.append(

          makeButton(

            `edit-training-${record.id}`,

            "수정",

            () => editRecord(record.id)

          ),

          makeButton(

            `delete-training-${record.id}`,

            "삭제",

            () => deleteRecord(record.id),

            "danger"

          )

        );

        row.append(actions);

        body.append(row);

      });

    table.append(head, body);

    container.append(table);

    container.append(

      createElement(

        "p",

        "muted",

        `검색 결과 ${records.length}개 · 최대 ${CONFIG.maxHistoryRecords}개 표시`

      )

    );
  }


  /* =======================================================
     26. CSV DATA EXPORT
  ======================================================= */

  function csvCell(value) {

    let text = String(value ?? "");

    if (

      typeof value === "string" &&

      /^[\s]*[=+\-@]/.test(text)

    ) {

      text = "'" + text;
    }

    return `"${text.replaceAll('"', '""')}"`;
  }

  function exportTrainingCSV() {

    const records = getFilteredRecords();

    if (!records.length) {

      ui.toast(
        "내보낼 훈련 기록이 없습니다.",
        "warning"
      );

      return;
    }

    const rows = [

      [

        "날짜",
        "선수",
        "훈련 종류",
        "훈련 시간(분)",
        "감정",
        "수면 시간",
        "피로도",
        "집중도",
        "RPE",
        "평균 심박수",
        "최대 심박수",
        "최소 심박수",
        "선수 메모",
        "지도자 피드백"

      ],

      ...records.map(record => {

        const hr = calculateHeartRate(
          record.heartRate || []
        );

        return [

          record.date,

          context.athletes.getName(record.athleteId),

          TRAINING_TYPES[record.type] || record.type,

          record.duration,

          MOODS[record.mood] || record.mood,

          record.sleepHours,

          record.fatigue,

          record.focus,

          record.rpe,

          hr.mean,

          hr.max,

          hr.min,

          record.memo,

          record.coachMemo

        ];
      })

    ];

    const csv = "\uFEFF" +

      rows.map(row =>

        row.map(csvCell).join(",")

      ).join("\r\n");

    downloadFile(

      csv,

      `SBL-training-${localDate()}.csv`,

      "text/csv;charset=utf-8"

    );
  }


  /* =======================================================
     27. REPORT INTEGRATION
  ======================================================= */

  function getReportData(target = session.get()) {

    if (!target?.athleteId) return [];

    /*
      같은 선수이며 해당 분석 세션에
      명시적으로 연결된 훈련 기록만 사용한다.
    */

    return getRecords(target.athleteId)

      .filter(record =>
        record.sessionId === target.id
      )

      .map(record => ({

        id: record.id,

        athleteId: record.athleteId,

        date: record.date,

        type: TRAINING_TYPES[record.type] ||
          record.type,

        duration: record.duration,

        location: record.location,

        mood: MOODS[record.mood] ||
          record.mood,

        sleepHours: record.sleepHours,

        fatigue: record.fatigue,

        focus: record.focus,

        rpe: record.rpe,

        memo: record.memo,

        coachMemo: record.coachMemo,

        heartRate: calculateHeartRate(
          record.heartRate || []
        ),

        importMetadata: record.importMetadata,

        limitations: [

          "컨디션 수치는 선수의 주관적 기록입니다.",

          "심박수 시간축은 첫 유효 표본 기준입니다.",

          "심박수와 컨디션 기록은 의학적 진단에 사용하지 않습니다."

        ]

      }));
  }

  function getChartImages(target = session.get()) {

    if (!target?.athleteId) return [];

    const records = getRecords(target.athleteId)

      .filter(record =>
        record.sessionId === target.id &&
        record.heartRate?.length
      );

    return records.slice(0, 10).flatMap(record => {

      try {

        const canvas = document.createElement("canvas");

        drawChart(

          canvas,

          heartRateDataset(record.heartRate),

          {

            width: 900,

            height: 360,

            export: true,

            maximumGap: 30,

            xFormatter: time =>

              `${Math.max(0, time / 60).toFixed(1)}분`

          }

        );

        return [{

          id: `training-hr-${record.id}`,

          title: `${record.date} 심박수 변화`,

          image: canvas.toDataURL("image/png")

        }];

      } catch (error) {

        console.warn(
          "[TRAINING] 그래프 출력 실패",
          error
        );

        return [];
      }
    });
  }


  /* =======================================================
     28. RANGE OUTPUTS
  ======================================================= */

  function updateRangeOutputs() {

    [

      ["fatigue", "fatigueValue"],

      ["focus", "focusValue"],

      ["rpe", "rpeValue"]

    ].forEach(([input, output]) => {

      const value = optionalNumber(
        getValue(input)
      );

      setText(

        output,

        value === null
          ? "--"
          : `${value}/10`

      );

    });
  }


  /* =======================================================
     29. UI REFRESH
  ======================================================= */

  function refresh() {

    if (state.currentPage !== "training") return;

    populateSessionSelect();

    updateRangeOutputs();

    renderHeartRateSummary();

    renderHeartRateChart();

    renderConditionCharts();

    renderHistory();
  }

  function scheduleRefresh() {

    if (renderRequest !== null) return;

    renderRequest = requestAnimationFrame(() => {

      renderRequest = null;

      refresh();

    });
  }


  /* =======================================================
     30. USER INTERFACE INITIALIZATION
  ======================================================= */

  const form = ensureTrainingForm();

  ensureChart(
    "heartRateChart",
    "심박수 시간 변화"
  );

  ensureChart(
    "conditionChart",
    "피로도 및 집중도 기록"
  );

  ensureChart(
    "sleepChart",
    "수면 시간 변화"
  );

  ensureChart(
    "trainingLoadChart",
    "운동 자각 강도 기록"
  );

  ensureChart(
    "trainingDurationChart",
    "훈련 시간 변화"
  );

  ensureContainer(
    "trainingHistory",
    "table-wrap"
  );

  ensureHistoryControls();

  if (!element("exportTrainingCSVBtn")) {

    const button = makeButton(

      "exportTrainingCSVBtn",

      "훈련 기록 CSV 출력",

      null

    );

    element("trainingHistory").before(button);
  }

  const privacyNote = createElement(

    "p",

    "muted",

    "선수의 동의를 받은 데이터만 등록하세요. 기록은 기기 내부 저장소를 사용하도록 설계되며, GPX의 위치 좌표는 저장하지 않습니다. 공유하거나 내보내기 전에 메모와 개인정보를 확인하세요."

  );

  form.append(privacyNote);

  const dateField = element("trainingDate");

  if (dateField) {

    dateField.max = localDate();

    if (!dateField.value) {

      dateField.value = localDate();
    }
  }


  /* =======================================================
     31. UI EVENT LISTENERS
  ======================================================= */

  form.addEventListener("submit", saveRecord);

  const fileInput = element("trainingHeartRateInput");

  fileInput?.addEventListener("change", async event => {

    const file = event.target.files?.[0];

    if (!file) return;

    try {

      await importFile(file);

    } finally {

      event.target.value = "";
    }
  });

  [

    "fatigue",

    "focus",

    "rpe"

  ].forEach(id => {

    element(id)?.addEventListener(

      "input",

      updateRangeOutputs

    );
  });

  element("trainingAthlete")?.addEventListener(

    "change",

    () => {

      /*
        다른 선수에게 기존 기록이 잘못 저장되는
        문제를 방지하기 위해 입력 내용을 초기화한다.
      */

      resetForm(false);
    }

  );

  element("trainingHistorySearch")?.addEventListener(

    "input",

    renderHistory

  );

  element("exportTrainingCSVBtn")?.addEventListener(

    "click",

    exportTrainingCSV

  );


  /* =======================================================
     32. APPLICATION EVENT CONNECTION
  ======================================================= */

  events.on("app:ready", () => {

    context.athletes.populateSelectors();

    scheduleRefresh();

  });

  events.on("database:updated", scheduleRefresh);

  events.on("layout:resize", scheduleRefresh);

  events.on("settings:changed", scheduleRefresh);

  events.on("session:saved", populateSessionSelect);

  events.on("session:deleted", populateSessionSelect);

  events.on("page:changed", detail => {

    if (detail.page === "training") {

      if (

        !editingId &&

        !getValue("trainingAthlete") &&

        state.activeAthleteId

      ) {

        putValue(

          "trainingAthlete",

          state.activeAthleteId

        );

      }

      scheduleRefresh();
    }
  });


  /* =======================================================
     33. DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    return {

      engine: "Training Condition & Journal",

      version: "1.0.0",

      records: state.trainingRecords.length,

      editingRecordId: editingId,

      importedHeartRateSamples: heartRate.length,

      importFormat: importMetadata?.format || null,

      importing,

      saving,

      supportsCSV: true,

      supportsGPXHeartRate: true,

      retainsGPSCoordinates: false,

      automaticMedicalAssessment: false,

      automaticTrainingPrescription: false,

      storageReady: Boolean(
        modules.get("storage")
      )

    };
  }


  /* =======================================================
     34. RESOURCE CLEANUP
  ======================================================= */

  function dispose() {

    importGeneration++;

    importing = false;

    if (renderRequest !== null) {

      cancelAnimationFrame(renderRequest);

      renderRequest = null;
    }

    heartRate = [];

    importMetadata = null;
  }

  window.addEventListener("pagehide", event => {

    if (!event.persisted) {

      dispose();

    }
  });


  /* =======================================================
     35. MODULE READY
  ======================================================= */

  updateRangeOutputs();

  renderHeartRateSummary();

  console.info(

    "[SBL PRO] TRAINING JOURNAL ENGINE READY"

  );


  /* =======================================================
     36. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    parseCSV,

    parseHeartRateCSV,

    parseHeartRateGPX,

    calculateHeartRate,

    importFile,

    clearHeartRate,

    saveRecord,

    editRecord,

    deleteRecord,

    resetForm,

    getRecords,

    getReportData,

    getChartImages,

    exportTrainingCSV,

    renderHeartRateChart,

    renderConditionCharts,

    getHeartRate: () =>
      heartRate.map(point => ({ ...point })),

    getDiagnostics,

    refresh,

    dispose

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   TRAINING CONDITION & ATHLETE JOURNAL ENGINE
   VERSION 1.0.0
========================================================= */