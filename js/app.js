(() => {
  "use strict";

  /* ---------- Константы ---------- */
  const PREVIEW_ROWS = 5;
  const PROCESS_DELAY_MS = 1400;
  const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

  /* ---------- Ссылки на DOM ---------- */
  const fileInput    = document.getElementById("fileInput");
  const chooseBtn    = document.getElementById("chooseBtn");
  const fileNameEl   = document.getElementById("fileName");
  const runBtn       = document.getElementById("runBtn");
  const downloadBtn  = document.getElementById("downloadBtn");
  const statusEl     = document.getElementById("status");
  const previewHint  = document.getElementById("previewHint");
  const thead        = document.querySelector("#previewTable thead");
  const tbody        = document.querySelector("#previewTable tbody");

  /* ---------- Моковые данные ---------- */
  const MOCK = {
    headers: ["ID", "Клиент", "Email", "Сумма, ₽", "Дата"],
    rows: [
      ["1001", "ООО «Ромашка»", "orders@romashka.ru",    "12 400.00", "2024-05-12"],
      ["1002", "ИП Соколов",    "sokolov@mail.ru",       "3 800.00",  "2024-05-12"],
      ["1003", "АО «Вектор»",   "billing@vektor.io",     "56 900.50", "2024-05-13"],
      ["1004", "ООО «Лаванда»", "info@lavanda.ru",       "7 250.00",  "2024-05-13"],
      ["1005", "Петрова А. И.", "a.petrova@example.com", "980.00",    "2024-05-14"]
    ]
  };

  /* ---------- Состояние ---------- */
  let dataset = null;
  let busy = false;
  let currentFileName = "";

  /* ---------- Утилиты ---------- */
  const nextTick = () => new Promise(r => setTimeout(r, 0));

  function setStatus(state, text) {
    statusEl.dataset.state = state;
    statusEl.textContent = text;
  }

  function setHint(text) {
    previewHint.textContent = text;
  }

  function setUiLocked(locked) {
    busy = locked;
    chooseBtn.disabled = locked;
    fileInput.disabled = locked;
    runBtn.disabled = locked || !dataset;
  }

  function resetFilePicker() {
    // Позволяет повторно выбрать тот же файл — change сработает снова.
    fileInput.value = "";
  }

  function resetFileDisplay() {
    fileNameEl.textContent = "Файл не выбран";
    fileNameEl.classList.remove("has-file");
  }

  function resetPreviewToMock() {
    renderPreview(MOCK, "Пример данных — файл не загружен");
  }

  /* ---------- Парсинг ---------- */

  /**
   * Определяет разделитель по первой строке, игнорируя содержимое
   * в кавычках. Удвоенные "" внутри кавычек пропускаются.
   */
  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/)[0] || "";
    const counts = { ",": 0, ";": 0, "\t": 0 };
    let inQuotes = false;

    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') {
        if (inQuotes && firstLine[i + 1] === '"') { i++; continue; }
        inQuotes = !inQuotes;
        continue;
      }
      if (!inQuotes && ch in counts) counts[ch]++;
    }

    return Object.keys(counts).reduce((a, b) => (counts[b] > counts[a] ? b : a));
  }

  function parseCSV(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch !== "\r") {
        field += ch;
      }
    }

    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }

    return rows.filter(r => r.some(v => v.trim() !== ""));
  }

  /* ---------- Рендер ---------- */

  function renderPreview(data, hint) {
    thead.innerHTML = "";
    tbody.innerHTML = "";

    const headRow = document.createElement("tr");
    data.headers.forEach(h => {
      const th = document.createElement("th");
      th.textContent = h || "—";
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    const rows = data.rows.slice(0, PREVIEW_ROWS);

    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.className = "empty";
      td.colSpan = Math.max(data.headers.length, 1);
      td.textContent = "Нет строк для отображения";
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      rows.forEach(row => {
        const tr = document.createElement("tr");
        for (let i = 0; i < data.headers.length; i++) {
          const td = document.createElement("td");
          td.textContent = row[i] ?? "";
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
    }

    previewHint.textContent = hint;
  }

  /* ---------- Экспорт ---------- */

  function escapeCSVField(value) {
    const s = String(value ?? "");
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCSV(headers, rows) {
    const lines = [headers, ...rows].map(r => r.map(escapeCSVField).join(","));
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function downloadCSV() {
    if (!dataset) return;

    const csv = buildCSV(dataset.headers, dataset.rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    const base = (currentFileName || "result").replace(/\.csv$/i, "");
    a.download = `${base}_processed.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* ---------- События ---------- */

  chooseBtn.addEventListener("click", () => {
    if (busy) return;
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    // Защита от гонки: сюда теоретически можно попасть, если
    // системный диалог открылся до блокировки. Не игнорируем молча —
    // сбрасываем value, чтобы повторный выбор сработал.
    if (busy) { resetFilePicker(); return; }

    // Сброс downstream-состояния: старый dataset и старая кнопка скачивания
    // не должны пережить неудачную загрузку нового файла.
    dataset = null;
    downloadBtn.hidden = true;
    downloadBtn.disabled = true;

    currentFileName = file.name;
    fileNameEl.textContent = file.name;
    fileNameEl.classList.add("has-file");

    setUiLocked(true);
    setStatus("processing", "Чтение файла…");
    setHint("Читаю файл…");

    try {
      if (file.size > MAX_FILE_BYTES) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        throw new Error(`Файл ${mb} МБ превышает лимит 10 МБ`);
      }

      // Даём браузеру отрисовать статус перед тяжёлой синхронной работой.
      await nextTick();

      const text = await file.text();

      setStatus("processing", "Разбор CSV…");
      await nextTick();

      const delimiter = detectDelimiter(text);
      const rows = parseCSV(text, delimiter);

      if (rows.length === 0) throw new Error("Файл пуст");
      if (rows.length === 1) throw new Error("В файле только заголовок, нет данных");

      const headers = rows[0].map(h => h.trim());
      const body = rows.slice(1);
      dataset = { headers, rows: body };

      renderPreview(
        dataset,
        `Показаны первые ${Math.min(PREVIEW_ROWS, body.length)} из ${body.length} строк`
      );
      setStatus("ready", "Файл загружен");

    } catch (err) {
      dataset = null;
      currentFileName = "";
      resetFileDisplay();
      resetPreviewToMock();
      setStatus("error", "Ошибка чтения файла");
      setHint(err.message || "Не удалось прочитать CSV");

    } finally {
      resetFilePicker();
      setUiLocked(false);
    }
  });

  runBtn.addEventListener("click", async () => {
    if (!dataset || busy) return;

    setUiLocked(true);
    setStatus("processing", "Обработка…");

    // Заглушка вместо запроса к бэкенду.
    await new Promise(r => setTimeout(r, PROCESS_DELAY_MS));

    setUiLocked(false);
    setStatus("done", `Готово · ${dataset.rows.length} строк`);
    downloadBtn.hidden = false;
    downloadBtn.disabled = false;
    downloadBtn.focus();
  });

  downloadBtn.addEventListener("click", downloadCSV);

  /* ---------- Инициализация ---------- */
  resetPreviewToMock();
  setStatus("idle", "Файл не загружен");
})();
