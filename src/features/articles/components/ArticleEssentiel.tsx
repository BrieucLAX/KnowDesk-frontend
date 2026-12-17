import { useEffect, useState } from 'react';
import { KnowDeskBlock } from '../../../shared/components/ui/Origin';
import { Button } from '../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { useToast } from '../../../shared/lib/useToast';
import {
  ESSENTIEL_MAX_CHARS, ESSENTIEL_MAX_SENTENCES, ESSENTIEL_TEXT as T, essentielApi, isShown, sentenceCount, type Essentiel,
} from '../lib/essentiel';
import './ArticleEssentiel.css';

interface Props {
  articleId: string;
  essentiel: Essentiel | null;
  /** Administrateur et responsable : origine, état, « Modifier » et « Retirer ». */
  canEdit:   boolean;
}

/**
 * « L'essentiel » en haut d'un article publié (KD-49). Rédigé par KnowDesk : encart prune avec sa
 * mention ; écrit ou modifié à la main : « Vérifié » ; gardé après une nouvelle version : « À revoir ».
 * Un conseiller voit le texte seul, sans origine, comme dans l'extension.
 */
export function ArticleEssentiel({ articleId, essentiel: initial, canEdit }: Props) {
  const toast = useToast();
  const [essentiel, setEssentiel] = useState(initial);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => { setEssentiel(initial); setDraft(null); }, [initial]);

  const shown = isShown(essentiel);
  if (!canEdit) {
    return shown ? <section className="essentiel" aria-label={T.title}><h2 className="essentiel__title">{T.title}</h2><p className="essentiel__text">{essentiel!.text}</p></section> : null;
  }

  const save = async (value = draft) => {
    if (value === null) return;
    const text = value.trim();
    if (!text) { setError('Écrivez le résumé, ou retirez-le.'); return; }
    if (sentenceCount(text) > ESSENTIEL_MAX_SENTENCES) { setError('Le résumé fait 3 phrases au plus.'); return; }
    setSaving(true);
    try {
      setEssentiel(await essentielApi.save(articleId, text));
      setDraft(null); setError(null);
      toast.success('Résumé enregistré.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally { setSaving(false); }
  };
  const remove = async () => {
    setSaving(true);
    try {
      setEssentiel(await essentielApi.remove(articleId));
      toast.success('Résumé retiré.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally { setSaving(false); setRemoving(false); }
  };

  if (draft !== null) {
    const count = sentenceCount(draft);
    return (
      <section className="essentiel essentiel--edit" aria-label={T.title}>
        <label htmlFor="essentiel-text" className="essentiel__title">{T.title}</label>
        <textarea
          id="essentiel-text" className="field-input essentiel__input" rows={3} maxLength={ESSENTIEL_MAX_CHARS}
          aria-describedby="essentiel-help" value={draft} onChange={e => { setDraft(e.target.value); setError(null); }}
        />
        <p id="essentiel-help" className="field-helper">
          {T.help} <span className={count > ESSENTIEL_MAX_SENTENCES ? 'essentiel__count--over' : undefined}>{count} / {ESSENTIEL_MAX_SENTENCES} phrases</span>
        </p>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="essentiel__actions">
          <Button variant="secondary" size="sm" onClick={() => { setDraft(null); setError(null); }} disabled={saving}>Annuler</Button>
          <Button variant="primary" size="sm" onClick={() => { void save(); }} loading={saving}>Enregistrer</Button>
        </div>
      </section>
    );
  }

  const write = (label = 'Modifier') => <Button variant="secondary" size="sm" onClick={() => setDraft(essentiel?.text ?? '')}>{label}</Button>;
  const actions = shown && (
    <>
      {write()}
      <Button variant="ghost" size="sm" onClick={() => setRemoving(true)}>Retirer</Button>
    </>
  );
  const confirm = removing && (
    <ConfirmDialog
      title={T.confirmRemove} description={T.confirmRemoveText} confirmLabel="Retirer" variant="primary" loading={saving}
      onConfirm={() => { void remove(); }} onCancel={() => setRemoving(false)}
    />
  );

  if (shown && essentiel!.origin === 'knowdesk') {
    return (
      <>
        <KnowDeskBlock as="section" aria-label={T.title} className="essentiel essentiel--knowdesk" mention={T.written} actions={actions}>
          <h2 className="essentiel__title">{T.title}</h2>
          <p className="essentiel__text">{essentiel!.text}</p>
        </KnowDeskBlock>
        {confirm}
      </>
    );
  }
  if (shown) {
    const toReview = essentiel!.state === 'a_revoir';
    return (
      <section className={`essentiel essentiel--reviewed${toReview ? ' essentiel--to-review' : ''}`} aria-label={T.title}>
        <div className="essentiel__head">
          <h2 className="essentiel__title">{T.title}</h2>
          <span className="badge badge--success">{T.reviewed}</span>
          {toReview && <span className="badge badge--warning">{T.toReview}</span>}
        </div>
        <p className="essentiel__text">{essentiel!.text}</p>
        {toReview && <p className="essentiel__note">{T.toReviewNote(essentiel!.articleVersion)}</p>}
        <div className="essentiel__actions">
          {/* « Garder ce résumé » : le même texte, relu pour la version en ligne ; « À revoir » s'efface. */}
          {toReview && <Button variant="primary" size="sm" onClick={() => { void save(essentiel!.text); }} loading={saving}>Garder ce résumé</Button>}
          {actions}
        </div>
        {confirm}
      </section>
    );
  }

  // Rien d'affiché : l'administrateur voit pourquoi, et peut écrire le résumé.
  const state = essentiel?.state;
  const note = state === 'en_attente' ? T.pending
    : state === 'retire' ? T.removed
    : T.none(essentiel?.reason ?? (essentiel ? null : 'aucun résumé pour cette version'));
  return (
    <section className="essentiel essentiel--empty" aria-label={T.title}>
      <div className="essentiel__head"><h2 className="essentiel__title">{T.title}</h2></div>
      <p className="essentiel__note" role={state === 'en_attente' ? 'status' : undefined}>{note}</p>
      {state !== 'en_attente' && <div className="essentiel__actions">{write('Écrire le résumé')}</div>}
    </section>
  );
}
