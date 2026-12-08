import { MultiSelect } from '@mantine/core';
import type {
  ComboboxItem,
  MultiSelectProps,
  SelectProps,
  OptionsDropdownProps,
} from '@mantine/core';
import type { Mitglied, MitgliedStatus } from '@c4/shared';
import { ListenMultiSelect, ListenSelect } from './ListenSelect';
import { mitgliedOptionen } from './organisator';
import { StatusName } from './StatusAnzeige';

/** `email` is optional: embedded members (e.g. in minutes) do not carry one. */
type MitgliedDaten = Pick<Mitglied, 'sub' | 'username' | 'vorname' | 'nachname' | 'status'> & {
  email?: string | null;
};

type OptionRenderer = NonNullable<OptionsDropdownProps['renderOption']>;

/** `renderOption` showing each option bold in the status color of the member behind its value. */
export function mitgliedRenderOption(status: ReadonlyMap<string, MitgliedStatus>): OptionRenderer {
  return ({ option }) => {
    const s = status.get(option.value);
    return s ? <StatusName status={s}>{option.label}</StatusName> : <span>{option.label}</span>;
  };
}

type Zusatz = {
  mitglieder: MitgliedDaten[];
  /** Adjusts the generated options (extra entries, `disabled`, label suffixes). */
  optionenAendern?: (optionen: ComboboxItem[]) => ComboboxItem[];
};

function useOptionen({ mitglieder, optionenAendern }: Zusatz) {
  const status = new Map(mitglieder.map((m) => [m.sub, m.status]));
  const optionen: ComboboxItem[] = mitgliedOptionen(
    mitglieder.map((m) => ({ ...m, email: m.email ?? '' })),
  );
  return {
    data: optionenAendern ? optionenAendern(optionen) : optionen,
    renderOption: mitgliedRenderOption(status),
  };
}

/** Searchable member picker (by `sub`), options shown bold in the member's status color. */
export function MitgliedSelect({
  mitglieder,
  optionenAendern,
  ...props
}: Readonly<Omit<SelectProps, 'data' | 'renderOption'> & Zusatz>) {
  const { data, renderOption } = useOptionen({ mitglieder, optionenAendern });
  return (
    <ListenSelect
      size="md"
      placeholder="Mitglied wählen"
      searchable
      nothingFoundMessage="Kein Mitglied gefunden"
      {...props}
      data={data}
      renderOption={renderOption}
    />
  );
}

/**
 * Searchable multi member picker (values = `sub`), options in the status color. With a controlled
 * list (`dropdownOpened` given, e.g. from `useListeUmschalten`) the caller's list state is used.
 */
export function MitgliederMultiSelect({
  mitglieder,
  optionenAendern,
  schliessenNachWahl,
  ...props
}: Readonly<
  Omit<MultiSelectProps, 'data' | 'renderOption'> &
    Zusatz & {
      /** Close the list after every choice (only without a caller-controlled list). */
      schliessenNachWahl?: boolean;
    }
>) {
  const { data, renderOption } = useOptionen({ mitglieder, optionenAendern });
  const gemeinsam = {
    size: 'md',
    placeholder: 'Mitglieder wählen',
    searchable: true,
    nothingFoundMessage: 'Niemand gefunden',
    ...props,
    data,
    renderOption,
  } satisfies MultiSelectProps;
  if (props.dropdownOpened !== undefined) return <MultiSelect {...gemeinsam} />;
  return <ListenMultiSelect {...gemeinsam} schliessenNachWahl={schliessenNachWahl} />;
}
