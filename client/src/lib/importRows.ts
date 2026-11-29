import type { ImportStudentRow, QuizDifficulty } from '@shared/types';
import { parseCsv } from './csv';

const HEADER_ALIASES: Record<string, 'fullName' | 'username' | 'email' | 'difficulty'> = {
  fullname: 'fullName',
  name: 'fullName',
  studentname: 'fullName',
  username: 'username',
  user: 'username',
  email: 'email',
  emailaddress: 'email',
  difficulty: 'difficulty',
  level: 'difficulty',
  tier: 'difficulty',
};

/** Accepts "Easy", "hard", "Intermediate" and so on, in any case. Blank means the default (Easy). */
export function normalizeDifficulty(value: string): QuizDifficulty | null | undefined {
  const text = value.trim().toUpperCase();
  if (!text) return undefined;
  return (['EASY', 'INTERMEDIATE', 'MEDIUM', 'HARD'] as const).find((tier) => tier === text) ?? null;
}

export interface ParsedImport {
  rows: ImportStudentRow[];
  /** Problems found before anything is sent, with the CSV line number. */
  problems: string[];
}

export const MAX_IMPORT_FILE_ROWS = 500;

/** Reads a CSV with a header row (full name, username, email, optional difficulty) into import rows. */
export function parseImportCsv(text: string): ParsedImport {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], problems: ['The file needs a header row and at least one student.'] };

  const headings = table[0].map((heading) => heading.toLowerCase().replace(/[^a-z]/g, ''));
  const columns = headings.map((heading) => HEADER_ALIASES[heading]);
  const missing = (['fullName', 'username', 'email'] as const).filter((key) => !columns.includes(key));
  if (missing.length > 0) {
    return { rows: [], problems: ['The header row must have these columns: full name, username, email (difficulty is optional).'] };
  }
  if (table.length - 1 > MAX_IMPORT_FILE_ROWS) {
    return { rows: [], problems: [`Import at most ${MAX_IMPORT_FILE_ROWS} students at a time.`] };
  }

  const rows: ImportStudentRow[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const get = (key: string): string => (cells[columns.indexOf(key as never)] ?? '').trim();
    const difficulty = normalizeDifficulty(get('difficulty'));
    const username = get('username').toLowerCase();
    if (!get('fullName') || !username || !get('email')) {
      problems.push(`Line ${line}: name, username and email are all required.`);
    } else if (difficulty === null) {
      problems.push(`Line ${line}: difficulty must be Easy, Intermediate, Medium or Hard.`);
    } else if (seen.has(username)) {
      problems.push(`Line ${line}: username "${username}" appears more than once.`);
    } else {
      seen.add(username);
      rows.push({ fullName: get('fullName'), username, email: get('email'), ...(difficulty ? { difficulty } : {}) });
    }
  });
  return { rows, problems };
}
