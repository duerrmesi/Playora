# Spielhalle für HugoSMP

Eine Community-Website für [HugoSMP](https://www.hugosmp.net) mit **8 Multiplayer-Geschicklichkeits- und Strategiespielen** um einstellbare Einsätze in HugoGeld — gestaltet im Stil der offiziellen HugoSMP-Website.

## Enthaltene Spiele
1. **Schiffe Versenken** — 10×10, komplette Flotte, Abstandsregel, `R`/Rechtsklick drehen, Treffer = nochmal dran.
2. **Wordle** — Live-1v1-Duell mit demselben deutschen 5-Buchstaben-Wort und Live-Farbgitter des Gegners.
3. **Codebreaker** — Wie Wordle, nur mit 4 oder 5 geheimen Ziffern (mit/ohne Wiederholung).
4. **Codenames** — 5×5-Wortfeld als **2v2-Teamduell** oder **Chef & Ermittler (1v1/Bot)**.
5. **Käsekästchen** — 4×4, 5×5 oder 6×6, Extra-Zug beim Schließen eines Kästchens.
6. **Sim** — Graphenspiel auf 6 Punkten (K₆): Wer ein eigenes Dreieck färbt, verliert sofort.
7. **Sprouts** — Freihand-Kurven auf SVG zeichnen, neuer Punkt auf jeder Kurve, keine Kreuzungen, max. 3 Anschlüsse pro Punkt.
8. **Kakao-Duell** — Das Marshmallow-Spiel von Mrs. Claus & Santa mit **beiden Varianten**:
   - **Rematch (Standard):** 50 Mini-Marshmallows, Zahlen 1–10 jeweils nur **einmal** für beide zusammen; größere Zahl nimmt den gesamten Rest.
   - **Klassisch:** 50 Mini-Marshmallows, Zahlen 1–10 beliebig oft, max. Restmenge.

## Datenschutz & Rechtliches (Deutschland)
- Eigenständige, ohne JavaScript lesbare Seiten unter **`/datenschutz`** (DSGVO, BDSG, TDDDG, HugoSMP-Regeln §4) und **`/impressum`** (§ 5 DDG, § 18 Abs. 2 MStV).
- **Lokal gehostete Schriftarten** (`Baloo 2` und `Rubik` in `public/fonts/`) — **keine** Verbindung zu Google Fonts.
- **Lokale SVG-Avatare** als Standard — optionale Live-Skins über `mc-heads.net` nur bei `EXTERNAL_AVATARS=true`.
- **Kein Tracking, kein Cookie-Banner nötig:** Nur ein technisch notwendiges Session-Cookie (`hsmp_arena_sid`, `HttpOnly`, `SameSite=Lax`, § 25 Abs. 2 Nr. 2 TDDDG).
- **Pflicht-Fußzeile** nach HugoSMP-Regel §13 auf jeder Seite (inkl. `/datenschutz` und `/impressum`).
- Vor dem Produktivbetrieb bitte alle Betreiber-Angaben in `.env` eintragen und die Texte bei Bedarf rechtlich prüfen lassen.

## HugoSMP-Integration
- **HugoAuth (OpenID Connect mit PKCE):** `/auth/login` → `https://www.hugosmp.net/oauth/authorize` → Token-Tausch & JWKS-Prüfung mit `jose`. Unveränderter offizieller Button über `https://www.hugosmp.net/hugoauth/v1/button.css`.
- **HugoPay (Topf-Verfahren, kein Zwischenkonto):** Jeder Tisch nutzt einen eigenen offenen Topf (`to: "open"`, `pot: "match-<code-id>"`), Gebühr 4–10 % konfigurierbar (Hälfte HugoSMP-Steuer, Hälfte Website), volle Rückzahlung bei Unentschieden/Abbruch.
- **Server- & News-API:** `/v1/server` & `/v1/news?lang=de` serverseitig gecacht.
- **Domain-Verifizierung:** `/.well-known/hugosmp.txt` liest automatisch `HUGOSMP_VERIFY_TOKEN` aus `.env`.

## Lokal starten & testen
```bash
npm install
npm test
npm start
```
Öffne `http://localhost:3000`. Solange keine Schlüssel in `.env` eingetragen sind, läuft automatisch ein lokaler **Testmodus-Simulator** (Test-Login + `p_test_…`-Zahlungen + Bot-Gegner).

## Auf GitHub hochladen
1. Erstelle auf [github.com/new](https://github.com/new) ein neues leeres Repository (ohne README/.gitignore).
2. Führe im Projektordner aus:
```bash
git remote add origin https://github.com/<DEIN-USER>/<DEIN-REPO>.git
git branch -M main
git push -u origin main
```
*(Prüfe vorher mit `git status`, dass `.env` **nicht** getrackt wird — sie steht bereits in `.gitignore`.)*

## Live-Betrieb mit HugoSMP verbinden
1. `.env.example` nach `.env` kopieren.
2. Website unter `https://www.hugosmp.net/account/sites/` anmelden.
3. `HUGOSMP_VERIFY_TOKEN`, `HUGOSMP_CLIENT_ID`, `HUGOSMP_CLIENT_SECRET`, `HUGOPAY_KEY` (erst `hsmp_test_…`, nach Freischaltung `hsmp_live_…`) sowie deine Impressum-/Datenschutz-Angaben (`OPERATOR_*`, `HOSTING_PROVIDER`) eintragen.
4. `HUGOSMP_MODE=test` lassen bis die Freischaltung durch das HugoSMP-Team erfolgt ist, danach `HUGOSMP_MODE=live`.
