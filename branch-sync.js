// branch-sync.js
import {
  db,
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "./firebase-config.js";

const ACTIVE_BRANCH_ID_KEY = "POS_EYAD_ACTIVE_BRANCH_ID";
const ACTIVE_BRANCH_NAME_KEY = "POS_EYAD_ACTIVE_BRANCH_NAME";
const BRANCHES_CACHE_KEY = "POS_EYAD_BRANCHES_LIST_CACHE";
const LEGACY_MIGRATED_FLAG_KEY = "POS_EYAD_LEGACY_MIGRATED_TO_BRANCH_1";

// المفاتيح القديمة المحتملة في التخزين المحلي قبل نظام الفروع
const POSSIBLE_LEGACY_KEYS = [
  "pos_users",
  "pos_tables",
  "pos_menu",
  "pos_categories",
  "pos_customers",
  "pos_selected_customer_id",
  "pos_orders",
  "pos_check_requested_orders",
  "pos_multi_order_meta",
  "pos_delivery_counter",
  "pos_takeaway_counter",
  "pos_closed_bills",
  "pos_monthly_bills",
  "pos_cancelled_bills",
  "pos_deletion_logs",
  "pos_shift_history",
  "pos_closed_monthly_reports",
  "pos_expenses",
  "pos_partial_payments",
  "pos_table_timers",
  "pos_active_shift",
  "pos_branch_check_no",
  "pos_prep_batch_no"
];

// خريطة أسماء واختصارات الفروع المعروفة لتحويلها تلقائياً إلى branchId المعتمد
const BRANCH_NAME_ALIASES = {
  "branch-1": "branch-1",
  "1": "branch-1",
  "الحصري": "branch-1",
  "فرع الحصري": "branch-1",
  "el-hosary": "branch-1",
  "hosary": "branch-1",
  "al-hosary": "branch-1",

  "branch-2": "branch-2",
  "2": "branch-2",
  "زايد": "branch-2",
  "فرع زايد": "branch-2",
  "zayed": "branch-2",
  "sheikh-zayed": "branch-2",

  "branch-3": "branch-3",
  "3": "branch-3",
  "المتميز": "branch-3",
  "فرع المتميز": "branch-3",
  "motamayez": "branch-3",
  "al-motamayez": "branch-3",

  "branch-4": "branch-4",
  "4": "branch-4",
  "الجيزة": "branch-4",
  "الجيزه": "branch-4",
  "فرع الجيزة": "branch-4",
  "فرع الجيزه": "branch-4",
  "giza": "branch-4"
};

const BRANCH_DEFAULT_TITLES = {
  "branch-1": "فرع الحصري",
  "branch-2": "فرع زايد",
  "branch-3": "فرع المتميز",
  "branch-4": "فرع الجيزة"
};

function sanitizeBranchId(rawId) {
  return String(rawId || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeLookupText(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

function resolveBranchIdFromInput(rawInput) {
  const normalized = normalizeLookupText(rawInput);
  if (!normalized) return "";

  if (BRANCH_NAME_ALIASES[normalized]) {
    return BRANCH_NAME_ALIASES[normalized];
  }

  try {
    const rawCache = localStorage.getItem(BRANCHES_CACHE_KEY);
    if (rawCache) {
      const branchesList = JSON.parse(rawCache);
      if (Array.isArray(branchesList)) {
        const matched = branchesList.find((b) => {
          const idMatch = normalizeLookupText(b?.id) === normalized;
          const nameMatch = normalizeLookupText(b?.name) === normalized;
          return idMatch || nameMatch;
        });
        if (matched?.id) {
          return sanitizeBranchId(matched.id);
        }
      }
    }
  } catch {}

  return sanitizeBranchId(normalized);
}

function getRawBranchParamFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get("branch") || params.get("b") || "").trim();
  } catch {
    return "";
  }
}

function getBranchIdFromUrl() {
  return resolveBranchIdFromInput(getRawBranchParamFromUrl());
}

function lookupBranchNameInCache(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId) return "";
  try {
    const raw = localStorage.getItem(BRANCHES_CACHE_KEY);
    if (!raw) return "";
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return "";
    const found = list.find((item) => sanitizeBranchId(item?.id) === cleanId);
    return found?.name ? String(found.name).trim() : "";
  } catch {
    return "";
  }
}

