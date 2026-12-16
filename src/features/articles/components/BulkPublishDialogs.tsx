import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, PenLine, TriangleAlert } from 'lucide-react';
import { Modal } from '../../../shared/components/ui/Modal';
import { Button } from '../../../shared/components/ui/Button';
import { useToast } from '../../../shared/lib/useToast';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { bulkPublishApi, type BulkItem, type BulkOutcome, type BulkPreview } from '../api/bulkPublishApi';
import {
  agree, clientsSentence, countLabel, draftsSentence, emptySentence, ignoredSentence, nothingLabel, othersSentence, outcomeTitle, publishedLabel,
  publishLabel, remainingLabel, tally, warningSentence,
} from '../lib/bulkPublish';
import type { ContentKind } from '../lib/contentKinds';
import './publication.css';

const FINAL = 'La publication est immédiate et ne peut pas être annulée.';
/** Au-delà, les titres ne sont plus listés sous une ligne. */
const TITLES_MAX = 3;

interface DialogProps {
  kind:    ContentKind;
  onClose: () => void;
  /** Des contenus sont partis, ou ont changé : l'écran relit ses listes et le bandeau. */
  onDone:  () => void;
}

/**
 * Le déroulé commun aux deux fenêtres (KD-77, KD-78) : lire ce qui partirait, publier une seule fois, dire
 * le résultat. Tout est parti : un message et la fenêtre se ferme ; sinon elle nomme ce qui est resté.
 */
function useBulkPublish({ kind, onClose, onDone }: DialogProps, load: () => Promise<BulkPreview>) {
  const toast = useToast();
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  const started = useRef(false);
  const loadOnce = useRef(load);

  useEffect(() => {
    let alive = true;
    loadOnce.current().then(p => { if (alive) setPreview(p); }).catch(err => { if (alive) setError(getErrorMessage(err)); });
    return () => { alive = false; };
  }, []);

  const publish = async (items: readonly BulkItem[]) => {
    // Un double clic arrive avant que le bouton soit grisé.
    if (started.current || items.length === 0) return;
    started.current = true;
    setPublishing(true);
    const result = await bulkPublishApi.publish(kind, items);
    setPublishing(false);
    onDone();
    if (result.failed.length > 0) { setOutcome(result); return; }
    toast.success(`${publishedLabel(kind, result.published)}.`);
    onClose();
  };
  return { preview, error, publishing, outcome, publish };
}

type State = ReturnType<typeof useBulkPublish>;

interface FrameProps {
  kind:     ContentKind;
  title:    string;
  state:    State;
  /** Ce que le bouton publie ; vide : il est grisé. */
  chosen:   readonly BulkItem[];
  onClose:  () => void;
  children: React.ReactNode;
}

/** Le cadre : chargement, erreur et résultat, puis le contenu de chaque fenêtre. */
function Frame({ kind, title, state, chosen, onClose, children }: FrameProps) {
  const { preview, error, publishing, outcome, publish } = state;
  const done = outcome !== null || error !== null;
  return (
    <Modal
      title={outcome ? outcomeTitle(kind, outcome.published, outcome.failed.length) : title}
      size="lg" onClose={onClose} showCloseButton={false} closeOnBackdrop={!publishing} closeOnEscape={!publishing}
      footer={done ? <Button variant="primary" size="md" onClick={onClose}>Fermer</Button> : (
        <>
          <Button variant="secondary" size="md" disabled={publishing} onClick={onClose}>Annuler</Button>
          <Button variant="primary" size="md" loading={publishing} disabled={chosen.length === 0} onClick={() => { void publish(chosen); }}>
            {publishLabel(kind, chosen.length)}
          </Button>
        </>
      )}
    >
      {outcome ? (
        <ul className="bulk-publish__failures">
          {outcome.failed.map(f => <li key={f.id}><strong>{f.title}</strong><span>{f.message}</span></li>)}
        </ul>
      ) : error ? <p className="bulk-publish__text" role="alert">{error}</p>
        : preview ? children
        : <p className="bulk-publish__text" role="status">Vérification en cours…</p>}
    </Modal>
  );
}

function Line({ icon, tone, titles = [], children }: { icon: React.ReactNode; tone: 'success' | 'warning' | 'primary'; titles?: string[]; children: React.ReactNode }) {
  return (
    <li className="bulk-publish__line">
      <span className={`bulk-publish__icon bulk-publish__icon--${tone}`} aria-hidden="true">{icon}</span>
      <div>
        {children}
        {titles.length > 0 && titles.length <= TITLES_MAX && titles.map((t, i) => <div key={i} className="bulk-publish__title">{t}</div>)}
      </div>
    </li>
  );
}

// ── Une sélection (KD-77, maquette 11a) ──────────────────────

