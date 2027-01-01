# CLAUDE.md

Repo: kalender-frankrijk

## Wat dit is

Eén kalender met alle data die ertoe doen voor Nederlanders en Belgen in Frankrijk: feestdagen en schoolvakanties, fiscale kalender, betaaldagen van pensioenen en uitkeringen, verkiezingen, seizoen en mijlpalen, verenigingen. Tien rubrieken, een iCal per rubriek, een kleine JSON-API, het blok "Vandaag in het kort" voor de dagelijkse nieuwsbrief van Nederlanders.fr en een WordPress-plugin voor Infofrankrijk. Een uitgave van Communities Abroad (bron: README.md).

## Live adres

https://kalender-frankrijk.vercel.app (bron: REGIE.md). De pagina op Infofrankrijk komt op https://infofrankrijk.com/kalender-frankrijk/ en het scherm Kalender in InfoPoche op https://infopoche.fr/#/kalender (bron: README.md, lib/afnemers.js).

## Opbouw

- api/: de Vercel-functies (ical.js, items.js, rubrieken.js, status.js, vandaag.js), een dunne laag
- lib/: model en controle (model.js), datumregels (datum.js), inlezen (bronnen.js, verrijking.js), ontdubbelen (ontdubbel.js), live banner (banner.js), rekenen en selectie (engine.js), iCal (ical.js), routes (api.js), bestemmingen (afnemers.js)
- data/rubrieken/: de eigen jaarkalender, één yaml-bestand per rubriek (tien stuks)
- data/verrijking-fiscaal.yaml: verrijking van de fiscale feeds
- data/bron/: laatste kopie van elke externe bron, plus status.json
- public/: startpagina (gegenereerd), pagina.html, themabeelden in public/beeld, plugin-kopie in public/plugin, zip in public/download
- scripts/: controleer, bronnen, themabeelden, lokale server, startpagina en plugin-zip
- wordpress/: de WordPress-plugin (bron) en haar handleiding
- docs/: ONTWERP.md, BRIEFING.md, FORUMLINK.md, JAARKALENDER-BRONNEN.md, MOCKUP.html
- test/: tests en fixtures
- .github/workflows/: bronnen.yml, controle.yml, december-checklist.yml

## Techniek

Node 22 of hoger, ES-modules, één productiepakket: yaml (vaste versie). sharp is alleen een bouwstap voor de themabeelden. Geen database. Scripts: `npm run controleer`, `npm test`, `npm run bronnen`, `npm run beelden`, `npm run bouw`, `npm run lokaal`.

## Externe diensten en namen van omgevingsvariabelen

- Vercel (hosting en functies, rewrite van /ical/:naam naar /api/ical)
- GitHub Actions (controle bij elke push, bronnen dagelijks om 04:30 UTC, december-checklist op 1 december)
- Ingelezen bronnen: calendrier.api.gouv.fr, data.education.gouv.fr, Google openbare feestdagkalenders FR en NL, de drie fiscale iCal-feeds van Infofrankrijk, verenigingen-kalender, nlfr-menu (/api/banner)
- WordPress op Infofrankrijk (plugin met shortcode [kalender_frankrijk])
- Er zijn geen sleutels nodig. De code leest alleen KALENDER_ROOT en PORT (lokale server en tests).

## Hoe het live gaat

Vercel importeert de repo zonder instellingen en bouwt bij elke push naar main opnieuw. Bij een rode controle bouwt Vercel gewoon door: een blok met een fout wordt overgeslagen en /api/status meldt ok: false. De plugin-zip staat in public/download en gaat mee in git. Na wijzigingen aan lib/afnemers.js of de plugin draait `npm run bouw` en wordt het resultaat mee gecommit (bron: README.md).

## Regels en besluiten

