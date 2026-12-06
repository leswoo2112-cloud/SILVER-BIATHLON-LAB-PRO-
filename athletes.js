
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 04 : athletes.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   ATHLETE MANAGEMENT ENGINE
========================================================= */

export async function init(context) {

  const {
    state,
    events,
    utils,
    ui,
    navigation,
    database,
    modules,
    athletes
  } = context;

  const {
    $,
    uid,
    localDate,
    formatDate,
    createElement,
    setText,
    setValue
  } = utils;

  const SPORT_NAMES = context.constants.sports;
  const TECHNIQUE_NAMES = context.constants.techniques;

  const LEVEL_NAMES = {
    student: "학생 선수",
    junior: "주니어 선수",
    elite: "엘리트 선수",
    national: "대표 선수",
    amateur: "일반 선수",
    other: "기타"
  };

  const CONFIG = Object.freeze({
    maxPhotoSize: 15 * 1024 * 1024,
    photoWidth: 640,
    photoHeight: 640,
    photoQuality: 0.85,
    maxNameLength: 60,
    maxMemoLength: 5000
  });

  let editingId = "";
  let selectedId = "";
  let photoData = null;
  let photoLoading = false;
  let photoRevision = 0;
  let saving = false;
  let chartFrame = null;


  /* =======================================================
     01. GENERAL UTILITIES
  ======================================================= */

  function getStorage() {
    return modules.get("storage");
  }

  async function storageCall(method, ...args) {

    const storage = getStorage();

    if (!storage) {
      throw new Error("데이터 저장 모듈이 필요합니다.");
    }

    if (typeof storage[method] !== "function") {
      throw new Error(`저장 기능 ${method} 미연결`);
    }

    return storage[method](...args);
  }

  function getAthlete(id) {
    return state.athletes.find(
      athlete => athlete.id === id
    ) || null;
  }

  function cleanText(value, max = 100) {
    return String(value ?? "").trim().slice(0, max);
  }

  function getInput(id) {
    return $(id)?.value ?? "";
  }

  function optionalNumber(value) {

    if (value === "" || value === null) {
      return null;
    }

    const number = Number(value);

    return Number.isFinite(number)
      ? number
      : null;
  }

  function normalize(value) {
    return String(value ?? "")
      .normalize("NFKC")
      .trim()
      .toLowerCase();
  }

  function isFiniteNumber(value) {
    return typeof value === "number" &&
      Number.isFinite(value);
  }

  function formatMetric(value, unit = "", digits = 1) {
    return isFiniteNumber(value)
      ? `${value.toFixed(digits)}${unit}`
      : "--";
  }

  function getAthleteSessions(id) {

    return state.sessions
      .filter(session => session.athleteId === id)
      .sort((a, b) =>
        String(b.date || "").localeCompare(
          String(a.date || "")
        )
      );
  }

  function getAthleteReports(id) {

    const sessionIds = new Set(
      getAthleteSessions(id).map(session => session.id)
    );

    return state.reports.filter(report =>
      report.athleteId === id ||
      sessionIds.has(report.sessionId)
    );
  }

  function getAthleteTraining(id) {

    return state.trainingRecords
      .filter(record => record.athleteId === id)
      .sort((a, b) =>
        String(b.date || "").localeCompare(
          String(a.date || "")
        )
      );
  }

  function getAthleteStats(id) {

    const sessions = getAthleteSessions(id);
    const reports = getAthleteReports(id);
    const training = getAthleteTraining(id);

    return {

      sessionCount: sessions.length,

      reportCount: reports.length,

      trainingCount: training.length,

      frameCount: sessions.reduce(
        (total, session) =>
          total + (session.frames?.length || 0),
        0
      ),

      videoCount: sessions.filter(
        session => Boolean(session.originalVideo)
      ).length,

      lastAnalysis: sessions[0]?.date || null

    };
  }


  /* =======================================================
     02. ATHLETE PROFILE STRUCTURE
  ======================================================= */

  function createAthlete() {

    return {

      id: uid(),

      name: "",
      number: "",

      birth: "",
      team: "",

      sport: "biathlon",
      level: "student",

      career: null,
      coach: "",

      photo: null,

      memo: "",
      goal: "",

      consent: false,

      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()

    };
  }

  function validateAthlete(profile) {

    const errors = [];

    if (!profile.name.trim()) {
      errors.push("선수 이름을 입력하세요.");
    }

    if (profile.name.length > CONFIG.maxNameLength) {
      errors.push("선수 이름이 너무 깁니다.");
    }

    if (!Object.hasOwn(SPORT_NAMES, profile.sport)) {
      errors.push("올바른 종목을 선택하세요.");
    }

    if (!Object.hasOwn(LEVEL_NAMES, profile.level)) {
      errors.push("올바른 선수 구분을 선택하세요.");
    }

    if (profile.birth) {

      const date = new Date(`${profile.birth}T00:00:00`);

      if (
        Number.isNaN(date.getTime()) ||
        profile.birth > localDate()
      ) {
        errors.push("생년월일을 확인하세요.");
      }

    }

    if (
      profile.career !== null &&
      (
        !Number.isFinite(profile.career) ||
        profile.career < 0 ||
        profile.career > 80
      )
    ) {
      errors.push("선수 경력을 확인하세요.");
    }

    if (!profile.consent) {
      errors.push("선수 정보 등록 동의를 확인하세요.");
    }

    const duplicateNumber = profile.number &&
      state.athletes.some(athlete =>
        athlete.id !== profile.id &&
        normalize(athlete.number) ===
          normalize(profile.number)
      );

    if (duplicateNumber) {
      errors.push("이미 사용 중인 선수 관리번호입니다.");
    }

    return errors;
  }


  /* =======================================================
     03. PROFILE PHOTO PROCESSING
  ======================================================= */

  function isSafePhoto(value) {

    return typeof value === "string" &&
      /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i
        .test(value);
  }

  async function compressPhoto(file) {

    if (!(file instanceof Blob)) {
      throw new Error("이미지 파일을 선택하세요.");
    }

    if (!file.type.startsWith("image/")) {
      throw new Error("지원되는 이미지 파일이 아닙니다.");
    }

    if (file.size > CONFIG.maxPhotoSize) {
      throw new Error("사진은 15MB 이하만 등록할 수 있습니다.");
    }

    const url = URL.createObjectURL(file);

    try {

      const image = new Image();

      await new Promise((resolve, reject) => {

        image.onload = resolve;

        image.onerror = () => reject(
          new Error("이미지를 열 수 없습니다.")
        );

        image.src = url;

      });

      const width = image.naturalWidth;
      const height = image.naturalHeight;

      if (!width || !height) {
        throw new Error("유효하지 않은 이미지입니다.");
      }

      const scale = Math.min(
        CONFIG.photoWidth / width,
        CONFIG.photoHeight / height,
        1
      );

      const canvas = document.createElement("canvas");

      canvas.width = Math.max(
        1,
        Math.round(width * scale)
      );

      canvas.height = Math.max(
        1,
        Math.round(height * scale)
      );

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("이미지 처리 기능을 사용할 수 없습니다.");
      }

      ctx.fillStyle = "#ffffff";

      ctx.fillRect(
        0,
        0,
        canvas.width,
        canvas.height
      );

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      ctx.drawImage(
        image,
        0,
        0,
        canvas.width,
        canvas.height
      );

      return canvas.toDataURL(
        "image/jpeg",
        CONFIG.photoQuality
      );

    } finally {

      URL.revokeObjectURL(url);

    }
  }

  function renderPhotoPreview() {

    const preview = $("athletePhotoPreview");
    const placeholder = $("athletePhotoPlaceholder");

    const valid = isSafePhoto(photoData);

    if (preview) {

      preview.hidden = !valid;

      if (valid) {
        preview.src = photoData;
      } else {
        preview.removeAttribute("src");
      }

    }

    if (placeholder) {
      placeholder.hidden = valid;
    }
  }

  async function handlePhotoInput(event) {

    const file = event.target.files?.[0];

    if (!file) return;

    const revision = ++photoRevision;

    photoLoading = true;

    try {

      const compressed = await compressPhoto(file);

      if (revision !== photoRevision) return;

      photoData = compressed;

      renderPhotoPreview();

      ui.toast("프로필 사진을 준비했습니다.", "success");

    } catch (error) {

      if (revision === photoRevision) {
        ui.handleError(error, "사진 등록 실패");
      }

    } finally {

      if (revision === photoRevision) {
        photoLoading = false;
      }

      event.target.value = "";

    }
  }

  function removePhoto() {

    photoRevision++;
    photoLoading = false;
    photoData = null;

    renderPhotoPreview();
  }


  /* =======================================================
     04. ATHLETE REGISTRATION DIALOG
  ======================================================= */

  function openAthleteEditor(id = "") {

    if (saving) return;

    const existing = id ? getAthlete(id) : null;

    if (id && !existing) {

      ui.toast("선수 정보를 찾을 수 없습니다.", "warning");
      return;

    }

    editingId = existing?.id || "";

    const athlete = existing || createAthlete();

    $("athleteForm")?.reset();

    photoRevision++;
    photoLoading = false;

    photoData = isSafePhoto(athlete.photo)
      ? athlete.photo
      : null;

    const values = {

      athleteId: athlete.id,
      athleteName: athlete.name,
      athleteNumber: athlete.number,
      athleteBirth: athlete.birth,
      athleteTeam: athlete.team,
      athleteSport: athlete.sport,
      athleteCareer: athlete.career ?? "",
      athleteCoach: athlete.coach,
      athleteLevel: athlete.level,
      athleteMemo: athlete.memo

    };

    Object.entries(values).forEach(
      ([key, value]) => setValue(key, value)
    );

    const birth = $("athleteBirth");

    if (birth) {
      birth.max = localDate();
    }

    if ($("athleteConsent")) {
      $("athleteConsent").checked =
        Boolean(athlete.consent);
    }

    setText(
      "athleteDialogTitle",
      existing ? "선수 정보 수정" : "신규 선수 등록"
    );

    renderPhotoPreview();

    ui.openDialog("athleteDialog");
  }

  function readAthleteForm() {

    const existing = editingId
      ? getAthlete(editingId)
      : null;

    return {

      ...(existing || createAthlete()),

      id: existing?.id ||
        getInput("athleteId") ||
        uid(),

      name: cleanText(
        getInput("athleteName"),
        60
      ),

      number: cleanText(
        getInput("athleteNumber"),
        50
      ),

      birth: getInput("athleteBirth"),

      team: cleanText(
        getInput("athleteTeam"),
        100
      ),

      sport: getInput("athleteSport"),

      career: optionalNumber(
        getInput("athleteCareer")
      ),

      coach: cleanText(
        getInput("athleteCoach"),
        60
      ),

      level: getInput("athleteLevel"),

      photo: isSafePhoto(photoData)
        ? photoData
        : null,

      memo: cleanText(
        getInput("athleteMemo"),
        CONFIG.maxMemoLength
      ),

      consent: Boolean(
        $("athleteConsent")?.checked
      ),

      updatedAt: new Date().toISOString()

    };
  }


  /* =======================================================
     05. ATHLETE SAVE ENGINE
  ======================================================= */

  async function saveAthlete(event) {

    event?.preventDefault();

    if (saving) return false;

    if (photoLoading) {

      ui.toast(
        "사진 처리 중입니다. 처리가 완료된 후 저장하세요.",
        "warning"
      );

      return false;
    }

    const athlete = readAthleteForm();

    const errors = validateAthlete(athlete);

    if (errors.length) {

      ui.toast(errors[0], "warning");

      return false;
    }

    const duplicate = state.athletes.find(item =>
      item.id !== athlete.id &&
      normalize(item.name) === normalize(athlete.name) &&
      normalize(item.team) === normalize(athlete.team)
    );

    saving = true;

    const button = $("athleteForm")
      ?.querySelector('button[type="submit"]');

    if (button) button.disabled = true;

    try {

      if (duplicate) {

        const approved = await ui.confirmAction(
          "같은 이름과 소속의 선수가 있습니다. 다른 선수로 등록하시겠습니까?",
          "중복 등록 확인"
        );

        if (!approved) return false;
      }

      const isNew = !editingId;

      await storageCall("saveAthlete", athlete);

      await database.refresh();

      selectedId = athlete.id;

      if (!context.session.hasData()) {
        athletes.select(athlete.id);
      }

      ui.closeDialog("athleteDialog");

      renderAthleteList();
      renderAthleteDetail(athlete.id);

      events.emit(
        isNew ? "athlete:created" : "athlete:updated",
        athlete
      );

      ui.toast(
        isNew
          ? "신규 선수를 등록했습니다."
          : "선수 정보를 수정했습니다.",
        "success"
      );

      return true;

    } catch (error) {

      ui.handleError(error, "선수 정보 저장 실패");

      return false;

    } finally {

      saving = false;

      if (button) button.disabled = false;

    }
  }


  /* =======================================================
     06. ATHLETE DELETION
  ======================================================= */

  async function deleteAthlete(id) {

    const athlete = getAthlete(id);

    if (!athlete || saving) return false;

    const stats = getAthleteStats(id);

    if (
      stats.sessionCount ||
      stats.reportCount ||
      stats.trainingCount
    ) {

      ui.toast(
        "연결된 분석 또는 훈련 기록이 있습니다. 필요한 데이터를 백업하고 관련 기록을 먼저 정리하세요.",
        "warning",
        6000
      );

      return false;
    }

    if (
      context.session.get().athleteId === id &&
      context.session.hasData()
    ) {

      ui.toast(
        "현재 분석 세션에 연결된 선수는 삭제할 수 없습니다.",
        "warning"
      );

      return false;
    }

    saving = true;

    try {

      const approved = await ui.confirmAction(
        `"${athlete.name}" 선수 정보를 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`,
        "선수 삭제"
      );

      if (!approved) return false;

      await storageCall("deleteAthlete", id);

      if (state.activeAthleteId === id) {
        athletes.select("");
      }

      if (selectedId === id) {
        selectedId = "";
      }

      await database.refresh();

      renderAthleteList();

      if ($("athleteDetailPanel")) {
        $("athleteDetailPanel").hidden = !selectedId;
      }

      events.emit("athlete:deleted", { id });

      ui.toast("선수 정보를 삭제했습니다.", "success");

      return true;

    } catch (error) {

      ui.handleError(error, "선수 삭제 실패");

      return false;

    } finally {

      saving = false;

    }
  }


  /* =======================================================
     07. ATHLETE SEARCH & FILTER
  ======================================================= */

  function getFilteredAthletes() {

    const query = normalize(
      getInput("athleteSearch")
    );

    const sport = getInput("athleteSportFilter");

    return [...state.athletes]

      .filter(athlete => {

        const searchable = normalize([

          athlete.name,
          athlete.number,
          athlete.team,
          athlete.coach,
          SPORT_NAMES[athlete.sport],
          LEVEL_NAMES[athlete.level]

        ].join(" "));

        return (

          (!query || searchable.includes(query)) &&

          (!sport || athlete.sport === sport)

        );

      })

      .sort((a, b) =>
        String(a.name).localeCompare(
          String(b.name),
          "ko"
        )
      );
  }


  /* =======================================================
     08. PROFILE UI COMPONENTS
  ======================================================= */

  function makeButton(text, className, callback) {

    const button = createElement(
      "button",
      `btn ${className}`,
      text
    );

    button.type = "button";

    button.addEventListener("click", callback);

    return button;
  }

  function makeAvatar(athlete) {

    const avatar = createElement(
      "div",
      "athlete-avatar"
    );

    if (isSafePhoto(athlete.photo)) {

      const image = document.createElement("img");

      image.src = athlete.photo;
      image.alt = `${athlete.name} 프로필`;
      image.loading = "lazy";

      image.addEventListener("error", () => {

        avatar.replaceChildren(
          document.createTextNode(
            athlete.name?.slice(0, 1) || "S"
          )
        );

      }, { once: true });

      avatar.append(image);

    } else {

      avatar.textContent =
        athlete.name?.slice(0, 1) || "S";

    }

    return avatar;
  }

  function makeMetric(label, value, unit = "") {

    const card = createElement(
      "article",
      "metric-card"
    );

    card.append(

      createElement("span", "", label),

      createElement(
        "strong",
        "",
        `${value}${unit}`
      )

    );

    return card;
  }

  function makeInfoList(items) {

    const list = createElement("dl", "info-list");

    items.forEach(([label, value]) => {

      list.append(

        createElement("dt", "", label),

        createElement("dd", "", value ?? "--")

      );

    });

    return list;
  }

  function selectForAnalysis(athlete) {

    const current = context.session.get();

    if (
      context.session.hasData() &&
      current.athleteId !== athlete.id
    ) {

      ui.toast(
        "현재 분석을 저장하거나 새 세션을 시작한 후 다른 선수를 분석하세요.",
        "warning"
      );

      return false;
    }

    if (!athletes.select(athlete.id)) {
      return false;
    }

    navigation.goToPage("camera");

    ui.toast(
      `${athlete.name} 선수를 분석 대상으로 선택했습니다.`,
      "success"
    );

    return true;
  }


  /* =======================================================
     09. ATHLETE CARD RENDERING
  ======================================================= */

  function createAthleteCard(athlete) {

    const stats = getAthleteStats(athlete.id);

    const card = createElement(
      "article",
      "athlete-card"
    );

    card.dataset.athleteId = athlete.id;

    if (selectedId === athlete.id) {
      card.classList.add("selected");
    }

    const header = createElement(
      "div",
      "athlete-card-header"
    );

    const info = createElement("div");

    info.append(

      createElement("h3", "", athlete.name),

      createElement(
        "p",
        "",
        athlete.team || "소속 미등록"
      ),

      createElement(
        "p",
        "",
        SPORT_NAMES[athlete.sport] || "기타"
      )

    );

    header.append(
      makeAvatar(athlete),
      info
    );

    const details = makeInfoList([

      [
        "선수 구분",
        LEVEL_NAMES[athlete.level] || "미등록"
      ],

      [
        "선수 경력",
        athlete.career === null ||
        athlete.career === undefined
          ? "--"
          : `${athlete.career}년`
      ],

      ["분석 기록", `${stats.sessionCount}회`],

      ["저장 영상", `${stats.videoCount}개`],

      ["최근 분석", formatDate(stats.lastAnalysis)]

    ]);

    const actions = createElement(
      "div",
      "athlete-card-actions"
    );

    actions.append(

      makeButton(
        "프로필",
        "btn-secondary",
        () => {

          selectedId = athlete.id;

          renderAthleteList();
          renderAthleteDetail(athlete.id);

          $("athleteDetailPanel")?.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });

        }
      ),

      makeButton(
        "분석 시작",
        "btn-primary",
        () => selectForAnalysis(athlete)
      ),

      makeButton(
        "수정",
        "btn-ghost",
        () => openAthleteEditor(athlete.id)
      ),

      makeButton(
        "삭제",
        "btn-danger",
        () => deleteAthlete(athlete.id)
      )

    );

    card.append(header, details, actions);

    return card;
  }

  function renderAthleteList() {

    const container = $("athleteList");

    if (!container) return;

    const list = getFilteredAthletes();

    container.replaceChildren();

    if (!list.length) {

      container.append(
        createElement(
          "div",
          "empty-state",
          state.athletes.length
            ? "검색 조건에 맞는 선수가 없습니다."
            : "등록된 선수가 없습니다. 신규 선수를 등록하세요."
        )
      );

      return;
    }

    const fragment = document.createDocumentFragment();

    list.forEach(athlete => {

      fragment.append(
        createAthleteCard(athlete)
      );

    });

    container.append(fragment);
  }


  /* =======================================================
     10. ATHLETE PERSONAL DASHBOARD
  ======================================================= */

  function renderAthleteDetail(id) {

    const athlete = getAthlete(id);

    const panel = $("athleteDetailPanel");
    const profile = $("athleteProfile");

    if (!panel || !profile) return;

    if (!athlete) {

      panel.hidden = true;
      profile.replaceChildren();

      return;
    }

    selectedId = id;

    panel.hidden = false;

    profile.replaceChildren();

    const header = createElement(
      "div",
      "athlete-profile"
    );

    const info = createElement("div");

    info.append(

      createElement("h2", "", athlete.name),

      createElement(
        "p",
        "",
        [
          athlete.team || "소속 미등록",
          SPORT_NAMES[athlete.sport] || "기타",
          LEVEL_NAMES[athlete.level] || "미등록"
        ].join(" · ")
      )

    );

    header.append(
      makeAvatar(athlete),
      info
    );

    const stats = getAthleteStats(id);

    const metrics = createElement(
      "div",
      "metric-grid"
    );

    metrics.append(

      makeMetric(
        "누적 분석",
        stats.sessionCount,
        "회"
      ),

      makeMetric(
        "저장 영상",
        stats.videoCount,
        "개"
      ),

      makeMetric(
        "전문 리포트",
        stats.reportCount,
        "개"
      ),

      makeMetric(
        "훈련 기록",
        stats.trainingCount,
        "회"
      )

    );

    const personal = makeInfoList([

      ["선수 관리번호", athlete.number || "--"],

      ["소속", athlete.team || "--"],

      ["담당 지도자", athlete.coach || "--"],

      ["등록일", formatDate(athlete.createdAt)],

      ["최근 분석", formatDate(stats.lastAnalysis)],

      [
        "누적 분석 프레임",
        stats.frameCount.toLocaleString("ko-KR")
      ],

      ["선수 메모", athlete.memo || "미등록"],

      ["개인 목표", athlete.goal || "미등록"]

    ]);

    const actions = createElement("div", "toolbar");

    actions.append(

      makeButton(
        "영상 분석",
        "btn-primary",
        () => selectForAnalysis(athlete)
      ),

      makeButton(
        "성장 관리",
        "btn-secondary",
        () => {

          setValue("progressAthlete", id);

          loadGoal();

          navigation.goToPage("progress");

          events.emit("progress:requested", {
            athleteId: id
          });

        }
      ),

      makeButton(
        "훈련 기록",
        "btn-secondary",
        () => {

          setValue("trainingAthlete", id);

          navigation.goToPage("training");

        }
      ),

      makeButton(
        "전문 리포트",
        "btn-secondary",
        () => {

          setValue("reportAthlete", id);

          navigation.goToPage("report");

          events.emit("report:athlete-selected", {
            athleteId: id
          });

        }
      ),

      makeButton(
        "프로필 수정",
        "btn-ghost",
        () => openAthleteEditor(id)
      )

    );

    profile.append(
      header,
      metrics,
      personal,
      actions
    );

    renderAthleteHistory(id);
    scheduleCharts();
  }


  /* =======================================================
     11. PERSONAL ANALYSIS HISTORY
  ======================================================= */

  function renderAthleteHistory(id) {

    const container = $("athleteSessionList");

    if (!container) return;

    const sessions = getAthleteSessions(id);

    container.replaceChildren();

    container.append(
      createElement("h3", "", "선수별 분석 이력")
    );

    if (!sessions.length) {

      container.append(
        createElement(
          "div",
          "empty-state",
          "저장된 분석 이력이 없습니다."
        )
      );

      return;
    }

    sessions.slice(0, 20).forEach(session => {

      const item = createElement(
        "div",
        "session-item"
      );

      const description = createElement("div");

      description.append(

        createElement(
          "strong",
          "",
          session.title || "제목 없는 분석"
        ),

        createElement(
          "p",
          "muted",
          [
            formatDate(session.date),
            TECHNIQUE_NAMES[session.technique] || "기타",
            `${session.frames?.length || 0} 프레임`,
            formatMetric(session.duration, "초")
          ].join(" · ")
        )

      );

      const actions = createElement("div", "toolbar");

      actions.append(

        makeButton(
          "분석 열기",
          "btn-secondary",
          () => context.session.load(session.id)
        ),

        makeButton(
          "리포트",
          "btn-ghost",
          () => {

            navigation.goToPage("report");

            setValue("reportAthlete", id);
            setValue("reportSession", session.id);

            events.emit("report:requested", {
              sessionId: session.id
            });

          }
        )

      );

      item.append(description, actions);

      container.append(item);

    });

    container.append(

      makeButton(
        "전체 분석 이력 보기",
        "btn-secondary",
        () => {

          setValue("recordAthleteFilter", id);

          navigation.goToPage("records");

        }
      )

    );
  }


  /* =======================================================
     12. MEASUREMENT STATISTICS

     지원되는 프레임 구조:
     {
       time: number,
       valid: boolean,
       angles: {
         leftKnee: number | null,
         rightKnee: number | null
       }
     }
  ======================================================= */

  function getValidFrames(session) {

    return (session.frames || []).filter(
      frame => frame?.valid === true
    );
  }

  function getROM(values) {

    const valid = values.filter(isFiniteNumber);

    if (valid.length < 2) return null;

    let min = Infinity;
    let max = -Infinity;

    valid.forEach(value => {

      min = Math.min(min, value);
      max = Math.max(max, value);

    });

    return max - min;
  }

  function getKneeROM(session) {

    const frames = getValidFrames(session);

    const left = getROM(
      frames.map(frame => frame.angles?.leftKnee)
    );

    const right = getROM(
      frames.map(frame => frame.angles?.rightKnee)
    );

    return {

      left,
      right,

      difference:
        isFiniteNumber(left) &&
        isFiniteNumber(right)
          ? Math.abs(left - right)
          : null

    };
  }

  function getComparableSessions(id) {

    const sessions = getAthleteSessions(id);

    const latest = sessions.find(
      session => getValidFrames(session).length >= 2
    );

    if (!latest) return [];

    /*
      서로 다른 주법과 촬영 방향을 무분별하게
      비교하지 않는다.

      가장 최근 유효 기록과 같은 주법 및
      촬영 방향의 기록만 비교한다.
    */

    return sessions

      .filter(session =>

        session.technique === latest.technique &&

        session.view === latest.view &&

        getValidFrames(session).length >= 2

      )

      .slice(0, 15)
      .reverse();
  }


  /* =======================================================
     13. NATIVE CANVAS CHART ENGINE

     별도 그래프 라이브러리 없이 작동하는
     선수 프로필 전용 기본 그래프 엔진.
  ======================================================= */

  function prepareCanvas(id, height = 260) {

    const canvas = $(id);

    if (!canvas) return null;

    const width = canvas.parentElement?.clientWidth || 0;

    if (width < 40) return null;

    const pixelRatio = Math.min(
      window.devicePixelRatio || 1,
      2
    );

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");

    if (!ctx) return null;

    ctx.setTransform(
      pixelRatio,
      0,
      0,
      pixelRatio,
      0,
      0
    );

    ctx.clearRect(0, 0, width, height);

    const style = getComputedStyle(canvas);

    return {

      canvas,
      ctx,
      width,
      height,

      colors: {

        text:
          style.getPropertyValue("--text").trim() ||
          "#edf5ff",

        muted:
          style.getPropertyValue("--muted").trim() ||
          "#8296ae",

        grid:
          style.getPropertyValue("--border").trim() ||
          "rgba(148,163,184,0.2)",

        primary:
          style.getPropertyValue("--primary").trim() ||
          "#38bdf8",

        secondary: "#34d399"

      }

    };
  }

  function drawEmptyChart(chart, title) {

    const { ctx, width, height, colors } = chart;

    ctx.fillStyle = colors.text;

    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "left";

    ctx.fillText(title, 12, 20);

    ctx.fillStyle = colors.muted;
    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";

    ctx.fillText(
      "비교 가능한 측정 데이터가 없습니다.",
      width / 2,
      height / 2
    );
  }

  function drawLineChart(
    id,
    labels,
    datasets,
    title,
    unit = "°",
    subtitle = ""
  ) {

    const chart = prepareCanvas(id);

    if (!chart) return;

    const {
      ctx,
      width,
      height,
      colors
    } = chart;

    const values = datasets
      .flatMap(dataset => dataset.values)
      .filter(isFiniteNumber);

    if (!values.length || !labels.length) {

      drawEmptyChart(chart, title);

      return;
    }

    const padding = {
      left: 44,
      right: 20,
      top: 64,
      bottom: 42
    };

    const plotWidth =
      width - padding.left - padding.right;

    const plotHeight =
      height - padding.top - padding.bottom;

    const max = Math.max(
      10,
      Math.ceil(Math.max(...values) / 10) * 10
    );

    const x = index =>

      labels.length === 1
        ? padding.left + plotWidth / 2
        : padding.left +
          index / (labels.length - 1) * plotWidth;

    const y = value =>

      padding.top +
      plotHeight -
      (value / max) * plotHeight;

    /* 제목 */

    ctx.fillStyle = colors.text;
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "left";

    ctx.fillText(title, 10, 17);

    /* 비교 조건 */

    ctx.fillStyle = colors.muted;
    ctx.font = "10px sans-serif";

    ctx.fillText(
      subtitle.slice(0, 45),
      10,
      33
    );

    /* Y축 및 격자 */

    ctx.lineWidth = 1;
    ctx.font = "10px sans-serif";

    for (let i = 0; i <= 4; i++) {

      const value = max / 4 * i;
      const position = y(value);

      ctx.strokeStyle = colors.grid;

      ctx.beginPath();
      ctx.moveTo(padding.left, position);
      ctx.lineTo(width - padding.right, position);
      ctx.stroke();

      ctx.textAlign = "right";
      ctx.fillStyle = colors.muted;

      ctx.fillText(
        `${value.toFixed(0)}${unit}`,
        padding.left - 7,
        position + 3
      );

    }

    /* X축 */

    const labelStep = Math.max(
      1,
      Math.ceil(labels.length / Math.max(
        2,
        Math.floor(plotWidth / 55)
      ))
    );

    labels.forEach((label, index) => {

      if (
        index % labelStep !== 0 &&
        index !== labels.length - 1
      ) return;

      ctx.textAlign = "center";
      ctx.fillStyle = colors.muted;

      ctx.fillText(
        label,
        x(index),
        height - 18
      );

    });

    /* 데이터 선 */

    datasets.forEach((dataset, datasetIndex) => {

      const color =
        dataset.color ||
        (
          datasetIndex === 0
            ? colors.primary
            : colors.secondary
        );

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";

      ctx.beginPath();

      let started = false;

      dataset.values.forEach((value, index) => {

        if (!isFiniteNumber(value)) {

          started = false;
          return;

        }

        if (!started) {

          ctx.moveTo(x(index), y(value));
          started = true;

        } else {

          ctx.lineTo(x(index), y(value));

        }

      });

      ctx.stroke();

      /* 실제 유효 측정값만 점으로 표시 */

      dataset.values.forEach((value, index) => {

        if (!isFiniteNumber(value)) return;

        ctx.beginPath();

        ctx.arc(
          x(index),
          y(value),
          3.5,
          0,
          Math.PI * 2
        );

        ctx.fill();

      });

      /* 범례 */

      const legendX = 12 + datasetIndex * 105;

      ctx.fillRect(legendX, 44, 9, 9);

      ctx.fillStyle = colors.muted;
      ctx.textAlign = "left";
      ctx.font = "10px sans-serif";

      ctx.fillText(
        dataset.label,
        legendX + 14,
        52
      );

    });
  }


  /* =======================================================
     14. ATHLETE PROGRESS CHARTS
  ======================================================= */

  function renderAthleteCharts(id = selectedId) {

    if (!id || state.currentPage !== "athletes") {
      return;
    }

    const sessions = getComparableSessions(id);

    const latest = sessions[sessions.length - 1];

    const subtitle = latest

      ? `${TECHNIQUE_NAMES[latest.technique] || "기타"} · 동일 촬영 방향`

      : "";

    const labels = sessions.map(session =>
      String(session.date || "").slice(5).replace("-", "/")
    );

    const rom = sessions.map(getKneeROM);

    drawLineChart(

      "athleteProgressChart",

      labels,

      [
        {
          label: "왼쪽 무릎",
          values: rom.map(item => item.left)
        },
        {
          label: "오른쪽 무릎",
          values: rom.map(item => item.right)
        }
      ],

      "무릎 관절 가동범위 변화",

      "°",

      subtitle

    );

    drawLineChart(

      "athleteSymmetryChart",

      labels,

      [
        {
          label: "좌우 차이",
          values: rom.map(item => item.difference)
        }
      ],

      "좌우 무릎 가동범위 차이",

      "°",

      subtitle

    );

  }

  function scheduleCharts() {

    if (chartFrame !== null) {
      cancelAnimationFrame(chartFrame);
    }

    chartFrame = requestAnimationFrame(() => {

      chartFrame = null;

      renderAthleteCharts();

    });
  }


  /* =======================================================
     15. PERSONAL GOAL MANAGEMENT
  ======================================================= */

  function loadGoal() {

    const id = getInput("progressAthlete");
    const athlete = getAthlete(id);

    const field = $("athleteGoal");
    const button = $("saveAthleteGoalBtn");

    if (field) {

      field.value = athlete?.goal || "";
      field.disabled = !athlete;

    }

    if (button) {
      button.disabled = !athlete || saving;
    }
  }

  async function saveGoal() {

    const id = getInput("progressAthlete");

    const athlete = getAthlete(id);

    if (!athlete) {

      ui.toast("먼저 선수를 선택하세요.", "warning");
      return false;

    }

    if (saving) return false;

    const goal = cleanText(
      getInput("athleteGoal"),
      CONFIG.maxMemoLength
    );

    saving = true;

    const button = $("saveAthleteGoalBtn");

    if (button) button.disabled = true;

    try {

      await storageCall(
        "saveAthlete",
        {
          ...athlete,
          goal,
          updatedAt: new Date().toISOString()
        }
      );

      await database.refresh();

      events.emit("athlete:goal-updated", {
        athleteId: id,
        goal
      });

      ui.toast("선수 개인 목표를 저장했습니다.", "success");

      return true;

    } catch (error) {

      ui.handleError(error, "목표 저장 실패");

      return false;

    } finally {

      saving = false;

      loadGoal();

    }
  }


  /* =======================================================
     16. ATHLETE DATA SUMMARY
  ======================================================= */

  function getAthleteSummary(id) {

    const athlete = getAthlete(id);

    if (!athlete) return null;

    return {

      athlete,

      stats: getAthleteStats(id),

      sessions: getAthleteSessions(id),

      reports: getAthleteReports(id),

      training: getAthleteTraining(id),

      comparableSessions: getComparableSessions(id)

    };
  }


  /* =======================================================
     17. EVENT LISTENERS
  ======================================================= */

  function bindEvents() {

    $("addAthleteBtn")?.addEventListener(
      "click",
      () => openAthleteEditor()
    );

    $("athleteForm")?.addEventListener(
      "submit",
      saveAthlete
    );

    $("athletePhotoInput")?.addEventListener(
      "change",
      handlePhotoInput
    );

    $("removeAthletePhotoBtn")?.addEventListener(
      "click",
      removePhoto
    );

    $("athleteDialog")?.addEventListener(
      "close",
      () => {

        photoRevision++;
        photoLoading = false;

      }
    );

    $("athleteSearch")?.addEventListener(
      "input",
      renderAthleteList
    );

    $("athleteSportFilter")?.addEventListener(
      "change",
      renderAthleteList
    );

    $("progressAthlete")?.addEventListener(
      "change",
      loadGoal
    );

    $("saveAthleteGoalBtn")?.addEventListener(
      "click",
      saveGoal
    );

    events.on("database:updated", () => {

      if (selectedId && !getAthlete(selectedId)) {
        selectedId = "";
      }

      renderAthleteList();

      if (selectedId) {
        renderAthleteDetail(selectedId);
      } else if ($("athleteDetailPanel")) {
        $("athleteDetailPanel").hidden = true;
      }

    });

    events.on("athlete:selected", detail => {

      if (detail?.id) {
        selectedId = detail.id;
      }

      if (state.currentPage === "athletes") {

        renderAthleteList();

        if (selectedId) {
          renderAthleteDetail(selectedId);
        }

      }

    });

    events.on("page:changed", detail => {

      if (detail?.page === "athletes") {

        renderAthleteList();

        if (selectedId) {
          renderAthleteDetail(selectedId);
        }

      }

      if (detail?.page === "progress") {
        loadGoal();
      }

    });

    events.on("layout:resize", scheduleCharts);

    events.on("settings:changed", scheduleCharts);

    events.on("app:ready", () => {

      renderAthleteList();
      loadGoal();

    });

  }


  /* =======================================================
     18. MODULE INITIALIZATION
  ======================================================= */

  bindEvents();

  renderAthleteList();

  console.info(
    "[SBL PRO] ATHLETE MANAGEMENT ENGINE READY"
  );


  /* =======================================================
     19. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    openEditor: openAthleteEditor,

    getAthlete,

    getStats: getAthleteStats,

    getSummary: getAthleteSummary,

    getSessions: getAthleteSessions,

    getReports: getAthleteReports,

    getTraining: getAthleteTraining,

    getComparableSessions,

    getKneeROM,

    select: athletes.select,

    deleteAthlete,

    renderList: renderAthleteList,

    renderDetail: renderAthleteDetail,

    renderCharts: renderAthleteCharts,

    loadGoal,

    saveGoal

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO
   ATHLETE MANAGEMENT ENGINE
   VERSION 1.0.0
========================================================= */