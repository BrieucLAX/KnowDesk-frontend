import { Paperclip } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import { ORIGIN_LABEL, requestTitle, shortDate, SHORT_STATUS, STATUS_TONE, titleIsDescription, TYPE_LABEL, TYPE_TONE } from '../lib/texts';
import type { Assignee, RequestItem } from '../types';
import { AssignPicker } from './AssignPicker';

interface RequestRowProps {
  item:       RequestItem;
  meId:       string | undefined;
  href:       string;
  /** « Toutes » : le statut de chaque demande. */
  showStatus: boolean;
  /** Après « Je m'en occupe » ou « Attribuer à… » dans « Non attribuées » : la ligne va sortir. */
  leaving:    boolean;
  busy:       boolean;
  /** KD-60 : null pour qui n'attribue pas (pas de « Attribuer à… »). */
  assignees:  Assignee[] | null | undefined;
  onLoadAssignees: () => void;
  onOpen:     () => void;
  onTake:     () => void;
  onAssign:   (a: Assignee) => void;
}

/** Ce que dit la colonne « Prise en charge » d'une demande qui a une personne. */
function handledBy(r: RequestItem, meId: string | undefined): string {
  if (r.status === 'prise_en_charge') return r.assignee!.id === meId ? 'Prise en charge par vous' : `Prise en charge par ${r.assignee!.name}`;
  return r.assignee!.id === meId ? 'Vous' : r.assignee!.name;
}

/**
 * Une ligne de la file (KD-57, tableau du lot 2) : Demande · Origine · Reçue · Prise en charge. Sous
 * 720 px, la même ligne se lit en carte (CSS).
 */
export function RequestRow({ item: r, meId, href, showStatus, leaving, busy, assignees, onLoadAssignees, onOpen, onTake, onAssign }: RequestRowProps) {
  const title = requestTitle(r);
  return (
    <tr className={`request-row${leaving ? ' request-row--leaving' : ''}`}>
      <td className="request-row__main" data-label="Demande">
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
        <div className="request-row__badges">
          <Badge tone={TYPE_TONE[r.type]}>{TYPE_LABEL[r.type]}</Badge>
          {showStatus && <Badge tone={STATUS_TONE[r.status]}>{SHORT_STATUS[r.status]}</Badge>}
          {r.hasAttachment && <span className="request-row__clip" title="Pièce jointe"><Paperclip size={14} aria-hidden="true" /><span className="sr-only">Pièce jointe</span></span>}
        </div>
        {/* KD-62 : sans article, le titre est déjà le début de la description. */}
        {r.comment && !titleIsDescription(r) && <p className="request-row__comment">{r.comment}</p>}
      </td>
      <td className="request-row__origin" data-label="Origine">
        <span>{ORIGIN_LABEL[r.origin]}</span>
        <span className="request-row__author">{r.author?.name ?? 'Compte supprimé'}</span>
      </td>
      <td className="request-row__date" data-label="Reçue">
        <time dateTime={r.createdAt}>{shortDate(r.createdAt)}</time>
      </td>
      <td className="request-row__side" data-label="Prise en charge">
        {r.status === 'non_attribuee' ? (
          <div className="request-row__actions">
            <Button variant="secondary" size="sm" loading={busy} onClick={onTake} aria-label={`Je m'en occupe : ${title}`}>Je m'en occupe</Button>
            {assignees !== null && (
              <AssignPicker label="Attribuer à…" assignees={assignees ?? null} context={title} variant="ghost" onOpen={onLoadAssignees} onPick={onAssign} />
            )}
          </div>
        ) : r.assignee && <p className="request-row__assignee">{handledBy(r, meId)}</p>}
      </td>
    </tr>
  );
}
