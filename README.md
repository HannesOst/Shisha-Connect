# Shisha Connect 🔥

App für iPhone und Android, mit der eine private Freundesgruppe gemeinsame Besuche in Shisha-Bars organisiert:

**App öffnen → Bar auswählen → Datum & Uhrzeit festlegen → Freunde benachrichtigen → Zusagen sehen.**

Es gibt zwei Varianten aus demselben Code:

| | **Web-App (empfohlen)** | Native App |
|---|---|---|
| Installation | Link in Safari öffnen → „Zum Home-Bildschirm“ | TestFlight (iPhone) bzw. APK (Android) |
| Push-Nachrichten | Ja (Web Push, iPhone ab iOS 16.4 nach „Zum Home-Bildschirm“) | Ja (APNs / FCM) |
| Kosten | 0 (Supabase + Vercel kostenlos) | Apple-Developer-Mitgliedschaft 99 USD/Jahr |
| Einrichtung | nur im Browser, ca. 30 Minuten | Computer mit Terminal, ca. 2–3 Stunden |
| Updates | automatisch bei jedem Push auf `main` | neuer Build + Upload |

## Technische Lösung

| Teil | Technik | Warum |
|---|---|---|
| App | **Expo / React Native** (SDK 57, Expo Router, TypeScript), als Web-App (PWA) und als native App | Eine Codebasis für Browser, iPhone und Android |
| Backend | **Supabase** (Postgres, Auth, Realtime, Storage, Edge Functions) | Anmeldung, gemeinsame Daten, Live-Updates ohne eigenen Server |
| Push | **Web Push** (VAPID, Service Worker) für die Web-App; **Expo Push Service** → APNs / FCM für die native App | Zustellung auch bei geschlossener App |
| Hosting Web-App | **Vercel** (oder jeder andere Static-Host mit HTTPS) | Kostenlos, HTTPS (Pflicht für Push), automatische Updates aus GitHub |
| Bars & Karte | **OpenStreetMap** (Overpass-API für Bars, Nominatim für Ortssuche, Leaflet-Karte) | Echte Standortdaten, ohne API-Schlüssel und kostenlos |

### So hängt alles zusammen

```
 App (Web / iPhone / Android)        Supabase                              Push-Dienste
 ───────────────────────────         ────────                              ────────────
 Treffen erstellen  ── RPC ──▶  create_meetup() (Postgres, RLS)
                    ── POST ─▶  Edge Function "notify" ──▶ Web Push ─────────▶ Apple / Google / Mozilla ──▶ Handys
                                   │                    └─▶ Expo Push API ──▶ APNs / FCM ─────────────────▶ Handys
                                   └─ schreibt Mitteilungen in die In-App-Übersicht
 Zusage / Stimme    ── upsert ─▶ rsvps / option_votes ── Realtime ──▶ alle offenen Apps aktualisieren sich
 pg_cron (alle 5 Min.) ───────▶  Edge Function "send-reminders" ──▶ Erinnerung 1 Std. vorher
```

Push-Schlüssel (VAPID) und der Erinnerungs-Zeitplan richten sich beim ersten Aufruf der Funktionen **automatisch** ein – es müssen keine Schlüssel erzeugt oder SQL-Befehle angepasst werden.

## Funktionen

