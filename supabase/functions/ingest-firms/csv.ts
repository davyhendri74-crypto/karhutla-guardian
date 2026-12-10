// RFC 4180-oriented parser for provider CSV payloads.
// Handles quoted commas, escaped quotes, CRLF, and embedded newlines.
export function parseCsvLine(line: string): string[] {
  return parseCsv(line)[0] ? Object.values(parseCsv(line)[0]) : [];
}

export function parseCsv(csv: string): Record<string, string>[] {
  const input = csv.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let afterQuote = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; afterQuote = true; }
      } else field += ch;
      continue;
    }
    if (afterQuote && ch !== "," && ch !== "\r" && ch !== "\n" && ch !== " " && ch !== "\t") {
      throw new Error("Malformed CSV: unexpected character after closing quote.");
    }
    if (ch === '"' && field.length === 0 && !afterQuote) {
      quoted = true;
    } else if (ch === "," ) {
      row.push(field); field = ""; afterQuote = false;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(field); field = ""; afterQuote = false;
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error("Malformed CSV: unterminated quoted field.");
  if (field.length > 0 || row.length > 0 || afterQuote) {
    row.push(field);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }
  if (!rows.length) return [];

  const headers = rows[0].map((value) => value.trim());
  if (headers.some((value) => !value)) throw new Error("Malformed CSV: empty column name.");
  if (new Set(headers).size !== headers.length) throw new Error("Malformed CSV: duplicate column names.");
  if (!headers.includes("latitude") || !headers.includes("longitude")) {
    throw new Error("NASA FIRMS response is missing required latitude/longitude columns.");
  }

  return rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`Malformed CSV: row ${index + 2} has ${values.length} fields; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, i) => [header, values[i]]));
  });
}
