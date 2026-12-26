export interface TeamRow {
  team: string;
  members: { name: string; email: string }[];
}

// Splits one CSV or tab-separated line. Handles "quoted, values" and doubled quotes.
function splitLine(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : ',';
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

// Rows copied from the sign-up spreadsheet: team, name 1, email 1, name 2, email 2.
// The second person is optional. A heading row is skipped.
export function parseTeams(text: string): TeamRow[] {
  return text.split(/\r?\n/).filter(l => l.trim()).map(splitLine)
    .filter((c, i) => !(i === 0 && !c.some(v => v.includes('@'))))
    .map(([team = '', name1 = '', email1 = '', name2 = '', email2 = '']) => ({
      team,
      members: [{ name: name1, email: email1 }, ...(name2 || email2 ? [{ name: name2, email: email2 }] : [])],
    }));
}
