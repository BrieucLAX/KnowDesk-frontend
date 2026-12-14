import { Button } from '../../../shared/components/ui/Button';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import { ORIGIN_LABEL, requestTitle, shortDate, statusLabel, STATUS_TONE, TYPE_LABEL, TYPE_TONE } from '../lib/texts';
import type { RequestItem } from '../types';

interface RequestRowProps {
  item:    RequestItem;
  meId:    string | undefined;
  href:    string;
  /** « Toutes » : le statut de chaque demande. */
  showStatus: boolean;
  taking:  boolean;
  onOpen:  () => void;
  onTake:  () => void;
}

/** Une ligne de la file (KD-57) : quoi, par qui, quand, et qui s'en occupe. */
export function RequestRow({ item: r, meId, href, showStatus, taking, onOpen, onTake }: RequestRowProps) {
  const title = requestTitle(r);
  return (
    <li className="request-row">
      <div className="request-row__main">
        <div className="request-row__badges">
          <Badge tone={TYPE_TONE[r.type]}>{TYPE_LABEL[r.type]}</Badge>
          {showStatus && <Badge tone={STATUS_TONE[r.status]}>{statusLabel(r, meId)}</Badge>}
        </div>
        <h2 className="request-row__title">
          <a
            href={href} className="request-row__link"
            onClick={e => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              onOpen();
            }}
          >
            {title}
          </a>
        </h2>
        {r.comment && <p className="request-row__comment">{r.comment}</p>}
        <p className="request-row__meta">
          {ORIGIN_LABEL[r.origin]} · {r.author?.name ?? 'Compte supprimé'} · <time dateTime={r.createdAt}>{shortDate(r.createdAt)}</time>
        </p>
      </div>
      <div className="request-row__side">
        {r.status === 'non_attribuee'
          ? <Button variant="secondary" size="sm" loading={taking} onClick={onTake} aria-label={`Je m'en occupe : ${title}`}>Je m'en occupe</Button>
          // « Toutes » : une demande prise en charge le dit déjà dans son badge.
          : r.assignee && !(showStatus && r.status === 'prise_en_charge') && (
            <p className="request-row__assignee">
              {r.status === 'prise_en_charge' ? statusLabel(r, meId) : r.assignee.id === meId ? 'Par vous' : r.assignee.name}
            </p>
          )}
      </div>
    </li>
  );
}
