
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 07 : motion3d.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   3D DIGITAL MOTION LAB ENGINE
   NATIVE CANVAS 3D PROJECTION SYSTEM
========================================================= */

const CONNECTIONS = [

  [0, 2], [0, 5],
  [2, 7], [5, 8],

  [11, 12],

  [11, 13], [13, 15],
  [12, 14], [14, 16],

  [15, 17], [15, 19], [15, 21],
  [16, 18], [16, 20], [16, 22],

  [11, 23], [12, 24],
  [23, 24],

  [23, 25], [25, 27],
  [24, 26], [26, 28],

  [27, 29], [29, 31], [27, 31],
  [28, 30], [30, 32], [28, 32]

];

const LEFT_JOINTS = new Set([

  11, 13, 15, 17, 19, 21,
  23, 25, 27, 29, 31

]);

const RIGHT_JOINTS = new Set([

  12, 14, 16, 18, 20, 22,
  24, 26, 28, 30, 32

]);

const COLORS = Object.freeze({

  background: "#06111F",

  skeleton: "#DCEBFA",

  left: "#38BDF8",

  right: "#34D399",

  center: "#FBBF24",

  ghost: "#94A3B8",

  grid: "rgba(148,163,184,0.15)",

  text: "#E0F2FE",

  muted: "#8296AE",

  trail: "#F472B6",

  xAxis: "#FB7185",

  yAxis: "#34D399",

  zAxis: "#38BDF8"

});


