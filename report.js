
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 11 : report.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   PROFESSIONAL SCIENCE REPORT ENGINE
========================================================= */

const REPORT_VERSION = "1.0.0";

const JOINT_NAMES = Object.freeze({
  leftKnee: "왼쪽 무릎",
  rightKnee: "오른쪽 무릎",

  leftHip: "왼쪽 고관절",
  rightHip: "오른쪽 고관절",

  leftAnkle: "왼쪽 발목",
  rightAnkle: "오른쪽 발목",

  leftElbow: "왼쪽 팔꿈치",
  rightElbow: "오른쪽 팔꿈치",

  leftShoulder: "왼쪽 어깨",
  rightShoulder: "오른쪽 어깨",

  trunk: "몸통",
  pelvis: "골반"
});

const VIEW_NAMES = Object.freeze({
  front: "전면",
  rear: "후면",
  back: "후면",
  side: "측면",
  left: "좌측면",
  right: "우측면",
  other: "기타"
});

const CONFIG = Object.freeze({
  maximumCaptures: 20,
  maximumCharts: 25,
  maximumHistory: 100,
  maximumMemoLength: 5000
});


/* =========================================================
   01. PROFESSIONAL REPORT STYLES
========================================================= */

const REPORT_CSS = `
.sbl-report {
  box-sizing: border-box;
  background: #ffffff;
  color: #172b40;
  font-family: "Noto Sans KR", "Malgun Gothic",
    "Apple SD Gothic Neo", sans-serif;
  font-size: 12px;
  line-height: 1.7;
  padding: 28px;
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  border-radius: 8px;
  overflow-wrap: anywhere;
}

.sbl-report * {
  box-sizing: border-box;
}

.sbl-report h1,
.sbl-report h2,
.sbl-report h3,
.sbl-report p {
  margin-top: 0;
}

.sbl-report h1 {
  font-size: 30px;
  line-height: 1.3;
  color: #0b2540;
  letter-spacing: -1px;
}

.sbl-report h2 {
  color: #0b2540;
  font-size: 19px;
  margin-bottom: 14px;
  padding-bottom: 8px;
  border-bottom: 2px solid #0ea5e9;
}

.sbl-report h3 {
  font-size: 14px;
  margin-bottom: 8px;
  color: #164e63;
}

.sbl-report .report-cover {
  background: linear-gradient(135deg,#071b30,#164e63);
  color: white;
  padding: 36px;
  border-radius: 12px;
  margin-bottom: 25px;
  min-height: 280px;
}

.sbl-report .report-cover h1 {
  color: white;
  margin-top: 30px;
}

.sbl-report .report-cover p {
  color: #dbeafe;
}

.sbl-report .report-brand {
  color: #7dd3fc;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 2px;
}

.sbl-report .report-section {
  margin: 30px 0;
}

.sbl-report .report-kpis {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 10px;
  margin: 16px 0;
}

.sbl-report .report-kpi {
  border: 1px solid #dce5ed;
  background: #f6fafc;
  border-radius: 8px;
  padding: 14px;
}

.sbl-report .report-kpi span {
  display: block;
  color: #64748b;
  font-size: 11px;
}

.sbl-report .report-kpi strong {
  display: block;
  font-size: 24px;
  color: #0369a1;
  margin-top: 5px;
}

.sbl-report table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  margin: 12px 0 20px;
  table-layout: auto;
}

.sbl-report th,
.sbl-report td {
  border: 1px solid #dce5ed;
  padding: 8px;
  text-align: left;
  vertical-align: top;
  color: #172b40;
}

.sbl-report th {
  background: #eaf3f9;
  font-weight: 700;
}

.sbl-report tbody tr:nth-child(even) {
  background: #f8fafc;
}

.sbl-report .report-note {
  padding: 12px 14px;
  margin: 12px 0;
  background: #f1f5f9;
  border-left: 3px solid #0ea5e9;
  white-space: pre-wrap;
}

.sbl-report .report-memo {
  white-space: pre-wrap;
  background: #f8fafc;
  border: 1px solid #dce5ed;
  border-radius: 6px;
  padding: 14px;
  min-height: 55px;
}

.sbl-report .report-gallery {
  display: grid;
  grid-template-columns: repeat(2,minmax(0,1fr));
  gap: 12px;
}

.sbl-report figure {
  margin: 0 0 16px;
  padding: 8px;
  border: 1px solid #dce5ed;
  border-radius: 6px;
  break-inside: avoid;
}

.sbl-report figure img {
  display: block;
  width: 100%;
  max-height: 450px;
  object-fit: contain;
}

.sbl-report figcaption {
  color: #475569;
  font-size: 11px;
  margin-top: 8px;
}

.sbl-report .report-profile-photo {
  width: 110px;
  height: 110px;
  object-fit: cover;
  border-radius: 8px;
}

.sbl-report .report-footer {
  border-top: 1px solid #cbd5e1;
  color: #64748b;
  padding-top: 14px;
  margin-top: 30px;
  font-size: 10px;
}

.sbl-report .report-signature {
  margin-top: 25px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

@media (max-width: 600px) {
  .sbl-report {
    padding: 15px;
  }

  .sbl-report .report-gallery {
    grid-template-columns: 1fr;
  }

  .sbl-report table {
    font-size: 9px;
  }

  .sbl-report th,
  .sbl-report td {
    padding: 4px;
  }
}

@page {
  size: A4 portrait;
  margin: 14mm 12mm;
}

@media print {
  html, body {
    background: white !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  .sbl-print-toolbar {
    display: none !important;
  }

  .sbl-report {
    width: 100%;
    max-width: none;
    padding: 0;
    border: none;
    border-radius: 0;
    font-size: 10pt;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .sbl-report .report-cover {
    min-height: 230mm;
    border-radius: 0;
    break-after: page;
    page-break-after: always;
  }

  .sbl-report .report-page-break {
    break-before: page;
    page-break-before: always;
  }

  .sbl-report h2,
  .sbl-report h3 {
    break-after: avoid;
    page-break-after: avoid;
  }

  .sbl-report figure,
  .sbl-report .report-kpi,
  .sbl-report tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .sbl-report thead {
    display: table-header-group;
  }

  .sbl-report table {
    font-size: 8pt;
  }

  .sbl-report .report-gallery {
    grid-template-columns: repeat(2,minmax(0,1fr));
  }

  .sbl-report figure img {
    max-height: 160mm;
  }
}
`;


/* =========================================================
   02. GENERAL UTILITIES
========================================================= */

function finite(value) {
  return typeof value === "number" &&
    Number.isFinite(value);
}

function format(value, digits = 1, unit = "") {
  return finite(value)
    ? `${value.toFixed(digits)}${unit}`
    : "—";
}

