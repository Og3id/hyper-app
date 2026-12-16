# HYPER — Specifica Tecnica e Funzionale Completa (v2.0)

## 1. Identità, Posizionamento, Roadmap e Monetizzazione
- **Nome dell'app:** HYPER
- **Obiettivo:** Applicazione mobile dedicata all'allenamento in palestra (ipertrofia/forza), corpo libero/calisthenics e condizionamento cardio indoor. Combina la precisione di un registro avanzato (tipologie di serie, 1RM rigoroso, warm-up progressivo, storico per serie, metriche per gruppo muscolare) con una **Modalità Guida Neofita** integrata ma non invasiva.
- **Target piattaforma:** iOS 18+ (v1.0) e Companion App watchOS 11+ (v1.1), progettata fin dal giorno 1 per superare la revisione App Store (conformità privacy, stabilità offline, linee guida HIG).
- **Taglio di rilascio:**
  - **v1.0 (Lancio App Store):** Core completo offline-first su iPhone, Sessione Attiva ad alta ergonomia, catalogo curato di 150–200 esercizi + esercizi personalizzati, 4–5 schede pronte per l'onboarding, Live Activities interattive, scrittura su Apple Health, statistiche essenziali, monetizzazione pulita.
  - **v1.1 (Espansione):** Companion App Apple Watch con sessione `HKWorkoutSession` specchiata (BPM e calorie reali), grafici avanzati per gruppo muscolare e misurazioni corporee estese, timer intervalli complessi (EMOM/AMRAP/Tabata), annunci vocali TTS, import/export CSV.
- **Monetizzazione ibrida (non invasiva):**
  - **Piano Gratuito con ADV controllate:** Annunci (Google AdMob) mostrati *esclusivamente* nella schermata Riepilogo Post-Allenamento (dopo il salvataggio) e come banner discreto a fondo schermata nelle tab *Schede* e *Profilo*.
  - **Regola d'oro UX:** Zero annunci (né banner, né interstitial, né video) durante la Sessione Attiva.
  - **Acquisto In-App:** Opzione **Rimuovi Pubblicità** (una tantum o micro-abbonamento *HYPER+*).
  - **Privacy e conformità:** Gestione nativa del consenso GDPR (Google UMP) e App Tracking Transparency (ATT) prima dell'inizializzazione di qualsiasi annuncio personalizzato.

## 2. Design System & Motion ("Obsidian Glass & Fluid Motion")
- **Palette e leggibilità:**
  - **Tema Dark OLED (default):** Sfondo `#050507`, superfici elevate traslucide stratificate (*glassmorphism* controllato), bordi da `1px` a sfumatura direzionale, alto contrasto WCAG AA/AAA su tutti i valori numerici.
  - **Modalità Alto Contrasto / Daylight (attivabile anche in sessione):** Tema ad altissima leggibilità pensato per ambienti molto illuminati o allenamenti all'aperto.
- **Tipografia:** Font di sistema nativo con cifre rigorosamente monospaziate (`tabular-nums`) su timer, cronometri, carichi, ripetizioni, volumi, durate e distanze. Supporto a Dynamic Type senza troncamento delle tabelle.
- **Elementi visivi "Signature" ottimizzati per la batteria:**
  1. **Sfondo ambientale reattivo:** Gradiente fluido a bassa frequenza dietro l'area attiva che cambia stato cromatico (`idle`, `resting`, `prUnlocked`). Si disattiva automaticamente con *Riduci movimento*.
  2. **Sessione riducibile a pillola fluttuante:** Riducendo la sessione attiva, la modale collassa con transizione fluida in una barra vetrosa compatta ancorata sopra la Tab Bar, mostrando esercizio corrente e countdown/cronometro live.
  3. **Aptica calibrata:** Pattern aptici distinti per incremento rapido, completamento serie, pre-avviso ultimi 3–5 secondi, fine recupero e sblocco PR.

## 3. Onboarding, Persistenza Offline-First e Sincronizzazione
- **Primo avvio senza attrito:**
  - Accesso immediato senza registrazione obbligatoria (modalità ospite locale).
  - Setup rapido in 2 passaggi (saltabile): scelta unità (`kg`/`lb`, `km`/`mi`) e attivazione **Modalità Guida Neofita**.
  - **Anti-schermata vuota:** 4–5 schede pronte verificate (*Full Body 3gg Neofita*, *Upper/Lower 4gg*, *Push/Pull/Legs*, *Corpo Libero Base*, *Condizionamento*) attivabili con un tocco.
- **Persistenza e Sync:**
  - Database locale SQLite come *single source of truth* (funzionamento offline completo).
  - Sincronizzazione cloud opzionale (es. Supabase) con *Continua con Apple* se presenti altri login social, migrazione dati ospite e funzione di *Eliminazione Account* integrata nel Profilo.
- **Crash Recovery & Precisione Temporale:**
  - Salvataggio continuo su SQLite a ogni interazione.
  - Durata sessione, cronometro e timer di recupero basati esclusivamente su **timestamp assoluti UTC**.

