/**
 * Where an invoice mail really goes. Fail-closed: only the environment `prod` sends to the entered addresses; in
 * every other case (dev, local, variable missing) To and CC become the mailbox address itself and the entered
 * addresses are kept for the header `X-C4-Umgeleitet-An` and the log.
 */
export interface VersandZiel {
  an: string[];
  cc: string[];
  /** The originally entered To and CC addresses, set only when redirected. */
  umgeleitetAn: string[] | null;
}

export function versandZiel(
  umgebung: string | undefined,
  postfachAdresse: string,
  an: readonly string[],
  cc: readonly string[],
): VersandZiel {
  if (umgebung === 'prod') return { an: [...an], cc: [...cc], umgeleitetAn: null };
  return { an: [postfachAdresse], cc: [], umgeleitetAn: [...an, ...cc] };
}
