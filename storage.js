
/* =========================================================
   SILVER BIATHLON LAB PRO
   PROFESSIONAL SPORTS SCIENCE SYSTEM

   FILE 12 : storage.js
   VERSION : 1.0.0
   DEVELOPER : SILVER STAR

   INDEXEDDB DATABASE
   BACKUP & AUTO-RECOVERY ENGINE
========================================================= */

const DB_NAME = "silver-biathlon-lab-pro";

const DB_VERSION = 1;

const BACKUP_VERSION = 1;

const STORES = Object.freeze({

  athletes: "athletes",

  sessions: "sessions",

  reports: "reports",

  training: "trainingRecords",

  drafts: "drafts",

  metadata: "metadata"

});

const ALL_STORES = Object.values(STORES);

const DRAFT_ID = "current-session";

const CONFIG = Object.freeze({

  maxBackupBytes: 150 * 1024 * 1024,

  maxVideoBackupBytes: 80 * 1024 * 1024,

  maxRecords: 50000,

  maxFramesPerSession: 200000

});


/* =========================================================
   01. GENERAL UTILITIES
========================================================= */

function finite(value) {

  return typeof value === "number" &&
    Number.isFinite(value);

}

function validId(value) {

  return typeof value === "string" &&

    value.trim().length > 0 &&

    value.length <= 200;

}

function requireRecord(record) {

  if (

    !record ||

    typeof record !== "object" ||

    Array.isArray(record) ||

    !validId(record.id)

  ) {

    throw new Error("유효하지 않은 저장 데이터입니다.");

  }

  return record;

}

function clone(value) {

  if (typeof structuredClone === "function") {

    return structuredClone(value);

  }

  /*
    IndexedDB에서도 객체를 구조화 복제한다.
    구형 브라우저에서는 필요한 속성을 복제한다.
  */

  if (value instanceof Blob) return value;

  if (value instanceof Date) {
    return new Date(value.getTime());
  }

  if (Array.isArray(value)) {

    return value.map(clone);

  }

  if (value && typeof value === "object") {

    return Object.fromEntries(

      Object.entries(value).map(

        ([key, item]) => [key, clone(item)]

      )

    );

  }

  return value;

}

function nowISO() {

  return new Date().toISOString();

}

function formatBytes(bytes) {

  if (!finite(bytes) || bytes < 0) return "--";

  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];

  const index = Math.min(

    units.length - 1,

    Math.floor(Math.log(bytes) / Math.log(1024))

  );

  return `${(bytes / 1024 ** index).toFixed(
    index === 0 ? 0 : 2
  )} ${units[index]}`;

}

function requestPromise(request) {

  return new Promise((resolve, reject) => {

    request.onsuccess = () => {

      resolve(request.result);

    };

    request.onerror = () => {

      reject(

        request.error ||

        new Error("데이터베이스 요청 실패")

      );

    };

  });

}

function transactionPromise(transaction) {

  return new Promise((resolve, reject) => {

    transaction.oncomplete = () => resolve();

    transaction.onabort = () => reject(

      transaction.error ||

      new Error("저장 작업이 취소되었습니다.")

    );

    transaction.onerror = () => reject(

      transaction.error ||

      new Error("데이터베이스 처리 오류")

    );

  });

}


/* =========================================================
   02. DATABASE CONNECTION
========================================================= */

export function openDatabase() {

  return new Promise((resolve, reject) => {

    if (!globalThis.indexedDB) {

      reject(

        new Error(

          "이 브라우저에서는 IndexedDB를 사용할 수 없습니다."

        )

      );

      return;

    }

    const request = indexedDB.open(

      DB_NAME,

      DB_VERSION

    );

    request.onupgradeneeded = event => {

      const db = event.target.result;

      ALL_STORES.forEach(name => {

        if (db.objectStoreNames.contains(name)) {

          return;

        }

        const store = db.createObjectStore(

          name,

          {

            keyPath: "id"

          }

        );

        if (

          [

            STORES.sessions,

            STORES.reports,

            STORES.training

          ].includes(name)

        ) {

          store.createIndex(

            "athleteId",

            "athleteId",

            { unique: false }

          );

          store.createIndex(

            "date",

            "date",

            { unique: false }

          );

        }

        if (

          [

            STORES.reports,

            STORES.training

          ].includes(name)

        ) {

          store.createIndex(

            "sessionId",

            "sessionId",

            { unique: false }

          );

        }

      });

    };

    request.onsuccess = () => {

      const db = request.result;

      db.onversionchange = () => {

        db.close();

      };

      resolve(db);

    };

    request.onerror = () => {

      reject(

        request.error ||

        new Error("데이터베이스 연결 실패")

      );

    };

    request.onblocked = () => {

      reject(

        new Error(

          "다른 탭에서 프로그램을 사용 중입니다. 해당 탭을 닫은 뒤 다시 실행하세요."

        )

      );

    };

  });

}


/* =========================================================
   03. BACKUP SECURITY
========================================================= */

function safeJSONParse(text) {

  return JSON.parse(text, (key, value) => {

    if (

      key === "__proto__" ||

      key === "prototype" ||

      key === "constructor"

    ) {

      throw new Error(

        "백업 파일에 지원하지 않는 속성이 포함되어 있습니다."

      );

    }

    return value;

  });

}

function validateSession(record) {

  requireRecord(record);

  if (

    !Array.isArray(record.frames) ||

    record.frames.length >

      CONFIG.maxFramesPerSession

  ) {

    throw new Error(

      "분석 프레임 데이터가 올바르지 않습니다."

    );

  }

  record.frames.forEach(frame => {

    if (

      !frame ||

      !finite(frame.time) ||

      frame.time < 0 ||

      typeof frame.valid !== "boolean"

    ) {

      throw new Error(

        "유효하지 않은 분석 프레임이 있습니다."

      );

    }

  });

  return record;

}

