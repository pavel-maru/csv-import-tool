(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CsvParser = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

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

  /**
   * Парсит CSV. Бросает UNCLOSED_QUOTE, если кавычка не закрыта к концу файла.
   */
  function parseCSV(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let line = 1;
    let openQuoteLine = 1;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      if (ch === "\n") line++;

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
        openQuoteLine = line;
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

    if (inQuotes) {
      const err = new Error(
        `Незакрытая кавычка — открыта на строке ${openQuoteLine}`
      );
      err.code = "UNCLOSED_QUOTE";
      throw err;
    }

    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }

    return rows.filter(r => r.some(v => v.trim() !== ""));
  }

  function escapeCSVField(value) {
    const s = String(value ?? "");
    return /[",\r\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCSV(headers, rows) {
    const lines = [headers, ...rows].map(r => r.map(escapeCSVField).join(","));
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  return { detectDelimiter, parseCSV, escapeCSVField, buildCSV };
});
