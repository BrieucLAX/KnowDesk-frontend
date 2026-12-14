import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, Paperclip } from 'lucide-react';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { useToast } from '../../../shared/lib/useToast';
import { useAuthStore } from '../../../store/authStore';
import { MESSAGE_MAX } from '../../reports/lib/texts';
import { requestsApi } from '../api/requestsApi';
import { useRequestsBadge } from '../lib/badge';
import {
  dayAndTime, defaultTab, erasedText, eventMessage, eventText, fileSize, fullDateTime, ORIGIN_LABEL, queueSearch, REASON_LABEL, requestTitle, shortDate,
  statusLabel, STATUS_TONE, tabLabel, tabOfSlug, TYPE_LABEL, TYPE_TONE, versionNotice,
} from '../lib/texts';
import type { Assignee, RequestDetail } from '../types';
import { AssignPicker } from './AssignPicker';
import { CloseRequestDialog } from './CloseRequestDialog';
import '../requests.css';

interface RequestPageProps {
  requestId:     string;
  /** Retour à la file, au même onglet et à la même page (`?onglet=&page=`). */
  onBack:        (search: string) => void;
  onOpenRequest: (id: string, search: string) => void;
  onOpenArticle: (id: string) => void;
  onEditArticle: (id: string) => void;
}

