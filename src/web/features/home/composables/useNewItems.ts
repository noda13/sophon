import { useCallback, useEffect } from 'react';
import { useStoredState } from '../../../composables/useStoredState';
import { isNewItem, type ItemIds, NO_VISIT, recordVisit, VisitSchema } from '../logic/visit';

export const VISIT_STORAGE_KEY = 'sophon-home-visit';

/** ids は参照を固定して渡す。変わるたびに訪問を記録する */
export function useNewItems(ids: ItemIds) {
  const [visit, setVisit] = useStoredState(VISIT_STORAGE_KEY, VisitSchema, NO_VISIT);

  useEffect(() => {
    setVisit((prev) => recordVisit(prev, ids, Date.now()));
  }, [ids, setVisit]);

  return useCallback((kind: string, id: string) => isNewItem(visit, kind, id), [visit]);
}
