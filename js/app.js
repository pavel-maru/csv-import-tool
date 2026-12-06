(() => {
  "use strict";

  /* ---------- Константы ---------- */
  const PREVIEW_ROWS = 5;
  const PROCESS_DELAY_MS = 1400;

  /* ---------- Ссылки на DOM ---------- */
  const fileInput   = document.getElementById("fileInput");
  const fileNameEl  = document.getElementById("fileName");
  const runBtn      = document.getElementById("runBtn");
  const statusEl    = document.getElementById("status");
  const previewHint = document.getElementById("previewHint");
  const thead       = document.querySelector("#previewTable thead");
  const tbody       = document.querySelector("#previewTable tbody");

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
  /** Текущий датасет: { headers: string[], rows: string[][] } | null */
  let dataset = null;
  /** Идёт ли обработка — блокирует повторные нажатия */
  let busy = false;

  /* ---------- Статус ---------- */
  function setStatus(state, text) {
    statusEl.dataset.state = state;
    statusEl.textContent = text;
  }

  /* ---------- Парсинг CSV ---------- */

  /**
   * Определяет разделитель по первой строке.
   * Поддерживает запятую, точку с запятой и табуляцию.
   */
  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/)[0] || "";
    const counts = { ",": 0, ";": 0, "\t": 0 };
    for (const ch of firstLine) {
      if (ch in counts) counts[ch]++;
    }
    return Object.keys(counts).reduce((a, b) => (counts[b] > counts[a] ? b : a));
  }

  /**
   * Упрощённый парсер CSV: поддерживает кавычки и экранирование "".
   * Возвращает массив строк, каждая строка — массив полей.
   * Полностью пустые строки отбрасываются.
   */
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

    // Заголовки
    const headRow = document.createElement("tr");
    data.headers.forEach(h => {
      const th = document.createElement("th");
      th.textContent = h || "—";
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    // Первые PREVIEW_ROWS строк данных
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

  /* ---------- Обработчик выбора файла ---------- */
  fileInput.addEventListener("change", async () => {
    if (busy) return;

    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    fileNameEl.textContent = file.name;
    fileNameEl.classList.add("has-file");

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

    // ЗАГЛУШКА: реальный запрос к бэкенду подставляется здесь.
    // Например:
    //   const form = new FormData();
    //   form.append("file", fileInput.files[0]);
    //   const resp = await fetch("/api/import", { method: "POST", body: form });
    //
    // Сейчас никакой файл не сохраняется — статус «Готово»
    // означает лишь, что имитация обработки завершилась.
    setTimeout(() => {
      busy = false;
      runBtn.disabled = false;
      setStatus("done", "Готово");
      previewHint.textContent = `Обработано строк: ${dataset.rows.length}`;
    }, PROCESS_DELAY_MS);
  });

  /* ---------- Инициализация ---------- */
  renderPreview(MOCK, "Пример данных — файл не загружен");
  setStatus("idle", "Файл не загружен");
})();