Bronnen: README.md en REGIE.md.
- De id van een item blijft altijd gelijk en is uniek (kleine letters, cijfers en streepjes).
- Een lang streepje in titel of tekst is een rode fout, gebruik een komma.
- Gebied alleen uit de vaste lijst, anders een departementsnummer.
- Status `te_verifieren` komt nooit in de API-lijst, de nieuwsbrief, InfoPoche of de pagina, alleen in de agenda-feeds met de toevoeging "(te verifiëren)".
- Google-kalenders zijn alleen aanvulling, nooit de enige bron voor een wettelijke feestdag.
- Een kopie van een bron wordt niet vervangen als het antwoord er verdacht uitziet.
- Voorrang bij ontdubbelen: eigen item, dan de officiële bron, dan Google.
- Tekst staat nooit in een url-veld.
- Wijzigingen aan data gaan via commits op main; de controle (`npm run controleer`) moet groen zijn.
- Rubriek `genieten` heet sinds 9 november 2026 "Franse tradities" (knopje "Tradities"); de id `genieten` blijft, want /ical/genieten.ics is het adres van bestaande agenda-abonnementen. Een id van een rubriek verander je nooit.
- Cache van de API (lib/api.js, CACHE): browser maximaal 5 minuten (max-age=300), CDN een uur (s-maxage=3600; Vercel leegt die bij elke nieuwe uitrol). Langer in de browser betekent dat een naamswijziging tot een uur half zichtbaar is in InfoPoche (gezien op 9-11-2026 bij de rubriek Tradities).
- `/api/items?id=<id>` levert één item op id (zelfde velden en filter als de lijst, bereik standaard een week terug tot 800 dagen vooruit, 404 bij onbekend, verborgen of voorbij); InfoPoche gebruikt dit voor gedeelde links naar items ver vooruit (9-11-2026).
- Naamdag: `data/naamdagen.json` (366 dagen, Wikidata P1750 CC0, 12 dagen uit fr.wikipedia CC BY-SA, gemaakt met `npm run naamdagen`, niet in een workflow) geeft het veld `naamdag` in /api/vandaag (hooguit drie namen, nooit op een wettelijke feestdag, bij elk probleem `null`). Bronvermelding staat in README en op de startpagina; noem Nominis en fetedujour.fr niet als bron en gebruik ze niet.
- Datum geschat: optioneel veld `datum_zeker: nee` (API: `datum_zeker: false`, anders `true`). Een titel met "(waarschijnlijke datum)" zonder dat veld is een rode fout in `npm run controleer`. InfoPoche toont dan geen "Gecontroleerd op" maar "Gebruikelijke datum, nog niet bevestigd door de organisator.". Staat nu op de 9 geschatte items in genieten.yaml; na bevestiging door de organisator het veld en de toevoeging in de titel weghalen.
- Verenigingen en departement (9-11-2026): `lib/gebied.js` leest de postcode (vijf cijfers; 97x en 98x drie cijfers; Corsica 200xx-201xx is 2A, 202xx-206xx is 2B; bij twijfel niets) uit de plaats of titel van een verenigingsitem en zet `gebied` op `[dep]`; zonder bruikbare postcode blijft `heel Frankrijk` staan en dat betekent bij herkomst verenigingen "onbekend". `/api/vandaag?dep=NN|geen` (alleen InfoPoche): verenigingsregels tellen alleen mee bij dat departement, `geen` laat ze alle weg, onbekend gebied telt nooit mee, Café Jeudi blijft, ongeldige waarde is `geen`. Zonder `dep` is het antwoord ongewijzigd (de nieuwsbrief van Nederlanders.fr gebruikt dat; `test/gebied.test.js` bewaakt het). `/api/items` en de kalender tonen alle verenigingsitems aan iedereen.
- Maanstand (9-11-2026): `/api/vandaag` heeft het additieve veld `maan` (`{fase, naam}` of `null`), berekend in `lib/maan.js` (Meeus hoofdstuk 49, geen pakket). Hoofdfase op de Franse kalenderdag van het moment, anders de tussenfase; acht vaste fase-sleutels (nieuwe-maan, wassende-sikkel, eerste-kwartier, wassende-maan, volle-maan, afnemende-maan, laatste-kwartier, afnemende-sikkel). Geverifieerd tegen IMCCE en USNO (fixture `test/fixtures/maanfasen.json`); bestaande velden ongewijzigd, want de nieuwsbrief gebruikt dit eindpunt.
- Feestdagen (10-11-2026): titel is de Nederlandse naam met de Franse erachter (`FEESTDAG_NL` in lib/bronnen.js), na de vaste zin volgt per feestdag één toelichting (`FEESTDAG_UITLEG`; 1 mai en Pinksteren gecontroleerd op service-public F2405). `titelSleutel` in lib/ontdubbel.js herkent de naam voor en tussen de haakjes, zodat Google-dubbelingen wegvallen.
- Werkgebied (02-12-2026): de meeste verenigingsitems hebben geen postcode en dus gebied `heel Frankrijk` (onbekend). `scripts/bronnen.js` haalt daarom ook `locaties.json` van verenigingen-kalender op (`data/bron/ver-locaties.json`, {vereniging-id: {lat, lon, radius_km, locatie_label}}, validatie: object met minstens een locatie met numerieke lat, lon en radius_km, anders blijft de kopie staan). `data/dep-centra.json` heeft de middelpunten van de departementen (kopie van if-mobiel `streek.centra`, zwaartepunten uit gregoiredavid/france-geojson, alleen om te ordenen en af te meten). `verenigingItems(data, datum, {locaties, centra})` zet op een item zonder postcode (en niet van de nationale vereniging `nederlanders-fr` of regio "Nationaal") het ADDITIEVE veld `werkgebied`: departementsnummers waarvan het middelpunt hemelsbreed (haversine, `werkgebied()` in lib/gebied.js) binnen `radius_km` ligt, op afstand gesorteerd, hooguit 12. `gebied` blijft ongewijzigd ("heel Frankrijk"), dus InfoPoche, iCal en nieuwsbrief tonen hetzelfde. `/api/vandaag?dep=NN` telt een verenigingsregel mee als `gebied` of `werkgebied` het departement bevat; zonder `dep` is het antwoord ongewijzigd. `/api/items` stuurt `werkgebied` mee (alleen als het er is). Het werkgebied omvat ook elk departement waar dezelfde vereniging in de data een event met postcode heeft (zo komt NVLR ook in 34; zelfde regel als InfoPoche); samen hooguit 12, op afstand gesorteerd. Tests: test/werkgebied.test.js.
- Lettertypen (14-12-2026): Mulish en Poppins zelf gehost in `public/fonts/` (woff2 latin en latin-ext, `fonts.css`), geen verzoek naar Google Fonts (privacyverklaring 2.4). De pagina's `index.html`, `kalender.html` en `pagina.html` laden `/fonts/fonts.css`; de WordPress-plugin laadt zelf geen lettertypen.
- Open volgens REGIE.md: nieuwsbrief tekent de regels van "Vandaag in het kort", plugin installeren in WordPress, bosbrand koppelen, invulscherm in Cockpit.

