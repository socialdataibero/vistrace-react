import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { describeType, humanizeError, humanizeShareError, joinSentences, typeFamily, type ErrorContext, type ErrorKind } from "./errorMessages";

const EVIDENCE =
  "Conversion Error: Could not convert string 'Counter-Strike 2' to INT64 when casting from source column name LINE 1: ...\" LEFT JOIN \"_node_015c13b4-492c-4614-b55f-84b6107e9100\" ON ...";

describe("humanizeError — evaluation evidence", () => {
  it("explains the failed join in plain Spanish and keeps the raw text", () => {
    const ctx: ErrorContext = { nodeType: "join", join: { leftColumn: "name", rightColumn: "game_id", rightType: "BIGINT" } };
    const human = humanizeError(`Error: ${EVIDENCE}`, ctx);
    expect(human.kind).toBe("conversion");
    expect(human.title).toBe(t("errors.conversion.joinTitle"));
    expect(human.detail).toContain("«Counter-Strike 2»");
    expect(human.detail).toContain("«name»");
    expect(human.detail).toContain("«game_id»");
    expect(human.detail).toContain("números enteros");
    expect(human.hint).toBe(t("errors.conversion.joinHint"));
    expect(human.raw).toBe(EVIDENCE);
    expect(`${human.title} ${human.detail} ${human.hint}`).not.toMatch(/_node_|LINE 1|INT64/);
  });

  it("still explains the join when the context has no columns", () => {
    const human = humanizeError(EVIDENCE, { nodeType: "join" });
    expect(human.title).toBe(t("errors.conversion.joinTitle"));
    expect(human.detail).toContain("«name»");
  });
});

