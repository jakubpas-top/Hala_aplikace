# Rezervační a ERP systém multifunkční haly (TO-BE prototyp)

Interaktivní webový prototyp navržený na základě analýzy **AS-IS / TO-BE** procesu pronájmu multifunkční haly externím subjektům (Pásler Jakub, Vaněk Dušan).

## Pokryté role a BPMN dráhy (TO-BE)
1. **Externí nájemce** – podání online poptávky, kontrola zpráv, e-podpis elektronické smlouvy, online platba (včetně simulace 24h timeoutu), příjem vyúčtování.
2. **Rezervační a ERP systém** – automatická kontrola dostupnosti v kalendáři ČSLH a aktivních rezervací, triáž standardních vs. nestandardních akcí (~75 % / ~25 %), generování smluv a platebních odkazů, paralelní blokace termínu, automatické vyúčtování bezškodových akcí (~90 %) a sledování TO-BE metrik.
3. **Manažer provozu** – posuzování pouze nestandardních/rizikových akcí a stanovení individuální kauce.
4. **Hlavní ledař (tablet IP65)** – fyzická příprava haly (paralelně s blokací termínu), předání haly, převzetí a digitální záznam stavu majetku včetně fotodokumentace škod.
5. **Klubový účetní** – řešení výhradně škodních událostí a vyměření srážky z kauce dle fotodokumentace z tabletu.

## Spuštění na GitHub Pages
1. Nahrajte všechny soubory (`index.html`, `styles.css`, `app.js`, `README.md`) do kořene repozitáře.
2. V repozitáři otevřete **Settings → Pages**.
3. V sekci **Build and deployment** vyberte `Deploy from a branch`, větev `main` a složku `/ (root)`.
4. Po uložení bude aplikace dostupná na vaší GitHub Pages URL.

## Lokální spuštění
Stačí otevřít soubor `index.html` v libovolném moderním prohlížeči (stav aplikace se ukládá do `localStorage`).
