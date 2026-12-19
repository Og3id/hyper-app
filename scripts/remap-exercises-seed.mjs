import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const taxonomyPath = path.join(rootDir, 'src', 'data', 'taxonomy.json');
const seedPath = path.join(rootDir, 'src', 'data', 'exercises.seed.json');

const taxonomy = JSON.parse(fs.readFileSync(taxonomyPath, 'utf8'));
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

const validMuscles = new Set(taxonomy.muscles.map((m) => m.key));
const validEquipment = new Set(taxonomy.equipment.map((e) => e.key));
const validTrainingTypes = new Set(taxonomy.trainingTypes.map((t) => t.key));

const LEGACY_MUSCLE_MAP = {
  chest: 'chest',
  shoulders: 'shoulders',
  shoulders_front: 'shoulders',
  shoulders_side: 'shoulders',
  shoulders_rear: 'shoulders',
  triceps: 'triceps',
  back_lats: 'back_lats',
  back_upper: 'back_upper',
  lower_back: 'lower_back',
  biceps: 'biceps',
  forearms: 'forearms',
  quads: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  adductors: 'adductors',
  abductors: 'abductors',
  abs: 'abs',
  obliques: 'abs',
  neck: 'neck',
  full_body: 'full_body',
  cardio_full: 'full_body',
};

const LEGACY_SUB_MUSCLE_TAGS = {
  shoulders_front: 'deltoide_anteriore',
  shoulders_side: 'deltoide_laterale',
  shoulders_rear: 'deltoide_posteriore',
  obliques: 'obliqui',
};

const SLUG_SUB_MUSCLE_TAGS = {
  incline_barbell_bench_press: ['petto_alto'],
  incline_dumbbell_bench_press: ['petto_alto'],
  incline_chest_press_machine: ['petto_alto'],
  smith_incline_bench_press: ['petto_alto'],
  cable_fly_low_to_high: ['petto_alto'],
  incline_push_ups: ['petto_alto'],
  decline_barbell_bench_press: ['petto_basso'],
  cable_fly_high_to_low: ['petto_basso'],
  chest_dips: ['petto_basso'],
  cable_face_pull: ['deltoide_posteriore', 'trapezio_medio', 'romboidi'],
  barbell_shrug: ['trapezio_superiore'],
  dumbbell_shrug: ['trapezio_superiore'],
  tibialis_raise: ['tibiale_anteriore'],
};

const SLUG_EQUIPMENT_OVERRIDES = {
  ez_bar_curl: 'ez_special_bar',
  preacher_curl_ez: 'ez_special_bar',
  reverse_ez_curl: 'ez_special_bar',
  ez_bar_skullcrusher: 'ez_special_bar',
  incline_ez_skullcrusher: 'ez_special_bar',
  trap_bar_deadlift: 'ez_special_bar',
  smith_incline_bench_press: 'smith_machine',
  smith_shoulder_press: 'smith_machine',
  smith_machine_squat: 'smith_machine',
  smith_calf_raise: 'smith_machine',
};

const SLUG_MUSCLE_OVERRIDES = {
  cable_face_pull: {
    primary_muscle: 'back_upper',
    secondary_muscles: ['shoulders'],
  },
  treadmill_run: {
    primary_muscle: 'full_body',
    secondary_muscles: ['quads', 'hamstrings', 'calves'],
  },
  treadmill_incline_walk: {
    primary_muscle: 'glutes',
    secondary_muscles: ['quads', 'hamstrings', 'calves'],
  },
  stationary_bike: {
    primary_muscle: 'quads',
    secondary_muscles: ['calves', 'glutes'],
  },
  stairmaster: {
    primary_muscle: 'glutes',
    secondary_muscles: ['quads', 'calves'],
  },
  elliptical: {
    primary_muscle: 'full_body',
    secondary_muscles: ['quads', 'glutes', 'shoulders'],
  },
  jump_rope: {
    primary_muscle: 'calves',
    secondary_muscles: ['quads', 'shoulders'],
  },
};

const SLUG_TRAINING_TYPE_OVERRIDES = {
  // Cardio
  treadmill_run: 'cardio',
  treadmill_incline_walk: 'cardio',
  stationary_bike: 'cardio',
  air_bike: 'cardio',
  rowing_machine: 'cardio',
  stairmaster: 'cardio',
  elliptical: 'cardio',
  skierg: 'cardio',
  jump_rope: 'cardio',
  sled_push: 'cardio',
  sled_pull: 'cardio',
  battle_ropes: 'cardio',
  burpees: 'cardio',
  // Pliometria / Potenza
  box_jumps: 'plyometrics_power',
  kettlebell_swing: 'plyometrics_power',
  // Mobilità / Stretching
  thoracic_mobility_open_book: 'mobility_stretching',
  // Isometrico
  plank: 'isometric',
  side_plank: 'isometric',
  hollow_body_hold: 'isometric',
  wall_sit: 'isometric',
  copenhagen_plank: 'isometric',
  dead_hang: 'isometric',
};