const CASES: Array<[string, unknown, ErrorContext | undefined, ErrorKind, string]> = [
  ["conversion outside a join", "Conversion Error: Could not convert string 'abc' to DOUBLE", undefined, "conversion", t("errors.conversion.title")],
  ["type mismatch in a join", "Binder Error: Cannot compare values of type VARCHAR and type INTEGER", { nodeType: "join" }, "type-mismatch", t("errors.typeMismatch.joinTitle")],
  ["type mismatch elsewhere", "Binder Error: Cannot compare values of type VARCHAR and type DATE", undefined, "type-mismatch", t("errors.typeMismatch.title")],
  ["missing column", 'Binder Error: Referenced column "edad" not found in FROM clause!\nCandidate bindings: "edad_anos", "nombre"', undefined, "column", t("errors.column.title", { column: "edad" })],
  ["ambiguous column", 'Binder Error: Ambiguous reference to column name "id"', undefined, "ambiguous", t("errors.ambiguous.title", { column: "id" })],
  ["missing table", "Catalog Error: Table with name ventas does not exist!", undefined, "table", t("errors.table.title", { table: "ventas" })],
  ["other catalog error", "Catalog Error: Scalar Function with name foo does not exist!", undefined, "table", t("errors.table.genericTitle")],
  ["function argument types", "Binder Error: No function matches the given name and argument types 'sum(VARCHAR)'.", undefined, "function", t("errors.function.title", { fn: "Sumar" })],
  ["engine numeric aggregation", 'AVG requires a numeric column. "ciudad" is not numeric.', undefined, "function", t("errors.numericColumn.title", { column: "ciudad" })],
  ["GROUP BY", 'Binder Error: column "x" must appear in the GROUP BY clause or must be part of an aggregate function.', undefined, "group-by", t("errors.groupBy.title")],
  ["syntax", 'Parser Error: syntax error at or near "FORM"', undefined, "syntax", t("errors.syntax.title")],
  ["parentheses", "Unbalanced parentheses in query", undefined, "syntax", t("errors.parentheses.title")],
  ["single statement", "Only one SQL statement is allowed", undefined, "readonly", t("errors.singleStatement.title")],
  ["read only", "Only read-only queries (SELECT/WITH) are allowed", undefined, "readonly", t("errors.readOnly.title")],
  ["backend Spanish refusal", "Consulta no permitida: DROP", undefined, "permission", "Consulta no permitida: DROP"],
  ["date parsing", 'Invalid Input Error: Could not parse string "31/02/2024" according to format specifier "%Y"', undefined, "date", t("errors.date.title")],
  ["out of range", "Out of Range Error: Overflow in multiplication of INT32", undefined, "range", t("errors.range.title")],
  ["memory", "Out of Memory Error: could not allocate block", undefined, "memory", t("errors.memory.title")],
  ["join inputs", "Error: Join node requires two input connections", undefined, "input", t("errors.joinInputs.title")],
  ["no input", "Error: Table node requires an input connection", undefined, "input", t("errors.noInput.title")],
  ["upstream empty", "Error: Upstream node has no results", undefined, "input", t("errors.upstreamEmpty.title")],
  ["join columns", "Error: Join columns must be specified", undefined, "input", t("errors.joinColumns.title")],
  ["no table", "Error: No table selected", undefined, "input", t("errors.noTable.title")],
  ["no query", "Error: No SQL query provided", undefined, "input", t("errors.noQuery.title")],
  ["no code", "Error: No JavaScript code provided.", undefined, "input", t("errors.noCode.title")],
  ["SQL input variable", 'Error: Connect an input table first. "SELECT * FROM input" only works when this SQL node has an upstream table.', undefined, "input", t("errors.inputVariable.title")],
  ["JS input variable", 'Error: Connect a table first. The variable "input" is only available when this JavaScript node has an upstream connection.', undefined, "input", t("errors.inputVariable.title")],
  ["JS result", "Error: JavaScript nodes must return an array of objects.", undefined, "code", t("errors.jsResult.title")],
  ["JS row", "Error: JavaScript row 3 is not an object.", undefined, "code", t("errors.jsResult.title")],
  ["JS runtime error", "TypeError: rows.map is not a function", { nodeType: "javascript" }, "code", t("errors.jsError.title")],
  ["cycle", "Cycle detected in DAG", undefined, "cycle", t("errors.cycle.title")],
  ["network", new TypeError("Failed to fetch"), undefined, "network", t("errors.network.title")],
  ["401", "Error 401: /query", undefined, "session", t("errors.session.title")],
  ["session expired (Spanish)", "Tu sesión expiró. Vuelve a entrar desde Ibero Data para subir archivos.", undefined, "session", t("errors.session.title")],
  ["403", "Error 403", undefined, "permission", t("errors.permission.title")],
  ["404", "Error 404: /tables/x", undefined, "not-found", t("errors.notFound.title")],
  ["413", "Error: Error 413: /files/upload", undefined, "too-large", t("errors.tooLarge.title")],
  ["timeout", "Error 504: /query", undefined, "timeout", t("errors.timeout.title")],
  ["5xx", "Error 502: /query", undefined, "server", t("errors.server.title")],
  ["NestJS array message", { message: ["Only read-only queries are allowed", "x"] }, undefined, "readonly", t("errors.readOnly.title")],
  ["Spanish message passes through", "No se pudo cargar el canvas (500). Intenta de nuevo.", undefined, "unknown", "No se pudo cargar el análisis (500). Intenta de nuevo."],
  ["unknown English text", "Something odd happened", undefined, "unknown", t("errors.fallback.title")],
];

describe("humanizeError — pattern table", () => {
  it.each(CASES)("%s", (_name, error, ctx, kind, title) => {
    const human = humanizeError(error, ctx);
    expect(human.kind).toBe(kind);
    expect(human.title).toBe(title);
    expect(human.raw.length).toBeGreaterThan(0);
  });

  it("lists candidate columns when DuckDB suggests them", () => {
    const human = humanizeError('Referenced column "edad" not found\nCandidate bindings: "edad_anos", "nombre"');
    expect(human.detail).toContain("edad_anos, nombre");
  });

  it("does not treat JS-like errors as code errors outside JavaScript steps", () => {
    expect(humanizeError("TypeError: x is undefined").kind).toBe("unknown");
  });

  it("strips only the leading generic Error: prefix from raw", () => {
    expect(humanizeError(new Error("Error: Upstream node has no results")).raw).toBe("Upstream node has no results");
    expect(humanizeError(new TypeError("Failed to fetch")).raw).toBe("TypeError: Failed to fetch");
  });
});