## Kalender houdt nooit op (30-12-2026)
- Tien jaar vooruit (`JAREN_VOORUIT`, `lib/berekend.js`): de Franse feestdagen worden aangevuld na de laatste dag uit de officiële bron; vanaf 2027 (lopend jaar min een, en later) worden soldes (vaste regel, service-public F24037), Fête des mères en de Hemelvaartbrug berekend. Vaste dagen (Valentijn, paasdag, pinksterdag, kerstavond, tweede kerstdag NL, oudejaar, Koningsdag, Moederdag, Vaderdag, speelse dagen) zijn eigen items met een regel in `data/rubrieken/`; Google is alleen aanvulling. Regel "jaarlijks DD-MM, niet op zondag" schuift naar de zaterdag (Koningsdag).
- Bron en handwerk gaan voor: een eigen item met hetzelfde id (of dezelfde titel op dezelfde dag) vervangt het berekende. Een eenmalige afwijking van de soldesregel (verlenging per arrêté) is altijd handwerk.
- Tests mogen nooit op de dagelijks ververste `data/bron` leunen: gebruik `test/fixtures/` en `laadAlles(root, {bron, vandaag})` met `test/fixtures/echt/bron`. De controle van de echte data doet `npm run controleer`.
- Dagbanner van Nederlanders.fr in /kalender (31-12-2026, akkoord eigenaar): alleen op bericht `nlfr-dagbanner` van www.nederlanders.fr of nlfr-v2.vercel.app, bovenaan het blok van de gekozen dag; zonder bericht verandert er niets. Geen inhoud van de kalender.

## Laatst nagelopen

