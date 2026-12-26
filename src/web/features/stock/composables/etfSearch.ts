import { z } from 'zod';
import { EtfCategorySchema, EtfMarketSchema } from '../../../../shared/schema/etf';
import { tableSearchSchema } from '../../../composables/useDataTable';

export const etfSearchSchema = tableSearchSchema.extend({
  market: EtfMarketSchema.optional().catch(undefined),
  category: EtfCategorySchema.optional().catch(undefined),
});
export type EtfSearch = z.output<typeof etfSearchSchema>;
