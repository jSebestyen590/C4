import { Alert, Button, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode, type SubmitEvent } from 'react';
import { pfad, teilbaumIds } from '@c4/shared';
import { fehlerText } from './warenApi';

export interface BaumKnoten {
  id: string;
  parentId: string | null;
  name: string;
  archiviert: boolean;
}

/** German names of a tree's nodes: `singular`/`plural` (Warengruppe/Warengruppen), `unter` (Untergruppe). */
export interface BaumTexte {
  singular: string;
  plural: string;
  /** Name of a child node, e.g. "Untergruppe". */
  unter: string;
  /** Grammatical gender of `singular`, for "Übergeordnete(r/s) …". */
  genus: 'm' | 'w' | 's';
}

/** What an extra field of the form reports: the field itself, whether it changed and how to save it. */
export interface BaumZusatzZustand {
  /** Rendered below the parent select; null when the field is not available (e.g. missing right). */
  feld: ReactNode;
  geaendert: boolean;
  /** Saves the extra value for the node `id`, after the node itself was saved. */
  speichern: (id: string) => Promise<void>;
}

/** Hook (one stable hook per tree) that owns the state of an extra form field. */
export type BaumZusatzHook = (a: {
  knoten?: BaumKnoten;
  parentId: string | null;
}) => BaumZusatzZustand;

const keinZusatz: BaumZusatzHook = () => ({
  feld: null,
  geaendert: false,
  speichern: async () => {},
});

const UEBERGEORDNET = { m: 'Übergeordneter', w: 'Übergeordnete', s: 'Übergeordnetes' } as const;

/** Create or edit (rename, move) a tree node. Mount it only while it should be open. */
export function BaumKnotenFormular({
  knoten,
  parentId,
  alle,
  texte,
  schema,
  speichern: speichernCall,
  useZusatz = keinZusatz,
  invalidieren,
  onClose,
}: Readonly<{
  /** Set when editing. */
  knoten?: BaumKnoten;
  /** Preselected parent of a new node. */
  parentId?: string | null;
  alle: BaumKnoten[];
  texte: BaumTexte;
  schema: {
    safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } };
  };
  speichern: (
    id: string | null,
    json: { name: string; parentId: string | null },
  ) => Promise<string | void>;
  /** Optional extra field saved after the node (see `BaumZusatzHook`). */
  useZusatz?: BaumZusatzHook;
  invalidieren: QueryKey;
  onClose: () => void;
}>) {
  const qc = useQueryClient();
  const [name, setName] = useState(knoten?.name ?? '');
  const [parent, setParent] = useState<string | null>(knoten?.parentId ?? parentId ?? null);
  const [fehler, setFehler] = useState<string | null>(null);
  // Set once a new node was created but a later step failed: a retry then edits it instead of creating a duplicate.
  const [angelegtId, setAngelegtId] = useState<string | null>(null);
  const zusatz = useZusatz({ knoten, parentId: parent });

  // Never itself or one of its descendants (that would form a cycle); archived ones cannot be chosen.
  const eltern = useMemo(() => {
    const gesperrt = new Set(knoten ? teilbaumIds(alle, knoten.id) : []);
    return alle
      .filter((g) => !gesperrt.has(g.id) && (!g.archiviert || g.id === parent))
      .map((g) => ({ value: g.id, label: pfad(alle, g.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'de'));
  }, [alle, knoten, parent]);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: { name: string; parentId: string | null }) => {
      try {
        const vorhanden = knoten?.id ?? angelegtId;
        const neu = await speichernCall(vorhanden, json);
        const id = vorhanden ?? neu ?? null;
        if (!vorhanden && id) setAngelegtId(id);
        if (id && zusatz.geaendert) await zusatz.speichern(id);
      } finally {
        await qc.invalidateQueries({ queryKey: invalidieren });
      }
    },
    onSuccess: () => onClose(),
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const eingabe = { name, parentId: parent };
    const parsed = schema.safeParse(eingabe);
    if (!parsed.success) return setFehler(parsed.error?.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(eingabe);
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={
        knoten || angelegtId
          ? `${texte.singular} bearbeiten`
          : parentId
            ? `${texte.unter} anlegen`
            : `${texte.singular} anlegen`
      }
    >
      <form onSubmit={onSubmit}>
        <Stack>
          <TextInput
            label="Name"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            data-autofocus
            error={fehler}
          />
          <Select
            label={`${UEBERGEORDNET[texte.genus]} ${texte.singular}`}
            placeholder="Keine (oberste Ebene)"
            searchable
            clearable
            nothingFoundMessage={`Keine ${texte.singular} gefunden`}
            data={eltern}
            value={parent}
            onChange={setParent}
          />
          {zusatz.feld}
          {speichern.isError && (
            <Alert color="red">{fehlerText(speichern.error, 'Speichern fehlgeschlagen.')}</Alert>
          )}
          <Button type="submit" loading={speichern.isPending}>
            {knoten || angelegtId ? 'Speichern' : 'Anlegen'}
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
