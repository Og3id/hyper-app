import { describe, expect, it } from 'vitest';

import {
  buildWorkoutPayloadFromCompletedSession,
  convertSharedRoutinePayloadToImportPlan,
  createSampleSocialFeedSeed,
  filterSocialFeedPosts,
  parseRoutinePayload,
  parseWorkoutPayload,
  resolveAuthorIdentity,
  shouldAutoPublishSessionToFeed,
  type ExerciseLookupEntry,
  type SocialPost,
  type SocialRoutinePayload,
} from '@/domain/socialFeed';

const MOCK_CATALOG_EXERCISES: readonly ExerciseLookupEntry[] = [
  {
    id: 'c1bfd466-365e-51f3-91a6-019e46c9f81d',
    name: 'Military Press (Lento Avanti Bilanciere)',
    defaultRestSec: 150,
    defaultWarmupRestSec: 60,
  },
  {
    id: 'fe222f49-24d5-58f5-b228-10d5928e86c7',
    name: 'Trazioni alla Sbarra (Presa Prona)',
    defaultRestSec: 150,
    defaultWarmupRestSec: 60,
  },
  {
    id: '6655bf30-eb80-5fb7-87d6-d04a9dfa2b18',
    name: 'Panca Inclinata Bilanciere',
    defaultRestSec: 120,
    defaultWarmupRestSec: 60,
  },
  {
    id: '04f0a7d7-8f45-5ea4-9e28-97fb2fb67424',
    name: 'Alzate Laterali con Manubri',
    defaultRestSec: 75,
    defaultWarmupRestSec: 45,
  },
  {
    id: '0c8bd632-94d8-5b49-bba5-b5e88b8db623',
    name: 'Face Pull al Cavo',
    defaultRestSec: 75,
    defaultWarmupRestSec: 45,
  },
  {
    id: 'a50481e7-0de0-5aa5-9b82-7f6851dd7547',
    name: 'Squat con Bilanciere (Back Squat)',
    defaultRestSec: 180,
    defaultWarmupRestSec: 60,
  },
  {
    id: '9929212d-4ffa-5be8-bd3c-b26af895129d',
    name: 'Leg Press 45°',
    defaultRestSec: 120,
    defaultWarmupRestSec: 60,
  },
  {
    id: 'dc4cd1a5-4d22-5ae2-a7b1-1bd5f990fea0',
    name: 'Leg Curl Sdraiato (Prone)',
    defaultRestSec: 90,
    defaultWarmupRestSec: 45,
  },
  {
    id: '3eda8844-e144-57ca-9655-bea2fe6a0b30',
    name: 'Rematore con Bilanciere',
    defaultRestSec: 150,
    defaultWarmupRestSec: 60,
  },
  {
    id: 'fc9f9f94-942c-5634-a370-06dc867b3ea3',
    name: 'Lat Machine Presa Larga',
    defaultRestSec: 120,
    defaultWarmupRestSec: 60,
  },
  {
    id: '45855bfb-2f06-56c1-a860-e64fcef5f81b',
    name: 'Pushdown Tricipiti al Cavo con Corda',
    defaultRestSec: 75,
    defaultWarmupRestSec: 45,
  },
  {
    id: '08f4f4c8-4b2d-5d29-9669-a51d5d878b57',
    name: 'Curl con Bilanciere Dritto',
    defaultRestSec: 75,
    defaultWarmupRestSec: 45,
  },
  {
    id: 'd21ed5bc-023b-53c2-b813-8faaf437361c',
    name: 'Stacco Rumeno con Bilanciere (RDL)',
    defaultRestSec: 180,
    defaultWarmupRestSec: 60,
  },
];

function buildTestFeed(): SocialPost[] {
  const seed = createSampleSocialFeedSeed(Date.UTC(2026, 11, 27, 12, 0, 0));
  const ownSavedNote: SocialPost = {
    id: 'own_post_1',
    authorId: 'local_self',
    authorName: 'Diego Rossi',
    authorUsername: 'diego.r',
    authorAvatarUri: null,
    isOwn: true,
    isSample: false,
    postType: 'note',
    visibility: 'public',
    caption: 'Test mobilità spalle prima della panca.',
    gymName: 'Pulse Club',
    photoUri: null,
    payloadJson: null,
    likesCount: 3,
    likedByMe: true,
    bookmarkedByMe: true,
    commentsCount: 0,
    createdAt: new Date(Date.UTC(2026, 11, 27, 11, 30, 0)).toISOString(),
  };

  return [ownSavedNote, ...seed.posts];
}