function validateBackup(backup) {

  if (

    !backup ||

    backup.application !== DB_NAME ||

    backup.version !== BACKUP_VERSION ||

    !backup.data

  ) {

    throw new Error(

      "SBL PRO에서 생성한 지원 가능한 백업 파일이 아닙니다."

    );

  }

  const names = [

    STORES.athletes,

    STORES.sessions,

    STORES.reports,

    STORES.training

  ];

  names.forEach(name => {

    const records = backup.data[name];

    if (

      !Array.isArray(records) ||

      records.length > CONFIG.maxRecords

    ) {

      throw new Error(

        `${name} 백업 데이터가 올바르지 않습니다.`

      );

    }

    const ids = new Set();

    records.forEach(record => {

      requireRecord(record);

      if (ids.has(record.id)) {

        throw new Error("중복된 데이터 ID가 있습니다.");

      }

      ids.add(record.id);

    });

  });

  backup.data.sessions.forEach(validateSession);

  const athleteIds = new Set(

    backup.data.athletes.map(item => item.id)

  );

  const sessionIds = new Set(

    backup.data.sessions.map(item => item.id)

  );

  backup.data.sessions.forEach(record => {

    if (

      record.athleteId &&

      !athleteIds.has(record.athleteId)

    ) {

      throw new Error("선수 연결 정보가 누락되었습니다.");

    }

  });

  backup.data.trainingRecords.forEach(record => {

    if (

      !athleteIds.has(record.athleteId)

    ) {

      throw new Error("훈련 기록의 선수 정보가 누락되었습니다.");

    }

    if (

      record.sessionId &&

      !sessionIds.has(record.sessionId)

    ) {

      throw new Error("훈련 기록의 분석 연결 정보가 누락되었습니다.");

    }

  });

  backup.data.reports.forEach(record => {

    if (!record.profile || !record.analytics) {

      throw new Error("리포트 데이터 형식이 올바르지 않습니다.");

    }

    if (

      record.athleteId &&

      !athleteIds.has(record.athleteId)

    ) {

      throw new Error("리포트의 선수 연결 정보가 누락되었습니다.");

    }

  });

  if (backup.data.draft) {

    validateSession(backup.data.draft);

    if (

      backup.data.draft.athleteId &&

      !athleteIds.has(backup.data.draft.athleteId)

    ) {

      throw new Error("복구 세션의 선수 정보가 누락되었습니다.");

    }

  }

  return backup;

}


/* =========================================================
   04. VIDEO SERIALIZATION
========================================================= */

function blobToDataURL(blob) {

  return new Promise((resolve, reject) => {

    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);

    reader.onerror = () => reject(

      reader.error ||

      new Error("영상 백업 처리 실패")

    );

    reader.readAsDataURL(blob);

  });

}

function dataURLToBlob(value, type = "") {

  if (typeof value !== "string") {

    throw new Error("유효하지 않은 영상 백업 데이터입니다.");

  }

  const match = value.match(

    /^data:([^;,]*);base64,([A-Za-z0-9+/=]+)$/

  );

  if (!match) {

    throw new Error("영상 백업 인코딩 형식이 올바르지 않습니다.");

  }

  const mime = type || match[1] ||

    "application/octet-stream";

  if (

    !mime.startsWith("video/") &&

    mime !== "application/octet-stream"

  ) {

    throw new Error("지원하지 않는 영상 파일 형식입니다.");

  }

  const binary = atob(match[2]);

  if (binary.length > CONFIG.maxVideoBackupBytes) {

    throw new Error("복원할 영상의 크기가 너무 큽니다.");

  }

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {

    bytes[i] = binary.charCodeAt(i);

  }

  return new Blob([bytes], { type: mime });

}

async function serializeSession(record, includeVideo) {

  const result = clone(record);

  const video = record.originalVideo;

  delete result.originalVideo;

  delete result.backupVideo;

  if (includeVideo && video instanceof Blob) {

    if (video.size > CONFIG.maxVideoBackupBytes) {

      throw new Error(

        "영상이 포함된 JSON 백업의 크기 제한을 초과했습니다. 영상 제외 백업을 사용하세요."

      );

    }

    result.backupVideo = {

      data: await blobToDataURL(video),

      type: video.type,

      name: video.name || "original-video",

      size: video.size

    };

  }

  return result;

}

function deserializeSession(record) {

  const result = clone(record);

  delete result.originalVideo;

  if (result.backupVideo) {

    const blob = dataURLToBlob(

      result.backupVideo.data,

      result.backupVideo.type

    );

    if (

      finite(result.backupVideo.size) &&

      blob.size !== result.backupVideo.size

    ) {

      throw new Error("영상 백업 크기가 일치하지 않습니다.");

    }

    result.originalVideo = blob;

    delete result.backupVideo;

  } else {

    result.originalVideo = null;

  }

  return result;

}


/* =========================================================
   05. PRIVATE NOTE MANAGEMENT
========================================================= */

function removePrivateNotes(value) {

  if (Array.isArray(value)) {

    return value.map(removePrivateNotes);

  }

  if (value instanceof Blob) return value;

  if (value && typeof value === "object") {

    const excluded = new Set([

      "memo",

      "coachMemo",

      "athleteMemo",

      "postureMemo",

      "privateMemo",

      "additionalCoachFeedback",

      "additionalAthleteFeedback",

      "goal",

      "notes"

    ]);

    const result = {};

    Object.entries(value).forEach(([key, item]) => {

      if (

        excluded.has(key) ||

        /memo|feedback|notes/i.test(key)

      ) {

        result[key] = "";

      } else {

        result[key] = removePrivateNotes(item);

      }

    });

    if (result.options?.includeMemos) {

      result.options.includeMemos = false;

    }

    return result;

  }

  return value;

}


