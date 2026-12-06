
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 08 : ski.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   NORDIC SKI BIOMECHANICS ENGINE
========================================================= */

const TECHNIQUES = Object.freeze({
  v1: "V1 · 오프셋",
  v2: "V2 · 원스케이트",
  v2a: "V2 Alternate",
  "double-pole": "더블 폴링",
  glide: "활주",
  static: "정적 자세",
  auto: "미분류",
  other: "기타"
});

const EQUIPMENT = Object.freeze({
  leftSki: {
    label: "왼쪽 스키",
    color: "#38BDF8"
  },
  rightSki: {
    label: "오른쪽 스키",
    color: "#34D399"
  },
  leftPole: {
    label: "왼쪽 폴",
    color: "#FBBF24"
  },
  rightPole: {
    label: "오른쪽 폴",
    color: "#F472B6"
  }
});

const CONFIG = Object.freeze({
  minimumFrames: 10,
  minimumCycleTime: 0.35,
  maximumCycleTime: 5,
  minimumAmplitude: 12,
  maximumFrameGap: 0.3,
  smoothingWindow: 0.12,
  chartPointLimit: 450,
  maximumEquipmentRecords: 2000
});


/* =========================================================
   01. STATISTICAL UTILITIES
========================================================= */

function finite(value) {
  return typeof value === "number" &&
    Number.isFinite(value);
}

function mean(values) {
  const data = values.filter(finite);

  if (!data.length) return null;

  return data.reduce(
    (sum, value) => sum + value,
    0
  ) / data.length;
}

function median(values) {
  const data = values
    .filter(finite)
    .sort((a, b) => a - b);

  if (!data.length) return null;

  const middle = Math.floor(data.length / 2);

  return data.length % 2
    ? data[middle]
    : (data[middle - 1] + data[middle]) / 2;
}

function standardDeviation(values) {
  const data = values.filter(finite);
  const average = mean(data);

  if (data.length < 2 || average === null) {
    return null;
  }

  return Math.sqrt(
    data.reduce(
      (sum, value) =>
        sum + (value - average) ** 2,
      0
    ) / (data.length - 1)
  );
}

function coefficientOfVariation(values) {
  const average = mean(values);
  const deviation = standardDeviation(values);

  if (
    !finite(average) ||
    !finite(deviation) ||
    Math.abs(average) < 0.000001
  ) {
    return null;
  }

  return deviation / Math.abs(average) * 100;
}

function summarize(values) {
  const data = values.filter(finite);

  if (!data.length) {
    return {
      count: 0,
      min: null,
      max: null,
      mean: null,
      median: null,
      rom: null,
      sd: null,
      cv: null
    };
  }

  let min = Infinity;
  let max = -Infinity;

  data.forEach(value => {
    min = Math.min(min, value);
    max = Math.max(max, value);
  });

  return {
    count: data.length,
    min,
    max,
    mean: mean(data),
    median: median(data),
    rom: data.length >= 2 ? max - min : null,
    sd: standardDeviation(data),
    cv: coefficientOfVariation(data)
  };
}

function relativeDifference(left, right) {
  if (!finite(left) || !finite(right)) {
    return null;
  }

  const denominator =
    (Math.abs(left) + Math.abs(right)) / 2;

  if (denominator < 0.000001) {
    return null;
  }

  return Math.abs(left - right) /
    denominator * 100;
}

function getOrderedFrames(session) {
  return (session.frames || [])
    .filter(frame =>
      finite(frame?.time) && frame.time >= 0
    )
    .slice()
    .sort((a, b) => a.time - b.time)
    .filter((frame, index, array) =>
      index === 0 ||
      frame.time !== array[index - 1].time
    );
}

function validFrames(session) {
  return getOrderedFrames(session)
    .filter(frame => frame.valid === true);
}


/* =========================================================
   02. CONTINUOUS TIME SERIES
========================================================= */

function buildSegments(frames, joint) {
  const segments = [];

  let current = [];

  function flush() {
    if (current.length >= CONFIG.minimumFrames) {
      segments.push(current);
    }

    current = [];
  }

  frames.forEach(frame => {
    const value = frame.angles?.[joint];

    if (
      !frame.valid ||
      !finite(value)
    ) {
      flush();
      return;
    }

    const previous = current[current.length - 1];

    if (
      previous &&
      (
        frame.time <= previous.time ||
        frame.time - previous.time >
          CONFIG.maximumFrameGap
      )
    ) {
      flush();
    }

    current.push({
      time: frame.time,
      value,
      frameId: frame.id
    });
  });

  flush();

  return segments;
}

function smoothSeries(series) {
  const radius = CONFIG.smoothingWindow / 2;

  let left = 0;
  let right = 0;
  let sum = 0;

  return series.map(point => {

    while (
      right < series.length &&
      series[right].time <= point.time + radius
    ) {
      sum += series[right].value;
      right++;
    }

    while (
      left < right &&
      series[left].time < point.time - radius
    ) {
      sum -= series[left].value;
      left++;
    }

    return {
      ...point,
      value: right > left
        ? sum / (right - left)
        : point.value
    };
  });
}


/* =========================================================
   03. REPETITIVE MOTION DETECTION

   관절각 반복 패턴을 검출한다.

   스키의 실제 접촉·추진력·폴 체킹 시점은
   관절각만으로 확정하지 않는다.
========================================================= */

function detectCycles(frames, joint) {
  const segments = buildSegments(frames, joint);

  const cycles = [];
  const peaks = [];
  const smoothed = [];

  segments.forEach(segment => {

    const series = smoothSeries(segment);

    smoothed.push(...series);

    const candidates = [];

    for (let i = 1; i < series.length - 1; i++) {

      if (
        series[i].value >= series[i - 1].value &&
        series[i].value > series[i + 1].value
      ) {
        candidates.push(i);
      }

    }

    const selected = [];

    candidates.forEach(index => {

      const previous = selected[selected.length - 1];

      if (previous === undefined) {
        selected.push(index);
        return;
      }

      const gap =
        series[index].time - series[previous].time;

      if (gap < CONFIG.minimumCycleTime) {

        if (
          series[index].value >
          series[previous].value
        ) {
          selected[selected.length - 1] = index;
        }

        return;
      }

      selected.push(index);
    });

    selected.forEach(index => {
      peaks.push({
        time: series[index].time,
        value: series[index].value,
        frameId: series[index].frameId
      });
    });

    for (let i = 1; i < selected.length; i++) {

      const startIndex = selected[i - 1];
      const endIndex = selected[i];

      const start = series[startIndex];
      const end = series[endIndex];

      const duration = end.time - start.time;

      if (
        duration < CONFIG.minimumCycleTime ||
        duration > CONFIG.maximumCycleTime
      ) {
        continue;
      }

      let valleyIndex = startIndex;

      for (
        let j = startIndex;
        j <= endIndex;
        j++
      ) {
        if (
          series[j].value <
          series[valleyIndex].value
        ) {
          valleyIndex = j;
        }
      }

      const valley = series[valleyIndex];

      const amplitude =
        Math.min(start.value, end.value) -
        valley.value;

      if (amplitude < CONFIG.minimumAmplitude) {
        continue;
      }

      cycles.push({
        joint,

        start: start.time,
        end: end.time,
        duration,

        amplitude,

        minimumAngle: valley.value,

        peakAngle:
          Math.max(start.value, end.value),

        turningTime: valley.time,

        decreasingDuration:
          valley.time - start.time,

        increasingDuration:
          end.time - valley.time,

        method: "joint-angle-peak-to-peak"
      });

    }

  });

  const durations = cycles.map(
    cycle => cycle.duration
  );

  const averageDuration = mean(durations);

  return {
    joint,
    cycles,
    peaks,
    smoothed,

    count: cycles.length,

    averageDuration,

    medianDuration: median(durations),

    cadence:
      finite(averageDuration) &&
      averageDuration > 0
        ? 60 / averageDuration
        : null,

    sd: standardDeviation(durations),

    cv: coefficientOfVariation(durations)
  };
}