describe("humanizeError — reviewer regressions", () => {
  it("does not take English DuckDB text with accented names for Spanish copy", () => {
    const missing = humanizeError('Binder Error: Table "t" does not have a column named "número"');
    expect(missing.kind).toBe("column");
    expect(missing.title).toBe(t("errors.column.title", { column: "número" }));

    const values = humanizeError('Binder Error: Values list "t" does not have a column named "año"');
    expect(values.kind).toBe("column");
    expect(values.title).toBe(t("errors.column.title", { column: "año" }));

    const cast = humanizeError("Conversion Error: Unimplemented type for cast (VARCHAR -> STRUCT(año INTEGER))");
    expect(cast.kind).toBe("unknown");
    expect(cast.title).toBe(t("errors.fallback.title"));

    const quoted = humanizeError('Something about "población" in the canvas');
    expect(quoted.title).toBe(t("errors.fallback.title"));
  });

  it("names the right join columns when a name has spaces", () => {
    const human = humanizeError(
      "Conversion Error: Could not convert string 'abc' to INT64 when casting from source column game title",
      { nodeType: "join", join: { leftColumn: "id", rightColumn: "game title", leftType: "BIGINT", rightType: "VARCHAR" } },
    );
    expect(human.detail).toBe(
      t("errors.conversion.joinDetail", { textColumn: "game title", value: "abc", otherColumn: "id", otherType: "números enteros" }),
    );
  });

  it("never interpolates an empty column name in the join copy", () => {
    const bare = humanizeError("Conversion Error: Could not convert string 'abc' to INT32", { nodeType: "join" });
    expect(bare.detail).toBe(t("errors.conversion.joinDetailNoColumn", { value: "abc", otherType: "números enteros" }));
    expect(bare.detail).not.toContain("«»");

    const byType = humanizeError("Conversion Error: Could not convert string 'abc' to INT32", {
      nodeType: "join",
      join: { leftColumn: "clave", rightColumn: "Nombre del juego", leftType: "INTEGER", rightType: "VARCHAR" },
    });
    expect(byType.detail).toContain("«Nombre del juego»");
    expect(byType.detail).toContain("«clave»");
  });

  it("explains JavaScript errors in Spanish and keeps the engine text only in raw", () => {
    const human = humanizeError("TypeError: Cannot read properties of undefined (reading 'x')", { nodeType: "javascript" });
    expect(human.detail).toBe(t("errors.jsError.typeDetail"));
    expect(`${human.title} ${human.detail} ${human.hint}`).not.toMatch(/Cannot read/);
    expect(human.raw).toContain("Cannot read properties");
  });

  it("lists candidate columns without internal step qualifiers", () => {
    const human = humanizeError(
      'Binder Error: Referenced column "pais" not found in FROM clause!\nCandidate bindings: "_node_015c13b4-492c.país", "año"',
    );
    expect(human.detail).toContain(t("errors.column.candidates", { list: "país, año" }));
    expect(human.detail).not.toMatch(/el paso anterior\.|_node_/);
  });
});

describe("type helpers", () => {
  it("groups DuckDB types into families", () => {
    expect(typeFamily("BIGINT")).toBe("integer");
    expect(typeFamily("INT64")).toBe("integer");
    expect(typeFamily("DOUBLE")).toBe("number");
    expect(typeFamily("DECIMAL(18,3)")).toBe("number");
    expect(typeFamily("VARCHAR")).toBe("text");
    expect(typeFamily("TIMESTAMP WITH TIME ZONE")).toBe("date");
    expect(typeFamily("BOOLEAN")).toBe("boolean");
    expect(typeFamily(undefined)).toBe("other");
    expect(describeType("INTEGER")).toBe("números enteros");
  });
});

