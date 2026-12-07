
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 09 : analytics.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   PROFESSIONAL BIOMECHANICS & STATISTICS ENGINE
========================================================= */

const JOINTS = Object.freeze({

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

const LANDMARK_INDEX = Object.freeze({

  leftKnee: 25,
  rightKnee: 26,

  leftHip: 23,
  rightHip: 24,

  leftAnkle: 27,
  rightAnkle: 28,

  leftElbow: 13,
  rightElbow: 14,

  leftShoulder: 11,
  rightShoulder: 12

});

const COLORS = [

  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#A78BFA",
  "#F472B6",
  "#64748B"

];

const CONFIG = Object.freeze({

  maximumFrameGap: 0.3,

  minimumFrameGap: 0.005,

  maximumChartPoints: 1500,

  liveChartDuration: 20,

  liveRefreshInterval: 350,

  maximumProgressSessions: 30

});


/* =========================================================
   01. STATISTICAL ENGINE
========================================================= */

function finite(value) {

  return typeof value === "number" &&
    Number.isFinite(value);

}

function average(values) {

  const data = values.filter(finite);

  if (!data.length) return null;

  return data.reduce(
    (total, value) => total + value,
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

  const mean = average(data);

  if (data.length < 2) return null;

  return Math.sqrt(

    data.reduce(
      (total, value) =>
        total + (value - mean) ** 2,
      0
    ) / (data.length - 1)

  );

}

function statistics(values) {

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
      cv: null,
      rms: null

    };

  }

  let min = Infinity;
  let max = -Infinity;

  let squaredSum = 0;

  data.forEach(value => {

    min = Math.min(min, value);

    max = Math.max(max, value);

    squaredSum += value ** 2;

  });

  const mean = average(data);

  const sd = standardDeviation(data);

  return {

    count: data.length,

    min,
    max,
    mean,

    median: median(data),

    rom:
      data.length >= 2
        ? max - min
        : null,

    sd,

    cv:
      finite(sd) &&
      Math.abs(mean) > 0.000001
        ? sd / Math.abs(mean) * 100
        : null,

    rms:
      Math.sqrt(squaredSum / data.length)

  };

}

function percentageDifference(a, b) {

  if (!finite(a) || !finite(b)) return null;

  const denominator =
    (Math.abs(a) + Math.abs(b)) / 2;

  if (denominator < 0.000001) return null;

  return Math.abs(a - b) /
    denominator * 100;

}

function change(current, previous) {

  if (!finite(current) || !finite(previous)) {
    return null;
  }

  return current - previous;

}


/* =========================================================
   02. FRAME VALIDATION
========================================================= */

function orderedFrames(target) {

  const frames = (target?.frames || [])

    .filter(frame =>

      finite(frame?.time) &&
      frame.time >= 0

    )

    .slice()

    .sort((a, b) => a.time - b.time);

  return frames.filter(

    (frame, index) =>

      index === 0 ||

      frame.time !== frames[index - 1].time

  );

}

function getJointSeries(frames, joint) {

  return frames.map(frame => ({

    time: frame.time,

    value:

      frame.valid === true &&

      finite(frame.angles?.[joint])

        ? frame.angles[joint]

        : null

  }));

}


/* =========================================================
   03. ANGULAR VELOCITY & ACCELERATION

   각속도 = 각도 변화 / 실제 시간 변화

   각가속도 = 각속도 변화 / 실제 시간 변화
========================================================= */

function derivative(series) {

  const result = [];

  for (let i = 1; i < series.length; i++) {

    const a = series[i - 1];

    const b = series[i];

    const dt = b.time - a.time;

    let value = null;

    if (

      finite(a.value) &&

      finite(b.value) &&

      dt >= CONFIG.minimumFrameGap &&

      dt <= CONFIG.maximumFrameGap

    ) {

      value = (b.value - a.value) / dt;

    }

    result.push({

      time: (a.time + b.time) / 2,

      value

    });

  }

  return result;

}

function jointAnalysis(frames, joint) {

  const angle = getJointSeries(frames, joint);

  const velocity = derivative(angle);

  const acceleration = derivative(velocity);

  return {

    angle,
    velocity,
    acceleration,

    angleStats: statistics(
      angle.map(point => point.value)
    ),

    velocityStats: statistics(
      velocity.map(point => point.value)
    ),

    accelerationStats: statistics(
      acceleration.map(point => point.value)
    )

  };

}


/* =========================================================
   04. MAIN ANALYTICS ENGINE
========================================================= */

export function analyzeSession(target) {

  const frames = orderedFrames(target);

  const valid = frames.filter(
    frame => frame.valid === true
  );

  const joints = {};

  Object.keys(JOINTS).forEach(joint => {

    joints[joint] = jointAnalysis(frames, joint);

  });

  const symmetry = {};

  [
    "Knee",
    "Hip",
    "Ankle",
    "Elbow",
    "Shoulder"
  ].forEach(name => {

    const left =
      joints[`left${name}`].angleStats.rom;

    const right =
      joints[`right${name}`].angleStats.rom;

    symmetry[name.toLowerCase()] = {

      leftROM: left,

      rightROM: right,

      difference:
        finite(left) && finite(right)
          ? Math.abs(left - right)
          : null,

      percentage:
        percentageDifference(left, right)

    };

  });

  const hips = valid

    .filter(frame =>

      finite(frame.hipCenter?.x) &&

      finite(frame.hipCenter?.y)

    )

    .map(frame => ({

      time: frame.time,

      x: frame.hipCenter.x * 100,

      y: frame.hipCenter.y * 100

    }));

  const confidence = {};

  Object.entries(LANDMARK_INDEX)
    .forEach(([joint, index]) => {

      confidence[joint] = average(

        frames.map(frame => {

          const value =
            frame.rawLandmarks?.[index]?.visibility ??
            frame.landmarks?.[index]?.visibility;

          return finite(value)
            ? value * 100
            : null;

        })

      );

    });

  const first = frames[0]?.time;

  const last = frames[frames.length - 1]?.time;

  let measuredTime = 0;

  for (let i = 1; i < frames.length; i++) {

    const dt = frames[i].time -
      frames[i - 1].time;

    if (

      frames[i].valid &&

      frames[i - 1].valid &&

      dt > 0 &&

      dt <= CONFIG.maximumFrameGap

    ) {

      measuredTime += dt;

    }

  }

  return {

    sessionId: target?.id || null,

    totalFrames: frames.length,

    validFrames: valid.length,

    duration:
      finite(first) && finite(last)
        ? last - first
        : 0,

    measuredTime,

    validity:
      frames.length
        ? valid.length / frames.length * 100
        : null,

    confidence: average(
      valid.map(frame => frame.confidence)
    ),

    joints,

    symmetry,

    hips,

    hipXStats: statistics(
      hips.map(point => point.x)
    ),

    hipYStats: statistics(
      hips.map(point => point.y)
    ),

    jointConfidence: confidence,

    correctedFrames:
      frames.filter(frame => frame.corrected).length,

    coordinateType: "2D image-plane",

    angleUnit: "degree",

    velocityUnit: "degree/second",

    accelerationUnit: "degree/second²"

  };

}


/* =========================================================
   05. MODULE INITIALIZATION
========================================================= */

export async function init(context) {

  const {

    state,
    events,
    utils,
    ui,
    session,
    modules,
    navigation

  } = context;

  const {

    $,
    clamp,
    setText,
    createElement,
    formatDate,
    formatTime,
    downloadFile

  } = utils;

  let currentResult = null;

  let cachedSession = null;

  let cachedRevision = -1;

  let lastLiveRefresh = 0;

  let refreshRequest = null;

  let comparison = null;

  let comparisonURLs = [];

  let comparisonSync = false;

  let synchronizing = false;

  let syncTimer = null;

  const chartRegistry = new Map();


  /* =======================================================
     06. FORMAT & CACHE
  ======================================================= */

  function format(value, digits = 1, unit = "") {

    return finite(value)

      ? `${value.toFixed(digits)}${unit}`

      : "--";

  }

  function signed(value, digits = 1, unit = "") {

    if (!finite(value)) return "--";

    return `${value > 0 ? "+" : ""}${value.toFixed(digits)}${unit}`;

  }

  function getResult(force = false) {

    const current = session.get();

    if (

      force ||

      cachedSession !== current ||

      cachedRevision !== current.revision ||

      !currentResult

    ) {

      currentResult = analyzeSession(current);

      cachedSession = current;

      cachedRevision = current.revision;

    }

    return currentResult;

  }

  function invalidateCache() {

    cachedSession = null;

    cachedRevision = -1;

    currentResult = null;

  }

  function selectedJoints() {

    const name = $("analyticsJoint")?.value || "knee";

    const side = $("analyticsSide")?.value || "both";

    if (name === "trunk") return ["trunk"];

    const suffix =
      name.charAt(0).toUpperCase() +
      name.slice(1);

    if (side === "left") {

      return [`left${suffix}`];

    }

    if (side === "right") {

      return [`right${suffix}`];

    }

    return [

      `left${suffix}`,

      `right${suffix}`

    ];

  }


  /* =======================================================
     07. CANVAS CHART FOUNDATION
  ======================================================= */

  function prepareCanvas(target, options = {}) {

    const canvas =
      typeof target === "string"
        ? $(target)
        : target;

    if (!canvas) return null;

    const width = options.width ||

      canvas.parentElement?.clientWidth || 0;

    const height = options.height ||

      canvas.parentElement?.clientHeight || 260;

    if (width < 80 || height < 80) return null;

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

    if (!ctx) return null;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    ctx.clearRect(0, 0, width, height);

    canvas.onclick = null;

    const css = getComputedStyle(
      document.documentElement
    );

    const palette = options.export

      ? {

          text: "#172B40",

          muted: "#64748B",

          grid: "#DCE5ED"

        }

      : {

          text:
            css.getPropertyValue("--text").trim() ||
            "#EDF5FF",

          muted:
            css.getPropertyValue("--muted").trim() ||
            "#8296AE",

          grid:
            css.getPropertyValue("--border").trim() ||
            "#334155"

        };

    if (options.export) {

      ctx.fillStyle = "#FFFFFF";

      ctx.fillRect(0, 0, width, height);

    }

    return {

      canvas,
      ctx,
      width,
      height,
      palette,

      export: Boolean(options.export)

    };

  }

  function emptyChart(chart, message) {

    const { ctx, width, height, palette } = chart;

    ctx.fillStyle = palette.muted;

    ctx.textAlign = "center";

    ctx.font = "12px sans-serif";

    ctx.fillText(

      message || "유효한 측정 데이터가 없습니다.",

      width / 2,

      height / 2

    );

  }

  function drawLegend(chart, datasets) {

    const { ctx, width, palette } = chart;

    ctx.font = "11px sans-serif";

    const columns = width < 400 ? 2 : 3;

    const columnWidth = (width - 20) / columns;

    datasets.forEach((dataset, index) => {

      const x =
        10 + (index % columns) * columnWidth;

      const y =
        12 + Math.floor(index / columns) * 17;

      ctx.fillStyle =
        dataset.color || COLORS[index % COLORS.length];

      ctx.fillRect(x, y, 9, 9);

      ctx.fillStyle = palette.text;

      ctx.textAlign = "left";

      ctx.fillText(

        String(dataset.label),

        x + 14,

        y + 9,

        columnWidth - 20

      );

    });

    return Math.ceil(datasets.length / columns) * 17 + 20;

  }

  function drawGrid(chart, area, min, max, unit) {

    const { ctx, palette } = chart;

    ctx.font = "10px sans-serif";

    for (let i = 0; i <= 4; i++) {

      const value =
        min + (max - min) * i / 4;

      const y =
        area.bottom -
        i / 4 * area.height;

      ctx.strokeStyle = palette.grid;

      ctx.lineWidth = 1;

      ctx.beginPath();

      ctx.moveTo(area.left, y);

      ctx.lineTo(area.right, y);

      ctx.stroke();

      ctx.fillStyle = palette.muted;

      ctx.textAlign = "right";

      ctx.fillText(

        `${value.toFixed(1)}${unit || ""}`,

        area.left - 6,

        y + 3

      );

    }

  }


  /* =======================================================
     08. PRECISE TIME SERIES CHART

     시간값을 실제 X축 좌표로 사용한다.
     데이터 누락 구간은 연결하지 않는다.
  ======================================================= */

  function compressSeries(points, limit) {

    if (points.length <= limit) return points;

    const size = Math.ceil(
      points.length / Math.max(1, limit / 2)
    );

    const output = [];

    for (let i = 0; i < points.length; i += size) {

      const block = points.slice(i, i + size);

      if (block.some(point => !finite(point.value))) {

        output.push({

          time: block[0].time,

          value: null

        });

        continue;

      }

      let min = block[0];

      let max = block[0];

      block.forEach(point => {

        if (point.value < min.value) min = point;

        if (point.value > max.value) max = point;

      });

      output.push(

        ...[min, max].sort(
          (a, b) => a.time - b.time
        )

      );

    }

    return output;

  }

  function drawLineChart(target, datasets, options = {}) {

    const chart = prepareCanvas(target, options);

    if (!chart) return;

    const { ctx, width, height, palette } = chart;

    const all = datasets.flatMap(dataset =>

      dataset.points.filter(point =>

        finite(point.time) &&

        finite(point.value)

      )

    );

    if (!all.length) {

      emptyChart(chart);

      return;

    }

    let minX = Infinity;
    let maxX = -Infinity;

    let minY = Infinity;
    let maxY = -Infinity;

    all.forEach(point => {

      minX = Math.min(minX, point.time);

      maxX = Math.max(maxX, point.time);

      minY = Math.min(minY, point.value);

      maxY = Math.max(maxY, point.value);

    });

    if (options.angleScale) {

      minY = Math.min(0, minY);

      maxY = Math.max(180, maxY);

    } else {

      const margin =
        Math.max(0.5, (maxY - minY) * 0.1);

      minY -= margin;

      maxY += margin;

    }

    if (maxX <= minX) maxX = minX + 1;

    if (maxY <= minY) maxY = minY + 1;

    const top = drawLegend(chart, datasets);

    const area = {

      left: options.unit === "°/s²" ? 80 : 65,

      right: width - 15,

      top,

      bottom: height - 35

    };

    area.width = area.right - area.left;

    area.height = area.bottom - area.top;

    if (area.width <= 0 || area.height <= 0) return;

    const x = value =>

      area.left +
      (value - minX) /
      (maxX - minX) * area.width;

    const y = value =>

      area.bottom -
      (value - minY) /
      (maxY - minY) * area.height;

    drawGrid(

      chart,

      area,

      minY,

      maxY,

      options.unit

    );

    for (let i = 0; i <= 4; i++) {

      const time =
        minX + (maxX - minX) * i / 4;

      ctx.fillStyle = palette.muted;

      ctx.font = "10px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(

        options.labelFormatter

          ? options.labelFormatter(time)

          : `${time.toFixed(1)}s`,

        x(time),

        height - 13

      );

    }

    ctx.save();

    ctx.beginPath();

    ctx.rect(

      area.left,

      area.top,

      area.width,

      area.height

    );

    ctx.clip();

    datasets.forEach((dataset, index) => {

      const data = compressSeries(

        dataset.points,

        CONFIG.maximumChartPoints

      );

      ctx.strokeStyle =

        dataset.color || COLORS[index % COLORS.length];

      ctx.fillStyle = ctx.strokeStyle;

      ctx.lineWidth = 2;

      ctx.lineJoin = "round";

      ctx.beginPath();

      let previous = null;

      data.forEach(point => {

        if (!finite(point.value)) {

          previous = null;

          return;

        }

        const gap = previous

          ? point.time - previous.time

          : Infinity;

        if (

          !previous ||

          gap > (options.maximumGap ??
            CONFIG.maximumFrameGap)

        ) {

          ctx.moveTo(x(point.time), y(point.value));

        } else {

          ctx.lineTo(x(point.time), y(point.value));

        }

        previous = point;

      });

      ctx.stroke();

      if (data.length < 60) {

        data.forEach(point => {

          if (!finite(point.value)) return;

          ctx.beginPath();

          ctx.arc(

            x(point.time),

            y(point.value),

            3,

            0,

            Math.PI * 2

          );

          ctx.fill();

        });

      }

    });

    ctx.restore();

    if (!options.export && options.sync) {

      chart.canvas.onclick = event => {

        if (!$("syncCharts")?.checked) return;

        const rect =
          chart.canvas.getBoundingClientRect();

        const position =
          (event.clientX - rect.left) *
          width / rect.width;

        const time = minX +

          clamp(

            (position - area.left) / area.width,

            0,

            1

          ) * (maxX - minX);

        const camera = modules.get("camera");

        if (camera?.getSourceType?.() !== "file") {

          ui.toast(

            "연결된 원본 영상이 필요합니다.",

            "info"

          );

          return;

        }

        camera.pauseAnalysis?.(false);

        camera.seekTo?.(time);

        navigation.goToPage("camera");

        ui.toast(

          `영상 위치: ${formatTime(time)}`,

          "info"

        );

      };

    }

  }


  /* =======================================================
     09. GROUPED BAR CHART
  ======================================================= */

  function drawBarChart(

    target,

    labels,

    datasets,

    options = {}

  ) {

    const chart = prepareCanvas(target, options);

    if (!chart) return;

    const { ctx, width, height, palette } = chart;

    const values = datasets

      .flatMap(dataset => dataset.values)

      .filter(finite);

    if (!values.length || !labels.length) {

      emptyChart(chart);

      return;

    }

    let min = 0;
    let max = 0;

    values.forEach(value => {

      min = Math.min(min, value);

      max = Math.max(max, value);

    });

    max = Math.max(options.maximum || 0, max * 1.12, 1);

    if (min < 0) min *= 1.1;

    const top = drawLegend(chart, datasets);

    const area = {

      left: 60,

      right: width - 12,

      top,

      bottom: height - 42

    };

    area.width = area.right - area.left;

    area.height = area.bottom - area.top;

    if (area.width <= 0 || area.height <= 0) return;

    const y = value =>

      area.bottom -

      (value - min) / (max - min) *

      area.height;

    drawGrid(chart, area, min, max, options.unit);

    const group = area.width / labels.length;

    const barWidth = Math.min(

      32,

      group * 0.78 / datasets.length

    );

    labels.forEach((label, index) => {

      const center =

        area.left + group * (index + 0.5);

      datasets.forEach((dataset, seriesIndex) => {

        const value = dataset.values[index];

        if (!finite(value)) return;

        const x =

          center -

          barWidth * datasets.length / 2 +

          barWidth * seriesIndex;

        const y0 = y(0);

        const y1 = y(value);

        ctx.fillStyle =

          dataset.color ||
          COLORS[seriesIndex % COLORS.length];

        ctx.fillRect(

          x + 1,

          Math.min(y0, y1),

          Math.max(1, barWidth - 2),

          Math.abs(y1 - y0)

        );

        if (barWidth >= 15) {

          ctx.fillStyle = palette.text;

          ctx.textAlign = "center";

          ctx.font = "9px sans-serif";

          ctx.fillText(

            value.toFixed(options.digits ?? 1),

            x + barWidth / 2,

            value >= 0 ? y1 - 5 : y1 + 11

          );

        }

      });

      ctx.fillStyle = palette.muted;

      ctx.font = "10px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(

        label,

        center,

        height - 16,

        group - 4

      );

    });

  }


  /* =======================================================
     10. SCATTER & TRAJECTORY CHART
  ======================================================= */

  function drawScatterChart(target, points, options = {}) {

    const chart = prepareCanvas(target, options);

    if (!chart) return;

    const { ctx, width, height, palette } = chart;

    if (!points.length) {

      emptyChart(chart, "골반 좌표 데이터가 없습니다.");

      return;

    }

    const left = 40;

    const right = width - 20;

    const top = 25;

    const bottom = height - 35;

    const x = value =>
      left + value / 100 * (right - left);

    const y = value =>
      top + value / 100 * (bottom - top);

    for (let i = 0; i <= 4; i++) {

      const value = i * 25;

      ctx.strokeStyle = palette.grid;

      ctx.beginPath();

      ctx.moveTo(x(value), top);

      ctx.lineTo(x(value), bottom);

      ctx.moveTo(left, y(value));

      ctx.lineTo(right, y(value));

      ctx.stroke();

      ctx.fillStyle = palette.muted;

      ctx.font = "10px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(

        `${value}%`,

        x(value),

        bottom + 17

      );

      ctx.textAlign = "right";

      ctx.fillText(

        `${value}%`,

        left - 5,

        y(value) + 3

      );

    }

    const stride = Math.max(

      1,

      Math.ceil(points.length / 1000)

    );

    ctx.save();

    ctx.beginPath();

    ctx.rect(left, top, right - left, bottom - top);

    ctx.clip();

    let previous = null;

    points.forEach((point, index) => {

      if (index % stride !== 0) return;

      if (

        point.x < 0 || point.x > 100 ||

        point.y < 0 || point.y > 100

      ) {

        previous = null;

        return;

      }

      const color =

        `hsl(${210 - index /
          Math.max(1, points.length - 1) * 160},80%,55%)`;

      ctx.fillStyle = color;

      ctx.strokeStyle = color;

      if (

        previous &&

        point.time - previous.time <= 0.3

      ) {

        ctx.beginPath();

        ctx.moveTo(x(previous.x), y(previous.y));

        ctx.lineTo(x(point.x), y(point.y));

        ctx.stroke();

      }

      ctx.beginPath();

      ctx.arc(x(point.x), y(point.y), 2.8, 0, Math.PI * 2);

      ctx.fill();

      previous = point;

    });

    ctx.restore();

    ctx.fillStyle = palette.muted;

    ctx.font = "11px sans-serif";

    ctx.textAlign = "left";

    ctx.fillText("영상 좌표 · 아래 방향 +Y", 12, 12);

  }


  /* =======================================================
     11. HISTOGRAM ENGINE
  ======================================================= */

  function drawHistogram(target, values, options = {}) {

    const data = values.filter(finite);

    if (!data.length) {

      const chart = prepareCanvas(target, options);

      if (chart) emptyChart(chart);

      return;

    }

    const stats = statistics(data);

    const min = stats.min;

    const max = stats.max;

    const bins = Math.max(

      1,

      Math.min(10, Math.ceil(Math.sqrt(data.length)))

    );

    const size = Math.max(

      0.001,

      (max - min) / bins

    );

    const counts = Array(bins).fill(0);

    data.forEach(value => {

      const index = Math.min(

        bins - 1,

        Math.floor((value - min) / size)

      );

      counts[index]++;

    });

    const labels = counts.map(

      (_, index) =>

        (min + size * index).toFixed(2)

    );

    drawBarChart(

      target,

      labels,

      [

        {

          label: "구간별 빈도",

          values: counts,

          color: "#0EA5E9"

        }

      ],

      {

        ...options,

        unit: "회",

        digits: 0

      }

    );

  }


  /* =======================================================
     12. PERSONAL BASELINE RADAR

     경기력 점수 또는 신체 등급이 아닌
     이전 측정값 대비 변화 비율을 표시한다.
  ======================================================= */

  function drawRadarChart(target, data, options = {}) {

    const chart = prepareCanvas(target, options);

    if (!chart) return;

    const { ctx, width, height, palette } = chart;

    const items = data.filter(item =>

      finite(item.current) &&

      finite(item.baseline) &&

      item.baseline > 0.000001

    );

    if (items.length < 3) {

      emptyChart(

        chart,

        "동일 조건의 과거 측정 기록이 필요합니다."

      );

      return;

    }

    const ratios = items.map(item =>

      item.current / item.baseline * 100

    );

    const maximum = Math.max(

      150,

      Math.ceil(Math.max(...ratios) / 50) * 50

    );

    const cx = width / 2;

    const cy = height / 2 + 5;

    const radius = Math.max(

      20,

      Math.min(width, height) / 2 - 50

    );

    function point(index, value) {

      const angle =

        -Math.PI / 2 +

        index * Math.PI * 2 / items.length;

      const r = value / maximum * radius;

      return {

        x: cx + Math.cos(angle) * r,

        y: cy + Math.sin(angle) * r

      };

    }

    function polygon(values, color, fill, dashed = false) {

      ctx.beginPath();

      values.forEach((value, index) => {

        const p = point(index, value);

        if (index === 0) ctx.moveTo(p.x, p.y);

        else ctx.lineTo(p.x, p.y);

      });

      ctx.closePath();

      ctx.strokeStyle = color;

      ctx.lineWidth = 2;

      ctx.setLineDash(dashed ? [5, 4] : []);

      if (fill) {

        ctx.fillStyle = fill;

        ctx.fill();

      }

      ctx.stroke();

      ctx.setLineDash([]);

    }

    for (let level = 1; level <= 4; level++) {

      polygon(

        items.map(() => maximum * level / 4),

        palette.grid,

        null

      );

    }

    items.forEach((item, index) => {

      const p = point(index, maximum);

      ctx.strokeStyle = palette.grid;

      ctx.beginPath();

      ctx.moveTo(cx, cy);

      ctx.lineTo(p.x, p.y);

      ctx.stroke();

      const label = point(index, maximum * 1.15);

      ctx.fillStyle = palette.text;

      ctx.font = "11px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(

        item.label,

        label.x,

        label.y

      );

    });

    polygon(

      items.map(() => 100),

      "#94A3B8",

      null,

      true

    );

    polygon(

      ratios,

      "#0EA5E9",

      "rgba(14,165,233,0.18)"

    );

    ctx.fillStyle = palette.muted;

    ctx.font = "10px sans-serif";

    ctx.textAlign = "center";

    ctx.fillText(

      `이전 측정 = 100% · 표시 범위 0~${maximum}%`,

      cx,

      height - 10

    );

  }


  /* =======================================================
     13. JOINT POSITION HEATMAP
  ======================================================= */

  function drawHeatmap(target, frames, joints, options = {}) {

    const chart = prepareCanvas(target, {

      height: 260,

      ...options

    });

    if (!chart) return;

    const { ctx, width, height, palette } = chart;

    const columns = 32;

    const rows = 24;

    const cells = Array(columns * rows).fill(0);

    const indices = joints

      .map(joint => LANDMARK_INDEX[joint])

      .filter(index => Number.isInteger(index));

    let count = 0;

    frames.forEach(frame => {

      if (!frame.valid) return;

      indices.forEach(index => {

        const point = frame.landmarks?.[index];

        if (

          !point ||

          !finite(point.x) ||

          !finite(point.y) ||

          (point.visibility ?? 0) <

            state.settings.confidenceThreshold ||

          point.x < 0 || point.x > 1 ||

          point.y < 0 || point.y > 1

        ) return;

        const x = Math.min(

          columns - 1,

          Math.floor(point.x * columns)

        );

        const y = Math.min(

          rows - 1,

          Math.floor(point.y * rows)

        );

        cells[y * columns + x]++;

        count++;

      });

    });

    if (!count) {

      emptyChart(chart, "선택 관절의 좌표가 없습니다.");

      return;

    }

    const maximum = Math.max(...cells);

    const cellWidth = (width - 20) / columns;

    const cellHeight = (height - 35) / rows;

    cells.forEach((value, index) => {

      const x = index % columns;

      const y = Math.floor(index / columns);

      const intensity = maximum

        ? Math.sqrt(value / maximum)

        : 0;

      ctx.fillStyle = value

        ? `hsla(${220 - intensity * 220},90%,55%,${0.25 + intensity * 0.75})`

        : palette.grid;

      ctx.fillRect(

        10 + x * cellWidth,

        20 + y * cellHeight,

        Math.max(1, cellWidth - 1),

        Math.max(1, cellHeight - 1)

      );

    });

    ctx.fillStyle = palette.muted;

    ctx.textAlign = "left";

    ctx.font = "11px sans-serif";

    ctx.fillText(

      `영상 좌표 관측 빈도 · ${count}개 좌표`,

      10,

      12

    );

  }


  /* =======================================================
     14. COMPARABLE SESSION SELECTION
  ======================================================= */

  function sameConditions(a, b) {

    return Boolean(

      a && b &&

      a.athleteId &&

      a.athleteId === b.athleteId &&

      a.technique === b.technique &&

      a.view === b.view &&

      a.quality === b.quality

    );

  }

  function getBaseline(target = session.get()) {

    if (!target.athleteId) return null;

    return state.sessions

      .filter(item =>

        item.id !== target.id &&

        sameConditions(item, target) &&

        String(item.date || "") <=

          String(target.date || "") &&

        item.frames?.some(frame => frame.valid)

      )

      .sort((a, b) =>

        String(b.date || "").localeCompare(

          String(a.date || "")

        )

      )[0] || null;

  }

  function radarData(target, result) {

    const baseline = getBaseline(target);

    if (!baseline) return [];

    const previous = analyzeSession(baseline);

    return [

      "leftKnee",
      "rightKnee",
      "leftHip",
      "rightHip",
      "leftAnkle",
      "rightAnkle"

    ].map(joint => ({

      label: JOINTS[joint],

      current: result.joints[joint]?.angleStats.rom,

      baseline: previous.joints[joint]?.angleStats.rom

    }));

  }


  /* =======================================================
     15. ANALYTICS METRIC CARDS
  ======================================================= */

  function renderMetrics(result) {

    setText(

      "analyticsFrames",

      `${result.validFrames.toLocaleString("ko-KR")}`

    );

    setText(

      "analyticsDuration",

      format(result.measuredTime, 2, "초")

    );

    setText(

      "analyticsConfidence",

      finite(result.confidence)

        ? format(result.confidence * 100, 1, "%")

        : "--"

    );

    setText(

      "analyticsValidity",

      format(result.validity, 1, "%")

    );

  }


  /* =======================================================
     16. MAIN GRAPH RENDERER
  ======================================================= */

  function renderAnalyticsCharts(result, target) {

    const keys = selectedJoints();

    const unit = $("analyticsUnit")?.value || "degree";

    const seriesKey = {

      degree: "angle",

      velocity: "velocity",

      acceleration: "acceleration"

    }[unit] || "angle";

    const unitName = {

      angle: "°",

      velocity: "°/s",

      acceleration: "°/s²"

    }[seriesKey];

    const datasets = keys.map((joint, index) => ({

      label: JOINTS[joint] || joint,

      points: result.joints[joint]?.[seriesKey] || [],

      color: COLORS[index]

    }));

    drawLineChart(

      "jointAngleChart",

      datasets,

      {

        unit: unitName,

        angleScale: seriesKey === "angle",

        sync: true

      }

    );

    drawBarChart(

      "jointROMChart",

      ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

      [

        {

          label: "왼쪽",

          values:

            ["knee", "hip", "ankle", "elbow", "shoulder"]

              .map(key => result.symmetry[key]?.leftROM)

        },

        {

          label: "오른쪽",

          values:

            ["knee", "hip", "ankle", "elbow", "shoulder"]

              .map(key => result.symmetry[key]?.rightROM)

        }

      ],

      { unit: "°" }

    );

    drawBarChart(

      "jointSummaryChart",

      ["최소", "평균", "최대", "중앙값"],

      keys.map(joint => {

        const stats =

          result.joints[joint]?.angleStats || {};

        return {

          label: JOINTS[joint],

          values: [

            stats.min,

            stats.mean,

            stats.max,

            stats.median

          ]

        };

      }),

      { unit: "°" }

    );

    drawLineChart(

      "angularVelocityChart",

      keys.map(joint => ({

        label: JOINTS[joint],

        points: result.joints[joint]?.velocity || []

      })),

      {

        unit: "°/s",

        sync: true

      }

    );

    drawBarChart(

      "symmetryChart",

      ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

      [

        {

          label: "좌우 가동범위 차이",

          values:

            ["knee", "hip", "ankle", "elbow", "shoulder"]

              .map(key => result.symmetry[key]?.percentage),

          color: "#A78BFA"

        }

      ],

      { unit: "%" }

    );

    drawScatterChart(

      "hipScatterChart",

      result.hips

    );

    drawBarChart(

      "variabilityChart",

      ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

      ["left", "right"].map(side => ({

        label: side === "left" ? "왼쪽" : "오른쪽",

        values:

          ["Knee", "Hip", "Ankle", "Elbow", "Shoulder"]

            .map(name =>

              result.joints[`${side}${name}`]?.angleStats.sd

            )

      })),

      { unit: "°" }

    );

    const ski = modules.get("ski")

      ?.getReportData?.(target);

    const cycles =

      ski?.phases?.map(cycle => cycle.duration) || [];

    drawHistogram(

      "cycleDistributionChart",

      cycles

    );

    drawBarChart(

      "jointConfidenceChart",

      ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

      ["left", "right"].map(side => ({

        label: side === "left" ? "왼쪽" : "오른쪽",

        values:

          ["Knee", "Hip", "Ankle", "Elbow", "Shoulder"]

            .map(name =>

              result.jointConfidence[`${side}${name}`]

            )

      })),

      {

        unit: "%",

        maximum: 100

      }

    );

    drawRadarChart(

      "performanceRadarChart",

      radarData(target, result)

    );

    drawHeatmap(

      "jointHeatmapCanvas",

      orderedFrames(target),

      keys

    );

  }


  /* =======================================================
     17. PROFESSIONAL DATA TABLE
  ======================================================= */

  function makeTable(container, headers, rows) {

    container.replaceChildren();

    const table = document.createElement("table");

    table.className = "data-table";

    const head = document.createElement("thead");

    const header = document.createElement("tr");

    headers.forEach(label => {

      header.append(createElement("th", "", label));

    });

    head.append(header);

    const body = document.createElement("tbody");

    rows.forEach(values => {

      const row = document.createElement("tr");

      values.forEach(value => {

        row.append(

          createElement("td", "", String(value ?? "--"))

        );

      });

      body.append(row);

    });

    table.append(head, body);

    container.append(table);

    return table;

  }

  function renderDataTable(result) {

    const container = $("analyticsDataTable");

    if (!container) return;

    const headers = [

      "관절",

      "측정 수",

      "최소(°)",

      "최대(°)",

      "평균(°)",

      "중앙값(°)",

      "가동범위(°)",

      "표준편차",

      "각속도 RMS(°/s)",

      "각가속도 RMS(°/s²)"

    ];

    const rows = Object.entries(JOINTS)

      .map(([key, label]) => {

        const data = result.joints[key];

        const stats = data.angleStats;

        return [

          label,

          stats.count,

          format(stats.min),

          format(stats.max),

          format(stats.mean),

          format(stats.median),

          format(stats.rom),

          format(stats.sd, 2),

          format(data.velocityStats.rms, 2),

          format(data.accelerationStats.rms, 2)

        ];

      });

    makeTable(container, headers, rows);

  }


  /* =======================================================
     18. DATA QUALITY INTERPRETATION
  ======================================================= */

  function renderInterpretation(result) {

    const container = $("analyticsInterpretation");

    if (!container) return;

    container.replaceChildren();

    const messages = [];

    if (!result.totalFrames) {

      messages.push("먼저 스키 영상을 분석하세요.");

    } else {

      messages.push(

        `전체 ${result.totalFrames}개 프레임 중 ` +

        `${result.validFrames}개가 유효 프레임으로 분류되었습니다.`

      );

      if (

        finite(result.validity) &&

        result.validity < 70

      ) {

        messages.push(

          "유효 데이터 비율이 낮습니다. 가림, 화면 밖 이탈, 영상 품질을 확인하세요."

        );

      }

      messages.push(

        `연속 유효 데이터 시간: ${format(result.measuredTime, 2, "초")}`

      );

      messages.push(

        `수동 보정 프레임: ${result.correctedFrames}개`

      );

      messages.push(

        "좌우 관절 차이는 촬영 방향과 스키 주법의 특성을 고려하여 해석해야 합니다."

      );

    }

    messages.push(

      "각가속도는 좌표 잡음과 프레임 간격의 영향을 크게 받는 추정값입니다.",

      "가동범위의 증가나 감소가 반드시 경기력 향상을 의미하지 않습니다.",

      "모델 신뢰도는 실험실 계측 정확도와 동일하지 않습니다.",

      "영상 분석 수치는 부상 진단이나 재활 복귀 판정을 대신할 수 없습니다."

    );

    messages.forEach(message => {

      container.append(

        createElement("p", "muted", message)

      );

    });

  }


  /* =======================================================
     19. ANALYTICS REFRESH
  ======================================================= */

  function renderAnalytics() {

    if (state.currentPage !== "analytics") return;

    const target = session.get();

    const result = getResult();

    renderMetrics(result);

    renderAnalyticsCharts(result, target);

    renderDataTable(result);

    renderInterpretation(result);

  }


  /* =======================================================
     20. REAL-TIME JOINT CHARTS
  ======================================================= */

  function renderLiveCharts() {

    if (state.currentPage !== "camera") return;

    const frames = orderedFrames(session.get());

    const latest = frames[frames.length - 1]?.time || 0;

    const recent = frames.filter(

      frame => frame.time >=

        latest - CONFIG.liveChartDuration

    );

    [

      ["liveKneeChart", "Knee"],

      ["liveHipChart", "Hip"]

    ].forEach(([id, joint]) => {

      drawLineChart(

        id,

        ["left", "right"].map(side => ({

          label: JOINTS[`${side}${joint}`],

          points: getJointSeries(

            recent,

            `${side}${joint}`

          )

        })),

        {

          unit: "°",

          angleScale: true,

          sync: true

        }

      );

    });

  }

  function onFrameAdded() {

    const now = performance.now();

    if (

      now - lastLiveRefresh <

      CONFIG.liveRefreshInterval

    ) return;

    lastLiveRefresh = now;

    renderLiveCharts();

  }


  /* =======================================================
     21. DASHBOARD CHARTS
  ======================================================= */

  function renderDashboardCharts() {

    if (state.currentPage !== "dashboard") return;

    const days = [];

    const counts = [];

    for (let i = 6; i >= 0; i--) {

      const date = new Date();

      date.setDate(date.getDate() - i);

      const key = utils.localDate(date);

      days.push(key.slice(5));

      counts.push(

        state.sessions.filter(

          item => item.date === key

        ).length

      );

    }

    drawBarChart(

      "dashboardActivityChart",

      days,

      [

        {

          label: "최근 7일 분석 횟수",

          values: counts,

          color: "#0EA5E9"

        }

      ],

      {

        unit: "회",

        digits: 0

      }

    );

    const techniques = [

      "v1",

      "v2",

      "v2a",

      "double-pole",

      "glide",

      "other"

    ];

    drawBarChart(

      "dashboardTechniqueChart",

      ["V1", "V2", "V2A", "DP", "활주", "기타"],

      [

        {

          label: "주법별 저장 기록",

          values: techniques.map(key =>

            state.sessions.filter(item =>

              (

                item.metadata?.skiSettings?.technique ||

                item.technique

              ) === key

            ).length

          ),

          color: "#10B981"

        }

      ],

      {

        unit: "회",

        digits: 0

      }

    );

  }


  /* =======================================================
     22. COMPARISON DATA ENGINE
  ======================================================= */

  function compareSessions(a, b) {

    const first = analyzeSession(a);

    const second = analyzeSession(b);

    const conditions = sameConditions(a, b);

    const joints = Object.keys(JOINTS)

      .map(joint => {

        const before = first.joints[joint].angleStats;

        const after = second.joints[joint].angleStats;

        return {

          joint,

          label: JOINTS[joint],

          beforeROM: before.rom,

          afterROM: after.rom,

          beforeMean: before.mean,

          afterMean: after.mean,

          romChange: change(after.rom, before.rom),

          meanChange: change(after.mean, before.mean)

        };

      });

    const ski = modules.get("ski");

    const skiA = ski?.getReportData?.(a) || null;

    const skiB = ski?.getReportData?.(b) || null;

    return {

      a,
      b,

      first,
      second,

      joints,

      skiA,
      skiB,

      comparableConditions: conditions

    };

  }


  /* =======================================================
     23. COMPARISON VIDEO MANAGEMENT
  ======================================================= */

  function clearComparisonVideos() {

    comparisonSync = false;

    clearTimeout(syncTimer);

    synchronizing = false;

    $("syncComparisonBtn")?.classList.remove("active");

    ["compareVideoA", "compareVideoB"].forEach(id => {

      const video = $(id);

      if (!video) return;

      video.pause();

      video.removeAttribute("src");

      video.load();

    });

    comparisonURLs.forEach(url => {

      URL.revokeObjectURL(url);

    });

    comparisonURLs = [];

  }

  function nearestFrame(target, time) {

    const frames = orderedFrames(target);

    let left = 0;

    let right = frames.length - 1;

    if (right < 0) return null;

    while (left < right) {

      const middle = Math.floor((left + right) / 2);

      if (frames[middle].time < time) {

        left = middle + 1;

      } else {

        right = middle;

      }

    }

    const candidates = [

      frames[left],

      frames[left - 1]

    ].filter(Boolean);

    candidates.sort((a, b) =>

      Math.abs(a.time - time) -

      Math.abs(b.time - time)

    );

    const result = candidates[0];

    const tolerance = Math.max(

      0.06,

      1.5 / (target.fps || 30)

    );

    return result &&

      Math.abs(result.time - time) <= tolerance

        ? result

        : null;

  }

  function renderComparisonPose(side) {

    if (!comparison) return;

    const target = side === "A"

      ? comparison.a

      : comparison.b;

    const video = $(`compareVideo${side}`);

    const canvas = $(`compareCanvas${side}`);

    if (!video || !canvas) return;

    if (video.videoWidth && video.videoHeight) {

      if (

        canvas.width !== video.videoWidth ||

        canvas.height !== video.videoHeight

      ) {

        canvas.width = video.videoWidth;

        canvas.height = video.videoHeight;

      }

      canvas.parentElement.style.aspectRatio =

        `${video.videoWidth} / ${video.videoHeight}`;

    }

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (video.seeking || video.readyState < 2) return;

    const frame = nearestFrame(

      target,

      video.currentTime

    );

    if (!frame?.valid) return;

    modules.get("pose")?.drawSkeleton?.(

      ctx,

      frame.landmarks,

      canvas.width,

      canvas.height,

      {

        lines: true,

        joints: true

      }

    );

  }

  function loadComparisonVideo(side, target) {

    const video = $(`compareVideo${side}`);

    if (!video) return;

    if (!(target.originalVideo instanceof Blob)) {

      return;

    }

    const url = URL.createObjectURL(

      target.originalVideo

    );

    comparisonURLs.push(url);

    video.src = url;

    video.muted = true;

    video.playsInline = true;

    video.load();

  }


  /* =======================================================
     24. COMPARISON CHARTS & TABLE
  ======================================================= */

  function renderComparison() {

    if (!comparison) return;

    const {

      first,
      second,
      skiA,
      skiB,
      joints

    } = comparison;

    drawBarChart(

      "compareROMChart",

      ["좌 무릎", "우 무릎", "좌 고관절", "우 고관절"],

      [

        {

          label: "기준 분석 A",

          values:

            ["leftKnee", "rightKnee", "leftHip", "rightHip"]

              .map(key => first.joints[key].angleStats.rom)

        },

        {

          label: "비교 분석 B",

          values:

            ["leftKnee", "rightKnee", "leftHip", "rightHip"]

              .map(key => second.joints[key].angleStats.rom)

        }

      ],

      { unit: "°" }

    );

    drawBarChart(

      "compareCycleChart",

      ["평균", "왼쪽", "오른쪽"],

      [

        {

          label: "기준 분석 A",

          values: [

            skiA?.cycleTime,

            skiA?.leftCycle?.averageDuration,

            skiA?.rightCycle?.averageDuration

          ]

        },

        {

          label: "비교 분석 B",

          values: [

            skiB?.cycleTime,

            skiB?.leftCycle?.averageDuration,

            skiB?.rightCycle?.averageDuration

          ]

        }

      ],

      {

        unit: "초",

        digits: 2

      }

    );

    const container = $("comparisonTable");

    if (!container) return;

    makeTable(

      container,

      [

        "관절",

        "기준 평균",

        "비교 평균",

        "평균 변화",

        "기준 ROM",

        "비교 ROM",

        "ROM 변화"

      ],

      joints.map(item => [

        item.label,

        format(item.beforeMean, 1, "°"),

        format(item.afterMean, 1, "°"),

        signed(item.meanChange, 1, "°"),

        format(item.beforeROM, 1, "°"),

        format(item.afterROM, 1, "°"),

        signed(item.romChange, 1, "°")

      ])

    );

    const notice = createElement(

      "p",

      comparison.comparableConditions

        ? "muted"

        : "text-warning",

      comparison.comparableConditions

        ? "동일 선수·주법·촬영 방향·분석 모드의 기록입니다."

        : "측정 조건이 다릅니다. 수치 차이를 직접적인 경기력 변화로 해석하지 마세요."

    );

    container.prepend(notice);

    if (

      !(comparison.a.originalVideo instanceof Blob) ||

      !(comparison.b.originalVideo instanceof Blob)

    ) {

      container.append(

        createElement(

          "p",

          "muted",

          "원본 영상이 저장되지 않은 기록은 수치 비교만 가능합니다."

        )

      );

    }

  }

  function runComparison(notify = true) {

    const idA = $("compareSessionA")?.value;

    const idB = $("compareSessionB")?.value;

    const a = state.sessions.find(item => item.id === idA);

    const b = state.sessions.find(item => item.id === idB);

    if (!a || !b || a.id === b.id) {

      if (notify) {

        ui.toast(

          "서로 다른 분석 기록 두 개를 선택하세요.",

          "warning"

        );

      }

      return null;

    }

    clearComparisonVideos();

    comparison = compareSessions(a, b);

    loadComparisonVideo("A", a);

    loadComparisonVideo("B", b);

    renderComparison();

    events.emit("analytics:comparison-completed", comparison);

    if (notify) {

      ui.toast("비교 분석을 완료했습니다.", "success");

    }

    return comparison;

  }


  /* =======================================================
     25. COMPARISON VIDEO SYNCHRONIZATION

     영상 진행률 동기화.
     동일 동작 구간이 자동 정렬되는 것은 아니다.
  ======================================================= */

  function syncComparisonVideo(source, destination) {

    if (!comparisonSync || synchronizing) return;

    if (

      !finite(source.duration) ||

      !finite(destination.duration) ||

      source.duration <= 0 ||

      destination.duration <= 0

    ) return;

    const progress =

      source.currentTime / source.duration;

    const desired = clamp(

      progress * destination.duration,

      0,

      destination.duration

    );

    if (

      Math.abs(destination.currentTime - desired) < 0.15

    ) return;

    synchronizing = true;

    destination.currentTime = desired;

    clearTimeout(syncTimer);

    syncTimer = setTimeout(() => {

      synchronizing = false;

    }, 250);

  }

  function toggleComparisonSync() {

    const a = $("compareVideoA");

    const b = $("compareVideoB");

    if (

      !a || !b ||

      !finite(a.duration) ||

      !finite(b.duration) ||

      a.duration <= 0 ||

      b.duration <= 0

    ) {

      ui.toast(

        "두 원본 영상이 모두 필요합니다.",

        "warning"

      );

      return false;

    }

    comparisonSync = !comparisonSync;

    $("syncComparisonBtn")?.classList.toggle(

      "active",

      comparisonSync

    );

    if (comparisonSync) {

      b.pause();

      syncComparisonVideo(a, b);

    }

    setText(

      "syncComparisonBtn",

      comparisonSync

        ? "진행률 동기화 해제"

        : "영상 진행률 동기화"

    );

    return comparisonSync;

  }

  ["A", "B"].forEach(side => {

    const video = $(`compareVideo${side}`);

    if (!video) return;

    ["loadedmetadata", "seeked", "timeupdate"]

      .forEach(name => {

        video.addEventListener(name, () => {

          renderComparisonPose(side);

          if (side === "A") {

            syncComparisonVideo(

              video,

              $("compareVideoB")

            );

          }

        });

      });

  });


  /* =======================================================
     26. LONG-TERM ATHLETE DEVELOPMENT
  ======================================================= */

  function getProgressSessions() {

    const id = $("progressAthlete")?.value;

    if (!id) return [];

    const period = $("progressPeriod")?.value || "all";

    let records = state.sessions

      .filter(item =>

        item.athleteId === id &&

        item.frames?.some(frame => frame.valid)

      )

      .sort((a, b) =>

        String(b.date || "").localeCompare(

          String(a.date || "")

        )

      );

    const latest = records[0];

    if (!latest) return [];

    records = records.filter(item =>

      sameConditions(item, latest)

    );

    if (period !== "all") {

      const cutoff = new Date();

      cutoff.setDate(

        cutoff.getDate() - Number(period)

      );

      const date = utils.localDate(cutoff);

      records = records.filter(item =>

        String(item.date || "") >= date

      );

    }

    return records

      .slice(0, CONFIG.maximumProgressSessions)

      .reverse();

  }

  function renderProgress() {

    if (state.currentPage !== "progress") return;

    const records = getProgressSessions();

    const results = records.map(target => ({

      target,

      analytics: analyzeSession(target),

      ski: modules.get("ski")

        ?.getReportData?.(target)

    }));

    const options = {

      maximumGap: Infinity,

      labelFormatter: index =>

        records[Math.round(index)]?.date?.slice(5) || ""

    };

    function dataset(label, getter) {

      return {

        label,

        points: results.map((item, index) => ({

          time: index,

          value: getter(item)

        }))

      };

    }

    drawLineChart(

      "progressROMChart",

      [

        dataset(

          "왼쪽 무릎",

          item => item.analytics.joints.leftKnee.angleStats.rom

        ),

        dataset(

          "오른쪽 무릎",

          item => item.analytics.joints.rightKnee.angleStats.rom

        )

      ],

      { ...options, unit: "°" }

    );

    drawLineChart(

      "progressSymmetryChart",

      [

        dataset(

          "무릎 좌우 차이",

          item => item.analytics.symmetry.knee.percentage

        ),

        dataset(

          "고관절 좌우 차이",

          item => item.analytics.symmetry.hip.percentage

        )

      ],

      { ...options, unit: "%" }

    );

    drawLineChart(

      "progressConsistencyChart",

      [

        dataset(

          "반복 시간 변동계수",

          item => item.ski?.cycleCV

        )

      ],

      { ...options, unit: "%" }

    );

    drawLineChart(

      "progressCycleChart",

      [

        dataset(

          "평균 관절 반복 주기",

          item => item.ski?.cycleTime

        )

      ],

      { ...options, unit: "초" }

    );

    const page = $("page-progress");

    if (!page) return;

    let note = $("progressAnalysisNote");

    if (!note) {

      note = createElement("p", "muted");

      note.id = "progressAnalysisNote";

      page.querySelector(".section-heading")

        ?.insertAdjacentElement("afterend", note);

    }

    note.textContent = records.length

      ? `동일 선수·주법·촬영 방향·분석 모드의 ${records.length}개 기록을 비교합니다. 가로축 간격은 기록 순서입니다.`

      : "비교 가능한 개인 분석 기록이 없습니다.";

  }


  /* =======================================================
     27. GENERAL STATIC POSTURE OBSERVATION

     일반적인 신체 정렬의 단일 프레임 기록.
     총기 조작이나 조준 분석은 제공하지 않는다.
  ======================================================= */

  function renderPostureObservation() {

    const target = session.get();

    const container = $("postureMetrics");

    const canvas = $("postureCanvas");

    if (!container || !canvas) return;

    container.replaceChildren();

    if (target.technique !== "static") {

      container.textContent =

        "일반 정적 신체 자세로 등록된 영상이 필요합니다.";

      return;

    }

    const frame = orderedFrames(target).find(

      item => item.valid && item.landmarks?.length === 33

    );

    if (!frame) {

      container.textContent = "유효한 관절 좌표가 없습니다.";

      return;

    }

    canvas.width = frame.width || 1280;

    canvas.height = frame.height || 720;

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    modules.get("pose")?.drawSkeleton?.(

      ctx,

      frame.landmarks,

      canvas.width,

      canvas.height

    );

    makeTable(

      container,

      ["일반 신체 관찰", "2D 추정값"],

      [

        ["몸통 기울기", format(frame.angles?.trunk, 1, "°")],

        ["골반 기울기", format(frame.angles?.pelvis, 1, "°")],

        ["왼쪽 무릎", format(frame.angles?.leftKnee, 1, "°")],

        ["오른쪽 무릎", format(frame.angles?.rightKnee, 1, "°")]

      ]

    );

    ["postureVariationChart", "postureCenterChart"]

      .forEach(id => {

        const chart = prepareCanvas(id);

        if (chart) {

          emptyChart(chart, "일반 단일 자세 관찰 모드");

        }

      });

    container.append(

      createElement(

        "p",

        "muted",

        "일반적인 신체 정렬 기록이며 진단 또는 사격 자세 평가 기능이 아닙니다."

      )

    );

  }


  /* =======================================================
     28. CSV EXPORT ENGINE
  ======================================================= */

  function csvCell(value) {

    if (value === null || value === undefined) {

      return "";

    }

    let text = String(value);

    /*
      스프레드시트에서 사용자 입력 문자열을
      수식으로 실행하지 않도록 처리한다.
    */

    if (

      typeof value === "string" &&

      /^[\s]*[=+\-@]/.test(text)

    ) {

      text = "'" + text;

    }

    return `"${text.replaceAll('"', '""')}"`;

  }

  function createCSV(target = session.get()) {

    const frames = orderedFrames(target);

    const joints = Object.keys(JOINTS);

    const header = [

      "시간(초)",

      "프레임 유효 여부",

      "모델 신뢰도",

      "수동 보정 여부",

      ...joints.map(key => `${JOINTS[key]}(도)`),

      "골반 X(영상 비율)",

      "골반 Y(영상 비율)"

    ];

    const rows = frames.map(frame => [

      frame.time,

      frame.valid === true ? 1 : 0,

      frame.confidence ?? "",

      frame.corrected ? 1 : 0,

      ...joints.map(key =>

        frame.valid

          ? frame.angles?.[key] ?? ""

          : ""

      ),

      frame.valid ? frame.hipCenter?.x ?? "" : "",

      frame.valid ? frame.hipCenter?.y ?? "" : ""

    ]);

    return "\uFEFF" +

      [header, ...rows]

        .map(row => row.map(csvCell).join(","))

        .join("\r\n");

  }

  function exportCSV() {

    const target = session.get();

    if (!target.frames?.length) {

      ui.toast("내보낼 측정 데이터가 없습니다.", "warning");

      return;

    }

    downloadFile(

      createCSV(target),

      `SBL-analytics-${utils.localDate()}.csv`,

      "text/csv;charset=utf-8"

    );

    ui.toast("측정 CSV 파일을 생성했습니다.", "success");

  }


  /* =======================================================
     29. PROFESSIONAL REPORT CHART EXPORT

     화면이 숨겨져 있어도 별도의 캔버스에서
     보고서용 그래프를 다시 생성한다.
  ======================================================= */

  function getReportData(target = session.get()) {

    const result = analyzeSession(target);

    const ski = modules.get("ski")

      ?.getReportData?.(target) || null;

    return {

      ...result,

      ski,

      baselineId: getBaseline(target)?.id || null,

      measurementLimitations: [

        "모든 관절각은 영상 기반 추정 수치입니다.",

        "각속도 및 각가속도는 유효 좌표의 시간 차분으로 계산합니다.",

        "가동범위 및 좌우 차이는 실제 힘 또는 경기력 점수가 아닙니다.",

        "골반 이동 범위는 영상 화면의 상대 좌표입니다."

      ]

    };

  }

  function getChartImages(target = session.get()) {

    const result = analyzeSession(target);

    const output = [];

    if (!result.validFrames) return output;

    const options = {

      width: 900,

      height: 410,

      export: true

    };

    function exportChart(id, title, renderer) {

      const canvas = document.createElement("canvas");

      try {

        renderer(canvas);

        output.push({

          id,

          title,

          image: canvas.toDataURL("image/png")

        });

      } catch (error) {

        console.warn("리포트 그래프 생성 실패", error);

      }

    }

    [

      ["Knee", "무릎"],

      ["Hip", "고관절"],

      ["Ankle", "발목"],

      ["Elbow", "팔꿈치"],

      ["Shoulder", "어깨"]

    ].forEach(([key, label]) => {

      exportChart(

        `angle-${key}`,

        `${label} 관절각 시간 변화`,

        canvas => drawLineChart(

          canvas,

          ["left", "right"].map(side => ({

            label: JOINTS[`${side}${key}`],

            points:

              result.joints[`${side}${key}`]?.angle || []

          })),

          {

            ...options,

            unit: "°",

            angleScale: true

          }

        )

      );

    });

    exportChart(

      "rom-comparison",

      "좌우 관절 가동범위 비교",

      canvas => drawBarChart(

        canvas,

        ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

        ["left", "right"].map(side => ({

          label: side === "left" ? "왼쪽" : "오른쪽",

          values:

            ["Knee", "Hip", "Ankle", "Elbow", "Shoulder"]

              .map(key =>

                result.joints[`${side}${key}`].angleStats.rom

              )

        })),

        { ...options, unit: "°" }

      )

    );

    exportChart(

      "velocity",

      "무릎 관절 각속도",

      canvas => drawLineChart(

        canvas,

        ["leftKnee", "rightKnee"].map(key => ({

          label: JOINTS[key],

          points: result.joints[key].velocity

        })),

        { ...options, unit: "°/s" }

      )

    );

    exportChart(

      "acceleration",

      "무릎 관절 각가속도",

      canvas => drawLineChart(

        canvas,

        ["leftKnee", "rightKnee"].map(key => ({

          label: JOINTS[key],

          points: result.joints[key].acceleration

        })),

        { ...options, unit: "°/s²" }

      )

    );

    exportChart(

      "hip-trajectory",

      "골반 중심 영상 좌표 궤적",

      canvas => drawScatterChart(

        canvas,

        result.hips,

        options

      )

    );

    exportChart(

      "joint-confidence",

      "관절별 모델 신뢰도",

      canvas => drawBarChart(

        canvas,

        ["무릎", "고관절", "발목", "팔꿈치", "어깨"],

        ["left", "right"].map(side => ({

          label: side === "left" ? "왼쪽" : "오른쪽",

          values:

            ["Knee", "Hip", "Ankle", "Elbow", "Shoulder"]

              .map(key =>

                result.jointConfidence[`${side}${key}`]

              )

        })),

        {

          ...options,

          maximum: 100,

          unit: "%"

        }

      )

    );

    exportChart(

      "hip-heatmap",

      "좌우 고관절 관측 위치 히트맵",

      canvas => drawHeatmap(

        canvas,

        orderedFrames(target),

        ["leftHip", "rightHip"],

        options

      )

    );

    const baseline = radarData(target, result);

    if (baseline.filter(item =>

      finite(item.current) &&

      finite(item.baseline) &&

      item.baseline > 0

    ).length >= 3) {

      exportChart(

        "personal-baseline",

        "개인 기준 대비 가동범위 변화",

        canvas => drawRadarChart(

          canvas,

          baseline,

          options

        )

      );

    }

    const ski = modules.get("ski")

      ?.getReportData?.(target);

    const cycles = ski?.phases

      ?.map(cycle => cycle.duration) || [];

    if (cycles.length) {

      exportChart(

        "cycle-histogram",

        "관절 반복 주기 분포",

        canvas => drawHistogram(

          canvas,

          cycles,

          options

        )

      );

    }

    return output;

  }


  /* =======================================================
     30. REFRESH CONTROLLER
  ======================================================= */

  function renderCurrentPage() {

    switch (state.currentPage) {

      case "dashboard":

        renderDashboardCharts();

        break;

      case "camera":

        renderLiveCharts();

        break;

      case "analytics":

        renderAnalytics();

        break;

      case "progress":

        renderProgress();

        break;

      case "comparison":

        renderComparison();

        break;

      default:

        break;

    }

  }

  function scheduleRefresh() {

    if (refreshRequest !== null) return;

    refreshRequest = requestAnimationFrame(() => {

      refreshRequest = null;

      renderCurrentPage();

    });

  }

  function reset() {

    invalidateCache();

    lastLiveRefresh = 0;

    scheduleRefresh();

  }


  /* =======================================================
     31. USER INTERFACE EVENTS
  ======================================================= */

  $("refreshAnalyticsBtn")?.addEventListener(

    "click",

    () => {

      invalidateCache();

      renderAnalytics();

      ui.toast("분석 통계를 갱신했습니다.", "success");

    }

  );

  [

    "analyticsJoint",

    "analyticsSide",

    "analyticsUnit"

  ].forEach(id => {

    $(id)?.addEventListener(

      "change",

      renderAnalytics

    );

  });

  $("exportAnalyticsCSV")?.addEventListener(

    "click",

    exportCSV

  );

  $("runComparisonBtn")?.addEventListener(

    "click",

    () => runComparison()

  );

  $("syncComparisonBtn")?.addEventListener(

    "click",

    toggleComparisonSync

  );

  $("swapComparisonBtn")?.addEventListener(

    "click",

    () => {

      const a = $("compareSessionA");

      const b = $("compareSessionB");

      if (!a || !b) return;

      const previous = a.value;

      a.value = b.value;

      b.value = previous;

      runComparison(false);

    }

  );

  ["progressAthlete", "progressPeriod"].forEach(id => {

    $(id)?.addEventListener(

      "change",

      renderProgress

    );

  });

  $("runPostureAnalysisBtn")?.addEventListener(

    "click",

    renderPostureObservation

  );

  setText(

    "syncComparisonBtn",

    "영상 진행률 동기화"

  );


  /* =======================================================
     32. APPLICATION EVENT CONNECTION
  ======================================================= */

  events.on(

    "frame:added",

    onFrameAdded

  );

  events.on("analysis:finished", target => {

    invalidateCache();

    const result = analyzeSession(target);

    target.metrics = {

      totalFrames: result.totalFrames,

      validFrames: result.validFrames,

      validity: result.validity,

      confidence: result.confidence,

      measuredTime: result.measuredTime,

      correctedFrames: result.correctedFrames,

      joints: Object.fromEntries(

        Object.entries(result.joints).map(([key, data]) => [

          key,

          {

            angleStats: data.angleStats,

            velocityStats: data.velocityStats,

            accelerationStats: data.accelerationStats

          }

        ])

      ),

      symmetry: result.symmetry

    };

    session.markDirty();

    events.emit(

      "analytics:completed",

      result

    );

    scheduleRefresh();

  });

  events.on("pose:corrected", () => {

    invalidateCache();

    scheduleRefresh();

  });

  events.on("pose:data-changed", () => {

    invalidateCache();

    scheduleRefresh();

  });

  events.on("session:reset", reset);

  events.on("session:loaded", reset);

  events.on("database:updated", () => {

    invalidateCache();

    scheduleRefresh();

  });

  events.on("dashboard:render", scheduleRefresh);

  events.on("progress:requested", scheduleRefresh);

  events.on("settings:changed", scheduleRefresh);

  events.on("layout:resize", scheduleRefresh);

  events.on("page:changed", detail => {

    if (

      detail.previousPage === "comparison" &&

      detail.page !== "comparison"

    ) {

      $("compareVideoA")?.pause();

      $("compareVideoB")?.pause();

    }

    scheduleRefresh();

  });

  events.on("app:ready", scheduleRefresh);


  /* =======================================================
     33. DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    const result = getResult();

    return {

      engine: "SBL Professional Analytics",

      version: "1.0.0",

      totalFrames: result.totalFrames,

      validFrames: result.validFrames,

      validity: result.validity,

      measuredTime: result.measuredTime,

      supportedJoints: Object.keys(JOINTS).length,

      correctedFrames: result.correctedFrames,

      chartEngine: "Native Canvas 2D",

      comparisonAvailable: Boolean(comparison),

      synchronizationMode: "relative-video-progress",

      realForceMeasurement: false,

      coordinateType: "2D image-plane"

    };

  }


  /* =======================================================
     34. RESOURCE MANAGEMENT
  ======================================================= */

  function dispose() {

    if (refreshRequest !== null) {

      cancelAnimationFrame(refreshRequest);

      refreshRequest = null;

    }

    clearComparisonVideos();

    chartRegistry.clear();

    invalidateCache();

  }

  window.addEventListener("pagehide", event => {

    if (event.persisted) {

      $("compareVideoA")?.pause();

      $("compareVideoB")?.pause();

    } else {

      dispose();

    }

  });


  /* =======================================================
     35. MODULE INITIALIZATION
  ======================================================= */

  scheduleRefresh();

  console.info(

    "[SBL PRO] PROFESSIONAL ANALYTICS ENGINE READY"

  );


  /* =======================================================
     36. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    analyzeSession,

    getResult,

    getReportData,

    getChartImages,

    statistics,

    standardDeviation,

    percentageDifference,

    derivative,

    jointAnalysis,

    compareSessions,

    runComparison,

    getComparison: () => comparison,

    getBaseline,

    createCSV,

    exportCSV,

    renderAnalytics,

    renderProgress,

    renderDashboardCharts,

    renderLiveCharts,

    renderCurrentPage,

    getDiagnostics,

    invalidateCache,

    dispose

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE ANALYTICS
   VERSION 1.0.0
========================================================= */