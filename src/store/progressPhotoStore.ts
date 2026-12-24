import { create } from 'zustand';

import {
  deleteProgressPhotoRecord,
  generateProgressPhotoId,
  insertProgressPhoto,
  listProgressPhotos,
} from '@/db/repositories/progressPhotoRepository';
import {
  filterAndSortProgressPhotos,
  validateProgressPhotoInput,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import {
  deleteStoredProgressPhoto,
  persistProgressPhotoFile,
} from '@/services/progressPhotoStorage';

export interface AddProgressPhotoParams {
  readonly sourceUri: string;
  readonly taken_date: string;
  readonly pose: ProgressPhotoPose;
  readonly weight_kg: number | null;
  readonly notes?: string | null;
}

interface ProgressPhotoState {
  photos: ProgressPhoto[];
  isLoaded: boolean;
  loadProgressPhotos: () => void;
  addProgressPhoto: (params: AddProgressPhotoParams) => Promise<ProgressPhoto>;
  deleteProgressPhoto: (id: string) => void;
}

export const useProgressPhotoStore = create<ProgressPhotoState>((set) => ({
  photos: [],
  isLoaded: false,

  loadProgressPhotos: () => {
    try {
      const rows = listProgressPhotos();
      set({
        photos: filterAndSortProgressPhotos(rows, 'all'),
        isLoaded: true,
      });
    } catch {
      set({ photos: [], isLoaded: true });
    }
  },

  addProgressPhoto: async (params: AddProgressPhotoParams) => {
    const preValidation = validateProgressPhotoInput({
      file_uri: params.sourceUri,
      pose: params.pose,
      taken_date: params.taken_date,
      weight_kg: params.weight_kg,
      notes: params.notes ?? null,
    });

    if (!preValidation.ok) {
      throw new Error(preValidation.error);
    }

    const nowMs = Date.now();
    const photoId = generateProgressPhotoId(nowMs);
    const persistedUri = await persistProgressPhotoFile(
      preValidation.value.file_uri,
      photoId,
    );

    try {
      const saved = insertProgressPhoto({
        id: photoId,
        created_at: nowMs,
        taken_date: preValidation.value.taken_date,
        pose: preValidation.value.pose,
        file_uri: persistedUri,
        weight_kg: preValidation.value.weight_kg,
        notes: preValidation.value.notes,
      });

      set((state) => ({
        photos: filterAndSortProgressPhotos([...state.photos, saved], 'all'),
        isLoaded: true,
      }));

      return saved;
    } catch (error) {
      deleteStoredProgressPhoto(persistedUri);
      throw error;
    }
  },

  deleteProgressPhoto: (id: string) => {
    const deleted = deleteProgressPhotoRecord(id);
    if (deleted) {
      deleteStoredProgressPhoto(deleted.file_uri);
    }
    set((state) => ({
      photos: state.photos.filter((photo) => photo.id !== id),
    }));
  },
}));
