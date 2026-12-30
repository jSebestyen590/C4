# Querschnittsthemen

Was für alle Features gilt: Anmeldung, Rechteberechnung, Fehlerantworten und der Umgang mit DSQL-Konflikten.

## Überblick

Was für alle Features gilt: Anmeldung über die Cognito Managed Login (Code-Flow, `packages/web/src/auth.tsx`), Prüfung des Access-Tokens im API-Gateway-Authorizer und in `packages/api/src/auth.ts`, die Berechnung der Rechte, die Fehlerantworten und der Umgang mit DSQL-Konflikten. Dazu kommen PWA-Icons und der Offline-Hinweis. Öffentlich ohne Authorizer sind nur wenige Routen wie `GET /api/health`.

Abschnitte: Auth-Modell, Rechteberechnung, Routen und Routentests, Fehler-Mapping, DSQL-Wiederholung, Routen im Web, Fehler im Web (Mutationen und Abfragen), Query-Keys (Web), Wiederkehrende Helfer im Web, PWA: Icons und Offline-Hinweis

## Auth-Modell

- **Anmeldung:** Cognito Managed Login mit Code-Flow (`oidc-client-ts`, `packages/web/src/auth.tsx`). Das Web hält den Access-Token
  im `localStorage` und erneuert ihn mit dem Refresh-Token automatisch vor Ablauf (`automaticSilentRenew`).
  Wer einen Link ohne Anmeldung öffnet, landet nach dem Login wieder auf der aufgerufenen Seite (OIDC-`state`, geprüft in `ruecksprung.ts`).
- **Token-Laufzeiten** (`infra/modules/app/main.tf`): Access- und ID-Token 60 Minuten, Refresh-Token 30 Tage (jede Erneuerung
  liefert einen neuen Refresh-Token).
- **Prüfung:** Der API-Gateway-Authorizer (JWT) und `authenticate` in `packages/api/src/auth.ts` prüfen den **Access-Token**
  (`createCognitoVerifier`: Signatur, Issuer, `token_use = access`, `client_id`). Öffentlich ohne Authorizer sind nur
  `GET /api/health`, `GET /api/kalender/feed/:token` und `GET /api/vcard/:token/:datei`.
- **Default-Deny:** `createApp` (`app.ts`) hängt vor alle Routen ein Middleware, das `authenticate` verlangt, außer für die
  Allowlist `OEFFENTLICH` (`/api/health`, `/api/kalender/feed/`, `/api/vcard/`). Auch unbekannte Pfade liefern ohne Token 401.
  Die per-Route-`auth` bleibt (sie hält die Typen des Web-Clients), überspringt sich aber, wenn der Nutzer schon gesetzt ist;
  das Profil wird also nur einmal geladen. Eine neue öffentliche Route muss in `OEFFENTLICH` **und** als Route ohne Authorizer
  im API Gateway stehen; der Test in `app.test.ts` prüft alle registrierten Routen.
- **Health:** `GET /api/health` antwortet öffentlich mit `{ ok: true }` ohne Datenbankzugriff. Die DB-Prüfung ist das
  Lambda-Event `{ "c4": "health" }` (`lambda.ts`, ruft `pingDb`, wirft bei Fehler); der Deploy ruft es per `aws lambda invoke` auf.
