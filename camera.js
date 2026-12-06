
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 05 : camera.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   ADVANCED CAMERA & VIDEO ENGINE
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
    uid,
    formatTime,
    setText,
    setValue,
    createElement,
    downloadFile
  } = utils;

  const video = $("sourceVideo");
  const secondary = $("secondaryVideo");
  const stage = $("videoStage");

  const poseCanvas = $("poseCanvas");
  const trajectoryCanvas = $("trajectoryCanvas");
  const annotationCanvas = $("annotationCanvas");

  if (!video || !stage || !poseCanvas) {
    throw new Error("영상 분석 화면을 찾을 수 없습니다.");
  }


  /* =======================================================
     01. ANALYSIS QUALITY PRESETS
  ======================================================= */

  const QUALITY = Object.freeze({

    basic: {
      label: "BASIC",
      width: 640,
      height: 480,
      fps: 15,
      model: "lite"
    },

    advanced: {
      label: "ADVANCED",
      width: 1280,
      height: 720,
      fps: 30,
      model: "full"
    },

    ultra: {
      label: "ULTRA",
      width: 1920,
      height: 1080,
      fps: 60,
      model: "heavy"
    }

  });


  /* =======================================================
     02. CAMERA STATE
  ======================================================= */

  const camera = {

    stream: null,

    sourceType: null,
    sourceFile: null,
    sourceURL: null,

    secondaryURL: null,

    facingMode: "environment",
    devices: [],

    running: false,
    paused: false,
    busy: false,
    preparing: false,

    generation: 0,

    frameRequest: null,
    frameRequestType: null,

    processing: false,

    lastMediaTime: -1,
    lastProcessTime: 0,

    activeQuality: "advanced",

    estimatedFPS: null,
    sourceFrameCount: null,

    lastSourceTime: null,
    lastPresentedFrames: null,

    processedFrames: 0,

    fpsSamples: [],

    sampledTimes: new Set(),

    secondarySync: false,

    lastCaptureTime: -Infinity

  };


  /* =======================================================
     03. GENERAL UTILITIES
  ======================================================= */

  function getQualityName() {

    const name = $("analysisQuality")?.value;

    return Object.hasOwn(QUALITY, name)
      ? name
      : "advanced";
  }

  function getQuality() {
    return QUALITY[getQualityName()];
  }

  function getPoseModule() {
    return modules.get("pose");
  }

  function getDuration() {

    return Number.isFinite(video.duration)
      ? video.duration
      : 0;
  }

  function hasSource() {

    return Boolean(
      camera.sourceType &&
      video.readyState >= 1
    );
  }

  function setStatus(message, type = "") {

    ui.setTrackingStatus(message, type);

    setText("analysisProgressText", message);
  }

  function bind(id, type, handler) {

    $(id)?.addEventListener(type, event => {

      try {

        const result = handler(event);

        if (result?.catch) {

          result.catch(error => {

            ui.handleError(
              error,
              "영상 처리 중 오류가 발생했습니다."
            );

          });

        }

      } catch (error) {

        ui.handleError(error, "영상 처리 오류");

      }

    });
  }

  function setPlaceholder(visible, message = "") {

    const placeholder = $("videoPlaceholder");

    if (!placeholder) return;

    placeholder.hidden = !visible;

    if (message) {

      const paragraph = placeholder.querySelector("p");

      if (paragraph) {
        paragraph.textContent = message;
      }

    }
  }

  function getTargetFPS() {

    const preset =
      QUALITY[camera.activeQuality] || QUALITY.advanced;

    return Math.min(

      preset.fps,

      Number(state.settings.targetFPS) || 30

    );
  }


  /* =======================================================
     04. CONTROL STATE MANAGEMENT
  ======================================================= */

  function updateControls() {

    const available = hasSource();

    const uploaded =
      camera.sourceType === "file" && available;

    const busy = camera.busy || camera.preparing;

    const controls = {

      startCameraBtn: busy,

      stopCameraBtn:
        !camera.stream || busy,

      switchCameraBtn:
        !camera.stream || busy,

      videoInput: busy,

      cameraDevice: busy,

      startAnalysisBtn:
        !available || camera.running || busy,

      pauseAnalysisBtn:
        !camera.running,

      finishAnalysisBtn:
        !camera.running && !camera.paused,

      captureFrameBtn:
        !available || busy,

      playPauseBtn:
        !uploaded,

      firstFrameBtn:
        !uploaded,

      prevFrameBtn:
        !uploaded,

      nextFrameBtn:
        !uploaded,

      lastFrameBtn:
        !uploaded,

      playbackRate:
        !uploaded,

      videoTimeline:
        !uploaded,

      analysisQuality:
        camera.running || busy,

      analysisTechnique:
        camera.running || busy,

      cameraView:
        camera.running || busy

    };

    Object.entries(controls).forEach(
      ([id, disabled]) => {

        const element = $(id);

        if (element) {
          element.disabled = disabled;
        }

      }
    );

    setText(
      "playPauseBtn",
      video.paused ? "재생" : "일시정지"
    );

    setText(
      "startAnalysisBtn",
      camera.paused ? "분석 재개" : "분석 시작"
    );
  }


  /* =======================================================
     05. CAMERA PERMISSION CHECK
  ======================================================= */

  function checkCameraSupport() {

    if (!window.isSecureContext) {

      throw new Error(
        "카메라 기능은 HTTPS 또는 localhost 환경에서 사용할 수 있습니다."
      );

    }

    if (!navigator.mediaDevices?.getUserMedia) {

      throw new Error(
        "이 브라우저는 실시간 카메라를 지원하지 않습니다."
      );

    }

    return true;
  }

  function explainCameraError(error) {

    const messages = {

      NotAllowedError:
        "카메라 접근 권한이 거부되었습니다. 브라우저 설정을 확인하세요.",

      NotFoundError:
        "사용 가능한 카메라를 찾을 수 없습니다.",

      NotReadableError:
        "다른 프로그램에서 카메라를 사용 중일 수 있습니다.",

      OverconstrainedError:
        "요청한 카메라 해상도 또는 설정을 지원하지 않습니다.",

      AbortError:
        "카메라 연결이 중단되었습니다.",

      SecurityError:
        "브라우저 보안 설정으로 카메라 접근이 제한되었습니다."

    };

    return messages[error?.name] ||
      error?.message ||
      "카메라 연결에 실패했습니다.";
  }


  /* =======================================================
     06. CAMERA DEVICE DISCOVERY
  ======================================================= */

  async function refreshDevices() {

    if (!navigator.mediaDevices?.enumerateDevices) {
      return [];
    }

    try {

      const devices =
        await navigator.mediaDevices.enumerateDevices();

      camera.devices = devices.filter(
        device => device.kind === "videoinput"
      );

      const select = $("cameraDevice");

      if (!select) return camera.devices;

      const previous = select.value;

      select.replaceChildren(
        new Option("기본 카메라", "")
      );

      camera.devices.forEach((device, index) => {

        select.add(

          new Option(

            device.label || `카메라 ${index + 1}`,

            device.deviceId

          )

        );

      });

      if (camera.devices.some(
        device => device.deviceId === previous
      )) {

        select.value = previous;

      }

      return camera.devices;

    } catch (error) {

      console.warn("[CAMERA] 장치 검색 실패", error);

      return [];

    }
  }


  /* =======================================================
     07. CAMERA CONSTRAINTS
  ======================================================= */

  function buildConstraints(deviceId = "") {

    const quality = getQuality();

    const resolution = String(
      state.settings.cameraResolution ||
      `${quality.width}x${quality.height}`
    );

    const [requestedWidth, requestedHeight] =
      resolution.split("x").map(Number);

    const width = Math.min(
      requestedWidth || quality.width,
      quality.width
    );

    const height = Math.min(
      requestedHeight || quality.height,
      quality.height
    );

    const fps = Math.min(
      Number(state.settings.targetFPS) || 30,
      quality.fps
    );

    const constraints = {

      audio: false,

      video: {

        width: {
          ideal: width
        },

        height: {
          ideal: height
        },

        frameRate: {
          ideal: fps
        }

      }

    };

    if (deviceId) {

      constraints.video.deviceId = {
        exact: deviceId
      };

    } else {

      constraints.video.facingMode = {
        ideal: camera.facingMode
      };

    }

    return constraints;
  }


  /* =======================================================
     08. CANVAS MANAGEMENT
  ======================================================= */

  function resizeCanvases() {

    const width = video.videoWidth;
    const height = video.videoHeight;

    if (!width || !height) return false;

    [

      poseCanvas,
      trajectoryCanvas,
      annotationCanvas

    ].forEach(canvas => {

      if (!canvas) return;

      if (
        canvas.width !== width ||
        canvas.height !== height
      ) {

        canvas.width = width;
        canvas.height = height;

      }

    });

    stage.style.aspectRatio =
      `${width} / ${height}`;

    setText(
      "videoResolution",
      `${width} × ${height}`
    );

    events.emit("camera:resized", {

      width,
      height

    });

    return true;
  }

  function clearCanvases() {

    [

      poseCanvas,
      trajectoryCanvas,
      annotationCanvas

    ].forEach(canvas => {

      if (!canvas) return;

      const ctx = canvas.getContext("2d");

      ctx?.clearRect(

        0,
        0,
        canvas.width,
        canvas.height

      );

    });
  }


  /* =======================================================
     09. VIDEO METADATA
  ======================================================= */

  function waitForMetadata(element, timeout = 15000) {

    if (
      element.readyState >= 1 &&
      element.videoWidth > 0
    ) {

      return Promise.resolve();

    }

    return new Promise((resolve, reject) => {

      let timer;

      function cleanup() {

        clearTimeout(timer);

        element.removeEventListener(
          "loadedmetadata",
          onReady
        );

        element.removeEventListener(
          "error",
          onError
        );

      }

      function onReady() {

        cleanup();
        resolve();

      }

      function onError() {

        cleanup();

        reject(
          new Error(
            "영상 형식 또는 코덱을 지원하지 않습니다."
          )
        );

      }

      timer = setTimeout(() => {

        cleanup();

        reject(
          new Error("영상 정보를 불러오지 못했습니다.")
        );

      }, timeout);

      element.addEventListener(
        "loadedmetadata",
        onReady,
        { once: true }
      );

      element.addEventListener(
        "error",
        onError,
        { once: true }
      );

    });
  }

  function updateMetadata() {

    resizeCanvases();

    const duration = getDuration();

    session.update({

      width: video.videoWidth,

      height: video.videoHeight,

      duration:
        camera.sourceType === "file"
          ? duration
          : 0

    }, false);

    setText(
      "totalVideoTime",

      camera.sourceType === "live"
        ? "LIVE"
        : formatTime(duration)

    );

    const timeline = $("videoTimeline");

    if (timeline) {

      timeline.max = duration || 1;

      timeline.value = 0;

    }

    events.emit("camera:metadata", {

      width: video.videoWidth,

      height: video.videoHeight,

      duration,

      sourceType: camera.sourceType

    });

  }


  /* =======================================================
     10. RESOURCE CLEANUP
  ======================================================= */

  function releaseStream() {

    if (!camera.stream) return;

    camera.stream.getTracks().forEach(track => {

      try {

        track.stop();

      } catch (error) {

        console.warn("카메라 종료 오류", error);

      }

    });

    camera.stream = null;
  }

  function releaseVideoURL() {

    if (camera.sourceURL) {

      URL.revokeObjectURL(camera.sourceURL);

      camera.sourceURL = null;

    }
  }

  function cancelFrameLoop() {

    if (camera.frameRequest === null) return;

    if (
      camera.frameRequestType === "video" &&
      video.cancelVideoFrameCallback
    ) {

      video.cancelVideoFrameCallback(
        camera.frameRequest
      );

    } else {

      cancelAnimationFrame(camera.frameRequest);

    }

    camera.frameRequest = null;
    camera.frameRequestType = null;

  }

  function invalidateAnalysis() {

    camera.generation++;

    camera.running = false;
    camera.paused = false;

    cancelFrameLoop();

  }

  function resetFrameStats() {

    camera.lastMediaTime = -1;
    camera.lastProcessTime = 0;

    camera.estimatedFPS = null;

    camera.lastSourceTime = null;
    camera.lastPresentedFrames = null;

    camera.sourceFrameCount = null;
    camera.processedFrames = 0;

    camera.fpsSamples = [];

    camera.sampledTimes.clear();

    camera.lastCaptureTime = -Infinity;

    setText("fpsDisplay", "-- FPS");
    setText("frameDisplay", "FRAME --");
    setText("confidenceDisplay", "신뢰도 --");

  }

  function releaseSource() {

    invalidateAnalysis();

    video.pause();

    secondary?.pause();

    releaseStream();

    video.srcObject = null;
    video.removeAttribute("src");

    video.load();

    releaseVideoURL();

    camera.sourceType = null;
    camera.sourceFile = null;

    clearCanvases();
    resetFrameStats();

    setPlaceholder(
      true,
      "카메라를 시작하거나 영상을 불러오세요."
    );

    updateControls();
  }


  /* =======================================================
     11. LIVE CAMERA START
  ======================================================= */

  async function startCamera(deviceId = "") {

    if (camera.busy || camera.preparing) {
      return false;
    }

    try {

      checkCameraSupport();

    } catch (error) {

      ui.handleError(error, "카메라 실행 불가");

      return false;
    }

    camera.busy = true;

    updateControls();

    try {

      const newSession = await session.create({

        sourceType: "live",

        sourceName: "실시간 카메라",

        quality: getQualityName()

      });

      if (!newSession) return false;

      releaseSource();

      setStatus("카메라 연결 중");

      const constraints =
        buildConstraints(deviceId);

      let stream;

      try {

        stream =
          await navigator.mediaDevices.getUserMedia(
            constraints
          );

      } catch (error) {

        if (
          error.name !== "OverconstrainedError" ||
          deviceId
        ) {

          throw error;

        }

        stream =
          await navigator.mediaDevices.getUserMedia({

            audio: false,

            video: {

              facingMode: {
                ideal: camera.facingMode
              }

            }

          });

      }

      camera.stream = stream;

      camera.sourceType = "live";

      video.muted = true;
      video.playsInline = true;

      video.srcObject = stream;

      await waitForMetadata(video);

      await video.play();

      const track = stream.getVideoTracks()[0];

      const actualSettings =
        track?.getSettings?.() || {};

      camera.estimatedFPS =
        Number(actualSettings.frameRate) || null;

      session.update({

        sourceType: "live",

        sourceName:
          track?.label || "실시간 카메라",

        fps: camera.estimatedFPS,

        metadata: {

          ...session.get().metadata,

          cameraSettings: {

            width: actualSettings.width || null,

            height: actualSettings.height || null,

            frameRate:
              actualSettings.frameRate || null,

            facingMode:
              actualSettings.facingMode || null

          }

        }

      }, false);

      track?.addEventListener("ended", () => {

        if (camera.stream === stream) {

          stopCamera();

          ui.toast(
            "카메라 연결이 종료되었습니다.",
            "warning"
          );

        }

      });

      updateMetadata();

      setPlaceholder(false);

      await refreshDevices();

      setStatus("카메라 준비 완료", "ready");

      events.emit("camera:source-ready", {

        type: "live",

        video,

        settings: actualSettings

      });

      ui.toast("실시간 카메라를 시작했습니다.", "success");

      return true;

    } catch (error) {

      releaseSource();

      setStatus("카메라 연결 실패", "error");

      ui.toast(
        explainCameraError(error),
        "error",
        6000
      );

      return false;

    } finally {

      camera.busy = false;

      updateControls();

    }

  }


  /* =======================================================
     12. CAMERA STOP & SWITCH
  ======================================================= */

  function stopCamera() {

    if (!camera.stream) return false;

    finishAnalysis(false);

    releaseSource();

    setStatus("카메라 종료");

    ui.toast("카메라를 종료했습니다.", "info");

    events.emit("camera:stopped");

    return true;
  }

  async function switchCamera() {

    if (!camera.stream || camera.busy) {
      return false;
    }

    const previousFacing = camera.facingMode;

    camera.facingMode =

      previousFacing === "environment"
        ? "user"
        : "environment";

    const result = await startCamera("");

    if (!result) {
      camera.facingMode = previousFacing;
    }

    return result;
  }


  /* =======================================================
     13. VIDEO FILE IMPORT
  ======================================================= */

  async function attachVideoFile(file) {

    camera.sourceFile = file;

    camera.sourceURL =
      URL.createObjectURL(file);

    camera.sourceType = "file";

    video.srcObject = null;

    video.src = camera.sourceURL;

    video.muted = true;
    video.playsInline = true;

    video.load();

    await waitForMetadata(video);

    setPlaceholder(false);

    updateMetadata();

    events.emit("camera:source-ready", {

      type: "file",

      file,

      video

    });

  }

  async function loadVideoFile(file) {

    if (!(file instanceof Blob)) {

      ui.toast(
        "영상 파일을 선택하세요.",
        "warning"
      );

      return false;
    }

    if (
      file.type &&
      !file.type.startsWith("video/") &&
      !/\.(mp4|mov|webm|m4v|ogv)$/i.test(
        file.name || ""
      )
    ) {

      ui.toast(
        "지원 가능한 영상 파일을 선택하세요.",
        "warning"
      );

      return false;
    }

    if (camera.busy || camera.preparing) {
      return false;
    }

    camera.busy = true;

    updateControls();

    try {

      const newSession = await session.create({

        sourceType: "file",

        sourceName:
          file.name || "업로드 영상",

        originalVideo: file,

        quality: getQualityName()

      });

      if (!newSession) return false;

      releaseSource();

      setStatus("영상 불러오는 중");

      await attachVideoFile(file);

      session.update({

        sourceType: "file",

        sourceName:
          file.name || "업로드 영상",

        originalVideo: file

      }, false);

      setStatus("영상 분석 준비 완료", "ready");

      ui.toast(
        "영상을 불러왔습니다.",
        "success"
      );

      return true;

    } catch (error) {

      releaseSource();

      setStatus("영상 로딩 실패", "error");

      ui.handleError(error, "영상 불러오기 실패");

      return false;

    } finally {

      camera.busy = false;

      updateControls();

    }
  }


  /* =======================================================
     14. VIDEO PLAYBACK
  ======================================================= */

  async function togglePlayback() {

    if (
      camera.sourceType !== "file" ||
      !hasSource()
    ) return;

    if (video.paused || video.ended) {

      if (video.ended) {

        video.currentTime = 0;

      }

      await video.play();

    } else {

      video.pause();

    }

    updateControls();

  }

  function changePlaybackRate(rate) {

    const value = clamp(

      Number(rate) || 1,

      0.1,

      2

    );

    try {

      video.playbackRate = value;

      if (secondary && camera.secondarySync) {

        secondary.playbackRate = value;

      }

      events.emit("camera:playback-rate", {

        rate: value

      });

    } catch (error) {

      setValue("playbackRate", video.playbackRate);

      ui.toast(

        "현재 브라우저에서 해당 재생 속도를 지원하지 않습니다.",

        "warning"

      );

    }
  }


  /* =======================================================
     15. FRAME SEEK ENGINE
  ======================================================= */

  function getFrameStep() {

    /*
      브라우저가 원본 영상의 프레임률을
      제공하지 않는 경우 추정 FPS를 사용한다.

      가변 프레임률 영상에서는 실제 프레임
      단위 이동과 차이가 있을 수 있다.
    */

    const fps =

      camera.estimatedFPS ||

      Number(session.get().fps) ||

      Number(state.settings.targetFPS) ||

      30;

    return 1 / Math.max(1, fps);

  }

  function seekTo(time) {

    if (
      camera.sourceType !== "file" ||
      !hasSource()
    ) return false;

    const duration = getDuration();

    const safeTime = clamp(

      Number(time) || 0,

      0,

      duration

    );

    video.pause();

    video.currentTime = safeTime;

    updateTimeline();

    return true;
  }

  function stepFrame(direction = 1) {

    return seekTo(

      video.currentTime +

      getFrameStep() * direction

    );

  }

  function firstFrame() {

    return seekTo(0);

  }

  function lastFrame() {

    return seekTo(

      Math.max(

        0,

        getDuration() - getFrameStep()

      )

    );

  }


  /* =======================================================
     16. VIDEO TIMELINE
  ======================================================= */

  function updateTimeline() {

    const time = video.currentTime || 0;

    const duration = getDuration();

    setText(

      "currentVideoTime",

      formatTime(time)

    );

    const timeline = $("videoTimeline");

    if (
      timeline &&
      camera.sourceType === "file"
    ) {

      timeline.max = duration || 1;
      timeline.value = time;

    }

    if (
      camera.running &&
      camera.sourceType === "file" &&
      duration > 0
    ) {

      const progress = $("analysisProgress");

      if (progress) {

        progress.value = clamp(

          time / duration * 100,

          0,

          100

        );

      }

    }

    events.emit("camera:time", {

      time,

      duration,

      sourceType: camera.sourceType

    });

  }


  /* =======================================================
     17. SOURCE FPS ESTIMATION
  ======================================================= */

  function updateSourceFPS(metadata) {

    if (!metadata) return;

    const mediaTime = metadata.mediaTime;

    const presented = metadata.presentedFrames;

    if (

      Number.isFinite(mediaTime) &&

      Number.isFinite(presented) &&

      camera.lastSourceTime !== null &&

      camera.lastPresentedFrames !== null

    ) {

      const deltaTime =

        mediaTime - camera.lastSourceTime;

      const deltaFrames =

        presented - camera.lastPresentedFrames;

      if (
        deltaTime > 0 &&
        deltaTime < 0.5 &&
        deltaFrames > 0
      ) {

        const fps = deltaFrames / deltaTime;

        if (fps >= 5 && fps <= 240) {

          camera.estimatedFPS =

            camera.estimatedFPS === null

              ? fps

              : camera.estimatedFPS * 0.9 +
                fps * 0.1;

        }

      }

    }

    camera.lastSourceTime = mediaTime;

    camera.lastPresentedFrames = presented;

    camera.sourceFrameCount = presented;

  }


  /* =======================================================
     18. ANALYSIS PROCESSING FPS
  ======================================================= */

  function updateProcessingFPS(now) {

    camera.fpsSamples.push(now);

    camera.fpsSamples =

      camera.fpsSamples.filter(

        time => now - time <= 2000

      );

    const samples = camera.fpsSamples;

    let fps = null;

    if (samples.length >= 2) {

      const elapsed =

        samples[samples.length - 1] -

        samples[0];

      if (elapsed > 0) {

        fps =

          (samples.length - 1) *

          1000 / elapsed;

      }

    }

    setText(

      "fpsDisplay",

      fps === null

        ? "-- FPS"

        : `${fps.toFixed(1)} FPS · 분석`

    );

  }


  /* =======================================================
     19. ANALYSIS START
  ======================================================= */

  async function startAnalysis() {

    if (
      camera.running ||
      camera.busy ||
      camera.preparing
    ) return false;

    if (!hasSource()) {

      ui.toast(
        "먼저 카메라 또는 영상을 불러오세요.",
        "warning"
      );

      return false;
    }

    const pose = getPoseModule();

    if (
      !pose ||
      typeof pose.processFrame !== "function"
    ) {

      ui.toast(

        "AI 관절 인식 모듈 pose.js를 연결해야 합니다.",

        "warning"

      );

      return false;

    }

    camera.preparing = true;

    camera.activeQuality = getQualityName();

    updateControls();

    const generation = ++camera.generation;

    const currentSession = session.get();

    try {

      setStatus("AI 분석 모델 준비 중");

      if (typeof pose.prepare === "function") {

        await pose.prepare({

          quality: camera.activeQuality,

          model:

            QUALITY[camera.activeQuality].model,

          delegate: state.settings.computeDelegate

        });

      }

      if (
        generation !== camera.generation ||
        session.get() !== currentSession
      ) {

        return false;

      }

      if (video.ended) {

        video.currentTime = 0;

      }

      if (video.paused) {

        await video.play();

      }

      if (
        generation !== camera.generation ||
        session.get() !== currentSession
      ) {

        return false;

      }

      camera.running = true;

      camera.paused = false;

      camera.lastMediaTime = -1;

      camera.lastProcessTime = 0;

      camera.fpsSamples = [];

      session.update({

        status: "running",

        quality: camera.activeQuality

      }, false);

      setStatus("AI 관절 분석 진행 중", "running");

      scheduleFrame();

      events.emit("analysis:started", {

        sessionId: currentSession.id,

        quality: camera.activeQuality,

        targetFPS: getTargetFPS()

      });

      ui.speak("영상 분석을 시작합니다.");

      return true;

    } catch (error) {

      camera.running = false;

      setStatus("AI 분석 시작 실패", "error");

      ui.handleError(error, "AI 모델 초기화 실패");

      return false;

    } finally {

      camera.preparing = false;

      updateControls();

    }
  }


  /* =======================================================
     20. FRAME REQUEST ENGINE
  ======================================================= */

  function scheduleFrame() {

    if (!camera.running) return;

    if (camera.frameRequest !== null) return;

    if (
      typeof video.requestVideoFrameCallback ===
      "function"
    ) {

      camera.frameRequestType = "video";

      camera.frameRequest =

        video.requestVideoFrameCallback(onFrame);

    } else {

      camera.frameRequestType = "animation";

      camera.frameRequest =

        requestAnimationFrame(onFrame);

    }

  }

  function onFrame(now, metadata) {

    camera.frameRequest = null;

    camera.frameRequestType = null;

    if (!camera.running) return;

    scheduleFrame();

    if (metadata) {

      updateSourceFPS(metadata);

    }

    if (

      camera.processing ||

      video.readyState < 2 ||

      video.seeking ||

      video.paused

    ) {

      return;

    }

    const mediaTime = Number.isFinite(
      metadata?.mediaTime
    )

      ? metadata.mediaTime

      : video.currentTime;

    if (!Number.isFinite(mediaTime)) return;

    if (mediaTime === camera.lastMediaTime) {

      return;

    }

    const interval =

      1000 / getTargetFPS();

    if (

      now - camera.lastProcessTime <

      interval * 0.85

    ) {

      return;

    }

    camera.lastMediaTime = mediaTime;

    camera.lastProcessTime = now;

    processFrame(mediaTime, metadata);

  }


  /* =======================================================
     21. AI FRAME PROCESSING BRIDGE

     pose.js 모듈 API:

     prepare(options)

     processFrame({
       video,
       time,
       width,
       height,
       quality,
       timestamp
     })

     renderFrame(frame)

     반환 데이터:
     {
       time,
       valid,
       landmarks,
       worldLandmarks,
       angles,
       confidence
     }
  ======================================================= */

  async function processFrame(mediaTime, metadata) {

    if (!camera.running || camera.processing) {

      return;

    }

    const pose = getPoseModule();

    if (!pose?.processFrame) return;

    const generation = camera.generation;

    const currentSession = session.get();

    const sampleKey = Math.round(

      mediaTime * 1000

    );

    if (camera.sampledTimes.has(sampleKey)) {

      return;

    }

    camera.processing = true;

    try {

      const result = await pose.processFrame({

        video,

        time: mediaTime,

        width: video.videoWidth,

        height: video.videoHeight,

        quality: camera.activeQuality,

        timestamp: performance.now(),

        sourceFrame: metadata?.presentedFrames || null

      });

      if (

        generation !== camera.generation ||

        session.get() !== currentSession ||

        !camera.running

      ) {

        return;

      }

      camera.processedFrames++;

      updateProcessingFPS(performance.now());

      if (!result) {

        setText(

          "confidenceDisplay",

          "관절 미인식"

        );

        return;

      }

      const frame = {

        ...result,

        time: mediaTime,

        valid: result.valid === true

      };

      if (typeof pose.renderFrame === "function") {

        pose.renderFrame(frame);

      }

      camera.sampledTimes.add(sampleKey);

      session.appendFrame(frame);

      if (camera.sourceType === "live") {

        currentSession.duration = Math.max(

          currentSession.duration || 0,

          mediaTime

        );

      }

      setText(

        "frameDisplay",

        `FRAME ${currentSession.frames.length}`

      );

      if (

        typeof frame.confidence === "number" &&

        Number.isFinite(frame.confidence)

      ) {

        setText(

          "confidenceDisplay",

          `신뢰도 ${(
            clamp(frame.confidence, 0, 1) * 100
          ).toFixed(1)}%`

        );

      } else {

        setText(

          "confidenceDisplay",

          "신뢰도 --"

        );

      }

      updateLiveMetrics(frame);

      events.emit("camera:frame-processed", frame);

      if ($("autoCapture")?.checked) {

        maybeAutoCapture(frame);

      }

    } catch (error) {

      if (generation === camera.generation) {

        pauseAnalysis(false);

        setStatus("AI 프레임 처리 오류", "error");

        ui.handleError(error, "관절 인식 처리 실패");

      }

    } finally {

      camera.processing = false;

    }

  }


  /* =======================================================
     22. LIVE MEASUREMENT DISPLAY
  ======================================================= */

  function updateLiveMetrics(frame) {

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

    Object.entries(mapping).forEach(
      ([key, id]) => {

        const value = frame.valid

          ? frame.angles?.[key]

          : null;

        const valid =

          typeof value === "number" &&

          Number.isFinite(value);

        setText(

          id,

          valid

            ? `${value.toFixed(1)}°`

            : "--°"

        );

      }
    );

  }

  function resetLiveMetrics() {

    updateLiveMetrics({

      valid: false,

      angles: {}

    });

    setText("cycleCount", "--");

    setText("cycleDuration", "--");

  }


  /* =======================================================
     23. ANALYSIS PAUSE
  ======================================================= */

  function pauseAnalysis(notify = true) {

    if (!camera.running) return false;

    camera.running = false;

    camera.paused = true;

    camera.generation++;

    cancelFrameLoop();

    if (camera.sourceType === "file") {

      video.pause();

    }

    session.update({

      status: "paused"

    }, false);

    setStatus("분석 일시정지");

    events.emit("analysis:paused", {

      sessionId: session.get().id

    });

    if (notify) {

      ui.toast("분석을 일시정지했습니다.", "info");

    }

    updateControls();

    return true;
  }


  /* =======================================================
     24. ANALYSIS FINISH
  ======================================================= */

  function finishAnalysis(notify = true) {

    if (!camera.running && !camera.paused) {

      return false;

    }

    camera.running = false;

    camera.paused = false;

    camera.generation++;

    cancelFrameLoop();

    if (camera.sourceType === "file") {

      video.pause();

    }

    const current = session.get();

    current.frames.sort(

      (a, b) => a.time - b.time

    );

    const validFrames = current.frames.filter(

      frame => frame.valid === true

    ).length;

    session.update({

      status: "completed",

      fps: camera.estimatedFPS,

      metadata: {

        ...current.metadata,

        processedFrames: current.frames.length,

        validFrames,

        sourceFPSEstimate: camera.estimatedFPS,

        analysisTargetFPS: getTargetFPS(),

        completedAt: new Date().toISOString()

      }

    }, current.frames.length > 0);

    setStatus(

      `분석 종료 · 유효 프레임 ${validFrames}개`,

      "ready"

    );

    events.emit(

      "analysis:finished",

      current

    );

    if (notify) {

      ui.toast(

        validFrames > 0

          ? "분석 결과를 확인할 수 있습니다."

          : "분석을 종료했지만 유효한 관절 데이터가 없습니다.",

        validFrames > 0 ? "success" : "warning"

      );

      ui.speak("영상 분석을 종료합니다.");

    }

    updateControls();

    return true;
  }


  /* =======================================================
     25. CAPTURE IMAGE ENGINE
  ======================================================= */

  function createCaptureCanvas(includeOverlay = true) {

    if (video.readyState < 2) {

      throw new Error("캡처할 영상이 없습니다.");

    }

    const sourceWidth = video.videoWidth;

    const sourceHeight = video.videoHeight;

    const scale = Math.min(

      1,

      1920 / sourceWidth,

      1920 / sourceHeight

    );

    const canvas = document.createElement("canvas");

    canvas.width = Math.round(

      sourceWidth * scale

    );

    canvas.height = Math.round(

      sourceHeight * scale

    );

    const ctx = canvas.getContext("2d");

    if (!ctx) {

      throw new Error("영상 캡처 기능을 사용할 수 없습니다.");

    }

    ctx.drawImage(

      video,

      0,

      0,

      canvas.width,

      canvas.height

    );

    if (includeOverlay) {

      [

        poseCanvas,

        trajectoryCanvas,

        annotationCanvas

      ].forEach(overlay => {

        if (!overlay || overlay.hidden) return;

        if (!overlay.width || !overlay.height) return;

        ctx.drawImage(

          overlay,

          0,

          0,

          canvas.width,

          canvas.height

        );

      });

    }

    return canvas;
  }

  function captureFrame(label = "수동 캡처", frame = null) {

    if (!hasSource() || video.readyState < 2) {

      ui.toast(
        "캡처할 영상이 없습니다.",
        "warning"
      );

      return null;
    }

    try {

      const rawCanvas = createCaptureCanvas(false);

      const analysisCanvas = createCaptureCanvas(true);

      const current = session.get();

      const capture = {

        id: uid(),

        time: video.currentTime || 0,

        label: String(label),

        image:

          analysisCanvas.toDataURL(

            "image/jpeg",

            0.87

          ),

        rawImage:

          rawCanvas.toDataURL(

            "image/jpeg",

            0.87

          ),

        angles: frame?.angles || null,

        confidence: frame?.confidence ?? null,

        createdAt: new Date().toISOString()

      };

      current.captures.push(capture);

      session.markDirty();

      renderCaptureGallery();

      events.emit("capture:created", capture);

      if (label === "수동 캡처") {

        ui.toast("자세 사진을 저장했습니다.", "success");

      }

      return capture;

    } catch (error) {

      ui.handleError(error, "자세 사진 캡처 실패");

      return null;

    }
  }


  /* =======================================================
     26. AUTOMATIC CAPTURE
  ======================================================= */

  function maybeAutoCapture(frame) {

    if (frame.valid !== true) return;

    const confidence = frame.confidence;

    if (
      !Number.isFinite(confidence) ||
      confidence < 0.8
    ) return;

    const captures = session.get().captures;

    /*
      자동 캡처로 인한 메모리 사용량을 제한한다.
      실제 동작 구간 판정은 ski.js에서 담당한다.
    */

    if (captures.length >= 30) return;

    if (
      frame.time - camera.lastCaptureTime < 5
    ) return;

    if (

      Math.abs(video.currentTime - frame.time) >

      0.12

    ) return;

    const capture = captureFrame(

      "고신뢰도 분석 장면",

      frame

    );

    if (capture) {

      camera.lastCaptureTime = frame.time;

    }

  }


  /* =======================================================
     27. CAPTURE GALLERY
  ======================================================= */

  function renderCaptureGallery() {

    const gallery = $("captureGallery");

    if (!gallery) return;

    const captures = session.get().captures || [];

    gallery.replaceChildren();

    if (!captures.length) {

      gallery.append(

        createElement(

          "div",

          "empty-state",

          "캡처된 장면이 없습니다."

        )

      );

      return;

    }

    captures.forEach(capture => {

      const card = createElement(

        "article",

        "capture-card"

      );

      const image = document.createElement("img");

      if (

        typeof capture.image === "string" &&

        /^data:image\/(jpeg|png|webp);base64,/i.test(

          capture.image

        )

      ) {

        image.src = capture.image;

      }

      image.alt = capture.label || "자세 분석 사진";

      image.loading = "lazy";

      const body = createElement(

        "div",

        "capture-card-body"

      );

      body.append(

        createElement(

          "h4",

          "",

          capture.label || "자세 사진"

        ),

        createElement(

          "p",

          "muted",

          formatTime(capture.time)

        )

      );

      const actions = createElement(

        "div",

        "toolbar"

      );

      const moveBtn = createElement(

        "button",

        "btn btn-secondary",

        "장면 이동"

      );

      moveBtn.disabled =

        camera.sourceType !== "file";

      moveBtn.addEventListener("click", () => {

        seekTo(capture.time);

      });

      const downloadBtn = createElement(

        "button",

        "btn btn-ghost",

        "저장"

      );

      downloadBtn.addEventListener(

        "click",

        async () => {

          try {

            const response = await fetch(capture.image);

            const blob = await response.blob();

            downloadFile(

              blob,

              `SBL-capture-${capture.id}.jpg`,

              "image/jpeg"

            );

          } catch (error) {

            ui.handleError(error, "사진 저장 실패");

          }

        }

      );

      const deleteBtn = createElement(

        "button",

        "btn btn-danger",

        "삭제"

      );

      deleteBtn.addEventListener(

        "click",

        async () => {

          const approved = await ui.confirmAction(

            "선택한 자세 사진을 삭제할까요?"

          );

          if (!approved) return;

          const current = session.get();

          current.captures =

            current.captures.filter(

              item => item.id !== capture.id

            );

          session.markDirty();

          renderCaptureGallery();

        }

      );

      actions.append(

        moveBtn,

        downloadBtn,

        deleteBtn

      );

      body.append(actions);

      card.append(image, body);

      gallery.append(card);

    });

  }


  /* =======================================================
     28. SECONDARY VIDEO
  ======================================================= */

  async function loadSecondaryVideo(file) {

    if (!secondary || !(file instanceof Blob)) {

      return false;

    }

    clearSecondaryVideo();

    try {

      camera.secondaryURL =

        URL.createObjectURL(file);

      secondary.src = camera.secondaryURL;

      secondary.muted = true;

      secondary.playsInline = true;

      secondary.load();

      await waitForMetadata(secondary);

      const canvas = $("secondaryPoseCanvas");

      if (canvas) {

        canvas.width = secondary.videoWidth;

        canvas.height = secondary.videoHeight;

      }

      const secondaryStage = secondary.parentElement;

      if (secondaryStage) {

        secondaryStage.style.aspectRatio =

          `${secondary.videoWidth} / ${secondary.videoHeight}`;

      }

      ui.toast(

        "보조 영상을 불러왔습니다.",

        "success"

      );

      events.emit("camera:secondary-ready", {

        video: secondary

      });

      return true;

    } catch (error) {

      clearSecondaryVideo();

      ui.handleError(error, "보조 영상 로딩 실패");

      return false;

    }
  }

  function clearSecondaryVideo() {

    camera.secondarySync = false;

    $("syncVideosBtn")?.classList.remove("active");

    if (secondary) {

      secondary.pause();

      secondary.removeAttribute("src");

      secondary.load();

    }

    if (camera.secondaryURL) {

      URL.revokeObjectURL(camera.secondaryURL);

      camera.secondaryURL = null;

    }

    const canvas = $("secondaryPoseCanvas");

    if (canvas) {

      canvas.getContext("2d")?.clearRect(

        0,

        0,

        canvas.width,

        canvas.height

      );

    }

    setText(

      "syncVideosBtn",

      "영상 시간 동기화"

    );

  }


  /* =======================================================
     29. MULTI-VIEW VIDEO SYNCHRONIZATION
  ======================================================= */

  function synchronizeSecondary(force = false) {

    if (

      !camera.secondarySync ||

      !secondary ||

      !camera.secondaryURL ||

      camera.sourceType !== "file"

    ) {

      return;

    }

    const offset = Number(

      $("secondaryTimeOffset")?.value

    ) || 0;

    const duration = secondary.duration;

    if (!Number.isFinite(duration)) return;

    const desiredTime = video.currentTime + offset;

    const target = clamp(

      desiredTime,

      0,

      duration

    );

    if (

      force ||

      Math.abs(secondary.currentTime - target) > 0.15

    ) {

      secondary.currentTime = target;

    }

    if (

      video.paused ||

      desiredTime < 0 ||

      desiredTime >= duration

    ) {

      secondary.pause();

    } else if (secondary.paused) {

      secondary.play().catch(error => {

        console.warn("보조 영상 재생 제한", error);

      });

    }

  }

  function toggleVideoSynchronization() {

    if (

      camera.sourceType !== "file" ||

      !camera.secondaryURL

    ) {

      ui.toast(

        "기준 영상과 보조 영상을 먼저 불러오세요.",

        "warning"

      );

      return false;

    }

    camera.secondarySync =

      !camera.secondarySync;

    $("syncVideosBtn")?.classList.toggle(

      "active",

      camera.secondarySync

    );

    setText(

      "syncVideosBtn",

      camera.secondarySync

        ? "동기화 해제"

        : "영상 시간 동기화"

    );

    if (camera.secondarySync) {

      synchronizeSecondary(true);

      ui.toast(

        "보조 영상 시간 동기화를 시작했습니다.",

        "success"

      );

    } else {

      secondary?.pause();

    }

    return camera.secondarySync;
  }


  /* =======================================================
     30. VISUAL OVERLAY SETTINGS
  ======================================================= */

  function applyOverlaySettings() {

    stage.classList.toggle(

      "mirrored",

      Boolean($("mirrorVideo")?.checked)

    );

    const options = {

      skeleton:

        Boolean($("showSkeleton")?.checked),

      joints:

        Boolean($("showJoints")?.checked),

      angles:

        Boolean($("showAngles")?.checked),

      hipTrajectory:

        Boolean($("showHipTrajectory")?.checked),

      centerOfMass:

        Boolean($("showCenterOfMass")?.checked),

      skiTracking:

        Boolean($("showSkiTracking")?.checked),

      poleTracking:

        Boolean($("showPoleTracking")?.checked),

      ghost:

        Boolean($("showGhostMotion")?.checked),

      grid:

        Boolean($("showGrid")?.checked),

      confidence:

        Boolean($("showConfidence")?.checked),

      smoothing:

        Boolean($("motionSmoothing")?.checked)

    };

    events.emit(

      "camera:overlay-settings",

      options

    );

    return options;
  }


  /* =======================================================
     31. SAVED SESSION RESTORE
  ======================================================= */

  async function restoreSession(saved) {

    releaseSource();

    resetLiveMetrics();

    camera.sampledTimes = new Set(

      (saved.frames || []).map(

        frame => Math.round(frame.time * 1000)

      )

    );

    camera.estimatedFPS = saved.fps || null;

    renderCaptureGallery();

    if (!(saved.originalVideo instanceof Blob)) {

      setPlaceholder(

        true,

        "원본 영상이 저장되지 않았습니다. 저장된 관절 데이터는 다른 분석 메뉴에서 확인할 수 있습니다."

      );

      setStatus("저장된 분석 데이터 불러옴", "ready");

      updateControls();

      return;

    }

    camera.busy = true;

    updateControls();

    try {

      camera.sourceFile = saved.originalVideo;

      camera.sourceURL = URL.createObjectURL(

        saved.originalVideo

      );

      camera.sourceType = "file";

      video.src = camera.sourceURL;

      video.load();

      await waitForMetadata(video);

      if (session.get() !== saved) return;

      resizeCanvases();

      setPlaceholder(false);

      setText(

        "totalVideoTime",

        formatTime(getDuration())

      );

      setStatus("저장된 영상 준비 완료", "ready");

      events.emit("camera:source-ready", {

        type: "file",

        video,

        restored: true

      });

      events.emit("camera:seeked", {

        time: 0,

        sessionId: saved.id

      });

    } catch (error) {

      releaseSource();

      ui.handleError(error, "원본 영상 복구 실패");

    } finally {

      camera.busy = false;

      updateControls();

    }

  }


  /* =======================================================
     32. VIDEO EVENT LISTENERS
  ======================================================= */

  function bindVideoEvents() {

    video.addEventListener(

      "timeupdate",

      () => {

        updateTimeline();

        synchronizeSecondary();

      }

    );

    video.addEventListener(

      "play",

      () => {

        updateControls();

        synchronizeSecondary(true);

        if (camera.running) {

          scheduleFrame();

        }

      }

    );

    video.addEventListener(

      "pause",

      () => {

        updateControls();

        secondary?.pause();

      }

    );

    video.addEventListener(

      "seeked",

      () => {

        camera.lastMediaTime = -1;

        camera.lastSourceTime = null;

        camera.lastPresentedFrames = null;

        updateTimeline();

        synchronizeSecondary(true);

        events.emit("camera:seeked", {

          time: video.currentTime,

          sessionId: session.get().id

        });

      }

    );

    video.addEventListener(

      "ended",

      () => {

        if (camera.running || camera.paused) {

          finishAnalysis();

        }

        updateControls();

      }

    );

    video.addEventListener(

      "error",

      () => {

        if (!camera.sourceType) return;

        if (camera.running) {

          pauseAnalysis(false);

        }

        setStatus("영상 재생 오류", "error");

      }

    );

    video.addEventListener(

      "ratechange",

      () => {

        if (secondary && camera.secondarySync) {

          secondary.playbackRate =

            video.playbackRate;

        }

      }

    );

  }


  /* =======================================================
     33. UI EVENT BINDINGS
  ======================================================= */

  function bindControls() {

    bind("startCameraBtn", "click", () => {

      return startCamera(

        $("cameraDevice")?.value || ""

      );

    });

    bind("stopCameraBtn", "click", stopCamera);

    bind("switchCameraBtn", "click", switchCamera);

    bind("cameraDevice", "change", event => {

      if (!camera.stream) return;

      return startCamera(event.target.value);

    });

    bind("videoInput", "change", async event => {

      const file = event.target.files?.[0];

      if (!file) return;

      try {

        await loadVideoFile(file);

      } finally {

        event.target.value = "";

      }

    });

    bind("playPauseBtn", "click", togglePlayback);

    bind("playbackRate", "change", event => {

      changePlaybackRate(event.target.value);

    });

    bind("firstFrameBtn", "click", firstFrame);

    bind("lastFrameBtn", "click", lastFrame);

    bind("prevFrameBtn", "click", () => {

      stepFrame(-1);

    });

    bind("nextFrameBtn", "click", () => {

      stepFrame(1);

    });

    bind("videoTimeline", "input", event => {

      seekTo(Number(event.target.value));

    });

    bind("startAnalysisBtn", "click", startAnalysis);

    bind("pauseAnalysisBtn", "click", () => {

      pauseAnalysis();

    });

    bind("finishAnalysisBtn", "click", () => {

      finishAnalysis();

    });

    bind("captureFrameBtn", "click", () => {

      captureFrame();

    });

    bind(

      "secondaryVideoInput",

      "change",

      async event => {

        const file = event.target.files?.[0];

        if (!file) return;

        try {

          await loadSecondaryVideo(file);

        } finally {

          event.target.value = "";

        }

      }

    );

    bind(

      "clearSecondaryVideoBtn",

      "click",

      clearSecondaryVideo

    );

    bind(

      "syncVideosBtn",

      "click",

      toggleVideoSynchronization

    );

    bind(

      "secondaryTimeOffset",

      "input",

      () => synchronizeSecondary(true)

    );

    [

      "showSkeleton",

      "showJoints",

      "showAngles",

      "showHipTrajectory",

      "showCenterOfMass",

      "showSkiTracking",

      "showPoleTracking",

      "showGhostMotion",

      "showGrid",

      "showConfidence",

      "mirrorVideo",

      "motionSmoothing"

    ].forEach(id => {

      bind(

        id,

        "change",

        applyOverlaySettings

      );

    });

  }


  /* =======================================================
     34. APPLICATION EVENT INTEGRATION
  ======================================================= */

  function bindApplicationEvents() {

    events.on("session:before-reset", () => {

      releaseSource();

      resetLiveMetrics();

      clearSecondaryVideo();

    });

    events.on("session:reset", () => {

      renderCaptureGallery();

      setValue("analysisProgress", 0);

      setStatus("새 분석 세션 준비");

    });

    events.on("session:loaded", saved => {

      return restoreSession(saved);

    });

    events.on("settings:changed", () => {

      applyOverlaySettings();

    });

    events.on("analysis:quality-changed", () => {

      if (!camera.running) {

        camera.activeQuality = getQualityName();

      }

    });

    events.on("page:changed", detail => {

      if (

        detail.previousPage === "camera" &&

        detail.page !== "camera"

      ) {

        if (camera.running) {

          pauseAnalysis(false);

        }

        video.pause();

        /*
          다른 메뉴로 이동할 경우 실시간 카메라를
          종료하여 개인정보와 장치 자원을 보호한다.
        */

        if (camera.stream) {

          stopCamera();

        }

      }

      if (detail.page === "camera") {

        if (hasSource()) {

          resizeCanvases();

        }

        renderCaptureGallery();

        updateControls();

      }

    });

    events.on("layout:resize", () => {

      if (hasSource()) {

        resizeCanvases();

      }

    });

    events.on("app:ready", () => {

      updateControls();

      applyOverlaySettings();

    });

    navigator.mediaDevices?.addEventListener?.(

      "devicechange",

      refreshDevices

    );

    window.addEventListener(

      "pagehide",

      () => {

        releaseSource();

        clearSecondaryVideo();

      }

    );

  }


  /* =======================================================
     35. CAMERA DIAGNOSTICS
  ======================================================= */

  function getDiagnostics() {

    return {

      sourceType: camera.sourceType,

      running: camera.running,

      paused: camera.paused,

      quality: camera.activeQuality,

      targetFPS: getTargetFPS(),

      estimatedSourceFPS: camera.estimatedFPS,

      processedFrames: camera.processedFrames,

      width: video.videoWidth,

      height: video.videoHeight,

      duration: getDuration(),

      playbackRate: video.playbackRate,

      currentTime: video.currentTime,

      cameraDevices: camera.devices.length,

      secondarySync: camera.secondarySync,

      videoFrameCallback: Boolean(

        video.requestVideoFrameCallback

      ),

      secureContext: window.isSecureContext,

      streamActive: Boolean(

        camera.stream?.active

      )

    };

  }


  /* =======================================================
     36. MODULE INITIALIZATION
  ======================================================= */

  bindVideoEvents();

  bindControls();

  bindApplicationEvents();

  updateControls();

  resetLiveMetrics();

  renderCaptureGallery();

  applyOverlaySettings();

  await refreshDevices();

  console.info(

    "[SBL PRO] ADVANCED CAMERA ENGINE READY"

  );


  /* =======================================================
     37. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    startCamera,

    stopCamera,

    switchCamera,

    refreshDevices,

    loadVideoFile,

    loadSecondaryVideo,

    clearSecondaryVideo,

    synchronizeSecondary,

    startAnalysis,

    pauseAnalysis,

    finishAnalysis,

    togglePlayback,

    changePlaybackRate,

    seekTo,

    stepFrame,

    firstFrame,

    lastFrame,

    captureFrame,

    renderCaptureGallery,

    resizeCanvases,

    clearCanvases,

    applyOverlaySettings,

    getDiagnostics,

    getVideo: () => video,

    getSecondaryVideo: () => secondary,

    getSourceFile: () => camera.sourceFile,

    getSourceType: () => camera.sourceType,

    getEstimatedFPS: () => camera.estimatedFPS,

    isRunning: () => camera.running,

    getQuality: () => camera.activeQuality,

    getQualityPreset: getQuality,

    dispose: () => {

      releaseSource();

      clearSecondaryVideo();

    }

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   ADVANCED CAMERA & VIDEO ENGINE
   VERSION 1.0.0
========================================================= */