
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 06 : pose.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   AI MOTION CAPTURE & BIOMECHANICS ENGINE
   SKI MOTION ANALYSIS
========================================================= */

const MEDIAPIPE_VERSION = "0.10.21";

const CDN =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}`;

const MODEL_URLS = {

  lite:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",

  full:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",

  heavy:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task"

};


/* =========================================================
   01. LANDMARK DEFINITIONS
========================================================= */

export const LANDMARKS = Object.freeze({

  NOSE: 0,

  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,

  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,

  LEFT_EAR: 7,
  RIGHT_EAR: 8,

  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,

  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,

  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,

  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,

  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,

  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,

  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,

  LEFT_HIP: 23,
  RIGHT_HIP: 24,

  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,

  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,

  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,

  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32

});

const CONNECTIONS = [

  [0, 1], [1, 2], [2, 3], [3, 7],
  [0, 4], [4, 5], [5, 6], [6, 8],
  [9, 10],

  [11, 12],

  [11, 13], [13, 15],
  [15, 17], [15, 19], [15, 21],
  [17, 19],

  [12, 14], [14, 16],
  [16, 18], [16, 20], [16, 22],
  [18, 20],

  [11, 23], [12, 24], [23, 24],

  [23, 25], [25, 27],
  [27, 29], [29, 31], [27, 31],

  [24, 26], [26, 28],
  [28, 30], [30, 32], [28, 32]

];

const CORE_JOINTS = [

  11, 12, 13, 14,
  15, 16, 23, 24,
  25, 26, 27, 28

];

const ANGLE_DEFINITIONS = {

  leftKnee: [23, 25, 27],

  rightKnee: [24, 26, 28],

  leftHip: [11, 23, 25],

  rightHip: [12, 24, 26],

  leftAnkle: [25, 27, 31],

  rightAnkle: [26, 28, 32],

  leftElbow: [11, 13, 15],

  rightElbow: [12, 14, 16],

  leftShoulder: [23, 11, 13],

  rightShoulder: [24, 12, 14]

};


/* =========================================================
   02. MODULE INITIALIZATION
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
    createElement

  } = utils;

  const poseCanvas = $("poseCanvas");
  const trajectoryCanvas = $("trajectoryCanvas");
  const annotationCanvas = $("annotationCanvas");

  if (!poseCanvas || !trajectoryCanvas) {

    throw new Error(
      "관절 분석 캔버스를 찾을 수 없습니다."
    );

  }

  const poseCtx = poseCanvas.getContext("2d");

  const trajectoryCtx =
    trajectoryCanvas.getContext("2d");

  const annotationCtx =
    annotationCanvas?.getContext("2d");

  let detector = null;
  let detectorKey = "";
  let detectorDelegate = "";

  let libraryPromise = null;
  let preparationPromise = null;

  let lastTimestamp = -1;
  let previousTime = null;

  let previousLandmarks = null;
  let previousWorldLandmarks = null;

  let currentFrame = null;

  let trajectory = [];
  let ghostFrames = [];

  let correctionMode = false;
  let dragState = null;

  let undoStack = [];
  let redoStack = [];

  let annotationPoints = [];
  let calibrationMode = false;

  let processingGeneration = 0;

  const options = {

    skeleton: true,
    joints: true,
    angles: true,

    hipTrajectory: true,

    centerOfMass: false,

    ghost: false,
    grid: false,

    confidence: true,
    smoothing: true

  };


  /* =======================================================
     03. MATHEMATICAL UTILITIES
  ======================================================= */

  function finite(value) {

    return typeof value === "number" &&
      Number.isFinite(value);

  }

  function clone(value) {

    return JSON.parse(JSON.stringify(value));

  }

  function average(values) {

    const valid = values.filter(finite);

    if (!valid.length) return null;

    return valid.reduce(
      (sum, value) => sum + value,
      0
    ) / valid.length;

  }

  function midpoint(a, b) {

    if (!a || !b) return null;

    return {

      x: (a.x + b.x) / 2,

      y: (a.y + b.y) / 2,

      z: ((a.z || 0) + (b.z || 0)) / 2,

      visibility: Math.min(

        a.visibility ?? 0,

        b.visibility ?? 0

      )

    };

  }

  function threshold() {

    return clamp(

      Number(state.settings.confidenceThreshold) || 0.6,

      0.3,

      0.95

    );

  }

  function pointValid(point, min = threshold()) {

    return Boolean(

      point &&

      finite(point.x) &&

      finite(point.y) &&

      (point.visibility ?? 0) >= min

    );

  }

  function pixelPoint(point, width, height) {

    return {

      x: point.x * width,

      y: point.y * height

    };

  }

  function distance2D(a, b) {

    return Math.hypot(

      a.x - b.x,

      a.y - b.y

    );

  }

  function angle2D(a, b, c, width, height) {

    if (

      !pointValid(a) ||

      !pointValid(b) ||

      !pointValid(c)

    ) return null;

    const p1 = pixelPoint(a, width, height);

    const p2 = pixelPoint(b, width, height);

    const p3 = pixelPoint(c, width, height);

    const ab = {

      x: p1.x - p2.x,

      y: p1.y - p2.y

    };

    const cb = {

      x: p3.x - p2.x,

      y: p3.y - p2.y

    };

    const lengthA = Math.hypot(ab.x, ab.y);

    const lengthB = Math.hypot(cb.x, cb.y);

    if (

      lengthA < 0.001 ||

      lengthB < 0.001

    ) return null;

    const dot =

      ab.x * cb.x +

      ab.y * cb.y;

    const cosine = clamp(

      dot / (lengthA * lengthB),

      -1,

      1

    );

    return Math.acos(cosine) * 180 / Math.PI;

  }

  function angle3D(a, b, c) {

    if (

      !pointValid(a) ||

      !pointValid(b) ||

      !pointValid(c)

    ) return null;

    if (![a.z, b.z, c.z].every(finite)) {
      return null;
    }

    const ab = [

      a.x - b.x,

      a.y - b.y,

      a.z - b.z

    ];

    const cb = [

      c.x - b.x,

      c.y - b.y,

      c.z - b.z

    ];

    const lengthA = Math.hypot(...ab);

    const lengthB = Math.hypot(...cb);

    if (!lengthA || !lengthB) return null;

    const dot =

      ab[0] * cb[0] +

      ab[1] * cb[1] +

      ab[2] * cb[2];

    return Math.acos(

      clamp(

        dot / (lengthA * lengthB),

        -1,

        1

      )

    ) * 180 / Math.PI;

  }


  /* =======================================================
     04. AI MODEL LOADING
  ======================================================= */

  function loadLibrary() {

    if (!libraryPromise) {

      libraryPromise = import(

        `${CDN}/vision_bundle.mjs`

      ).catch(error => {

        libraryPromise = null;

        throw error;

      });

    }

    return libraryPromise;

  }

  function getModelName(quality) {

    return {

      basic: "lite",

      advanced: "full",

      ultra: "heavy"

    }[quality] || "full";

  }

  async function prepare(config = {}) {

    const modelName =

      Object.hasOwn(MODEL_URLS, config.model)

        ? config.model

        : getModelName(config.quality);

    const requestedDelegate =

      config.delegate || "auto";

    const key =

      `${modelName}:${requestedDelegate}`;

    if (detector && detectorKey === key) {

      return true;

    }

    if (preparationPromise) {

      await preparationPromise;

      if (detector && detectorKey === key) {
        return true;
      }

      return prepare(config);

    }

    const operation = (async () => {

      const {

        PoseLandmarker,

        FilesetResolver

      } = await loadLibrary();

      const vision =

        await FilesetResolver.forVisionTasks(

          `${CDN}/wasm`

        );

      const delegates =

        requestedDelegate === "CPU"

          ? ["CPU"]

          : ["GPU", "CPU"];

      let nextDetector = null;

      let selectedDelegate = "";

      let lastError = null;

      for (const delegate of delegates) {

        try {

          nextDetector =

            await PoseLandmarker.createFromOptions(

              vision,

              {

                baseOptions: {

                  modelAssetPath:
                    MODEL_URLS[modelName],

                  delegate

                },

                runningMode: "VIDEO",

                numPoses: 1,

                minPoseDetectionConfidence: 0.5,

                minPosePresenceConfidence: 0.5,

                minTrackingConfidence: 0.5,

                outputSegmentationMasks: false

              }

            );

          selectedDelegate = delegate;

          break;

        } catch (error) {

          lastError = error;

          console.warn(

            `[POSE] ${delegate} 초기화 실패`,

            error

          );

        }

      }

      if (!nextDetector) {

        throw lastError ||

          new Error("AI 모델을 실행할 수 없습니다.");

      }

      detector?.close?.();

      detector = nextDetector;

      detectorKey = key;

      detectorDelegate = selectedDelegate;

      lastTimestamp = -1;

      resetTracking();

      events.emit("pose:ready", {

        model: modelName,

        delegate: selectedDelegate,

        version: MEDIAPIPE_VERSION

      });

      return true;

    })();

    preparationPromise = operation;

    try {

      return await operation;

    } finally {

      if (preparationPromise === operation) {

        preparationPromise = null;

      }

    }

  }


  /* =======================================================
     05. LANDMARK NORMALIZATION
  ======================================================= */

  function normalizeLandmarks(landmarks) {

    if (!Array.isArray(landmarks)) {

      return [];

    }

    return landmarks.map(point => ({

      x: finite(point.x) ? point.x : null,

      y: finite(point.y) ? point.y : null,

      z: finite(point.z) ? point.z : null,

      visibility: finite(point.visibility)

        ? clamp(point.visibility, 0, 1)

        : 0,

      presence: finite(point.presence)

        ? clamp(point.presence, 0, 1)

        : null

    }));

  }

  function getConfidence(landmarks) {

    if (landmarks.length !== 33) return null;

    return average(

      CORE_JOINTS.map(index =>

        landmarks[index]?.visibility ?? 0

      )

    );

  }

  function getValidRatio(landmarks) {

    if (!landmarks.length) return 0;

    return landmarks.filter(

      point => pointValid(point)

    ).length / landmarks.length;

  }


  /* =======================================================
     06. MOTION SMOOTHING
  ======================================================= */

  function getSmoothingAlpha() {

    return {

      low: 0.8,

      medium: 0.65,

      high: 0.4

    }[state.settings.poseSmoothingLevel] || 0.65;

  }

  function smoothLandmarks(current, previous) {

    if (

      !options.smoothing ||

      !previous ||

      current.length !== previous.length

    ) {

      return clone(current);

    }

    const alpha = getSmoothingAlpha();

    return current.map((point, index) => {

      const old = previous[index];

      if (

        !pointValid(point) ||

        !pointValid(old)

      ) {

        return { ...point };

      }

      return {

        ...point,

        x: alpha * point.x +
          (1 - alpha) * old.x,

        y: alpha * point.y +
          (1 - alpha) * old.y,

        z:

          finite(point.z) && finite(old.z)

            ? alpha * point.z +
              (1 - alpha) * old.z

            : point.z

      };

    });

  }

  function resetTracking() {

    previousTime = null;

    previousLandmarks = null;

    previousWorldLandmarks = null;

    trajectory = [];

    ghostFrames = [];

  }


  /* =======================================================
     07. BIOMECHANICAL ANGLE ANALYSIS
  ======================================================= */

  function calculateAngles(

    landmarks,

    width,

    height

  ) {

    const result = {};

    Object.entries(ANGLE_DEFINITIONS)

      .forEach(([name, indexes]) => {

        const [a, b, c] = indexes;

        result[name] = angle2D(

          landmarks[a],

          landmarks[b],

          landmarks[c],

          width,

          height

        );

      });

    const shoulders = midpoint(

      landmarks[11],

      landmarks[12]

    );

    const hips = midpoint(

      landmarks[23],

      landmarks[24]

    );

    result.trunk = null;
    result.pelvis = null;

    if (

      pointValid(shoulders) &&

      pointValid(hips)

    ) {

      const dx =

        (shoulders.x - hips.x) * width;

      const dy =

        (hips.y - shoulders.y) * height;

      if (Math.hypot(dx, dy) > 0.001) {

        result.trunk =

          Math.atan2(

            Math.abs(dx),

            dy

          ) * 180 / Math.PI;

      }

    }

    if (

      pointValid(landmarks[23]) &&

      pointValid(landmarks[24])

    ) {

      const dx =

        (landmarks[24].x -

         landmarks[23].x) * width;

      const dy =

        (landmarks[24].y -

         landmarks[23].y) * height;

      if (Math.hypot(dx, dy) > 0.001) {

        result.pelvis =

          Math.atan2(

            Math.abs(dy),

            Math.abs(dx)

          ) * 180 / Math.PI;

      }

    }

    return result;

  }

  function calculateWorldAngles(landmarks) {

    const result = {};

    Object.entries(ANGLE_DEFINITIONS)

      .forEach(([name, indexes]) => {

        const [a, b, c] = indexes;

        result[name] = angle3D(

          landmarks[a],

          landmarks[b],

          landmarks[c]

        );

      });

    return result;

  }


  /* =======================================================
     08. HIP AND BODY CENTER ESTIMATION
  ======================================================= */

  function calculateHipCenter(landmarks) {

    if (

      !pointValid(landmarks[23]) ||

      !pointValid(landmarks[24])

    ) {

      return null;

    }

    return midpoint(

      landmarks[23],

      landmarks[24]

    );

  }

  function calculateBodyCenter(landmarks) {

    /*
      어깨와 골반의 중심을 이용한 영상상 위치 추정.

      실제 무게중심 또는 지면반력 측정값이 아니다.
    */

    const points = [

      landmarks[11],

      landmarks[12],

      landmarks[23],

      landmarks[24]

    ];

    if (!points.every(p => pointValid(p))) {

      return null;

    }

    return {

      x: average(points.map(p => p.x)),

      y: average(points.map(p => p.y)),

      z: average(points.map(p => p.z)),

      visibility: Math.min(

        ...points.map(p => p.visibility)

      )

    };

  }


  /* =======================================================
     09. FRAME PROCESSING ENGINE
  ======================================================= */

  function emptyFrame(input) {

    return {

      id: uid(),

      time: input.time,

      width: input.width,

      height: input.height,

      valid: false,

      confidence: null,

      validRatio: 0,

      landmarks: [],

      rawLandmarks: [],

      worldLandmarks: [],

      angles: {},

      angles3D: {},

      hipCenter: null,

      bodyCenter: null,

      corrected: false,

      sourceFrame: input.sourceFrame ?? null

    };

  }

  async function processFrame(input) {

    if (!detector) {

      await prepare({

        quality: input.quality,

        delegate: state.settings.computeDelegate

      });

    }

    if (

      !input.video ||

      input.video.readyState < 2 ||

      !input.width ||

      !input.height

    ) {

      return emptyFrame(input);

    }

    const generation = processingGeneration;

    const time = Number(input.time);

    if (

      previousTime !== null &&

      (

        time < previousTime ||

        time - previousTime > 0.5

      )

    ) {

      resetTracking();

    }

    const timestamp = Math.max(

      Number(input.timestamp) || performance.now(),

      lastTimestamp + 1

    );

    lastTimestamp = timestamp;

    const result = detector.detectForVideo(

      input.video,

      timestamp

    );

    if (generation !== processingGeneration) {

      return null;

    }

    const raw = normalizeLandmarks(

      result.landmarks?.[0] || []

    );

    const rawWorld = normalizeLandmarks(

      result.worldLandmarks?.[0] || []

    );

    if (raw.length !== 33) {

      resetTracking();

      return emptyFrame(input);

    }

    const landmarks = smoothLandmarks(

      raw,

      previousLandmarks

    );

    const worldLandmarks = smoothLandmarks(

      rawWorld,

      previousWorldLandmarks

    );

    const confidence = getConfidence(raw);

    const validRatio = getValidRatio(raw);

    const visibleCore = CORE_JOINTS.filter(

      index => pointValid(raw[index])

    ).length;

    const valid =

      confidence !== null &&

      confidence >= threshold() &&

      visibleCore >= 6;

    const frame = {

      id: uid(),

      time,

      width: input.width,

      height: input.height,

      sourceFrame: input.sourceFrame ?? null,

      valid,

      confidence,

      validRatio,

      rawLandmarks: raw,

      landmarks,

      worldLandmarks,

      angles: valid

        ? calculateAngles(

            landmarks,

            input.width,

            input.height

          )

        : {},

      angles3D: valid

        ? calculateWorldAngles(worldLandmarks)

        : {},

      hipCenter: valid

        ? calculateHipCenter(landmarks)

        : null,

      bodyCenter: valid

        ? calculateBodyCenter(landmarks)

        : null,

      corrected: false,

      model: detectorKey,

      delegate: detectorDelegate,

      coordinateType: "normalized-image",

      worldCoordinateType: "AI-estimated",

      smoothing: options.smoothing

    };

    previousLandmarks = valid

      ? clone(landmarks)

      : null;

    previousWorldLandmarks = valid

      ? clone(worldLandmarks)

      : null;

    previousTime = time;

    if (valid) {

      updateTrajectory(frame);

      updateGhostFrames(frame);

    } else {

      trajectory = [];

      ghostFrames = [];

    }

    return frame;

  }


  /* =======================================================
     10. TRAJECTORY MANAGEMENT
  ======================================================= */

  function updateTrajectory(frame) {

    if (!frame.hipCenter) return;

    trajectory.push({

      time: frame.time,

      x: frame.hipCenter.x,

      y: frame.hipCenter.y

    });

    const limit = clamp(

      Number(state.settings.trajectoryLength) || 100,

      10,

      300

    );

    if (trajectory.length > limit) {

      trajectory.splice(

        0,

        trajectory.length - limit

      );

    }

  }

  function updateGhostFrames(frame) {

    const previous =

      ghostFrames[ghostFrames.length - 1];

    if (

      previous &&

      frame.time - previous.time < 0.15

    ) return;

    ghostFrames.push({

      time: frame.time,

      landmarks: clone(frame.landmarks)

    });

    if (ghostFrames.length > 8) {

      ghostFrames.shift();

    }

  }


  /* =======================================================
     11. DRAWING UTILITIES
  ======================================================= */

  function clearCanvas(canvas, ctx) {

    if (!canvas || !ctx) return;

    ctx.clearRect(

      0,

      0,

      canvas.width,

      canvas.height

    );

  }

  function drawLine(

    ctx,

    a,

    b,

    width,

    height,

    color,

    thickness = 3

  ) {

    ctx.strokeStyle = color;

    ctx.lineWidth = thickness;

    ctx.lineCap = "round";

    ctx.lineJoin = "round";

    ctx.beginPath();

    ctx.moveTo(

      a.x * width,

      a.y * height

    );

    ctx.lineTo(

      b.x * width,

      b.y * height

    );

    ctx.stroke();

  }

  function drawPoint(

    ctx,

    point,

    width,

    height,

    color,

    radius = 5

  ) {

    ctx.fillStyle = color;

    ctx.beginPath();

    ctx.arc(

      point.x * width,

      point.y * height,

      radius,

      0,

      Math.PI * 2

    );

    ctx.fill();

  }

  function drawLabel(

    ctx,

    text,

    x,

    y,

    fontSize = 15

  ) {

    ctx.save();

    ctx.font = `bold ${fontSize}px sans-serif`;

    ctx.textBaseline = "middle";

    const width =

      ctx.measureText(text).width + 12;

    ctx.fillStyle = "rgba(2,6,23,0.82)";

    ctx.fillRect(

      x - 4,

      y - fontSize * 0.75,

      width,

      fontSize * 1.5

    );

    ctx.fillStyle = "#e0f2fe";

    ctx.fillText(text, x + 2, y);

    ctx.restore();

  }


  /* =======================================================
     12. SKELETON RENDERING
  ======================================================= */

  function drawSkeleton(

    ctx,

    landmarks,

    width,

    height,

    drawOptions = {}

  ) {

    if (landmarks.length !== 33) return;

    const color =

      drawOptions.color ||

      state.settings.skeletonColor ||

      "#38BDF8";

    const jointColor =

      state.settings.jointColor || "#34D399";

    const thickness =

      Number(state.settings.skeletonThickness) || 3;

    const scale = Math.max(

      0.65,

      Math.min(width, height) / 720

    );

    ctx.save();

    ctx.globalAlpha = drawOptions.alpha ?? 1;

    if (drawOptions.lines !== false) {

      CONNECTIONS.forEach(([a, b]) => {

        const p1 = landmarks[a];

        const p2 = landmarks[b];

        if (

          !pointValid(p1) ||

          !pointValid(p2)

        ) return;

        drawLine(

          ctx,

          p1,

          p2,

          width,

          height,

          color,

          thickness * scale

        );

      });

    }

    if (drawOptions.joints !== false) {

      landmarks.forEach(point => {

        if (!pointValid(point)) return;

        const radius = 4 * scale;

        drawPoint(

          ctx,

          point,

          width,

          height,

          jointColor,

          radius

        );

      });

    }

    ctx.restore();

  }


  /* =======================================================
     13. JOINT ANGLE OVERLAY
  ======================================================= */

  function drawAngles(frame) {

    const width = poseCanvas.width;

    const height = poseCanvas.height;

    const fontSize = Math.max(

      12,

      Math.min(24, width / 90)

    );

    Object.entries(ANGLE_DEFINITIONS)

      .forEach(([key, indexes]) => {

        const value = frame.angles?.[key];

        const joint = frame.landmarks[indexes[1]];

        if (

          !finite(value) ||

          !pointValid(joint)

        ) return;

        drawLabel(

          poseCtx,

          `${value.toFixed(1)}°`,

          joint.x * width + 10,

          joint.y * height - 10,

          fontSize

        );

      });

  }


  /* =======================================================
     14. REFERENCE GRID
  ======================================================= */

  function drawGrid() {

    const width = poseCanvas.width;

    const height = poseCanvas.height;

    poseCtx.save();

    poseCtx.strokeStyle =

      "rgba(226,232,240,0.2)";

    poseCtx.lineWidth = 1;

    const divisions = 10;

    for (let i = 1; i < divisions; i++) {

      const x = width * i / divisions;

      const y = height * i / divisions;

      poseCtx.beginPath();

      poseCtx.moveTo(x, 0);

      poseCtx.lineTo(x, height);

      poseCtx.stroke();

      poseCtx.beginPath();

      poseCtx.moveTo(0, y);

      poseCtx.lineTo(width, y);

      poseCtx.stroke();

    }

    poseCtx.restore();

  }


  /* =======================================================
     15. HIP TRAJECTORY RENDERING
  ======================================================= */

  function drawHipTrajectory(frame) {

    const width = trajectoryCanvas.width;

    const height = trajectoryCanvas.height;

    if (trajectory.length > 1) {

      trajectoryCtx.save();

      trajectoryCtx.strokeStyle = "#FBBF24";

      trajectoryCtx.lineWidth = 3;

      trajectoryCtx.lineJoin = "round";

      trajectoryCtx.beginPath();

      trajectory.forEach((point, index) => {

        const x = point.x * width;

        const y = point.y * height;

        if (index === 0) {

          trajectoryCtx.moveTo(x, y);

        } else {

          trajectoryCtx.lineTo(x, y);

        }

      });

      trajectoryCtx.stroke();

      trajectoryCtx.restore();

    }

    if (frame.hipCenter) {

      drawPoint(

        trajectoryCtx,

        frame.hipCenter,

        width,

        height,

        "#FBBF24",

        7

      );

    }

  }

  function drawBodyCenter(frame) {

    const point = frame.bodyCenter;

    if (!point) return;

    drawPoint(

      trajectoryCtx,

      point,

      trajectoryCanvas.width,

      trajectoryCanvas.height,

      "#F472B6",

      8

    );

    drawLabel(

      trajectoryCtx,

      "몸통 중심 추정",

      point.x * trajectoryCanvas.width + 12,

      point.y * trajectoryCanvas.height,

      14

    );

  }


  /* =======================================================
     16. GHOST MOTION RENDERING
  ======================================================= */

  function drawGhostMotion() {

    const width = poseCanvas.width;

    const height = poseCanvas.height;

    ghostFrames.forEach((frame, index) => {

      drawSkeleton(

        poseCtx,

        frame.landmarks,

        width,

        height,

        {

          color: "#94A3B8",

          alpha:

            0.08 +

            index / Math.max(1, ghostFrames.length) *

            0.3,

          joints: false

        }

      );

    });

  }


  /* =======================================================
     17. MAIN FRAME RENDERER
  ======================================================= */

  function renderFrame(frame) {

    currentFrame = frame || null;

    clearCanvas(poseCanvas, poseCtx);

    clearCanvas(trajectoryCanvas, trajectoryCtx);

    if (options.grid) drawGrid();

    if (!frame || !frame.valid) {

      if ($("confidenceDisplay")) {

        setText(

          "confidenceDisplay",

          "유효 관절 미인식"

        );

      }

      renderAnnotations();

      return;

    }

    if (options.ghost) {

      drawGhostMotion();

    }

    if (options.skeleton || options.joints) {

      drawSkeleton(

        poseCtx,

        frame.landmarks,

        poseCanvas.width,

        poseCanvas.height,

        {

          lines: options.skeleton,

          joints: options.joints

        }

      );

    }

    if (options.angles) {

      drawAngles(frame);

    }

    if (options.hipTrajectory) {

      drawHipTrajectory(frame);

    }

    if (options.centerOfMass) {

      drawBodyCenter(frame);

    }

    if (

      options.confidence &&

      finite(frame.confidence)

    ) {

      drawLabel(

        poseCtx,

        `모델 신뢰도 ${(frame.confidence * 100).toFixed(1)}%`,

        12,

        poseCanvas.height - 25

      );

    }

    renderAnnotations();

  }


  /* =======================================================
     18. SAVED FRAME REPLAY
  ======================================================= */

  function findNearestFrame(time) {

    const frames = session.get().frames || [];

    if (!frames.length) return null;

    let nearest = null;

    let distance = Infinity;

    for (const frame of frames) {

      const gap = Math.abs(frame.time - time);

      if (gap < distance) {

        nearest = frame;

        distance = gap;

      }

    }

    /*
      시간차가 너무 큰 프레임의 관절 정보를
      현재 영상 위에 표시하지 않는다.
    */

    const maxGap = Math.max(

      0.06,

      1.5 / (state.settings.targetFPS || 30)

    );

    return distance <= maxGap

      ? nearest

      : null;

  }

  function rebuildTrajectory(time) {

    const limit =

      Number(state.settings.trajectoryLength) || 100;

    trajectory = (session.get().frames || [])

      .filter(frame =>

        frame.valid &&

        frame.hipCenter &&

        frame.time <= time

      )

      .sort((a, b) => a.time - b.time)

      .slice(-limit)

      .map(frame => ({

        time: frame.time,

        x: frame.hipCenter.x,

        y: frame.hipCenter.y

      }));

  }

  function updateReplayMetrics(frame) {

    const mapping = {

      leftKnee: "leftKneeAngle",

      rightKnee: "rightKneeAngle",

      leftHip: "leftHipAngle",

      rightHip: "rightHipAngle",

      leftAnkle: "leftAnkleAngle",

      rightAnkle: "rightAnkleAngle",

      leftElbow: "leftElbowAngle",

      rightElbow: "rightElbowAngle",

      trunk: "trunkAngle",

      pelvis: "pelvisAngle"

    };

    Object.entries(mapping)

      .forEach(([key, id]) => {

        const value = frame?.angles?.[key];

        setText(

          id,

          finite(value)

            ? `${value.toFixed(1)}°`

            : "--°"

        );

      });

    setText(

      "confidenceDisplay",

      finite(frame?.confidence)

        ? `신뢰도 ${(frame.confidence * 100).toFixed(1)}%`

        : "신뢰도 --"

    );

  }

  function replayAt(time) {

    const frame = findNearestFrame(time);

    rebuildTrajectory(time);

    ghostFrames = (session.get().frames || [])

      .filter(item =>

        item.valid &&

        item.time <= time &&

        item.time >= time - 1

      )

      .sort((a, b) => a.time - b.time)

      .filter((_, index) => index % 4 === 0)

      .slice(-8);

    renderFrame(frame);

    updateReplayMetrics(frame);

    events.emit("pose:replayed", frame);

    return frame;

  }


  /* =======================================================
     19. MANUAL CORRECTION MODE
  ======================================================= */

  function toggleCorrection() {

    correctionMode = !correctionMode;

    calibrationMode = false;

    annotationPoints = [];

    setAnnotationInteractivity();

    $("manualCorrectionBtn")?.classList.toggle(

      "active",

      correctionMode

    );

    if (correctionMode) {

      modules.get("camera")?.pauseAnalysis?.(false);

      $("sourceVideo")?.pause();

      ui.toast(

        "보정할 관절점을 선택하고 이동하세요.",

        "info"

      );

    }

    return correctionMode;

  }

  function setAnnotationInteractivity() {

    if (!annotationCanvas) return;

    const tool = $("annotationTool")?.value;

    const active =

      correctionMode ||

      calibrationMode ||

      Boolean(tool && tool !== "none");

    annotationCanvas.classList.toggle(

      "interactive",

      active

    );

  }

  function pointerToNormalized(event) {

    const rect =

      annotationCanvas.getBoundingClientRect();

    if (!rect.width || !rect.height) {

      return null;

    }

    let x =

      (event.clientX - rect.left) / rect.width;

    const y =

      (event.clientY - rect.top) / rect.height;

    if ($("mirrorVideo")?.checked) {

      x = 1 - x;

    }

    return {

      x: clamp(x, 0, 1),

      y: clamp(y, 0, 1)

    };

  }

  function findNearestJoint(point) {

    if (!currentFrame?.valid) return -1;

    const width = poseCanvas.width;

    const height = poseCanvas.height;

    let nearest = -1;

    let minimum =

      Math.max(15, Math.min(width, height) * 0.035);

    currentFrame.landmarks

      .forEach((landmark, index) => {

        if (

          !finite(landmark.x) ||

          !finite(landmark.y)

        ) return;

        const distance = Math.hypot(

          (point.x - landmark.x) * width,

          (point.y - landmark.y) * height

        );

        if (distance < minimum) {

          minimum = distance;

          nearest = index;

        }

      });

    return nearest;

  }


  /* =======================================================
     20. MANUAL CORRECTION CALCULATION
  ======================================================= */

  function recalculateFrame(frame) {

    frame.angles = calculateAngles(

      frame.landmarks,

      frame.width || poseCanvas.width,

      frame.height || poseCanvas.height

    );

    frame.hipCenter =

      calculateHipCenter(frame.landmarks);

    frame.bodyCenter =

      calculateBodyCenter(frame.landmarks);

    frame.corrected = true;

    /*
      2D 관절을 수정해도 실제 3D 좌표가
      자동으로 수정된 것은 아니다.

      해당 프레임의 기존 3D 추정값을
      수정된 2D 데이터와 구분한다.
    */

    frame.angles3D = {};

    frame.worldLandmarks = [];

    frame.worldCoordinateType =

      "unavailable-after-2D-correction";

    frame.correctedAt =

      new Date().toISOString();

    return frame;

  }

  function replaceSavedFrame(frame) {

    const currentSession = session.get();

    const index = currentSession.frames.findIndex(

      item => item.id === frame.id

    );

    if (index < 0) return false;

    currentSession.frames[index] = clone(frame);

    session.markDirty();

    events.emit(

      "pose:corrected",

      currentSession.frames[index]

    );

    return true;

  }

  function pushHistory(action) {

    undoStack.push(action);

    if (undoStack.length > 100) {

      undoStack.shift();

    }

    redoStack = [];

    updateHistoryButtons();

  }


  /* =======================================================
     21. POINTER CONTROLS
  ======================================================= */

  function onPointerDown(event) {

    const point = pointerToNormalized(event);

    if (!point) return;

    if (correctionMode) {

      const index = findNearestJoint(point);

      if (index < 0) return;

      const saved = session.get().frames.some(

        item => item.id === currentFrame?.id

      );

      if (!saved) {

        ui.toast(

          "먼저 분석된 프레임을 선택하세요.",

          "warning"

        );

        return;

      }

      event.preventDefault();

      dragState = {

        index,

        before: clone(currentFrame),

        frame: clone(currentFrame),

        sessionId: session.get().id

      };

      annotationCanvas.setPointerCapture?.(

        event.pointerId

      );

      return;

    }

    handleAnnotationPoint(point);

  }

  function onPointerMove(event) {

    if (!dragState) return;

    if (dragState.sessionId !== session.get().id) {

      dragState = null;

      return;

    }

    const point = pointerToNormalized(event);

    if (!point) return;

    event.preventDefault();

    const frame = dragState.frame;

    const landmark = frame.landmarks[dragState.index];

    landmark.x = point.x;

    landmark.y = point.y;

    landmark.manualCorrection = true;

    /*
      AI 신뢰도 수치를 임의로 높이지 않는다.
    */

    recalculateFrame(frame);

    renderFrame(frame);

    updateReplayMetrics(frame);

  }

  function onPointerUp() {

    if (!dragState) return;

    const edit = dragState;

    dragState = null;

    if (edit.sessionId !== session.get().id) {

      return;

    }

    if (!edit.frame.corrected) return;

    if (replaceSavedFrame(edit.frame)) {

      pushHistory({

        type: "correction",

        before: edit.before,

        after: clone(edit.frame)

      });

      replayAt(edit.frame.time);

      ui.toast(

        "관절 위치를 보정했습니다.",

        "success"

      );

    }

  }

  function cancelPointer() {

    if (!dragState) return;

    const before = dragState.before;

    dragState = null;

    renderFrame(before);

    updateReplayMetrics(before);

  }


  /* =======================================================
     22. VIDEO ANNOTATION TOOLS
  ======================================================= */

  function handleAnnotationPoint(point) {

    const tool = calibrationMode

      ? "calibration"

      : $("annotationTool")?.value;

    if (!tool || tool === "none") return;

    $("sourceVideo")?.pause();

    modules.get("camera")?.pauseAnalysis?.(false);

    annotationPoints.push(point);

    const required =

      tool === "angle" ? 3 : 2;

    if (annotationPoints.length < required) {

      renderAnnotations();

      return;

    }

    const points = clone(annotationPoints);

    annotationPoints = [];

    if (tool === "calibration") {

      saveCalibration(points);

      return;

    }

    const annotation = {

      id: uid(),

      type: tool,

      points,

      time: $("sourceVideo")?.currentTime || 0,

      color: "#FBBF24"

    };

    session.get().annotations.push(annotation);

    session.markDirty();

    pushHistory({

      type: "annotation-add",

      annotation

    });

    renderAnnotations();

  }


  /* =======================================================
     23. DISTANCE CALIBRATION
  ======================================================= */

  function beginCalibration() {

    const distance = Number(

      $("referenceDistance")?.value

    );

    if (!finite(distance) || distance <= 0) {

      ui.toast(

        "기준 물체의 실제 길이를 입력하세요.",

        "warning"

      );

      return;

    }

    calibrationMode = true;

    correctionMode = false;

    annotationPoints = [];

    $("sourceVideo")?.pause();

    modules.get("camera")?.pauseAnalysis?.(false);

    $("manualCorrectionBtn")?.classList.remove(

      "active"

    );

    setAnnotationInteractivity();

    ui.toast(

      "영상 속 기준 물체의 양 끝점을 선택하세요.",

      "info",

      5000

    );

  }

  function saveCalibration(points) {

    const actualCM = Number(

      $("referenceDistance")?.value

    );

    const a = pixelPoint(

      points[0],

      poseCanvas.width,

      poseCanvas.height

    );

    const b = pixelPoint(

      points[1],

      poseCanvas.width,

      poseCanvas.height

    );

    const pixels = distance2D(a, b);

    calibrationMode = false;

    setAnnotationInteractivity();

    if (

      actualCM <= 0 ||

      pixels < 5 ||

      !finite(actualCM)

    ) {

      ui.toast(

        "유효한 거리 기준을 설정하지 못했습니다.",

        "warning"

      );

      return;

    }

    const current = session.get();

    const before = current.metadata?.calibration || null;

    const calibration = {

      centimetersPerPixel: actualCM / pixels,

      actualCM,

      pixels,

      width: poseCanvas.width,

      height: poseCanvas.height,

      points,

      time: $("sourceVideo")?.currentTime || 0,

      type: "single-plane-estimate",

      createdAt: new Date().toISOString()

    };

    current.metadata = {

      ...current.metadata,

      calibration

    };

    session.markDirty();

    pushHistory({

      type: "calibration",

      before,

      after: calibration

    });

    events.emit(

      "pose:calibration",

      calibration

    );

    ui.toast(

      "영상 평면의 거리 기준을 설정했습니다.",

      "success"

    );

    renderAnnotations();

  }


  /* =======================================================
     24. ANNOTATION RENDERER
  ======================================================= */

  function renderAnnotations() {

    if (!annotationCanvas || !annotationCtx) {

      return;

    }

    clearCanvas(

      annotationCanvas,

      annotationCtx

    );

    const width = annotationCanvas.width;

    const height = annotationCanvas.height;

    const time = $("sourceVideo")?.currentTime || 0;

    const annotations =

      session.get().annotations || [];

    annotations

      .filter(item =>

        Math.abs(item.time - time) <= 0.12

      )

      .forEach(item => {

        const points = item.points || [];

        if (points.length < 2) return;

        const color = "#FBBF24";

        const [a, b, c] = points;

        if (

          item.type === "line" ||

          item.type === "arrow"

        ) {

          drawLine(

            annotationCtx,

            a,

            b,

            width,

            height,

            color

          );

        }

        if (item.type === "arrow") {

          const ax = a.x * width;

          const ay = a.y * height;

          const bx = b.x * width;

          const by = b.y * height;

          const direction = Math.atan2(

            by - ay,

            bx - ax

          );

          const size = 16;

          annotationCtx.fillStyle = color;

          annotationCtx.beginPath();

          annotationCtx.moveTo(bx, by);

          annotationCtx.lineTo(

            bx - size * Math.cos(direction - 0.45),

            by - size * Math.sin(direction - 0.45)

          );

          annotationCtx.lineTo(

            bx - size * Math.cos(direction + 0.45),

            by - size * Math.sin(direction + 0.45)

          );

          annotationCtx.closePath();

          annotationCtx.fill();

        }

        if (item.type === "circle") {

          const center = pixelPoint(a, width, height);

          const edge = pixelPoint(b, width, height);

          annotationCtx.strokeStyle = color;

          annotationCtx.lineWidth = 3;

          annotationCtx.beginPath();

          annotationCtx.arc(

            center.x,

            center.y,

            distance2D(center, edge),

            0,

            Math.PI * 2

          );

          annotationCtx.stroke();

        }

        if (item.type === "angle" && c) {

          drawLine(

            annotationCtx,

            a,

            b,

            width,

            height,

            color

          );

          drawLine(

            annotationCtx,

            b,

            c,

            width,

            height,

            color

          );

          const angle = angle2D(

            { ...a, visibility: 1 },

            { ...b, visibility: 1 },

            { ...c, visibility: 1 },

            width,

            height

          );

          if (finite(angle)) {

            drawLabel(

              annotationCtx,

              `${angle.toFixed(1)}°`,

              b.x * width + 10,

              b.y * height - 12

            );

          }

        }

      });

    annotationPoints.forEach(point => {

      drawPoint(

        annotationCtx,

        point,

        width,

        height,

        "#FBBF24",

        6

      );

    });

  }


  /* =======================================================
     25. UNDO / REDO SYSTEM
  ======================================================= */

  function updateHistoryButtons() {

    if ($("undoBtn")) {

      $("undoBtn").disabled = !undoStack.length;

    }

    if ($("redoBtn")) {

      $("redoBtn").disabled = !redoStack.length;

    }

  }

  function applyHistory(action, reverse) {

    const current = session.get();

    if (action.type === "correction") {

      replaceSavedFrame(

        reverse ? action.before : action.after

      );

    }

    if (action.type === "annotation-add") {

      current.annotations = current.annotations.filter(

        item => item.id !== action.annotation.id

      );

      if (!reverse) {

        current.annotations.push(action.annotation);

      }

    }

    if (action.type === "annotation-clear") {

      current.annotations = reverse

        ? clone(action.before)

        : [];

    }

    if (action.type === "calibration") {

      current.metadata = {

        ...current.metadata,

        calibration: reverse

          ? action.before

          : action.after

      };

    }

    session.markDirty();

    replayAt($("sourceVideo")?.currentTime || 0);

    events.emit("pose:data-changed", current);

  }

  function undo() {

    const action = undoStack.pop();

    if (!action) return false;

    applyHistory(action, true);

    redoStack.push(action);

    updateHistoryButtons();

    return true;

  }

  function redo() {

    const action = redoStack.pop();

    if (!action) return false;

    applyHistory(action, false);

    undoStack.push(action);

    updateHistoryButtons();

    return true;

  }

  function clearAnnotations() {

    const current = session.get();

    if (!current.annotations.length) return;

    pushHistory({

      type: "annotation-clear",

      before: clone(current.annotations)

    });

    current.annotations = [];

    session.markDirty();

    renderAnnotations();

  }


  /* =======================================================
     26. SETTINGS MANAGEMENT
  ======================================================= */

  function setOverlayOptions(next = {}) {

    Object.keys(options).forEach(key => {

      if (typeof next[key] === "boolean") {

        options[key] = next[key];

      }

    });

    renderFrame(currentFrame);

  }

  function resetSessionData() {

    processingGeneration++;

    resetTracking();

    currentFrame = null;

    undoStack = [];

    redoStack = [];

    annotationPoints = [];

    correctionMode = false;

    calibrationMode = false;

    dragState = null;

    $("manualCorrectionBtn")?.classList.remove(

      "active"

    );

    if ($("annotationTool")) {

      $("annotationTool").value = "none";

    }

    clearCanvas(poseCanvas, poseCtx);

    clearCanvas(

      trajectoryCanvas,

      trajectoryCtx

    );

    clearCanvas(

      annotationCanvas,

      annotationCtx

    );

    setAnnotationInteractivity();

    updateHistoryButtons();

  }


  /* =======================================================
     27. DATA QUALITY DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    const frame = currentFrame;

    return {

      modelReady: Boolean(detector),

      model: detectorKey,

      delegate: detectorDelegate,

      version: MEDIAPIPE_VERSION,

      landmarkCount:

        frame?.landmarks?.length || 0,

      confidence:

        frame?.confidence ?? null,

      validRatio:

        frame?.validRatio ?? null,

      valid:

        frame?.valid ?? false,

      corrected:

        frame?.corrected ?? false,

      smoothing: options.smoothing,

      trajectoryPoints: trajectory.length,

      ghostFrames: ghostFrames.length,

      correctionMode,

      undoCount: undoStack.length,

      redoCount: redoStack.length,

      coordinateType: "2D normalized image",

      worldCoordinateType: "AI estimated 3D"

    };

  }


  /* =======================================================
     28. USER INTERFACE EVENTS
  ======================================================= */

  $("manualCorrectionBtn")?.addEventListener(

    "click",

    toggleCorrection

  );

  $("calibrationBtn")?.addEventListener(

    "click",

    beginCalibration

  );

  $("annotationTool")?.addEventListener(

    "change",

    () => {

      correctionMode = false;

      calibrationMode = false;

      annotationPoints = [];

      $("manualCorrectionBtn")?.classList.remove(

        "active"

      );

      setAnnotationInteractivity();

      renderAnnotations();

    }

  );

  $("undoBtn")?.addEventListener("click", undo);

  $("redoBtn")?.addEventListener("click", redo);

  $("clearAnnotationsBtn")?.addEventListener(

    "click",

    clearAnnotations

  );

  annotationCanvas?.addEventListener(

    "pointerdown",

    onPointerDown

  );

  annotationCanvas?.addEventListener(

    "pointermove",

    onPointerMove

  );

  annotationCanvas?.addEventListener(

    "pointerup",

    onPointerUp

  );

  annotationCanvas?.addEventListener(

    "pointercancel",

    cancelPointer

  );

  document.addEventListener("keydown", event => {

    if (state.currentPage !== "camera") return;

    if (

      event.target.closest?.(

        "input, textarea, select, [contenteditable]"

      )

    ) return;

    const modifier = event.ctrlKey || event.metaKey;

    const key = event.key.toLowerCase();

    if (modifier && key === "z") {

      event.preventDefault();

      if (event.shiftKey) {

        redo();

      } else {

        undo();

      }

    }

    if (modifier && key === "y") {

      event.preventDefault();

      redo();

    }

  });


  /* =======================================================
     29. APPLICATION EVENT CONNECTION
  ======================================================= */

  events.on(

    "camera:overlay-settings",

    setOverlayOptions

  );

  events.on("camera:seeked", detail => {

    resetTracking();

    replayAt(detail.time);

  });

  events.on("camera:time", detail => {

    const camera = modules.get("camera");

    if (!camera?.isRunning?.()) {

      replayAt(detail.time);

    }

  });

  events.on("camera:resized", () => {

    renderFrame(currentFrame);

  });

  events.on("session:before-reset", () => {

    resetSessionData();

  });

  events.on("session:reset", () => {

    resetSessionData();

  });

  events.on("session:loaded", () => {

    resetSessionData();

  });

  events.on("settings:changed", () => {

    renderFrame(currentFrame);

  });

  events.on("analysis:started", () => {

    resetTracking();

  });

  events.on("analysis:finished", () => {

    events.emit(

      "pose:analysis-completed",

      session.get().frames

    );

  });

  events.on("page:changed", detail => {

    if (detail.page !== "camera") {

      correctionMode = false;

      calibrationMode = false;

      annotationPoints = [];

      setAnnotationInteractivity();

    }

  });


  /* =======================================================
     30. MEMORY MANAGEMENT
  ======================================================= */

  function dispose() {

    processingGeneration++;

    detector?.close?.();

    detector = null;

    detectorKey = "";

    detectorDelegate = "";

    lastTimestamp = -1;

    resetSessionData();

  }

  window.addEventListener(

    "pagehide",

    dispose

  );


  /* =======================================================
     31. MODULE READY
  ======================================================= */

  updateHistoryButtons();

  console.info(

    "[SBL PRO] AI BIOMECHANICS ENGINE READY"

  );


  /* =======================================================
     32. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    prepare,

    processFrame,

    renderFrame,

    replayAt,

    findNearestFrame,

    drawSkeleton,

    calculateAngles,

    calculateWorldAngles,

    calculateHipCenter,

    calculateBodyCenter,

    setOverlayOptions,

    toggleCorrection,

    beginCalibration,

    undo,

    redo,

    resetTracking,

    getCurrentFrame: () => currentFrame,

    getLandmarks: () =>

      currentFrame?.landmarks || [],

    getWorldLandmarks: () =>

      currentFrame?.worldLandmarks || [],

    getTrajectory: () => clone(trajectory),

    getGhostFrames: () => clone(ghostFrames),

    getDiagnostics,

    getConnections: () => clone(CONNECTIONS),

    isReady: () => Boolean(detector),

    dispose

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   AI BIOMECHANICS ENGINE
   VERSION 1.0.0
========================================================= */