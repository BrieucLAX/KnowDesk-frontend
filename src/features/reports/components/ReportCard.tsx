import { Button } from '../../../shared/components/ui/Button';
import { Badge, type BadgeTone } from '../../../shared/components/ui/StatusBadge';
import { formatFull } from '../../../shared/lib/formatDate';
import { isOpen, STATUS_LABEL, TYPE_LABEL } from '../lib/texts';
import type { Report, ReportStatus } from '../types';

const STATUS_TONE: Record<ReportStatus, BadgeTone> = { envoye: 'warning', pris_en_charge: 'info', traite: 'success', cloture: 'neutral' };

interface ReportCardProps {
  report:        Report;
  taking:        boolean;
  onTake:        () => void;
  onResolve:     () => void;
  onDismiss:     () => void;
  onOpenArticle: (id: string) => void;
}

/** Un signalement : ce qui est signalé, par qui, où il en est, et quoi en faire. */
export function ReportCard({ report: r, taking, onTake, onResolve, onDismiss, onOpenArticle }: ReportCardProps) {
  const missing = r.type === 'reponse_manquante';
  const link = (article: { id: string; title: string }) => (
    <a
      href={`/articles/${article.id}`} className="report-card__link"
      onClick={e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        onOpenArticle(article.id);
      }}
    >
      {article.title}
    </a>
  );

  return (
    <li className="report-card">
      <div className="report-card__head">
        <span className="report-card__type">{TYPE_LABEL[r.type]}</span>
        <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
      </div>
      <h2 className="report-card__title">
        {missing ? r.customerQuestion : r.article ? link(r.article) : 'Article supprimé'}
      </h2>
      {missing && r.searchQuery && <p className="report-card__detail">Recherche : «{'\u00a0'}{r.searchQuery}{'\u00a0'}»</p>}
      {r.comment && <p className="report-card__comment">{r.comment}</p>}
      <p className="report-card__meta">
        {r.author?.name ?? 'Compte supprimé'}, le <time dateTime={r.createdAt}>{formatFull(r.createdAt)}</time>
        {!missing && r.articleVersion !== null && `, version ${r.articleVersion} de l'article`}
      </p>
      {r.assignee && (
        <p className="report-card__meta">
          {r.status === 'pris_en_charge' ? 'Pris en charge par' : r.status === 'cloture' ? 'Clôturé par' : 'Traité par'} {r.assignee.name}
          {r.closedAt && <>, le <time dateTime={r.closedAt}>{formatFull(r.closedAt)}</time></>}
        </p>
      )}
      {(r.message || r.correctedArticle) && (
        <div className="report-card__answer">
          {r.message && <p><strong>Message au conseiller :</strong> {r.message}</p>}
          {r.correctedArticle && <p><strong>Article corrigé :</strong> {link(r.correctedArticle)}</p>}
        </div>
      )}
      {isOpen(r.status) && (
        <div className="report-card__actions">
          {r.status === 'envoye' && <Button variant="primary" size="sm" loading={taking} onClick={onTake}>Prendre en charge</Button>}
          <Button variant={r.status === 'envoye' ? 'secondary' : 'primary'} size="sm" onClick={onResolve}>Traiter</Button>
          <Button variant="ghost" size="sm" onClick={onDismiss}>Clôturer sans suite</Button>
        </div>
      )}
    </li>
  );
}
