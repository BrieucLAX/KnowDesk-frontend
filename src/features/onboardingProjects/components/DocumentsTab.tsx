import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Database } from 'lucide-react';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { Button }   from '../../../shared/components/ui/Button';
import { Alert }    from '../../../shared/components/ui/Alert';
import { ActionBarContent } from '../../../shared/components/ui/ActionBar';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { KnowDeskMention } from '../../../shared/components/ui/Origin';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { usePolling } from '../../../shared/lib/usePolling';
import { onboardingApi } from '../api/onboardingApi';
import {
  actionNote, attachedToLine, attentionSentence, CLASSIFICATION_POLL_MS, displayName, documentsCount, documentsView,
  LIST_MENTION, skippedAttachments, sortedTypes, summaryParts,
} from '../lib/documents';
import { DocumentItem, RemoveButton } from './DocumentItem';
import { NoticeGate, NoticeReminder } from './NoticeGate';
import { UploadZone } from './UploadZone';
import type {
  DocumentPatch, DocumentTypeDef, ImportSummary, OnboardingDocument, OnboardingNotice, OnboardingProject,
} from '../types';

interface DocumentsTabProps {
  project:   OnboardingProject;
  /** Les documents ont changé : le projet relit son statut. */
  onChanged: () => void;
  /** « Continuer vers le contexte métier » ; absent : la barre de la page propose la suite. */
  onContinue?: () => void;
  /**
   * KD-20, lot 3a (parcours 3, KD-28) : « Publier ma base telle quelle », proposé tant qu'aucun
   * document ne s'ajoute à la base ; le projet passe au parcours 1 en gardant la base importée.
   */
  onPublishAsIs?: () => Promise<void>;
  /**
   * KD-32 (parcours 2) : rouvre le choix du parcours depuis le bandeau d'un document qui ressemble à
   * une base ; absent : aucun bandeau.
   */
  onChangeJourney?: () => void;
}

/** Focalise un élément de la page (lien de la synthèse vers un document illisible). */
function focusElement(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView?.({ block: 'center' });
  el.focus();
}

/**
 * Étape 1 « Documents » (US 1.1 à 1.3, maquette Documents.dc.html) : ce qui est utile, import,
 * synthèse de l'import, documents classés par type (type, usage, date modifiables), illisibles à
 * part. La liste se relit tant qu'un classement est en cours. Rien ne bloque la suite : ni une
 * date absente, ni un document « À vérifier ».
 */
