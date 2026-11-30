import type { SelectProps } from '@mantine/core';
import type { Mitglied } from '@c4/shared';
import { ListenSelect } from './ListenSelect';
import { mitgliedOptionen } from './organisator';
import { StatusName } from './StatusAnzeige';

/** Searchable member picker (by `sub`), options shown bold in the member's status color. */
export function MitgliedSelect({
  mitglieder,
  ...props
}: Readonly<
  Omit<SelectProps, 'data' | 'renderOption'> & {
    mitglieder: Pick<Mitglied, 'sub' | 'username' | 'vorname' | 'nachname' | 'email' | 'status'>[];
  }
>) {
  const status = new Map(mitglieder.map((m) => [m.sub, m.status]));
  return (
    <ListenSelect
      size="md"
      placeholder="Mitglied wählen"
      searchable
      nothingFoundMessage="Kein Mitglied gefunden"
      {...props}
      data={mitgliedOptionen(mitglieder)}
      renderOption={({ option }) => {
        const s = status.get(option.value);
        return s ? <StatusName status={s}>{option.label}</StatusName> : <span>{option.label}</span>;
      }}
    />
  );
}