function resolveDisplayBranchName(branchId, rawUrlParam = "") {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId) return "";

  const cachedName = lookupBranchNameInCache(cleanId);
  if (cachedName) return cachedName;

  if (BRANCH_DEFAULT_TITLES[cleanId]) {
    return BRANCH_DEFAULT_TITLES[cleanId];
  }

  const trimmedParam = String(rawUrlParam || "").trim();
  if (trimmedParam) {
    if (normalizeLookupText(trimmedParam) === "الجيزة" || normalizeLookupText(trimmedParam) === "الجيزه") {
      return "فرع الجيزة";
    }
    if (normalizeLookupText(trimmedParam) === "الحصري") {
      return "فرع الحصري";
    }
    if (normalizeLookupText(trimmedParam) === "زايد") {
      return "فرع زايد";
    }
    if (normalizeLookupText(trimmedParam) === "المتميز") {
      return "فرع المتميز";
    }
    return trimmedParam;
  }

  return cleanId;
}

export function getActiveBranchContext() {
  const rawUrlParam = getRawBranchParamFromUrl();
  const urlBranch = resolveBranchIdFromInput(rawUrlParam);
  const storedId = sanitizeBranchId(localStorage.getItem(ACTIVE_BRANCH_ID_KEY) || "");
  const branchId = urlBranch || storedId || "";

  let branchName = "";
  try {
    branchName = (localStorage.getItem(ACTIVE_BRANCH_NAME_KEY) || "").trim();
  } catch {}

  if (urlBranch && urlBranch !== storedId) {
    branchName = resolveDisplayBranchName(urlBranch, rawUrlParam);
    try {
      localStorage.setItem(ACTIVE_BRANCH_ID_KEY, urlBranch);
      if (branchName) {
        localStorage.setItem(ACTIVE_BRANCH_NAME_KEY, branchName);
      }
    } catch {}
  } else if (!branchName && branchId) {
    branchName = resolveDisplayBranchName(branchId, rawUrlParam);
    try {
      if (branchName) {
        localStorage.setItem(ACTIVE_BRANCH_NAME_KEY, branchName);
      }
    } catch {}
  }

  return { branchId, branchName };
}

function getBranchSnapshotDocRef(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  return doc(db, "branches", cleanId, "state", "pos_snapshot");
}

function getLocalBranchCacheKey(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  return `POS_EYAD_BRANCH_SNAPSHOT_${cleanId}`;
}

export function cacheBranchSnapshotLocally(branchId, payload) {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId || !payload) return;
  try {
    localStorage.setItem(
      getLocalBranchCacheKey(cleanId),
      JSON.stringify({
        branchId: cleanId,
        updatedAtLocal: Date.now(),
        payload
      })
    );
  } catch (err) {
    console.warn("تعذر حفظ نسخة الكاش للفرع محلياً:", err);
  }
}

export function readLocalBranchSnapshot(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId) return null;
  try {
    const raw = localStorage.getItem(getLocalBranchCacheKey(cleanId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const snapPayload = parsed?.payload || null;
    if (!snapPayload || typeof snapPayload !== "object") return null;
    if (snapPayload.source === "legacy_branch_1_migration" && snapPayload.legacyData) {
      return snapPayload.legacyData;
    }
    return snapPayload;
  } catch {
    return null;
  }
}

function collectLegacyPayloadForBranch1() {
  try {
    if (localStorage.getItem(LEGACY_MIGRATED_FLAG_KEY) === "1") {
      return null;
    }

    const collected = {};
    let hasAnyData = false;

    for (const key of POSSIBLE_LEGACY_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw !== null && raw !== "") {
        try {
          collected[key] = JSON.parse(raw);
        } catch {
          collected[key] = raw;
        }
        hasAnyData = true;
      }
    }

    if (!hasAnyData) return null;
    return collected;
  } catch {
    return null;
  }
}