Laatst nagelopen: 2 december 2026
- Café Jeudi op een andere dag (30-12-2026): staat de banner van nlfr-menu op een andere weekdag dan donderdag (Café Jeudi du Matin, vrijdag 1 januari), dan is dat een eigen item voor die ene datum (`cafeJeudiBijzonder`); het weekritme blijft donderdag 18.00 tot 19.30. De nieuwsbriefregel zegt vanochtend, vanmiddag of vanavond naar de begintijd en gebruikt de titel van de banner.
- Café Jeudi volgt de schakelaar (akkoord eigenaar 31-12-2026): zet de eigenaar hem op nee in https://www.nederlanders.fr/beheer/cafejeudi, dan vervalt precies die donderdag (veld `vervallen` van /api/banner van nlfr-menu; `metCafeJeudiStand` in lib/bronnen.js). `/api/items` en de iCal lezen de banner daarvoor live, terugval op de kopie, CDN 5 minuten in plaats van een uur. Niets kiezen verandert niets aan de kalender.
- Eigenaar 31-12-2026: aan de werking van de kalender nooit zomaar iets wijzigen. Alleen doen wat gevraagd is; een nieuwe regel of automatisme eerst voorleggen.

- Berichten aan de pagina eromheen (31-12-2026, akkoord eigenaar, alleen weergave): `/kalender` stuurt bij een dagkeuze `{type: 'kalender-gekozen', datum}` (Nederlanders.fr wisselt dan de dagbanner) en herhaalt hoogte en dagplek op `{type: 'kalender-vraag'}`; bij `?dag=` meldt het op breed de plek van de daglijst.
- Daglijst en bediening (31-12-2026, akkoord eigenaar op auditpunten 2, 4 en 5): het dagblok toont wat die dag begint en ingeklapt "Loopt ook" (open als er verder niets is); één gekozen datum voor markering, weergaven, `?dag=` en het bericht aan de pagina eromheen; datum en afspraak zijn losse knoppen; op breed ook de weergave Lijst. Schermtests in `test/kalender-dom.test.js` draaien alleen met jsdom (`npm install`), niet in de controle-workflow (`--omit=dev`).

## Werktak kalender-2027 (31-12-2026, opdracht eigenaar, nog niet op main)
- Betaaldata 2027 nagekeken bij SVB, France Travail en Assurance retraite (31-12-2026). AOW 2027 staat als aanvulling in uitkeringen.yaml (`aanvulling: ja`): wijkt in `ontdubbel` voor dezelfde titel op dezelfde dag uit de fiscale feed. France Travail per maand drie datums (opening, eerste betaling, laatste dag). Carsat Alsace-Moselle is een eigen reeks. Agirc-Arrco 2027 na januari: verwachte datum (`datum_zeker: nee`).
- Schoolvakanties: `end_date` van de bron is de hervattingsdag; het item eindigt de dag ervoor (ook in de agenda).
- `/api/afspraak?id=&datum=`: één VEVENT voor de knop "Zet in mijn agenda". `datum_zeker: nee` en te_verifieren zijn altijd TENTATIVE, `geannuleerd` wordt CANCELLED. Abonnementsadressen en UID's ongewijzigd.
- Dagverhalen: `data/verhalen/JJJJ-MM.yaml` en `jaarlijks-MM.yaml` (lib/verhalen.js), technisch gecontroleerd door `scripts/controleer-verhalen.js` en `npm run controleer`; alleen status gecontroleerd is openbaar via `/api/verhalen?maand=`. Nooit in iCal of nieuwsbrief. Interface voor schrijvers: docs/KALENDER-REDACTIONELE-INTERFACE-V1.md. `data/dagbanner-beelden.json` is een kopie van de namen in nlfr-v2 public/dagbanners (bij nieuwe illustraties bijwerken).
- Mijn omgeving (kalender.js, regels in kalender-weergave.js `regioOordeel`): gemeente via geo.api.gouv.fr alleen na een klik, alleen in het geheugen. De straal raakt alleen uitjes (verenigingen, buiten, genieten) met een departement; verplichtingen blijven altijd staan. Nooit een kilometergetal bij een item: de bronnen hebben geen precieze plek.
- Dagbanner met Morgen of Nog een week: nlfr-v2 stuurt `doel` mee; het frame toont "Naar <dag>".
- Jaarcontrole met de hand: `node scripts/jaarcontrole.js 2027 --banners <nlfr-v2>/lib/app/dagbanner-dagen.json`.