/** KD-58 : le détail d'une demande, son historique, et ce qu'on peut en faire. */
export function RequestPage({ requestId, onBack, onOpenRequest, onOpenArticle, onEditArticle }: RequestPageProps) {
  const toast = useToast();
  const meId = useAuthStore(s => s.session?.user.id);
  const role = useAuthStore(s => s.session?.user.role ?? null);
  const reloadBadge = useRequestsBadge(s => s.load);
  const [params] = useSearchParams();
  const tab = tabOfSlug(params.get('onglet')) ?? defaultTab(role);
  const page = Math.max(1, Number(params.get('page')) || 1);
  const search = queueSearch(tab, page);

  const [d, setD] = useState<RequestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [putBack, setPutBack] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [assignees, setAssignees] = useState<Assignee[] | null>(null);
  const [downloading, setDownloading] = useState(false);
  /** KD-62 : lien signé de 5 minutes, demandé au clic ; le navigateur télécharge sans quitter la page. */
  const download = async (id: string) => {
    setDownloading(true);
    try {
      const { url } = await requestsApi.attachmentLink(id);
      window.location.assign(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
      void load();
    } finally {
      setDownloading(false);
    }
  };
  const loadAssignees = () => {
    if (assignees) return;
    requestsApi.assignees().then(setAssignees, err => { toast.error(getErrorMessage(err)); setAssignees([]); });
  };

  const load = useCallback(async () => {
    try {
      setD(await requestsApi.detail(requestId));
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [requestId]);
  useEffect(() => { setD(null); setPutBack(null); void load(); }, [load]);

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) toast.success(done);
      setPutBack(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    await load();
    setBusy(false);
    void reloadBadge();
  };

  const back = (
    <a
      href={`/demandes${search}`} className="request-page__back icon-label"
      onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onBack(search); }}
    >
      <ArrowLeft size={16} aria-hidden="true" />Demandes · {tabLabel(tab)}
    </a>
  );
  const articleLink = (a: { id: string; title: string }) => (
    <a href={`/articles/${a.id}`} className="request-page__link" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onOpenArticle(a.id); }}>
      {a.title}
    </a>
  );

  if (error && !d) {
    return (
      <div className="request-page">
        {back}
        <Alert tone="danger"><p>{error}</p><Button variant="secondary" size="sm" onClick={() => { void load(); }}>Réessayer</Button></Alert>
      </div>
    );
  }
  if (!d) {
    return <div className="request-page" aria-busy="true" aria-label="Chargement de la demande">{back}<Skeleton className="request-page__skeleton" /></div>;
  }

  const open = d.status === 'non_attribuee' || d.status === 'prise_en_charge';
  const notice = versionNotice(d);
  const missing = d.type === 'reponse_manquante';
  /** KD-62 : demande créée dans le back-office (Qualité, Formation). */
  const backOffice = d.origin !== 'conseiller';
  const actions = d.can.editArticle || d.can.take || d.can.putBack || d.can.close;

  return (
    <div className="request-page">
      {back}

      <header className="request-page__head">
        <div className="request-page__badges">
          <Badge tone={TYPE_TONE[d.type]}>{TYPE_LABEL[d.type]}</Badge>
          <Badge tone={STATUS_TONE[d.status]}>{statusLabel(d, meId)}</Badge>
        </div>
        <h1 className="request-page__title">{requestTitle({ ...d, articleDeleted: d.articleDeleted })}</h1>
        <p className="request-page__meta">
          {backOffice ? 'Créée' : 'Signalée'} par {d.author?.name ?? 'un compte supprimé'} · <time dateTime={d.createdAt}>{fullDateTime(d.createdAt)}</time> · Origine : {ORIGIN_LABEL[d.origin]}
        </p>
      </header>

      <div className="request-page__grid">
        <div className="request-page__content">
          {d.comment && (
            <section className="request-block" aria-labelledby="request-comment">
              <h2 id="request-comment" className="request-block__title">{backOffice ? 'Description' : 'Commentaire du conseiller'}</h2>
              <p className="request-block__text request-block__description">{d.comment}</p>
            </section>
          )}

          {(d.attachment || d.attachmentErasedAt) && (
            <section className="request-block" aria-labelledby="request-attachment">
              <h2 id="request-attachment" className="request-block__title">Pièce jointe</h2>
              {d.attachment ? (
                <div className="request-attachment">
                  <span className="icon-label request-attachment__name"><Paperclip size={16} aria-hidden="true" />{d.attachment.name}</span>
                  <span className="request-attachment__size">{fileSize(d.attachment.size)}</span>
                  <Button variant="secondary" size="sm" loading={downloading} onClick={() => { void download(d.id); }} aria-label={`Télécharger ${d.attachment.name}`}>
                    <Download size={16} aria-hidden="true" />Télécharger
                  </Button>
                </div>
              ) : (
                <p className="request-block__text request-block__muted">{erasedText(d.attachmentErasedAt!)}</p>
              )}
            </section>
          )}

          <section className="request-block" aria-labelledby="request-article">
            <h2 id="request-article" className="request-block__title">{missing ? 'Ce que cherchait le conseiller' : 'Article concerné'}</h2>
            {missing ? (
              <dl className="request-block__facts">
                {d.searchQuery && <><dt>Recherche du conseiller</dt><dd>{d.searchQuery}</dd></>}
                {d.customerQuestion && <><dt>Question du client</dt><dd>{d.customerQuestion}</dd></>}
              </dl>
            ) : d.article ? (
              <>
                {d.article.category && <p className="request-block__category">{d.article.category}</p>}
                <p className="request-block__article">{articleLink(d.article)}</p>
                {d.article.essentiel && (
                  <div className="request-block__essentiel">
                    <p className="request-block__label">L'essentiel</p>
                    <p>{d.article.essentiel}</p>
                  </div>
                )}
                {notice && <Alert tone="warning" className="request-block__notice"><p>{notice}</p></Alert>}
              </>
            ) : (
              <p className="request-block__text">{d.articleDeleted ? 'L\'article a été supprimé.' : 'Aucun article lié à cette demande.'}</p>
            )}
          </section>

          {d.othersOpen.length > 0 && (
            <section className="request-block" aria-labelledby="request-others">
              <h2 id="request-others" className="request-block__title">Autres demandes sur cet article · {d.othersOpen.length}</h2>
              <ul className="request-block__others">
                {d.othersOpen.map(o => (
                  <li key={o.id}>
                    <a
                      href={`/demandes/${o.id}${search}`} className="request-page__link"
                      onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onOpenRequest(o.id, search); }}
                    >
                      {TYPE_LABEL[o.type]}
                    </a>
                    {' · '}{o.author} · <time dateTime={o.createdAt}>{shortDate(o.createdAt)}</time>
                  </li>
                ))}
              </ul>
              <p className="request-block__hint">Elles seront traitées ensemble à la publication de l'article.</p>
            </section>
          )}

          {!open && (
            <section className="request-block" aria-labelledby="request-closing">
              <h2 id="request-closing" className="request-block__title">Clôture</h2>
              <p className="request-block__text">
                {d.closeReason ? 'Clôturée' : d.status === 'traitee' ? 'Traitée' : 'Classée sans suite'}
                {' par '}{d.assignee?.name ?? 'un membre de l\'équipe'}
                {d.closedAt && <> le <time dateTime={d.closedAt}>{fullDateTime(d.closedAt)}</time></>}
              </p>
              {d.closeReason && <p className="request-block__text">Motif : {REASON_LABEL[d.closeReason]}</p>}
              {d.message && <p className="request-block__text request-block__quote">{d.message}</p>}
              {d.correctedArticle && <p className="request-block__text">Article corrigé : {articleLink(d.correctedArticle)}</p>}
            </section>
          )}

          <section className="request-block" aria-labelledby="request-history">
            <h2 id="request-history" className="request-block__title">Historique</h2>
            <ol className="request-history">
              {d.history.map(e => (
                <li key={e.id}>
                  <time dateTime={e.createdAt}>{dayAndTime(e.createdAt)}</time> · {eventText(e, d.origin)}
                  {eventMessage(e) && <span className="request-history__message">{eventMessage(e)}</span>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="request-actions" aria-labelledby="request-actions-title">
          <h2 id="request-actions-title" className="request-block__title">Que faire de cette demande ?</h2>
          {!open && <p className="request-block__text">Cette demande est clôturée : elle se lit seulement.</p>}
          {open && !actions && d.assignee && <p className="request-block__text">{d.assignee.name} s'en occupe.</p>}
          {open && actions && (
            <div className="request-actions__buttons">
              {/* Demande libre : « Je m'en occupe » d'abord ; une fois prise : « Modifier l'article » (lot 2, A6). */}
              {d.can.take && (
                <Button variant="primary" loading={busy} onClick={() => { void act(() => requestsApi.take(d.id)); }}>Je m'en occupe</Button>
              )}
              {d.can.editArticle && d.article && (
                <Button variant={d.can.take ? 'secondary' : 'primary'} onClick={() => onEditArticle(d.article!.id)}>Modifier l'article</Button>
              )}
              {d.can.assign && (
                <AssignPicker
                  label={d.status === 'non_attribuee' ? 'Attribuer à…' : 'Réattribuer à…'} size="md" busy={busy}
                  assignees={assignees} currentId={d.assignee?.id} onOpen={loadAssignees}
                  onPick={a => { void act(() => requestsApi.assign(d.id, a.id), `Demande attribuée à ${a.name}.`); }}
                />
              )}
              {d.can.close && (
                <Button variant="secondary" disabled={busy} onClick={() => setClosing(true)}>Clôturer sans modification</Button>
              )}
              {d.can.putBack && putBack === null && (
                <Button variant="ghost" disabled={busy} onClick={() => setPutBack('')}>Remettre dans la file</Button>
              )}
              {d.can.putBack && putBack !== null && (
                <form
                  className="request-actions__putback"
                  onSubmit={e => { e.preventDefault(); void act(() => requestsApi.putBack(d.id, putBack.trim()), 'Demande remise dans la file.'); }}
                >
                  <label htmlFor="request-putback" className="field-label">Commentaire (facultatif)</label>
                  <textarea
                    id="request-putback" className="field-input" rows={3} maxLength={MESSAGE_MAX}
                    value={putBack} onChange={e => setPutBack(e.target.value)}
                  />
                  <div className="request-actions__row">
                    <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => setPutBack(null)}>Annuler</Button>
                    <Button type="submit" variant="primary" size="sm" loading={busy}>Remettre dans la file</Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>

      {closing && (
        <CloseRequestDialog
          request={d} title={requestTitle(d)} onClose={() => setClosing(false)}
          onDone={() => {
            toast.success('Demande clôturée.');
            setClosing(false);
            void load();
            void reloadBadge();
          }}
        />
      )}
    </div>
  );
}