- **Private Gruppe:** Registrierung mit E-Mail, Profil mit Name und optionalem Foto. Beitritt per 6-stelligem Gruppencode oder Einladungslink (Web-App: `https://<deine-adresse>/join/CODE`, native App: `shishaconnect://join/CODE`). Treffen, Teilnehmende und Bars sind per Row Level Security nur für Gruppenmitglieder sichtbar. Mehrere Gruppen pro Person möglich.
- **Bars in der Nähe:** Liste und Karte, Standort (freiwillig) oder manuell eingegebener Ort, einstellbarer Radius (1–25 km), Name, Adresse, Entfernung, Öffnungszeiten (falls in OpenStreetMap vorhanden), Navigation (Apple Karten / Google Maps), Favoriten, fehlende Bars für die Gruppe ergänzen. **Beispieldaten** erscheinen nur, wenn OpenStreetMap nicht erreichbar ist, und sind deutlich als „BEISPIELDATEN“ markiert.
- **Treffen erstellen** in 3 Schritten: Bar → Zeit („Jetzt“, „Heute Abend“, „Datum und Uhrzeit wählen“) → optionale Nachricht. Alternativ **Abstimmung** mit bis zu 3 Bars × 4 Uhrzeiten; der Ersteller legt danach die finale Option fest.
- **Push-Nachrichten**, z. B. „Hannes lädt ein: Heute um 20:00 Uhr in der Lounge Sieben. Bist du dabei?“. Antippen öffnet direkt das Treffen. Auch bei Änderungen, Entscheidung einer Abstimmung, Absage und optional 1 Stunde vor Beginn. Steuerbar im Profil, inkl. „Test-Push an mich senden“.
- **In-App-Mitteilungen** (Glocke auf der Startseite): Jede Einladung wird zusätzlich gespeichert, auch wenn Push ausgeschaltet ist. Ist die Berechtigung verweigert, zeigt die Startseite einen Hinweis mit Link zu den Einstellungen.
- **Teilnahme:** „Dabei“, „Vielleicht“, „Keine Zeit“, jederzeit änderbar. Übersicht, wer zugesagt hat und wer noch nicht geantwortet hat. Zusagen und Stimmen aktualisieren sich live (Supabase Realtime).
- **Ersteller** kann Bar oder Uhrzeit ändern oder das Treffen absagen.
- **Keine Reservierung:** Eine Einladung löst nie eine Reservierung bei der Bar aus (darauf weist die App auch hin).

## Projektstruktur

```
src/app/                 Screens (Expo Router)
  (auth)/                Anmelden, Registrieren
  (tabs)/                Treffen (Start), Bars, Gruppe, Profil
  meetup/new.tsx         Assistent „Treffen erstellen“
  meetup/[id].tsx        Treffen-Details, Zusagen, Abstimmung
  meetup/edit/[id].tsx   Bar/Uhrzeit ändern
  notifications.tsx      In-App-Mitteilungen
  join/[code].tsx        Ziel des Einladungslinks
src/lib/                 API, Push, Bar-Suche (OpenStreetMap), Formatierung, Design
src/providers/           Anmeldung, Gruppen, Bar-Suche (React Context)
supabase/migrations/     Datenbankschema inkl. Sicherheitsregeln (RLS) und Funktionen
supabase/functions/      Edge Functions: notify (Push bei Treffen), send-reminders (Erinnerungen)
public/                  Web-App: Service Worker (sw.js), Manifest, App-Symbole
scripts/pwa-postbuild.mjs  Macht den Web-Build installierbar (Manifest, iPhone-Tags)
.github/workflows/       GitHub Action „Deploy Supabase“ (Datenbank + Funktionen)
vercel.json              Hosting-Konfiguration der Web-App
```

---

## Einrichtung der Web-App (empfohlen, nur im Browser, ca. 30 Minuten)

