# DESIGN_TOKENS.md — Sistema Visivo HYPER (Pure Black OLED & Liquid Glass Nativo iOS 26)

## 1. Principi Visivi e Separazione dei Layer
- **Pure Black OLED (`#000000`):** sfondo assoluto privo di patine blu diffuse, per contrasto infinito e minimo consumo energetico su schermi OLED.
- **Layer Contenuti (Matte Charcoal — `SurfaceCard`):** tutte le card informative, le righe serie e gli input usano superfici matte `#121214` (o `rgba(255, 255, 255, 0.06)` per livelli annidati) su canvas `#000000`, con bordi da `0.5px` (`rgba(255, 255, 255, 0.09)`), raggi ampi (`24px`–`28px`) e spaziatura interna generosa (`20px`). Zero blur sulle card statiche per massima leggibilità e fluidità a 120Hz.
- **Layer Controlli Flottanti (Liquid Glass Nativo — `GlassView` + `GlassContainer`):** riservato **esclusivamente** agli elementi flottanti e interattivi — Barra Timer/Cronometro (`LiquidGlassTimerDock`), pulsanti circolari header/chiudi (`LiquidGlassButton`), CTA flottanti, barra accessoria (`NativeTabs.BottomAccessory`), Tab Bar nativa (`NativeTabs`) e banner toast superiori — usando `GlassView` + `GlassContainer` con `isInteractive={true}` in tema `obsidian`, con fallback automatico solido ad alto contrasto in tema `highContrast`, con *Riduci trasparenza* attivo o quando `isLiquidGlassAvailable()` è `false`.
- **Gerarchia Azioni:** bottoni primari/flottanti chiari ad alto contrasto (`#FFFFFF` / `#000000` o `LiquidGlassButton` interattivo), bottoni secondari traslucidi scuri; accenti semantici discreti (ciano `#2DD4BF` per recupero attivo, arancio `#FB923C` per ultimi 5s, menta `#4ADE80` per `+` e completamenti, ambra `#F5B73B` per PR).
- **Iconografia Nativa:** esclusivamente SF Symbols tramite `expo-symbols` (`SymbolView`) e la prop `sf` su `NativeTabs` su iOS, con fallback leggero solo su Android/web. Zero emoji.

## 2. Palette Colori

### Tema Default: `obsidian` (Pure Black OLED)
| Token | Valore | Utilizzo |
|---|---|---|
| `bg.canvas` | `#000000` | Sfondo base schermate (nero OLED puro) |
| `bg.elevated` | `#121214` | Card contenuti principali (`SurfaceCard`), fogli modali |
| `surface.card` | `#121214` | Card matte dark charcoal |
| `surface.cardSubtle` | `rgba(255, 255, 255, 0.06)` | Righe interne, contenitori annidati |
| `surface.border` | `rgba(255, 255, 255, 0.09)` | Bordo sottile `0.5px` card contenuti |
| `surface.borderHighlight` | `rgba(255, 255, 255, 0.16)` | Stato selezionato o bordo superiore di enfasi |
| `glass.fallbackSurface` | `rgba(28, 28, 32, 0.80)` | Fallback controllato per `LiquidGlassSurface` quando Liquid Glass nativo non è disponibile |
| `glass.border` | `rgba(255, 255, 255, 0.14)` | Bordo sottile fallback controlli flottanti |
| `button.primaryBg` | `#FFFFFF` | Bottone primario a pillola piena |
| `button.primaryText` | `#000000` | Testo/icona su bottone primario |
| `button.secondaryBg` | `rgba(255, 255, 255, 0.10)` | Bottone secondario a pillola traslucida scura |
| `button.secondaryText` | `#FFFFFF` | Testo/icona su bottone secondario |
| `text.primary` | `#FFFFFF` | Titoli, numeri carico/rip, timer |
| `text.secondary` | `#9A9AA3` | Sottotitoli, storico inline `Prec:`, etichette colonna |
| `text.muted` | `#63636B` | Placeholder, stati disabilitati |
| `accent.positive` | `#4ADE80` | Azione `+`, serie completata (`Fatto`), salvataggio riuscito |
| `accent.rest` | `#2DD4BF` | Recupero attivo (ciano discreto), barra progresso timer |
| `accent.pr` | `#F5B73B` | Nuovo Record Personale (PR), badge trofeo |
| `accent.warning` | `#FB923C` | Pre-avviso ultimi 5s, tint vetro fine recupero, badge `W` |
| `accent.danger` | `#FF453A` | Elimina serie, abbandona sessione |

### Bagliore Ambientale Discreto (Hero / Fondo Modale)
Quasi assente in stato normale; applicato esclusivamente come glow radiale organico molto discreto dietro l'area hero o sul fondo delle modali (opacità controllata, immobile con *Riduci movimento* attivo).