describe("humanizeError: server texts shown as written", () => {
  const NAMES = [
    "ventas",
    "overflow",
    "timeout",
    "too large",
    "Forbidden",
    "Unauthorized",
    "does not exist",
    "Division by zero",
    "syntax error",
    "Catalog Error",
    "año «2024» \"x\" 'y'",
    "población_ñ",
    "a LINE 1: b",
    "a\n^\nb",
  ];
  const notFound = (name: string) => `No se encontró la tabla «${name}» entre las de tu cuenta. Revisa el nombre o súbela desde «Datos».`;
  const notAllowed = (name: string) => `El nombre de tabla «${name}» no está permitido. Usa otro nombre.`;
  const noResult = "El paso anterior no tiene resultado: ejecútalo o corrígelo primero.";
  const tooMany = "La consulta devuelve más de 10000 filas. Agrega un LIMIT o agrupa los datos.";
  const limit = "El límite no puede ser mayor que 10000.";
  const withPrefix = (text: string) => [text, `Error: ${text}`];

  it.each(NAMES)("table not found, name %s", (name) => {
    for (const input of withPrefix(notFound(name))) {
      const human = humanizeError(input, { nodeType: "sql" });
      expect(human.kind).toBe("table");
      expect(human.title).toBe(notFound(name));
      expect(human.hint).toBeUndefined();
      expect(human.detail).toBeUndefined();
      expect(human.raw).toBe(notFound(name));
    }
  });

  it.each(NAMES)("table name not allowed, name %s", (name) => {
    for (const input of withPrefix(notAllowed(name))) {
      const human = humanizeError(input);
      expect(human.kind).toBe("table");
      expect(human.title).toBe(notAllowed(name));
      expect(human.hint).toBeUndefined();
    }
  });

  it("previous step without result", () => {
    for (const input of withPrefix(noResult)) {
      const human = humanizeError(input);
      expect(human.kind).toBe("input");
      expect(human.title).toBe(noResult);
      expect(human.hint).toBeUndefined();
    }
  });

  it("limit texts", () => {
    for (const text of [tooMany, limit]) {
      for (const input of withPrefix(text)) {
        const human = humanizeError(input);
        expect(human.kind).toBe("unknown");
        expect(human.title).toBe(text);
        expect(human.hint).toBeUndefined();
      }
    }
  });

  it("replaces internal step names with the usual wording", () => {
    const human = humanizeError(notFound("_node_015c13b4-492c-4614-b55f-84b6107e9100"));
    expect(human.kind).toBe("table");
    expect(human.title).toBe(notFound(t("errors.previousStep")));
    expect(human.title).not.toMatch(/_node_/);
  });

  it("does not capture English errors that merely mention a table", () => {
    expect(humanizeError("Catalog Error: Table with name ventas does not exist!").title).toBe(t("errors.table.title", { table: "ventas" }));
    expect(humanizeError("Error 504: /query").kind).toBe("timeout");
  });
});

describe("humanizeError — technical details in Spanish", () => {
  it("shows a known engine message in Spanish with the original in parentheses", () => {
    const human = humanizeError("Upstream node has no results.", { nodeType: "javascript" });
    expect(human.raw).toBe("Upstream node has no results.");
    expect(human.technical).toBe(
      t("errors.technical.withOriginal", { message: t("errors.upstreamEmpty.title"), raw: "Upstream node has no results." }),
    );
    expect(human.technical).not.toMatch(/^Upstream/);
  });

  it("covers other fixed engine and server messages", () => {
    for (const raw of [
      "Join node requires two input connections",
      "No SQL query provided",
      "JavaScript nodes must return an array of objects.",
      "Only one SQL statement is allowed per query",
      "Only read-only queries (SELECT/WITH) are allowed",
      'SUM requires a numeric column. "nombre" is not numeric.',
    ]) {
      const human = humanizeError(raw);
      expect(human.technical).toContain(`(original: ${raw})`);
      expect(human.technical).not.toBe(raw);
    }
  });

  it("keeps the row number of a JavaScript row error", () => {
    expect(humanizeError("JavaScript row 3 is not an object.").technical).toContain("La fila 3 no es un objeto.");
  });

  it("separates the title from the detail with a line break", () => {
    const technical = humanizeError("JavaScript row 3 is not an object.").technical;
    expect(technical).toContain("devolver una lista de filas\nLa fila 3");
  });

  it("shows an unknown message exactly as it came", () => {
    for (const raw of ["Something odd happened in the engine", "Binder Error: Referenced column \"x\" not found", "Error 500"]) {
      expect(humanizeError(raw).technical).toBe(raw);
    }
  });
});