function dedupeStrings(values) {
  const seen = new Set();
  const out = [];
  for (const val of values) {
    if (typeof val !== 'string') continue;
    const clean = val.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

const remapped = seed.map((item) => {
  const slug = item.slug ?? '';

  // Collect sub_muscles tags from existing + legacy muscle slugs + anatomical overrides
  const subMuscles = dedupeStrings([
    ...(Array.isArray(item.sub_muscles) ? item.sub_muscles : []),
    LEGACY_SUB_MUSCLE_TAGS[item.primary_muscle],
    ...(Array.isArray(item.secondary_muscles)
      ? item.secondary_muscles.map((m) => LEGACY_SUB_MUSCLE_TAGS[m])
      : []),
    ...(SLUG_SUB_MUSCLE_TAGS[slug] ?? []),
  ]);

  // Muscles
  const muscleOverride = SLUG_MUSCLE_OVERRIDES[slug];
  const primaryMuscle = muscleOverride
    ? muscleOverride.primary_muscle
    : (LEGACY_MUSCLE_MAP[item.primary_muscle] ?? 'full_body');

  const rawSecondary = muscleOverride
    ? muscleOverride.secondary_muscles
    : (item.secondary_muscles ?? []);

  const secondaryMuscles = dedupeStrings(
    rawSecondary
      .filter((m) => m !== 'cardio_full' && m !== 'cardio')
      .map((m) => LEGACY_MUSCLE_MAP[m])
      .filter((m) => m && m !== primaryMuscle),
  );

  // Equipment
  let equipment = SLUG_EQUIPMENT_OVERRIDES[slug] ?? item.equipment;
  if (!validEquipment.has(equipment)) {
    equipment = 'other';
  }

  // Training Type (decoupled from tracking_mode)
  const trainingType =
    SLUG_TRAINING_TYPE_OVERRIDES[slug] ??
    (item.training_type && validTrainingTypes.has(item.training_type)
      ? item.training_type
      : item.discipline === 'cardio' || item.tracking_mode === 'cardio'
        ? 'cardio'
        : 'strength_hypertrophy');

  if (!validMuscles.has(primaryMuscle)) {
    throw new Error(`Invalid primary_muscle "${primaryMuscle}" for ${slug}`);
  }
  for (const sm of secondaryMuscles) {
    if (!validMuscles.has(sm)) {
      throw new Error(`Invalid secondary_muscle "${sm}" for ${slug}`);
    }
  }
  if (!validEquipment.has(equipment)) {
    throw new Error(`Invalid equipment "${equipment}" for ${slug}`);
  }
  if (!validTrainingTypes.has(trainingType)) {
    throw new Error(`Invalid training_type "${trainingType}" for ${slug}`);
  }

  return {
    id: item.id,
    slug: item.slug,
    name: item.name,
    discipline: item.discipline,
    training_type: trainingType,
    tracking_mode: item.tracking_mode,
    dumbbell_weight_mode: item.dumbbell_weight_mode,
    is_unilateral: item.is_unilateral,
    primary_muscle: primaryMuscle,
    secondary_muscles: secondaryMuscles,
    sub_muscles: subMuscles,
    equipment,
    instructions: item.instructions,
    tips: item.tips,
    default_rest_sec: item.default_rest_sec,
    default_warmup_rest_sec: item.default_warmup_rest_sec,
    media_poster_key: item.media_poster_key,
    media_video_url: item.media_video_url,
    is_custom: item.is_custom,
  };
});

fs.writeFileSync(seedPath, `${JSON.stringify(remapped, null, 2)}\n`, 'utf8');

const countBy = (fn) => {
  const counts = {};
  for (const ex of remapped) {
    for (const val of [].concat(fn(ex)).filter(Boolean)) {
      counts[val] = (counts[val] ?? 0) + 1;
    }
  }
  return counts;
};

console.log(`Remapped ${remapped.length} exercises successfully.`);
console.log('training_type:', countBy((x) => x.training_type));
console.log('equipment:', countBy((x) => x.equipment));
console.log('primary_muscle:', countBy((x) => x.primary_muscle));
console.log('secondary_muscles:', countBy((x) => x.secondary_muscles));
console.log('sub_muscles count:', remapped.filter((x) => x.sub_muscles.length > 0).length);
