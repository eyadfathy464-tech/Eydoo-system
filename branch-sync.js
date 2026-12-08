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

function getBranchIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const b = params.get("branch");
    return b ? b.trim() : "";
  } catch {
    return "";
  }
}

export function getActiveBranchContext() {
  const urlBranch = getBranchIdFromUrl();
  let branchId = urlBranch || localStorage.getItem(ACTIVE_BRANCH_ID_KEY) || "";
  if (urlBranch && urlBranch !== localStorage.getItem(ACTIVE_BRANCH_ID_KEY)) {
    localStorage.setItem(ACTIVE_BRANCH_ID_KEY, urlBranch);
  }
  const branchName = localStorage.getItem(ACTIVE_BRANCH_NAME_KEY) || branchId || "";
  return { branchId, branchName };
}

function getBranchSnapshotDocRef(branchId) {
  // مسار معزول لكل فرع داخل branches/{branchId}
  return doc(db, "branches", branchId, "state", "pos_snapshot");
}

function getLocalBranchCacheKey(branchId) {
  return `POS_EYAD_BRANCH_SNAPSHOT_${branchId}`;
}

export function cacheBranchSnapshotLocally(branchId, payload) {
  if (!branchId || !payload) return;
  try {
    localStorage.setItem(
      getLocalBranchCacheKey(branchId),
      JSON.stringify({
        updatedAtLocal: Date.now(),
        payload
      })
    );
  } catch (err) {
    console.warn("تعذر حفظ نسخة الكاش للفرع محلياً:", err);
  }
}

export function readLocalBranchSnapshot(branchId) {
  if (!branchId) return null;
  try {
    const raw = localStorage.getItem(getLocalBranchCacheKey(branchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.payload || null;
  } catch {
    return null;
  }
}

let pushTimer = null;
let pendingPayload = null;

// رفع موفر يجمع التغييرات القريبة في طلب واحد لتقليل استهلاك الكتابة
export function scheduleBranchCloudPush(branchId, payload, delayMs = 1500) {
  if (!branchId || !payload) return;
  cacheBranchSnapshotLocally(branchId, payload);
  pendingPayload = payload;

  if (pushTimer) {
    clearTimeout(pushTimer);
  }

  pushTimer = setTimeout(async () => {
    await flushBranchCloudPush(branchId);
  }, delayMs);
}

export async function flushBranchCloudPush(branchId) {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }

  const targetBranchId = branchId || getActiveBranchContext().branchId;
  const payloadToSend = pendingPayload;
  pendingPayload = null;

  if (!targetBranchId || !payloadToSend || !navigator.onLine) {
    return false;
  }

  try {
    await setDoc(
      getBranchSnapshotDocRef(targetBranchId),
      {
        branchId: targetBranchId,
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

// جلب لمرة واحدة عند فتح الفرع أو عند المزامنة اليدوية (يوفر Reads مقارنة بـ onSnapshot)
export async function pullBranchSnapshotFromCloud(branchId) {
  const targetBranchId = branchId || getActiveBranchContext().branchId;
  if (!targetBranchId) return null;

  const localSnap = readLocalBranchSnapshot(targetBranchId);
  if (!navigator.onLine) {
    return localSnap;
  }

  try {
    const snap = await getDoc(getBranchSnapshotDocRef(targetBranchId));
    if (snap.exists()) {
      const data = snap.data();
      if (data?.payload) {
        cacheBranchSnapshotLocally(targetBranchId, data.payload);
        return data.payload;
      }
    }
    return localSnap;
  } catch (err) {
    console.error("خطأ أثناء جلب بيانات الفرع من Firestore:", err);
    return localSnap;
  }
}

// إتاحة الدوال لـ index.html بوضوح
window.EydooBranchSync = {
  getActiveBranchContext,
  cacheBranchSnapshotLocally,
  readLocalBranchSnapshot,
  scheduleBranchCloudPush,
  flushBranchCloudPush,
  pullBranchSnapshotFromCloud
};