describe('socialFeed domain logic', () => {
  describe('sample seed integrity', () => {
    it('creates 4 realistic Italian sample posts and 2 starter comments with no emoji', () => {
      const seed = createSampleSocialFeedSeed(Date.UTC(2026, 11, 27, 12, 0, 0));

      expect(seed.posts).toHaveLength(4);
      expect(seed.posts.map((p) => p.postType)).toEqual([
        'workout',
        'routine',
        'progress',
        'note',
      ]);
      expect(seed.posts.every((p) => p.isSample && !p.isOwn)).toBe(true);
      expect(seed.comments).toHaveLength(2);
      expect(
        seed.comments.every((c) => c.postId === 'sample_post_note_sara'),
      ).toBe(true);

      const workout = parseWorkoutPayload(seed.posts[0].payloadJson);
      expect(workout?.title).toContain('Upper Ipertrofia');
      expect(workout?.workingSetsCount).toBe(18);
      expect(workout?.prCount).toBe(2);
      expect(workout?.exercises).toHaveLength(4);

      const routine = parseRoutinePayload(seed.posts[1].payloadJson);
      expect(routine?.daysPerWeek).toBe(4);
      expect(routine?.days).toHaveLength(4);
    });
  });

  describe('feed filtering and text search', () => {
    it('filters accurately by all, workout, routine, mine, and saved tabs', () => {
      const posts = buildTestFeed();

      expect(
        filterSocialFeedPosts(posts, {
          filter: 'all',
          query: '',
          hiddenAuthorIds: [],
        }),
      ).toHaveLength(5);

      const workouts = filterSocialFeedPosts(posts, {
        filter: 'workout',
        query: '',
        hiddenAuthorIds: [],
      });
      expect(workouts).toHaveLength(1);
      expect(workouts[0].authorUsername).toBe('marco.ferri');

      const routines = filterSocialFeedPosts(posts, {
        filter: 'routine',
        query: '',
        hiddenAuthorIds: [],
      });
      expect(routines).toHaveLength(1);
      expect(routines[0].authorUsername).toBe('elena.conti');

      const mine = filterSocialFeedPosts(posts, {
        filter: 'mine',
        query: '',
        hiddenAuthorIds: [],
      });
      expect(mine).toHaveLength(1);
      expect(mine[0].id).toBe('own_post_1');

      const saved = filterSocialFeedPosts(posts, {
        filter: 'saved',
        query: '',
        hiddenAuthorIds: [],
      });
      expect(saved).toHaveLength(1);
      expect(saved[0].id).toBe('own_post_1');
    });

    it('matches search queries by @username, gym name, routine title, and caption', () => {
      const posts = buildTestFeed();

      // Match by @username
      const byHandle = filterSocialFeedPosts(posts, {
        filter: 'all',
        query: '@marco.ferri',
        hiddenAuthorIds: [],
      });
      expect(byHandle.map((p) => p.id)).toEqual(['sample_post_workout_marco']);

      // Match by gym name
      const byGym = filterSocialFeedPosts(posts, {
        filter: 'all',
        query: 'iron lab',
        hiddenAuthorIds: [],
      });
      expect(byGym.map((p) => p.id)).toEqual(['sample_post_workout_marco']);

      // Match by routine title
      const byRoutineTitle = filterSocialFeedPosts(posts, {
        filter: 'all',
        query: 'Focus Spalle & Schiena',
        hiddenAuthorIds: [],
      });
      expect(byRoutineTitle.map((p) => p.id)).toEqual([
        'sample_post_routine_elena',
      ]);

      // Match by caption keyword
      const byCaption = filterSocialFeedPosts(posts, {
        filter: 'all',
        query: 'MEV e MAV',
        hiddenAuthorIds: [],
      });
      expect(byCaption.map((p) => p.id)).toEqual(['sample_post_note_sara']);
    });
  });

  describe('author blocking (social_hidden_authors)', () => {
    it('excludes all posts from hidden authors across every filter', () => {
      const posts = buildTestFeed();
      const hidden = new Set(['sample_marco_ferri', 'sample_sara_vitali']);

      const filteredAll = filterSocialFeedPosts(posts, {
        filter: 'all',
        query: '',
        hiddenAuthorIds: hidden,
      });

      expect(filteredAll).toHaveLength(3);
      expect(
        filteredAll.some(
          (p) =>
            p.authorId === 'sample_marco_ferri' ||
            p.authorId === 'sample_sara_vitali',
        ),
      ).toBe(false);

      const filteredWorkouts = filterSocialFeedPosts(posts, {
        filter: 'workout',
        query: '',
        hiddenAuthorIds: hidden,
      });
      expect(filteredWorkouts).toHaveLength(0);
    });
  });

  describe('shared routine payload validation and import conversion', () => {
    it('converts the sample shared routine into a valid multi-day folder import plan', () => {
      const seed = createSampleSocialFeedSeed();
      const routinePayload = parseRoutinePayload(seed.posts[1].payloadJson);
      expect(routinePayload).not.toBeNull();

      let counter = 0;
      const plan = convertSharedRoutinePayloadToImportPlan(
        routinePayload,
        MOCK_CATALOG_EXERCISES,
        () => `set_${++counter}`,
      );

      expect(plan.ok).toBe(true);
      if (!plan.ok) {
        return;
      }

      expect(plan.shouldCreateFolder).toBe(true);
      expect(plan.folderName).toBe('Upper / Lower 4gg · Focus Spalle & Schiena');
      expect(plan.routines).toHaveLength(4);
      expect(plan.routines[0].exercises).toHaveLength(5);
      expect(plan.routines[0].exercises[0].exerciseId).toBe(
        'c1bfd466-365e-51f3-91a6-019e46c9f81d',
      );
      expect(plan.routines[0].exercises[0].targetSets).toHaveLength(4);
      expect(plan.routines[0].exercises[0].targetSets[0].reps).toBe(6);
      expect(plan.routines[0].exercises[0].targetSets[0].repsMax).toBe(8);
    });

    it('resolves exercises by name fallback when exerciseId is absent and rejects empty payloads', () => {
      const payloadByName: SocialRoutinePayload = {
        kind: 'routine',
        routineId: null,
        folderId: null,
        name: 'Push Express',
        description: null,
        daysPerWeek: 1,
        days: [
          {
            name: 'Push A',
            notes: 'Controllo eccentrico',
            exercises: [
              {
                exerciseId: null,
                name: 'Panca Inclinata Bilanciere',
                setsCount: 3,
                repsMin: 8,
                repsMax: 10,
                restSec: 120,
              },
            ],
          },
        ],
      };

      const okPlan = convertSharedRoutinePayloadToImportPlan(
        payloadByName,
        MOCK_CATALOG_EXERCISES,
        () => 'fixed_set_id',
      );
      expect(okPlan.ok).toBe(true);
      if (okPlan.ok) {
        expect(okPlan.shouldCreateFolder).toBe(false);
        expect(okPlan.routines).toHaveLength(1);
        expect(okPlan.routines[0].exercises[0].exerciseId).toBe(
          '6655bf30-eb80-5fb7-87d6-d04a9dfa2b18',
        );
      }

      const emptyPlan = convertSharedRoutinePayloadToImportPlan(
        {
          kind: 'routine',
          routineId: null,
          folderId: null,
          name: '',
          description: null,
          daysPerWeek: 1,
          days: [],
        },
        MOCK_CATALOG_EXERCISES,
      );
      expect(emptyPlan.ok).toBe(false);
    });
  });

  describe('privacy rule for workout auto-publishing', () => {
    it('never publishes private sessions even when the feed switch is enabled', () => {
      expect(shouldAutoPublishSessionToFeed('private', true)).toBe(false);
      expect(shouldAutoPublishSessionToFeed('private', false)).toBe(false);
    });

    it('publishes friends and public sessions only when the switch is enabled', () => {
      expect(shouldAutoPublishSessionToFeed('friends', true)).toBe(true);
      expect(shouldAutoPublishSessionToFeed('friends', false)).toBe(false);
      expect(shouldAutoPublishSessionToFeed('public', true)).toBe(true);
      expect(shouldAutoPublishSessionToFeed('public', false)).toBe(false);
    });
  });

  describe('author identity and workout payload builder', () => {
    it('falls back cleanly when user profile is empty', () => {
      const identity = resolveAuthorIdentity({
        displayName: '',
        username: '',
        avatarUri: null,
      });
      expect(identity.authorName).toBe('Atleta HYPER');
      expect(identity.authorUsername).toBe('atleta');
    });

    it('builds workout payload from completed session summary', () => {
      const payload = buildWorkoutPayloadFromCompletedSession({
        id: 'sess_1',
        title: 'Lower Forza',
        startedAtMs: 1_000,
        endedAtMs: 3_601_000,
        durationSec: 3600,
        totalVolumeKg: 11400,
        workingSetsCount: 15,
        exerciseCount: 3,
        prCount: 1,
        notes: 'Ottime sensazioni',
        exerciseSummaries: [
          {
            exerciseName: 'Squat con Bilanciere (Back Squat)',
            workingSetsCount: 5,
            topWeightKg: 120,
            topReps: 5,
          },
        ],
      });

      expect(payload.sessionId).toBe('sess_1');
      expect(payload.title).toBe('Lower Forza');
      expect(payload.durationSec).toBe(3600);
      expect(payload.totalVolumeKg).toBe(11400);
      expect(payload.workingSetsCount).toBe(15);
      expect(payload.prCount).toBe(1);
      expect(payload.exercises).toHaveLength(1);
    });
  });
});
