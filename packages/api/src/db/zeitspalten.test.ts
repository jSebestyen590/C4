import { getTableColumns } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { benachrichtigungVerlauf, umfragen } from './schema';

// DB now() has microseconds, the page cursor only milliseconds: both columns need a JS default.
describe('Cursor-Zeitspalten', () => {
  it.each([
    ['benachrichtigungVerlauf.erstellt', getTableColumns(benachrichtigungVerlauf).erstellt],
    ['umfragen.erstelltAm', getTableColumns(umfragen).erstelltAm],
  ])('%s has a JS default returning a Date', (_name, spalte) => {
    expect(spalte.defaultFn?.()).toBeInstanceOf(Date);
  });
});
