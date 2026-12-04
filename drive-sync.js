const EYDOO_DRIVE_CONFIG = {
  clientId: "994825293878-uaufn76prg7fpf43nn967nae8ca87o27.apps.googleusercontent.com",
  scope: "https://www.googleapis.com/auth/drive.file",
  fileName: "eydoo-system-backup.json",
  autoSaveDelayMs: 30000 // ينتظر 30 ثانية بعد آخر تغيير ويرفع نسخة تلقائية
};

let driveAccessToken = null;
let driveTokenClient = null;
let pendingTokenCallbacks = [];
let autoBackupTimer = null;
let hasPendingChanges = false;
let isUploadingBackup = false;
let lastSnapshotSignature = null;

function initDriveTokenClient() {
  if (
    !driveTokenClient &&
    typeof google !== "undefined" &&
    google.accounts &&
    google.accounts.oauth2
  ) {
    driveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: EYDOO_DRIVE_CONFIG.clientId,
      scope: EYDOO_DRIVE_CONFIG.scope,
      callback: (response) => {
        if (response && response.access_token) {
          driveAccessToken = response.access_token;
          const callbacks = [...pendingTokenCallbacks];
          pendingTokenCallbacks = [];
          callbacks.forEach((cb) => {
            try {
              cb(driveAccessToken);
            } catch (e) {
              console.error(e);
            }
          });
        } else {
          pendingTokenCallbacks = [];
        }
      }
    });
  }
}

function ensureDriveToken(callback, options = { silent: false }) {
  initDriveTokenClient();

  if (!driveTokenClient) {
    if (!options.silent) {
      alert("مكتبة Google غير محملة في هذا المتصفح، جرب تحديث الصفحة أو فتحها في Chrome.");
    }
    return;
  }

  if (driveAccessToken) {
    callback(driveAccessToken);
    return;
  }

  if (options.silent) {
    return;
  }

  pendingTokenCallbacks.push(callback);
  driveTokenClient.requestAccessToken({ prompt: "" });
}

function getAllLocalSystemData() {
  const backup = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("pos_")) {
      backup[k] = localStorage.getItem(k);
    }
  }
  return {
    system: "Eydoo-system",
    savedAt: new Date().toISOString(),
    data: backup
  };
}

function getDataSignature(dataObj) {
  return JSON.stringify(dataObj);
}

function applyRestoredLocalData(payload) {
  if (!payload || !payload.data || typeof payload.data !== "object") {
    throw new Error("صيغة ملف النسخة الاحتياطية غير صالحة");
  }

  // مسح مفاتيح pos القديمة أولاً حتى لا تبقى بيانات قديمة غير موجودة في النسخة
  const existingPosKeys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("pos_")) {
      existingPosKeys.push(k);
    }
  }
  existingPosKeys.forEach((k) => localStorage.removeItem(k));

  const keys = Object.keys(payload.data);
  keys.forEach((k) => {
    const val = payload.data[k];
    if (val === null || val === undefined) {
      localStorage.removeItem(k);
    } else if (typeof val === "string") {
      localStorage.setItem(k, val);
    } else {
      localStorage.setItem(k, JSON.stringify(val));
    }
  });

  lastSnapshotSignature = getDataSignature(payload.data);
  hasPendingChanges = false;
  return keys.length;
}

async function findEydooBackupFileId(token) {
  const q = encodeURIComponent(
    `name='${EYDOO_DRIVE_CONFIG.fileName}' and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error("فشل البحث في Drive: " + errText);
  }
  const result = await res.json();
  return result.files && result.files.length > 0 ? result.files[0].id : null;
}

async function runBackupProcess(options = { silent: false }) {
  if (isUploadingBackup) return;

  const snapshot = getAllLocalSystemData();
  const signature = getDataSignature(snapshot.data);

  if (options.silent && signature === lastSnapshotSignature) {
    hasPendingChanges = false;
    return;
  }

  ensureDriveToken(async (token) => {
    try {
      isUploadingBackup = true;
      const content = JSON.stringify(snapshot, null, 2);
      const existingFileId = await findEydooBackupFileId(token);

      const metadata = {
        name: EYDOO_DRIVE_CONFIG.fileName,
        mimeType: "application/json"
      };

      const formData = new FormData();
      formData.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
      formData.append("file", new Blob([content], { type: "application/json" }));

      const endpoint = existingFileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

      const method = existingFileId ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error("فشل الرفع: " + errText);
      }

      lastSnapshotSignature = signature;
      hasPendingChanges = false;

      if (!options.silent) {
        const billsLen = (snapshot.data.pos_monthly_bills || "").length;
        alert(`تم حفظ النسخة على Drive بنجاح!\nالتاريخ: ${snapshot.savedAt}\nحجم الفواتير: ${billsLen}`);
      } else {
        console.log("Eydoo Auto-Backup saved at:", snapshot.savedAt);
      }
    } catch (err) {
      if (!options.silent) {
        alert("خطأ أثناء الرفع: " + err.message);
      } else {
        console.warn("Eydoo Auto-Backup failed:", err.message);
      }
    } finally {
      isUploadingBackup = false;
    }
  }, options);
}

function scheduleAutoBackup() {
  hasPendingChanges = true;
  if (autoBackupTimer) {
    clearTimeout(autoBackupTimer);
  }
  autoBackupTimer = setTimeout(() => {
    runBackupProcess({ silent: true });
  }, EYDOO_DRIVE_CONFIG.autoSaveDelayMs);
}

// مراقبة تغييرات localStorage تلقائياً داخل نفس الصفحة
(function hookLocalStorageForAutoBackup() {
  const originalSetItem = localStorage.setItem.bind(localStorage);
  const originalRemoveItem = localStorage.removeItem.bind(localStorage);
  const originalClear = localStorage.clear.bind(localStorage);

  localStorage.setItem = function (key, value) {
    originalSetItem(key, value);
    if (typeof key === "string" && key.startsWith("pos_")) {
      scheduleAutoBackup();
    }
  };

  localStorage.removeItem = function (key) {
    originalRemoveItem(key);
    if (typeof key === "string" && key.startsWith("pos_")) {
      scheduleAutoBackup();
    }
  };

  localStorage.clear = function () {
    originalClear();
    scheduleAutoBackup();
  };

  window.addEventListener("load", () => {
    initDriveTokenClient();
    const initial = getAllLocalSystemData();
    lastSnapshotSignature = getDataSignature(initial.data);
  });
})();

window.uploadEydooBackup = function () {
  runBackupProcess({ silent: false });
};

window.restoreEydooBackup = function () {
  ensureDriveToken(async (token) => {
    try {
      const fileId = await findEydooBackupFileId(token);
      if (!fileId) {
        alert("لا يوجد ملف نسخة احتياطية على Google Drive في هذا الحساب!");
        return;
      }

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        const errText = await res.text();
        throw new Error("فشل التحميل: " + errText);
      }

      const payload = await res.json();
      const count = applyRestoredLocalData(payload);
      const billsLen = (localStorage.getItem("pos_monthly_bills") || "").length;

      alert(`تمت الاستعادة بنجاح!\nتاريخ النسخة: ${payload.savedAt || "غير محدد"}\nعدد العناصر: ${count}\nحجم الفواتير بعد الاستعادة: ${billsLen}`);
      window.location.href = window.location.pathname + "?restored=" + Date.now();
    } catch (err) {
      alert("خطأ أثناء الاستعادة: " + err.message);
    }
  }, { silent: false });
};