/* =========================================================
   06. MODULE INITIALIZATION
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

    setText,

    localDate,

    downloadFile

  } = utils;

  let db = null;

  let opening = null;

  let maintenance = false;

  let operationQueue = Promise.resolve();

  let lastAutosaveTime = null;

  let lastBackupTime = null;

  let lastStorageError = null;


  /* =======================================================
     07. CONNECTION MANAGEMENT
  ======================================================= */

  async function connect() {

    if (db) return db;

    if (opening) return opening;

    opening = openDatabase();

    try {

      db = await opening;

      db.onversionchange = () => {

        db.close();

        db = null;

        ui.toast(

          "데이터베이스 버전이 변경되었습니다. 페이지를 다시 실행하세요.",

          "warning"

        );

      };

      return db;

    } finally {

      opening = null;

    }

  }

  function queueOperation(operation) {

    const result = operationQueue.then(operation);

    operationQueue = result.catch(() => {});

    return result;

  }

  async function transaction(

    names,

    mode,

    handler

  ) {

    const connection = await connect();

    const tx = connection.transaction(names, mode);

    const completed = transactionPromise(tx);

    /*
      트랜잭션 완료 전에 저장 성공으로
      판단하지 않는다.
    */

    try {

      const result = await handler(tx);

      await completed;

      lastStorageError = null;

      return result;

    } catch (error) {

      try {

        tx.abort();

      } catch {

        // 이미 종료된 트랜잭션

      }

      await completed.catch(() => {});

      lastStorageError =

        error?.message || "저장 처리 오류";

      throw error;

    }

  }


  /* =======================================================
     08. BASIC DATABASE OPERATIONS
  ======================================================= */

  function getRecord(store, id) {

    return transaction(

      [store],

      "readonly",

      tx => requestPromise(

        tx.objectStore(store).get(id)

      )

    );

  }

  function listRecords(store) {

    return transaction(

      [store],

      "readonly",

      tx => requestPromise(

        tx.objectStore(store).getAll()

      )

    );

  }

  function saveRecord(store, record) {

    requireRecord(record);

    if (maintenance) {

      return Promise.reject(

        new Error("현재 백업 복원 또는 삭제 작업 중입니다.")

      );

    }

    const snapshot = clone(record);

    return queueOperation(() =>

      transaction(

        [store],

        "readwrite",

        tx => requestPromise(

          tx.objectStore(store).put(snapshot)

        )

      )

    );

  }

  function removeRecord(store, id) {

    if (!validId(id)) {

      return Promise.reject(

        new Error("유효하지 않은 데이터 ID입니다.")

      );

    }

    if (maintenance) {

      return Promise.reject(

        new Error("데이터 관리 작업이 진행 중입니다.")

      );

    }

    return queueOperation(() =>

      transaction(

        [store],

        "readwrite",

        tx => requestPromise(

          tx.objectStore(store).delete(id)

        )

      )

    );

  }


  /* =======================================================
     09. ATHLETE DATABASE
  ======================================================= */

  async function listAthletes() {

    const records = await listRecords(

      STORES.athletes

    );

    return records.sort((a, b) =>

      String(a.name || "").localeCompare(

        String(b.name || ""),

        "ko"

      )

    );

  }

  function getAthlete(id) {

    return getRecord(STORES.athletes, id);

  }

  async function saveAthlete(athlete) {

    requireRecord(athlete);

    if (!String(athlete.name || "").trim()) {

      throw new Error("선수 이름이 필요합니다.");

    }

    const record = {

      ...clone(athlete),

      updatedAt: nowISO()

    };

    await saveRecord(STORES.athletes, record);

    return record;

  }

  function deleteAthlete(id) {

    if (maintenance) {

      return Promise.reject(

        new Error("데이터 관리 작업 중입니다.")

      );

    }

    return queueOperation(() =>

      transaction(

        [

          STORES.athletes,

          STORES.sessions,

          STORES.reports,

          STORES.training,

          STORES.drafts

        ],

        "readwrite",

        async tx => {

          const related = [

            STORES.sessions,

            STORES.reports,

            STORES.training

          ];

          for (const name of related) {

            const count = await requestPromise(

              tx.objectStore(name)

                .index("athleteId")

                .count(IDBKeyRange.only(id))

            );

            if (count > 0) {

              throw new Error(

                "연결된 기록이 있는 선수는 삭제할 수 없습니다."

              );

            }

          }

          const draft = await requestPromise(

            tx.objectStore(STORES.drafts)

              .get(DRAFT_ID)

          );

          if (draft?.session?.athleteId === id) {

            throw new Error(

              "복구 세션에 연결된 선수입니다. 복구 데이터를 먼저 정리하세요."

            );

          }

          await requestPromise(

            tx.objectStore(STORES.athletes)

              .delete(id)

          );

        }

      )

    );

  }


  /* =======================================================
     10. ANALYSIS SESSION DATABASE
  ======================================================= */

  async function listSessions() {

    const records = await listRecords(

      STORES.sessions

    );

    return records.sort((a, b) =>

      String(b.date || "").localeCompare(

        String(a.date || "")

      ) ||

      String(b.updatedAt || "").localeCompare(

        String(a.updatedAt || "")

      )

    );

  }

  function getSession(id) {

    return getRecord(STORES.sessions, id);

  }

  function prepareSession(target, isDraft = false) {

    validateSession(target);

    const record = clone(target);

    /*
      실시간 카메라의 MediaStream 객체는
      저장하지 않는다.

      업로드 영상 또는 별도로 생성한
      Blob 영상만 영구 저장할 수 있다.
    */

    if (

      !state.settings.saveOriginalVideo ||

      !(record.originalVideo instanceof Blob)

    ) {

      record.originalVideo = null;

    }

    record.updatedAt = nowISO();

    record.savedAt = isDraft

      ? record.savedAt || null

      : nowISO();

    delete record.stream;

    delete record.videoElement;

    delete record.objectURL;

    return record;

  }

  async function saveSession(target) {

    const record = prepareSession(target);

    await saveRecord(STORES.sessions, record);

    scheduleStorageRefresh();

    return record;

  }

  function deleteSession(id) {

    if (maintenance) {

      return Promise.reject(

        new Error("데이터 관리 작업 중입니다.")

      );

    }

    return queueOperation(() =>

      transaction(

        [

          STORES.sessions,

          STORES.training,

          STORES.drafts

        ],

        "readwrite",

        async tx => {

          const trainingStore =

            tx.objectStore(STORES.training);

          const linked = await requestPromise(

            trainingStore

              .index("sessionId")

              .getAll(IDBKeyRange.only(id))

          );

          /*
            훈련 일지와 기존 PDF용 리포트는
            독립적인 기록으로 보존한다.
            훈련 일지의 연결만 해제한다.
          */

          for (const record of linked) {

            record.sessionId = null;

            record.updatedAt = nowISO();

            await requestPromise(

              trainingStore.put(record)

            );

          }

          const draftStore =

            tx.objectStore(STORES.drafts);

          const draft = await requestPromise(

            draftStore.get(DRAFT_ID)

          );

          if (draft?.session?.id === id) {

            await requestPromise(

              draftStore.delete(DRAFT_ID)

            );

          }

          await requestPromise(

            tx.objectStore(STORES.sessions)

              .delete(id)

          );

        }

      )

    );

  }


  /* =======================================================
     11. REPORT DATABASE
  ======================================================= */

  async function listReports() {

    const records = await listRecords(

      STORES.reports

    );

    return records.sort((a, b) =>

      String(b.createdAt || "").localeCompare(

        String(a.createdAt || "")

      )

    );

  }

  function getReport(id) {

    return getRecord(STORES.reports, id);

  }

  async function saveReport(report) {

    requireRecord(report);

    if (!report.analytics || !report.profile) {

      throw new Error(

        "리포트의 필수 정보가 누락되었습니다."

      );

    }

    const record = {

      ...clone(report),

      savedAt: nowISO()

    };

    await saveRecord(STORES.reports, record);

    scheduleStorageRefresh();

    return record;

  }

  function deleteReport(id) {

    return removeRecord(STORES.reports, id);

  }


  /* =======================================================
     12. TRAINING DATABASE
  ======================================================= */

  async function listTrainingRecords() {

    const records = await listRecords(

      STORES.training

    );

    return records.sort((a, b) =>

      String(b.date || "").localeCompare(

        String(a.date || "")

      )

    );

  }

  function getTrainingRecord(id) {

    return getRecord(STORES.training, id);

  }

  async function saveTrainingRecord(record) {

    requireRecord(record);

    if (!validId(record.athleteId)) {

      throw new Error("선수 정보가 필요합니다.");

    }

    const snapshot = {

      ...clone(record),

      updatedAt: nowISO()

    };

    if (maintenance) {

      throw new Error("데이터 관리 작업 중입니다.");

    }

    await queueOperation(() =>

      transaction(

        [

          STORES.athletes,

          STORES.sessions,

          STORES.training

        ],

        "readwrite",

        async tx => {

          const athlete = await requestPromise(

            tx.objectStore(STORES.athletes)

              .get(snapshot.athleteId)

          );

          if (!athlete) {

            throw new Error("등록된 선수가 아닙니다.");

          }

          if (snapshot.sessionId) {

            const linked = await requestPromise(

              tx.objectStore(STORES.sessions)

                .get(snapshot.sessionId)

            );

            if (

              !linked ||

              linked.athleteId !== snapshot.athleteId

            ) {

              throw new Error("분석 기록 연결을 확인하세요.");

            }

          }

          await requestPromise(

            tx.objectStore(STORES.training)

              .put(snapshot)

          );

        }

      )

    );

    scheduleStorageRefresh();

    return snapshot;

  }

  function deleteTrainingRecord(id) {

    return removeRecord(STORES.training, id);

  }


  /* =======================================================
     13. AUTOMATIC DRAFT STORAGE

     자동저장 타이머는 기존 app.js가 관리한다.
     이 파일은 실제 데이터 저장만 담당한다.
  ======================================================= */

  async function saveDraft(target) {

    if (maintenance) {

      throw new Error("데이터 관리 작업 중입니다.");

    }

    if (!target) return null;

    const record = prepareSession(target, true);

    const draft = {

      id: DRAFT_ID,

      session: record,

      savedAt: nowISO(),

      revision: target.revision ?? 0

    };

    await saveRecord(STORES.drafts, draft);

    lastAutosaveTime = draft.savedAt;

    setText(

      "lastAutosave",

      new Date(lastAutosaveTime)

        .toLocaleString("ko-KR")

    );

    events.emit("storage:draft-saved", {

      sessionId: target.id,

      savedAt: lastAutosaveTime

    });

    scheduleStorageRefresh();

    return draft;

  }

  async function loadDraft() {

    const draft = await getRecord(

      STORES.drafts,

      DRAFT_ID

    );

    if (!draft?.session) return null;

    lastAutosaveTime = draft.savedAt || null;

    return clone(draft.session);

  }

  async function clearDraft() {

    await removeRecord(STORES.drafts, DRAFT_ID);

    lastAutosaveTime = null;

    setText("lastAutosave", "저장 기록 없음");

  }

  async function hasDraft() {

    const result = await getRecord(

      STORES.drafts,

      DRAFT_ID

    );

    return Boolean(result?.session);

  }


  /* =======================================================
     14. DATABASE SNAPSHOT
  ======================================================= */

  async function createSnapshot() {

    return transaction(

      ALL_STORES,

      "readonly",

      async tx => {

        const requests = [

          requestPromise(

            tx.objectStore(STORES.athletes)

              .getAll()

          ),

          requestPromise(

            tx.objectStore(STORES.sessions)

              .getAll()

          ),

          requestPromise(

            tx.objectStore(STORES.reports)

              .getAll()

          ),

          requestPromise(

            tx.objectStore(STORES.training)

              .getAll()

          ),

          requestPromise(

            tx.objectStore(STORES.drafts)

              .get(DRAFT_ID)

          )

        ];

        const [

          athletes,

          sessions,

          reports,

          trainingRecords,

          draft

        ] = await Promise.all(requests);

        return {

          athletes,

          sessions,

          reports,

          trainingRecords,

          draft: draft?.session || null

        };

      }

    );

  }


  /* =======================================================
     15. FULL DATABASE BACKUP
  ======================================================= */

  async function createBackup(options = {}) {

    const includeVideos =

      options.includeVideos === true;

    const includePrivateNotes =

      options.includePrivateNotes === true;

    await operationQueue;

    let snapshot = await createSnapshot();

    if (!includePrivateNotes) {

      snapshot = removePrivateNotes(snapshot);

    }

    if (includeVideos) {

      const videoBytes = [

        ...snapshot.sessions,

        snapshot.draft

      ].filter(Boolean).reduce(

        (total, item) => total +

          (

            item.originalVideo instanceof Blob

              ? item.originalVideo.size

              : 0

          ),

        0

      );

      if (videoBytes > CONFIG.maxVideoBackupBytes) {

        throw new Error(

          "전체 영상 백업 크기가 제한을 초과했습니다. 영상 제외 백업을 선택하세요."

        );

      }

    }

    const sessions = [];

    for (const record of snapshot.sessions) {

      sessions.push(

        await serializeSession(

          record,

          includeVideos

        )

      );

    }

    return {

      application: DB_NAME,

      version: BACKUP_VERSION,

      createdAt: nowISO(),

      options: {

        includeVideos,

        includePrivateNotes

      },

      counts: {

        athletes: snapshot.athletes.length,

        sessions: sessions.length,

        reports: snapshot.reports.length,

        trainingRecords:

          snapshot.trainingRecords.length

      },

      data: {

        athletes: snapshot.athletes,

        sessions,

        reports: snapshot.reports,

        trainingRecords: snapshot.trainingRecords,

        draft: snapshot.draft

          ? await serializeSession(

              snapshot.draft,

              includeVideos

            )

          : null

      }

    };

  }

  async function exportBackup(options = {}) {

    const backup = await createBackup(options);

    const json = JSON.stringify(

      backup,

      (key, value) => {

        if (value instanceof Blob) {

          throw new Error(

            "지원하지 않는 첨부 파일이 백업에 포함되어 있습니다."

          );

        }

        return value;

      }

    );

    const blob = new Blob(

      [json],

      { type: "application/json;charset=utf-8" }

    );

    if (blob.size > CONFIG.maxBackupBytes) {

      throw new Error(

        "JSON 백업 크기가 150MB를 초과했습니다."

      );

    }

    downloadFile(

      blob,

      `SBL-PRO-BACKUP-${localDate()}.json`,

      "application/json;charset=utf-8"

    );

    lastBackupTime = nowISO();

    await saveRecord(

      STORES.metadata,

      {

        id: "last-backup",

        value: lastBackupTime

      }

    ).catch(console.warn);

    setText(

      "lastBackup",

      new Date(lastBackupTime)

        .toLocaleString("ko-KR")

    );

    return {

      size: blob.size,

      counts: backup.counts

    };

  }


  /* =======================================================
     16. DATABASE RESTORE

     백업 전체 복원은 하나의 트랜잭션에서
     수행하여 일부 데이터만 복원되는 것을 막는다.
  ======================================================= */

  async function importBackup(file) {

    if (!(file instanceof Blob)) {

      throw new Error("백업 파일을 선택하세요.");

    }

    if (file.size > CONFIG.maxBackupBytes) {

      throw new Error("150MB 이하의 백업 파일이 필요합니다.");

    }

    if (session.hasData()) {

      throw new Error(

        "현재 분석을 저장하고 빈 세션으로 전환한 뒤 복원하세요."

      );

    }

    const backup = validateBackup(

      safeJSONParse(await file.text())

    );

    const restoredSessions =

      backup.data.sessions.map(deserializeSession);

    const restoredDraft = backup.data.draft

      ? deserializeSession(backup.data.draft)

      : null;

    const approved = await ui.confirmAction(

      "현재 기기의 선수·분석·리포트·훈련 기록을 백업 파일의 데이터로 교체합니다. 기존 데이터가 필요하면 먼저 백업하세요.",

      "전체 백업 복원"

    );

    if (!approved) return false;

    if (session.hasData() || maintenance) {

      throw new Error(

        "현재 분석 또는 데이터 관리 작업을 먼저 종료하세요."

      );

    }

    maintenance = true;

    try {

      await operationQueue;

      await transaction(

        ALL_STORES,

        "readwrite",

        async tx => {

          const collection = {

            [STORES.athletes]:

              backup.data.athletes,

            [STORES.sessions]:

              restoredSessions,

            [STORES.reports]:

              backup.data.reports,

            [STORES.training]:

              backup.data.trainingRecords

          };

          for (const [name, records] of

            Object.entries(collection)) {

            const store = tx.objectStore(name);

            await requestPromise(store.clear());

            for (const record of records) {

              await requestPromise(store.put(record));

            }

          }

          const draftStore =

            tx.objectStore(STORES.drafts);

          await requestPromise(draftStore.clear());

          if (restoredDraft) {

            await requestPromise(

              draftStore.put({

                id: DRAFT_ID,

                session: restoredDraft,

                savedAt: nowISO(),

                revision:

                  restoredDraft.revision ?? 0

              })

            );

          }

          await requestPromise(

            tx.objectStore(STORES.metadata)

              .put({

                id: "last-restore",

                value: nowISO()

              })

          );

        }

      );

    } finally {

      maintenance = false;

    }

    await database.refresh();

    await refreshStorageInformation();

    events.emit("storage:restored", {

      counts: {

        athletes: backup.data.athletes.length,

        sessions: restoredSessions.length,

        reports: backup.data.reports.length,

        trainingRecords:

          backup.data.trainingRecords.length

      }

    });

    return true;

  }


  /* =======================================================
     17. ALL DATA CSV EXPORT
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

  async function exportAllCSV() {

    const snapshot = await createSnapshot();

    const rows = [[

      "기록 종류",

      "기록 ID",

      "선수 ID",

      "날짜",

      "주법 또는 종목",

      "측정 항목",

      "값",

      "단위"

    ]];

    function add(

      type,

      record,

      field,

      value,

      unit = ""

    ) {

      rows.push([

        type,

        record.id,

        record.athleteId || "",

        record.date || "",

        record.technique ||

          record.sport ||

          record.type ||

          "",

        field,

        value,

        unit

      ]);

    }

    snapshot.athletes.forEach(record => {

      add("선수", record, "이름", record.name);

      add("선수", record, "소속", record.team);

      add(

        "선수",

        record,

        "경력",

        record.career,

        "년"

      );

    });

    snapshot.sessions.forEach(record => {

      add(

        "분석",

        record,

        "영상 시간",

        record.duration,

        "초"

      );

      add(

        "분석",

        record,

        "유효 프레임",

        (record.frames || [])

          .filter(frame => frame.valid).length,

        "개"

      );

      const analytics = modules.get("analytics")

        ?.analyzeSession?.(record);

      Object.entries(analytics?.joints || {})

        .forEach(([joint, data]) => {

          const stats = data.angleStats || {};

          [

            ["최소", stats.min],

            ["최대", stats.max],

            ["평균", stats.mean],

            ["중앙값", stats.median],

            ["가동범위", stats.rom],

            ["표준편차", stats.sd]

          ].forEach(([label, value]) => {

            add(

              "관절 통계",

              record,

              `${joint} ${label}`,

              value,

              "°"

            );

          });

          add(

            "운동학",

            record,

            `${joint} 각속도 RMS`,

            data.velocityStats?.rms,

            "°/s"

          );

          add(

            "운동학",

            record,

            `${joint} 각가속도 RMS`,

            data.accelerationStats?.rms,

            "°/s²"

          );

        });

      const ski = modules.get("ski")

        ?.getReportData?.(record);

      if (ski) {

        add(

          "스키",

          record,

          "관절 반복 주기",

          ski.cycleTime,

          "초"

        );

        add(

          "스키",

          record,

          "분당 반복 횟수",

          ski.cadence,

          "회/분"

        );

        add(

          "스키",

          record,

          "반복 변동계수",

          ski.cycleCV,

          "%"

        );

      }

    });

    snapshot.trainingRecords.forEach(record => {

      add(

        "훈련",

        record,

        "훈련 시간",

        record.duration,

        "분"

      );

    });

    snapshot.reports.forEach(record => {

      add(

        "리포트",

        record,

        "생성일",

        record.createdAt

      );

      add(

        "리포트",

        record,

        "그래프 수",

        record.charts?.length || 0,

        "개"

      );

    });

    const csv = "\uFEFF" +

      rows.map(row =>

        row.map(csvCell).join(",")

      ).join("\r\n");

    downloadFile(

      csv,

      `SBL-PRO-ALL-DATA-${localDate()}.csv`,

      "text/csv;charset=utf-8"

    );

    return rows.length - 1;

  }


  /* =======================================================
     18. STORAGE CAPACITY MONITORING
  ======================================================= */

  async function getStorageEstimate() {

    if (!navigator.storage?.estimate) {

      return {

        supported: false,

        usage: null,

        quota: null,

        percentage: null

      };

    }

    const estimate =

      await navigator.storage.estimate();

    const usage = finite(estimate.usage)

      ? estimate.usage

      : null;

    const quota = finite(estimate.quota)

      ? estimate.quota

      : null;

    return {

      supported: true,

      usage,

      quota,

      percentage:

        usage !== null && quota > 0

          ? usage / quota * 100

          : null

    };

  }

  async function refreshStorageInformation() {

    try {

      const estimate = await getStorageEstimate();

      setText(

        "storageUsage",

        formatBytes(estimate.usage)

      );

      setText(

        "storageQuota",

        formatBytes(estimate.quota)

      );

      const draft = await getRecord(

        STORES.drafts,

        DRAFT_ID

      );

      const backup = await getRecord(

        STORES.metadata,

        "last-backup"

      );

      lastAutosaveTime = draft?.savedAt || null;

      lastBackupTime = backup?.value || null;

      setText(

        "lastAutosave",

        lastAutosaveTime

          ? new Date(lastAutosaveTime)

              .toLocaleString("ko-KR")

          : "저장 기록 없음"

      );

      setText(

        "lastBackup",

        lastBackupTime

          ? new Date(lastBackupTime)

              .toLocaleString("ko-KR")

          : "백업 기록 없음"

      );

      const recoverButton = $("recoverSessionBtn");

      if (recoverButton) {

        recoverButton.disabled = !draft?.session;

      }

      return estimate;

    } catch (error) {

      console.warn(

        "[STORAGE] 저장공간 조회 실패",

        error

      );

      return null;

    }

  }

  let refreshRequest = null;

  function scheduleStorageRefresh() {

    if (refreshRequest !== null) return;

    refreshRequest = requestAnimationFrame(() => {

      refreshRequest = null;

      if (state.currentPage === "storage") {

        refreshStorageInformation();

      }

    });

  }


  /* =======================================================
     19. PERSISTENT STORAGE REQUEST
  ======================================================= */

  async function requestPersistence() {

    if (!navigator.storage?.persist) {

      ui.toast(

        "이 브라우저는 영구 저장 요청 기능을 지원하지 않습니다.",

        "info"

      );

      return false;

    }

    const alreadyPersisted =

      await navigator.storage.persisted?.();

    const granted = alreadyPersisted ||

      await navigator.storage.persist();

    ui.toast(

      granted

        ? "브라우저의 영구 저장 요청이 승인되었습니다."

        : "영구 저장 요청이 승인되지 않았습니다. 정기적인 백업을 권장합니다.",

      granted ? "success" : "warning"

    );

    return Boolean(granted);

  }


  /* =======================================================
     20. DELETE ANALYSIS RECORDS
  ======================================================= */

  async function clearSessions() {

    if (maintenance) return false;

    if (session.hasData()) {

      ui.toast(

        "현재 분석을 저장하고 빈 세션으로 전환하세요.",

        "warning"

      );

      return false;

    }

    const approved = await ui.confirmAction(

      "저장된 모든 분석 기록과 복구 세션을 삭제할까요? 선수·훈련 일지·저장된 리포트는 보존됩니다.",

      "분석 기록 전체 삭제"

    );

    if (!approved) return false;

    if (session.hasData() || maintenance) return false;

    maintenance = true;

    try {

      await operationQueue;

      await transaction(

        [

          STORES.sessions,

          STORES.training,

          STORES.drafts

        ],

        "readwrite",

        async tx => {

          await requestPromise(

            tx.objectStore(STORES.sessions).clear()

          );

          await requestPromise(

            tx.objectStore(STORES.drafts).clear()

          );

          const trainingStore =

            tx.objectStore(STORES.training);

          const records = await requestPromise(

            trainingStore.getAll()

          );

          for (const record of records) {

            record.sessionId = null;

            await requestPromise(

              trainingStore.put(record)

            );

          }

        }

      );

    } finally {

      maintenance = false;

    }

    await database.refresh();

    await refreshStorageInformation();

    events.emit("storage:sessions-cleared");

    ui.toast(

      "분석 기록을 삭제했습니다.",

      "success"

    );

    return true;

  }


  /* =======================================================
     21. DELETE ALL PERSONAL DATA
  ======================================================= */

  async function clearAllData() {

    if (maintenance) return false;

    if (session.hasData()) {

      ui.toast(

        "현재 분석을 종료하고 빈 세션으로 전환하세요.",

        "warning"

      );

      return false;

    }

    const first = await ui.confirmAction(

      "모든 선수 정보, 영상 분석, 훈련 기록, 사진, 리포트 및 복구 데이터를 삭제할까요?",

      "전체 데이터 삭제"

    );

    if (!first) return false;

    const second = await ui.confirmAction(

      "삭제한 데이터는 백업 파일이 없다면 복원할 수 없습니다. 정말 삭제하시겠습니까?",

      "최종 삭제 확인"

    );

    if (!second) return false;

    if (session.hasData() || maintenance) return false;

    maintenance = true;

    try {

      await operationQueue;

      await transaction(

        ALL_STORES,

        "readwrite",

        async tx => {

          for (const name of ALL_STORES) {

            await requestPromise(

              tx.objectStore(name).clear()

            );

          }

        }

      );

    } finally {

      maintenance = false;

    }

    lastAutosaveTime = null;

    lastBackupTime = null;

    await database.refresh();

    await refreshStorageInformation();

    events.emit("storage:all-cleared");

    ui.toast(

      "모든 저장 데이터를 삭제했습니다.",

      "success"

    );

    return true;

  }


  /* =======================================================
     22. STORAGE ERROR INTERPRETATION
  ======================================================= */

  function explainError(error) {

    const errors = {

      QuotaExceededError:

        "브라우저 저장공간이 부족합니다. 데이터를 백업하고 불필요한 영상을 정리하세요.",

      DataCloneError:

        "저장할 수 없는 데이터 형식이 포함되어 있습니다.",

      InvalidStateError:

        "데이터베이스 연결 상태가 올바르지 않습니다.",

      TransactionInactiveError:

        "데이터 저장 작업이 정상적으로 완료되지 않았습니다.",

      VersionError:

        "데이터베이스 버전이 일치하지 않습니다.",

      SecurityError:

        "브라우저 보안 설정에 의해 저장 기능이 제한되었습니다."

    };

    return errors[error?.name] ||

      error?.message ||

      "데이터 처리 오류";

  }


  /* =======================================================
     23. USER INTERFACE EVENT HANDLER
  ======================================================= */

  function bind(id, type, handler) {

    $(id)?.addEventListener(type, event => {

      Promise.resolve()

        .then(() => handler(event))

        .catch(error => {

          console.error(

            "[STORAGE]",

            error

          );

          ui.toast(

            explainError(error),

            "error",

            6000

          );

        });

    });

  }


  /* =======================================================
     24. BACKUP UI
  ======================================================= */

  bind(

    "exportBackupBtn",

    "click",

    async () => {

      const approved = await ui.confirmAction(

        "백업에는 선수 이름, 사진 및 측정 기록이 포함될 수 있습니다. 안전한 장소에 보관하시겠습니까?",

        "백업 개인정보 확인"

      );

      if (!approved) return;

      ui.showLoading(

        "데이터 백업",

        "저장된 분석 기록을 정리하고 있습니다.",

        30

      );

      try {

        const result = await exportBackup({

          includeVideos:

            Boolean(

              $("backupIncludeVideos")?.checked

            ),

          includePrivateNotes:

            Boolean(

              $("backupIncludePrivateNotes")?.checked

            )

        });

        ui.toast(

          `백업 파일 생성 완료 · ${formatBytes(result.size)}`,

          "success"

        );

      } finally {

        ui.hideLoading();

      }

    }

  );

  bind(

    "importBackupInput",

    "change",

    async event => {

      const file = event.target.files?.[0];

      if (!file) return;

      try {

        const restored = await importBackup(file);

        if (restored) {

          ui.toast(

            "백업 데이터를 복원했습니다.",

            "success"

          );

        }

      } finally {

        event.target.value = "";

      }

    }

  );

  bind(

    "exportAllCSVBtn",

    "click",

    async () => {

      const approved = await ui.confirmAction(

        "CSV에 선수 이름과 분석 통계가 포함됩니다. 내보내시겠습니까?",

        "CSV 출력"

      );

      if (!approved) return;

      const count = await exportAllCSV();

      ui.toast(

        `전체 통계 CSV 생성 완료 · ${count}개 데이터 행`,

        "success"

      );

    }

  );

  bind(

    "requestStoragePersistenceBtn",

    "click",

    requestPersistence

  );

  bind(

    "clearSessionsBtn",

    "click",

    clearSessions

  );

  bind(

    "clearAllDataBtn",

    "click",

    clearAllData

  );


  /* =======================================================
     25. STORAGE DATA RECOVERY MANAGEMENT
  ======================================================= */

  function addRecoveryControl() {

    const recover = $("recoverSessionBtn");

    if (!recover || $("clearDraftBtn")) return;

    const button = document.createElement("button");

    button.id = "clearDraftBtn";

    button.type = "button";

    button.className = "btn btn-secondary";

    button.textContent = "복구 데이터 삭제";

    recover.insertAdjacentElement(

      "afterend",

      button

    );

    bind(

      "clearDraftBtn",

      "click",

      async () => {

        if (session.hasData()) {

          ui.toast(

            "현재 분석을 먼저 종료하세요.",

            "warning"

          );

          return;

        }

        const approved = await ui.confirmAction(

          "자동저장된 복구 데이터를 삭제할까요? 이미 저장한 분석 기록은 유지됩니다."

        );

        if (!approved) return;

        await clearDraft();

        await refreshStorageInformation();

        ui.toast(

          "복구 데이터를 삭제했습니다.",

          "success"

        );

      }

    );

  }


  /* =======================================================
     26. DATABASE DIAGNOSTICS
  ======================================================= */

  async function getDiagnostics() {

    const connection = await connect();

    const estimate = await getStorageEstimate()

      .catch(() => null);

    let persisted = false;

    try {

      persisted = Boolean(

        await navigator.storage?.persisted?.()

      );

    } catch {

      persisted = false;

    }

    const counts = await transaction(

      ALL_STORES,

      "readonly",

      async tx => {

        const entries = await Promise.all(

          ALL_STORES.map(async name => [

            name,

            await requestPromise(

              tx.objectStore(name).count()

            )

          ])

        );

        return Object.fromEntries(entries);

      }

    );

    return {

      engine: "IndexedDB",

      name: DB_NAME,

      version: connection.version,

      connected: Boolean(db),

      stores: ALL_STORES.slice(),

      counts,

      maintenance,

      usage: estimate?.usage ?? null,

      quota: estimate?.quota ?? null,

      usagePercentage:

        estimate?.percentage ?? null,

      persistentStorage: persisted,

      automaticCloudSync: false,

      lastAutosave: lastAutosaveTime,

      lastBackup: lastBackupTime,

      lastError: lastStorageError

    };

  }


  /* =======================================================
     27. DATABASE EVENTS
  ======================================================= */

  events.on(

    "page:changed",

    detail => {

      if (detail?.page === "storage") {

        refreshStorageInformation();

      }

    }

  );

  events.on(

    "database:updated",

    scheduleStorageRefresh

  );

  events.on(

    "session:saved",

    scheduleStorageRefresh

  );

  events.on(

    "session:deleted",

    scheduleStorageRefresh

  );

  events.on(

    "report:saved",

    scheduleStorageRefresh

  );

  events.on(

    "training:created",

    scheduleStorageRefresh

  );

  events.on(

    "training:updated",

    scheduleStorageRefresh

  );

  events.on(

    "app:ready",

    () => {

      addRecoveryControl();

      refreshStorageInformation();

    }

  );


  /* =======================================================
     28. DATABASE CLEANUP
  ======================================================= */

  function close() {

    if (refreshRequest !== null) {

      cancelAnimationFrame(refreshRequest);

      refreshRequest = null;

    }

    if (db) {

      db.close();

      db = null;

    }

  }

  /*
    pagehide 직전에 DB를 즉시 닫으면
    app.js의 마지막 자동저장과 충돌할 수 있다.

    따라서 종료 시 연결은 브라우저가 정리하도록
    맡기고, 수동 dispose에서만 연결을 닫는다.
  */


  /* =======================================================
     29. INITIAL DATABASE CONNECTION
  ======================================================= */

  await connect();

  addRecoveryControl();

  console.info(

    "[SBL PRO] INDEXEDDB DATABASE READY"

  );

  console.info(

    "[SBL PRO] DATABASE VERSION:",

    DB_VERSION

  );

  console.info(

    "[SBL PRO] AUTO-RECOVERY STORAGE READY"

  );


  /* =======================================================
     30. PUBLIC MODULE API
  ======================================================= */

  return Object.freeze({

    // Database

    connect,

    close,

    // Athlete management

    listAthletes,

    getAthlete,

    saveAthlete,

    deleteAthlete,

    // Analysis session management

    listSessions,

    getSession,

    saveSession,

    deleteSession,

    // Report management

    listReports,

    getReport,

    saveReport,

    deleteReport,

    // Training management

    listTrainingRecords,

    getTrainingRecord,

    saveTrainingRecord,

    deleteTrainingRecord,

    // Auto recovery

    saveDraft,

    loadDraft,

    clearDraft,

    hasDraft,

    // Backup & restore

    createSnapshot,

    createBackup,

    exportBackup,

    importBackup,

    exportAllCSV,

    // Storage management

    getStorageEstimate,

    refreshStorageInformation,

    requestPersistence,

    clearSessions,

    clearAllData,

    // Diagnostics

    getDiagnostics,

    explainError,

    formatBytes,

    isReady: () => Boolean(db),

    isBusy: () => maintenance,

    dispose: close

  });

}


/* =========================================================
   END OF FILE

   SILVER BIATHLON LAB PRO

   PROFESSIONAL DATABASE ENGINE
   VERSION 1.0.0

   DEVELOPED BY SILVER STAR

   ALL 12 SOURCE FILES COMPLETED
========================================================= */