import { create } from 'zustand';

import {
  completeActiveMesocycle as completeActiveMesocycleDb,
  createMesocycle as createMesocycleDb,
  deleteMesocycle as deleteMesocycleDb,
  listMesocycles,
  startDeloadEarly as startDeloadEarlyDb,
  updateMesocycle as updateMesocycleDb,
  type UpdateMesocyclePatch,
} from '@/db/repositories/mesocycleRepository';
import type { Mesocycle, MesocycleInput } from '@/domain/mesocycle';

interface MesocycleStoreState {
  mesocycles: Mesocycle[];
  activeMesocycle: Mesocycle | null;
  isHydrated: boolean;

  loadMesocycles: () => void;
  createMesocycle: (input: MesocycleInput) => Mesocycle;
  updateMesocycle: (id: string, patch: UpdateMesocyclePatch) => Mesocycle;
  startDeloadEarly: (referenceDate?: Date) => Mesocycle | null;
  completeActiveMesocycle: () => Mesocycle | null;
  deleteMesocycle: (id: string) => void;
}

function readSnapshot(): {
  mesocycles: Mesocycle[];
  activeMesocycle: Mesocycle | null;
} {
  const mesocycles = listMesocycles();
  const activeMesocycle =
    mesocycles.find((item) => item.status === 'active') ?? null;
  return { mesocycles, activeMesocycle };
}

export const useMesocycleStore = create<MesocycleStoreState>((set) => ({
  mesocycles: [],
  activeMesocycle: null,
  isHydrated: false,

  loadMesocycles: () => {
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
  },

  createMesocycle: (input) => {
    const created = createMesocycleDb(input);
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
    return created;
  },

  updateMesocycle: (id, patch) => {
    const updated = updateMesocycleDb(id, patch);
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
    return updated;
  },

  startDeloadEarly: (referenceDate) => {
    const updated = startDeloadEarlyDb(referenceDate);
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
    return updated;
  },

  completeActiveMesocycle: () => {
    const completed = completeActiveMesocycleDb();
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
    return completed;
  },

  deleteMesocycle: (id) => {
    deleteMesocycleDb(id);
    const snapshot = readSnapshot();
    set({
      mesocycles: snapshot.mesocycles,
      activeMesocycle: snapshot.activeMesocycle,
      isHydrated: true,
    });
  },
}));
