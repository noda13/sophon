import { AdvisoriesFileSchema } from '../../../../shared/schema/tech';
import { useSourceQuery } from '../../../composables/useSourceQuery';

export function useAdvisories() {
  return useSourceQuery('tech', 'advisories.json', AdvisoriesFileSchema);
}
