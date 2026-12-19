import { Alert, Button, Drawer, Group, Loader, Stack, Text } from '@mantine/core';
import { IconExternalLink, IconFileText } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { datumAnzeigen, datumBerlin, type ProtokollDto } from '@c4/shared';
import { protokollLink, useProtokoll } from '../protokollDaten';
import { useTabDrawer, useTabDrawerTiefe } from '../TabDrawer';
import { useProtokollBilder } from './bilderDaten';
import { bausteinParamLesen } from './bausteinListenLogik';
import { ProtokollBausteinAnsicht, bausteinFinden } from './ProtokollDokumentAnsicht';
import { useDokumentEingabe } from './useDokumentEingabe';

/** Query parameter that opens the drawer: `protokollId:bausteinId`. */
export const BAUSTEIN_PARAM = 'baustein';

function Inhalt({ dto, bausteinId }: Readonly<{ dto: ProtokollDto; bausteinId: string }>) {
  const bilder = useProtokollBilder(dto.id, dto.bilder);
  const eingabe = useDokumentEingabe(dto, dto.inhalt, dto.kopf, bilder);
  return (
    <>
      <Text c="dimmed" size="sm" mb="sm">
        {eingabe.sitzung.titel} · {datumAnzeigen(datumBerlin(eingabe.sitzung.beginn))}
      </Text>
      <ProtokollBausteinAnsicht eingabe={eingabe} bausteinId={bausteinId} />
    </>
  );
}

/**
 * Right-hand drawer with one Baustein of a protocol (decision or election), open while the query parameter
 * `baustein` is set. Its z-index sits below the `TabDrawer` (200), so "Protokoll öffnen" stacks the protocol above it
 * without touching the URL (a navigation of the main window would close the TabDrawer stack).
 */
export function BausteinDrawer({ titel }: Readonly<{ titel: string }>) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const tabDrawer = useTabDrawer();
  const tabTiefe = useTabDrawerTiefe();
  const ziel = bausteinParamLesen(params.get(BAUSTEIN_PARAM));
  const offen = ziel !== null;
  const q = useProtokoll(ziel?.protokollId);

  const schliessen = () => {
    // Opened by a push from the list: going back keeps the browser history clean.
    if ((location.state as { bausteinDrawer?: boolean } | null)?.bausteinDrawer) {
      void navigate(-1);
      return;
    }
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.delete(BAUSTEIN_PARAM);
        return n;
      },
      { replace: true },
    );
  };

  // Escape is handled here (not by Mantine): while a TabDrawer level is open above this drawer, it alone reacts. The
  // listener is registered in the capture phase and reads the stack depth from a ref, so it sees the state from
  // before the TabDrawer's own Escape handling closes its level.
  const tiefeRef = useRef(tabTiefe);
  useEffect(() => {
    tiefeRef.current = tabTiefe;
  });
  const schliessenRef = useRef(schliessen);
  useEffect(() => {
    schliessenRef.current = schliessen;
  });
  useEffect(() => {
    if (!offen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || tiefeRef.current > 0) return;
      schliessenRef.current();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [offen]);

  const pfad = ziel ? protokollLink(ziel.protokollId, ziel.bausteinId) : '';
  const protokollOeffnen = () => {
    if (tabDrawer) tabDrawer.oeffnen(pfad);
    else void navigate(pfad);
  };

  return (
    <Drawer
      opened={offen}
      onClose={schliessen}
      closeOnEscape={false}
      position="right"
      size="min(52rem, 100%)"
      zIndex={190}
      padding="sm"
      title={titel}
    >
      {offen && (
        <Stack gap="sm">
          {q.data && bausteinFinden(q.data.inhalt, ziel.bausteinId) && (
            <Group gap="xs">
              <Button
                size="md"
                variant="default"
                leftSection={<IconFileText size={18} />}
                onClick={protokollOeffnen}
              >
                Protokoll öffnen
              </Button>
              <Button
                size="md"
                variant="default"
                component="a"
                href={`${import.meta.env.BASE_URL}${pfad.replace(/^\//, '')}`}
                target="_blank"
                rel="noopener"
                leftSection={<IconExternalLink size={18} />}
              >
                In neuem Tab
              </Button>
            </Group>
          )}
          {q.isPending && <Loader size="sm" aria-label="Protokoll wird geladen" />}
          {q.isError && <Alert color="red">Das Protokoll konnte nicht geladen werden.</Alert>}
          {q.data &&
            (bausteinFinden(q.data.inhalt, ziel.bausteinId) ? (
              <Inhalt dto={q.data} bausteinId={ziel.bausteinId} />
            ) : (
              <Text c="dimmed">Baustein nicht gefunden.</Text>
            ))}
        </Stack>
      )}
    </Drawer>
  );
}