/* =========================================================
   01. MODULE INITIALIZATION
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
    clamp,
    setText,
    formatTime

  } = utils;

  const viewport = $("motion3DViewport");

  const referenceVideo = $("motionReferenceVideo");

  const canvas2D = $("motion2DCanvas");

  const placeholder = $("motion3DPlaceholder");

  const timeline = $("motion3DTimeline");

  if (!viewport || !canvas2D || !referenceVideo) {

    throw new Error(
      "3D 모션랩 화면을 찾을 수 없습니다."
    );

  }

  const canvas = document.createElement("canvas");

  canvas.id = "motion3DCanvas";

  canvas.tabIndex = 0;

  canvas.setAttribute(
    "aria-label",
    "3D 스키 인체 모션 모델"
  );

  viewport.append(canvas);

  const ctx = canvas.getContext("2d");

  const ctx2D = canvas2D.getContext("2d");

  if (!ctx || !ctx2D) {

    throw new Error(
      "Canvas 렌더링 기능을 지원하지 않습니다."
    );

  }


  /* =======================================================
     02. MOTION LAB STATE
  ======================================================= */

  const lab = {

    frames: [],

    index: 0,

    time: 0,

    duration: 0,

    playing: false,

    speed: 1,

    mode: "skeleton",

    yaw: 0.45,

    pitch: 0.15,

    zoom: 1,

    panX: 0,

    panY: 0,

    width: 0,

    height: 0,

    pixelRatio: 1,

    groundY: -0.9,

    modelHeight: 1.7,

    lastTick: null,

    requestId: null,

    referenceURL: null,

    referenceBlob: null,

    referenceReady: false,

    referenceNativePlayback: false,

    lastReferenceSeek: -Infinity,

    playbackGeneration: 0,

    sessionId: null,

    pointers: new Map(),

    lastPinchDistance: null,

    disposed: false

  };


  /* =======================================================
     03. GENERAL UTILITIES
  ======================================================= */

  function finite(value) {

    return typeof value === "number" &&
      Number.isFinite(value);

  }

  function validPoint(point) {

    const threshold =

      Number(state.settings.confidenceThreshold) || 0.6;

    return Boolean(

      point &&

      finite(point.x) &&

      finite(point.y) &&

      finite(point.z) &&

      (point.visibility ?? 0) >= threshold

    );

  }

  function validImagePoint(point) {

    return Boolean(

      point &&

      finite(point.x) &&

      finite(point.y) &&

      (point.visibility ?? 0) >=

        (state.settings.confidenceThreshold || 0.6)

    );

  }

  function checked(id, fallback = false) {

    const element = $(id);

    return element
      ? element.checked
      : fallback;

  }

  function isVisible() {

    return state.currentPage === "motion3d";

  }

  function getCurrentFrame() {

    return lab.frames[lab.index] || null;

  }

  function hasWorldData(frame) {

    if (

      !frame?.valid ||

      frame.worldLandmarks?.length !== 33

    ) {

      return false;

    }

    return frame.worldLandmarks.filter(

      validPoint

    ).length >= 6;

  }

  function colorForJoint(index) {

    if (LEFT_JOINTS.has(index)) {

      return COLORS.left;

    }

    if (RIGHT_JOINTS.has(index)) {

      return COLORS.right;

    }

    return COLORS.skeleton;

  }

  function median(values) {

    const sorted = values

      .filter(finite)

      .sort((a, b) => a - b);

    if (!sorted.length) return null;

    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2

      ? sorted[middle]

      : (sorted[middle - 1] + sorted[middle]) / 2;

  }


  /* =======================================================
     04. FRAME DATA MANAGEMENT
  ======================================================= */

  function findNearestIndex(time) {

    if (!lab.frames.length) return -1;

    let left = 0;

    let right = lab.frames.length - 1;

    while (left < right) {

      const middle = Math.floor(

        (left + right) / 2

      );

      if (lab.frames[middle].time < time) {

        left = middle + 1;

      } else {

        right = middle;

      }

    }

    if (left === 0) return 0;

    const before = lab.frames[left - 1];

    const after = lab.frames[left];

    return Math.abs(before.time - time) <=

      Math.abs(after.time - time)

        ? left - 1

        : left;

  }

  function findFrameAt(time) {

    const index = findNearestIndex(time);

    if (index < 0) return null;

    const frame = lab.frames[index];

    /*
      데이터가 없는 시간대에 다른 자세를
      임의로 생성하지 않는다.
    */

    const fps =

      Number(session.get().fps) ||

      Number(state.settings.targetFPS) ||

      30;

    const tolerance = Math.max(

      0.06,

      1.5 / fps

    );

    return Math.abs(frame.time - time) <= tolerance

      ? frame

      : null;

  }

  function calculateModelDimensions() {

    const heights = [];

    const footPositions = [];

    const step = Math.max(

      1,

      Math.ceil(lab.frames.length / 150)

    );

    for (

      let i = 0;

      i < lab.frames.length;

      i += step

    ) {

      const frame = lab.frames[i];

      if (!hasWorldData(frame)) continue;

      const points = frame.worldLandmarks

        .filter(validPoint);

      const y = points.map(point => -point.y);

      heights.push(

        Math.max(...y) -

        Math.min(...y)

      );

      const feet = [

        frame.worldLandmarks[27],

        frame.worldLandmarks[28],

        frame.worldLandmarks[29],

        frame.worldLandmarks[30],

        frame.worldLandmarks[31],

        frame.worldLandmarks[32]

      ].filter(validPoint);

      if (feet.length) {

        footPositions.push(

          Math.min(

            ...feet.map(point => -point.y)

          )

        );

      }

    }

    lab.modelHeight = clamp(

      median(heights) || 1.7,

      0.5,

      3

    );

    lab.groundY = median(footPositions) ?? -0.9;

  }

  function loadFrames(saved = session.get()) {

    pause();

    lab.sessionId = saved.id;

    lab.frames = (saved.frames || [])

      .filter(frame =>

        finite(frame?.time) &&

        frame.time >= 0

      )

      .slice()

      .sort((a, b) => a.time - b.time);

    lab.index = 0;

    lab.time = lab.frames[0]?.time || 0;

    lab.duration =

      lab.frames[lab.frames.length - 1]?.time || 0;

    calculateModelDimensions();

    if (timeline) {

      timeline.min = 0;

      timeline.max = Math.max(

        0,

        lab.frames.length - 1

      );

      timeline.step = 1;

      timeline.value = 0;

    }

    updateControls();

    updateInformation();

    return lab.frames.length;

  }


  /* =======================================================
     05. REFERENCE VIDEO MANAGEMENT
  ======================================================= */

  function clearReferenceVideo() {

    referenceVideo.pause();

    referenceVideo.removeAttribute("src");

    referenceVideo.load();

    if (lab.referenceURL) {

      URL.revokeObjectURL(lab.referenceURL);

    }

    lab.referenceURL = null;

    lab.referenceBlob = null;

    lab.referenceReady = false;

    lab.referenceNativePlayback = false;

  }

  function attachReferenceVideo() {

    const current = session.get();

    const camera = modules.get("camera");

    const blob =

      current.originalVideo ||

      camera?.getSourceFile?.();

    if (!(blob instanceof Blob)) {

      clearReferenceVideo();

      return false;

    }

    if (lab.referenceBlob === blob) {

      return true;

    }

    clearReferenceVideo();

    lab.referenceBlob = blob;

    lab.referenceURL = URL.createObjectURL(blob);

    referenceVideo.src = lab.referenceURL;

    referenceVideo.muted = true;

    referenceVideo.playsInline = true;

    referenceVideo.preload = "metadata";

    referenceVideo.load();

    return true;

  }

  function resizeReferenceCanvas() {

    const width =

      referenceVideo.videoWidth ||

      getCurrentFrame()?.width ||

      session.get().width ||

      1280;

    const height =

      referenceVideo.videoHeight ||

      getCurrentFrame()?.height ||

      session.get().height ||

      720;

    if (

      canvas2D.width !== width ||

      canvas2D.height !== height

    ) {

      canvas2D.width = width;

      canvas2D.height = height;

    }

    const stage = canvas2D.parentElement;

    if (stage) {

      stage.style.aspectRatio =

        `${width} / ${height}`;

    }

  }

  function syncReferenceVideo(force = false) {

    if (!lab.referenceReady) return;

    const duration = referenceVideo.duration;

    if (!finite(duration)) return;

    const target = clamp(

      lab.time,

      0,

      duration

    );

    const now = performance.now();

    const difference = Math.abs(

      referenceVideo.currentTime - target

    );

    const tolerance = lab.playing

      ? 0.12

      : 0.015;

    if (

      force ||

      (

        difference > tolerance &&

        !referenceVideo.seeking &&

        now - lab.lastReferenceSeek > 90

      )

    ) {

      try {

        referenceVideo.currentTime = target;

        lab.lastReferenceSeek = now;

      } catch (error) {

        console.warn(
          "[MOTION LAB] 영상 동기화 실패",
          error
        );

      }

    }

  }

  referenceVideo.addEventListener(

    "loadedmetadata",

    () => {

      lab.referenceReady = true;

      resizeReferenceCanvas();

      syncReferenceVideo(true);

      render2D();

      updateInformation();

    }

  );

  referenceVideo.addEventListener(

    "seeked",

    render2D

  );

  referenceVideo.addEventListener(

    "timeupdate",

    () => {

      if (isVisible()) render2D();

    }

  );

  referenceVideo.addEventListener(

    "error",

    () => {

      if (!lab.referenceURL) return;

      lab.referenceReady = false;

      lab.referenceNativePlayback = false;

      referenceVideo.pause();

      updateInformation();

      render2D();

    }

  );


  /* =======================================================
     06. RESPONSIVE HIGH-DPI CANVAS
  ======================================================= */

  function resize() {

    const rect = viewport.getBoundingClientRect();

    if (rect.width < 10 || rect.height < 10) {

      return false;

    }

    const ratio = Math.min(

      window.devicePixelRatio || 1,

      2

    );

    lab.width = rect.width;

    lab.height = rect.height;

    lab.pixelRatio = ratio;

    canvas.width = Math.round(

      rect.width * ratio

    );

    canvas.height = Math.round(

      rect.height * ratio

    );

    canvas.style.width = `${rect.width}px`;

    canvas.style.height = `${rect.height}px`;

    ctx.setTransform(

      ratio,

      0,

      0,

      ratio,

      0,

      0

    );

    render3D();

    return true;

  }


  /* =======================================================
     07. NATIVE 3D PROJECTION ENGINE
  ======================================================= */

  function toScenePoint(point) {

    if (!validPoint(point)) return null;

    return {

      x: point.x,

      y: -point.y,

      z: -point.z

    };

  }

  function rotatePoint(point) {

    const cy = Math.cos(lab.yaw);

    const sy = Math.sin(lab.yaw);

    const cp = Math.cos(lab.pitch);

    const sp = Math.sin(lab.pitch);

    const x = point.x * cy + point.z * sy;

    const z = -point.x * sy + point.z * cy;

    const y = point.y;

    return {

      x,

      y: y * cp - z * sp,

      z: y * sp + z * cp

    };

  }

  function project(point) {

    if (!point) return null;

    const rotated = rotatePoint(point);

    const scale =

      Math.min(

        lab.width,

        lab.height

      ) * 0.72 /

      lab.modelHeight *

      lab.zoom;

    /*
      Orthographic projection

      AI 추정 좌표를 화면에 투영한다.
      원근법으로 인해 신체 분절 길이가 달라
      보이는 현상을 줄이는 방식이다.
    */

    return {

      x:

        lab.width / 2 +

        rotated.x * scale +

        lab.panX,

      y:

        lab.height * 0.48 -

        rotated.y * scale +

        lab.panY,

      depth: rotated.z,

      scale

    };

  }

  function projectLandmark(point) {

    return project(

      toScenePoint(point)

    );

  }


  /* =======================================================
     08. DRAWING PRIMITIVES
  ======================================================= */

  function line(a, b, color, width = 2) {

    if (!a || !b) return;

    ctx.strokeStyle = color;

    ctx.lineWidth = width;

    ctx.lineCap = "round";

    ctx.lineJoin = "round";

    ctx.beginPath();

    ctx.moveTo(a.x, a.y);

    ctx.lineTo(b.x, b.y);

    ctx.stroke();

  }

  function circle(point, radius, color) {

    if (!point) return;

    ctx.fillStyle = color;

    ctx.beginPath();

    ctx.arc(

      point.x,

      point.y,

      radius,

      0,

      Math.PI * 2

    );

    ctx.fill();

  }

  function text(

    value,

    x,

    y,

    color = COLORS.text,

    size = 12,

    align = "left"

  ) {

    ctx.fillStyle = color;

    ctx.font = `${size}px sans-serif`;

    ctx.textAlign = align;

    ctx.textBaseline = "middle";

    ctx.fillText(

      String(value),

      x,

      y

    );

  }


  /* =======================================================
     09. 3D ENVIRONMENT
  ======================================================= */

  function drawBackground() {

    const gradient = ctx.createRadialGradient(

      lab.width / 2,

      lab.height * 0.4,

      0,

      lab.width / 2,

      lab.height / 2,

      Math.max(lab.width, lab.height) * 0.7

    );

    gradient.addColorStop(0, "#142A40");

    gradient.addColorStop(1, "#030913");

    ctx.fillStyle = gradient;

    ctx.fillRect(

      0,

      0,

      lab.width,

      lab.height

    );

  }

  function drawGroundGrid() {

    if (!checked("motion3DGrid", true)) {

      return;

    }

    const size = 2;

    const step = 0.25;

    const y = lab.groundY;

    ctx.save();

    for (

      let i = -size;

      i <= size + 0.001;

      i += step

    ) {

      line(

        project({ x: i, y, z: -size }),

        project({ x: i, y, z: size }),

        COLORS.grid,

        1

      );

      line(

        project({ x: -size, y, z: i }),

        project({ x: size, y, z: i }),

        COLORS.grid,

        1

      );

    }

    ctx.restore();

  }

  function drawAxes() {

    if (!checked("motion3DAxes", true)) {

      return;

    }

    const origin = project({

      x: 0,

      y: lab.groundY,

      z: 0

    });

    const axes = [

      {

        name: "X",

        color: COLORS.xAxis,

        point: {

          x: 0.5,

          y: lab.groundY,

          z: 0

        }

      },

      {

        name: "Y",

        color: COLORS.yAxis,

        point: {

          x: 0,

          y: lab.groundY + 0.5,

          z: 0

        }

      },

      {

        name: "Z",

        color: COLORS.zAxis,

        point: {

          x: 0,

          y: lab.groundY,

          z: 0.5

        }

      }

    ];

    axes.forEach(axis => {

      const endpoint = project(axis.point);

      line(

        origin,

        endpoint,

        axis.color,

        2

      );

      text(

        axis.name,

        endpoint.x + 5,

        endpoint.y - 5,

        axis.color,

        11

      );

    });

  }


  /* =======================================================
     10. SKELETON MODEL RENDERING
  ======================================================= */

  function drawSkeleton(

    frame,

    drawOptions = {}

  ) {

    if (!hasWorldData(frame)) return;

    const {

      alpha = 1,

      ghost = false,

      mode = lab.mode

    } = drawOptions;

    const points = frame.worldLandmarks.map(

      projectLandmark

    );

    ctx.save();

    ctx.globalAlpha = alpha;

    const bones = CONNECTIONS

      .filter(([a, b]) => points[a] && points[b])

      .map(([a, b]) => ({

        a,

        b,

        depth:

          (points[a].depth + points[b].depth) / 2

      }))

      .sort((a, b) => a.depth - b.depth);

    if (mode !== "joints") {

      bones.forEach(bone => {

        const a = points[bone.a];

        const b = points[bone.b];

        const color = ghost

          ? COLORS.ghost

          : colorForJoint(bone.b);

        let width = mode === "segments"

          ? 11

          : 3.5;

        width *= clamp(

          lab.zoom,

          0.6,

          1.8

        );

        if (!ghost) {

          line(

            a,

            b,

            "rgba(0,0,0,0.45)",

            width + 3

          );

        }

        line(a, b, color, width);

      });

    }

    if (!ghost) {

      points.forEach((point, index) => {

        if (!point) return;

        const radius =

          mode === "joints" ? 5.5 : 4;

        circle(

          point,

          radius + 1.5,

          "#07111F"

        );

        circle(

          point,

          radius,

          colorForJoint(index)

        );

      });

    }

    drawTorsoCenter(points, ghost);

    ctx.restore();

  }

  function midpoint2D(a, b) {

    if (!a || !b) return null;

    return {

      x: (a.x + b.x) / 2,

      y: (a.y + b.y) / 2

    };

  }

  function drawTorsoCenter(points, ghost) {

    const shoulders = midpoint2D(

      points[11],

      points[12]

    );

    const hips = midpoint2D(

      points[23],

      points[24]

    );

    if (lab.mode !== "joints") {

      line(

        shoulders,

        hips,

        ghost

          ? COLORS.ghost

          : COLORS.skeleton,

        3

      );

    }

    if (hips && !ghost) {

      circle(

        hips,

        5,

        COLORS.center

      );

    }

  }


  /* =======================================================
     11. MOTION GHOST SYSTEM
  ======================================================= */

  function drawGhosts() {

    if (

      lab.mode !== "ghost" &&

      !checked("motion3DGhost")

    ) {

      return;

    }

    const interval = 0.18;

    const count = 6;

    for (

      let i = count;

      i >= 1;

      i--

    ) {

      const time = lab.time - interval * i;

      if (time < 0) continue;

      const frame = findFrameAt(time);

      if (!hasWorldData(frame)) continue;

      drawSkeleton(

        frame,

        {

          ghost: true,

          mode: "skeleton",

          alpha: 0.06 + (count - i) * 0.055

        }

      );

    }

  }


  /* =======================================================
     12. RELATIVE JOINT TRAJECTORY
  ======================================================= */

  function drawMotionTrail() {

    if (!checked("motion3DTrail")) {

      return;

    }

    /*
      MediaPipe의 worldLandmarks는 골반 중심
      기준 좌표이므로, 실제 이동 거리나 스키장의
      전역 위치로 해석할 수 없다.

      여기에서는 골반 기준 손목·발목의
      상대적인 움직임만 표시한다.
    */

    const joints = [

      { index: 15, color: "#38BDF8" },

      { index: 16, color: "#34D399" },

      { index: 27, color: "#FBBF24" },

      { index: 28, color: "#F472B6" }

    ];

    const start = Math.max(0, lab.index - 120);

    joints.forEach(joint => {

      let previous = null;

      let previousTime = null;

      ctx.save();

      ctx.globalAlpha = 0.65;

      for (

        let i = start;

        i <= lab.index;

        i += 2

      ) {

        const frame = lab.frames[i];

        if (!hasWorldData(frame)) {

          previous = null;

          previousTime = null;

          continue;

        }

        const point = projectLandmark(

          frame.worldLandmarks[joint.index]

        );

        if (!point) {

          previous = null;

          previousTime = null;

          continue;

        }

        if (

          previous &&

          previousTime !== null &&

          frame.time - previousTime <= 0.3

        ) {

          line(

            previous,

            point,

            joint.color,

            1.5

          );

        }

        previous = point;

        previousTime = frame.time;

      }

      ctx.restore();

    });

  }


  /* =======================================================
     13. VIEWPORT HUD
  ======================================================= */

  function drawHUD(frame) {

    text(

      "SBL PRO · 3D MOTION LAB",

      15,

      18,

      COLORS.text,

      11

    );

    text(

      "AI-ESTIMATED MODEL",

      15,

      35,

      COLORS.muted,

      10

    );

    text(

      `${formatTime(lab.time)} · FRAME ${lab.frames.length ? lab.index + 1 : 0}/${lab.frames.length}`,

      15,

      lab.height - 18,

      COLORS.text,

      10

    );

    text(

      `ZOOM ${Math.round(lab.zoom * 100)}%`,

      lab.width - 12,

      18,

      COLORS.muted,

      10,

      "right"

    );

    if (finite(frame?.confidence)) {

      text(

        `신뢰도 ${(frame.confidence * 100).toFixed(1)}%`,

        lab.width - 12,

        lab.height - 18,

        COLORS.text,

        10,

        "right"

      );

    }

    if (checked("motion3DTrail")) {

      text(

        "골반 기준 상대 관절 궤적",

        15,

        52,

        COLORS.muted,

        10

      );

    }

  }

  function drawUnavailable(message) {

    text(

      message,

      lab.width / 2,

      lab.height / 2,

      COLORS.muted,

      13,

      "center"

    );

  }


  /* =======================================================
     14. MAIN 3D RENDERER
  ======================================================= */

  function render3D() {

    if (!lab.width || !lab.height) return;

    ctx.setTransform(

      lab.pixelRatio,

      0,

      0,

      lab.pixelRatio,

      0,

      0

    );

    ctx.clearRect(

      0,

      0,

      lab.width,

      lab.height

    );

    drawBackground();

    drawGroundGrid();

    drawAxes();

    const frame = findFrameAt(lab.time);

    if (hasWorldData(frame)) {

      drawGhosts();

      drawMotionTrail();

      drawSkeleton(frame);

    } else {

      drawUnavailable(

        lab.frames.length

          ? "이 시간대의 유효한 3D 좌표가 없습니다."

          : "먼저 스키 영상을 분석하세요."

      );

    }

    drawHUD(frame);

    if (placeholder) {

      placeholder.hidden = true;

    }

  }


  /* =======================================================
     15. SYNCHRONIZED 2D SKELETON
  ======================================================= */

  function render2D() {

    resizeReferenceCanvas();

    const width = canvas2D.width;

    const height = canvas2D.height;

    ctx2D.clearRect(

      0,

      0,

      width,

      height

    );

    const time = lab.referenceReady

      ? referenceVideo.currentTime

      : lab.time;

    if (

      lab.referenceReady &&

      referenceVideo.seeking

    ) {

      return;

    }

    const frame = findFrameAt(time);

    if (!frame?.valid) return;

    if (frame.landmarks?.length !== 33) {

      return;

    }

    const pose = modules.get("pose");

    if (pose?.drawSkeleton) {

      pose.drawSkeleton(

        ctx2D,

        frame.landmarks,

        width,

        height,

        {

          lines: true,

          joints: true

        }

      );

    } else {

      drawBasic2DSkeleton(frame);

    }

    draw2DHipTrajectory(time);

  }

  function drawBasic2DSkeleton(frame) {

    const width = canvas2D.width;

    const height = canvas2D.height;

    const points = frame.landmarks;

    ctx2D.lineWidth = Math.max(

      2,

      width / 400

    );

    ctx2D.lineCap = "round";

    CONNECTIONS.forEach(([a, b]) => {

      const p1 = points[a];

      const p2 = points[b];

      if (

        !validImagePoint(p1) ||

        !validImagePoint(p2)

      ) {

        return;

      }

      ctx2D.strokeStyle = colorForJoint(b);

      ctx2D.beginPath();

      ctx2D.moveTo(

        p1.x * width,

        p1.y * height

      );

      ctx2D.lineTo(

        p2.x * width,

        p2.y * height

      );

      ctx2D.stroke();

    });

    points.forEach((point, index) => {

      if (!validImagePoint(point)) return;

      ctx2D.fillStyle = colorForJoint(index);

      ctx2D.beginPath();

      ctx2D.arc(

        point.x * width,

        point.y * height,

        Math.max(3, width / 300),

        0,

        Math.PI * 2

      );

      ctx2D.fill();

    });

  }

  function draw2DHipTrajectory(time) {

    if (!checked("motion3DTrail")) return;

    const end = findNearestIndex(time);

    if (end < 0) return;

    const start = Math.max(0, end - 100);

    let previous = null;

    let previousTime = null;

    ctx2D.strokeStyle = COLORS.center;

    ctx2D.lineWidth = 3;

    for (let i = start; i <= end; i++) {

      const frame = lab.frames[i];

      const hip = frame.hipCenter;

      if (

        !frame.valid ||

        !hip ||

        !finite(hip.x) ||

        !finite(hip.y) ||

        frame.time > time

      ) {

        previous = null;

        previousTime = null;

        continue;

      }

      const point = {

        x: hip.x * canvas2D.width,

        y: hip.y * canvas2D.height

      };

      if (

        previous &&

        previousTime !== null &&

        frame.time - previousTime <= 0.3

      ) {

        ctx2D.beginPath();

        ctx2D.moveTo(previous.x, previous.y);

        ctx2D.lineTo(point.x, point.y);

        ctx2D.stroke();

      }

      previous = point;

      previousTime = frame.time;

    }

  }


  /* =======================================================
     16. MOTION PLAYBACK CONTROLS
  ======================================================= */

  function updateControls() {

    const available = lab.frames.length > 0;

    if ($("motion3DPlayBtn")) {

      $("motion3DPlayBtn").disabled =

        !available || lab.playing;

    }

    if ($("motion3DPauseBtn")) {

      $("motion3DPauseBtn").disabled =

        !lab.playing;

    }

    if ($("motion3DCaptureBtn")) {

      $("motion3DCaptureBtn").disabled =

        !hasWorldData(findFrameAt(lab.time));

    }

    if (timeline) {

      timeline.disabled = !available;

      timeline.value = lab.index;

    }

  }

  function setTime(value, forceSync = false) {

    if (!lab.frames.length) return;

    const startTime = lab.frames[0].time;

    lab.time = clamp(

      Number(value) || 0,

      startTime,

      lab.duration

    );

    lab.index = Math.max(

      0,

      findNearestIndex(lab.time)

    );

    syncReferenceVideo(forceSync);

    updateControls();

    render3D();

    render2D();

  }

  function setFrame(index) {

    if (!lab.frames.length) return;

    const safeIndex = clamp(

      Math.round(Number(index) || 0),

      0,

      lab.frames.length - 1

    );

    pause();

    setTime(

      lab.frames[safeIndex].time,

      true

    );

    updateInformation();

  }

  async function play() {

    if (

      lab.playing ||

      lab.frames.length < 2

    ) {

      return false;

    }

    if (lab.time >= lab.duration) {

      lab.time = lab.frames[0].time;

    }

    lab.playing = true;

    lab.lastTick = null;

    const generation = ++lab.playbackGeneration;

    if (lab.referenceReady) {

      syncReferenceVideo(true);

      try {

        referenceVideo.playbackRate = lab.speed;

        await referenceVideo.play();

        if (

          lab.playing &&

          generation === lab.playbackGeneration

        ) {

          lab.referenceNativePlayback = true;

        } else {

          referenceVideo.pause();

        }

      } catch {

        /*
          일부 모바일 브라우저에서 특정 슬로모션
          속도를 지원하지 않는 경우 모델 시간과
          영상 탐색 방식으로 동기화를 유지한다.
        */

        lab.referenceNativePlayback = false;

        referenceVideo.pause();

      }

    }

    if (

      !lab.playing ||

      generation !== lab.playbackGeneration

    ) {

      return false;

    }

    updateControls();

    scheduleRender();

    return true;

  }

  function pause() {

    lab.playing = false;

    lab.playbackGeneration++;

    lab.lastTick = null;

    lab.referenceNativePlayback = false;

    referenceVideo.pause();

    syncReferenceVideo(true);

    updateControls();

    if (!checked("motion3DAutoRotate")) {

      cancelRender();

    }

  }

  function changeSpeed(value) {

    lab.speed = clamp(

      Number(value) || 1,

      0.1,

      1

    );

    if (lab.referenceNativePlayback) {

      try {

        referenceVideo.playbackRate = lab.speed;

      } catch {

        referenceVideo.pause();

        lab.referenceNativePlayback = false;

      }

    }

  }


  /* =======================================================
     17. ANIMATION LOOP
  ======================================================= */

  function scheduleRender() {

    if (lab.disposed || !isVisible()) return;

    if (lab.requestId !== null) return;

    lab.requestId = requestAnimationFrame(tick);

  }

  function cancelRender() {

    if (lab.requestId !== null) {

      cancelAnimationFrame(lab.requestId);

      lab.requestId = null;

    }

    lab.lastTick = null;

  }

  function tick(now) {

    lab.requestId = null;

    if (!isVisible() || lab.disposed) {

      return;

    }

    const elapsed = lab.lastTick === null

      ? 0

      : Math.min(

          (now - lab.lastTick) / 1000,

          0.1

        );

    lab.lastTick = now;

    if (checked("motion3DAutoRotate")) {

      lab.yaw += elapsed * 0.35;

    }

    if (lab.playing) {

      if (

        lab.referenceNativePlayback &&

        referenceVideo.paused &&

        !referenceVideo.ended

      ) {

        lab.referenceNativePlayback = false;

      }

      let next = lab.time + elapsed * lab.speed;

      if (

        lab.referenceNativePlayback &&

        !referenceVideo.seeking

      ) {

        next = referenceVideo.currentTime;

      }

      if (next >= lab.duration) {

        setTime(lab.duration, true);

        pause();

      } else {

        setTime(next);

      }

    } else {

      render3D();

    }

    if (

      lab.playing ||

      checked("motion3DAutoRotate")

    ) {

      scheduleRender();

    } else {

      lab.lastTick = null;

    }

  }


  /* =======================================================
     18. CAMERA VIEW PRESETS
  ======================================================= */

  const VIEW_PRESETS = Object.freeze({

    front: {

      yaw: 0,

      pitch: 0

    },

    rear: {

      yaw: Math.PI,

      pitch: 0

    },

    left: {

      yaw: -Math.PI / 2,

      pitch: 0

    },

    right: {

      yaw: Math.PI / 2,

      pitch: 0

    },

    top: {

      yaw: 0,

      pitch: Math.PI / 2 - 0.001

    },

    perspective: {

      yaw: 0.45,

      pitch: 0.15

    }

  });

  function setView(name) {

    const view = VIEW_PRESETS[name];

    if (!view) return false;

    lab.yaw = view.yaw;

    lab.pitch = view.pitch;

    lab.panX = 0;

    lab.panY = 0;

    if ($("motion3DAutoRotate")) {

      $("motion3DAutoRotate").checked = false;

    }

    if (!lab.playing) {

      cancelRender();

    }

    render3D();

    return true;

  }

  function resetView() {

    lab.zoom = 1;

    setView("perspective");

  }


  /* =======================================================
     19. MOUSE AND TOUCH ORBIT CONTROLS
  ======================================================= */

  function pointerDown(event) {

    event.preventDefault();

    canvas.focus({

      preventScroll: true

    });

    lab.pointers.set(event.pointerId, {

      x: event.clientX,

      y: event.clientY

    });

    canvas.setPointerCapture?.(

      event.pointerId

    );

    if ($("motion3DAutoRotate")) {

      $("motion3DAutoRotate").checked = false;

    }

    if (lab.pointers.size === 2) {

      const [a, b] = [...lab.pointers.values()];

      lab.lastPinchDistance = Math.hypot(

        a.x - b.x,

        a.y - b.y

      );

    }

  }

  function pointerMove(event) {

    const previous = lab.pointers.get(

      event.pointerId

    );

    if (!previous) return;

    event.preventDefault();

    const dx = event.clientX - previous.x;

    const dy = event.clientY - previous.y;

    lab.pointers.set(event.pointerId, {

      x: event.clientX,

      y: event.clientY

    });

    if (lab.pointers.size === 1) {

      if (event.shiftKey) {

        lab.panX += dx;

        lab.panY += dy;

      } else {

        lab.yaw += dx * 0.008;

        lab.pitch = clamp(

          lab.pitch + dy * 0.008,

          -Math.PI / 2,

          Math.PI / 2

        );

      }

    }

    if (lab.pointers.size === 2) {

      const [a, b] = [...lab.pointers.values()];

      const distance = Math.hypot(

        a.x - b.x,

        a.y - b.y

      );

      if (lab.lastPinchDistance > 0) {

        lab.zoom = clamp(

          lab.zoom *

          distance / lab.lastPinchDistance,

          0.4,

          3.5

        );

      }

      lab.lastPinchDistance = distance;

    }

    render3D();

  }

  function pointerUp(event) {

    lab.pointers.delete(event.pointerId);

    if (lab.pointers.size < 2) {

      lab.lastPinchDistance = null;

    }

  }

  function wheel(event) {

    event.preventDefault();

    const multiplier = Math.exp(

      -event.deltaY * 0.001

    );

    lab.zoom = clamp(

      lab.zoom * multiplier,

      0.4,

      3.5

    );

    render3D();

  }

  canvas.addEventListener(

    "pointerdown",

    pointerDown

  );

  canvas.addEventListener(

    "pointermove",

    pointerMove

  );

  canvas.addEventListener(

    "pointerup",

    pointerUp

  );

  canvas.addEventListener(

    "pointercancel",

    pointerUp

  );

  canvas.addEventListener(

    "lostpointercapture",

    pointerUp

  );

  canvas.addEventListener(

    "wheel",

    wheel,

    { passive: false }

  );

  canvas.addEventListener(

    "dblclick",

    resetView

  );


  /* =======================================================
     20. KEYBOARD CONTROLS
  ======================================================= */

  canvas.addEventListener("keydown", event => {

    if (event.code === "Space") {

      event.preventDefault();

      if (lab.playing) {

        pause();

      } else {

        play();

      }

      return;

    }

    const controls = {

      ArrowLeft: () => {

        lab.yaw -= 0.15;

      },

      ArrowRight: () => {

        lab.yaw += 0.15;

      },

      ArrowUp: () => {

        lab.pitch = clamp(

          lab.pitch - 0.15,

          -Math.PI / 2,

          Math.PI / 2

        );

      },

      ArrowDown: () => {

        lab.pitch = clamp(

          lab.pitch + 0.15,

          -Math.PI / 2,

          Math.PI / 2

        );

      },

      Home: resetView,

      "+": () => {

        lab.zoom = clamp(

          lab.zoom + 0.1,

          0.4,

          3.5

        );

      },

      "-": () => {

        lab.zoom = clamp(

          lab.zoom - 0.1,

          0.4,

          3.5

        );

      }

    };

    const action = controls[event.key];

    if (action) {

      event.preventDefault();

      action();

      render3D();

    }

  });


  /* =======================================================
     21. PROFESSIONAL MODEL CAPTURE
  ======================================================= */

  function captureModel() {

    const frame = findFrameAt(lab.time);

    if (!hasWorldData(frame)) {

      ui.toast(

        "캡처할 유효한 3D 모델이 없습니다.",

        "warning"

      );

      return null;

    }

    render3D();

    try {

      const image = canvas.toDataURL(

        "image/png"

      );

      const current = session.get();

      current.motion3DImage = image;

      current.metadata = {

        ...current.metadata,

        motion3DCapture: {

          time: lab.time,

          frameId: frame.id || null,

          yaw: lab.yaw,

          pitch: lab.pitch,

          zoom: lab.zoom,

          mode: lab.mode,

          coordinateType: "AI-estimated",

          createdAt: new Date().toISOString()

        }

      };

      session.markDirty();

      events.emit(

        "motion3d:capture",

        {

          image,

          time: lab.time,

          frameId: frame.id,

          sessionId: current.id

        }

      );

      ui.toast(

        "3D 모델 사진을 리포트용으로 등록했습니다.",

        "success"

      );

      return image;

    } catch (error) {

      ui.handleError(

        error,

        "3D 모델 사진 캡처 실패"

      );

      return null;

    }

  }


  /* =======================================================
     22. MODEL INFORMATION
  ======================================================= */

  function updateInformation() {

    const total = lab.frames.length;

    const valid = lab.frames.filter(

      hasWorldData

    ).length;

    const videoStatus = lab.referenceReady

      ? "원본 영상 연결됨"

      : "원본 영상 미연결";

    const equipmentStatus =

      checked("motion3DShowEquipment")

        ? " · 스키·폴 좌표 추적 모듈 미연결"

        : "";

    setText(

      "motion3DInfo",

      [

        `유효 3D 프레임 ${valid}/${total}`,

        videoStatus,

        "골반 기준 AI 추정 좌표",

        "실제 공간 이동 거리 및 지면 높이는 측정하지 않음"

      ].join(" · ") + equipmentStatus

    );

  }

  function addViewportHelp() {

    const existing = $("motion3DHelp");

    if (existing) return;

    const help = document.createElement("p");

    help.id = "motion3DHelp";

    help.className = "muted";

    help.style.marginTop = "12px";

    help.textContent =

      "마우스 드래그: 회전 · 휠: 확대/축소 · " +

      "Shift+드래그: 이동 · 두 손가락: 확대/축소 · " +

      "더블클릭: 시점 초기화";

    viewport.insertAdjacentElement(

      "afterend",

      help

    );

  }


  /* =======================================================
     23. LAB REFRESH
  ======================================================= */

  function refresh() {

    if (!isVisible()) return;

    loadFrames(session.get());

    attachReferenceVideo();

    resizeReferenceCanvas();

    resize();

    render3D();

    render2D();

    updateInformation();

    if (checked("motion3DAutoRotate")) {

      scheduleRender();

    }

  }

  function reset() {

    pause();

    cancelRender();

    clearReferenceVideo();

    lab.frames = [];

    lab.index = 0;

    lab.time = 0;

    lab.duration = 0;

    lab.sessionId = null;

    lab.pointers.clear();

    lab.lastPinchDistance = null;

    if (timeline) {

      timeline.max = 0;

      timeline.value = 0;

    }

    ctx2D.clearRect(

      0,

      0,

      canvas2D.width,

      canvas2D.height

    );

    updateControls();

    updateInformation();

    render3D();

  }


  /* =======================================================
     24. USER INTERFACE EVENT BINDINGS
  ======================================================= */

  function bind(id, type, callback) {

    $(id)?.addEventListener(

      type,

      event => {

        try {

          const result = callback(event);

          if (result?.catch) {

            result.catch(error => {

              ui.handleError(

                error,

                "3D 모션랩 처리 오류"

              );

            });

          }

        } catch (error) {

          ui.handleError(

            error,

            "3D 모션랩 오류"

          );

        }

      }

    );

  }

  bind(

    "motion3DPlayBtn",

    "click",

    play

  );

  bind(

    "motion3DPauseBtn",

    "click",

    pause

  );

  bind(

    "motion3DResetBtn",

    "click",

    () => {

      pause();

      resetView();

      setFrame(0);

    }

  );

  bind(

    "motion3DFrontBtn",

    "click",

    () => setView("front")

  );

  bind(

    "motion3DRearBtn",

    "click",

    () => setView("rear")

  );

  bind(

    "motion3DLeftBtn",

    "click",

    () => setView("left")

  );

  bind(

    "motion3DRightBtn",

    "click",

    () => setView("right")

  );

  bind(

    "motion3DTopBtn",

    "click",

    () => setView("top")

  );

  bind(

    "motion3DCaptureBtn",

    "click",

    captureModel

  );

  bind(

    "motion3DTimeline",

    "input",

    event => {

      setFrame(event.target.value);

    }

  );

  bind(

    "motion3DSpeed",

    "change",

    event => {

      changeSpeed(event.target.value);

    }

  );

  bind(

    "motion3DMode",

    "change",

    event => {

      const modes = [

        "skeleton",

        "joints",

        "segments",

        "ghost"

      ];

      if (modes.includes(event.target.value)) {

        lab.mode = event.target.value;

      }

      render3D();

    }

  );

  [

    "motion3DGrid",

    "motion3DAxes",

    "motion3DTrail",

    "motion3DGhost"

  ].forEach(id => {

    bind(id, "change", () => {

      render3D();

      render2D();

    });

  });

  bind(

    "motion3DAutoRotate",

    "change",

    () => {

      if (checked("motion3DAutoRotate")) {

        lab.lastTick = null;

        scheduleRender();

      } else if (!lab.playing) {

        cancelRender();

      }

    }

  );

  bind(

    "motion3DShowEquipment",

    "change",

    () => {

      if (checked("motion3DShowEquipment")) {

        ui.toast(

          "확인된 스키·폴 객체 좌표가 필요합니다. 인체 관절에서 장비 위치를 임의로 생성하지 않습니다.",

          "info"

        );

      }

      updateInformation();

    }

  );


  /* =======================================================
     25. APPLICATION EVENT INTEGRATION
  ======================================================= */

  events.on("page:changed", detail => {

    if (detail.page === "motion3d") {

      requestAnimationFrame(refresh);

    } else if (

      detail.previousPage === "motion3d"

    ) {

      pause();

      cancelRender();

    }

  });

  events.on("analysis:finished", () => {

    if (isVisible()) refresh();

  });

  events.on("session:before-reset", reset);

  events.on("session:reset", reset);

  events.on("session:loaded", () => {

    if (isVisible()) {

      refresh();

    } else {

      reset();

    }

  });

  events.on("pose:corrected", () => {

    if (isVisible()) {

      const time = lab.time;

      refresh();

      setTime(time, true);

    }

  });

  events.on("pose:data-changed", () => {

    if (isVisible()) {

      const time = lab.time;

      refresh();

      setTime(time, true);

    }

  });

  events.on("settings:changed", () => {

    if (isVisible()) {

      render3D();

      render2D();

      updateInformation();

    }

  });

  events.on("layout:resize", () => {

    if (isVisible()) {

      resize();

      resizeReferenceCanvas();

      render2D();

    }

  });

  document.addEventListener(

    "visibilitychange",

    () => {

      if (document.visibilityState === "hidden") {

        pause();

        cancelRender();

      } else if (isVisible()) {

        render3D();

        render2D();

        if (checked("motion3DAutoRotate")) {

          scheduleRender();

        }

      }

    }

  );


  /* =======================================================
     26. RESIZE OBSERVER
  ======================================================= */

  const observer =

    typeof ResizeObserver === "function"

      ? new ResizeObserver(() => {

          if (isVisible()) {

            resize();

          }

        })

      : null;

  observer?.observe(viewport);


  /* =======================================================
     27. DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    const frame = findFrameAt(lab.time);

    return {

      engine: "Native Canvas 3D Projection",

      projection: "Orthographic",

      totalFrames: lab.frames.length,

      valid3DFrames:

        lab.frames.filter(hasWorldData).length,

      currentFrame: lab.index,

      currentTime: lab.time,

      duration: lab.duration,

      playing: lab.playing,

      speed: lab.speed,

      mode: lab.mode,

      yaw: lab.yaw,

      pitch: lab.pitch,

      zoom: lab.zoom,

      referenceVideoReady: lab.referenceReady,

      currentFrameValid: hasWorldData(frame),

      currentConfidence: frame?.confidence ?? null,

      coordinateType: "AI-estimated hip-relative",

      equipmentTracking: false

    };

  }


  /* =======================================================
     28. RESOURCE MANAGEMENT
  ======================================================= */

  function dispose() {

    lab.disposed = true;

    pause();

    cancelRender();

    clearReferenceVideo();

    observer?.disconnect();

    lab.frames = [];

    lab.pointers.clear();

  }

  window.addEventListener(

    "pagehide",

    event => {

      if (event.persisted) {

        pause();

        cancelRender();

      } else {

        dispose();

      }

    }

  );


  /* =======================================================
     29. MODULE INITIALIZATION
  ======================================================= */

  addViewportHelp();

  updateControls();

  updateInformation();

  console.info(

    "[SBL PRO] 3D DIGITAL MOTION LAB READY"

  );


  /* =======================================================
     30. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    refresh,

    reset,

    play,

    pause,

    setTime,

    setFrame,

    setView,

    resetView,

    changeSpeed,

    captureModel,

    getDiagnostics,

    render3D,

    render2D,

    getCurrentFrame,

    getFrames: () => lab.frames.slice(),

    getCanvas: () => canvas,

    getCurrentTime: () => lab.time,

    isPlaying: () => lab.playing,

    dispose

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   3D DIGITAL MOTION LAB ENGINE
   VERSION 1.0.0
========================================================= */