export async function migrateLegacyDataToMainBranch(targetBranchId) {
  const cleanId = sanitizeBranchId(targetBranchId);
  if (cleanId !== "branch-1") {
    return null;
  }

  const existingLocal = readLocalBranchSnapshot("branch-1");
  if (existingLocal) {
    return existingLocal;
  }

  const legacyPayload = collectLegacyPayloadForBranch1();
  if (!legacyPayload) {
    return null;
  }

  cacheBranchSnapshotLocally("branch-1", legacyPayload);
  try {
    localStorage.setItem(LEGACY_MIGRATED_FLAG_KEY, "1");
  } catch {}

  if (navigator.onLine) {
    try {
      await setDoc(
        getBranchSnapshotDocRef("branch-1"),
        {
          branchId: "branch-1",
          payload: legacyPayload,
          migratedFromLegacy: true,
          syncedAt: serverTimestamp()
        },
        { merge: true }
      );
    } catch (err) {
      console.warn("تعذر رفع بيانات فرع الحصري المرحلة سحابياً الآن:", err);
    }
  }

  return legacyPayload;
}

const pushTimersByBranch = new Map();
const pendingPayloadsByBranch = new Map();

function cancelPendingBranchPush(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId) return;
  const existingTimer = pushTimersByBranch.get(cleanId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pushTimersByBranch.delete(cleanId);
  }
  pendingPayloadsByBranch.delete(cleanId);
}

export async function resetBranchStateInCloudAndLocal(branchId, freshPayload) {
  const cleanId = sanitizeBranchId(branchId);
  if (!cleanId || !freshPayload) return false;

  // إلغاء أي رفع قديم معلّق لهذا الفرع فقط حتى لا يطغى على التصفير
  cancelPendingBranchPush(cleanId);
  cacheBranchSnapshotLocally(cleanId, freshPayload);

  if (navigator.onLine) {
    try {
      await setDoc(
        getBranchSnapshotDocRef(cleanId),
        {
          branchId: cleanId,
          payload: freshPayload,
          resetAt: serverTimestamp(),
          syncedAt: serverTimestamp()
        }
      );
      return true;
    } catch (err) {
      console.error("خطأ أثناء تصفير بيانات الفرع سحابياً:", err);
      return false;
    }
  }
  return true;
}

