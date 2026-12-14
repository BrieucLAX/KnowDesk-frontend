import { NO_ACCESS } from '../lib/texts';
import '../requests.css';

/** Un rôle qui ne modifie pas les articles ouvre « Demandes » par son adresse (KD-56, décision 1). */
export function NoAccessPage() {
  return (
    <div className="no-access">
      <h1 className="no-access__title">{NO_ACCESS}</h1>
    </div>
  );
}
