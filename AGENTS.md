# AGENTS.md — Regole Operative per HYPER

Leggi sempre questo file insieme a `docs/SPEC.md`, `docs/DESIGN_TOKENS.md`, `docs/DATA_MODEL.md` e `docs/ROADMAP.md` prima di proporre o modificare codice.

## 1. Stack e Struttura del Progetto
- **Framework:** React Native + Expo (TypeScript strict), Expo Router con radice in `src/app/`.
- **React Compiler:** attivo nel progetto. Rispetta rigorosamente le Rules of React (niente mutazioni durante il render, stato immutabile); evita `useMemo`/`useCallback` superflui salvo necessità misurate.
- **Compatibilità Expo Go (Milestone 1–5):** NON installare pacchetti che richiedono build native custom (AdMob, HealthKit, ActivityKit, Watch) fino alla Milestone 6. Ogni pacchetto Expo va aggiunto esclusivamente con `npx expo install`.
- **Navigazione nativa iOS:** usa `NativeTabs` da `'expo-router/native-tabs'` (`minimizeBehavior="never"`) con `NativeTabs.BottomAccessory` per la pillola sessione fluttuante su iOS 26+ (con fallback `LiquidGlassSurface` su piattaforme/versioni precedenti) e modali native `Stack` (`presentation: 'formSheet'`).
- **Database:** `expo-sqlite` API moderna (`openDatabaseSync`, `runSync`/`getAllSync`, `withTransactionAsync`, `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`). NON usare mai la vecchia API legacy `SQLite.openDatabase` con callback WebSQL.
- **Stato UI:** `zustand` per stato reattivo in memoria sincronizzato con SQLite.

## 2. Regole UI, Ergonomia e Stile (iOS 26 Pure Black OLED + Liquid Glass)
- **Zero emoji nell'interfaccia utente:** su iOS usa **esclusivamente Apple SF Symbols** tramite `SymbolView` (`expo-symbols`) e la prop `sf` su `NativeTabs.Trigger.Icon`. Non usare `Ionicons` nell'interfaccia iOS (eventuali fallback vettoriali minimi sono consentiti solo su Android/web).
- **Superfici e gerarchia visiva:**
  - Tema dark default (`obsidian`): canvas principale nero OLED puro `#000000`, zero patine blu diffuse.
  - Card contenuti (`SurfaceCard`): superfici matte dark charcoal (`#121214` / `rgba(255, 255, 255, 0.06)`), border-radius ampio (`24px`–`28px`), bordo sottile `0.5px` (`rgba(255, 255, 255, 0.09)`), ampio respiro interno.
  - Liquid Glass nativo (`LiquidGlassSurface` basato su `GlassView` da `expo-glass-effect` con `isLiquidGlassAvailable()` e fallback elegante): riservato **esclusivamente** agli elementi flottanti e di controllo (Tab Bar nativa, pillola sessione fluttuante, pulsanti circolari header/chiudi, banner toast superiori), mai applicato a tutte le card statiche di contenuto.
  - Bottoni primari: pillola bianca piena `#FFFFFF` con testo `#000000` (in `highContrast`: pillola nera `#09090B` con testo `#FFFFFF`); bottoni secondari: pillola traslucida scura; un singolo accento pulito menta/verde chiaro per azioni positive/aggiunta (`+`, serie completate) e ambra per i PR.
  - Bagliore ambientale: quasi assente in stato normale; ammesso solo un glow radiale organico molto discreto dietro l'area hero o sul fondo delle modali.
- **Componenti nativi iOS dove appropriato:** usa `ActionSheetIOS` su iOS per menu contestuali rapidi (con fallback coerente su altre piattaforme) e `presentation: 'formSheet'` per i fogli modali nativi.
- **Numeri sempre monospaziati:** applica `fontVariant: ['tabular-nums']` a ogni timer, cronometro, carico, ripetizione, RIR, volume, distanza e durata tramite il componente `MonoText`.
- **Ergonomia da palestra (una mano):** ogni target cliccabile deve avere area minima `44x44 pt` (preferibilmente `48x48 pt` per i pulsanti usati tra le serie).
- **Accessibilità e batteria:** rispetta `AccessibilityInfo.isReduceMotionEnabled()` e `AccessibilityInfo.isReduceTransparencyEnabled()`; supporta il cambio tema tra `obsidian` (default OLED `#000000`) e `highContrast` (Daylight).
- **Nomi e copyright:** non citare mai nomi di app o brand terzi nel codice, nei commenti o nei testi dell'interfaccia.

## 3. Regole di Dominio Inviolabili (Logica Allenamento)
- **Timer e cronometri basati su timestamp UTC:** salva sempre `started_at_ms`, `target_end_at_ms` e `paused_remaining_ms` in SQLite. Mai basare la durata su un semplice `setInterval` che incrementa un contatore in RAM.
- **Persistenza anti-crash:** ogni spunta di serie, modifica di carico/ripetizioni o cambio timer deve essere scritto subito su SQLite. Alla riapertura dell'app, se esiste una sessione `in_progress`, deve essere ripristinata senza perdita di dati.
- **Esclusione serie di riscaldamento (`W`):** le serie di tipo `W` sono escluse da volume totale, conteggio serie allenanti settimanali per muscolo e calcolo PR / 1RM.
- **Calcolo volume coerente:**
  - Bilanciere/macchine/cavi: `carico * ripetizioni`.
  - Manubri con flag `dumbbell_weight_mode = 'per_hand'`: `carico * 2 * ripetizioni`.
  - Corpo libero: supporta carichi negativi (es. `-20 kg` per assistiti) senza produrre volumi negativi; il calcolo usa `max(0, peso_corporeo_utente + carico_aggiunto) * ripetizioni` se il peso corporeo è registrato, altrimenti traccia le ripetizioni e il solo sovraccarico positivo.
- **Stima 1RM:** usa formula Epley (`peso * (1 + rip / 30)`) solo per serie completate non-`W` con `1 <= rip <= 15`. Sopra le 15 ripetizioni non calcolare né assegnare PR di 1RM stimato.
- **Auto-start recupero intelligente:**
  - Superserie: il timer parte automaticamente solo al completamento dell'ultimo esercizio del gruppo superserie.
  - Drop-set (`D`): nessun auto-start tra serie madre e drop collegati.
  - Myo-reps (`M`): usa il micro-recupero dedicato (default `15s`).
  - Riscaldamento (`W`): usa il recupero dedicato al riscaldamento (o nessuno se impostato a `0`).

## 4. Qualità del Codice e Verifica
- Lavora su **una sola Milestone o sotto-task per volta**. Non modificare schermate o file fuori dallo scope richiesto.
- Separa sempre la logica matematica pura (`src/domain/`) dai componenti UI (`src/components/`) e dall'accesso DB (`src/db/`).
- Prima di concludere ogni task esegui `npx tsc --noEmit` (e `npm test` dalla Milestone 3 in poi) e riporta esattamente i file creati o modificati.

## 5. Risparmio Contesto e Quota AI
- **NON leggere mai per intero file dati grandi** (come `src/data/exercises.seed.json` o futuri JSON statici oltre 50 righe).
- Per controllarne struttura, conteggio o chiavi, leggi solo le prime 30-35 righe oppure usa un comando `node -e` da una riga nel terminale.
