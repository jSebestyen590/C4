import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { IconCamera, IconCrop, IconRefresh, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BELEG_DATEI_MAX_BYTES } from '@c4/shared';
import {
  basisAusQuelle,
  quellGroesse,
  rahmenRechteck,
  scanOptik,
  type Abschnittsbild,
  type RelRechteck,
} from './scanLogik';
import { ZuschnittDialog } from './ZuschnittDialog';
import { ZuschnittEditor } from './ZuschnittEditor';
import { scanPdfErzeugen } from './scanPdf';

interface Abschnitt {
  id: number;
  /** Unedited base (colour, max 1400 px) and the optional crop relative to it. */
  basis: Abschnittsbild;
  basisUrl: string;
  zuschnitt: RelRechteck | null;
  /** Scan image derived from base + crop (shown and exported). */
  blob: Blob;
  url: string;
  breite: number;
  hoehe: number;
  zeit: Date;
}

interface Anzeige {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

let naechsteId = 1;

/**
 * Full-screen scanner for very long receipts: the camera takes one section at a time (manually
 * triggered), the result is ONE multi-page PDF (one page per section, nothing merged).
 */
export function BonScanner({
  opened,
  onClose,
  onFertig,
}: Readonly<{ opened: boolean; onClose: () => void; onFertig: (datei: File) => void }>) {
  // Mounted only while open, so every opening starts with a fresh state.
  return opened ? <ScannerModal onClose={onClose} onFertig={onFertig} /> : null;
}

function ScannerModal({
  onClose,
  onFertig,
}: Readonly<{ onClose: () => void; onFertig: (datei: File) => void }>) {
  const opened = true;
  const [abschnitte, setAbschnitte] = useState<Abschnitt[]>([]);
  const [phase, setPhase] = useState<'kamera' | 'vorschau'>('kamera');
  const [ansichtId, setAnsichtId] = useState<number | null>(null);
  const [uebersichtId, setUebersichtId] = useState<number | null>(null);
  const [zuschneidenId, setZuschneidenId] = useState<number | null>(null);
  const [ersetzenId, setErsetzenId] = useState<number | null>(null);
  const [bestaetigt, setBestaetigt] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [ohneKamera, setOhneKamera] = useState(() => !navigator.mediaDevices?.getUserMedia);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [anzeige, setAnzeige] = useState<Anzeige | null>(null);
  const behaelter = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dateiInput = useRef<HTMLInputElement>(null);
  const abschnitteRef = useRef<Abschnitt[]>([]);
  useEffect(() => {
    abschnitteRef.current = abschnitte;
  }, [abschnitte]);

  const urlsFreigeben = (liste: Abschnitt[]) =>
    liste.forEach((a) => {
      URL.revokeObjectURL(a.url);
      URL.revokeObjectURL(a.basisUrl);
    });

  // Camera: start when opened, stop on close/unmount; reset the state on every open.
  useEffect(() => {
    let beendet = false;
    let aktiv: MediaStream | null = null;
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        })
        .then((s) => {
          if (beendet) return s.getTracks().forEach((t) => t.stop());
          aktiv = s;
          setStream(s);
        })
        .catch(() => {
          if (!beendet) setOhneKamera(true);
        });
    }
    return () => {
      beendet = true;
      aktiv?.getTracks().forEach((t) => t.stop());
      setStream(null);
      urlsFreigeben(abschnitteRef.current);
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (video && el && stream) {
      el.srcObject = stream;
      void el.play().catch(() => undefined);
    }
  }, [video, stream]);

  // Guide frame in displayed pixels (the video uses object-fit: cover).
  const anzeigeBerechnen = useCallback(() => {
    const b = behaelter.current;
    if (!video || !b || !video.videoWidth) return setAnzeige(null);
    const cw = b.clientWidth;
    const ch = b.clientHeight;
    const s = Math.max(cw / video.videoWidth, ch / video.videoHeight);
    const ox = (cw - video.videoWidth * s) / 2;
    const oy = (ch - video.videoHeight * s) / 2;
    const r = rahmenRechteck(video.videoWidth, video.videoHeight);
    setAnzeige({ x: ox + r.x * s, y: oy + r.y * s, breite: r.breite * s, hoehe: r.hoehe * s });
  }, [video]);

  useEffect(() => {
    if (!video || !behaelter.current) return;
    const beobachter = new ResizeObserver(anzeigeBerechnen);
    beobachter.observe(behaelter.current);
    video.addEventListener('loadedmetadata', anzeigeBerechnen);
    anzeigeBerechnen();
    return () => {
      beobachter.disconnect();
      video.removeEventListener('loadedmetadata', anzeigeBerechnen);
    };
  }, [video, anzeigeBerechnen, phase]);

  const speichern = async (basis: Abschnittsbild) => {
    const bild = await scanOptik(basis, null);
    const neu: Abschnitt = {
      id: naechsteId++,
      basis,
      basisUrl: URL.createObjectURL(basis.blob),
      zuschnitt: null,
      ...bild,
      url: URL.createObjectURL(bild.blob),
      zeit: new Date(),
    };
    setAbschnitte((liste) => {
      const idx = ersetzenId === null ? -1 : liste.findIndex((a) => a.id === ersetzenId);
      if (idx < 0) return [...liste, neu];
      urlsFreigeben([liste[idx]!]);
      return liste.map((a, i) => (i === idx ? neu : a));
    });
    setErsetzenId(null);
  };

  const aufnehmen = async () => {
    if (!video || !video.videoWidth) return;
    setMeldung(null);
    try {
      await speichern(await basisAusQuelle(video, video.videoWidth, video.videoHeight, true));
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : 'Die Aufnahme ist fehlgeschlagen.');
    }
  };

  const ausDatei = async (datei: File | undefined) => {
    if (dateiInput.current) dateiInput.current.value = '';
    if (!datei) return;
    setMeldung(null);
    try {
      const bitmap = await createImageBitmap(datei, { imageOrientation: 'from-image' });
      const { w, h } = quellGroesse(bitmap);
      await speichern(await basisAusQuelle(bitmap, w, h, false));
      bitmap.close();
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : 'Das Foto konnte nicht gelesen werden.');
    }
  };

  const zuschneiden = async (id: number, zuschnitt: RelRechteck | null) => {
    const a = abschnitte.find((x) => x.id === id);
    setZuschneidenId(null);
    setUebersichtId(null);
    setBestaetigt(false);
    if (!a) return;
    setMeldung(null);
    try {
      const bild = await scanOptik(a.basis, zuschnitt);
      URL.revokeObjectURL(a.url);
      setAbschnitte((liste) =>
        liste.map((x) =>
          x.id === id ? { ...x, ...bild, zuschnitt, url: URL.createObjectURL(bild.blob) } : x,
        ),
      );
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : 'Das Zuschneiden ist fehlgeschlagen.');
    }
  };

  const loeschen = (id: number) => {
    const a = abschnitte.find((x) => x.id === id);
    if (a) urlsFreigeben([a]);
    setAbschnitte((liste) => liste.filter((x) => x.id !== id));
    setAnsichtId(null);
    if (ersetzenId === id) setErsetzenId(null);
  };

  const uebernehmen = async () => {
    setLaeuft(true);
    setMeldung(null);
    try {
      const datei = await scanPdfErzeugen(abschnitte);
      if (datei.size > BELEG_DATEI_MAX_BYTES) {
        setMeldung('Das PDF ist zu groß. Nimm weniger Abschnitte auf.');
        return;
      }
      onFertig(datei);
      onClose();
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : 'Das PDF konnte nicht erzeugt werden.');
    } finally {
      setLaeuft(false);
    }
  };

  const ansicht = abschnitte.find((a) => a.id === ansichtId) ?? null;
  const zuschneidenAbschnitt = abschnitte.find((a) => a.id === zuschneidenId) ?? null;
  const letzter = abschnitte.at(-1);
  const hinweis =
    abschnitte.length === 0
      ? 'Fang mit dem Anfang des Bons an und halte ihn im Rahmen.'
      : 'Schieb weiter, bis sich das eingeblendete Stück oben mit dem Bon deckt.';

  const miniaturen = (
    <ScrollArea type="never">
      <Group gap="xs" wrap="nowrap" py={4}>
        {abschnitte.map((a, i) => (
          <UnstyledButton
            key={a.id}
            onClick={() => setAnsichtId(a.id)}
            aria-label={`Abschnitt ${i + 1} ansehen`}
            style={{
              flex: '0 0 auto',
              position: 'relative',
              outline: a.id === ersetzenId ? '2px solid var(--mantine-color-orange-5)' : undefined,
            }}
          >
            <img
              src={a.url}
              alt={`Abschnitt ${i + 1}`}
              style={{
                height: 56,
                width: 42,
                objectFit: 'cover',
                display: 'block',
                borderRadius: 4,
              }}
            />
            <Text
              size="xs"
              c="white"
              style={{ position: 'absolute', left: 3, bottom: 1, textShadow: '0 0 3px #000' }}
            >
              {i + 1}
            </Text>
          </UnstyledButton>
        ))}
      </Group>
    </ScrollArea>
  );

  const kopf = (
    <Group justify="space-between" p="sm" wrap="nowrap">
      <Button variant="default" size="md" onClick={onClose}>
        Abbrechen
      </Button>
      <Button size="md" disabled={abschnitte.length === 0} onClick={() => setPhase('vorschau')}>
        Fertig ({abschnitte.length})
      </Button>
    </Group>
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      fullScreen
      withCloseButton={false}
      padding={0}
      transitionProps={{ transition: 'fade', duration: 100 }}
      aria-label="Langen Bon scannen"
      styles={{
        content: { height: '100dvh', display: 'flex', flexDirection: 'column' },
        body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
      }}
    >
      <Box
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          background: 'var(--mantine-color-dark-8)',
          color: 'white',
        }}
      >
        {phase === 'kamera' ? (
          <>
            {kopf}
            <Box
              ref={behaelter}
              style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}
            >
              {!ohneKamera && (
                <video
                  ref={(el) => {
                    videoRef.current = el;
                    setVideo(el);
                  }}
                  playsInline
                  muted
                  autoPlay
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              )}
              {!ohneKamera && anzeige && (
                <Box
                  style={{
                    position: 'absolute',
                    left: anzeige.x,
                    top: anzeige.y,
                    width: anzeige.breite,
                    height: anzeige.hoehe,
                    border: '2px solid var(--mantine-color-yellow-4)',
                    boxShadow: '0 0 0 100vmax rgba(0,0,0,0.45)',
                    pointerEvents: 'none',
                    overflow: 'hidden',
                  }}
                >
                  {letzter && (
                    <img
                      src={letzter.url}
                      alt=""
                      style={{
                        width: '100%',
                        height: '20%',
                        objectFit: 'cover',
                        objectPosition: 'bottom',
                        opacity: 0.4,
                        display: 'block',
                      }}
                    />
                  )}
                </Box>
              )}
              <Stack gap="xs" p="sm" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
                {ohneKamera ? (
                  <Alert color="yellow">
                    Kein Kamerazugriff – du nimmst jeden Abschnitt mit der Kamera-App auf.
                  </Alert>
                ) : (
                  <Text
                    size="sm"
                    ta="center"
                    style={{ textShadow: '0 0 4px #000', pointerEvents: 'none' }}
                  >
                    {hinweis}
                  </Text>
                )}
                {meldung && <Alert color="red">{meldung}</Alert>}
              </Stack>
            </Box>
            <Stack gap="xs" p="sm">
              {miniaturen}
              {ersetzenId !== null && (
                <Text size="xs" ta="center" c="orange.3">
                  Die nächste Aufnahme ersetzt Abschnitt{' '}
                  {abschnitte.findIndex((a) => a.id === ersetzenId) + 1}.
                </Text>
              )}
              <Group justify="center">
                {ohneKamera ? (
                  <>
                    <input
                      ref={dateiInput}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      hidden
                      aria-label="Abschnitt aufnehmen"
                      onChange={(e) => void ausDatei(e.currentTarget.files?.[0])}
                    />
                    <Button
                      size="md"
                      leftSection={<IconCamera size={20} />}
                      onClick={() => dateiInput.current?.click()}
                    >
                      Abschnitt aufnehmen
                    </Button>
                  </>
                ) : (
                  <ActionIcon
                    aria-label="Abschnitt aufnehmen"
                    onClick={() => void aufnehmen()}
                    disabled={!stream}
                    radius="xl"
                    size={72}
                    variant="white"
                    style={{ border: '4px solid var(--mantine-color-gray-5)' }}
                  >
                    <IconCamera size={32} />
                  </ActionIcon>
                )}
              </Group>
            </Stack>
          </>
        ) : (
          <>
            <Group justify="space-between" p="sm" wrap="nowrap">
              <Button
                variant="default"
                size="md"
                onClick={() => setPhase('kamera')}
                disabled={laeuft}
              >
                Zurück
              </Button>
              <Text fw={500}>{abschnitte.length} Abschnitte</Text>
            </Group>
            <ScrollArea style={{ flex: 1, minHeight: 0 }}>
              <Stack gap="xs" px="sm">
                {abschnitte.map((a, i) => (
                  <Box key={a.id}>
                    <Text size="xs" c="dimmed">
                      Abschnitt {i + 1} von {abschnitte.length}
                    </Text>
                    {a.id === uebersichtId ? (
                      <ZuschnittEditor
                        basisUrl={a.basisUrl}
                        start={a.zuschnitt}
                        onUebernehmen={(z) => void zuschneiden(a.id, z)}
                        onAbbrechen={() => setUebersichtId(null)}
                      />
                    ) : (
                      <>
                        <img
                          src={a.url}
                          alt={`Abschnitt ${i + 1}`}
                          style={{ width: '100%', display: 'block' }}
                        />
                        <Button
                          size="md"
                          variant="light"
                          fullWidth
                          mt={4}
                          leftSection={<IconCrop size={18} />}
                          disabled={laeuft || uebersichtId !== null}
                          onClick={() => setUebersichtId(a.id)}
                        >
                          Zuschneiden
                        </Button>
                      </>
                    )}
                  </Box>
                ))}
              </Stack>
            </ScrollArea>
            <Stack gap="sm" p="sm">
              {meldung && <Alert color="red">{meldung}</Alert>}
              <Checkbox
                checked={bestaetigt}
                onChange={(e) => setBestaetigt(e.currentTarget.checked)}
                label="Der Bon ist vollständig und lesbar (jede Zeile mindestens einmal zu sehen)."
                styles={{ label: { color: 'white' } }}
                disabled={laeuft}
              />
              <Button
                size="md"
                onClick={() => void uebernehmen()}
                disabled={!bestaetigt || abschnitte.length === 0}
                loading={laeuft}
                leftSection={laeuft ? <Loader size={16} /> : undefined}
              >
                Übernehmen
              </Button>
            </Stack>
          </>
        )}
      </Box>

      <Modal
        opened={ansicht !== null}
        onClose={() => setAnsichtId(null)}
        fullScreen
        title={`Abschnitt ${abschnitte.findIndex((a) => a.id === ansichtId) + 1}`}
        zIndex={400}
      >
        {ansicht && (
          <Stack gap="sm">
            <img src={ansicht.url} alt="Abschnitt" style={{ width: '100%', display: 'block' }} />
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <Button
                size="md"
                variant="light"
                leftSection={<IconRefresh size={18} />}
                onClick={() => {
                  setErsetzenId(ansicht.id);
                  setAnsichtId(null);
                  setPhase('kamera');
                }}
              >
                Neu aufnehmen
              </Button>
              <Button
                size="md"
                variant="light"
                leftSection={<IconCrop size={18} />}
                onClick={() => setZuschneidenId(ansicht.id)}
              >
                Zuschneiden
              </Button>
              <Button
                size="md"
                variant="light"
                color="red"
                leftSection={<IconTrash size={18} />}
                onClick={() => loeschen(ansicht.id)}
              >
                Löschen
              </Button>
            </SimpleGrid>
          </Stack>
        )}
      </Modal>
      {zuschneidenAbschnitt && (
        <ZuschnittDialog
          basisUrl={zuschneidenAbschnitt.basisUrl}
          start={zuschneidenAbschnitt.zuschnitt}
          onUebernehmen={(z) => void zuschneiden(zuschneidenAbschnitt.id, z)}
          onAbbrechen={() => setZuschneidenId(null)}
        />
      )}
    </Modal>
  );
}