export function PublishSelectionDialog({ ids, ...props }: DialogProps & { ids: readonly string[] }) {
  const { kind, onClose } = props;
  const state = useBulkPublish(props, () => bulkPublishApi.previewSelection(kind, ids));
  const items = state.preview?.items ?? [];
  const t = tally(items);
  const ignored = state.preview && ignoredSentence(kind, t.total, state.preview.ignored);
  const others = t.total - t.isPublic;
  const title = !state.preview ? 'Publier la sélection' : t.total === 0 ? nothingLabel(kind) : `${publishLabel(kind, t.total)} ?`;
  return (
    <Frame kind={kind} title={title} state={state} chosen={items} onClose={onClose}>
      {ignored && <p className="bulk-publish__text">{ignored}</p>}
      {t.total > 0 && (
        <>
          <ul className="bulk-publish__lines">
            {t.validated > 0 && (
              <Line icon={<Check size={20} />} tone="success"><strong>{countLabel(kind, t.validated)} {agree(kind, 'validé', t.validated)}</strong> par votre équipe</Line>
            )}
            {t.inReview > 0 && (
              <Line icon={<TriangleAlert size={20} />} tone="warning" titles={items.filter(i => i.status === 'in_review').map(i => i.title)}>
                <strong>{countLabel(kind, t.inReview)} encore en relecture</strong>
              </Line>
            )}
            {t.toComplete > 0 && (
              <Line icon={<PenLine size={20} />} tone="warning" titles={items.filter(i => i.toComplete).map(i => i.title)}>
                <strong>{countLabel(kind, t.toComplete)} avec une information à compléter</strong>
              </Line>
            )}
            {t.isPublic > 0 && (
              <Line icon={<Eye size={20} />} tone="primary">
                <strong>{countLabel(kind, t.isPublic)} {t.isPublic > 1 ? 'seront visibles' : 'sera visible'} par vos clients</strong>
                {others === 1 ? ', l\'autre seulement par vos conseillers' : others > 1 ? `, les ${others} autres seulement par vos conseillers` : ''}
              </Line>
            )}
          </ul>
          <p className="bulk-publish__note">{FINAL}</p>
        </>
      )}
    </Frame>
  );
}

// ── Les contenus restants (KD-78, maquette 11b) ──────────────

type Choice = 'validated' | 'all';

function Option({ name, checked, disabled, label, warning, onSelect, children }: {
  name: string; checked: boolean; disabled?: boolean; label: string; warning?: string | null; onSelect: () => void; children: React.ReactNode;
}) {
  return (
    <label className={`bulk-publish__option ${checked ? 'bulk-publish__option--on' : ''} ${disabled ? 'bulk-publish__option--off' : ''}`}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} />
      <span className="bulk-publish__option-body">
        <strong>{label}</strong>
        {children && <span>{children}</span>}
        {warning && <span className="bulk-publish__warning"><TriangleAlert size={16} aria-hidden="true" />{warning}</span>}
      </span>
    </label>
  );
}

const sentences = (...parts: Array<string | null>) => parts.filter(Boolean).join(' ');

export function PublishRemainingDialog(props: DialogProps) {
  const { kind, onClose } = props;
  const state = useBulkPublish(props, () => bulkPublishApi.previewRemaining(kind));
  const [picked, setPicked] = useState<Choice | null>(null);
  const items = state.preview?.items ?? [];
  const validated = items.filter(i => i.status === 'validated');
  const [all, ready] = [tally(items), tally(validated)];
  const single = all.inReview === 0;
  // Les validés d'office ; sans aucun validé, rien tant que la personne n'a pas choisi.
  const choice: Choice | null = single ? 'all' : picked ?? (ready.total > 0 ? 'validated' : null);
  const chosen = choice === 'all' ? items : choice === 'validated' ? validated : [];
  const kept = state.preview && sentences(emptySentence(kind, state.preview.ignored.empty), draftsSentence(state.preview.drafts));
  const restants = kind === 'faq' ? 'Toutes les FAQ restantes' : 'Tous les articles restants';
  const valides = kind === 'faq' ? 'Seulement les FAQ validées' : 'Seulement les articles validés';
  return (
    <Frame kind={kind} title={remainingLabel(kind)} state={state} chosen={chosen} onClose={onClose}>
      {all.total === 0 ? <p className="bulk-publish__text">{nothingLabel(kind)} pour le moment.</p>
        : single ? (
          <div className="bulk-publish__text">
            {sentences(`${countLabel(kind, all.total)} ${agree(kind, 'validé', all.total)} ${all.total > 1 ? 'seront' : 'sera'} ${agree(kind, 'publié', all.total)}.`, clientsSentence(kind, all.total, all.isPublic))}
            {warningSentence(all) && <p className="bulk-publish__warning"><TriangleAlert size={16} aria-hidden="true" />{warningSentence(all)}</p>}
          </div>
        ) : (
          <div role="radiogroup" aria-label="Contenus à publier" className="bulk-publish__options">
            <Option
              name="bulk-publish" label={`${valides} (${ready.total})`} checked={choice === 'validated'} disabled={ready.total === 0 || state.publishing}
              warning={warningSentence(ready)} onSelect={() => setPicked('validated')}
            >
              {ready.total === 0 ? (kind === 'faq' ? 'Aucune FAQ n\'est validée.' : 'Aucun article n\'est validé.')
                : sentences(clientsSentence(kind, ready.total, ready.isPublic), othersSentence(kind, all.inReview))}
            </Option>
            <Option
              name="bulk-publish" label={`${restants} (${all.total})`} checked={choice === 'all'} disabled={state.publishing}
              warning={warningSentence(all)} onSelect={() => setPicked('all')}
            >
              {clientsSentence(kind, all.total, all.isPublic)}
            </Option>
          </div>
        )}
      <p className="bulk-publish__note">{sentences(all.total > 0 ? FINAL : null, kept)}</p>
    </Frame>
  );
}
