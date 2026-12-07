const EYDOO_DRIVE_CONFIG = {
  CLIENT_ID: "495051646674-1c2l1k567v4cuvbprq021u6c5j609sde.apps.googleusercontent.com",
  SCOPES: "https://www.googleapis.com/auth/drive.file",
  FILE_NAME: "eydoo-pos-backup.json",
  BACKUP_STORAGE_KEY: "eydoo_pos_local_backup_v1",
  PENDING_CLOUD_KEY: "eydoo_pos_pending_cloud_sync_v1"
};

let eydooTokenClient = null;
let eydooAccessToken = null;
let eydooPendingAction = null;

function ensureOfflineSafe() {
  if (!navigator.onLine) {
    localStorage.setItem(EYDOO_DRIVE_CONFIG.PENDING_CLOUD_KEY, "true");
    alert("لا يوجد اتصال بالإنترنت حالياً — تم تأكيد حفظ البيانات محلياً على الجهاز، ويمكنك مزامنتها مع Google Drive فور عودة الإنترنت.");
    return false;
  }
  return true;
}

function initEydooTokenClient() {
  if (eydooTokenClient) return true;
  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    alert("مكتبة تسجيل الدخول من Google غير متاحة حالياً بسبب ضعف أو انقطاع الإنترنت.");
    return false;
  }

  eydooTokenClient = google.accounts.oauth2.initTokenClient({
    client_id: EYDOO_DRIVE_CONFIG.CLIENT_ID,
    scope: EYDOO_DRIVE_CONFIG.SCOPES,
    callback: async (tokenResponse) => {
      if (tokenResponse && tokenResponse.access_token) {
        eydooAccessToken = tokenResponse.access_token;
        const action = eydooPendingAction;
        eydooPendingAction = null;
        if (action === "upload") {
          await performDriveUpload();
        } else if (action === "restore") {
          await performDriveRestore();
        }
      } else {
        alert("تعذر الحصول على صلاحية الوصول إلى Google Drive.");
      }
    }
  });

  return true;
}

function requestDriveAccess(action) {
  if (!ensureOfflineSafe()) return;
  eydooPendingAction = action;
  if (!initEydooTokenClient()) return;

  if (eydooAccessToken) {
    const nextAction = eydooPendingAction;
    eydooPendingAction = null;
    if (nextAction === "upload") {
      performDriveUpload();
    } else if (nextAction === "restore") {
      performDriveRestore();
    }
    return;
  }

  eydooTokenClient.requestAccessToken({ prompt: "consent" });
}

function collectCurrentSystemData() {
  if (typeof window.getEydooBackupPayload === "function") {
    return window.getEydooBackupPayload();
  }

  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (
      key.startsWith("pos_") ||
      key.startsWith("eydoo_")
    ) {
      data[key] = localStorage.getItem(key);
    }
  }
  return data;
}

function applyRestoredSystemData(restoredData) {
  if (!restoredData || typeof restoredData !== "object") {
    throw new Error("ملف النسخة الاحتياطية غير صالح.");
  }

  if (typeof window.applyEydooBackupPayload === "function") {
    window.applyEydooBackupPayload(restoredData);
    return;
  }

  Object.entries(restoredData).forEach(([key, value]) => {
    if (typeof value === "string") {
      localStorage.setItem(key, value);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  });
}

async function findExistingBackupFileId() {
  const query = encodeURIComponent(
    `name='${EYDOO_DRIVE_CONFIG.FILE_NAME}' and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`,
    {
      headers: {
        Authorization: `Bearer ${eydooAccessToken}`
      }
    }
  );

  if (!res.ok) {
    throw new Error("فشل البحث عن ملف النسخة الاحتياطية في Google Drive.");
  }

  const result = await res.json();
  return result.files && result.files.length > 0 ? result.files[0].id : null;
}

async function performDriveUpload() {
  if (!ensureOfflineSafe()) return;
  try {
    const payload = {
      app: "POS- E Y A D",
      exportedAt: new Date().toISOString(),
      data: collectCurrentSystemData()
    };

    localStorage.setItem(
      EYDOO_DRIVE_CONFIG.BACKUP_STORAGE_KEY,
      JSON.stringify(payload)
    );

    const fileId = await findExistingBackupFileId();
    const metadata = {
      name: EYDOO_DRIVE_CONFIG.FILE_NAME,
      mimeType: "application/json"
    };

    const formData = new FormData();
    formData.append(
      "metadata",
      new Blob([JSON.stringify(metadata)], { type: "application/json" })
    );
    formData.append(
      "file",
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    );

    const url = fileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
      : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";

    const method = fileId ? "PATCH" : "POST";

    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${eydooAccessToken}`
      },
      body: formData
    });

    if (!response.ok) {
      if (response.status === 401) {
        eydooAccessToken = null;
        requestDriveAccess("upload");
        return;
      }
      throw new Error("فشل رفع النسخة الاحتياطية إلى Google Drive.");
    }

    localStorage.removeItem(EYDOO_DRIVE_CONFIG.PENDING_CLOUD_KEY);
    alert("تم حفظ النسخة الاحتياطية بنجاح على Google Drive.");
  } catch (err) {
    alert(err.message || "حدث خطأ أثناء الحفظ على Google Drive.");
  }
}

async function performDriveRestore() {
  if (!ensureOfflineSafe()) return;
  try {
    const fileId = await findExistingBackupFileId();
    if (!fileId) {
      alert("لم يتم العثور على ملف نسخة احتياطية باسم eydoo-pos-backup.json على Google Drive.");
      return;
    }

    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      {
        headers: {
          Authorization: `Bearer ${eydooAccessToken}`
        }
      }
    );

    if (!response.ok) {
      if (response.status === 401) {
        eydooAccessToken = null;
        requestDriveAccess("restore");
        return;
      }
      throw new Error("فشل تحميل النسخة الاحتياطية من Google Drive.");
    }

    const fileContent = await response.json();
    const dataToRestore = fileContent && fileContent.data ? fileContent.data : fileContent;

    applyRestoredSystemData(dataToRestore);
    localStorage.setItem(
      EYDOO_DRIVE_CONFIG.BACKUP_STORAGE_KEY,
      JSON.stringify({
        app: "POS- E Y A D",
        restoredAt: new Date().toISOString(),
        data: dataToRestore
      })
    );
    localStorage.removeItem(EYDOO_DRIVE_CONFIG.PENDING_CLOUD_KEY);

    alert("تمت استعادة البيانات بنجاح.");
  } catch (err) {
    alert(err.message || "حدث خطأ أثناء الاستعادة من Google Drive.");
  }
}

window.uploadEydooBackup = function () {
  requestDriveAccess("upload");
};

window.restoreEydooBackup = function () {
  requestDriveAccess("restore");
};
