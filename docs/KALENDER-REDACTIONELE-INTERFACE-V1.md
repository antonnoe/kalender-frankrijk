# Kalender Frankrijk: redactionele interface, versie 1

Voor wie dagverhalen schrijft zonder toegang tot de code (ook een AI-assistent). Dit document is volledig: wat hier staat,
controleert `node scripts/controleer-verhalen.js`. Voorbeelden: `docs/voorbeelden/` (testgegevens, nooit productie).
Bestaande inhoud per dag: `docs/KALENDER-REDACTIONELE-INVENTARIS-2027.json`.

## A. Bestandsformaat

YAML (UTF-8, spaties, geen tabs). Een bestand is een reeks blokken; elk blok begint met `- id:`. Tekst met een dubbele
punt, aanhalingsteken of `#` zet je tussen dubbele aanhalingstekens. Lange tekst schrijf je met `|` (zie voorbeelden).

## B. Bestandsnamen en mappen

```
data/verhalen/2027-01.yaml        verhalen met een vaste datum in januari 2027
data/verhalen/2027-02.yaml        ...
data/verhalen/jaarlijks-01.yaml   verhalen die elk jaar in januari terugkomen (veld jaarlijks)
```
Een verhaal staat in het bestand van zijn eigen maand; een verkeerd bestand is een fout. Lever per maand één bestand aan.

## C. Velden

Verplicht: `id`, `categorie`, `kop`, `opening`, `tekst`, `bronnen`, `status`, en precies één van `datum` of `jaarlijks`.

| Veld | Verplicht | Inhoud |
|---|---|---|
| id | ja | zie E |
| datum | een van beide | `JJJJ-MM-DD`, het verhaal verschijnt op die dag |
| jaarlijks | een van beide | `"MM-DD"`, het verhaal verschijnt elk jaar op die dag (zie S) |
| categorie | ja | zie D |
| kop | ja | pakkende inhoudelijke kop, hooguit 90 tekens |
| opening | ja | één of twee zinnen die nieuwsgierig maken, hooguit 220 tekens; staat altijd zichtbaar |
| tekst | ja | het verhaal, richtlijn 80 tot 150 woorden, hooguit 220 woorden en 1500 tekens; achter "Lees verder" |
| primair | nee | `ja` (standaard) of `nee`; zie N |
| banner | nee | naam van de dagbanner-illustratie, zie I |
| items | nee | lijst van id's van kalenderitems die bij het verhaal horen, zie J |
| gebied | nee | `heel Frankrijk` (standaard), `Nederland`, `Elzas-Moezel`, `zone A/B/C`, `kust`, `bergdepartementen`, of een lijst departementsnummers `[24, 47]`, `[2A]` |
| plaats | nee | `{naam, insee, lat, lon}`, zie G |
| jaartal | nee | het jaar van de gebeurtenis (heel getal), voor jubilea |
| bronnen | ja | lijst, zie H |
| status | ja | `concept`, `gecontroleerd` of `afgekeurd`, zie H |
| gecontroleerd_op | bij gecontroleerd | `JJJJ-MM-DD` |
| gecontroleerd_door | bij gecontroleerd | een rol, nooit een persoonsnaam (bijvoorbeeld `eindredactie`) |
| vervolg | nee | `{tekst, url}`: één praktische vervolgstap (museum, route, programma), https, tekst hooguit 120 tekens |
| vervangt | nee | id van het verhaal dat dit verhaal vervangt, zie Q |
| opmerking | nee | interne notitie, wordt niet getoond |

Elk ander veld is een fout.

## D. Categorieën

`geschiedenis`, `revolutie`, `geboortedag`, `sterfdag`, `herdenking`, `nederlandse-sporen`, `belgische-sporen`,
`streektraditie`, `taal-en-gebruiken`, `gastronomie-en-wijn`, `kunst`, `literatuur`, `film`, `muziek`,
`wetenschap-en-techniek`, `natuur-en-seizoenen`, `jubileum`, `wetenswaardigheid`, `uitstapje`.

## E. Unieke identifiers

