import RelatedResultsTable from '../results/RelatedResultsTable';
import { dailyLibraryResults } from '../../utils/dailyLibraryResults';
export default function DailyLibraryResults({ detail }) {
  return <RelatedResultsTable rows={dailyLibraryResults(detail)} title="Связанные выдачи и исходные выполнения" />;
}
