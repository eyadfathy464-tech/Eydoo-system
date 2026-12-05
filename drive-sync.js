const EYDOO_DRIVE_CONFIG = {
  clientId: "994825293878-uaufn76prg7fpf43nn967nae8ca87o27.apps.googleusercontent.com",
  scope: "https://www.googleapis.com/auth/drive.file",
  fileName: "eydoo-system-backup.json",
  autoSaveDelayMs: 30000
};

let driveAccessToken = null;
let driveTokenClient = null;
let pendingTokenAction = null;
let isUploadingBackup = false;

function buildFreshTokenClient() {
  if (
    typeof google === "undefined" ||
    !google.accounts ||
    !google.accounts.oauth2
  ) {
    return null;
  }

  return google.accounts.oauth2.initTokenClient({
    client_id: EYDOO_DRIVE_CONFIG.clientId,
    scope: EYDOO_DRIVE_CONFIG.scope,
    callback: (response) => {
      console.log("Google OAuth Response:", response);

      if (!response || response.error) {
        const errMsg = response?.error_description || response?.error || "لم يتم منح صلاحية الدخول من Google";
        pendingTokenAction = null;
        alert("تعذر إتمام الربط مع Google Drive:\n" + errMsg);
        return;
      }

      if (!response.access_token) {
        pendingTokenAction = null;
        alert("لم يتم استلام رمز الوصول (Access Token) من Google.");
        return;
      }

      driveAccessToken = response.access_token;
      const action = pendingTokenAction;
      pendingTokenAction = null;

      if (typeof action === "function") {
        action(driveAccessToken);
      }
    },
    error_callback: (err) => {
      console.error("Google OAuth Error Callback:", err);
      pendingTokenAction = null;
      alert("حدث خطأ في نافذة Google:\n" + (err?.message || err?.type || JSON.stringify(err)));
    }
  });
}

function requestDriveAccess(actionCallback) {
  if (driveAccessToken) {
    actionCallback(driveAccessToken);
    return;
  }

  driveTokenClient = buildFreshTokenClient();
  if (!driveTokenClient) {
    alert("مكتبة Google غير محملة. تأكد من الاتصال بالإنترنت وأعد تحميل الصفحة.");
    return;
  }

  pendingTokenAction = actionCallback;
  driveTokenClient.requestAccessToken({ prompt: "select_account" });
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

async function findEydooBackupFileId(token) {
  const q = encodeURIComponent(
    `name='${EYDOO_DRIVE_CONFIG.fileName}' and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (res.status === 401 || res.status === 403) {
    driveAccessToken = null;
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`(${res.status}) ` + errText);
  }

  const result = await res.json();
  return result.files && result.files.length > 0 ? result.files[0].id : null;
}

window.uploadEydooBackup = function () {
  if (isUploadingBackup) {
    alert("جاري رفع النسخة حالياً...");
    return;
  }

  requestDriveAccess(async (token) => {
    try {
      isUploadingBackup = true;
      const snapshot = getAllLocalSystemData();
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
        throw new Error(`(${res.status}) ` + errText);
      }

      alert(`تم حفظ النسخة على Drive بنجاح!\nالتاريخ: ${snapshot.savedAt}`);
    } catch (err) {
      alert("فشل حفظ النسخة على Drive:\n" + err.message);
    } finally {
      isUploadingBackup = false;
    }
  });
};

window.restoreEydooBackup = function () {
  requestDriveAccess(async (token) => {
    try {
      const fileId = await findEydooBackupFileId(token);
      if (!fileId) {
        alert("لم يتم العثور على ملف نسخة احتياطية باسم " + EYDOO_DRIVE_CONFIG.fileName + " في هذا الحساب.");
        return;
      }

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`(${res.status}) ` + errText);
      }

      const payload = await res.json();
      if (!payload || !payload.data || typeof payload.data !== "object") {
        throw new Error("ملف النسخة الاحتياطية تالف أو صيغته غير صحيحة");
      }

      Object.keys(payload.data).forEach((k) => {
        const val = payload.data[k];
        if (val === null || val === undefined) {
          localStorage.removeItem(k);
        } else if (typeof val === "string") {
          localStorage.setItem(k, val);
        } else {
          localStorage.setItem(k, JSON.stringify(val));
        }
      });

      alert(`تمت الاستعادة بنجاح!\nتاريخ النسخة: ${payload.savedAt || "-"}`);
      window.location.reload();
    } catch (err) {
      alert("فشل استعادة النسخة من Drive:\n" + err.message);
    }
  });
};