describe("humanizeError — read-only SQL error", () => {
  const SERVER = "Only read-only queries (SELECT/WITH) are allowed";
  const ctx = (sql: string): ErrorContext => ({ nodeType: "sql", sql });

  it("says the first word is not recognised and proposes the likely one", () => {
    const human = humanizeError(SERVER, ctx("SELEC * FROM entrada"));
    expect(human.title).toBe(t("errors.unknownStart.title"));
    expect(human.detail).toBe(t("errors.unknownStart.detail", { word: "SELEC" }));
    expect(human.hint).toBe(t("errors.unknownStart.hintSuggest", { suggestion: "SELECT" }));
  });

  it("shows the first word as the person wrote it; only the suggestion is in capitals", () => {
    const human = humanizeError(SERVER, ctx("xyz * from entrada"));
    expect(human.detail).toBe(t("errors.unknownStart.detail", { word: "xyz" }));
    const slip = humanizeError(SERVER, ctx("Selec * from entrada"));
    expect(slip.detail).toBe(t("errors.unknownStart.detail", { word: "Selec" }));
    expect(slip.hint).toBe(t("errors.unknownStart.hintSuggest", { suggestion: "SELECT" }));
  });

  it("proposes WITH for a swapped-letter slip, ignoring case, comments and parentheses", () => {
    expect(humanizeError(SERVER, ctx("-- nota\n(wiht a as (select 1) select * from a)")).hint).toBe(
      t("errors.unknownStart.hintSuggest", { suggestion: "WITH" }),
    );
  });

  it("asks to check the word when nothing looks like it", () => {
    const human = humanizeError(SERVER, ctx("hola mundo"));
    expect(human.title).toBe(t("errors.unknownStart.title"));
    expect(human.hint).toBe(t("errors.unknownStart.hint"));
  });

  it("keeps today's message for a write statement", () => {
    for (const sql of ["DELETE FROM entrada", "drop table x", "INSERT INTO t VALUES (1)"]) {
      const human = humanizeError(SERVER, ctx(sql));
      expect(human.title).toBe(t("errors.readOnly.title"));
      expect(human.hint).toBe(t("errors.readOnly.hint"));
    }
  });

  it("keeps today's message for valid read SQL the server does not accept", () => {
    for (const sql of ["PIVOT t ON a", "VALUES (1),(2)", "TABLE t", "unpivot t on a", "PREPARE q AS SELECT 1", "ANALYZE"]) {
      const human = humanizeError(SERVER, ctx(sql));
      expect(human.title).toBe(t("errors.readOnly.title"));
    }
  });

  it("keeps today's message for a misspelled write statement", () => {
    for (const sql of ["DELET FROM t", "updat t set a = 1", "DROPP TABLE t"]) {
      expect(humanizeError(SERVER, ctx(sql)).title).toBe(t("errors.readOnly.title"));
    }
  });

  it("keeps today's message when the first word is not plain ASCII letters or has one letter", () => {
    for (const sql of ["SÉLECT * FROM t", "* FROM t", "S * FROM t", "1 + 1"]) {
      expect(humanizeError(SERVER, ctx(sql)).title).toBe(t("errors.readOnly.title"));
    }
  });

  it("keeps today's message when the query text is not known", () => {
    expect(humanizeError(SERVER).title).toBe(t("errors.readOnly.title"));
    expect(humanizeError(SERVER, { nodeType: "sql" }).title).toBe(t("errors.readOnly.title"));
  });
});