- **Gruppen:** Die Cognito-Gruppen stehen im Claim `cognito:groups` des Access-Tokens. Es gibt nur die Gruppe `admin`
  (`ROLES` in `packages/shared/src/roles.ts`). Die API liest die Gruppen **aus dem Token, nicht aus Cognito**: Wer aus der
  Gruppe entfernt wird, behält die Admin-Rechte, bis der Token abläuft (bis zu 60 Minuten; `setGroups` in `admin.ts` meldet
  niemanden ab). Status und Posten sind davon nicht betroffen, sie kommen bei jedem Request aus der Datenbank. Offener Punkt:
  [Issue 37](https://github.com/jSebestyen590/C4/issues/37).
- **Deaktivierte Konten:** `authenticate` antwortet mit 403 `{ error, deaktiviert: true }`, wenn die Profilzeile deaktiviert ist
  (der Access-Token bliebe sonst noch bis zu eine Stunde gültig). Das Web ersetzt dann die App durch die Sperrseite
  (`kontoDeaktiviert` in `api.ts`).
- **401 im Web:** `useApi` (`packages/web/src/api.ts`) erneuert bei 401 einmal den Token (parallele Anfragen teilen sich eine
  Erneuerung) und wiederholt die Anfrage. Lehnt Cognito die Erneuerung ab (Refresh-Token abgelaufen oder widerrufen) oder fehlt der
  Refresh-Token, entfernt `auth.tsx` den gespeicherten Benutzer; `Protected` leitet dann zur Anmeldung weiter. Höchstens einmal je
  30 Sekunden, damit kein Redirect-Loop entsteht. Netzwerkfehler melden nur `null` und lassen die Sitzung bestehen.

## Rechteberechnung

`authenticate` berechnet bei jedem Request `permissionsFor(groups, status, extra)` (`packages/shared/src/roles.ts`) als Vereinigung
aus:

1. den Rechten des **Status** (`STATUS_PERMISSIONS`; Status aus der Profilzeile, ohne Profilzeile `anwaerter`),
2. den Rechten der **Gruppen** aus dem Token (`ROLE_PERMISSIONS`, derzeit nur `admin`),
3. den Rechten der **Posten**, die die Person gerade innehat (`extra`, aus `posten.rechteVon`; nur Rechte aus `POSTEN_RECHTE`).

Profil (Status, Deaktivierung, Anrede) und Posten-/Überlassungsrechte hält `baueKontext` (`routes/kontext.ts`) je Person **30 s im
Prozess** (gleichzeitige Requests teilen sich eine Ladung; spart drei Statements pro Request). Jeder schreibende Request
(nicht GET/HEAD/OPTIONS) leert den Cache der eigenen Lambda-Instanz. Andere Instanzen sehen eine Änderung an Rechten,
Posten, Status oder eine Deaktivierung **bis zu 30 s später**; `GET /me` liest die Anrede aus demselben Profil.

`requirePermission(recht)` prüft das Ergebnis je Route und antwortet sonst mit 403. Das Web fragt die Liste einmal je neuem Token
über `GET /api/me` ab (`auth.tsx`); `can()` liest daraus. Eine Rechteänderung wirkt dort also erst nach dem nächsten Token oder
Neuladen, in der API sofort. Details zu Status und Posten: [members.md](./members.md), [posten.md](./posten.md).

## Routen und Routentests

`createApp` (`packages/api/src/app.ts`) setzt die API aus einem Sub-Router je Feature zusammen (`packages/api/src/routes/<feature>.ts`, exportiert `<feature>Routes(ctx)`), verbunden per `.route('/', …)` unter `basePath('/api')`. `routes/kontext.ts` baut den `RoutenKontext` (`auth`, die `requirePermission`-Konstanten und Helfer, die mehrere Features brauchen, z. B. `alsMitglied`, `alleMitglieder`); Helfer, die nur ein Feature nutzt, stehen in dessen Datei. Neue Routen kommen in die Datei ihres Features (neues Feature = neue Datei samt `.route()` in `createApp`); bei sich überlappenden Pfaden zählt die Reihenfolge der Registrierung (`/x/neu` vor `/x/:id`).

Die Routentests liegen neben den Routen als `routes/<feature>.test.ts`; `makeApp`, die Fakes und `bearer` kommen aus `packages/api/src/test/appTestHelfer.ts`. Allgemeine Tests (Health, Fehler-Mapping, Anmeldung) stehen in `app.test.ts`.

## Fehler-Mapping

`onError` in `createApp` (`packages/api/src/app.ts`, gilt für alle Sub-Router):

| Fehler                                                    | Antwort                                                                                              |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `HTTPException`                                           | Status der Ausnahme, Body `{ error: message }`; bei Deaktivierung zusätzlich `deaktiviert: true`     |
| DSQL-Konflikt (SQLSTATE `40001`, `OC000`/`OC001`)         | 409 „Jemand anderes hat gerade dasselbe geändert. Bitte versuch es noch einmal.“                     |
| Unique- oder Fremdschlüssel-Verletzung (`23505`, `23503`) | 409 „Das passt nicht mehr zum aktuellen Stand. Bitte lade die Seite neu und versuch es noch einmal.“ |
| alles andere                                              | 500 „Internal server error“ (der Fehler wird mit `console.error` geloggt)                            |

Fachliche Fehler werfen die Stores als eigene Klassen, die die Routen in `HTTPException` (400/404/409) übersetzen. Im Web macht
`unwrap` (`api.ts`) bzw. `pruefen` (`warenApi.ts`) aus jeder Nicht-2xx-Antwort einen `ApiFehler(status, meldung)`; `meldung` ist
das Feld `error` der Antwort, sonst ein allgemeiner deutscher Text. Dialoge fangen `ApiFehler` ab und lesen `status`, z. B.
`LoeschenDialog` bei 409.

## DSQL-Wiederholung

Aurora DSQL löst gleichzeitige Änderungen optimistisch auf: Eine der Transaktionen scheitert mit `40001`. `packages/api/src/db/wiederholung.ts`:

- `transaktionenWiederholen` (in `createDb`, `db/client.ts`) lässt jede Transaktion auf oberster Ebene bis zu 3-mal laufen, Wartezeit
  ab 100 ms, je Versuch verdoppelt, mit Jitter (50–100 %). Die Callback-Funktion kann daher mehrfach laufen und darf nur
  Datenbankarbeit enthalten (kein S3, Mail, Push). Savepoints (`tx.transaction`) bleiben unberührt.
- `mitWiederholung(aktion, versuche = 5, …, basisMs = 500)` wiederholt eine eigene Aktion (Migrationen, Rollback, Finanzen-Buchung).
  Eine Transaktion darin läuft nur einmal je Versuch (`inWiederholung`), die Versuche vervielfachen sich nicht.
- `istKonflikt` und `istDatenAbweichung` (SQLSTATE aus `err` oder dem ersten `cause`, Drizzle verpackt Treiberfehler) sind die
  Grundlage von `onError`.

Mehr dazu und zu den Migrationen: [datenbank.md](./datenbank.md#gleichzeitige-zugriffe).

## Routen im Web

`packages/web/src/App.tsx` setzt nur zusammen: `/auth/callback`, die Funktionen aus `packages/web/src/routes/<feature>Routen.tsx` und
die Catch-all-Route. Jede Funktion liefert ein Fragment aus `<Route>`-Elementen und wird in `<Routes>` direkt aufgerufen
(`{mitgliederRouten()}`), nicht als Komponente gerendert, weil `<Routes>` nur `<Route>` oder Fragmente als Kinder erlaubt. Eine neue
Seite kommt in das Modul ihres Features (neues Feature: neues Modul und Aufruf in `App.tsx`). Jede Route ist in `Protected`
(Anmeldung, optional Recht) und meist `RequireUsername` (Profil vollständig) gewickelt, beide in `routes/Geschuetzt.tsx`. Das
Menü steht weiterhin in `AppLayout`.

Der Router (`routes/routerRouten.tsx`) hat eine pfadlose Wurzelroute mit `errorElement` `pages/FehlerSeite.tsx` („Hier ist etwas
schiefgelaufen“, Knöpfe „Neu laden“ und „Zum Kalender“, keine technischen Details); sie fängt auch den Absturz des Rahmens und
der Monitor-Anzeige. Stürzt nur eine Seite ab, rendert die `*`-Route `App` mit der Fehlerseite statt der `<Routes>`, das Menü
bleibt. Eine unbekannte Adresse zeigt `pages/NichtGefundenPage.tsx` („Diese Seite gibt es nicht“) hinter `Protected`; `/` leitet
auf `/kalender`.

## Fehler im Web (Mutationen und Abfragen)

`createQueryClient` (`packages/web/src/queryClient.ts`) hängt ein globales `MutationCache.onError` an: Jede fehlgeschlagene Mutation
zeigt eine rote Notification mit der Meldung des `ApiFehler`, sonst „Das hat nicht geklappt. Bitte versuch es noch einmal.“.
Mutationen, die ihren Fehler selbst anzeigen (eigene Notification, `setFehler`, Inline-`Alert`, `try/catch` um `mutateAsync`),
setzen `meta: { eigeneFehlermeldung: true }`, damit nichts doppelt erscheint. Neue Mutationen ohne eigene Anzeige tun nichts und
bekommen die globale Meldung.

Ebenso hängt ein `QueryCache.onError` (`ladefehlerBehandeln`) an: Scheitert eine Abfrage, die kein Verbraucher selbst anzeigt (z. B. Mitglieder-, Konten- oder Vorlagenauswahl, sonst still leer), erscheint eine rote Notification mit fester ID `ladefehler` („Nicht alles konnte geladen werden. Bitte lade die Seite neu.“; mehrere Fehler zeigen nur eine). Nicht gemeldet wird, wenn (a) die Abfrage schon Daten hat (Hintergrund-Refetch), (b) der Fehler ein `ApiFehler` 401/403/404 ist, (c) kein Observer da ist (Seite verlassen, `fetchQuery`/Prefetch: der Aufrufer behandelt es) oder (d) irgendein Observer `meta: { eigeneFehlermeldung: true }` gesetzt hat (geprüft über `query.observers`, nicht `query.meta`). `meta` setzen, wo die Seite oder Komponente den Ladefehler selbst zeigt (`isError`-Alert) oder ein Scheitern erwartet ist: Polling (`refetchInterval`), Hintergrundabfragen beim App-Start (`me`/`mitglied` in Geschuetzt/AppLayout/PushAbfrage/PasskeyAbfrage, Push-/Passkey-Status), externe Dienste (OneDrive, E-Rechnung lesen, `DateiSichernKnopf`), `useOrteMitIfcos`. Hooks mit nur anzeigenden Verbrauchern setzen `meta` selbst; bei gemischten Verbrauchern nimmt der Hook als letzten Parameter `AbfrageOptionen` (`{ eigeneFehlermeldung }`, `abfrageMeta` in `queryClient.ts`), den die anzeigenden Verbraucher setzen (bei `useKalenderEvent`, `useKalenderEvents`, `useDienstformen` und `useEventKategorien` umgekehrt: Standard `true`, weil die Kalender-Seiten selbst anzeigen; Verbraucher ohne Anzeige übergeben ausdrücklich `false`). Ein Hook mit festem `meta` darf keinen Verbraucher ohne sichtbaren Fehlertext haben (z. B. `useInventar` hat deshalb den Parameter). Eine Abfrage mit leerer Auswahl oder Liste ohne Fehlertext bekommt bewusst kein `meta`.

GET-Anfragen (`fetchMitWiederholung`, `fetchWiederholen.ts`) werden bei Netzfehler oder 429/502/503/504 bis zu zweimal wiederholt (Lambda-Drosselung beim Zurückkehren in die App). `RequireUsername` zeigt „Verbindung fehlgeschlagen“ nur, wenn keine Daten geladen sind. Queries haben standardmäßig `staleTime: 30_000` (einzelne Werte bleiben) und laden beim Zurückkehren in die App nicht neu (`refetchOnWindowFocus: false`, sonst feuern alle aktiven Queries gleichzeitig und überschreiten das Lambda-Limit, #90); Ausnahme: Benachrichtigungen.

## Query-Keys (Web)

Jedes Feature definiert seine TanStack-Query-Keys als Objekt neben den Hooks (`todoKeys` in `todoDaten.tsx`, `warenKeys`,
`lagerortKeys`, `gebindeKeys` in `warenDaten.ts`, `inventarKeys`, `finanzenKeys`, `kalenderKeys`, `protokollKeys`, ...).
Bereiche ohne eigene Datendatei (Mitglieder/`me`, Posten, Inventuren, Historie, Health) liegen in `queryKeys.ts`. Seiten und
Komponenten schreiben keine Key-Literale: `queryKey: todoKeys.meine`, `qc.invalidateQueries({ queryKey: warenKeys.alle })`.
`alle` ist der Präfix des Bereichs, darunter hängen die Einzel-Keys (`eins(id)`, `liste(...)`). Invalidierung läuft über den
Präfix, die Arrays dürfen sich deshalb nicht ändern; `queryKeys.test.ts` sichert stichprobenartig die Werte.

## Wiederkehrende Helfer im Web

Komponenten, Hooks und Helfer fürs UI sowie die Theme-Defaults stehen in [ui-bausteine.md](./ui-bausteine.md).

## PWA: Icons und Offline-Hinweis

- Manifest: `packages/web/public/manifest.webmanifest` (Icons 192/512, maskable 512 mit 80 % Safe-Zone, `theme_color` = Indigo `#4c6ef5`,
  `background_color` weiß). `index.html` setzt `<meta name="theme-color">`. Der Service Worker (`public/sw.js`) kennt nur Push, keinen Offline-Cache.
- Icon-Quelle: `packages/web/icon-quelle/c4-logo.png` (wird nicht ausgeliefert). Neu erzeugen im Ordner `packages/web` (`gen <Kante> <Logobreite> <Ziel>`):

  ```sh
  gen(){ sips --resampleWidth $2 icon-quelle/c4-logo.png --out $3 >/dev/null && sips --padToHeightWidth $1 $1 --padColor FFFFFF $3 >/dev/null; }
  gen 192 169 public/icon-192.png
  gen 512 450 public/icon-512.png
  gen 512 360 public/icon-maskable-512.png   # Logo in den mittleren 80 %
  gen 180 158 public/icon-180.png            # Push-Icon
  cp public/icon-180.png src/assets/apple-touch-icon.png
  ```

- Offline-Hinweis: `useOnline` (`src/useOnline.ts`, `online`/`offline`-Events) blendet in `AppLayout` unter dem Header einen schmalen Hinweis
  „Keine Verbindung – Änderungen werden nicht gespeichert.“ ein.