/* =========================================================
   04. JOINT BIOMECHANICS
========================================================= */

function calculateJointStatistics(frames) {
  const names = [
    "leftKnee",
    "rightKnee",
    "leftHip",
    "rightHip",
    "leftAnkle",
    "rightAnkle",
    "leftElbow",
    "rightElbow",
    "leftShoulder",
    "rightShoulder",
    "trunk",
    "pelvis"
  ];

  const result = {};

  names.forEach(name => {

    result[name] = summarize(
      frames.map(frame => frame.angles?.[name])
    );

  });

  return result;
}

function calculateSymmetry(stats) {
  const joints = [
    "Knee",
    "Hip",
    "Ankle",
    "Elbow",
    "Shoulder"
  ];

  const result = {};

  joints.forEach(name => {

    const left = stats[`left${name}`]?.rom;

    const right = stats[`right${name}`]?.rom;

    result[name.toLowerCase()] = {

      leftROM: left ?? null,

      rightROM: right ?? null,

      difference:
        finite(left) && finite(right)
          ? Math.abs(left - right)
          : null,

      relativeDifference:
        relativeDifference(left, right)

    };

  });

  return result;
}


/* =========================================================
   05. HIP TRAJECTORY ANALYSIS
========================================================= */

function calculateHipMotion(frames) {
  const points = frames
    .filter(frame =>
      frame.hipCenter &&
      finite(frame.hipCenter.x) &&
      finite(frame.hipCenter.y)
    )
    .map(frame => ({
      time: frame.time,
      x: frame.hipCenter.x,
      y: frame.hipCenter.y
    }));

  if (!points.length) {

    return {
      points: [],
      horizontalRange: null,
      verticalRange: null,
      horizontalSD: null,
      verticalSD: null,
      unit: "% of image dimension"
    };

  }

  const horizontal = summarize(
    points.map(point => point.x * 100)
  );

  const vertical = summarize(
    points.map(point => point.y * 100)
  );

  return {

    points,

    horizontalRange: horizontal.rom,

    verticalRange: vertical.rom,

    horizontalSD: horizontal.sd,

    verticalSD: vertical.sd,

    unit: "% of image dimension",

    interpretation:
      "영상 좌표 기준 골반 중심 변화량"

  };
}


/* =========================================================
   06. EQUIPMENT MARKING GEOMETRY
========================================================= */

function equipmentAngle(a, b, width, height) {

  if (
    !a || !b ||
    !finite(width) ||
    !finite(height) ||
    width <= 0 ||
    height <= 0
  ) return null;

  const dx = (b.x - a.x) * width;
  const dy = (b.y - a.y) * height;

  if (Math.hypot(dx, dy) < 3) {
    return null;
  }

  return Math.atan2(
    Math.abs(dy),
    Math.abs(dx)
  ) * 180 / Math.PI;
}

function summarizeEquipment(records = []) {

  const result = {};

  Object.keys(EQUIPMENT).forEach(key => {

    const items = records
      .filter(record =>
        record.type === key &&
        record.method === "manual" &&
        finite(record.angle)
      )
      .sort((a, b) => a.time - b.time);

    result[key] = {
      count: items.length,
      samples: items.map(item => ({
        time: item.time,
        value: item.angle
      })),
      statistics: summarize(
        items.map(item => item.angle)
      ),
      method: "manual-image-plane"
    };

  });

  return result;
}


/* =========================================================
   07. MAIN SKI ANALYSIS ENGINE
========================================================= */

export function analyzeSession(
  current,
  options = {}
) {

  const allFrames = getOrderedFrames(current);

  const frames = validFrames(current);

  const jointStats =
    calculateJointStatistics(frames);

  const symmetry =
    calculateSymmetry(jointStats);

  const hipMotion =
    calculateHipMotion(frames);

  const technique =
    options.technique || current.technique || "other";

  /*
    더블 폴링은 팔꿈치 관절각 반복을 사용하고,
    나머지 주법은 무릎 관절각 반복을 사용한다.

    이는 전체 스키 주기의 직접 측정이 아니라
    대표 관절각 반복의 추정값이다.
  */

  const cycleJoint =
    technique === "double-pole"
      ? "Elbow"
      : "Knee";

  const supportsCycles = ![
    "glide",
    "static"
  ].includes(technique);

  const left = detectCycles(
    supportsCycles ? allFrames : [],
    `left${cycleJoint}`
  );

  const right = detectCycles(
    supportsCycles ? allFrames : [],
    `right${cycleJoint}`
  );

  const reference =
    left.count >= right.count
      ? left
      : right;

  const validRatio =
    allFrames.length > 0
      ? frames.length / allFrames.length * 100
      : null;

  const first = allFrames[0]?.time;

  const last =
    allFrames[allFrames.length - 1]?.time;

  const measuredDuration =
    finite(first) && finite(last)
      ? last - first
      : 0;

  const cycleDifference = relativeDifference(
    left.averageDuration,
    right.averageDuration
  );

  return {

    version: "1.0.0",

    technique,

    techniqueLabel:
      TECHNIQUES[technique] || "기타",

    terrain: options.terrain || "flat",

    slopeAngle: options.slopeAngle ?? null,

    snowCondition:
      options.snowCondition || "",

    totalFrames: allFrames.length,

    validFrames: frames.length,

    validity: validRatio,

    measuredDuration,

    confidence: mean(
      frames.map(frame => frame.confidence)
    ),

    cycleTime: reference.averageDuration,

    cadence: reference.cadence,

    cycleCount: reference.count,

    cycleSD: reference.sd,

    cycleCV: reference.cv,

    cycleDifference,

    /*
      호환용 필드.
      symmetryScore 등의 성능 점수는 생성하지 않는다.
    */

    consistency: reference.cv,

    symmetry: cycleDifference,

    cycleMethod: "estimated-joint-angle-period",

    cycleReferenceJoint: reference.joint,

    leftCycle: left,

    rightCycle: right,

    jointStats,

    jointSymmetry: symmetry,

    hipMotion,

    equipment:
      summarizeEquipment(current.equipment || []),

    phases: reference.cycles,

    limitations: [

      "반복 주기는 관절각의 반복 패턴에서 추정했습니다.",

      "골반 궤적은 카메라 영상 좌표 기준입니다.",

      "실제 이동 거리 및 지면반력은 직접 측정하지 않습니다.",

      "스키와 폴 각도는 수동 표시된 영상 평면 각도입니다.",

      "촬영 방향, 경사, 가림 및 영상 품질에 따라 측정값이 달라질 수 있습니다."

    ]

  };
}


/* =========================================================
   08. MODULE INITIALIZATION
========================================================= */

