import { describe, expect, it } from 'vitest';

import {
  moderateText,
  normalizeForModeration,
} from '@/domain/contentModeration';

describe('normalizeForModeration', () => {
  it('lowercases, strips accents, decodes leetspeak, collapses repeats and separators', () => {
    expect(normalizeForModeration('CAZZO!')).toBe('cazzo');
    expect(normalizeForModeration('c.a.z.z.o')).toBe('cazzo');
    expect(normalizeForModeration('c-a-z-z-o')).toBe('cazzo');
    expect(normalizeForModeration('c_a_z_z_o')).toBe('cazzo');
    expect(normalizeForModeration('c4zz0')).toBe('cazzo');
    expect(normalizeForModeration('str0nz0')).toBe('stronzo');
    expect(normalizeForModeration('sh!t')).toBe('shit');
    expect(normalizeForModeration('Càzzòòòò')).toBe('cazzoo');
  });

  it('preserves pure numeric workout metrics without false leetspeak conversion', () => {
    expect(normalizeForModeration('4x8 Panca 100kg RIR 1')).toBe(
      '4x8 panca 100kg rir 1',
    );
    expect(normalizeForModeration('455 kg totale')).toBe('455 kg totale');
  });
});

describe('moderateText — detection of profanity, hate speech, explicit, spam, and reserved usernames', () => {
  it('blocks Italian and English profanity including uppercase, accents, leetspeak, repeated chars, and dot/dash separators', () => {
    const blockedSamples = [
      'Che cazzo di allenamento',
      'CAZZO!!!',
      'c4zz0',
      'c.a.z.z.o',
      'c-a-z-z-o',
      'c_a_z_z_o',
      'caaaazzzoooo',
      'vaffanculo a tutti',
      'v4ff4ncul0',
      'sei uno str0nz0',
      'pezzo di merda',
      'fottiti',
      'fuck this workout',
      'F.U.C.K',
      'f u c k',
      'sh1t set',
      'b1tch',
      '4sshole',
    ];

    for (const sample of blockedSamples) {
      const res = moderateText(sample, 'post_caption');
      expect(res.ok, `Expected "${sample}" to be blocked`).toBe(false);
      expect(res.reason).toBe('profanity');
      expect(res.message).toBeTruthy();
    }
  });

  it('blocks hate speech and sexually explicit content', () => {
    const hate = moderateText('sei un frocio', 'comment');
    expect(hate.ok).toBe(false);
    expect(hate.reason).toBe('hate_speech');

    const hateEn = moderateText('stupid n1gger', 'comment');
    expect(hateEn.ok).toBe(false);
    expect(hateEn.reason).toBe('hate_speech');

    const explicit = moderateText('guarda il mio onlyfans xxx', 'bio');
    expect(explicit.ok).toBe(false);
    expect(explicit.reason).toBe('explicit');
  });

  it('blocks reserved usernames and offensive usernames', () => {
    const reserved = [
      'admin',
      '@Admin',
      'hyper',
      'hyperapp',
      'hyper_app',
      'support',
      'moderatore',
      'staff',
      'official',
    ];
    for (const handle of reserved) {
      const res = moderateText(handle, 'username');
      expect(res.ok, `Expected username "${handle}" to be reserved`).toBe(
        false,
      );
      expect(res.reason).toBe('reserved_username');
      expect(res.message).toContain('riservato');
    }

    const offensiveHandle = moderateText('marco_cazzo99', 'username');
    expect(offensiveHandle.ok).toBe(false);
    expect(offensiveHandle.reason).toBe('profanity');
  });

  it('blocks suspicious spam links and excessive repetition', () => {
    const linkRes = moderateText(
      'Guadagna subito su https://bit.ly/spam123',
      'post_caption',
    );
    expect(linkRes.ok).toBe(false);
    expect(linkRes.reason).toBe('spam_link');

    const spamWords = moderateText(
      'compra compra compra compra compra compra',
      'comment',
    );
    expect(spamWords.ok).toBe(false);
    expect(spamWords.reason).toBe('spam_link');
  });
});

describe('moderateText — zero false positives on normal Italian & English fitness text', () => {
  it('allows normal Italian and English training titles, notes, bios, and usernames', () => {
    const safeTexts = [
      'Upper Ipertrofia A · 4x8 Panca Inclinata RIR 1',
      'Analisi volume classico assistenza panca',
      'Passione palestra',
      'Spalle e braccia: alzate laterali + curl manubri 3x12',
      'Trazioni con assistenza -20 kg, ottima esecuzione',
      'Calcolo 1RM classico: 120 kg x 5 reps, stimolo muscolare top',
      'Cassetto accessori e cintura da powerlifting pronta',
      'Volume totale 455 kg su stacco da terra, sensazioni super!',
      'Dumbbell press 32,5 kg per mano, 4x10 RIR 2',
      'Nessun culo-di-sacco nella progressione, si cresce ogni settimana',
      'Scasso il PR di squat settimana prossima!',
      'Focus su forza e massa muscolare, zero scuse.',
    ];

    for (const text of safeTexts) {
      const res = moderateText(text, 'post_caption');
      expect(res.ok, `Expected safe text "${text}" to pass`).toBe(true);
    }

    const safeUsernames = [
      'marco.rossi',
      'passione_gym',
      'analisi_forza',
      'classico_lift99',
      'diego.fit',
    ];
    for (const handle of safeUsernames) {
      const res = moderateText(handle, 'username');
      expect(res.ok, `Expected safe username "${handle}" to pass`).toBe(true);
    }
  });
});