export function DocumentsTab({ project, onChanged, onContinue, onPublishAsIs, onChangeJourney }: DocumentsTabProps) {
  const toast = useToast();
  const [notice,    setNotice]    = useState<OnboardingNotice | null>(null);
  const [documents, setDocuments] = useState<OnboardingDocument[] | null>(null);
  const [types,     setTypes]     = useState<DocumentTypeDef[]>(() => sortedTypes(null));
  const [summary,   setSummary]   = useState<ImportSummary | null>(null);
  const [removing,  setRemoving]  = useState<OnboardingDocument | null>(null);
  const [deleting,  setDeleting]  = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([onboardingApi.getNotice(), onboardingApi.listDocuments(project.id)])
      .then(([n, docs]) => { if (alive) { setNotice(n); setDocuments(docs); } })
      .catch(err => {
        if (!alive) return;
        setDocuments([]);
        toast.error(err instanceof Error ? err.message : 'Impossible de charger les documents. Rechargez la page.');
      });
    // Les libellés des types : repli silencieux sur la liste figée du contrat.
    onboardingApi.listDocumentTypes(project.id)
      .then(list => { if (alive) setTypes(sortedTypes(list)); })
      .catch(() => { /* liste figée */ });
    return () => { alive = false; };
  }, [project.id, toast]);

  // KD-20, lot 3a (parcours 3) : la base importée est une ligne à part, en tête ; son type n'est pas
  // proposé aux documents déposés.
  const baseJourney = project.journey === 'base_documents';
  const baseDocument = (documents ?? []).find(d => d.base) ?? null;
  const added = useMemo(() => (documents ?? []).filter(d => !d.base), [documents]);
  const choosable = useMemo(() => (baseJourney ? types.filter(t => t.key !== 'base_faq') : types), [baseJourney, types]);
  const view = useMemo(() => documentsView(added, choosable), [added, choosable]);
  const [switching, setSwitching] = useState(false);
  const classifying = view.pending.length > 0;

  // Classement en arrière-plan : la liste se relit tant qu'il reste des documents à classer.
  const refresh = useCallback(async () => {
    const docs = await onboardingApi.listDocuments(project.id);
    setDocuments(docs);
  }, [project.id]);
  usePolling(refresh, CLASSIFICATION_POLL_MS, classifying);

  const handleUploaded = useCallback((created: OnboardingDocument[], s: ImportSummary | null) => {
    setDocuments(prev => [...(prev ?? []), ...created]);
    setSummary(s);
    onChanged();
  }, [onChanged]);

  const reloadNotice = useCallback(() => {
    onboardingApi.getNotice()
      .then(setNotice)
      .catch(err => toast.error(err instanceof Error ? err.message : 'Impossible de charger le texte d\'information. Rechargez la page.'));
  }, [toast]);

  const update = useCallback(async (doc: OnboardingDocument, patch: DocumentPatch) => {
    try {
      const saved = await onboardingApi.updateDocument(project.id, doc.id, patch);
      setDocuments(prev => (prev ?? []).map(d => d.id === saved.id ? saved : d));
    } catch (err) {
      toast.error(err instanceof Error ? getErrorMessage(err) : 'La modification n\'a pas été enregistrée. Réessayez.');
      throw err;
    }
  }, [project.id, toast]);

  /** Relance le classement d'un document en échec : il repasse « En cours de classement », la liste se relit. */
  const reclassify = useCallback(async (doc: OnboardingDocument) => {
    try {
      const saved = await onboardingApi.reclassifyDocument(project.id, doc.id);
      setDocuments(prev => (prev ?? []).map(d => d.id === saved.id ? saved : d));
    } catch (err) {
      toast.error(err instanceof Error ? getErrorMessage(err) : 'Le classement n\'a pas pu être relancé. Réessayez.');
      throw err;
    }
  }, [project.id, toast]);

  /**
   * Retrait d'un document, tant qu'aucune analyse ne l'a figé. Un refus du
   * back (DOCUMENT_LOCKED, document cité par la fiche de cadrage…) est
   * affiché tel quel.
   */
  const confirmRemove = async () => {
    if (!removing) return;
    setDeleting(true);
    try {
      await onboardingApi.deleteDocument(project.id, removing.id);
      setDocuments(prev => (prev ?? []).filter(d => d.id !== removing.id));
      toast.success(`« ${displayName(removing)} » a été retiré.`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Le document n\'a pas pu être retiré. Réessayez.');
    } finally {
      setDeleting(false);
      setRemoving(null);
    }
  };

  // Parcours 3 (KD-28) : la base et au moins un document lisible en plus pour continuer ;
  // « Publier ma base telle quelle » tant qu'aucun document n'a été déposé (règle du back).
  const nothingAdded = baseJourney && (view.readable.length === 0 || !baseDocument);
  const canPublishAsIs = baseJourney && !!baseDocument && added.length === 0;
  const publishAsIs = async () => {
    if (!onPublishAsIs) return;
    setSwitching(true);
    try {
      await onPublishAsIs();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSwitching(false);
    }
  };
  const continueBar = (
    <ActionBarContent note={baseJourney && !baseDocument ? NO_BASE_NOTE : nothingAdded ? NO_DOCUMENT_NOTE : actionNote(view)}>
      {canPublishAsIs && onPublishAsIs && (
        <Button variant="ghost" size="md" loading={switching} onClick={() => { void publishAsIs(); }}>
          Publier ma base telle quelle
        </Button>
      )}
      {onContinue && (
        <Button variant="primary" size="md" disabled={nothingAdded} onClick={onContinue}>
          Continuer vers le contexte métier<ArrowRight size={16} aria-hidden="true" />
        </Button>
      )}
    </ActionBarContent>
  );

  if (!notice || !documents) {
    return <Skeleton className="obp-skeleton-block" />;
  }

  const attention = attentionSentence(view.toVerify, view.withoutDate);
  const parts = summaryParts(summary);
  const skipped = skippedAttachments(summary);
  const total = view.readable.length;

  const item = (d: OnboardingDocument) => (
    <DocumentItem key={d.id} document={d} types={choosable} onUpdate={patch => update(d, patch)} onRemove={() => setRemoving(d)}
      onReclassify={() => reclassify(d)} onChangeJourney={baseJourney ? undefined : onChangeJourney} />
  );

  return (
    <>
      <section aria-labelledby="obp-useful-title" className="obp-useful">
        <h2 id="obp-useful-title" className="obp-useful__title">Ce qui est utile</h2>
        <ul className="obp-useful__list" role="list">
          {choosable.map(t => <li key={t.key} className="obp-useful__chip">{t.name}</li>)}
        </ul>
      </section>

      {notice.acceptedAt ? (
        <>
          <UploadZone project={project} onUploaded={handleUploaded} onNoticeRequired={reloadNotice} />
          <NoticeReminder notice={notice} />
        </>
      ) : (
        <NoticeGate notice={notice} onChange={setNotice} />
      )}

      <section aria-labelledby="obp-docs-title" className="obp-doclist">
        <div className="obp-doclist__head">
          <div className="obp-doclist__heading">
            <h2 id="obp-docs-title" className="obp-doclist__title">
              {total === 0 ? 'Vos documents'
                : classifying ? documentsCount(total) : `${total} ${total > 1 ? 'documents classés' : 'document classé'}`}
            </h2>
            {total > 0 && <KnowDeskMention>{LIST_MENTION}</KnowDeskMention>}
          </div>
          {parts.length > 0 && (
            <p className="obp-doclist__summary" role="status">
              {parts.map((p, i) => (
                <React.Fragment key={p.text}>
                  {i > 0 && ' · '}
                  {p.linkTo
                    ? <button type="button" className="obp-link-button" onClick={() => focusElement(`obp-doc-${p.linkTo}`)}>{p.text}</button>
                    : p.text}
                </React.Fragment>
              ))}
            </p>
          )}
        </div>

        {/* KD-1 lot 1 : chaque pièce jointe non importée, nommée avec son e-mail et sa raison ; aucun repli. */}
        {skipped.length > 0 && (
          <ul className="obp-doclist__skipped" role="list" aria-label="Pièces jointes non importées">
            {skipped.map((text, i) => <li key={i}>{text}</li>)}
          </ul>
        )}

        {total > 0 && (
          <p className="obp-doclist__help">
            L'usage indique si un document peut servir à répondre aux clients. Le contenu d'un document <strong>interne</strong> ne
            sera repris que dans les parties réservées aux conseillers.
          </p>
        )}

        {classifying && (
          <p className="obp-doclist__classifying" role="status">
            Classement en cours : {total - view.pending.length} sur {documentsCount(total)} classés. La liste se met à jour toute seule.
          </p>
        )}

        {attention && <Alert tone="warning" role="note">{attention}</Alert>}

        {baseJourney && <BaseRow document={baseDocument} />}

        {total === 0 && view.unreadable.length === 0 && (
          <p className="obp-muted">{baseJourney ? 'Aucun document ajouté à votre base pour l\'instant.' : 'Aucun document pour l\'instant.'}</p>
        )}

        {view.pending.length > 0 && (
          <DocumentGroupCard title="En cours de classement" count={view.pending.length}>{view.pending.map(item)}</DocumentGroupCard>
        )}
        {view.untyped.length > 0 && (
          <DocumentGroupCard title="Type à choisir" count={view.untyped.length}>{view.untyped.map(item)}</DocumentGroupCard>
        )}
        {/* Tous les groupes sont montrés : aucun repli (retours du test du 29/11). */}
        {view.groups.map(g => (
          <DocumentGroupCard key={g.key} title={g.name} count={g.docs.length}>{g.docs.map(item)}</DocumentGroupCard>
        ))}

        {view.unreadable.length > 0 && (
          <section aria-labelledby="obp-unreadable-title" className="obp-doc-group">
            <div className="obp-doc-group__head">
              <h3 id="obp-unreadable-title" className="obp-doc-group__title">Documents illisibles</h3>
              <span className="obp-doc-group__count">{documentsCount(view.unreadable.length)}</span>
            </div>
            <p className="obp-doc-group__note">
              Ces documents n'ont pas pu être lus : ils ne serviront pas à l'analyse. Retirez-les, ou importez-en une version lisible.
            </p>
            <ul className="obp-doc-group__list" role="list">
              {view.unreadable.map(d => (
                <li key={d.id} id={`obp-doc-${d.id}`} tabIndex={-1} className="obp-doc-item" aria-label={d.filename}>
                  <div className="obp-doc-item__main">
                    <span className="obp-doc-item__title">{d.filename}</span>
                    {attachedToLine(d) && <span className="obp-doc-item__file">{attachedToLine(d)}</span>}
                  </div>
                  <div className="obp-doc-item__controls">
                    <RemoveButton document={d} onRemove={() => setRemoving(d)} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>

      {continueBar}

      {removing && (
        <ConfirmDialog
          title="Retirer ce document ?"
          description={`« ${displayName(removing)} » sera supprimé du projet. Vous pourrez l'importer à nouveau.`}
          confirmLabel="Retirer le document"
          variant="danger"
          loading={deleting}
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}

/** Parcours 3 : la note de la barre tant qu'aucun document ne s'ajoute à la base. */
export const NO_DOCUMENT_NOTE = 'Ajoutez au moins un document pour mettre votre base à jour, ou publiez-la telle quelle.';
/** Parcours 3 : la base n'est pas (ou plus) importée. */
export const NO_BASE_NOTE = 'Importez d\'abord votre base à l\'étape « Base existante ».';

/** « Votre base existante · N articles », en tête de la liste, non supprimable ici (KD-28). */
export function baseRowLabel(base: { articles: number; faqs: number }): string {
  const articles = `${base.articles} article${base.articles > 1 ? 's' : ''}`;
  const faqs = base.faqs > 0 ? ` · ${base.faqs} question${base.faqs > 1 ? 's' : ''} de FAQ` : '';
  return `Votre base existante · ${articles}${faqs}`;
}

function BaseRow({ document }: { document: OnboardingDocument | null }) {
  if (!document?.base) {
    return (
      <Alert tone="info" role="note">
        Votre base n'est pas encore importée : importez-la à l'étape « Base existante » avant d'ajouter vos documents.
      </Alert>
    );
  }
  return (
    <section className="obp-doc-group obp-doc-group--base" aria-label="Votre base existante">
      <div className="obp-doc-base">
        <Database size={20} aria-hidden="true" className="obp-doc-base__icon" />
        <div className="obp-doc-base__main">
          <span className="obp-doc-base__title">{baseRowLabel(document.base)}</span>
          <span className="obp-muted">Elle se remplace à l'étape « Base existante ». Vos documents ci-dessous la mettront à jour.</span>
        </div>
      </div>
    </section>
  );
}

function DocumentGroupCard({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="obp-doc-group" aria-label={title}>
      <div className="obp-doc-group__head">
        <h3 className="obp-doc-group__title">{title}</h3>
        <span className="obp-doc-group__count">{documentsCount(count)}</span>
      </div>
      <ul className="obp-doc-group__list" role="list">{children}</ul>
    </section>
  );
}
