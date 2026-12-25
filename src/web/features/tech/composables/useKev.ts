import { KevFileSchema } from '../../../../shared/schema/tech';
import { useSourceQuery } from '../../../composables/useSourceQuery';

export function useKev() {
  return useSourceQuery('tech', 'kev.json', KevFileSchema);
}