describe("humanizeError — misspelled first word in a SQL step with an input", () => {
  // Real server answers when the step is connected: the frontend wraps the query in WITH "_node_…" AS (…).
  const server = (token: string) => `Consulta no permitida: syntax error at or near "${token}"`;
  const ctx = (sql: string): ErrorContext => ({ nodeType: "sql", sql });

  it("names the word and proposes SELECT, as without an input", () => {
    const human = humanizeError(server("SELEC"), ctx("SELEC * FROM input"));
    expect(human.title).toBe(t("errors.unknownStart.title"));
    expect(human.detail).toBe(t("errors.unknownStart.detail", { word: "SELEC" }));
    expect(human.hint).toBe(t("errors.unknownStart.hintSuggest", { suggestion: "SELECT" }));
  });

  it("shows the technical details in Spanish with the server's original, for a misspelled and a write word", () => {
    const misspelled = humanizeError(server("SELEC"), ctx("SELEC * FROM input"));
    expect(misspelled.technical).toBe(
      t("errors.technical.withOriginal", {
        message: `${t("errors.unknownStart.title")}\n${t("errors.unknownStart.detail", { word: "SELEC" })}`,
        raw: server("SELEC"),
      }),
    );
    const write = humanizeError(server("DROP"), ctx("DROP TABLE input"));
    expect(write.technical).toContain(t("errors.readOnly.title"));
    expect(write.technical).toContain(server("DROP"));
  });

  it("proposes WITH for «WIHT»", () => {
    const human = humanizeError(server("WIHT"), ctx("WIHT x AS (SELECT 1) SELECT * FROM x"));
    expect(human.hint).toBe(t("errors.unknownStart.hintSuggest", { suggestion: "WITH" }));
  });

  it("proposes nothing odd for «xyz»", () => {
    const human = humanizeError(server("xyz"), ctx("xyz"));
    expect(human.title).toBe(t("errors.unknownStart.title"));
    expect(human.detail).toBe(t("errors.unknownStart.detail", { word: "xyz" }));
    expect(human.hint).toBe(t("errors.unknownStart.hint"));
  });

  it("keeps the syntax message for an error elsewhere in the query", () => {
    const human = humanizeError(server("input"), ctx("SELECT * FORM input"));
    expect(human.title).toBe(t("errors.syntax.title"));
    expect(human.detail).toBe(t("errors.syntax.detail", { token: "input" }));
  });

  it("names «input» when the server points at the step's internal id", () => {
    const human = humanizeError(server('"_node_ab12cd"'), ctx("SELECT * FRM input"));
    expect(human.detail).toBe(t("errors.syntax.detail", { token: "input" }));
  });

  it("keeps the syntax message when the query text is not known", () => {
    expect(humanizeError(server("SELEC")).title).toBe(t("errors.syntax.title"));
    expect(humanizeError(server("SELEC"), { nodeType: "sql" }).title).toBe(t("errors.syntax.title"));
  });
});

