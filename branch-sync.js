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
const LEGACY_MIGRATED_FLAG_KEY = "POS_EYAD_LEGACY_MIGRATED_TO_BRANCH_1";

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

function safeDecode(value) {
  try {
    return decodeURIComponent(String(value || ""));
  } catch {
    return String(value || "");
  }
}

function normalizeBranchSlug(rawValue) {
  const decoded = safeDecode(rawValue).trim();
  if (!decoded) return "";
  return decoded
    .replace(/\s+/g, "-")
    .replace(/\/+/g, "")
    .trim();
}

export function sanitizeBranchId(rawId) {
  return normalizeBranchSlug(rawId);
}

export function resolveBranchIdFromInput(rawInput) {
  return normalizeBranchSlug(rawInput);
}

function getRawBranchParamFromUrl() {
  try {
    const url = new URL(window.location.href);
    const queryBranch = (url.searchParams.get("branch") || url.searchParams.get("b") || "").trim();
    if (queryBranch) {
      return normalizeBranchSlug(queryBranch);
    }

    const parts = safeDecode(url.pathname)
      .split("/")
      .map((seg) => seg.trim())
      .filter(Boolean);

    const repoIndex = parts.findIndex((seg) => seg.toLowerCase() === "eydoo-system");
    const afterRepo = repoIndex >= 0 ? parts.slice(repoIndex + 1) : parts;
    const lastSegment = (afterRepo[afterRepo.length - 1] || "").trim();

    if (!lastSegment || ["index.html", "404.html"].includes(lastSegment.toLowerCase())) {
      return "";
    }

    return normalizeBranchSlug(lastSegment);
  } catch {
    return "";
  }
}

export function getActiveBranchContext() {
  const fromUrl = getRawBranchParamFromUrl();

  let storedId = "";
  let storedName = "";
  try {
    storedId = normalizeBranchSlug(localStorage.getItem(ACTIVE_BRANCH_ID_KEY) || "");
    storedName = safeDecode(localStorage.getItem(ACTIVE_BRANCH_NAME_KEY) || "").trim();
  } catch {}

  const branchId = fromUrl || storedId || "";
  const branchName = fromUrl || storedName || branchId || "";

  if (branchId) {
    try {
      localStorage.setItem(ACTIVE_BRANCH_ID_KEY, branchId);
      localStorage.setItem(ACTIVE_BRANCH_NAME_KEY, branchName || branchId);
    } catch {}
  }

  return {
    branchId,
    branchName: branchName || branchId
  };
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