## 4. Catalogo Esercizi, Modelli di Tracciamento e Media
- **Catalogo iniziale curato:** 150–200 esercizi fondamentali strutturati (istruzioni passo-passo, errori comuni, muscoli primari e secondari, attrezzatura) senza citazione di fonti esterne nell'interfaccia, più creazione illimitata di **esercizi personalizzati**.
- **Cinque modelli di tracciamento:**
  1. `strength`: Carico + Ripetizioni + RIR/RPE opzionale.
  2. `dumbbell`: Carico manubrio + Ripetizioni + RIR, con flag esplicito `per_hand` (×2 nel volume) vs `total_pair`.
  3. `bodyweight`: Peso corporeo + carico opzionale positivo (`+15 kg`) o negativo (`-20 kg` per esercizi assistiti).
  4. `timed`: Durata (`mm:ss`) e carico opzionale (es. Plank zavorrato, Farmer's Walk).
  5. `cardio`: Durata + Distanza manuale + Intensità/Livello/Pendenza. *Perimetro v1.0:* escluso tracking GPS outdoor.
- **Unilaterali:** Flag `is_unilateral` con indicatore "Per lato" e logging opzionale SX/DX.
- **Video di esecuzione leggeri:** Clip brevi in loop senza audio (HEVC 480p–720p), anteprima statica locale offline e cache LRU limitata (max 150–200 MB).

## 5. Navigazione e Schermate Principali (3 Tab + Modali)

### TAB 1: ALLENAMENTO
- **Pre-Sessione:** Card Scheda Attiva con elenco sedute, indicazione ultima esecuzione e tasto `+ Avvia Seduta Vuota`.
- **Sessione Attiva (Modale riducibile):**
  - **Barra Superiore Fissa (compatta):** Sinistra: *Riduci*. Centro: durata live sessione + indicatore stato orologio. Destra: *Impostazioni Sessione*.
  - **Header Sessione (scorrevole):** Volume totale sollevato, Serie allenanti completate, Durata.
  - **Card Singolo Esercizio:**
    - Miniatura + Nome (apre Dettaglio Esercizio con video/poster, muscoli, istruzioni, statistiche e cronologia).
    - Azioni rapide: icona Fuoco (guida Riscaldamento Progressivo) e menu `...` (sostituisci, riordina, raggruppa/sciogli Superserie, cambia unità `kg`/`lb` solo per questo esercizio, salta).
    - Recupero specifico (serie allenante e riscaldamento) + Note tecniche persistenti.
    - Tabella Serie: `Set | Carico/Metrica | Rip | RIR (opz.) | Fatto`.
    - Badge Set interattivo: `N`, `W` (escluso da volume/PR), `D` (raggruppato sotto serie madre), `F`, `M` + tooltip neofita `?`.
    - Riferimento storico inline sotto la riga (`Prec: 75 kg × 10 @ RIR 2`).
    - Swipe sinistro per eliminare serie; `+ Aggiungi Serie`.
  - **Barra Accessoria Tastiera:** `[-2.5] [+2.5] [Dischi] [RIR] [Avanti / Fatto]`.
  - **Calcolatore Dischi configurabile:** Tara bilanciere (20/15/10/0 kg) + inventario dischi disponibili in palestra.
  - **Barra Timer / Cronometro Unica in Basso (pollice-friendly):** Switch rapido Timer/Cronometro, `[-15s] [01:30] [Pausa/Salta] [+15s]` (o `[Reset]` sul cronometro fermo), barra progresso fluida.
  - **Regole Auto-Start Recupero:** Superserie (parte solo sull'ultimo esercizio del gruppo), Drop-set (nessuna pausa tra i cali), Myo-reps (micro-recupero default 15s), Riscaldamento (recupero separato o disattivato).
  - **Chiusura Sessione:** `+ Aggiungi Esercizio`, `Termina Allenamento`, `Abbandona Allenamento` (con conferma).
- **Riepilogo Post-Allenamento (Modale):**
  - Metriche finali + sblocco PR (*Peso Max*, *1RM Stimato* solo `<= 15` rip, *Volume Max Singola Serie*).
  - **Aggiornamento scheda granulare:** scelta separata tra *(a) aggiorna solo target carichi/rip*, *(b) aggiorna anche struttura/esercizi/ordine*, *(c) solo log storico*.
  - **Card Condivisibile:** esportazione immagine per Stories.
  - Spazio ADV post-salvataggio (nascosto per utenti senza ADV).

### TAB 2: SCHEDE
- Lista schede con scheda attiva, creazione guidata (Forza, Corpo libero, Cardio, Ibrida), duplicazione, archiviazione, esportazione template.
- Accesso al Catalogo Esercizi con filtri combinabili e creazione esercizi custom.

### TAB 3: PROFILO
- Storico sessioni, **serie allenanti settimanali per gruppo muscolare** (escluse `W`), grafici progressione 1RM/carico e frequenza.
- Calendario mensile interattivo.
- Misurazioni corporee (peso con trend, circonferenze, note).
- Account/Sync/Privacy, esportazione dati (JSON/CSV), Eliminazione Account, acquisto *Rimuovi ADV*.
- Glossario Neofiti, FAQ & Impostazioni Generali.

## 6. Separazione Impostazioni Rapide di Sessione vs Generali
- **Pannello Rapido in Sessione:** recupero corrente (solo esercizio o resto sessione), recupero `W`/`M`, auto-start ON/OFF + pre-avviso 3–5s, suono/audio ducking/aptica, cambio unità `kg`/`lb` sul singolo esercizio, modifica orario di inizio/durata sessione, Keep Awake, Alto Contrasto / Daylight.
- **Impostazioni Generali (Profilo):** unità globali, step incremento rapido, regola pre-compilazione serie, inventario dischi e tara bilanciere, visibilità colonne RIR/note, Modalità Neofita, Apple Health, Live Activities, ADV/Abbonamento.

## 7. Ecosistema Apple (Milestone 6 e v1.1)
- Notifiche locali sincronizzate su timestamp UTC per fine timer in background.
- Audio Ducking pulito con rilascio immediato della sessione audio (`notifyOthersOnDeactivation`).
- Live Activities & Dynamic Island interattive (`+15s`, `Salta`, `Fatto`).
- Apple Health (HealthKit) opzionale con scrittura sessione completata.
- v1.1: Companion App watchOS con `HKWorkoutSession` specchiata, BPM live e Digital Crown.
