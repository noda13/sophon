import { AnyMetaSchema, type SourceId, SourceIdSchema } from '../../../../shared/schema/meta';
import { useFreshness } from '../../../composables/useFreshness';
import { useSourceQuery } from '../../../composables/useSourceQuery';
import { showsMarketData } from '../../stock/logic/visibility';
import { SOURCE_STALE_AFTER_HOURS } from '../logic/freshness';

function SourceWarning({ source }: { source: SourceId }) {
  const { data } = useSourceQuery(source, 'meta.json', AnyMetaSchema);
  const { health, isStale } = useFreshness(data, { staleAfterHours: SOURCE_STALE_AFTER_HOURS[source] });
  const messages: string[] = [];
  if (health === 'failed') messages.push('最新の収集に失敗しています');
  else if (health === 'partial') messages.push('一部の収集に失敗しています');
  if (isStale) messages.push('データが古い可能性があります');
  if (messages.length === 0) return null;
  return (
    <p role="alert" className={`text-xs ${health === 'failed' ? 'text-danger' : 'text-warning'}`}>
      {source}: {messages.join('。')}
    </p>
  );
}

export function SourceWarnings() {
  return (
    <div className="mb-3 space-y-1 empty:hidden">
      {SourceIdSchema.options.filter((source) => source !== 'stock' || showsMarketData()).map((source) => (
        <SourceWarning key={source} source={source} />
      ))}
    </div>
  );
}
