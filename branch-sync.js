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
  "POS_EYAD_TABLES",
  "POS_EYAD_MENU",
  "POS_EYAD_ORDERS",
  "POS_EYAD_SHIFTS",
  "POS_EYAD_CUSTOMERS",
  "POS_EYAD_STATE",
  "tables",
  "menu",
  "orders",
  "shifts",
  "customers"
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

  // 1. بحث مباشر في الخريطة الثابتة
  if (BRANCH_NAME_ALIASES[normalized]) {
    return BRANCH_NAME_ALIASES[normalized];
  }

  // 2. بحث في قائمة الفروع المحفوظة في الكاش (بالاسم أو بالكود)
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

  // 3. لو كود فرع جديد أو اسم جديد نظفه وحوّله لـ id صالح
  return sanitizeBranchId(normalized);
}

function getBranchIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const b = params.get("branch") || params.get("b");
    return resolveBranchIdFromInput(b);
  } catch {
    return "";
  }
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

export function getActiveBranchContext() {
  const urlBranch = getBranchIdFromUrl();
  const storedId = sanitizeBranchId(localStorage.getItem(ACTIVE_BRANCH_ID_KEY) || "");
  const branchId = urlBranch || storedId || "";

  if (urlBranch && urlBranch !== storedId) {
    try {
      localStorage.setItem(ACTIVE_BRANCH_ID_KEY, urlBranch);
      const cachedName = lookupBranchNameInCache(urlBranch);
      if (cachedName) {
        localStorage.setItem(ACTIVE_BRANCH_NAME_KEY, cachedName);
      }
    } catch {}
  }

  let branchName = "";
  try {
    branchName = (localStorage.getItem(ACTIVE_BRANCH_NAME_KEY) || "").trim();
  } catch {}

  if (!branchName && branchId) {
    branchName = lookupBranchNameInCache(branchId) || branchId;
  }

  return { branchId, branchName };
}

function getBranchSnapshotDocRef(branchId) {
  const cleanId = sanitizeBranchId(branchId);
  // مسار معزول لكل فرع داخل branches/{branchId}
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
    return parsed?.payload || null;
  } catch {
    return null;
  }
}

// تجميع البيانات القديمة لفرع الحصري (branch-1) فقط عند الحاجة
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

    return {
      source: "legacy_branch_1_migration",
      migratedAt: Date.now(),
      legacyData: collected
    };
  } catch {
    return null;
  }
}

export async function migrateLegacyDataToMainBranch(targetBranchId) {
  const cleanId = sanitizeBranchId(targetBranchId);
  // الترحيل مسموح فقط لفرع الحصري (branch-1)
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

// خرائط مستقلة لكل فرع لمنع تداخل الرفع عند التنقل السريع بين الفروع
const pushTimersByBranch = new Map();
const pendingPayloadsByBranch = new Map();

// رفع موفر يجمع التغييرات القريبة لكل فرع في طلب واحد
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

// جلب لمرة واحدة عند فتح الفرع أو عند المزامنة اليدوية
export async function pullBranchSnapshotFromCloud(branchId) {
  const cleanId = sanitizeBranchId(branchId || getActiveBranchContext().branchId);
  if (!cleanId) return null;

  let localSnap = readLocalBranchSnapshot(cleanId);

  // لو دخلنا على فرع الحصري (branch-1) ومفيش ليه لقطة بعد، نحاول نرحل القديم ليه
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
      if (data?.payload) {
        cacheBranchSnapshotLocally(cleanId, data.payload);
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
  sanitizeBranchId,
  resolveBranchIdFromInput,
  getActiveBranchContext,
  cacheBranchSnapshotLocally,
  readLocalBranchSnapshot,
  migrateLegacyDataToMainBranch,
  scheduleBranchCloudPush,
  flushBranchCloudPush,
  pullBranchSnapshotFromCloud
};