describe("humanizeError — a parser error the server refuses as «Consulta no permitida»", () => {
  it("says an unfinished query is incomplete, in Spanish, without the account tables hint", () => {
    const human = humanizeError("Consulta no permitida: syntax error at end of input", { nodeType: "sql", sql: "SELECT (1" });
    expect(human.kind).toBe("syntax");
    expect(human.title).toBe(t("errors.syntax.title"));
    expect(human.detail).toBe(t("errors.syntax.incompleteDetail"));
    expect(human.hint).toBe(t("errors.syntax.incompleteHint"));
    expect(`${human.title} ${human.detail} ${human.hint}`).not.toMatch(/syntax|input|tablas de tu cuenta/i);
  });

  it("says the same for an unclosed quote", () => {
    const human = humanizeError("Consulta no permitida: unterminated quoted string at or near \"'abc\"");
    expect(human.detail).toBe(t("errors.syntax.incompleteDetail"));
  });

  it("names where it stopped when the server says so", () => {
    const human = humanizeError('Consulta no permitida: syntax error at or near "FORM"', { nodeType: "sql", sql: "SELECT * FORM t" });
    expect(human.title).toBe(t("errors.syntax.title"));
    expect(human.detail).toBe(t("errors.syntax.detail", { token: "FORM" }));
    expect(human.hint).toBe(t("errors.syntax.hint"));
  });

  it("treats any other parser message after the prefix as a writing error", () => {
    const human = humanizeError("Consulta no permitida: Parser Error: unexpected token");
    expect(human.kind).toBe("syntax");
    expect(human.hint).toBe(t("errors.syntax.hint"));
  });

  it("asks for a single query when the server refuses more than one statement", () => {
    const human = humanizeError("Consulta no permitida: una sola sentencia SQL por consulta");
    expect(human.title).toBe(t("errors.singleStatement.title"));
    expect(human.hint).toBe(t("errors.singleStatement.hint"));
  });

  it("keeps the account tables hint for a table or function the account may not use", () => {
    for (const raw of ["Consulta no permitida: read_csv", "Consulta no permitida: otra.main.ventas", "Consulta no permitida: DESCRIBE, SHOW o SUMMARIZE"]) {
      const human = humanizeError(raw);
      expect(human.kind).toBe("permission");
      expect(human.title).toBe(raw);
      expect(human.hint).toBe(t("errors.forbidden.hint"));
    }
  });
});

describe("humanizeError — write statement in a SQL step with an input", () => {
  // Real server answers when the step is connected (wrapped in WITH "_node_…" AS (…)).
  const ctx = (sql: string): ErrorContext => ({ nodeType: "sql", sql });

  it("says only reading is allowed for DELETE, INSERT and UPDATE", () => {
    const server = "Consulta no permitida: Only SELECT statements can be serialized to json!";
    for (const sql of ["DELETE FROM input", "INSERT INTO input VALUES (1)", "UPDATE input SET a = 1"]) {
      const human = humanizeError(server, ctx(sql));
      expect(human.title).toBe(t("errors.readOnly.title"));
      expect(human.hint).toBe(t("errors.readOnly.hint"));
      expect(human.technical).toContain("(original: Consulta no permitida: Only SELECT statements");
    }
  });

  it("says only reading is allowed for DROP, CREATE, ALTER and the like, which come back as a syntax error", () => {
    for (const word of ["DROP", "CREATE", "ALTER", "COPY", "PRAGMA"]) {
      const human = humanizeError(`Consulta no permitida: syntax error at or near "${word}"`, ctx(`${word.toLowerCase()} table input`));
      expect(human.title).toBe(t("errors.readOnly.title"));
      expect(human.hint).toBe(t("errors.readOnly.hint"));
    }
  });
});

describe("humanizeError — a file the server could not read", () => {
  // Real DuckDB texts: the .json one is the server's 400 answer to a broken upload; the CSV and Parquet ones come
  // from the same read_csv / read_parquet calls the server makes.
  const JSON_UPLOAD =
    'Invalid Input Error: Malformed JSON in file "./uploads/1797040589041-952e21d1-datos_429.json", at byte 2 in record/value 2: unexpected end of data. \n\nLINE 1: CREATE OR REPLACE TABLE "datos_429" AS SELECT * FROM read_json(\'./...\n                                                     ';
  const CSV_UPLOAD = [
    "Invalid Input Error: CSV Error on Line: 2",
    "Original Line: a,b",
    "Invalid unicode (byte sequence mismatch) detected. This file is not utf-8 encoded.",
    "",
    "  file = ./uploads/1732300000003-abc-malo.csv",
    "  date_format =  (Auto-Detected)",
    "  timestamp_format =  (Auto-Detected)",
  ].join("\n");
  const PARQUET_UPLOAD = "Invalid Input Error: File './uploads/1-x.parquet' too small to be a Parquet file";

  it("names the format and asks to check the file, not a date", () => {
    for (const [raw, format] of [[JSON_UPLOAD, "JSON"], [CSV_UPLOAD, "CSV"], [PARQUET_UPLOAD, "Parquet"]]) {
      const human = humanizeError(raw);
      expect(human.title).toBe(t("errors.fileRead.title", { format }));
      expect(human.hint).toBe(t("errors.fileRead.hint"));
    }
  });

  it("keeps the date message only for an Invalid Input Error about a date, a time or a type", () => {
    expect(humanizeError("Invalid Input Error: Failed to cast value to type TIMESTAMP").title).toBe(t("errors.date.title"));
    expect(humanizeError("Invalid Input Error: Unknown setting for something").title).toBe(t("errors.fallback.title"));
  });
});

