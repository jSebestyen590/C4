# Feedback

Mitglieder melden Probleme, Ideen oder Sonstiges, diskutieren sie in einem Verlauf, und Inhaber:innen von `feedback:verwalten` schließen sie ab.

## Überblick

Alle angemeldeten Mitglieder mit Username legen Feedback an (Art, Titel, Text, optional ein Bild), lesen alles Feedback und kommentieren es; ein eigenes Recht ist dafür nicht nötig. Wer `feedback:verwalten` hat (Admins, Posten, Überlassung), bekommt Push bei neuem Feedback und neuen Kommentaren und schließt Feedback ab oder öffnet es wieder. Der Einstieg ist das Icon „Feedback geben“ (`IconMessageReport`) in der Kopfleiste links neben dem Teilen-Icon, damit Rückmeldung von jeder Seite aus mit einem Tipp geht; es öffnet das Formular mit der aktuellen Seite.

Abschnitte: Invarianten, Dateien, Datenmodell, Rechte, Bilder, Push, API, Web

## Invarianten

- Lesen, Anlegen und Kommentieren braucht nur eine Anmeldung (`auth`), kein Recht. Abschließen und Wiederöffnen braucht `feedback:verwalten` (403 sonst).
- Bearbeiten und Löschen darf nur die Ersteller:in und nur, solange das Feedback `offen` ist (sonst 403 bzw. 409). Löschen ist hart: Verlauf und Bild verschwinden mit.
- Eigene Kommentare (`typ = kommentar`) bearbeitet und löscht nur die Autor:in, ebenfalls nur solange das Feedback offen ist. Bearbeitete Einträge zeigen „bearbeitet“ (`bearbeitet_am`).
- Kommentieren geht nur bei offenem Feedback (409 sonst). Abschließen eines schon abgeschlossenen (bzw. Öffnen eines offenen) Feedbacks ist 409.
- Abschließen und Wiederöffnen erscheinen als Ereignis im Verlauf, optional mit Kommentar.
- Ein Bild-Key muss beim Anlegen und Bearbeiten im eigenen Prefix `feedbackbilder/<sub>/` liegen (`bildKeyPruefen`, 400 sonst).
- Mitglieder stehen im DTO als `ProtokollMitgliedDto` (`username`, `status`) und werden mit `StatusName` angezeigt.
- Push ist best effort und läuft sofort im Request; ein Fehler dort lässt die Aktion nie scheitern.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                    |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/feedback.ts` (Store), `feedback.fake.ts`, `feedbackBilder.ts` (S3-Upload, Anzeige-URL, Löschen), `feedbackBenachrichtigungen.ts` (Push), Routen in `routes/feedback.ts`                  |
| Shared  | `packages/shared/src/feedback.ts` (Arten, Schemas, DTOs, Bild-Key-Prüfung), Recht in `roles.ts`, Push-Arten in `benachrichtigungen.ts`                                                                     |
| Web     | `pages/FeedbackListePage.tsx`, `FeedbackFormularPage.tsx`, `FeedbackPage.tsx`, `FeedbackAnzeige.tsx`, `FeedbackVerlauf.tsx`, `feedbackDaten.ts`, `routes/feedbackRouten.tsx`, `NavLink` in `AppLayout.tsx` |
| Infra   | `infra/modules/app/main.tf`: Prefix `feedbackbilder/*` im Profilbilder-Bucket (Put/Get/Delete, List)                                                                                                       |
| Tests   | `packages/api/src/routes/feedback.test.ts`, `packages/shared/src/roles.test.ts`, `benachrichtigungen.test.ts`                                                                                              |

## Datenmodell

Migrationen `0302`–`0304`, je eine Anweisung pro Datei (DSQL, siehe [datenbank.md](./datenbank.md)); keine Foreign Keys, Ids sind `text` (UUID).

- `feedback` (`0302`): `id`, `art` (`problem` | `idee` | `sonstiges`), `titel` (höchstens 120 Zeichen), `text` (höchstens 5000), `seite` (Pfad plus Query ohne `/app`, nur Anzeige), `geraet` (User-Agent plus Fenstergröße, nur Anzeige), `bild_key`, `erstellt_von` (sub), `erstellt_am`, `bearbeitet_am`, `status` (`offen` | `abgeschlossen`), `abgeschlossen_von`, `abgeschlossen_am`, `letzte_aktivitaet` (Sortierung; wird bei Kommentar und Statuswechsel gesetzt).
- `feedback_eintraege` (`0303`, Verlauf): `id`, `feedback_id`, `typ` (`kommentar` | `abgeschlossen` | `wiedergeoeffnet`), `autor` (sub), `text` (bei Kommentar Pflicht, sonst optionaler Kommentar), `erstellt_am`, `bearbeitet_am`.
- Index `feedback_eintraege_feedback_idx` auf `feedback_id` (`0304`, `CREATE INDEX ASYNC`).

## Rechte

- `feedback:verwalten` („Feedback verwalten“) steht in `PERMISSIONS`, `POSTEN_RECHTE` (Posten zuweisbar, auch per Überlassung) und `ROLE_PERMISSIONS.admin`. Es gibt keinen eigenen Posten und keine Migration für `posten_rechte`.
- `FeedbackDto.darfVerwalten` (Recht vorhanden) und `darfBearbeiten` (Ersteller:in, offen) steuern die Aktionen im Web; die Prüfung geschieht im API.

## Bilder

- Pro Feedback höchstens ein Bild (JPEG, PNG oder WebP, bis 10 MB), im Bucket der Profilbilder unter `feedbackbilder/<sub>/<uuid>.<ext>`.
- Ablauf: Das Web verkleinert das Bild mit `bildSkalieren` und lädt es erst beim Absenden hoch: `POST /api/feedback/bild` liefert `{ uploadUrl, key }` (presigned PUT), danach geht der `key` als `bildKey` in `POST`/`PATCH`. Das Detail liefert `bildUrl` (presigned GET).
- Beim Bearbeiten heißt `bildKey`: weggelassen = behalten, `null` = entfernen, String = ersetzen. Das alte Bild wird dann gelöscht, ebenso beim Löschen des Feedbacks (`bildLoeschen`, best effort).

## Push

Bereich „Feedback“ (`packages/api/src/feedbackBenachrichtigungen.ts`), alle Arten `standardAktiv`, ohne Minuten, Link `/app/feedback/<id>`; Empfänger je Art in [benachrichtigungen.md](./benachrichtigungen.md#feedback):

- `feedback.neu`: an alle mit `feedback:verwalten`, außer die Ersteller:in.
- `feedback.kommentar`: an alle mit `feedback:verwalten` und die Ersteller:in, ohne die kommentierende Person, dedupliziert.
- `feedback.status`: an die Ersteller:in, wenn jemand anderes abschließt oder wieder öffnet (Text mit optionalem Kommentar).

## API

Alle Routen brauchen nur die Anmeldung, außer wo ein Recht steht.

- `GET /api/feedback?status=offen|abgeschlossen` (Standard `offen`), nach `letzte_aktivitaet` absteigend, mit `anzahlKommentare`.
- `GET /api/feedback/:id` → `FeedbackDto` mit Verlauf.
- `POST /api/feedback/bild` → `{ uploadUrl, key }`.
- `POST /api/feedback` (201, Push `feedback.neu`), `PATCH /api/feedback/:id`, `DELETE /api/feedback/:id` (nur Ersteller:in, nur offen).
- `POST /api/feedback/:id/kommentare` (201, nur offen, Push `feedback.kommentar`), `PATCH`/`DELETE /api/feedback/:id/kommentare/:eintragId` (nur Autor:in, nur Kommentare, nur offen).
- `POST /api/feedback/:id/status` `{ status, kommentar? }` (`feedback:verwalten`, Push `feedback.status`).

## Web

Mobile first, kein Recht für die Routen (`RequireUsername`).

- `/feedback`: Liste mit Umschalter Offen/Abgeschlossen, Karten mit Titel, Art, Ersteller:in, Datum, Anzahl Kommentare; Button „Feedback geben“. Erreichbar über den Eintrag „Feedback“ im Menü (letzter Punkt) (das Kopfleisten-Icon führt direkt zum Formular).
- `/feedback/neu`: Formular (Art, Titel, Text, Bild); oben der Link „Alle Feedbacks“. Die Seite kommt aus dem Router-State des Kopfleisten-Links, das Gerät wird beim Absenden gelesen. Nach dem Speichern `replace` auf die Detailseite.
- `/feedback/:id`: Kopf, Text, Bild (antippen = groß), Aktionen (Bearbeiten als Knopf und Löschen im Menü für Ersteller:in, Abschließen/Wieder öffnen für Verwalter:innen mit optionalem Kommentar; ist das die einzige Aktion, als Knopf), Verlauf, Kommentarfeld (nur offen).
- `/feedback/:id/bearbeiten`: Formular mit den Werten; bei fremdem oder abgeschlossenem Feedback nur ein Hinweis statt des Formulars.
- Die Liste hat keinen eigenen Menüpunkt; man erreicht sie über „Alle Feedbacks“ im Formular und die Detailseiten.