`verhaal-<datum>-<onderwerp>` of `verhaal-jaarlijks-<MM-DD>-<onderwerp>`, alleen kleine letters, cijfers en streepjes.
Voorbeeld: `verhaal-2027-07-14-bestorming-bastille`, `verhaal-jaarlijks-04-14-christiaan-huygens`.
Het id begint altijd met de datum van het verhaal. Een id is uniek over alle bestanden en verandert nooit, ook niet na
een correctie (zie Q).

## F. Datums en terugkerende verhalen

Datums zijn tekst `JJJJ-MM-DD` (en `"MM-DD"` bij jaarlijks), Europese kalender, geen tijd. Een verhaal heeft één dag.
Een verhaal over een periode (de oogstmaand, een tentoonstelling) zet je op de beginnende of meest passende dag. Een
jaarlijks verhaal op `02-29` verschijnt alleen in schrikkeljaren.

## G. Regionaal en geografisch

`gebied` zegt voor wie het verhaal vooral telt; het verhaal blijft altijd landelijk zichtbaar. `plaats` alleen als het
verhaal over één echte plek gaat: `naam` (gemeente of plek), `insee` (INSEE-gemeentecode van 5 tekens, Corsica `2A`/`2B`,
bijvoorbeeld `69123` voor Lyon), en eventueel `lat` en `lon` van het gemeentecentrum (beide of geen). Geen huisadressen.
Een postcode is geen INSEE-code.

## H. Bronnen en status

Elke bron: `{houder, url, geraadpleegd}`, optioneel `titel`, `gewijzigd` (de wijzigingsdatum die de bron zelf noemt) en
`jaar`. `houder` is de instelling (BnF, Archives nationales, Ville de Lyon, een museum); `url` is het directe https-adres
van de pagina; `geraadpleegd` is de dag dat de pagina echt is gelezen. Verzin nooit een datum. Een zoekresultaat, een
AI-antwoord of een ongedateerde commerciële pagina is geen bron.

`status`:
- `concept`: technisch klaar, inhoud nog niet nagekeken. Komt nooit op de openbare kalender.
- `gecontroleerd`: een mens of tweede controleur heeft de feiten tegen de bronnen gelegd; dan ook `gecontroleerd_op`
  en `gecontroleerd_door`. Alleen dit wordt getoond.
- `afgekeurd`: blijft bewaard maar wordt nooit getoond.
`gecontroleerd_op` invullen bij een andere status dan gecontroleerd is een fout (tegenstrijdig).

## I. Dagbanners en illustraties

De dagbanner op Nederlanders.fr is de korte teaser; het dagverhaal is de verdieping. De bestaande banner (titel, tekst,
illustratie) per dag staat in de inventaris (veld `banner`). Wil je dat het verhaal aansluit, gebruik dan dezelfde
illustratie in `banner`. Toegestane namen staan in `data/dagbanner-beelden.json` (bijvoorbeeld `quatorze-juillet`,
`wapenstilstand`, `driekoningen`). Een onbekende naam is een fout; een andere illustratie dan de banner van die dag geeft
een waarschuwing. Nieuwe illustraties maak je niet zelf: vraag ze aan.

## J. Kalenderitems

Een verhaal is nooit een afspraak. Hoort er een echte afspraak bij (een feestdag, een tentoonstelling met data), dan
staat die als kalenderitem in `data/rubrieken/` en noem je het id in `items`. Bestaande id's per dag staan in de
inventaris (`cultureel`, `praktisch`, `loopt_ook`). Een id dat niet bestaat is een fout.

## K. Agenda (iCal)

Dagverhalen komen nooit in een agenda-feed, de nieuwsbrief of de knop "Zet in mijn agenda". Een bezoekbare activiteit
lever je als kalenderitem (formaat: `docs/voorbeelden/rubriek/buiten.yaml`, regels in README en `lib/model.js`), met
datum, eventueel `tijd: "10:00-18:00"` (tijdzone Europe/Paris), `gebied` en een bron van de organisator voor dat jaar.
Een niet bevestigde datum krijgt `datum_zeker: nee` (in de agenda: voorlopig, nooit bevestigd). Geen verzonnen tijden:
zonder bekende tijd geen `tijd`.

## L. Ontbrekende gegevens

