(() => {
  "use strict";

  /* ---------- Константы ---------- */
  const PREVIEW_ROWS = 5;
  const PROCESS_DELAY_MS = 1400;

  /* ---------- Ссылки на DOM ---------- */
  const fileInput    = document.getElementById("fileInput");
  const fileNameEl   = document.getElementById("fileName");
  const runBtn       = document.getElementById("runBtn");
  const downloadBtn  = document.getElementById("downloadBtn");
  const statusEl     = document.getElementById("status");
  const previewHint  = document.getElementById("previewHint");
  const thead        = document.querySelector("#previewTable thead");
  const tbody        = document.querySelector("#previewTable tbody");

  /* ---------- Моковые данные, пока файл не загружен ---------- */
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
  let dataset = null;          // { headers, rows } | null
  let busy = false;            // блокировка повторных запусков
  let currentFileName = "";    // имя исходного файла для экспорта

  /* ---------- Статус ---------- */
  function setStatus(state, text) {
    statusEl.dataset.state = state;
    statusEl.textContent = text;
  }

  /* ---------- Парсинг CSV ---------- */

  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/)[0] || "";
    const counts = { ",": 0, ";": 0, "\t": 0 };
    for (const ch of firstLine) {
      if (ch in counts) counts[ch]++;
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

  /* ---------- Рендер таблицы ---------- */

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

  /* ---------- Экспорт CSV ---------- */

  /**
   * Экранирует одно поле по RFC 4180:
   * если внутри есть запятая, кавычка, перевод строки или ;
   * — оборачивает в кавычки и удваивает внутренние кавычки.
   */
  function escapeCSVField(value) {
    const s = String(value ?? "");
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /**
   * Собирает CSV-строку:
   * - BOM (\uFEFF) в начале — чтобы Excel корректно распознал UTF-8;
   * - CRLF между строками — для совместимости с Excel на Windows;
   * - завершающий перевод строки — по соглашению RFC 4180.
   */
  function buildCSV(headers, rows) {
    const lines = [headers, ...rows].map(r => r.map(escapeCSVField).join(","));
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  /**
   * Формирует Blob, создаёт временный <a download>,
   * инициирует скачивание и освобождает URL.
   */
  function downloadCSV() {
    if (!dataset) return;

    // Точка расширения: если нужно применить преобразования к dataset.rows
    // (фильтрация, нормализация, объединение колонок, обогащение и т.п.) —
    // делайте это здесь, до вызова buildCSV. Сейчас выгружается ровно то,
    // что было распарсено из исходного файла.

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

  /* ---------- Обработчик выбора файла ---------- */
  fileInput.addEventListener("change", async () => {
    if (busy) return;

    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    currentFileName = file.name;
    fileNameEl.textContent = file.name;
    fileNameEl.classList.add("has-file");

    // Сбрасываем результат предыдущей обработки
    downloadBtn.hidden = true;
    downloadBtn.disabled = true;

    try {
      const text = await file.text();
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
      runBtn.disabled = false;

    } catch (err) {
      dataset = null;
      runBtn.disabled = true;
      setStatus("error", "Ошибка чтения файла");
      previewHint.textContent = err.message || "Не удалось прочитать CSV";
    }
  });

  /* ---------- Обработчик запуска ---------- */
  runBtn.addEventListener("click", () => {
    if (!dataset || busy) return;

    busy = true;
    runBtn.disabled = true;
    setStatus("processing", "Обработка…");

    // Заглушка вместо запроса к бэкенду.
    setTimeout(() => {
      busy = false;
      runBtn.disabled = false;
      setStatus("done", "Готово");
      previewHint.textContent = `Обработано строк: ${dataset.rows.length}`;
      downloadBtn.hidden = false;
      downloadBtn.disabled = false;
    }, PROCESS_DELAY_MS);
  });

  /* ---------- Обработчик скачивания ---------- */
  downloadBtn.addEventListener("click", downloadCSV);

  /* ---------- Инициализация ---------- */
  renderPreview(MOCK, "Пример данных — файл не загружен");
  setStatus("idle", "Файл не загружен");
})();