export function scheduleBranchCloudPush(branchId, payload, delayMs = 1500) {
  const cleanId = sanitizeBranchId(branchId || getActiveBranchContext().branchId);
  if (!cleanId || !payload) return;

  cacheBranchSnapshotLocally(cleanId, payload);
  pendingPayloadsByBranch.set(cleanId, payload);

  const existingTimer = pushTimersByBranch.get(cleanId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const timer = setTimeout(async () => {
    pushTimersByBranch.delete(cleanId);
    await flushBranchCloudPush(cleanId);
  }, delayMs);

  pushTimersByBranch.set(cleanId, timer);
}

export async function flushBranchCloudPush(branchId) {
  const cleanId = sanitizeBranchId(branchId || getActiveBranchContext().branchId);
  if (!cleanId) return false;

  const existingTimer = pushTimersByBranch.get(cleanId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pushTimersByBranch.delete(cleanId);
  }

  const payloadToSend = pendingPayloadsByBranch.get(cleanId);
  pendingPayloadsByBranch.delete(cleanId);

  if (!payloadToSend || !navigator.onLine) {
    return false;
  }

  try {
    await setDoc(
      getBranchSnapshotDocRef(cleanId),
      {
        branchId: cleanId,
        payload: payloadToSend,
        syncedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.error("خطأ أثناء رفع بيانات الفرع إلى Firestore:", err);
    return false;
  }
}

export async function pullBranchSnapshotFromCloud(branchId) {
  const cleanId = sanitizeBranchId(branchId || getActiveBranchContext().branchId);
  if (!cleanId) return null;

  let localSnap = readLocalBranchSnapshot(cleanId);

  if (!localSnap && cleanId === "branch-1") {
    localSnap = await migrateLegacyDataToMainBranch("branch-1");
  }

  if (!navigator.onLine) {
    return localSnap;
  }

  try {
    const snap = await getDoc(getBranchSnapshotDocRef(cleanId));
    if (snap.exists()) {
      const data = snap.data();
      let cloudPayload = data?.payload || null;
      if (cloudPayload && typeof cloudPayload === "object" && cloudPayload.source === "legacy_branch_1_migration" && cloudPayload.legacyData) {
        cloudPayload = cloudPayload.legacyData;
      }
      if (cloudPayload && typeof cloudPayload === "object") {
        cacheBranchSnapshotLocally(cleanId, cloudPayload);
        return cloudPayload;
      }
    }
    return localSnap;
  } catch (err) {
    console.error("خطأ أثناء جلب بيانات الفرع من Firestore:", err);
    return localSnap;
  }
}

window.EydooBranchSync = {
  sanitizeBranchId,
  resolveBranchIdFromInput,
  getActiveBranchContext,
  cacheBranchSnapshotLocally,
  readLocalBranchSnapshot,
  migrateLegacyDataToMainBranch,
  resetBranchStateInCloudAndLocal,
  scheduleBranchCloudPush,
  flushBranchCloudPush,
  pullBranchSnapshotFromCloud
};
anId) return false;

  const existingTimer = pushTimersByBranch.get(cleanId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pushTimersByBranch.delete(cleanId);
  }

  const payloadToSend = pendingPayloadsByBranch.get(cleanId);
  pendingPayloadsByBranch.delete(cleanId);

  if (!payloadToSend || !navigator.onLine) {
    return false;
  }

  try {
    await setDoc(
      getBranchSnapshotDocRef(cleanId),
      {
        branchId: cleanId,
        payload: payloadToSend,
        syncedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.error("خطأ أثناء رفع بيانات الفرع إلى Firestore:", err);
    return false;
  }
}

export async function pullBranchSnapshotFromCloud(branchId) {
  const cleanId = sanitizeBranchId(branchId || getActiveBranchContext().branchId);
  if (!cleanId) return null;

  let localSnap = readLocalBranchSnapshot(cleanId);

  if (!localSnap && cleanId === "branch-1") {
    localSnap = await migrateLegacyDataToMainBranch("branch-1");
  }

  if (!navigator.onLine) {
    return localSnap;
  }

  try {
    const snap = await getDoc(getBranchSnapshotDocRef(cleanId));
    if (snap.exists()) {
      const data = snap.data();
      let cloudPayload = data?.payload || null;
      if (cloudPayload && typeof cloudPayload === "object" && cloudPayload.source === "legacy_branch_1_migration" && cloudPayload.legacyData) {
        cloudPayload = cloudPayload.legacyData;
      }
      if (cloudPayload && typeof cloudPayload === "object") {
        cacheBranchSnapshotLocally(cleanId, cloudPayload);
        return cloudPayload;
      }
    }
    return localSnap;
  } catch (err) {
    console.error("خطأ أثناء جلب بيانات الفرع من Firestore:", err);
    return localSnap;
  }
}

window.EydooBranchSync = {
  sanitizeBranchId,
  resolveBranchIdFromInput,
  getActiveBranchContext,
  cacheBranchSnapshotLocally,
  readLocalBranchSnapshot,
  migrateLegacyDataToMainBranch,
  resetBranchStateInCloudAndLocal,
  scheduleBranchCloudPush,
  flushBranchCloudPush,
  pullBranchSnapshotFromCloud
};