export async function init(context) {

  const {
    state,
    events,
    utils,
    ui,
    session,
    modules
  } = context;

  const {
    $,
    uid,
    clamp,
    setText,
    setValue,
    createElement,
    formatTime
  } = utils;

  const skiPage = $("page-ski");

  if (!skiPage) {
    throw new Error("스키 분석 화면을 찾을 수 없습니다.");
  }

  let result = null;

  let equipmentVideo = null;
  let equipmentCanvas = null;
  let equipmentCtx = null;
  let equipmentSlider = null;
  let equipmentType = null;
  let equipmentStatus = null;
  let equipmentList = null;

  let equipmentURL = null;
  let equipmentBlob = null;

  let pendingPoints = [];

  let equipmentLoading = false;

  let refreshFrame = null;

  let cameraEquipmentCanvas = null;

  const charts = new Map();


  /* =======================================================
     09. DISPLAY UTILITIES
  ======================================================= */

  function format(value, digits = 1, unit = "") {
    return finite(value)
      ? `${value.toFixed(digits)}${unit}`
      : "--";
  }

  function visible() {
    return state.currentPage === "ski";
  }

  function getOptions() {

    const slope = $("slopeAngle")?.value;

    const slopeAngle =
      slope !== undefined &&
      slope !== "" &&
      finite(Number(slope)) &&
      Math.abs(Number(slope)) <= 45
        ? Number(slope)
        : null;

    return {

      technique:
        $("skiTechnique")?.value ||
        session.get().technique ||
        "other",

      terrain:
        $("terrainType")?.value || "flat",

      slopeAngle,

      snowCondition:
        $("snowCondition")?.value || ""

    };
  }

  function syncSessionSettings() {

    const current = session.get();

    const saved = current.metadata?.skiSettings || {};

    const technique =
      saved.technique || current.technique;

    const select = $("skiTechnique");

    if (
      select &&
      Array.from(select.options).some(
        option => option.value === technique
      )
    ) {
      select.value = technique;
    } else if (select) {
      select.value = "other";
    }

    setValue("terrainType", saved.terrain || "flat");

    setValue("slopeAngle", saved.slopeAngle ?? "");

    setValue("snowCondition", saved.snowCondition || "");

  }


  /* =======================================================
     10. CANVAS CHART ENGINE
  ======================================================= */

  function prepareChart(id) {

    const canvas = $(id);

    if (!canvas) return null;

    const width = canvas.parentElement?.clientWidth || 0;
    const height = canvas.parentElement?.clientHeight || 260;

    if (width < 80 || height < 80) return null;

    const ratio = Math.min(
      window.devicePixelRatio || 1,
      2
    );

    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");

    if (!ctx) return null;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    ctx.clearRect(0, 0, width, height);

    const style = getComputedStyle(canvas);

    const chart = {
      canvas,
      ctx,
      width,
      height,
      colors: {
        text:
          style.getPropertyValue("--text").trim() ||
          "#EDF5FF",
        muted:
          style.getPropertyValue("--muted").trim() ||
          "#8296AE",
        grid:
          style.getPropertyValue("--border").trim() ||
          "#334155"
      }
    };

    charts.set(id, chart);

    return chart;
  }

  function emptyChart(chart, message) {

    const { ctx, width, height, colors } = chart;

    ctx.fillStyle = colors.muted;
    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";

    ctx.fillText(
      message,
      width / 2,
      height / 2
    );
  }

  function samplePoints(points, max = CONFIG.chartPointLimit) {

    if (points.length <= max) {
      return points;
    }

    const step = Math.ceil(points.length / max);

    return points.filter(
      (_, index) =>
        index % step === 0 ||
        index === points.length - 1
    );
  }


  /* =======================================================
     11. TIME SERIES CHART
  ======================================================= */

  function drawSeriesChart(
    id,
    datasets,
    unit = "°",
    fixedMaximum = null
  ) {

    const chart = prepareChart(id);

    if (!chart) return;

    const {
      ctx,
      width,
      height,
      colors
    } = chart;

    const all = datasets.flatMap(dataset =>
      dataset.points.filter(point =>
        finite(point.time) &&
        finite(point.value)
      )
    );

    if (!all.length) {

      emptyChart(chart, "유효한 측정 데이터가 없습니다.");

      return;
    }

    const pad = {
      left: 48,
      right: 16,
      top: 48,
      bottom: 38
    };

    const plotWidth =
      width - pad.left - pad.right;

    const plotHeight =
      height - pad.top - pad.bottom;

    let start = Infinity;
    let end = -Infinity;

    let min = Infinity;
    let max = -Infinity;

    all.forEach(point => {
      start = Math.min(start, point.time);
      end = Math.max(end, point.time);
      min = Math.min(min, point.value);
      max = Math.max(max, point.value);
    });

    if (fixedMaximum !== null) {

      min = Math.min(0, min);

      max = Math.max(fixedMaximum, max);

    } else {

      const margin =
        Math.max(0.5, (max - min) * 0.1);

      min -= margin;
      max += margin;
    }

    if (end <= start) end = start + 1;
    if (max <= min) max = min + 1;

    const x = time =>
      pad.left +
      (time - start) / (end - start) * plotWidth;

    const y = value =>
      pad.top + plotHeight -
      (value - min) / (max - min) * plotHeight;

    ctx.font = "10px sans-serif";

    for (let i = 0; i <= 4; i++) {

      const value = min + (max - min) * i / 4;

      const py = y(value);

      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;

      ctx.beginPath();
      ctx.moveTo(pad.left, py);
      ctx.lineTo(width - pad.right, py);
      ctx.stroke();

      ctx.fillStyle = colors.muted;
      ctx.textAlign = "right";

      ctx.fillText(
        `${value.toFixed(1)}${unit}`,
        pad.left - 5,
        py + 3
      );

      const time =
        start + (end - start) * i / 4;

      ctx.textAlign = "center";

      ctx.fillText(
        `${time.toFixed(1)}s`,
        x(time),
        height - 13
      );
    }

    datasets.forEach((dataset, datasetIndex) => {

      const data = samplePoints(dataset.points);

      ctx.strokeStyle = dataset.color;
      ctx.fillStyle = dataset.color;
      ctx.lineWidth = 2;

      let previous = null;

      ctx.beginPath();

      data.forEach(point => {

        if (
          !finite(point.time) ||
          !finite(point.value)
        ) {

          previous = null;

          return;
        }

        const px = x(point.time);
        const py = y(point.value);

        if (
          !previous ||
          point.time - previous.time >
            (dataset.maximumGap ?? 0.5)
        ) {

          ctx.moveTo(px, py);

        } else {

          ctx.lineTo(px, py);
        }

        previous = point;
      });

      ctx.stroke();

      data.forEach(point => {

        if (
          !finite(point.time) ||
          !finite(point.value)
        ) return;

        if (dataset.pointsOnly || data.length < 30) {

          ctx.beginPath();

          ctx.arc(
            x(point.time),
            y(point.value),
            3,
            0,
            Math.PI * 2
          );

          ctx.fill();
        }
      });

      const lx = 12 + (datasetIndex % 2) *
        (width / 2);

      const ly = 10 +
        Math.floor(datasetIndex / 2) * 16;

      ctx.fillRect(lx, ly, 10, 10);

      ctx.fillStyle = colors.muted;
      ctx.textAlign = "left";

      ctx.fillText(
        dataset.label,
        lx + 15,
        ly + 9
      );
    });

    /*
      그래프 클릭 시 해당 시간으로 이동한다.
    */

    chart.canvas.onclick = event => {

      const rect =
        chart.canvas.getBoundingClientRect();

      const position =
        (event.clientX - rect.left) *
        width / rect.width;

      const time = start +
        clamp(
          (position - pad.left) / plotWidth,
          0,
          1
        ) * (end - start);

      if (
        $("syncCharts")?.checked &&
        modules.get("camera")?.getSourceType?.() === "file"
      ) {

        modules.get("camera")?.seekTo?.(time);

        ui.toast(
          `영상 위치: ${formatTime(time)}`,
          "info"
        );
      }
    };
  }


  /* =======================================================
     12. LEFT / RIGHT COMPARISON BAR CHART
  ======================================================= */

  function drawBalanceChart() {

    const chart = prepareChart("skiBalanceChart");

    if (!chart) return;

    const {
      ctx,
      width,
      height,
      colors
    } = chart;

    if (!result) {
      emptyChart(chart, "분석 데이터가 없습니다.");
      return;
    }

    const data = [

      {
        label: "무릎",
        left: result.jointStats.leftKnee.rom,
        right: result.jointStats.rightKnee.rom
      },

      {
        label: "고관절",
        left: result.jointStats.leftHip.rom,
        right: result.jointStats.rightHip.rom
      },

      {
        label: "발목",
        left: result.jointStats.leftAnkle.rom,
        right: result.jointStats.rightAnkle.rom
      },

      {
        label: "팔꿈치",
        left: result.jointStats.leftElbow.rom,
        right: result.jointStats.rightElbow.rom
      },

      {
        label: "어깨",
        left: result.jointStats.leftShoulder.rom,
        right: result.jointStats.rightShoulder.rom
      }

    ];

    const values = data.flatMap(
      item => [item.left, item.right]
    ).filter(finite);

    if (!values.length) {

      emptyChart(chart, "유효한 관절각 데이터가 없습니다.");

      return;
    }

    const max = Math.max(
      20,
      Math.ceil(Math.max(...values) / 20) * 20
    );

    const left = 38;
    const right = 15;
    const top = 38;
    const bottom = 35;

    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;

    ctx.font = "10px sans-serif";

    for (let i = 0; i <= 4; i++) {

      const value = max * i / 4;

      const y = top +
        plotHeight -
        value / max * plotHeight;

      ctx.strokeStyle = colors.grid;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - right, y);
      ctx.stroke();

      ctx.fillStyle = colors.muted;
      ctx.textAlign = "right";

      ctx.fillText(
        `${value.toFixed(0)}°`,
        left - 4,
        y + 3
      );
    }

    const groupWidth = plotWidth / data.length;

    const barWidth = Math.min(
      25,
      groupWidth * 0.31
    );

    data.forEach((item, index) => {

      const center =
        left + groupWidth * (index + 0.5);

      const baseline = top + plotHeight;

      [
        {
          value: item.left,
          x: center - barWidth - 2,
          color: "#38BDF8"
        },
        {
          value: item.right,
          x: center + 2,
          color: "#34D399"
        }
      ].forEach(bar => {

        if (!finite(bar.value)) return;

        const h = bar.value / max * plotHeight;

        ctx.fillStyle = bar.color;

        ctx.fillRect(
          bar.x,
          baseline - h,
          barWidth,
          h
        );

        ctx.fillStyle = colors.text;
        ctx.textAlign = "center";

        ctx.fillText(
          bar.value.toFixed(0),
          bar.x + barWidth / 2,
          baseline - h - 5
        );
      });

      ctx.fillStyle = colors.muted;
      ctx.textAlign = "center";

      ctx.fillText(
        item.label,
        center,
        height - 12
      );
    });

    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(12, 10, 10, 10);

    ctx.fillStyle = colors.text;
    ctx.textAlign = "left";
    ctx.fillText("왼쪽", 28, 19);

    ctx.fillStyle = "#34D399";
    ctx.fillRect(85, 10, 10, 10);

    ctx.fillStyle = colors.text;
    ctx.fillText("오른쪽", 101, 19);
  }


  /* =======================================================
     13. HIP TRAJECTORY SCATTER CHART
  ======================================================= */

  function drawHipChart() {

    const chart = prepareChart("skiHipTrajectoryChart");

    if (!chart) return;

    const {
      ctx,
      width,
      height,
      colors
    } = chart;

    const points = samplePoints(
      result?.hipMotion?.points || []
    );

    if (!points.length) {

      emptyChart(chart, "골반 궤적 데이터가 없습니다.");

      return;
    }

    const pad = 32;

    const plotWidth = width - pad * 2;
    const plotHeight = height - pad * 2;

    const x = value => pad + value * plotWidth;
    const y = value => pad + value * plotHeight;

    for (let i = 0; i <= 4; i++) {

      const fraction = i / 4;

      ctx.strokeStyle = colors.grid;

      ctx.beginPath();

      ctx.moveTo(x(fraction), pad);
      ctx.lineTo(x(fraction), height - pad);

      ctx.moveTo(pad, y(fraction));
      ctx.lineTo(width - pad, y(fraction));

      ctx.stroke();

      ctx.fillStyle = colors.muted;
      ctx.font = "9px sans-serif";
      ctx.textAlign = "center";

      ctx.fillText(
        `${fraction * 100}%`,
        x(fraction),
        height - 10
      );
    }

    let previous = null;

    points.forEach((point, index) => {

      if (
        point.x < 0 || point.x > 1 ||
        point.y < 0 || point.y > 1
      ) {
        previous = null;
        return;
      }

      const progress =
        index / Math.max(1, points.length - 1);

      const color =
        `hsl(${205 - progress * 160}, 85%, 60%)`;

      if (
        previous &&
        point.time - previous.time <= 0.3
      ) {

        ctx.strokeStyle = color;

        ctx.lineWidth = 1.8;

        ctx.beginPath();

        ctx.moveTo(
          x(previous.x),
          y(previous.y)
        );

        ctx.lineTo(
          x(point.x),
          y(point.y)
        );

        ctx.stroke();
      }

      ctx.fillStyle = color;

      ctx.beginPath();

      ctx.arc(
        x(point.x),
        y(point.y),
        2.5,
        0,
        Math.PI * 2
      );

      ctx.fill();

      previous = point;
    });

    ctx.fillStyle = colors.muted;
    ctx.textAlign = "left";

    ctx.fillText(
      "영상 좌표 · Y축은 아래 방향",
      12,
      12
    );
  }


  /* =======================================================
     14. MOTION CYCLE TIMELINE
  ======================================================= */

  function renderPhaseTimeline() {

    const container = $("skiPhaseTimeline");

    if (!container) return;

    container.replaceChildren();

    const cycles = result?.phases || [];

    if (!cycles.length) {

      container.append(
        createElement(
          "span",
          "muted",
          "유효한 반복 구간이 검출되지 않았습니다."
        )
      );

      return;
    }

    cycles.slice(0, 50).forEach((cycle, index) => {

      const group = createElement(
        "div",
        "phase-segment",
        `${index + 1} · ${cycle.duration.toFixed(2)}s`
      );

      group.style.background =
        index % 2 ? "#047857" : "#0369A1";

      group.style.cursor = "pointer";

      group.title =

        `${formatTime(cycle.start)} ~ ` +
        `${formatTime(cycle.end)}`;

      group.addEventListener("click", () => {

        modules.get("camera")?.seekTo?.(
          cycle.start
        );

        ui.toast(
          `반복 구간 ${index + 1}: ${formatTime(cycle.start)}`,
          "info"
        );
      });

      container.append(group);
    });

    if (cycles.length > 50) {

      container.append(
        createElement(
          "span",
          "muted",
          `외 ${cycles.length - 50}개 반복 구간`
        )
      );
    }
  }


  /* =======================================================
     15. EQUIPMENT ANALYSIS PANEL

     자동 객체 인식이 아니라 영상에서
     사용자가 직접 확인한 장비 좌표를 기록한다.
  ======================================================= */

  function makeButton(text, callback, primary = false) {

    const button = createElement(
      "button",
      `btn ${primary ? "btn-primary" : "btn-secondary"}`,
      text
    );

    button.type = "button";

    button.addEventListener("click", callback);

    return button;
  }

  function createEquipmentPanel() {

    if ($("skiEquipmentPanel")) return;

    const panel = createElement("article", "panel");

    panel.id = "skiEquipmentPanel";

    panel.append(
      createElement(
        "h3",
        "",
        "스키 · 폴 영상 좌표 측정"
      ),

      createElement(
        "p",
        "muted",
        "일반 스키 영상에서 확인 가능한 장비의 양 끝점을 수동 표시합니다."
      )
    );

    const toolbar = createElement("div", "toolbar");

    equipmentType = document.createElement("select");

    equipmentType.setAttribute(
      "aria-label",
      "측정 장비 선택"
    );

    Object.entries(EQUIPMENT).forEach(
      ([key, item]) => {

        equipmentType.add(
          new Option(item.label, key)
        );

      }
    );

    toolbar.append(

      equipmentType,

      makeButton(
        "현재 분석 영상 불러오기",
        attachEquipmentVideo,
        true
      ),

      makeButton(
        "마지막 표시 취소",
        undoEquipmentPoint
      ),

      makeButton(
        "현재 장면 표시 삭제",
        clearEquipmentAtTime
      )

    );

    equipmentVideo = document.createElement("video");

    equipmentVideo.id = "skiEquipmentVideo";
    equipmentVideo.muted = true;
    equipmentVideo.playsInline = true;
    equipmentVideo.preload = "metadata";

    equipmentCanvas = document.createElement("canvas");

    equipmentCanvas.id = "skiEquipmentCanvas";

    equipmentCanvas.style.pointerEvents = "auto";
    equipmentCanvas.style.touchAction = "none";
    equipmentCanvas.style.cursor = "crosshair";

    equipmentCtx = equipmentCanvas.getContext("2d");

    const stage = createElement("div", "video-stage");

    stage.append(
      equipmentVideo,
      equipmentCanvas
    );

    equipmentSlider = document.createElement("input");

    equipmentSlider.type = "range";
    equipmentSlider.min = "0";
    equipmentSlider.max = "0";
    equipmentSlider.step = "0.001";

    equipmentSlider.disabled = true;

    equipmentSlider.setAttribute(
      "aria-label",
      "스키 장비 측정 영상 위치"
    );

    equipmentStatus = createElement(
      "p",
      "muted",
      "측정할 원본 영상을 불러오세요."
    );

    equipmentList = createElement(
      "div",
      "table-wrap"
    );

    const playback = createElement("div", "toolbar");

    playback.append(

      makeButton(
        "◀ 이전",
        () => seekEquipmentFrame(-1)
      ),

      makeButton(
        "다음 ▶",
        () => seekEquipmentFrame(1)
      )

    );

    panel.append(
      toolbar,
      stage,
      equipmentSlider,
      playback,
      equipmentStatus,
      equipmentList
    );

    const summary =
      $("skiAnalysisSummary")?.closest(".panel");

    if (summary) {
      summary.before(panel);
    } else {
      skiPage.append(panel);
    }

    equipmentSlider.addEventListener(
      "input",
      () => {

        pendingPoints = [];

        equipmentVideo.currentTime =
          Number(equipmentSlider.value);

      }
    );

    equipmentType.addEventListener("change", () => {

      pendingPoints = [];

      drawEquipmentOverlay();

    });

    equipmentVideo.addEventListener(
      "loadedmetadata",
      () => {

        equipmentCanvas.width =
          equipmentVideo.videoWidth;

        equipmentCanvas.height =
          equipmentVideo.videoHeight;

        stage.style.aspectRatio =

          `${equipmentVideo.videoWidth} / ` +
          `${equipmentVideo.videoHeight}`;

        equipmentSlider.max =
          finite(equipmentVideo.duration)
            ? equipmentVideo.duration
            : 0;

        equipmentSlider.disabled = false;

        equipmentSlider.value = 0;

        equipmentLoading = false;

        equipmentStatus.textContent =
          "장비의 양 끝점을 순서대로 표시하세요.";

        drawEquipmentOverlay();

      }
    );

    equipmentVideo.addEventListener(
      "seeked",
      () => {

        equipmentSlider.value =
          equipmentVideo.currentTime;

        drawEquipmentOverlay();

      }
    );

    equipmentVideo.addEventListener("error", () => {

      equipmentLoading = false;

      equipmentSlider.disabled = true;

      equipmentStatus.textContent =
        "지원하지 않는 영상 형식이거나 영상 로딩에 실패했습니다.";

    });

    equipmentCanvas.addEventListener(
      "pointerdown",
      markEquipmentPoint
    );
  }


  /* =======================================================
     16. EQUIPMENT VIDEO LOADING
  ======================================================= */

  function releaseEquipmentVideo() {

    pendingPoints = [];

    equipmentVideo?.pause();

    equipmentVideo?.removeAttribute("src");

    equipmentVideo?.load();

    if (equipmentURL) {

      URL.revokeObjectURL(equipmentURL);

      equipmentURL = null;

    }

    equipmentBlob = null;

    equipmentLoading = false;

    if (equipmentSlider) {

      equipmentSlider.disabled = true;

      equipmentSlider.value = 0;

    }

    if (equipmentCanvas && equipmentCtx) {

      equipmentCtx.clearRect(
        0,
        0,
        equipmentCanvas.width,
        equipmentCanvas.height
      );
    }
  }

  function attachEquipmentVideo() {

    const current = session.get();

    const blob =
      current.originalVideo ||
      modules.get("camera")?.getSourceFile?.();

    if (!(blob instanceof Blob)) {

      ui.toast(
        "수동 장비 측정에는 원본 스키 영상이 필요합니다.",
        "warning"
      );

      return false;
    }

    if (
      equipmentBlob === blob &&
      equipmentVideo?.readyState >= 1
    ) {

      drawEquipmentOverlay();

      return true;
    }

    releaseEquipmentVideo();

    equipmentLoading = true;

    equipmentBlob = blob;

    equipmentURL = URL.createObjectURL(blob);

    equipmentVideo.src = equipmentURL;

    equipmentVideo.load();

    equipmentStatus.textContent =
      "원본 영상 불러오는 중";

    return true;
  }

  function seekEquipmentFrame(direction) {

    if (
      !equipmentVideo ||
      equipmentVideo.readyState < 1
    ) return;

    const fps =
      Number(session.get().fps) ||
      Number(state.settings.targetFPS) ||
      30;

    pendingPoints = [];

    equipmentVideo.currentTime = clamp(
      equipmentVideo.currentTime + direction / fps,
      0,
      equipmentVideo.duration
    );
  }


  /* =======================================================
     17. EQUIPMENT POINT CAPTURE
  ======================================================= */

  function markEquipmentPoint(event) {

    if (
      !equipmentVideo ||
      equipmentLoading ||
      equipmentVideo.seeking ||
      equipmentVideo.readyState < 2
    ) return;

    event.preventDefault();

    const rect =
      equipmentCanvas.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    const point = {

      x: clamp(
        (event.clientX - rect.left) / rect.width,
        0,
        1
      ),

      y: clamp(
        (event.clientY - rect.top) / rect.height,
        0,
        1
      )

    };

    pendingPoints.push(point);

    if (pendingPoints.length < 2) {

      drawEquipmentOverlay();

      return;
    }

    const [a, b] = pendingPoints;

    pendingPoints = [];

    const angle = equipmentAngle(

      a,
      b,
      equipmentCanvas.width,
      equipmentCanvas.height

    );

    if (!finite(angle)) {

      ui.toast(
        "유효한 두 점을 선택하세요.",
        "warning"
      );

      drawEquipmentOverlay();

      return;
    }

    const current = session.get();

    if (!Array.isArray(current.equipment)) {

      current.equipment = [];
    }

    const record = {

      id: uid(),

      type: equipmentType.value,

      time: equipmentVideo.currentTime,

      points: [a, b],

      width: equipmentCanvas.width,

      height: equipmentCanvas.height,

      angle,

      unit: "degree",

      method: "manual",

      coordinateType: "normalized-image",

      createdAt: new Date().toISOString()

    };

    const existingIndex =
      current.equipment.findIndex(item =>

        item.type === record.type &&

        Math.abs(item.time - record.time) <= 0.02

      );

    if (existingIndex >= 0) {

      current.equipment[existingIndex] = record;

    } else {

      if (
        current.equipment.length >=
        CONFIG.maximumEquipmentRecords
      ) {

        ui.toast(
          "장비 측정 기록 한도에 도달했습니다.",
          "warning"
        );

        drawEquipmentOverlay();

        return;
      }

      current.equipment.push(record);
    }

    session.markDirty();

    events.emit(
      "ski:equipment-marked",
      record
    );

    drawEquipmentOverlay();

    renderEquipmentTable();

    runAnalysis(false);
  }


  /* =======================================================
     18. EQUIPMENT OVERLAY RENDERER
  ======================================================= */

  function drawEquipmentRecord(
    ctx,
    record,
    width,
    height
  ) {

    if (!record?.points || record.points.length !== 2) {
      return;
    }

    const [a, b] = record.points;

    const equipment =
      EQUIPMENT[record.type];

    if (!equipment) return;

    if (
      ![a.x, a.y, b.x, b.y].every(finite)
    ) return;

    const ax = a.x * width;
    const ay = a.y * height;

    const bx = b.x * width;
    const by = b.y * height;

    ctx.save();

    ctx.strokeStyle = equipment.color;
    ctx.fillStyle = equipment.color;

    ctx.lineWidth = Math.max(3, width / 350);
    ctx.lineCap = "round";

    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    [
      [ax, ay],
      [bx, by]
    ].forEach(([x, y]) => {

      ctx.beginPath();

      ctx.arc(
        x,
        y,
        Math.max(4, width / 220),
        0,
        Math.PI * 2
      );

      ctx.fill();
    });

    const label =
      `${equipment.label} ${format(record.angle, 1, "°")}`;

    const fontSize =
      Math.max(12, Math.min(24, width / 70));

    ctx.font = `bold ${fontSize}px sans-serif`;

    const lx = clamp(
      (ax + bx) / 2,
      0,
      Math.max(
        0,
        width - ctx.measureText(label).width - 12
      )
    );

    const ly = clamp(
      (ay + by) / 2 - 12,
      fontSize + 5,
      height - 5
    );

    ctx.fillStyle = "rgba(2,6,23,0.85)";

    ctx.fillRect(
      lx - 4,
      ly - fontSize,
      ctx.measureText(label).width + 10,
      fontSize + 8
    );

    ctx.fillStyle = equipment.color;

    ctx.fillText(label, lx, ly);

    ctx.restore();
  }

  function recordsAt(time) {

    return (session.get().equipment || [])
      .filter(record =>

        record.method === "manual" &&

        Math.abs(record.time - time) <= 0.05

      );
  }

  function drawEquipmentOverlay() {

    if (!equipmentCanvas || !equipmentCtx) return;

    const width = equipmentCanvas.width;
    const height = equipmentCanvas.height;

    equipmentCtx.clearRect(0, 0, width, height);

    const time = equipmentVideo.currentTime || 0;

    recordsAt(time).forEach(record => {

      drawEquipmentRecord(
        equipmentCtx,
        record,
        width,
        height
      );
    });

    pendingPoints.forEach(point => {

      equipmentCtx.fillStyle = "#FFFFFF";

      equipmentCtx.beginPath();

      equipmentCtx.arc(
        point.x * width,
        point.y * height,
        6,
        0,
        Math.PI * 2
      );

      equipmentCtx.fill();
    });

    if (equipmentStatus) {

      const label =
        EQUIPMENT[equipmentType.value]?.label || "";

      equipmentStatus.textContent =

        `${formatTime(time)} · ${label} · ` +

        (
          pendingPoints.length
            ? "두 번째 끝점을 선택하세요."
            : "첫 번째 끝점을 선택하세요."
        );

    }
  }


  /* =======================================================
     19. EQUIPMENT EDITING & HISTORY
  ======================================================= */

  function undoEquipmentPoint() {

    if (pendingPoints.length) {

      pendingPoints.pop();

      drawEquipmentOverlay();

      return;
    }

    ui.toast(
      "진행 중인 표시가 없습니다. 저장된 표시는 현재 장면 삭제 기능을 사용하세요.",
      "info"
    );
  }

  async function clearEquipmentAtTime() {

    const current = session.get();

    const time = equipmentVideo?.currentTime || 0;

    const type = equipmentType?.value;

    const records = current.equipment || [];

    const matching = records.filter(record =>

      record.type === type &&

      Math.abs(record.time - time) <= 0.05

    );

    if (!matching.length) {

      ui.toast(
        "현재 장면에 삭제할 표시가 없습니다.",
        "info"
      );

      return;
    }

    const approved = await ui.confirmAction(
      "현재 장면의 선택 장비 표시를 삭제할까요?"
    );

    if (!approved || session.get() !== current) {
      return;
    }

    const ids = new Set(
      matching.map(record => record.id)
    );

    current.equipment = records.filter(
      record => !ids.has(record.id)
    );

    session.markDirty();

    pendingPoints = [];

    drawEquipmentOverlay();

    renderEquipmentTable();

    runAnalysis(false);
  }

  function renderEquipmentTable() {

    if (!equipmentList) return;

    equipmentList.replaceChildren();

    const records = (session.get().equipment || [])
      .slice()
      .sort((a, b) => b.time - a.time);

    if (!records.length) {

      equipmentList.append(
        createElement(
          "div",
          "empty-state",
          "등록된 스키·폴 좌표가 없습니다."
        )
      );

      return;
    }

    const table = document.createElement("table");

    table.className = "data-table";

    const head = document.createElement("thead");
    const row = document.createElement("tr");

    [
      "장비",
      "시간",
      "영상 평면 각도",
      "방식",
      "장면"
    ].forEach(text => {

      row.append(
        createElement("th", "", text)
      );

    });

    head.append(row);

    const body = document.createElement("tbody");

    records.slice(0, 100).forEach(record => {

      const tr = document.createElement("tr");

      [

        EQUIPMENT[record.type]?.label || "미분류",

        formatTime(record.time),

        format(record.angle, 1, "°"),

        "수동 표시"

      ].forEach(text => {

        tr.append(
          createElement("td", "", text)
        );

      });

      const cell = document.createElement("td");

      cell.append(
        makeButton("이동", () => {

          if (equipmentVideo.readyState < 1) {

            ui.toast(
              "원본 영상을 먼저 불러오세요.",
              "warning"
            );

            return;
          }

          pendingPoints = [];

          equipmentVideo.currentTime = clamp(
            record.time,
            0,
            equipmentVideo.duration
          );
        })
      );

      tr.append(cell);
      body.append(tr);
    });

    table.append(head, body);

    equipmentList.append(table);

    if (records.length > 100) {

      equipmentList.append(
        createElement(
          "p",
          "muted",
          `최근 100개 표시 · 전체 ${records.length}개 기록`
        )
      );

    }
  }


  /* =======================================================
     20. CAMERA EQUIPMENT OVERLAY INTEGRATION
  ======================================================= */

  function renderCameraEquipment(time) {

    const stage = $("videoStage");

    const video = $("sourceVideo");

    if (!stage || !video) return;

    if (!cameraEquipmentCanvas) {

      cameraEquipmentCanvas =
        document.createElement("canvas");

      cameraEquipmentCanvas.id =
        "skiEquipmentOverlay";

      cameraEquipmentCanvas.style.zIndex = "4";

      cameraEquipmentCanvas.style.pointerEvents = "none";

      stage.append(cameraEquipmentCanvas);
    }

    const width = video.videoWidth;
    const height = video.videoHeight;

    if (!width || !height) {

      cameraEquipmentCanvas.hidden = true;

      return;
    }

    if (
      cameraEquipmentCanvas.width !== width ||
      cameraEquipmentCanvas.height !== height
    ) {

      cameraEquipmentCanvas.width = width;
      cameraEquipmentCanvas.height = height;

    }

    const ctx =
      cameraEquipmentCanvas.getContext("2d");

    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);

    const showSki = Boolean(
      $("showSkiTracking")?.checked
    );

    const showPole = Boolean(
      $("showPoleTracking")?.checked
    );

    cameraEquipmentCanvas.hidden =
      !showSki && !showPole;

    if (cameraEquipmentCanvas.hidden) return;

    recordsAt(time).forEach(record => {

      const isSki = record.type.endsWith("Ski");

      const isPole = record.type.endsWith("Pole");

      if (
        (isSki && showSki) ||
        (isPole && showPole)
      ) {

        drawEquipmentRecord(
          ctx,
          record,
          width,
          height
        );

      }

    });
  }


  /* =======================================================
     21. ANALYSIS CHART RENDERING
  ======================================================= */

  function renderCharts() {

    if (!visible()) return;

    const left = result?.leftCycle?.smoothed || [];
    const right = result?.rightCycle?.smoothed || [];

    drawSeriesChart(

      "skiPhaseChart",

      [
        {
          label: "왼쪽 관절각",
          points: left,
          color: "#38BDF8"
        },

        {
          label: "오른쪽 관절각",
          points: right,
          color: "#34D399"
        }
      ],

      "°",

      180

    );

    drawHipChart();

    drawBalanceChart();

    drawSeriesChart(

      "skiPoleChart",

      [
        {
          label: "왼쪽 폴 · 수동",
          points:
            result?.equipment?.leftPole?.samples || [],
          color: "#FBBF24",
          pointsOnly: true,
          maximumGap: 0
        },

        {
          label: "오른쪽 폴 · 수동",
          points:
            result?.equipment?.rightPole?.samples || [],
          color: "#F472B6",
          pointsOnly: true,
          maximumGap: 0
        }
      ],

      "°",

      90

    );

    drawSeriesChart(

      "skiDirectionChart",

      [
        {
          label: "왼쪽 스키 · 수동",
          points:
            result?.equipment?.leftSki?.samples || [],
          color: "#38BDF8",
          pointsOnly: true,
          maximumGap: 0
        },

        {
          label: "오른쪽 스키 · 수동",
          points:
            result?.equipment?.rightSki?.samples || [],
          color: "#34D399",
          pointsOnly: true,
          maximumGap: 0
        }
      ],

      "°",

      90

    );
  }


  /* =======================================================
     22. SUMMARY METRIC DISPLAY
  ======================================================= */

  function renderMetrics() {

    setText(
      "skiCycleTime",
      format(result?.cycleTime, 2, "초")
    );

    setText(
      "skiCadence",
      format(result?.cadence, 1, "회/분")
    );

    setText(
      "skiSymmetry",
      format(result?.cycleDifference, 1, "%")
    );

    setText(
      "skiConsistency",
      format(result?.cycleCV, 1, "%")
    );

    setText(
      "cycleCount",
      result?.cycleCount > 0
        ? result.cycleCount
        : "--"
    );

    setText(
      "cycleDuration",
      format(result?.cycleTime, 2, "초")
    );
  }

  function addSummaryTable(
    container,
    heading,
    rows
  ) {

    container.append(
      createElement("h3", "", heading)
    );

    const wrapper = createElement(
      "div",
      "table-wrap"
    );

    const table = document.createElement("table");

    table.className = "data-table";

    const body = document.createElement("tbody");

    rows.forEach(([label, value]) => {

      const row = document.createElement("tr");

      row.append(

        createElement("th", "", label),

        createElement("td", "", String(value))

      );

      body.append(row);
    });

    table.append(body);
    wrapper.append(table);
    container.append(wrapper);
  }


  /* =======================================================
     23. PROFESSIONAL SCIENCE SUMMARY
  ======================================================= */

  function renderSummary() {

    const container = $("skiAnalysisSummary");

    if (!container) return;

    container.replaceChildren();

    if (!result || !result.totalFrames) {

      container.classList.add("empty-state");

      container.textContent =
        "유효한 영상 분석 데이터가 필요합니다.";

      return;
    }

    container.classList.remove("empty-state");

    addSummaryTable(
      container,
      "측정 정보",
      [
        ["주법", result.techniqueLabel],

        [
          "측정 시간 범위",
          format(result.measuredDuration, 2, "초")
        ],

        ["전체 프레임", result.totalFrames],

        ["유효 프레임", result.validFrames],

        [
          "유효 프레임 비율",
          format(result.validity, 1, "%")
        ],

        [
          "평균 모델 신뢰도",
          finite(result.confidence)
            ? format(result.confidence * 100, 1, "%")
            : "--"
        ]
      ]
    );

    addSummaryTable(
      container,
      "반복 동작 분석",
      [
        [
          "기준 관절",
          result.cycleReferenceJoint
        ],

        [
          "검출된 반복 구간",
          result.cycleCount
        ],

        [
          "왼쪽 평균 반복 시간",
          format(result.leftCycle.averageDuration, 3, "초")
        ],

        [
          "오른쪽 평균 반복 시간",
          format(result.rightCycle.averageDuration, 3, "초")
        ],

        [
          "평균 반복 주기",
          format(result.cycleTime, 3, "초")
        ],

        [
          "분당 반복 횟수",
          format(result.cadence, 1, "회/분")
        ],

        [
          "반복 시간 표준편차",
          format(result.cycleSD, 3, "초")
        ],

        [
          "반복 시간 변동계수",
          format(result.cycleCV, 1, "%")
        ],

        [
          "좌우 반복 시간 차이",
          format(result.cycleDifference, 1, "%")
        ]
      ]
    );

    addSummaryTable(
      container,
      "골반 중심 움직임",
      [
        [
          "영상 가로 방향 변위 범위",
          format(
            result.hipMotion.horizontalRange,
            2,
            "%"
          )
        ],

        [
          "영상 세로 방향 변위 범위",
          format(
            result.hipMotion.verticalRange,
            2,
            "%"
          )
        ],

        [
          "가로 방향 표준편차",
          format(
            result.hipMotion.horizontalSD,
            2,
            "%"
          )
        ],

        [
          "세로 방향 표준편차",
          format(
            result.hipMotion.verticalSD,
            2,
            "%"
          )
        ]
      ]
    );

    const jointNames = {
      knee: "무릎",
      hip: "고관절",
      ankle: "발목",
      elbow: "팔꿈치",
      shoulder: "어깨"
    };

    addSummaryTable(

      container,

      "좌우 관절 가동범위 차이",

      Object.entries(result.jointSymmetry)
        .map(([key, value]) => [

          jointNames[key] || key,

          `좌 ${format(value.leftROM, 1, "°")} · ` +

          `우 ${format(value.rightROM, 1, "°")} · ` +

          `차이 ${format(value.difference, 1, "°")}`

        ])

    );

    container.append(
      createElement(
        "h3",
        "",
        "측정 해석 및 한계"
      )
    );

    result.limitations.forEach(message => {

      container.append(
        createElement("p", "muted", `• ${message}`)
      );

    });

    if (result.cycleCount < 3) {

      container.append(
        createElement(
          "p",
          "text-warning",
          "검출된 반복 구간이 적어 장기적인 일관성 판단에는 충분하지 않습니다."
        )
      );

    }
  }


  /* =======================================================
     24. MAIN ANALYSIS EXECUTION
  ======================================================= */

  function runAnalysis(notify = true) {

    const current = session.get();

    if (
      !current.frames?.length &&
      !current.equipment?.length
    ) {

      result = null;

      renderMetrics();
      renderSummary();
      renderPhaseTimeline();
      renderCharts();

      if (notify) {

        ui.toast(
          "먼저 스키 영상 분석을 진행하세요.",
          "warning"
        );

      }

      return null;
    }

    try {

      const options = visible()
        ? getOptions()
        : (
          current.metadata?.skiSettings ||
          {
            technique: current.technique || "other",
            terrain: "flat",
            slopeAngle: null,
            snowCondition: ""
          }
        );

      result = analyzeSession(current, options);

      const compact = {

        technique: result.technique,

        cycleTime: result.cycleTime,

        cadence: result.cadence,

        cycleCount: result.cycleCount,

        cycleSD: result.cycleSD,

        cycleCV: result.cycleCV,

        cycleDifference: result.cycleDifference,

        consistency: result.cycleCV,

        symmetry: result.cycleDifference,

        leftCycleTime:
          result.leftCycle.averageDuration,

        rightCycleTime:
          result.rightCycle.averageDuration,

        jointStats: result.jointStats,

        jointSymmetry: result.jointSymmetry,

        hipHorizontalRange:
          result.hipMotion.horizontalRange,

        hipVerticalRange:
          result.hipMotion.verticalRange,

        hipUnit: result.hipMotion.unit,

        validFrames: result.validFrames,

        validity: result.validity,

        confidence: result.confidence,

        terrain: result.terrain,

        slopeAngle: result.slopeAngle,

        snowCondition: result.snowCondition,

        method: result.cycleMethod,

        limitations: result.limitations,

        equipment: Object.fromEntries(

          Object.entries(result.equipment)
            .map(([key, value]) => [

              key,

              {
                count: value.count,
                statistics: value.statistics,
                method: value.method
              }

            ])

        )

      };

      const changed =

        JSON.stringify(current.skiMetrics) !==

        JSON.stringify(compact) ||

        JSON.stringify(current.metadata?.skiSettings) !==

        JSON.stringify(options);

      current.skiMetrics = compact;

      current.metadata = {

        ...current.metadata,

        skiSettings: options

      };

      if (changed) {

        session.markDirty();

      }

      renderMetrics();

      if (visible()) {

        renderSummary();

        renderPhaseTimeline();

        renderCharts();
      }

      events.emit(
        "ski:analysis-completed",
        result
      );

      if (notify) {

        ui.toast(

          result.validFrames > 0

            ? "스키 운동학 분석을 완료했습니다."

            : "장비 기록을 계산했습니다. 유효 인체 관절 데이터는 없습니다.",

          result.validFrames > 0
            ? "success"
            : "warning"

        );

      }

      return result;

    } catch (error) {

      ui.handleError(
        error,
        "스키 동작 분석 실패"
      );

      return null;
    }
  }


  /* =======================================================
     25. REPORT INTEGRATION
  ======================================================= */

  function getReportData(target = session.get()) {

    const options = target.metadata?.skiSettings || {

      technique: target.technique,

      terrain: "flat",

      slopeAngle: null,

      snowCondition: ""

    };

    return analyzeSession(target, options);
  }

  function getChartImages() {

    if (!visible() || !result) return [];

    const ids = [
      "skiPhaseChart",
      "skiHipTrajectoryChart",
      "skiBalanceChart",
      "skiPoleChart",
      "skiDirectionChart"
    ];

    const titles = [

      "관절각 반복 패턴",

      "골반 중심 이동 궤적",

      "좌우 관절 가동범위",

      "폴 영상 평면 각도",

      "스키 영상 평면 각도"

    ];

    return ids.flatMap((id, index) => {

      const canvas = $(id);

      if (
        !canvas ||
        !canvas.width ||
        !canvas.height
      ) return [];

      try {

        return [{
          id,
          title: titles[index],
          image: canvas.toDataURL("image/png")
        }];

      } catch {

        return [];
      }

    });
  }


  /* =======================================================
     26. LIVE CYCLE UPDATE

     실시간 계산 빈도를 제한하여
     영상 분석 성능 저하를 줄인다.
  ======================================================= */

  let lastLiveUpdate = 0;

  function updateLiveCycles(frame) {

    if (!frame?.valid) return;

    const now = performance.now();

    if (now - lastLiveUpdate < 1500) return;

    lastLiveUpdate = now;

    const current = session.get();

    const technique =
      current.technique || "other";

    if (["static", "glide"].includes(technique)) {
      return;
    }

    const joint = technique === "double-pole"

      ? "leftElbow"

      : "leftKnee";

    const frames = (current.frames || [])
      .slice(-1800);

    const cycle = detectCycles(frames, joint);

    setText(
      "cycleCount",
      cycle.count
        ? `${cycle.count} (최근 구간)`
        : "--"
    );

    setText(
      "cycleDuration",
      format(cycle.averageDuration, 2, "초")
    );
  }


  /* =======================================================
     27. REFRESH AND RESET
  ======================================================= */

  function scheduleRefresh() {

    if (refreshFrame !== null) {

      cancelAnimationFrame(refreshFrame);
    }

    refreshFrame = requestAnimationFrame(() => {

      refreshFrame = null;

      if (visible()) {

        renderCharts();

      }
    });
  }

  function reset() {

    result = null;

    lastLiveUpdate = 0;

    pendingPoints = [];

    releaseEquipmentVideo();

    if (cameraEquipmentCanvas) {

      cameraEquipmentCanvas.hidden = true;
    }

    renderMetrics();

    renderEquipmentTable();

    if (visible()) {

      renderSummary();
      renderPhaseTimeline();
      renderCharts();
    }
  }

  function refresh() {

    syncSessionSettings();

    renderEquipmentTable();

    runAnalysis(false);

    scheduleRefresh();
  }


  /* =======================================================
     28. UI EVENTS
  ======================================================= */

  $("runSkiAnalysisBtn")?.addEventListener(
    "click",
    () => runAnalysis()
  );

  [
    "skiTechnique",
    "terrainType",
    "slopeAngle",
    "snowCondition"
  ].forEach(id => {

    $(id)?.addEventListener("change", () => {

      const current = session.get();

      current.metadata = {

        ...current.metadata,

        skiSettings: getOptions()

      };

      session.markDirty();

      runAnalysis(false);

    });

  });


  /* =======================================================
     29. APPLICATION EVENT INTEGRATION
  ======================================================= */

  events.on("analysis:finished", () => {

    runAnalysis(false);

  });

  events.on("frame:added", updateLiveCycles);

  events.on("session:reset", () => {

    reset();

    syncSessionSettings();

  });

  events.on("session:loaded", () => {

    reset();

    syncSessionSettings();

    if (visible()) refresh();

  });

  events.on("pose:corrected", () => {

    if (session.get().frames.length) {

      runAnalysis(false);

    }
  });

  events.on("pose:data-changed", () => {

    if (session.get().frames.length) {

      runAnalysis(false);

    }
  });

  events.on("page:changed", detail => {

    if (detail.page === "ski") {

      requestAnimationFrame(refresh);

    } else if (detail.previousPage === "ski") {

      equipmentVideo?.pause();

    }
  });

  events.on("camera:time", detail => {

    renderCameraEquipment(detail.time);

  });

  events.on("camera:seeked", detail => {

    renderCameraEquipment(detail.time);

  });

  events.on("camera:overlay-settings", () => {

    renderCameraEquipment(
      $("sourceVideo")?.currentTime || 0
    );

  });

  events.on("camera:resized", () => {

    renderCameraEquipment(
      $("sourceVideo")?.currentTime || 0
    );

  });

  events.on("layout:resize", scheduleRefresh);

  events.on("settings:changed", scheduleRefresh);


  /* =======================================================
     30. DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    return {

      engine: "Nordic Ski Biomechanics",

      version: "1.0.0",

      analysisAvailable: Boolean(result),

      technique: result?.technique ?? null,

      validFrames: result?.validFrames ?? 0,

      cycleCount: result?.cycleCount ?? 0,

      cycleMethod:
        "joint-angle-peak-to-peak-estimation",

      equipmentMode: "manual-marking",

      automaticEquipmentTracking: false,

      actualSnowContactDetection: false,

      calibratedForceMeasurement: false,

      charts: [...charts.keys()],

      equipmentRecords:
        session.get().equipment?.length || 0

    };
  }


  /* =======================================================
     31. RESOURCE CLEANUP
  ======================================================= */

  function dispose() {

    if (refreshFrame !== null) {

      cancelAnimationFrame(refreshFrame);

      refreshFrame = null;

    }

    releaseEquipmentVideo();

    cameraEquipmentCanvas?.remove();

    cameraEquipmentCanvas = null;

    charts.clear();
  }

  window.addEventListener(
    "pagehide",
    event => {

      if (event.persisted) {

        equipmentVideo?.pause();

      } else {

        dispose();

      }

    }
  );


  /* =======================================================
     32. MODULE INITIALIZATION
  ======================================================= */

  createEquipmentPanel();

  syncSessionSettings();

  renderMetrics();

  renderEquipmentTable();

  console.info(
    "[SBL PRO] NORDIC SKI BIOMECHANICS ENGINE READY"
  );


  /* =======================================================
     33. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    analyzeSession,

    runAnalysis,

    refresh,

    reset,

    getResult: () => result,

    getReportData,

    getChartImages,

    calculateJointStatistics,

    calculateSymmetry,

    calculateHipMotion,

    detectCycles,

    summarizeEquipment,

    equipmentAngle,

    renderCharts,

    renderCameraEquipment,

    getDiagnostics,

    dispose

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   NORDIC SKI BIOMECHANICS ENGINE
   VERSION 1.0.0
========================================================= */