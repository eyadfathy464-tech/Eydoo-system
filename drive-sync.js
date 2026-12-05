(() => {
  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
  const BACKUP_FILE_NAME = "pos_eyad_backup.json";
  const CLIENT_ID_STORAGE_KEY = "pos_eyad_google_client_id";
  const DEFAULT_CLIENT_ID = "994825293878-uaufn76prg7fpf43nn967nae8ca87o27.apps.googleusercontent.com";

  let tokenClient = null;
  let accessToken = null;
  let isBusy = false;

  function getClientId() {
    const saved = (localStorage.getItem(CLIENT_ID_STORAGE_KEY) || "").trim();
    if (saved) return saved;
    if (DEFAULT_CLIENT_ID && DEFAULT_CLIENT_ID.trim()) {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, DEFAULT_CLIENT_ID.trim());
      return DEFAULT_CLIENT_ID.trim();
    }
    const entered = prompt("أدخل Google OAuth Client ID الخاص بنظام POS- E Y A D لحفظ واستعادة النسخ على Google Drive:");
    if (entered && entered.trim()) {
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, entered.trim());
      return entered.trim();
    }
    return "";
  }

  function ensureTokenClient(callback) {
    const clientId = getClientId();
    if (!clientId) {
      alert("لم يتم إدخال Google Client ID بعد.");
      return;
    }
    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      alert("مكتبة Google Sign-In لم تُحمّل بعد. تأكد من الاتصال بالإنترنت وأعد المحاولة.");
      return;
    }

    if (!tokenClient) {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (tokenResponse) => {
          if (tokenResponse && tokenResponse.error) {
            alert("تعذر الحصول على صلاحية Google Drive: " + tokenResponse.error);
            return;
          }
          accessToken = tokenResponse.access_token;
          if (typeof callback === "function") callback(accessToken);
        }
      });
    }

    tokenClient.callback = (tokenResponse) => {
      if (tokenResponse && tokenResponse.error) {
        alert("تعذر الحصول على صلاحية Google Drive: " + tokenResponse.error);
        return;
      }
      accessToken = tokenResponse.access_token;
      if (typeof callback === "function") callback(accessToken);
    };

    tokenClient.requestAccessToken({ prompt: accessToken ? "" : "consent" });
  }

  function buildFullPayload() {
    if (typeof window.getEydooBackupPayload === "function") {
      return {
        app: "POS- E Y A D",
        version: "4.0",
        exportedAt: new Date().toISOString(),
        data: window.getEydooBackupPayload()
      };
    }

    const keys = [
      "pos_users", "pos_tables", "pos_menu", "pos_categories",
      "pos_customers", "pos_selected_customer_id", "pos_orders",
      "pos_check_requested_orders", "pos_multi_order_meta",
      "pos_delivery_counter", "pos_takeaway_counter",
      "pos_closed_bills", "pos_monthly_bills", "pos_cancelled_bills",
      "pos_deletion_logs", "pos_shift_history",
      "pos_closed_monthly_reports", "pos_expenses",
      "pos_partial_payments", "pos_table_timers", "pos_active_shift",
      "pos_branch_check_no", "pos_prep_batch_no"
    ];

    const data = {};
    keys.forEach((k) => {
      const raw = localStorage.getItem(k);
      if (raw !== null) {
        try {
          data[k] = JSON.parse(raw);
        } catch {
          data[k] = raw;
        }
      }
    });

    return {
      app: "POS- E Y A D",
      version: "4.0",
      exportedAt: new Date().toISOString(),
      data
    };
  }

  async function findBackupFileId(token) {
    const query = encodeURIComponent(`name='${BACKUP_FILE_NAME}' and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      throw new Error("فشل البحث عن ملف النسخة الاحتياطية على Drive");
    }
    const json = await res.json();
    return Array.isArray(json.files) && json.files.length > 0 ? json.files[0].id : null;
  }

  async function performUpload(token) {
    const payload = buildFullPayload();
    const jsonString = JSON.stringify(payload, null, 2);
    const existingFileId = await findBackupFileId(token);

    const metadata = {
      name: BACKUP_FILE_NAME,
      mimeType: "application/json"
    };

    const formData = new FormData();
    formData.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    formData.append("file", new Blob([jsonString], { type: "application/json" }));

    const url = existingFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

    const method = existingFileId ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });

    if (!res.ok) {
      throw new Error("فشل رفع النسخة الاحتياطية إلى Google Drive");
    }
  }

  async function performRestore(token) {
    const fileId = await findBackupFileId(token);
    if (!fileId) {
      alert("لا توجد نسخة احتياطية محفوظة باسم " + BACKUP_FILE_NAME + " على Google Drive.");
      return;
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      throw new Error("فشل تحميل ملف النسخة الاحتياطية من Drive");
    }

    const parsed = await res.json();
    const payloadData = parsed && parsed.data ? parsed.data : parsed;

    if (typeof window.applyEydooBackupPayload === "function") {
      window.applyEydooBackupPayload(payloadData);
    } else if (payloadData && typeof payloadData === "object") {
      Object.entries(payloadData).forEach(([k, v]) => {
        localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
      });
      location.reload();
      return;
    }

    alert("✓ تم استعادة النسخة الاحتياطية بنجاح");
  }

  window.uploadEydooBackup = function() {
    if (isBusy) return;
    ensureTokenClient(async (token) => {
      try {
        isBusy = true;
        await performUpload(token);
        alert("✓ تم حفظ النسخة الاحتياطية على Google Drive بنجاح");
      } catch (err) {
        alert("خطأ أثناء الحفظ على Drive: " + (err?.message || err));
      } finally {
        isBusy = false;
      }
    });
  };

  window.restoreEydooBackup = function() {
    if (isBusy) return;
    if (!confirm("هل تريد استعادة آخر نسخة احتياطية من Google Drive واستبدال البيانات الحالية؟")) {
      return;
    }
    ensureTokenClient(async (token) => {
      try {
        isBusy = true;
        await performRestore(token);
      } catch (err) {
        alert("خطأ أثناء الاستعادة من Drive: " + (err?.message || err));
      } finally {
        isBusy = false;
      }
    });
  };

  window.resetEydooDriveClientId = function() {
    localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    tokenClient = null;
    accessToken = null;
    alert("تم مسح Client ID المحفوظ. سيتم طلب إدخاله عند المزامنة القادمة.");
  };
})();
