import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type SubmitEvent } from 'react';
import { privatpartyPersonEingabeSchema, type PrivatpartyPersonDto } from '@c4/shared';
import { useApi } from './api';
import { BestaetigenDialog } from './BestaetigenDialog';
import { privatpartysInvalidieren } from './privatpartyDaten';
import { useGeaendert } from './startwerte';
import { fehlerText, pruefen } from './warenApi';

/**
 * Creates a person (then `onGespeichert` gets the new id) or edits `person`. Closing with changed
 * inputs asks first; `onGeaendert` lets the page warn before it is left.
 */
export function PrivatpartyPersonFormular({
  person,
  onClose,
  onGespeichert,
  onGeaendert,
  vorgabe,
  seitenwarnungOffen = false,
}: Readonly<{
  person?: Pick<PrivatpartyPersonDto, 'id' | 'name' | 'email' | 'kontakt' | 'notizen'>;
  onClose: () => void;
  onGespeichert?: (id: string) => void;
  onGeaendert?: (geaendert: boolean) => void;
  /** Prefill of a new person, e.g. from the sender of a mail. */
  vorgabe?: { name?: string | null; email?: string | null };
  /** The page warning lies on top: Escape must only close that one. */
  seitenwarnungOffen?: boolean;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const [name, setName] = useState(person?.name ?? vorgabe?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? vorgabe?.email ?? '');
  const [kontakt, setKontakt] = useState(person?.kontakt ?? '');
  const [notizen, setNotizen] = useState(person?.notizen ?? '');
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [verwerfenFrage, setVerwerfenFrage] = useState(false);
  const geaendert = useGeaendert({ name, email, kontakt, notizen });
  useEffect(() => {
    onGeaendert?.(geaendert);
  }, [geaendert, onGeaendert]);
  // Gone together with the dialog, so the page no longer warns.
  useEffect(() => () => onGeaendert?.(false), [onGeaendert]);
  const schliessen = () => (geaendert ? setVerwerfenFrage(true) : onClose());

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    // The dialog may sit inside the page's form: events bubble through the portal.
    e.stopPropagation();
    const json = { name, email, kontakt, notizen };
    const parsed = privatpartyPersonEingabeSchema.safeParse(json);
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    setLaeuft(true);
    try {
      let id = person?.id ?? '';
      if (person) {
        await pruefen(await api.privatpartys.personen[':id'].$put({ param: { id }, json }));
      } else {
        const res = await api.privatpartys.personen.$post({ json });
        await pruefen(res);
        id = ((await res.json()) as { id: string }).id;
      }
      await privatpartysInvalidieren(qc);
      notifications.show({
        color: 'green',
        message: person ? 'Die Person wurde gespeichert.' : 'Die Person wurde angelegt.',
      });
      onGespeichert?.(id);
      onClose();
    } catch (err) {
      setFehler(fehlerText(err));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <>
      <Modal
        opened
        onClose={schliessen}
        closeOnEscape={!verwerfenFrage && !seitenwarnungOffen}
        title={person ? 'Person bearbeiten' : 'Person anlegen'}
      >
        <form onSubmit={(e) => void onSubmit(e)}>
          <Stack>
            <TextInput
              size="md"
              label="Name"
              required
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <TextInput
              size="md"
              label="E-Mail"
              type="email"
              description="Hierhin gehen Antworten, bis eine Mail von der Person eingegangen ist."
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
            />
            <TextInput
              size="md"
              label="Weitere Kontaktdaten"
              placeholder="z. B. Telefon, Instagram"
              value={kontakt}
              onChange={(e) => setKontakt(e.currentTarget.value)}
            />
            <Textarea
              size="md"
              label="Notizen"
              autosize
              minRows={2}
              value={notizen}
              onChange={(e) => setNotizen(e.currentTarget.value)}
            />
            {fehler && <Alert color="red">{fehler}</Alert>}
            <Group grow preventGrowOverflow={false}>
              <Button size="md" mih={42} variant="default" onClick={schliessen}>
                Abbrechen
              </Button>
              <Button size="md" mih={42} type="submit" loading={laeuft}>
                {person ? 'Speichern' : 'Anlegen'}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
      {verwerfenFrage && (
        <BestaetigenDialog
          titel="Eingabe verwerfen?"
          bestaetigenText="Verwerfen"
          onClose={() => setVerwerfenFrage(false)}
          onBestaetigt={async () => onClose()}
        >
          <Text>Du hast noch nicht gespeichert. Beim Schließen gehen deine Eingaben verloren.</Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
