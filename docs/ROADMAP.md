# ROADMAP.md — Piano di Sviluppo HYPER (7 Milestone)

1. **Milestone 1 — Scheletro, Design System & Navigazione:** Token `obsidian`/`highContrast`, `GlassCard`, `MonoText`, `ScreenBackground`, `IconButton`, 3 Tab (`Allenamento`, `Schede`, `Profilo`), `FloatingSessionPill` demo. (100% Expo Go)
2. **Milestone 2 — Database Locale & Catalogo Esercizi:** Inizializzazione `expo-sqlite`, migrazioni, import JSON 150–200 esercizi + ricerca/filtri + creazione esercizi personalizzati. (100% Expo Go)
3. **Milestone 3 — Motore Matematico + Test Unitari:** Volume (manubri x2, assistiti negativi, esclusione `W`), 1RM Epley (<=15 rip), PR, calcolatore dischi, logica timer/cronometro basata su timestamp UTC, regole auto-start su Superserie/`D`/`M`/`W`. (Test automatici `npm test`)
4. **Milestone 4 — Sessione Attiva & Riepilogo:** Cuore dell'app: tabella serie, barra accessoria tastiera, barra timer unica in basso, pannello impostazioni rapide, crash recovery, riepilogo con aggiornamento scheda granulare. (Test reali in palestra)
5. **Milestone 5 — Schede, Onboarding & Profilo:** 4–5 schede pronte, editor schede, calendario, storico, serie settimanali per gruppo muscolare, misurazioni corporee, card condivisibile, glossario neofiti.
6. **Milestone 6 — Integrazioni Native iOS (Expo Build):** Notifiche locali timer background, Audio Ducking, Live Activities & Dynamic Island interattive, Apple Health (HealthKit), video esercizi con cache LRU.
7. **Milestone 7 — Monetizzazione, Privacy & App Store:** Consenso GDPR/ATT, AdMob solo in aree consentite, IAP Rimuovi ADV, Privacy Policy, TestFlight e rilascio App Store (v1.0). Successivamente v1.1 Apple Watch (`HKWorkoutSession` specchiata).
