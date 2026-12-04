const EYDOO_DRIVE_CONFIG = {
  clientId: "994825293878-uaufn76prg7fpf43nn967nae8ca87o27.apps.googleusercontent.com",
  scope: "https://www.googleapis.com/auth/drive.file",
  fileName: "eydoo-system-backup.json"
};

let driveAccessToken = null;
let driveTokenClient = null;

function ensureDriveToken(callback) {
  if (typeof google === "undefined" || !google.accounts || !google.accounts.oauth2) {
    alert("مكتبة Google غير محملة في هذا المتصفح، جرب تحديث الصفحة أو فتحها في Chrome.");
    return;
  }

  if (!driveTokenClient) {
    driveTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: EYDOO_DRIVE_CONFIG.clientId,
      scope: EYDOO_DRIVE_CONFIG.scope,
      callback: (response) => {
        if (response && response.access_token) {
          driveAccessToken = response.access_token;
          if (typeof callback === "function") callback(driveAccessToken);
        } else {
          alert("لم يتم منح صلاحية Google Drive: " + JSON.stringify(response));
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
  if (!payload || !payload.data || typeof payload.data !== "object") {
    throw new Error("صيغة ملف النسخة الاحتياطية غير صالحة");
  }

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

window.uploadEydooBackup = function () {
  ensureDriveToken(async (token) => {
    try {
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
        throw new Error("فشل الرفع: " + errText);
      }

      const billsLen = (snapshot.data.pos_monthly_bills || "").length;
      alert(`تم حفظ النسخة على Drive بنجاح!\nالتاريخ: ${snapshot.savedAt}\nحجم الفواتير: ${billsLen}`);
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
  });
};