| Stato | Colori Glow | Opacità max (`obsidian`) |
|---|---|---|
| `idle` (normale) | `#3A3A44` -> `#000000` | `0.07` |
| `resting` (recupero attivo) | `#22C55E` -> `#052E16` | `0.14` |
| `prUnlocked` (sblocco PR) | `#F59E0B` -> `#451A03` | `0.16` |

### Tema Alternativo: `highContrast` (Daylight / Esterno)
| Token | Valore | Utilizzo |
|---|---|---|
| `bg.canvas` | `#FFFFFF` | Sfondo ad alta leggibilità sotto luce diretta |
| `bg.elevated` | `#F4F5F7` | Card contenuti matte chiare |
| `surface.card` | `#F4F5F7` | Card solide ad alto contrasto |
| `surface.cardSubtle` | `#E8EBEF` | Righe interne, contenitori secondari |
| `surface.border` | `#CBD5E1` | Bordo netto `1px` ben visibile |
| `button.primaryBg` | `#09090B` | Bottone primario a pillola piena ad alto contrasto |
| `button.primaryText` | `#FFFFFF` | Testo/icona su bottone primario |
| `button.secondaryBg` | `#E2E8F0` | Bottone secondario a pillola |
| `button.secondaryText` | `#09090B` | Testo/icona su bottone secondario |
| `text.primary` | `#09090B` | Contrasto massimo su numeri e titoli |
| `text.secondary` | `#334155` | Testi secondari e storico inline |
| `accent.positive` | `#15803D` | Azione `+` e serie completata |
| `accent.rest` | `#0F766E` | Recupero attivo |
| `accent.pr` | `#B45309` | Record Personale |
| `accent.warning` | `#C2410C` | Pre-avviso ultimi 3–5s, badge `W` |
| `accent.danger` | `#B91C1C` | Azioni distruttive |

## 3. Tipografia
- Famiglia: Font di sistema iOS (`SF Pro` via default React Native).
- Regola obbligatoria: ogni valore numerico dinamico usa `MonoText` (`fontVariant: ['tabular-nums']`).

| Scala | Size / LineHeight | Weight | Uso |
|---|---|---|---|
| `displayTimer` | `34 / 38` | `700` | Timer recupero principale e cronometro |
| `h1` | `30 / 36` | `700` | Titolo schermata principale iOS |
| `h2` | `19 / 24` | `600` | Titolo scheda / nome esercizio nella card |
| `body` | `15 / 21` | `500` | Testo principale, input carico/ripetizioni |
| `caption` | `13 / 18` | `500` | Storico inline (`Prec:`), metadati |
| `micro` | `11 / 14` | `600` | Intestazioni colonne tabella (`SET`, `KG`, `RIP`, `RIR`) |

## 4. Badge Tipi Serie (Colori Semantici)
- `N` (Normale): testo neutro `text.secondary`, sfondo `rgba(255, 255, 255, 0.07)`
- `W` (Riscaldamento): testo `accent.warning`, sfondo `rgba(251, 146, 60, 0.16)`
- `D` (Drop-set): testo `#C4B5FD`, sfondo `rgba(196, 181, 253, 0.16)`
- `F` (Cedimento): testo `accent.danger`, sfondo `rgba(255, 69, 58, 0.16)`
- `M` (Myo-reps / Rest-pause): testo `accent.positive`, sfondo `rgba(74, 222, 128, 0.16)`

## 5. Spaziature, Raggi e Target Tattili
- Griglia spaziatura: `4, 8, 12, 16, 20, 24, 32 px`.
- Padding laterale schermate: `16 px`.
- Padding interno `SurfaceCard`: `20 px`.
- Raggi bordo: `card: 26` (`24`–`28 px`), `cardCompact: 20`, `pill: 999`, `input: 14`, `button: 999`, `badge: 8`.
- Bordi card contenuti: `0.5 px` in `obsidian`, `1 px` in `highContrast`.
- **Altezza minima controlli in sessione:** righe input `>= 44 px`, pulsanti timer e CTA principali `>= 48 px`, pulsante circolare/check `>= 44x44 px`.
- **Safe Area:** su iOS 26 la pillola sessione usa `NativeTabs.BottomAccessory`; sui fallback si posiziona sopra la Tab Bar rispettando sempre `insets.bottom`.

## 6. Mappa Feedback Aptico (`expo-haptics`)
- Cambio tab / apertura menu / incremento rapido `±2.5`, `±15s`: `ImpactFeedbackStyle.Light`
- Spunta serie completata (`Fatto`): `ImpactFeedbackStyle.Medium`
- Pre-avviso ultimi 3s del recupero: `ImpactFeedbackStyle.Rigid`
- Fine recupero: `NotificationFeedbackType.Warning`
- Sblocco Nuovo PR: `NotificationFeedbackType.Success`
