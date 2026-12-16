// Readable JSON syntax errors: where the error is (line, column, the line itself) and the usual cause
// (a comma before } or ], a comment, single quotes, a missing comma).

/** Scan the text like JSON.parse and return { index, reason } at the first error, or null if it parses. */
export function locateJsonError(text) {
  let i = 0;
  const fail = (reason, at = i) => {
    throw Object.assign(new Error(reason), { index: at });
  };
  const ws = () => {
    while (i < text.length && /[ \t\r\n]/.test(text[i])) i += 1;
    if (text.startsWith('//', i) || text.startsWith('/*', i)) fail('JSON does not allow comments: move the note to a "comment" property, or delete it.');
  };
  const string = () => {
    if (text[i] === "'") fail('Texts and property names need double quotes ("…"), not single quotes.');
    if (text[i] !== '"') fail('Expected a text in double quotes.');
    const start = i;
    i += 1;
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\\') i += 1;
      else if (text[i] === '\n') fail('This text is not closed: a double quote is missing before the end of the line.', start);
      i += 1;
    }
    if (i >= text.length) fail('This text is not closed: a double quote is missing.', start);
    i += 1;
  };
  const value = () => {
    ws();
    const c = text[i];
    if (c === '{') return object();
    if (c === '[') return array();
    if (c === '"' || c === "'") return string();
    const literal = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?|true|false|null)/.exec(text.slice(i));
    if (literal) {
      i += literal[0].length;
      return undefined;
    }
    if (c === undefined) fail('The file ends too early: a value, a } or a ] is missing.');
    if (/[0-9.-]/.test(c)) fail('This number is not valid JSON (write 0.5, not .5 or 0,5).');
    return fail(`Unexpected "${c}": expected a value (a text in double quotes, a number, true, false, null, { } or [ ]).`);
  };
  const object = () => {
    i += 1;
    ws();
    if (text[i] === '}') { i += 1; return; }
    for (;;) {
      ws();
      if (text[i] === ',') fail('Two commas in a row: remove one.');
      if (text[i] === '}') fail('Remove the comma before this }: JSON does not allow a comma after the last property.', lastComma);
      if (/[A-Za-z_$]/.test(text[i] ?? '')) fail('Property names need double quotes: "name": value.');
      string();
      ws();
      if (text[i] !== ':') fail('A ":" is missing after the property name.');
      i += 1;
      value();
      ws();
      if (text[i] === ',') { lastComma = i; i += 1; continue; }
      if (text[i] === '}') { i += 1; return; }
      if (text[i] === undefined) fail('The file ends too early: a } is missing.');
      fail(text[i] === '"' ? 'A comma is missing between two properties.' : `Unexpected "${text[i]}": expected a comma or a }.`);
    }
  };
  const array = () => {
    i += 1;
    ws();
    if (text[i] === ']') { i += 1; return; }
    for (;;) {
      ws();
      if (text[i] === ',') fail('Two commas in a row: remove one.');
      if (text[i] === ']') fail('Remove the comma before this ]: JSON does not allow a comma after the last item.', lastComma);
      value();
      ws();
      if (text[i] === ',') { lastComma = i; i += 1; continue; }
      if (text[i] === ']') { i += 1; return; }
      if (text[i] === undefined) fail('The file ends too early: a ] is missing.');
      fail(/["{[\d-]/.test(text[i]) ? 'A comma is missing between two items.' : `Unexpected "${text[i]}": expected a comma or a ].`);
    }
  };
  let lastComma = 0;
  try {
    if (text.charCodeAt(0) === 0xfeff) i = 1;
    value();
    ws();
    if (i < text.length) fail('Unexpected text after the end of the JSON (an extra } or ]?).');
    return null;
  } catch (err) {
    if (err.index == null) throw err;
    return { index: err.index, reason: err.message };
  }
}

/** "line 12, column 5" plus the line before, the line itself and a caret under the error. */
export function describeJsonError(text) {
  const found = locateJsonError(text);
  if (!found) return null;
  const before = text.slice(0, found.index);
  const line = before.split('\n').length;
  const column = found.index - before.lastIndexOf('\n');
  const lines = text.split('\n');
  const width = String(line).length;
  const show = (n) => `${String(n).padStart(width)} | ${lines[n - 1]?.replace(/\r$/, '') ?? ''}`;
  const snippet = [line > 1 ? `  ${show(line - 1)}` : null, `> ${show(line)}`, `  ${' '.repeat(width)} | ${' '.repeat(Math.max(0, column - 1))}^`]
    .filter(Boolean).join('\n');
  return { line, column, reason: found.reason, snippet };
}
