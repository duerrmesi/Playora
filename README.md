# Spielhalle für HugoSMP

Eine Community-Website für [HugoSMP](https://www.hugosmp.net) mit **8 Geschicklichkeits- und Strategiespielen** — vorbereitet sowohl für **GitHub Pages (sofortige Browser-Vorschau)** als auch für den **vollen Live-Betrieb mit Node.js, HugoAuth, HugoPay und Echtzeit-Multiplayer**.

## Wichtig: GitHub Pages vs. Live-Betrieb mit HugoSMP
- **Auf GitHub Pages** läuft die komplette Website sofort **ohne Server**: Lobby, alle **8 Spiele gegen den Bot** (mit simulierten HugoPay-Töpfen), Regeln, `/datenschutz`, `/impressum` und lokale Schriftarten (`Baloo 2` & `Rubik`).
- **Echter HugoAuth-Login, echte HugoPay-Zahlungen (`hsmp_live_…`) und Online-Multiplayer (WebSockets)** sind auf reinem GitHub Pages **technisch nicht möglich**, weil GitHub Pages keinen Node.js-Server ausführt und API-Schlüssel laut HugoSMP-Regel §3.5 niemals im Browser-Code stehen dürfen.
- Für den echten Live-Betrieb hostest du zusätzlich einfach `server.js` auf einem kleinen Node.js-Host (z. B. Render, Railway, Fly.io oder einem VPS). Sobald die Website über `server.js` läuft, schaltet das Frontend automatisch von der Vorschau auf den echten Online-Modus um!

## Auf GitHub hochladen & GitHub Pages aktivieren
1. Erstelle auf [github.com/new](https://github.com/new) ein neues leeres Repository.
2. Lade diesen Ordner hoch (entweder per **„Add file → Upload files“** auf GitHub — ohne `node_modules` und ohne `.env` — oder sauber per Git):
   ```bash
   git remote add origin https://github.com/<DEIN-USER>/<DEIN-REPO>.git
   git push -u origin main
   ```
3. Öffne im Repository **Settings → Pages**:
   - **Empfohlen:** Unter *Build and deployment → Source* auf **GitHub Actions** stellen (der Workflow `.github/workflows/pages.yml` veröffentlicht `public/` automatisch!).
   - **Alternative:** *Deploy from a branch* → `main` / `/ (root)` (die `index.html` im Hauptordner leitet automatisch auf `public/index.html` weiter).
4. Nach ca. 1 Minute ist deine Seite unter `https://<DEIN-USER>.github.io/<DEIN-REPO>/` live!

## Enthaltene Spiele
1. **Schiffe Versenken** — 10×10, komplette Flotte, Abstandsregel, `R`/Rechtsklick drehen, Treffer = nochmal dran.
2. **Wordle** — Live-1v1-Duell mit demselben deutschen 5-Buchstaben-Wort und Live-Farbgitter des Gegners.
3. **Codebreaker** — Wie Wordle, nur mit 4 oder 5 geheimen Ziffern (mit/ohne Wiederholung).
4. **Codenames** — 5×5-Wortfeld als **2v2-Teamduell** oder **Chef & Ermittler (1v1/Bot)**.
5. **Käsekästchen** — 4×4, 5×5 oder 6×6, Extra-Zug beim Schließen eines Kästchens.
6. **Sim** — Graphenspiel auf 6 Punkten (K₆): Wer ein eigenes Dreieck färbt, verliert sofort.
7. **Sprouts** — Freihand-Kurven auf SVG zeichnen, neuer Punkt auf jeder Kurve, keine Kreuzungen, max. 3 Anschlüsse pro Punkt.
8. **Kakao-Duell** — Das Marshmallow-Spiel von Mrs. Claus & Santa mit **Rematch-Modus** (jede Zahl 1–10 nur einmal, Rest mitnehmen erlaubt) und **Klassisch-Modus**.

## Datenschutz & Rechtliches (Deutschland)
- Eigenständige Seiten: `public/datenschutz.html` (`/datenschutz`) und `public/impressum.html` (`/impressum`) — DSGVO, BDSG, TDDDG, § 5 DDG, § 18 Abs. 2 MStV und HugoSMP-Pflicht-Fußzeile (§13).
- **Lokal gehostete Schriftarten** (`Baloo 2` und `Rubik` in `public/fonts/`) — keine Verbindung zu Google Fonts.
- **Lokale SVG-Avatare** als Standard — `mc-heads.net` nur optional bei `EXTERNAL_AVATARS=true`.
- **Kein Tracking / kein Cookie-Banner nötig.**
- Vor der Veröffentlichung bitte alle Platzhalter (`[Vor- und Nachname eintragen]`, Straße, PLZ/Ort, E-Mail, Hosting-Anbieter) direkt in den HTML-Dateien bzw. in `.env` ausfüllen und bei Bedarf rechtlich prüfen lassen.

## Lokal mit Node.js starten & testen
```bash
npm install
npm test
npm start
```
Öffne `http://localhost:3000`.
