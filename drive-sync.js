const EYDOO_DRIVE_CONFIG = {
  clientId: "994825293878-uaufn76prg7fpf43nn967nae8ca87o27.apps.googleusercontent.com",
  scope: "https://www.googleapis.com/auth/drive.file",
  fileName: "eydoo-system-backup.json"
};

let driveAccessToken = null;
let driveTokenClient = null;

function ensureDriveToken(callback) {
  if (!driveTokenClient) {
    driveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: EYDOO_DRIVE_CONFIG.clientId,
      scope: EYDOO_DRIVE_CONFIG.scope,
      callback: (response) => {
        if (response && response.access_token) {
          driveAccessToken = response.access_token;
          if (typeof callback === "function") callback(driveAccessToken);
        } else {
          alert("تعذر الحصول على صلاحية الدخول إلى Google Drive");
        }
      }
    });
  }

  if (driveAccessToken) {
    callback(driveAccessToken);
  } else {
    driveTokenClient.requestAccessToken({ prompt: "consent" });
  }
}

function getAllLocalSystemData() {
  const backup = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    backup[k] = localStorage.getItem(k);
  }
  return {
    system: "Eydoo-system",
    savedAt: new Date().toISOString(),
    data: backup
  };
}

function applyRestoredLocalData(payload) {
  if (!payload || !payload.data || typeof payload.data !== "object") return;
  Object.keys(payload.data).forEach((k) => {
    localStorage.setItem(k, payload.data[k]);
  });
}

async function findEydooBackupFileId(token) {
  const q = encodeURIComponent(
    `name='${EYDOO_DRIVE_CONFIG.fileName}' and mimeType='application/json' and trashed=false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error("فشل البحث عن ملف النسخة الاحتياطية في Drive");
  const result = await res.json();
  return result.files && result.files.length > 0 ? result.files[0].id : null;
}

window.uploadEydooBackup = function () {
  ensureDriveToken(async (token) => {
    try {
      const content = JSON.stringify(getAllLocalSystemData(), null, 2);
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

      if (!res.ok) throw new Error("فشل رفع النسخة الاحتياطية");
      alert("تم حفظ النسخة الاحتياطية على Google Drive بنجاح!");
    } catch (err) {
      alert("خطأ أثناء الرفع: " + err.message);
    }
  });
};

window.restoreEydooBackup = function () {
  ensureDriveToken(async (token) => {
    try {
      const fileId = await findEydooBackupFileId(token);
      if (!fileId) {
        alert("لا يوجد ملف نسخة احتياطية باسم eydoo-system-backup.json على Google Drive بعد.");
        return;
      }

      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error("فشل تحميل النسخة الاحتياطية");

      const payload = await res.json();
      applyRestoredLocalData(payload);
      if (typeof saveData === "function") {
        try { saveData(); } catch (_) {}
      }
      alert("تمت استعادة البيانات من Google Drive بنجاح! سيتم تحديث الصفحة.");
      location.reload();
    } catch (err) {
      alert("خطأ أثناء الاستعادة: " + err.message);
    }
  });
};
