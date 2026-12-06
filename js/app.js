(() => {
  "use strict";

  const { detectDelimiter, parseCSV, buildCSV } = window.CsvParser;

  /* ---------- Константы ---------- */
  const PREVIEW_ROWS = 5;
  const PROCESS_DELAY_MS = 1400;
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const REVOKE_DELAY_MS = 1000;

  /* ---------- Ссылки на DOM ---------- */
  const fileInput    = document.getElementById("fileInput");
  const chooseBtn    = document.getElementById("chooseBtn");
  const fileNameEl   = document.getElementById("fileName");
  const runBtn       = document.getElementById("runBtn");
  const downloadBtn  = document.getElementById("downloadBtn");
  const statusEl     = document.getElementById("status");
  const previewHint  = document.getElementById("previewHint");
  const tableEl      = document.getElementById("previewTable");
  const thead        = tableEl.querySelector("thead");
  const tbody        = tableEl.querySelector("tbody");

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
    tableEl.setAttribute("aria-busy", locked ? "true" : "false");
  }

  function resetFilePicker() {
    fileInput.value = "";
  }

  function resetFileDisplay() {
    fileNameEl.textContent = "Файл не выбран";
    fileNameEl.classList.remove("has-file");
  }

  function resetPreviewToMock() {
    renderPreview(MOCK, "Пример данных — файл не загружен");
  }

  /**
   * Разделяет ошибки на три категории, чтобы статус-бейдж
   * не сваливал всё в одну «Ошибку чтения».
   */
  function classifyError(err) {
    if (err.code === "FILE_TOO_LARGE") return "Файл слишком большой";
    if (err.code === "UNCLOSED_QUOTE" || err.code === "EMPTY" || err.code === "HEADER_ONLY") {
      return "Ошибка в CSV";
    }
    return "Ошибка чтения файла";
  }

  /* ---------- Рендер ---------- */

  function renderPreview(data, hint) {
    thead.innerHTML = "";
    tbody.innerHTML = "";

    const headRow = document.createElement("tr");
    data.headers.forEach(h => {
      const th = document.createElement("th");
      th.scope = "col";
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

    // Safari/Chrome: revoke сразу после click иногда обрывает загрузку.
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  }

  /* ---------- События ---------- */

  chooseBtn.addEventListener("click", () => {
    if (busy) return;
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (busy) { resetFilePicker(); return; }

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
        const err = new Error(`Файл ${mb} МБ превышает лимит 10 МБ`);
        err.code = "FILE_TOO_LARGE";
        throw err;
      }

      await nextTick();
      const text = await file.text();

      setStatus("processing", "Разбор CSV…");
      setHint("Разбираю CSV…");
      await nextTick();

      const delimiter = detectDelimiter(text);
      const rows = parseCSV(text, delimiter);

      if (rows.length === 0) {
        const err = new Error("Файл пуст");
        err.code = "EMPTY";
        throw err;
      }
      if (rows.length === 1) {
        const err = new Error("В файле только заголовок, нет данных");
        err.code = "HEADER_ONLY";
        throw err;
      }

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
      setStatus("error", classifyError(err));
      setHint(err.message || "Не удалось прочитать CSV");

    } finally {
      resetFilePicker();
      setUiLocked(false);
      // После снятия disabled фокус потерян — возвращаем на кнопку,
      // с которой пользователь начал выбор файла.
      chooseBtn.focus();
    }
  });

  runBtn.addEventListener("click", async () => {
    if (!dataset || busy) return;

    setUiLocked(true);
    setStatus("processing", "Обработка…");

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