function signed(value, digits = 1, unit = "") {
  if (!finite(value)) return "—";

  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}${unit}`;
}

function clean(value, max = 5000) {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function safeImage(value) {
  return typeof value === "string" &&
    /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i
      .test(value);
}

function textValue(value) {
  return value === null ||
    value === undefined ||
    value === ""
      ? "—"
      : String(value);
}


/* =========================================================
   03. MODULE INITIALIZATION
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
    createElement,
    setText,
    setValue,
    downloadFile
  } = utils;

  const page = $("page-report");

  if (!page) {
    throw new Error("전문 리포트 화면을 찾을 수 없습니다.");
  }

  let activeReport = null;
  let generating = false;
  let saving = false;

  let preview = null;
  let history = null;

  const options = {
    includeIdentity: true,
    includePhotos: true,
    includeCharts: true,
    includeComparison: true,
    includeTraining: false,
    includeMemos: false
  };


  /* =======================================================
     04. REPORT UI FOUNDATION
  ======================================================= */

  function findElement(ids) {

    for (const id of ids) {

      const element = $(id);

      if (element && page.contains(element)) {
        return element;
      }
    }

    return null;
  }

  function button(id, label, handler, primary = false) {

    const item = createElement(
      "button",
      `btn ${primary ? "btn-primary" : "btn-secondary"}`,
      label
    );

    item.id = id;
    item.type = "button";

    if (handler) {
      item.addEventListener("click", handler);
    }

    return item;
  }

  function ensureControl(
    container,
    ids,
    label,
    handler,
    primary = false
  ) {

    let element = findElement(ids);

    if (!element) {

      element = button(
        ids[0],
        label,
        null,
        primary
      );

      container.append(element);
    }

    element.addEventListener("click", event => {

      event.preventDefault();

      Promise.resolve()
        .then(handler)
        .catch(error => {
          ui.handleError(error, "리포트 처리 실패");
        });

    });

    return element;
  }

  function ensureCheckbox(
    container,
    id,
    label,
    defaultValue
  ) {

    let input = findElement([id]);

    if (!input) {

      const wrapper = document.createElement("label");

      wrapper.className = "checkbox-label";
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";
      wrapper.style.gap = "8px";

      input = document.createElement("input");

      input.id = id;
      input.type = "checkbox";
      input.checked = defaultValue;

      wrapper.append(
        input,
        document.createTextNode(label)
      );

      container.append(wrapper);
    }

    return input;
  }

  function ensureTextarea(
    container,
    id,
    label,
    placeholder
  ) {

    let input = findElement([id]);

    if (!input) {

      const wrapper = createElement("div", "field");

      const heading = createElement(
        "label",
        "",
        label
      );

      heading.htmlFor = id;

      input = document.createElement("textarea");

      input.id = id;
      input.rows = 4;
      input.maxLength = CONFIG.maximumMemoLength;
      input.placeholder = placeholder;

      wrapper.append(heading, input);

      container.append(wrapper);
    }

    return input;
  }


  /* =======================================================
     05. REPORT CONTROL PANEL
  ======================================================= */

  function buildControls() {

    let controls = findElement(["reportControlPanel"]);

    if (!controls) {

      controls = createElement("section", "panel");

      controls.id = "reportControlPanel";

      controls.append(
        createElement("h3", "", "전문 리포트 설정")
      );

      page.prepend(controls);
    }

    if (!findElement(["reportSession"])) {

      const label = createElement(
        "label",
        "",
        "분석 기록 선택"
      );

      label.htmlFor = "reportSession";

      const select = document.createElement("select");

      select.id = "reportSession";

      select.add(
        new Option("현재 분석 세션", "")
      );

      controls.append(label, select);
    }

    const optionPanel = createElement(
      "div",
      "form-grid"
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludeIdentity",
      "선수 이름 및 프로필 포함",
      true
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludePhotos",
      "자세 사진 및 3D 모델 포함",
      true
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludeCharts",
      "전문 분석 그래프 포함",
      true
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludeComparison",
      "이전 측정 비교 포함",
      true
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludeTraining",
      "심박수 및 컨디션 기록 포함",
      false
    );

    ensureCheckbox(
      optionPanel,
      "reportIncludeMemos",
      "개인 메모 및 지도자 피드백 포함",
      false
    );

    controls.append(optionPanel);

    ensureTextarea(
      controls,
      "reportCoachFeedback",
      "리포트용 지도자 피드백",
      "측정 결과를 확인한 지도자가 작성하는 피드백"
    );

    ensureTextarea(
      controls,
      "reportAthleteFeedback",
      "리포트용 선수 메모",
      "훈련 중 느낀 점 또는 확인하고 싶은 내용"
    );

    const toolbar = createElement("div", "toolbar");

    ensureControl(
      toolbar,
      ["generateReportBtn", "createReportBtn"],
      "종합 리포트 생성",
      generateReport,
      true
    );

    ensureControl(
      toolbar,
      ["printReportBtn"],
      "A4 인쇄",
      printReport
    );

    ensureControl(
      toolbar,
      ["exportPDFBtn", "exportReportPDFBtn", "downloadPDFBtn"],
      "PDF 저장",
      printReport
    );

    ensureControl(
      toolbar,
      ["saveReportBtn"],
      "리포트 보관",
      saveReport
    );

    ensureControl(
      toolbar,
      ["exportReportCSVBtn"],
      "측정 CSV 출력",
      exportCSV
    );

    controls.append(toolbar);

    controls.append(

      createElement(

        "p",

        "muted",

        "리포트에 포함할 정보를 선택한 뒤 생성하세요. PDF는 브라우저의 인쇄 메뉴에서 PDF로 저장할 수 있습니다. 다른 사람에게 공유할 때는 선수 개인정보와 컨디션 기록을 확인하세요."

      )

    );

    preview = findElement([
      "reportPreview",
      "reportContent",
      "reportDocument"
    ]);

    if (!preview) {

      preview = createElement(
        "div",
        "report-preview"
      );

      preview.id = "reportPreview";

      page.append(preview);
    }

    history = findElement([
      "reportHistory",
      "savedReportList"
    ]);

    if (!history) {

      history = createElement("div", "panel");

      history.id = "reportHistory";

      page.append(history);
    }

    if (!$("sblReportStyles")) {

      const style = document.createElement("style");

      style.id = "sblReportStyles";
      style.textContent = REPORT_CSS;

      document.head.append(style);
    }
  }


  /* =======================================================
     06. OPTION MANAGEMENT
  ======================================================= */

  function readOptions() {

    return {

      includeIdentity:
        $("reportIncludeIdentity")?.checked ?? true,

      includePhotos:
        $("reportIncludePhotos")?.checked ?? true,

      includeCharts:
        $("reportIncludeCharts")?.checked ?? true,

      includeComparison:
        $("reportIncludeComparison")?.checked ?? true,

      includeTraining:
        $("reportIncludeTraining")?.checked ?? false,

      includeMemos:
        $("reportIncludeMemos")?.checked ?? false

    };
  }

  function getTargetSession() {

    const id = $("reportSession")?.value || "";

    if (!id) return session.get();

    return state.sessions.find(
      item => item.id === id
    ) || null;
  }

  function getAthlete(id) {

    return state.athletes.find(
      athlete => athlete.id === id
    ) || null;
  }

  function populateSessions() {

    const select = $("reportSession");

    if (!select) return;

    const previous = select.value;

    const athleteId = $("reportAthlete")?.value || "";

    const records = state.sessions

      .filter(item =>
        !athleteId || item.athleteId === athleteId
      )

      .filter(item => item.technique !== "static")

      .slice()

      .sort((a, b) =>
        String(b.date || "").localeCompare(
          String(a.date || "")
        )
      );

    select.replaceChildren(
      new Option("현재 분석 세션", "")
    );

    records.forEach(record => {

      const name =
        context.athletes.getName(record.athleteId);

      const label = [

        record.date,

        name,

        record.title || "스키 자세분석"

      ].join(" · ");

      select.add(
        new Option(label, record.id)
      );
    });

    if (records.some(item => item.id === previous)) {

      select.value = previous;
    }
  }


  /* =======================================================
     07. ATHLETE PROFILE DATA
  ======================================================= */

  function buildAthleteProfile(athlete, settings) {

    if (!settings.includeIdentity || !athlete) {

      return {
        name: "비공개 선수",
        team: "",
        sport: "",
        career: null,
        coach: "",
        photo: null
      };
    }

    return {

      name: clean(athlete.name, 60),

      team: clean(athlete.team, 100),

      sport:
        context.constants.sports[athlete.sport] ||
        athlete.sport ||
        "",

      career: finite(athlete.career)
        ? athlete.career
        : null,

      coach: clean(athlete.coach, 60),

      photo:
        settings.includePhotos &&
        safeImage(athlete.photo)
          ? athlete.photo
          : null

    };
  }


  /* =======================================================
     08. MEASUREMENT DATA COMPILATION
  ======================================================= */

  function compactAnalytics(data) {

    if (!data) return null;

    return {

      totalFrames: data.totalFrames,

      validFrames: data.validFrames,

      duration: data.duration,

      measuredTime: data.measuredTime,

      validity: data.validity,

      confidence: data.confidence,

      correctedFrames: data.correctedFrames,

      symmetry: data.symmetry,

      hipXStats: data.hipXStats,

      hipYStats: data.hipYStats,

      jointConfidence: data.jointConfidence,

      joints: Object.fromEntries(

        Object.entries(data.joints || {})

          .map(([key, value]) => [

            key,

            {

              angleStats: value.angleStats,

              velocityStats: value.velocityStats,

              accelerationStats:
                value.accelerationStats

            }

          ])

      ),

      measurementLimitations:
        data.measurementLimitations || []

    };
  }

  function compactSki(data) {

    if (!data) return null;

    return {

      technique: data.technique,

      techniqueLabel: data.techniqueLabel,

      terrain: data.terrain,

      slopeAngle: data.slopeAngle,

      snowCondition: data.snowCondition,

      cycleTime: data.cycleTime,

      cadence: data.cadence,

      cycleCount: data.cycleCount,

      cycleSD: data.cycleSD,

      cycleCV: data.cycleCV,

      cycleDifference: data.cycleDifference,

      cycleReferenceJoint: data.cycleReferenceJoint,

      leftCycleTime:
        data.leftCycle?.averageDuration,

      rightCycleTime:
        data.rightCycle?.averageDuration,

      hipHorizontalRange:
        data.hipMotion?.horizontalRange,

      hipVerticalRange:
        data.hipMotion?.verticalRange,

      jointSymmetry: data.jointSymmetry,

      equipment: Object.fromEntries(

        Object.entries(data.equipment || {})

          .map(([key, value]) => [

            key,

            {

              count: value.count,

              statistics: value.statistics,

              method: value.method

            }

          ])

      ),

      limitations: data.limitations || []

    };
  }


  /* =======================================================
     09. HISTORICAL COMPARISON
  ======================================================= */

  function buildComparison(target) {

    const analytics = modules.get("analytics");

    const baseline = analytics?.getBaseline?.(target);

    if (!baseline) return null;

    const comparison =
      analytics.compareSessions(baseline, target);

    if (!comparison?.comparableConditions) {
      return null;
    }

    return {

      baselineId: baseline.id,

      baselineDate: baseline.date,

      currentDate: target.date,

      comparableConditions: true,

      joints: comparison.joints,

      beforeCycleTime:
        comparison.skiA?.cycleTime ?? null,

      afterCycleTime:
        comparison.skiB?.cycleTime ?? null,

      beforeCadence:
        comparison.skiA?.cadence ?? null,

      afterCadence:
        comparison.skiB?.cadence ?? null

    };
  }


  /* =======================================================
     10. TRAINING CONDITION INTEGRATION
  ======================================================= */

  function getTrainingData(target, settings) {

    if (!settings.includeTraining) return [];

    const training = modules.get("training");

    const records =
      training?.getReportData?.(target) || [];

    return records.map(record => ({

      date: record.date,

      type: record.type,

      duration: record.duration,

      location:
        settings.includeIdentity
          ? clean(record.location, 150)
          : "",

      mood: record.mood,

      sleepHours: record.sleepHours,

      fatigue: record.fatigue,

      focus: record.focus,

      rpe: record.rpe,

      heartRate: record.heartRate,

      memo: settings.includeMemos
        ? clean(record.memo)
        : "",

      coachMemo: settings.includeMemos
        ? clean(record.coachMemo)
        : ""

    }));
  }


  /* =======================================================
     11. CAPTURE & IMAGE MANAGEMENT
  ======================================================= */

  function collectCaptures(target, settings) {

    if (!settings.includePhotos) return [];

    const captures = (target.captures || [])

      .filter(item =>
        safeImage(item.image) ||
        safeImage(item.rawImage)
      )

      .slice(0, CONFIG.maximumCaptures)

      .map(item => ({

        id: item.id,

        label: clean(
          item.label || "자세 분석 장면",
          100
        ),

        time: finite(item.time)
          ? item.time
          : null,

        image: safeImage(item.image)
          ? item.image
          : null,

        rawImage: safeImage(item.rawImage)
          ? item.rawImage
          : null,

        angles: item.angles || null,

        confidence: item.confidence ?? null

      }));

    return captures;
  }


  /* =======================================================
     12. PROFESSIONAL CHART COLLECTION
  ======================================================= */

  function collectCharts(target, settings, warnings) {

    if (!settings.includeCharts) return [];

    const images = [];

    function collect(moduleName) {

      const module = modules.get(moduleName);

      if (!module?.getChartImages) {

        warnings.push(
          `${moduleName} 그래프 모듈이 연결되지 않았습니다.`
        );

        return;
      }

      try {

        const result = module.getChartImages(target);

        if (Array.isArray(result)) {

          images.push(...result);
        }

      } catch (error) {

        console.warn(
          "[REPORT] 그래프 생성 실패",
          error
        );

        warnings.push(
          `${moduleName}의 일부 그래프를 생성하지 못했습니다.`
        );
      }
    }

    collect("analytics");

    if (settings.includeTraining) {
      collect("training");
    }

    return images

      .filter(item => safeImage(item.image))

      .slice(0, CONFIG.maximumCharts)

      .map(item => ({

        id: clean(item.id, 100),

        title: clean(item.title, 200),

        image: item.image

      }));
  }


  /* =======================================================
     13. DATA QUALITY INTERPRETATION
  ======================================================= */

  function buildInterpretation(analytics, ski) {

    const messages = [];

    if (!analytics?.validFrames) {

      messages.push(
        "유효한 관절 데이터가 없어 운동학 수치를 평가할 수 없습니다."
      );

      return messages;
    }

    messages.push(

      `전체 ${analytics.totalFrames}개 분석 프레임 중 ` +

      `${analytics.validFrames}개가 유효한 관절 프레임으로 분류되었습니다.`

    );

    if (

      finite(analytics.validity) &&

      analytics.validity < 70

    ) {

      messages.push(

        "유효 프레임 비율이 낮으므로 영상의 가림, 조명, 촬영 방향 및 추적 오류를 확인할 필요가 있습니다."

      );
    }

    if (analytics.correctedFrames > 0) {

      messages.push(

        `${analytics.correctedFrames}개 프레임에 수동 관절 보정이 적용되었습니다.`

      );
    }

    if (ski && ski.cycleCount < 3) {

      messages.push(

        "검출된 반복 구간이 적으므로 반복 일관성에 대한 해석을 제한합니다."

      );
    }

    const pairs = Object.entries(
      analytics.symmetry || {}
    )

      .filter(([, value]) =>
        finite(value.percentage)
      )

      .sort((a, b) =>
        b[1].percentage - a[1].percentage
      );

    const labels = {
      knee: "무릎",
      hip: "고관절",
      ankle: "발목",
      elbow: "팔꿈치",
      shoulder: "어깨"
    };

    if (pairs.length) {

      const [key, value] = pairs[0];

      messages.push(

        `이번 영상에서 관측된 상대 가동범위 차이가 가장 큰 관절은 ` +

        `${labels[key] || key}이며, 차이는 ` +

        `${format(value.percentage, 1, "%")}입니다. ` +

        "이는 기록된 움직임에 대한 설명이며, 신체 이상이나 경기력 저하를 확정하지 않습니다."

      );
    }

    messages.push(

      "주법과 촬영 조건이 같은 과거 영상 및 지도자의 현장 관찰을 함께 참고하는 것이 좋습니다.",

      "단일 영상에서 계산한 각도, 각속도 및 각가속도는 영상 기반 추정값입니다."

    );

    return messages;
  }


  /* =======================================================
     14. MAIN REPORT DATA ENGINE
  ======================================================= */

  function buildReport(target, settings = readOptions()) {

    if (!target) {
      throw new Error("분석 세션을 선택하세요.");
    }

    if (target.technique === "static") {

      throw new Error(
        "전문 운동학 리포트는 일반 스키 동작 분석을 대상으로 합니다."
      );
    }

    if (!target.frames?.length) {

      throw new Error(
        "먼저 스키 영상 분석을 진행하세요."
      );
    }

    const analytics = modules.get("analytics");
    const skiModule = modules.get("ski");

    if (!analytics?.getReportData) {

      throw new Error(
        "전문 통계 분석 모듈이 연결되지 않았습니다."
      );
    }

    const warnings = [];

    const fullAnalytics =
      analytics.getReportData(target);

    const fullSki =
      skiModule?.getReportData?.(target) || null;

    const athlete = getAthlete(target.athleteId);

    const data = compactAnalytics(fullAnalytics);

    const ski = compactSki(fullSki);

    const technique =
      target.metadata?.skiSettings?.technique ||
      target.technique;

    return {

      id: uid(),

      version: REPORT_VERSION,

      sessionId: target.id,

      athleteId: target.athleteId || "",

      title: settings.includeIdentity

        ? clean(
            target.title || "스키 동작 종합 분석",
            150
          )

        : "스키 동작 종합 분석",

      date: target.date || localDate(),

      createdAt: new Date().toISOString(),

      sourceRevision: target.revision ?? 0,

      options: { ...settings },

      profile: buildAthleteProfile(
        athlete,
        settings
      ),

      measurement: {

        technique:
          context.constants.techniques[technique] ||
          technique ||
          "미분류",

        view:
          VIEW_NAMES[target.view] ||
          target.view ||
          "미기록",

        quality:
          String(target.quality || "").toUpperCase(),

        sourceType:
          target.sourceType === "live"
            ? "실시간 카메라"
            : "영상 파일",

        width: target.width || null,

        height: target.height || null,

        fps: target.fps ?? null,

        duration: target.duration ?? null,

        terrain: ski?.terrain || "",

        slopeAngle: ski?.slopeAngle ?? null

      },

      analytics: data,

      ski,

      comparison: settings.includeComparison

        ? buildComparison(target)

        : null,

      training: getTrainingData(
        target,
        settings
      ),

      captures: collectCaptures(
        target,
        settings
      ),

      motion3DImage:

        settings.includePhotos &&

        safeImage(target.motion3DImage)

          ? target.motion3DImage

          : null,

      charts: collectCharts(
        target,
        settings,
        warnings
      ),

      athleteMemo: settings.includeMemos

        ? clean(target.memo)

        : "",

      coachMemo: settings.includeMemos

        ? clean(target.coachMemo)

        : "",

      additionalCoachFeedback:

        settings.includeMemos

          ? clean($("reportCoachFeedback")?.value)

          : "",

      additionalAthleteFeedback:

        settings.includeMemos

          ? clean($("reportAthleteFeedback")?.value)

          : "",

      interpretation: buildInterpretation(
        data,
        ski
      ),

      warnings

    };
  }


  /* =======================================================
     15. REPORT DOM BUILDER
  ======================================================= */

  function section(
    parent,
    title,
    pageBreak = false
  ) {

    const container = createElement(
      "section",
      `report-section${pageBreak ? " report-page-break" : ""}`
    );

    container.append(
      createElement("h2", "", title)
    );

    parent.append(container);

    return container;
  }

  function paragraph(parent, value, className = "") {

    const item = createElement(
      "p",
      className,
      textValue(value)
    );

    parent.append(item);

    return item;
  }

  function makeTable(parent, headings, rows) {

    const table = document.createElement("table");

    const head = document.createElement("thead");

    const header = document.createElement("tr");

    headings.forEach(label => {

      header.append(
        createElement("th", "", label)
      );
    });

    head.append(header);

    const body = document.createElement("tbody");

    rows.forEach(values => {

      const row = document.createElement("tr");

      values.forEach(value => {

        row.append(
          createElement(
            "td",
            "",
            textValue(value)
          )
        );
      });

      body.append(row);
    });

    table.append(head, body);

    parent.append(table);

    return table;
  }

  function keyValueTable(parent, rows) {

    return makeTable(
      parent,
      ["측정 항목", "결과"],
      rows
    );
  }

  function addKPI(parent, label, value) {

    const card = createElement(
      "div",
      "report-kpi"
    );

    card.append(

      createElement("span", "", label),

      createElement(
        "strong",
        "",
        textValue(value)
      )

    );

    parent.append(card);
  }

  function addFigure(parent, image, caption) {

    if (!safeImage(image)) return;

    const figure = document.createElement("figure");

    const img = document.createElement("img");

    img.src = image;
    img.alt = caption;

    figure.append(

      img,

      createElement("figcaption", "", caption)

    );

    parent.append(figure);
  }


  /* =======================================================
     16. PROFESSIONAL REPORT COVER
  ======================================================= */

  function renderCover(root, report) {

    const cover = createElement(
      "section",
      "report-cover"
    );

    cover.append(

      createElement(

        "div",

        "report-brand",

        "SILVER BIATHLON LAB PRO"

      ),

      createElement(

        "h1",

        "",

        "스포츠과학 종합 분석 리포트"

      ),

      createElement(

        "p",

        "",

        "NORDIC SKI BIOMECHANICS & MOTION ANALYSIS"

      ),

      createElement("h2", "", "")

    );

    const fields = [

      ["분석명", report.title],

      ["선수", report.profile?.name],

      ["주법", report.measurement?.technique],

      ["촬영 방향", report.measurement?.view],

      ["분석 날짜", report.date],

      ["리포트 ID", report.id]

    ];

    fields.forEach(([label, value]) => {

      paragraph(
        cover,
        `${label} : ${textValue(value)}`
      );
    });

    paragraph(

      cover,

      "움직임을 분석하고, 데이터로 성장하다."

    );

    root.append(cover);
  }


  /* =======================================================
     17. ATHLETE PROFILE SECTION
  ======================================================= */

  function renderProfile(root, report) {

    const parent = section(
      root,
      "01. 선수 프로필"
    );

    const athlete = report.profile || {};

    if (safeImage(athlete.photo)) {

      const image = document.createElement("img");

      image.className = "report-profile-photo";

      image.src = athlete.photo;

      image.alt = "선수 프로필";

      parent.append(image);
    }

    keyValueTable(parent, [

      ["선수명", athlete.name],

      ["소속", athlete.team],

      ["종목", athlete.sport],

      [
        "선수 경력",
        format(athlete.career, 0, "년")
      ],

      ["담당 지도자", athlete.coach]

    ]);
  }


  /* =======================================================
     18. MEASUREMENT INFORMATION
  ======================================================= */

  function renderMeasurement(root, report) {

    const parent = section(
      root,
      "02. 측정 환경 및 분석 조건"
    );

    const info = report.measurement || {};

    const terrain = {

      flat: "평지",
      uphill: "오르막",
      downhill: "내리막",
      mixed: "혼합 지형"

    };

    keyValueTable(parent, [

      ["분석 날짜", report.date],

      ["스키 주법", info.technique],

      ["촬영 방향", info.view],

      ["영상 소스", info.sourceType],

      ["분석 모드", info.quality],

      [
        "영상 해상도",
        info.width && info.height
          ? `${info.width} × ${info.height}`
          : "—"
      ],

      [
        "추정 영상 FPS",
        format(info.fps, 1, " FPS")
      ],

      [
        "영상 길이",
        format(info.duration, 2, "초")
      ],

      [
        "지형",
        terrain[info.terrain] || info.terrain
      ],

      [
        "기록된 경사각",
        format(info.slopeAngle, 1, "°")
      ]

    ]);
  }


  /* =======================================================
     19. EXECUTIVE SUMMARY
  ======================================================= */

  function renderSummary(root, report) {

    const parent = section(
      root,
      "03. 핵심 분석 요약"
    );

    const data = report.analytics || {};

    const ski = report.ski || {};

    const grid = createElement(
      "div",
      "report-kpis"
    );

    addKPI(
      grid,
      "유효 분석 프레임",
      format(data.validFrames, 0, "개")
    );

    addKPI(
      grid,
      "유효 프레임 비율",
      format(data.validity, 1, "%")
    );

    addKPI(

      grid,

      "평균 모델 신뢰도",

      finite(data.confidence)

        ? format(data.confidence * 100, 1, "%")

        : "—"

    );

    addKPI(
      grid,
      "연속 유효 데이터 시간",
      format(data.measuredTime, 2, "초")
    );

    addKPI(
      grid,
      "평균 관절 반복 주기",
      format(ski.cycleTime, 3, "초")
    );

    addKPI(
      grid,
      "분당 관절 반복 횟수",
      format(ski.cadence, 1, "회")
    );

    parent.append(grid);

    paragraph(

      parent,

      "반복 횟수는 관절 움직임의 반복 패턴에서 추정한 값입니다. 유효 프레임 비율과 모델 신뢰도는 계측 정확도를 직접 의미하지 않습니다.",

      "report-note"

    );
  }


  /* =======================================================
     20. JOINT ANGLE STATISTICS
  ======================================================= */

  function renderJointAngles(root, report) {

    const parent = section(

      root,

      "04. 관절각 정밀 분석",

      true

    );

    const joints = report.analytics?.joints || {};

    makeTable(

      parent,

      [

        "관절",

        "표본",

        "최소",

        "최대",

        "평균",

        "중앙값",

        "ROM",

        "SD"

      ],

      Object.entries(JOINT_NAMES)

        .map(([key, name]) => {

          const stats =
            joints[key]?.angleStats || {};

          return [

            name,

            stats.count ?? "—",

            format(stats.min, 1, "°"),

            format(stats.max, 1, "°"),

            format(stats.mean, 1, "°"),

            format(stats.median, 1, "°"),

            format(stats.rom, 1, "°"),

            format(stats.sd, 1, "°")

          ];

        })

    );

    paragraph(

      parent,

      "ROM: 영상에서 관측된 최대 각도와 최소 각도의 차이. SD: 표준편차. 관절각은 촬영 평면을 기준으로 계산한 추정값입니다.",

      "report-note"

    );
  }


  /* =======================================================
     21. ANGULAR VELOCITY & ACCELERATION
  ======================================================= */

  function renderKinematics(root, report) {

    const parent = section(
      root,
      "05. 운동학 수치 분석"
    );

    const joints =
      report.analytics?.joints || {};

    parent.append(
      createElement("h3", "", "관절 각속도")
    );

    makeTable(

      parent,

      [

        "관절",

        "최소(°/s)",

        "최대(°/s)",

        "평균(°/s)",

        "RMS(°/s)"

      ],

      Object.entries(JOINT_NAMES)

        .map(([key, name]) => {

          const stats =
            joints[key]?.velocityStats || {};

          return [

            name,

            format(stats.min),

            format(stats.max),

            format(stats.mean),

            format(stats.rms)

          ];
        })

    );

    parent.append(
      createElement("h3", "", "관절 각가속도")
    );

    makeTable(

      parent,

      [

        "관절",

        "최소(°/s²)",

        "최대(°/s²)",

        "평균(°/s²)",

        "RMS(°/s²)"

      ],

      Object.entries(JOINT_NAMES)

        .map(([key, name]) => {

          const stats =
            joints[key]?.accelerationStats || {};

          return [

            name,

            format(stats.min),

            format(stats.max),

            format(stats.mean),

            format(stats.rms)

          ];

        })

    );

    paragraph(

      parent,

      "각속도와 각가속도는 시간에 따른 관절각의 변화로부터 계산했습니다. 특히 각가속도는 추적 잡음과 프레임 간격의 영향을 크게 받습니다.",

      "report-note"

    );
  }


  /* =======================================================
     22. LEFT & RIGHT MOVEMENT COMPARISON
  ======================================================= */

  function renderSymmetry(root, report) {

    const parent = section(
      root,
      "06. 좌우 움직임 비교"
    );

    const labels = {

      knee: "무릎",

      hip: "고관절",

      ankle: "발목",

      elbow: "팔꿈치",

      shoulder: "어깨"

    };

    const symmetry =
      report.analytics?.symmetry || {};

    makeTable(

      parent,

      [

        "관절",

        "왼쪽 ROM",

        "오른쪽 ROM",

        "절대 차이",

        "상대 차이"

      ],

      Object.entries(symmetry)

        .map(([key, value]) => [

          labels[key] || key,

          format(value.leftROM, 1, "°"),

          format(value.rightROM, 1, "°"),

          format(value.difference, 1, "°"),

          format(value.percentage, 1, "%")

        ])

    );

    paragraph(

      parent,

      "좌우 움직임 차이는 스키 주법, 촬영 방향 및 개인의 동작 특성에 영향을 받습니다. 차이가 있다는 사실만으로 부상이나 잘못된 자세라고 판단하지 않습니다.",

      "report-note"

    );
  }


  /* =======================================================
     23. NORDIC SKI ANALYSIS
  ======================================================= */

  function renderSki(root, report) {

    const parent = section(

      root,

      "07. 스키 전문 운동학 분석",

      true

    );

    const ski = report.ski;

    if (!ski) {

      paragraph(
        parent,
        "스키 분석 데이터가 연결되지 않았습니다."
      );

      return;
    }

    keyValueTable(parent, [

      ["주법", ski.techniqueLabel],

      [
        "반복 검출 기준 관절",
        JOINT_NAMES[ski.cycleReferenceJoint] ||
        ski.cycleReferenceJoint
      ],

      ["검출 반복 수", ski.cycleCount],

      [
        "평균 반복 주기",
        format(ski.cycleTime, 3, "초")
      ],

      [
        "왼쪽 반복 시간",
        format(ski.leftCycleTime, 3, "초")
      ],

      [
        "오른쪽 반복 시간",
        format(ski.rightCycleTime, 3, "초")
      ],

      [
        "분당 반복 횟수",
        format(ski.cadence, 1, "회/분")
      ],

      [
        "반복 시간 표준편차",
        format(ski.cycleSD, 3, "초")
      ],

      [
        "반복 시간 변동계수",
        format(ski.cycleCV, 1, "%")
      ],

      [
        "좌우 반복 시간 상대 차이",
        format(ski.cycleDifference, 1, "%")
      ],

      [
        "골반 가로 이동 범위",
        format(ski.hipHorizontalRange, 2, "%")
      ],

      [
        "골반 세로 이동 범위",
        format(ski.hipVerticalRange, 2, "%")
      ],

      ["기록된 설질", ski.snowCondition]

    ]);

    paragraph(

      parent,

      "골반 움직임은 영상 크기 대비 좌표 변화량입니다. 실제 이동 거리, 추진력, 설면 접촉 시간 및 에너지 효율을 직접 측정한 값은 아닙니다.",

      "report-note"

    );
  }


  /* =======================================================
     24. SKI EQUIPMENT STATISTICS
  ======================================================= */

  function renderEquipment(root, report) {

    const parent = section(
      root,
      "08. 스키 및 폴 영상 측정"
    );

    const equipment =
      report.ski?.equipment || {};

    const labels = {

      leftSki: "왼쪽 스키",

      rightSki: "오른쪽 스키",

      leftPole: "왼쪽 폴",

      rightPole: "오른쪽 폴"

    };

    const rows = Object.entries(equipment)

      .filter(([, item]) => item.count > 0)

      .map(([key, item]) => [

        labels[key] || key,

        item.count,

        format(item.statistics?.min, 1, "°"),

        format(item.statistics?.max, 1, "°"),

        format(item.statistics?.mean, 1, "°"),

        format(item.statistics?.sd, 1, "°"),

        "수동 표시"

      ]);

    if (!rows.length) {

      paragraph(

        parent,

        "등록된 스키 및 폴 수동 측정 기록이 없습니다."

      );

      return;
    }

    makeTable(

      parent,

      [

        "장비",

        "표본",

        "최소",

        "최대",

        "평균",

        "SD",

        "측정 방식"

      ],

      rows

    );

    paragraph(

      parent,

      "장비 각도는 영상 평면에서 사용자가 직접 표시한 좌표를 기준으로 계산했습니다.",

      "report-note"

    );
  }


  /* =======================================================
     25. PROFESSIONAL CHART SECTION
  ======================================================= */

  function renderCharts(root, report) {

    if (!report.options?.includeCharts) return;

    const parent = section(

      root,

      "09. 전문 분석 그래프",

      true

    );

    const charts = report.charts || [];

    if (!charts.length) {

      paragraph(

        parent,

        "표시 가능한 그래프가 없습니다."

      );

      return;
    }

    charts.forEach((chart, index) => {

      parent.append(

        createElement(

          "h3",

          "",

          `${String(index + 1).padStart(2, "0")}. ${chart.title}`

        )

      );

      addFigure(
        parent,
        chart.image,
        chart.title
      );
    });
  }


  /* =======================================================
     26. ATHLETE POSTURE PHOTO REPORT
  ======================================================= */

  function renderCaptures(root, report) {

    if (!report.options?.includePhotos) return;

    const parent = section(

      root,

      "10. 자세분석 사진",

      true

    );

    const captures = report.captures || [];

    if (!captures.length) {

      paragraph(

        parent,

        "저장된 자세 사진이 없습니다. 영상 분석 화면에서 자세 사진을 캡처한 후 리포트를 다시 생성하세요."

      );
    }

    captures.forEach((capture, index) => {

      const title = [

        `장면 ${index + 1}`,

        capture.label,

        finite(capture.time)
          ? formatTime(capture.time)
          : ""

      ].filter(Boolean).join(" · ");

      parent.append(
        createElement("h3", "", title)
      );

      const gallery = createElement(
        "div",
        "report-gallery"
      );

      addFigure(
        gallery,
        capture.rawImage,
        "원본 자세 사진"
      );

      addFigure(
        gallery,
        capture.image,
        "관절 및 스켈레톤 분석 사진"
      );

      parent.append(gallery);

      if (capture.angles) {

        const rows = Object.entries(capture.angles)

          .filter(([, value]) => finite(value))

          .map(([key, value]) => [

            JOINT_NAMES[key] || key,

            format(value, 1, "°")

          ]);

        if (rows.length) {

          keyValueTable(parent, rows);
        }
      }

      if (finite(capture.confidence)) {

        paragraph(

          parent,

          `해당 장면 평균 모델 신뢰도: ` +

          format(capture.confidence * 100, 1, "%")

        );
      }
    });

    if (safeImage(report.motion3DImage)) {

      parent.append(

        createElement(

          "h3",

          "",

          "3D 디지털 모션 모델"

        )

      );

      addFigure(

        parent,

        report.motion3DImage,

        "골반 중심 기준 AI 추정 3D 스켈레톤"

      );

      paragraph(

        parent,

        "단일 영상에서 추정한 3D 모델을 회전하여 확인한 사진입니다. 실제 다중 카메라 계측 결과와는 다릅니다.",

        "report-note"

      );
    }
  }


  /* =======================================================
     27. HISTORICAL DEVELOPMENT REPORT
  ======================================================= */

  function renderComparison(root, report) {

    if (!report.options?.includeComparison) return;

    const parent = section(

      root,

      "11. 이전 측정 기록 비교"

    );

    const comparison = report.comparison;

    if (!comparison) {

      paragraph(

        parent,

        "동일 선수·주법·촬영 방향·분석 모드에 해당하는 이전 기록이 없습니다."

      );

      return;
    }

    paragraph(

      parent,

      `기준 측정: ${comparison.baselineDate} · ` +

      `현재 측정: ${comparison.currentDate}`

    );

    makeTable(

      parent,

      [

        "관절",

        "이전 ROM",

        "현재 ROM",

        "변화량"

      ],

      (comparison.joints || [])

        .map(item => [

          item.label,

          format(item.beforeROM, 1, "°"),

          format(item.afterROM, 1, "°"),

          signed(item.romChange, 1, "°")

        ])

    );

    makeTable(

      parent,

      ["반복 지표", "이전", "현재"],

      [

        [

          "평균 반복 주기",

          format(
            comparison.beforeCycleTime,
            3,
            "초"
          ),

          format(
            comparison.afterCycleTime,
            3,
            "초"
          )

        ],

        [

          "분당 반복 횟수",

          format(
            comparison.beforeCadence,
            1,
            "회"
          ),

          format(
            comparison.afterCadence,
            1,
            "회"
          )

        ]

      ]

    );

    paragraph(

      parent,

      "기록 변화량은 관측된 움직임의 차이를 나타냅니다. 증가 또는 감소 자체가 경기력 향상이나 악화를 의미하지는 않습니다.",

      "report-note"

    );
  }


  /* =======================================================
     28. TRAINING CONDITION REPORT
  ======================================================= */

  function renderTraining(root, report) {

    if (!report.options?.includeTraining) return;

    const parent = section(

      root,

      "12. 훈련 컨디션 및 심박수",

      true

    );

    const training = report.training || [];

    if (!training.length) {

      paragraph(

        parent,

        "이 분석 세션에 연결된 훈련 기록이 없습니다."

      );

      return;
    }

    training.forEach(record => {

      parent.append(

        createElement(

          "h3",

          "",

          `${record.date} · ${record.type}`

        )

      );

      keyValueTable(parent, [

        ["훈련 장소", record.location],

        [
          "훈련 시간",
          format(record.duration, 0, "분")
        ],

        ["감정 상태", record.mood],

        [
          "수면 시간",
          format(record.sleepHours, 1, "시간")
        ],

        [
          "피로도",
          format(record.fatigue, 0, "/10")
        ],

        [
          "집중도",
          format(record.focus, 0, "/10")
        ],

        [
          "운동 자각 강도",
          format(record.rpe, 0, "/10")
        ],

        [
          "평균 심박수",
          format(record.heartRate?.mean, 1, " bpm")
        ],

        [
          "최대 심박수",
          format(record.heartRate?.max, 0, " bpm")
        ],

        [
          "최소 심박수",
          format(record.heartRate?.min, 0, " bpm")
        ],

        [
          "심박수 표준편차",
          format(record.heartRate?.sd, 1, " bpm")
        ],

        [
          "유효 심박수 표본",
          record.heartRate?.count ?? "—"
        ]

      ]);

      if (report.options.includeMemos) {

        paragraph(
          parent,
          record.memo || "선수 메모 없음",
          "report-memo"
        );

        paragraph(
          parent,
          record.coachMemo || "지도자 메모 없음",
          "report-memo"
        );
      }
    });

    paragraph(

      parent,

      "컨디션 수치는 선수의 주관적 기록입니다. 심박수는 불러온 센서 데이터의 표본 통계이며 영상과 자동 시간 동기화된 결과는 아닙니다.",

      "report-note"

    );
  }


  /* =======================================================
     29. AUTOMATIC DESCRIPTIVE ANALYSIS
  ======================================================= */

  function renderInterpretation(root, report) {

    const parent = section(

      root,

      "13. 종합 분석 및 데이터 해석"

    );

    (report.interpretation || [])

      .forEach((message, index) => {

        paragraph(

          parent,

          `${index + 1}. ${message}`

        );

      });

    const limitations = new Set([

      ...(report.analytics?.measurementLimitations || []),

      ...(report.ski?.limitations || []),

      "영상 기반 분석은 의료 진단이나 운동 복귀 판단을 대체할 수 없습니다."

    ]);

    parent.append(
      createElement("h3", "", "측정상의 한계")
    );

    limitations.forEach(message => {

      paragraph(
        parent,
        message,
        "report-note"
      );

    });

    if (report.warnings?.length) {

      parent.append(
        createElement("h3", "", "시스템 안내")
      );

      report.warnings.forEach(message => {

        paragraph(parent, message);

      });
    }
  }


  /* =======================================================
     30. COACH & ATHLETE FEEDBACK
  ======================================================= */

  function renderFeedback(root, report) {

    if (!report.options?.includeMemos) return;

    const parent = section(

      root,

      "14. 선수 및 지도자 피드백"

    );

    const blocks = [

      ["분석 세션 선수 메모", report.athleteMemo],

      ["분석 세션 지도자 메모", report.coachMemo],

      [
        "추가 선수 피드백",
        report.additionalAthleteFeedback
      ],

      [
        "추가 지도자 피드백",
        report.additionalCoachFeedback
      ]

    ];

    blocks.forEach(([title, value]) => {

      parent.append(
        createElement("h3", "", title)
      );

      paragraph(

        parent,

        value || "작성된 내용이 없습니다.",

        "report-memo"

      );
    });

    const signatures = createElement(
      "div",
      "report-signature"
    );

    signatures.append(

      createElement("span", "", "선수 확인: __________"),

      createElement("span", "", "지도자 확인: __________")

    );

    parent.append(signatures);
  }


  /* =======================================================
     31. REPORT FOOTER
  ======================================================= */

  function renderFooter(root, report) {

    const footer = createElement(
      "footer",
      "report-footer"
    );

    paragraph(

      footer,

      "SILVER BIATHLON LAB PRO · SPORTS SCIENCE SYSTEM"

    );

    paragraph(

      footer,

      `Report ID: ${report.id} · Version ${report.version}`

    );

    paragraph(

      footer,

      `생성일: ${formatDate(report.createdAt)}`

    );

    paragraph(

      footer,

      "Developer: SILVER STAR"

    );

    paragraph(

      footer,

      "본 리포트는 영상 기반 스포츠과학 분석 자료이며 실험실 계측 결과 또는 의료 진단서가 아닙니다."

    );

    root.append(footer);
  }


  /* =======================================================
     32. COMPLETE REPORT RENDERER
  ======================================================= */

  function renderDocument(report) {

    const root = createElement(
      "article",
      "sbl-report"
    );

    root.dataset.reportId = report.id;

    renderCover(root, report);

    renderProfile(root, report);

    renderMeasurement(root, report);

    renderSummary(root, report);

    renderJointAngles(root, report);

    renderKinematics(root, report);

    renderSymmetry(root, report);

    renderSki(root, report);

    renderEquipment(root, report);

    renderCharts(root, report);

    renderCaptures(root, report);

    renderComparison(root, report);

    renderTraining(root, report);

    renderInterpretation(root, report);

    renderFeedback(root, report);

    renderFooter(root, report);

    return root;
  }

  function renderPreview(report) {

    if (!preview) return;

    preview.replaceChildren();

    preview.append(
      renderDocument(report)
    );

    setText(

      "reportStatus",

      `리포트 생성 완료 · 그래프 ${report.charts?.length || 0}개 · 자세 사진 ${report.captures?.length || 0}개`

    );

    events.emit("report:rendered", {
      reportId: report.id
    });
  }


  /* =======================================================
     33. REPORT GENERATION
  ======================================================= */

  async function generateReport(notify = true) {

    if (generating || saving) return null;

    const target = getTargetSession();

    if (!target) {

      ui.toast(
        "분석 기록을 선택하세요.",
        "warning"
      );

      return null;
    }

    generating = true;

    try {

      Object.assign(options, readOptions());

      ui.showLoading(

        "전문 리포트 생성",

        "분석 수치와 그래프를 정리하고 있습니다.",

        30

      );

      await new Promise(resolve =>
        requestAnimationFrame(resolve)
      );

      const report = buildReport(
        target,
        options
      );

      activeReport = report;

      ui.showLoading(

        "전문 리포트 생성",

        "리포트 문서를 구성하고 있습니다.",

        90

      );

      renderPreview(report);

      events.emit("report:generated", report);

      if (notify) {

        ui.toast(

          "스포츠과학 종합 리포트를 생성했습니다.",

          "success"

        );
      }

      return report;

    } catch (error) {

      activeReport = null;

      preview?.replaceChildren(

        createElement(

          "div",

          "empty-state",

          error.message || "리포트 생성 실패"

        )

      );

      ui.handleError(
        error,
        "리포트 생성 실패"
      );

      return null;

    } finally {

      generating = false;

      ui.hideLoading();
    }
  }


  /* =======================================================
     34. PRINT WINDOW ENGINE

     외부 PDF 라이브러리 대신 브라우저 인쇄 기능 사용.
     한글 글꼴, A4 레이아웃 및 페이지 분할 지원.
  ======================================================= */

  function printReport() {

    if (!activeReport) {

      ui.toast(

        "먼저 종합 리포트를 생성하세요.",

        "warning"

      );

      return false;
    }

    /*
      사용자 클릭으로 열린 별도 인쇄 창에서
      인쇄 또는 PDF 저장을 진행한다.
    */

    const printWindow = window.open(
      "",
      "_blank"
    );

    if (!printWindow) {

      ui.toast(

        "팝업이 차단되었습니다. 브라우저의 팝업 설정을 확인하세요.",

        "warning"

      );

      return false;
    }

    try {

      printWindow.opener = null;

      const doc = printWindow.document;

      doc.title =
        `SBL REPORT ${activeReport.date}`;

      doc.documentElement.lang = "ko";

      const meta = doc.createElement("meta");

      meta.name = "viewport";

      meta.content =
        "width=device-width, initial-scale=1";

      const style = doc.createElement("style");

      style.textContent = REPORT_CSS + `

        body {
          margin: 0;
          background: #e2e8f0;
          font-family: sans-serif;
        }

        .sbl-print-toolbar {
          position: sticky;
          top: 0;
          z-index: 100;
          background: #071b30;
          padding: 15px;
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .sbl-print-toolbar button {
          border: 0;
          background: #0284c7;
          color: white;
          padding: 10px 18px;
          border-radius: 6px;
          font-weight: bold;
          cursor: pointer;
        }
      `;

      doc.head.append(meta, style);

      const toolbar = doc.createElement("div");

      toolbar.className = "sbl-print-toolbar";

      const printButton = doc.createElement("button");

      printButton.textContent = "인쇄 / PDF 저장";

      printButton.disabled = true;

      const closeButton = doc.createElement("button");

      closeButton.textContent = "닫기";

      const help = doc.createElement("span");

      help.textContent = "A4 · 세로 방향";

      toolbar.append(
        printButton,
        closeButton,
        help
      );

      const reportNode = doc.importNode(

        renderDocument(activeReport),

        true

      );

      doc.body.replaceChildren(
        toolbar,
        reportNode
      );

      printButton.addEventListener("click", () => {

        printWindow.focus();

        printWindow.print();

      });

      closeButton.addEventListener("click", () => {

        printWindow.close();

      });

      const images = Array.from(
        reportNode.querySelectorAll("img")
      );

      Promise.allSettled(

        images.map(image => {

          if (typeof image.decode === "function") {

            return image.decode();
          }

          return Promise.resolve();
        })

      ).then(() => {

        printButton.disabled = false;

      });

      return true;

    } catch (error) {

      printWindow.close();

      ui.handleError(
        error,
        "인쇄 문서 생성 실패"
      );

      return false;
    }
  }


  /* =======================================================
     35. REPORT STORAGE
  ======================================================= */

  async function saveReport() {

    if (saving || generating) return false;

    if (!activeReport) {

      ui.toast(

        "먼저 리포트를 생성하세요.",

        "warning"

      );

      return false;
    }

    const storage = modules.get("storage");

    if (!storage?.saveReport) {

      ui.toast(

        "리포트 저장을 위해 storage.js가 필요합니다.",

        "warning"

      );

      return false;
    }

    saving = true;

    const report = activeReport;

    try {

      await storage.saveReport(report);

      await database.refresh();

      renderHistory();

      events.emit("report:saved", report);

      ui.toast(

        "전문 리포트를 기기 내부에 저장했습니다.",

        "success"

      );

      return true;

    } catch (error) {

      ui.handleError(
        error,
        "리포트 저장 실패"
      );

      return false;

    } finally {

      saving = false;
    }
  }


  /* =======================================================
     36. SAVED REPORT MANAGEMENT
  ======================================================= */

  function openSavedReport(id) {

    const report = state.reports.find(
      item => item.id === id
    );

    if (!report) {

      ui.toast(
        "리포트를 찾을 수 없습니다.",
        "warning"
      );

      return false;
    }

    if (!report.analytics || !report.profile) {

      ui.toast(

        "지원하지 않는 리포트 형식입니다.",

        "warning"

      );

      return false;
    }

    activeReport = report;

    renderPreview(report);

    preview?.scrollIntoView({

      behavior: "smooth",

      block: "start"

    });

    return true;
  }

  async function deleteReport(id) {

    if (saving) return false;

    const storage = modules.get("storage");

    if (!storage?.deleteReport) return false;

    const report = state.reports.find(
      item => item.id === id
    );

    if (!report) return false;

    saving = true;

    try {

      const approved = await ui.confirmAction(

        `"${report.title}" 리포트를 삭제할까요? 원본 분석 기록은 삭제하지 않습니다.`

      );

      if (!approved) return false;

      await storage.deleteReport(id);

      if (activeReport?.id === id) {

        activeReport = null;

        renderEmptyPreview();
      }

      await database.refresh();

      renderHistory();

      events.emit("report:deleted", { id });

      ui.toast(
        "리포트를 삭제했습니다.",
        "success"
      );

      return true;

    } catch (error) {

      ui.handleError(
        error,
        "리포트 삭제 실패"
      );

      return false;

    } finally {

      saving = false;
    }
  }


  /* =======================================================
     37. REPORT HISTORY TABLE
  ======================================================= */

  function renderHistory() {

    if (!history) return;

    history.replaceChildren();

    history.append(

      createElement(

        "h3",

        "",

        "저장된 전문 리포트"

      )

    );

    const records = state.reports

      .slice()

      .sort((a, b) =>

        String(b.createdAt || "").localeCompare(

          String(a.createdAt || "")

        )

      );

    if (!records.length) {

      history.append(

        createElement(

          "div",

          "empty-state",

          "저장된 리포트가 없습니다."

        )

      );

      return;
    }

    records

      .slice(0, CONFIG.maximumHistory)

      .forEach(report => {

        const item = createElement(
          "div",
          "session-item"
        );

        const content = createElement("div");

        content.append(

          createElement(

            "strong",

            "",

            report.title || "전문 리포트"

          ),

          createElement(

            "p",

            "muted",

            [

              report.date,

              report.profile?.name || "비공개",

              report.measurement?.technique || "기타"

            ].join(" · ")

          )

        );

        const toolbar = createElement(
          "div",
          "toolbar"
        );

        toolbar.append(

          button(

            `open-report-${report.id}`,

            "열기",

            () => openSavedReport(report.id)

          ),

          button(

            `print-report-${report.id}`,

            "PDF",

            () => {

              if (openSavedReport(report.id)) {

                printReport();

              }
            }

          ),

          button(

            `delete-report-${report.id}`,

            "삭제",

            () => deleteReport(report.id)

          )

        );

        item.append(content, toolbar);

        history.append(item);

      });

    history.append(

      createElement(

        "p",

        "muted",

        `전체 ${records.length}개 · 최대 ${CONFIG.maximumHistory}개 표시`

      )

    );
  }


  /* =======================================================
     38. CSV EXPORT
  ======================================================= */

  function exportCSV() {

    /*
      현재 표시 중인 리포트의 원본 세션을 찾는다.
      다른 세션의 데이터를 잘못 출력하지 않는다.
    */

    const current = session.get();

    const target = activeReport

      ? (

          current.id === activeReport.sessionId

            ? current

            : state.sessions.find(

                item => item.id === activeReport.sessionId

              )

        )

      : getTargetSession();

    if (!target?.frames?.length) {

      ui.toast(

        "출력 가능한 원본 측정 기록이 없습니다.",

        "warning"

      );

      return false;
    }

    if (

      activeReport &&

      target.revision !== activeReport.sourceRevision

    ) {

      ui.toast(

        "리포트 생성 이후 원본 기록이 변경되었습니다. 리포트를 다시 생성하세요.",

        "warning"

      );

      return false;
    }

    const analytics = modules.get("analytics");

    if (!analytics?.createCSV) return false;

    downloadFile(

      analytics.createCSV(target),

      `SBL-measurement-${target.date || localDate()}.csv`,

      "text/csv;charset=utf-8"

    );

    return true;
  }


  /* =======================================================
     39. REPORT RESET & REFRESH
  ======================================================= */

  function renderEmptyPreview() {

    preview?.replaceChildren(

      createElement(

        "div",

        "empty-state",

        "분석 기록을 선택하고 종합 리포트를 생성하세요."

      )

    );
  }

  function reset() {

    activeReport = null;

    renderEmptyPreview();
  }

  function refresh() {

    populateSessions();

    renderHistory();

    if (!activeReport) {

      renderEmptyPreview();

    }
  }


  /* =======================================================
     40. USER INTERFACE EVENTS
  ======================================================= */

  function bindEvents() {

    $("reportSession")?.addEventListener(

      "change",

      reset

    );

    $("reportAthlete")?.addEventListener(

      "change",

      () => {

        populateSessions();

        reset();

      }

    );

    [

      "reportIncludeIdentity",

      "reportIncludePhotos",

      "reportIncludeCharts",

      "reportIncludeComparison",

      "reportIncludeTraining",

      "reportIncludeMemos",

      "reportCoachFeedback",

      "reportAthleteFeedback"

    ].forEach(id => {

      $(id)?.addEventListener("change", () => {

        if (!activeReport) return;

        activeReport = null;

        preview?.replaceChildren(

          createElement(

            "div",

            "empty-state",

            "리포트 설정이 변경되었습니다. 리포트를 다시 생성하세요."

          )

        );

      });

    });
  }


  /* =======================================================
     41. APPLICATION EVENT INTEGRATION
  ======================================================= */

  events.on("report:requested", detail => {

    context.navigation.goToPage("report");

    const target = state.sessions.find(

      item => item.id === detail?.sessionId

    );

    if (target) {

      setValue("reportAthlete", target.athleteId);

    }

    populateSessions();

    setValue(
      "reportSession",
      detail?.sessionId || ""
    );

    return generateReport(false);
  });

  events.on("report:athlete-selected", detail => {

    setValue(
      "reportAthlete",
      detail?.athleteId || ""
    );

    populateSessions();

    reset();
  });

  events.on("database:updated", () => {

    populateSessions();

    renderHistory();

  });

  events.on("session:saved", populateSessions);

  events.on("session:deleted", populateSessions);

  events.on("session:reset", reset);

  events.on("session:loaded", reset);

  events.on("page:changed", detail => {

    if (detail.page === "report") {

      refresh();

    }
  });

  events.on("app:ready", refresh);


  /* =======================================================
     42. SYSTEM DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    return {

      engine: "Professional Science Report",

      version: REPORT_VERSION,

      generating,

      saving,

      activeReportId: activeReport?.id || null,

      savedReports: state.reports.length,

      chartCount: activeReport?.charts?.length || 0,

      captureCount: activeReport?.captures?.length || 0,

      includesTraining:
        activeReport?.options?.includeTraining || false,

      includesPrivateMemos:
        activeReport?.options?.includeMemos || false,

      outputMode: "Browser Print / PDF",

      pageFormat: "A4",

      storageReady: Boolean(
        modules.get("storage")?.saveReport
      )

    };
  }


  /* =======================================================
     43. MODULE INITIALIZATION
  ======================================================= */

  buildControls();

  bindEvents();

  refresh();

  console.info(

    "[SBL PRO] PROFESSIONAL REPORT ENGINE READY"

  );


  /* =======================================================
     44. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    buildReport,

    generateReport,

    renderDocument,

    renderPreview,

    printReport,

    exportPDF: printReport,

    exportCSV,

    saveReport,

    openSavedReport,

    deleteReport,

    renderHistory,

    populateSessions,

    refresh,

    reset,

    getDiagnostics,

    getActiveReport: () => activeReport

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   PROFESSIONAL SCIENCE REPORT ENGINE
   VERSION 1.0.0
========================================================= */