Laat een optioneel veld weg als je het niet zeker weet. Geen plaats is beter dan een verkeerde plaats. Kun je een dag
niet met een betrouwbare bron vullen, lever dan niets voor die dag; de inventaris toont hem als ontbrekend. Nooit
opvultekst om een dag te halen.

## M. Lengte en opmaak

Kop hooguit 90 tekens, opening hooguit 220, tekst 80 tot 150 woorden (meer dan 220 is een fout). Gewoon Nederlands in de
je-vorm, korte zinnen, een Franse term met korte uitleg. Een witregel is een nieuwe alinea. Geen HTML, geen links in de
tekst (gebruik `vervolg`), geen lange streepjes (gebruik een komma), geen emoji. Geen verzonnen citaten of anekdotes.
Bij oorlog en rampen een ingetogen toon. Openingstijden en prijzen nooit uit het hoofd: verwijs met `vervolg`.

## N. Meer verhalen op één dag

Per dag hooguit één verhaal met `primair: ja`; een tweede verhaal krijgt `primair: nee` en verschijnt eronder als korte
extra vermelding. Een verhaal met een vaste `datum` gaat voor een `jaarlijks` verhaal op dezelfde dag.

## O. Validatie en foutmeldingen

```
node scripts/controleer-verhalen.js data/verhalen/2027-03.yaml
node scripts/controleer-verhalen.js            (alles in data/verhalen)
npm run controleer                              (de hele kalender, ook de verhalen)
```
Elke fout noemt bestand, regel en wat er mis is, in gewoon Nederlands; exitcode 1 bij een fout. Gecontroleerd worden:
ongeldige datums, dubbele id's, id dat niet bij de datum past, ontbrekende of onbekende velden, ongeldige categorie,
ontbrekende of onvolledige bron, ongeldig gebied of INSEE-code, onbekende illustratie, onbekend kalenderitem,
tegenstrijdige status, twee primaire verhalen op één dag, dezelfde tekst twee keer, lengte. Waarschuwingen (geen fout):
u-vorm, te kort, illustratie wijkt af van de banner, tekst die klinkt als een afspraak.
Een technisch correct bestand is nog geen inhoudelijk gecontroleerd verhaal: daarvoor is alleen het veld `status`.

## P. Dubbelen voorkomen

Kijk in de inventaris wat er op die dag al staat (banner, items, verhaal). Schrijf geen tweede verhaal over hetzelfde
onderwerp op een andere dag. Herhaal de bannertekst niet letterlijk; verdiep hem.

## Q. Correcties

Een gepubliceerd verhaal verbeteren: pas het blok aan en zet `gecontroleerd_op` op de nieuwe datum. Een verhaal echt
vervangen door een ander: nieuw blok met een nieuw id en `vervangt: <oud id>`; het oude blok blijft staan (geschiedenis)
en wordt niet meer getoond. Of zet het oude op `status: afgekeurd`. Verwijder nooit een id en hergebruik nooit een id.

## R. Per maand toevoegen

1. Lever één bestand `JJJJ-MM.yaml` aan.
2. De bouwer draait `node scripts/controleer-verhalen.js` op dat bestand; pas bij nul fouten gaat het naar `data/verhalen/`.
3. `npm run controleer` en `npm test` moeten groen blijven.
4. `node scripts/jaarcontrole.js 2027 --banners <dagbanner-dagen.json>` werkt de inventaris bij.
Een fout in één verhaal maakt de rest van de kalender nooit onbruikbaar: de bezoeker ziet dan alleen de verhalen niet.

## S. Hergebruik in volgende jaren

Een verhaal dat elk jaar klopt (een geboortedag, een vaste traditie) zet je in `jaarlijks-MM.yaml` met `jaarlijks`.
Een verhaal dat alleen in één jaar klopt (een jubileum "honderd jaar geleden", een gebeurtenis met een jaartal in de
kop) krijgt een vaste `datum`. In een jubileumjaar mag een vast verhaal het jaarlijkse op die dag tijdelijk vervangen
(zie N). Controleer vóór elke jaarwisseling met de jaarcontrole welke verhalen opnieuw moeten worden nagekeken.
