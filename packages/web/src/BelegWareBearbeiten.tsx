import { Alert, Modal } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { unwrap, useApi } from './api';
import { WareFormular } from './WareFormular';
import { useWarenStammdaten, warenKeys } from './warenDaten';

/**
 * "Ware bearbeiten" from a Beleg row or the "Ware zuordnen" dialog: the Ware form (modal) of an existing Ware,
 * mainly to add a Gebinde (button "Gebinde anlegen" in the form). Mount it only while open and outside the Beleg
 * `<form>` (events of a portal bubble through React parents).
 */
export function BelegWareBearbeiten({
  wareId,
  onGespeichert,
  onClose,
}: Readonly<{
  wareId: string;
  /** Called after the Ware was saved (lists are reloaded). */
  onGespeichert: (ware: { id: string; name: string }) => void;
  onClose: () => void;
}>) {
  const api = useApi();
  const stamm = useWarenStammdaten({ eigeneFehlermeldung: true });
  const ware = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: warenKeys.detail(wareId),
    queryFn: async () => unwrap(await api.waren[':id'].$get({ param: { id: wareId } })),
  });
  if (stamm.fehler || ware.isError)
    return (
      <Modal opened onClose={onClose} title="Ware bearbeiten">
        <Alert color="red">Die Ware konnte nicht geladen werden.</Alert>
      </Modal>
    );
  if (stamm.laedt || !ware.data) return null;
  return (
    <WareFormular
      ware={ware.data}
      warengruppen={stamm.warengruppen}
      gebinde={stamm.gebinde}
      onGespeichert={onGespeichert}
      onClose={onClose}
    />
  );
}