describe("joinSentences", () => {
  it("puts a period after a title without one, and keeps the ones already there", () => {
    expect(joinSentences(t("errors.date.title"), t("errors.date.hint"))).toBe(`${t("errors.date.title")}. ${t("errors.date.hint")}`);
    expect(joinSentences("Ya termina.", "Sigue.")).toBe("Ya termina. Sigue.");
    expect(joinSentences("¿Quieres seguir?", undefined, "")).toBe("¿Quieres seguir?");
    expect(joinSentences("Se llama «x».", "Otra (nota).")).toBe("Se llama «x». Otra (nota).");
    expect(joinSentences("Termina en «x»", "Sigue")).toBe("Termina en «x». Sigue.");
  });
});

describe("humanizeShareError", () => {
  it("talks about the link, not about «este paso», for an error nothing recognises", () => {
    const message = humanizeShareError(new Error("Internal Server Error"));
    expect(message).toBe(t("shell.share.failedMessage"));
    expect(message).not.toMatch(/este paso|configuración/i);
  });

  it("keeps the clear texts for the connection and the server", () => {
    expect(humanizeShareError(new Error("Failed to fetch"))).toContain(t("errors.network.title"));
    expect(humanizeShareError(new Error("Error 500 al crear el enlace"))).toContain(t("errors.server.title"));
  });
});

describe("humanizeError — every «Consulta SQL» error carries a detail and a «Cómo resolverlo»", () => {
  const sql = { nodeType: "sql", sql: "SELECT 1" };
  // [name, raw, detail, hint] — literal Spanish, so a changed or emptied catalog text fails here.
  const cases: Array<[string, string, string, string]> = [
    ["write statement", "Only read-only queries (SELECT/WITH) are allowed", "no puede crear, cambiar ni borrar tablas", "Empieza la consulta con SELECT o WITH"],
    ["two queries", "Only one SQL statement is allowed", "Cada paso ejecuta una sola consulta", "Quita el punto y coma"],
    ["two queries, server words", "Consulta no permitida: una sola sentencia SQL por consulta", "Cada paso ejecuta una sola consulta", "Quita el punto y coma"],
    ["denied function", "Consulta no permitida: getenv", "una tabla, un esquema o una función que tu cuenta no puede usar", "Usa solo tablas de tu cuenta"],
    ["GROUP BY", 'Binder Error: column "x" must appear in the GROUP BY clause or must be part of an aggregate function.', "no está en el GROUP BY", "agrega la columna al GROUP BY"],
    ["out of range", "Out of Range Error: Overflow in multiplication of INT32", "fuera del rango", "Revisa divisiones entre cero"],
    ["input without an upstream table", 'Error: Connect an input table first. "SELECT * FROM input" only works when this SQL node has an upstream table.', "solo existe cuando este paso recibe datos", "Conecta una tabla a la entrada"],
  ];
  it.each(cases)("%s", (_name, raw, detail, hint) => {
    const human = humanizeError(raw, sql);
    expect(human.detail).toContain(detail);
    expect(human.hint).toContain(hint);
  });

  it("does not name a single cause for a range error that is not an overflow", () => {
    const human = humanizeError("Out of Range Error: Date out of range", sql);
    expect(human.detail).toContain("fuera del rango");
    expect(human.detail).not.toMatch(/hubo una división/);
  });
});
