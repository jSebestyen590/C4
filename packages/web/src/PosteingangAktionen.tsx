import { notifications } from '@mantine/notifications';
import { useNavigate } from 'react-router-dom';
import type { PosteingangStatus } from '@c4/shared';
import { belegEntwurfPfad, usePosteingangAktion } from './finanzenDaten';
import { PosteingangGrundDialog } from './PosteingangGrundDialog';
import { fehlerAnzeigen } from './warenApi';

/** Take over, discard and reopen; shared by the Posteingang list and the detail page. */
export function usePosteingangEntscheidung() {
  const aktion = usePosteingangAktion();
  const navigate = useNavigate();
  const zumEntwurf = (r: unknown) => void navigate(belegEntwurfPfad((r as { id: string }).id));
  return {
    /** The running action (to show the spinner on the right button), else undefined. */
    laufend: aktion.isPending ? aktion.variables : undefined,
    uebernehmen: (id: string) =>
      aktion.mutate(
        { art: 'uebernehmen', id },
        {
          onSuccess: zumEntwurf,
          onError: (e) => fehlerAnzeigen(e, 'Das Übernehmen ist fehlgeschlagen.'),
        },
      ),
    /** Like `uebernehmen`, for a confirm dialog that shows the error itself. */
    uebernehmenImDialog: async (id: string) =>
      zumEntwurf(await aktion.mutateAsync({ art: 'uebernehmen', id })),
    entscheiden: async (id: string, art: 'verwerfen' | 'wieder-oeffnen', grund: string) => {
      await aktion.mutateAsync({ art, id, grund });
      notifications.show({
        color: 'green',
        message:
          art === 'verwerfen' ? 'Der Eingang wurde verworfen.' : 'Der Eingang ist wieder offen.',
      });
    },
  };
}

export function PosteingangVerwerfenDialog({
  status,
  onClose,
  onBestaetigt,
}: Readonly<{
  status: PosteingangStatus;
  onClose: () => void;
  onBestaetigt: (grund: string) => Promise<void>;
}>) {
  return (
    <PosteingangGrundDialog
      titel="Eingang verwerfen?"
      bestaetigenText="Verwerfen"
      schnellwahl
      hinweis={
        status === 'entwurf'
          ? 'Der übernommene Beleg-Entwurf wird verworfen. Mail und Datei bleiben im Archiv, du kannst den Eingang später wieder öffnen.'
          : 'Mail und Datei bleiben im Archiv, du kannst den Eingang später wieder öffnen.'
      }
      onClose={onClose}
      onBestaetigt={onBestaetigt}
    />
  );
}