Du brauchst nur einen Browser (am besten am Computer) und drei kostenlose Konten: [GitHub](https://github.com) (hast du schon), [Supabase](https://supabase.com) und [Vercel](https://vercel.com).

### Schritt 1 – Supabase-Projekt anlegen
1. Auf supabase.com registrieren → **New project**. Name: `shisha-connect`, Region: **Frankfurt** (oder Zürich, falls angeboten). Das **Datenbank-Passwort notieren**.
2. *Authentication → Sign In / Providers → Email*: aktiviert lassen und **„Confirm email“ ausschalten** (man ist dann direkt nach der Registrierung angemeldet).
3. *Project Settings → API* (bzw. *API Keys*) offen lassen – du brauchst gleich die **Project URL** (`https://<PROJECT_REF>.supabase.co`) und den **anon key** (bzw. „publishable key“). `<PROJECT_REF>` ist der Teil vor `.supabase.co`.
4. Einen Zugangsschlüssel für GitHub erstellen: oben rechts auf dein Profil → *Account preferences* → **Access Tokens** → *Generate new token* (Name z. B. `github`). Den Token kopieren.

### Schritt 2 – Datenbank und Funktionen automatisch einrichten (GitHub)
1. Im GitHub-Repository: **Settings → Secrets and variables → Actions**.
2. Reiter **Secrets** → *New repository secret*, zweimal:
   - `SUPABASE_ACCESS_TOKEN` = Token aus Schritt 1.4
   - `SUPABASE_DB_PASSWORD` = Datenbank-Passwort aus Schritt 1.1
3. Reiter **Variables** → *New repository variable*: `SUPABASE_PROJECT_REF` = dein `<PROJECT_REF>`.
4. Reiter **Actions** (oben im Repository) → links **Deploy Supabase** → **Run workflow** → *Run workflow*. Nach ca. 1–2 Minuten erscheint ein grüner Haken. Bei rotem Kreuz: anklicken, die Meldung zeigt, was fehlt.

Ab jetzt läuft das automatisch bei jeder Änderung an `supabase/` auf `main`.

### Schritt 3 – Web-App veröffentlichen (Vercel)
1. Auf vercel.com **mit GitHub anmelden** → *Add New… → Project* → das Repository **Shisha-Connect** importieren.
2. Bei *Environment Variables* zwei Einträge hinzufügen:
   - `EXPO_PUBLIC_SUPABASE_URL` = Project URL aus Schritt 1.3
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` = anon/publishable key aus Schritt 1.3
3. **Deploy** klicken. Build-Befehl und Ordner liest Vercel aus `vercel.json`. Nach 2–4 Minuten bekommst du eine Adresse wie `https://shisha-connect-xyz.vercel.app`.
4. Optional: in Supabase unter *Authentication → URL Configuration* die **Site URL** auf diese Adresse setzen.

Jede Änderung auf `main` wird ab jetzt automatisch neu veröffentlicht.

### Schritt 4 – Auf dem iPhone installieren
1. Die Vercel-Adresse in **Safari** öffnen (nicht in Chrome oder in der WhatsApp-Vorschau).
2. Unten auf **Teilen** tippen → **„Zum Home-Bildschirm“** → *Hinzufügen*.
3. Shisha Connect **über das neue Symbol** öffnen, registrieren, Gruppe gründen.
4. Auf der Startseite **„Benachrichtigungen erlauben“** tippen → *Erlauben*.
5. *Profil → Test-Push an mich senden*, App schliessen – die Nachricht sollte nach wenigen Sekunden erscheinen.

> Push-Nachrichten gibt es auf dem iPhone **nur** in der vom Home-Bildschirm geöffneten App (ab iOS 16.4). In Safari selbst zeigt die App deshalb eine Installationsanleitung. Safari und die Home-Bildschirm-App haben getrennte Anmeldungen.

### Schritt 5 – Freunde einladen
*Gruppe → Freunde einladen* schickt einen Link wie `https://…/join/K7M2QX` samt Gruppencode. Wer ihn in Safari öffnet, sieht den Code und die Installationsanleitung; nach dem Installieren gibt er den Code in der App ein.

**Fehlersuche:** Supabase-Dashboard → *Edge Functions → notify → Logs*. Kommen keine Erinnerungen: *Database → Extensions* → `pg_cron` und `pg_net` aktivieren, danach einmal einen Test-Push senden (das richtet den Zeitplan ein).

---

## Einrichtung der nativen App (optional, mit Apple-Developer-Konto)

Du brauchst: einen Computer mit [Node.js 22+](https://nodejs.org), ein kostenloses [Expo](https://expo.dev)-Konto, für iPhones eine **Apple-Developer-Mitgliedschaft** (99 USD/Jahr) und für Android ein kostenloses [Firebase](https://console.firebase.google.com)-Konto. Das Backend ist dasselbe wie bei der Web-App (Schritt 1 und 2 oben).

```bash
git clone <dieses Repository> && cd Shisha-Connect
npm install
```

### 1. Supabase (Backend)

Wie Web-App Schritt 1 und 2. Ohne GitHub Action geht es auch per Terminal (Supabase CLI 3.x):
```bash
export SUPABASE_ACCESS_TOKEN=<token>
npx supabase@3.4.0 db push --remote=<PROJECT_REF> --password <DB-PASSWORT>
npx supabase@3.4.0 functions deploy notify send-reminders --remote=<PROJECT_REF> --use-api --no-verify-jwt
```
Danach `.env` anlegen (`cp .env.example .env`) und Project URL sowie anon key eintragen.

Optional für mehr Sicherheit: In expo.dev unter *Account → Access Tokens* einen Token erstellen, in den Projekt-Einstellungen „Enhanced Security for Push Notifications“ aktivieren und im Supabase-Dashboard unter *Edge Functions → Secrets* `EXPO_ACCESS_TOKEN` setzen.

### 2. Expo / EAS (App-Build)

```bash
npx eas-cli@latest login
npx eas-cli@latest init          # legt das Expo-Projekt an und gibt die projectId aus
```
Die angezeigte `projectId` in `app.json` unter `extra.eas.projectId` eintragen (die `.env` wird nicht mit in den Cloud-Build hochgeladen). Ohne sie kann die App keinen Push-Token abrufen.

Die Supabase-Werte müssen auch beim Cloud-Build bekannt sein:
```bash
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://<PROJECT_REF>.supabase.co --environment development --environment preview --environment production --visibility plaintext
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <KEY> --environment development --environment preview --environment production --visibility plaintext
```

### 3. Push für Android (Firebase Cloud Messaging) – nur nötig, wenn jemand ein Android-Handy hat

1. In der [Firebase Console](https://console.firebase.google.com) ein Projekt anlegen → *Android-App hinzufügen* mit Paketname **`ch.shishaconnect.app`**.
2. `google-services.json` herunterladen und in den Projektordner legen (wird nicht ins Git eingecheckt). Für Cloud-Builds zusätzlich als Datei-Variable hinterlegen:
   `npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --environment preview --environment production`
3. Firebase → *Projekteinstellungen → Dienstkonten → Neuen privaten Schlüssel generieren* (JSON).
4. `npx eas-cli@latest credentials` → Android → *Google Service Account* → *Manage your Google Service Account Key for Push Notifications (FCM V1)* → JSON hochladen.

### 4. Push für iPhone (Apple Push Notification service)

1. Apple-Developer-Mitgliedschaft aktivieren.
2. Beim ersten iOS-Build (`npx eas-cli@latest build --platform ios`) mit deiner Apple-ID anmelden und die Frage *„Generate a new Apple Push Notifications service key?“* mit **Ja** beantworten. EAS richtet Zertifikate, Bundle-ID (`ch.shishaconnect.app`) und Push-Key automatisch ein.

### 5. App bauen und an Freunde verteilen

| Ziel | Befehl | Installation |
|---|---|---|
| **iPhone für Freunde** (empfohlen) | `npx eas-cli@latest build --profile production --platform ios` und danach `npx eas-cli@latest submit --platform ios` | In [App Store Connect](https://appstoreconnect.apple.com) unter *TestFlight* die Freunde per E-Mail als Tester einladen → sie installieren die App „TestFlight“ aus dem App Store → darüber Shisha Connect installieren. Neue Versionen erscheinen dort automatisch. |
| Android für Freunde | `npx eas-cli@latest build --profile preview --platform android` | Link/QR-Code aus EAS öffnen → APK installieren („Installation aus unbekannten Quellen“ erlauben) |
| iPhone ohne TestFlight | `npx eas-cli@latest device:create` (jedes iPhone registrieren), dann `build --profile preview --platform ios` | Link aus EAS öffnen (nur registrierte Geräte) |
| Entwicklung | `npx eas-cli@latest build --profile development --platform android` (bzw. ios), dann `npx expo start` | Development-Build installieren, Code lädt live vom Computer |

> **Wichtig:** Push-Nachrichten funktionieren nur in einem echten Build auf einem echten Gerät, **nicht** in Expo Go und nicht im iOS-Simulator.

### 6. Berechtigungen auf den Geräten

- **iPhone:** Beim ersten Öffnen der Startseite erklärt die App, wofür Mitteilungen gebraucht werden, und fragt danach die Systemberechtigung ab. Falls abgelehnt: *Einstellungen → Mitteilungen → Shisha Connect → Mitteilungen erlauben* (die App bietet einen direkten Knopf dafür an).
- **Android 13+:** Gleicher Ablauf (Berechtigung „Benachrichtigungen“). Falls abgelehnt: *Einstellungen → Apps → Shisha Connect → Benachrichtigungen*. Der Kanal heisst „Treffen & Erinnerungen“. Bei manchen Herstellern (Xiaomi, Huawei, Samsung) zusätzlich den Energiesparmodus für die App deaktivieren, damit Nachrichten sofort ankommen.
- **Standort:** Wird nur abgefragt, wenn du in „Bars“ auf den Standort-Knopf tippst („Beim Verwenden der App“). Alternativ einen Ort eingeben.
- **Fotos:** Nur beim Wählen eines Profilbilds.

### 7. Testen, ob alles funktioniert

1. App auf zwei Handys installieren, zwei Konten registrieren.
2. Handy A: Gruppe gründen → *Gruppe → Freunde einladen*. Handy B: mit dem Code beitreten.
3. Auf beiden: Benachrichtigungen erlauben, *Profil → Test-Push an mich senden*.
4. Handy B: App schliessen. Handy A: *Treffen erstellen* → Bar → „Heute Abend“ → *Freunde einladen*.
5. Handy B erhält die Push-Nachricht → antippen → Treffen öffnet sich → „Dabei“. Handy A sieht die Zusage sofort.

**Fehlersuche:** Supabase-Dashboard → *Edge Functions → notify → Logs*. Tickets und Zustellstatus zeigt das Expo-Dashboard unter *Push Notifications*.

---

## Datenquellen und Datenschutz

- Bars stammen live aus **OpenStreetMap** (Tag `amenity=hookah_lounge`, `shisha=yes`, sowie Bars/Cafés mit „Shisha/Hookah“ im Namen). Die Abdeckung ist je nach Stadt unterschiedlich; fehlende Bars ergänzt die Gruppe selbst (sie sind dann für alle in der Gruppe sichtbar). Die öffentlichen OSM-Server sind für kleine Gruppen gedacht; bei vielen Nutzer:innen sollte ein eigener bzw. kommerzieller Overpass-/Geocoding-Dienst verwendet werden (`src/lib/bars.ts`).
- Der Standort verlässt das Handy nur als Suchanfrage an OpenStreetMap und wird nicht in der Datenbank gespeichert.
- Alle Tabellen sind mit Row Level Security geschützt: Nur Gruppenmitglieder sehen Treffen, Teilnehmende, Stimmen und Gruppen-Bars; nur der Ersteller kann ein Treffen ändern, entscheiden oder absagen; Push-Tokens sind nur für die eigene Person sichtbar.

## Entwicklung

```bash
npm run typecheck     # TypeScript
npm run lint          # ESLint (Expo-Konfiguration)
npx expo start        # Dev-Server (mit installiertem Development-Build)
npx expo start --web  # Web-App lokal im Browser
npm run build:web     # Web-App bauen (Ordner dist/), wie auf Vercel
```

Lokal braucht die Web-App die `.env` mit den Supabase-Werten. Web Push funktioniert nur über HTTPS (oder `localhost`).

## Bekannte Grenzen / mögliche nächste Schritte

- Native App: Einladungslinks verwenden das App-Schema `shishaconnect://`, das manche Messenger nicht anklickbar machen – der Gruppencode steht deshalb immer mit in der Einladung. (In der Web-App sind es normale `https://`-Links.)
- Web-App auf dem iPhone: Push nur nach „Zum Home-Bildschirm“ (iOS 16.4+); Standortfreigabe fragt Safari ggf. bei jedem Start neu.
- Anmeldung aktuell per E-Mail und Passwort; „Mit Apple/Google anmelden“ lässt sich in Supabase ergänzen.
- Native App: App-Icon und Splash-Screen sind noch die Expo-Platzhalter (`assets/`); die Web-App hat bereits ein eigenes Symbol (`public/icons/`).
