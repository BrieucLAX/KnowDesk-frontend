import React, { useState, useCallback, useEffect, useId, useRef } from 'react';
import { RichTextEditor } from './RichTextEditor';
import '../editor.css';
import { SaveIndicator }  from './SaveIndicator';
import { useAutoSave }    from '../hooks/useAutoSave';
import { Input }          from '../../../shared/components/ui/Input';
import { Button }         from '../../../shared/components/ui/Button';
import { useToast } from '../../../shared/lib/useToast';
import { apiClient, ApiError } from '../../../shared/lib/apiClient';
import type { EditorFormState, EditorErrors } from '../types';
import { useArticleVersions } from '../hooks/useArticleVersions';
import { VersionsPanel }      from './VersionsPanel';
import { TagsInput } from '../../articles/components/TagsInput';
import { tagsApi }   from '../../articles/api/tagsApi';
import { ArticleQualityPanel } from '../../articleQuality/components/ArticleQualityPanel';
import { useAuthStore, selectUserRole } from '../../../store/authStore';
import { hasModule } from '../../../shared/lib/modules';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { archiveApi }    from '../../articles/api/archiveApi';
import { usePublish, useSendToReview } from '../../articles/hooks/usePublish';
import { ALREADY_PUBLISHED } from '../../articles/api/publicationApi';
import { KIND } from '../../articles/lib/contentKinds';
import type { ArticleStatus } from '../../articles/types';
import { readMcpDraft } from '../../articles/lib/mcpDraft';
import { isEmptyHtml, isMissingTitle, isUnpublished, STATE_LABEL } from '../../articles/lib/states';
import { ArrowLeft } from 'lucide-react';

interface ArticleEditorProps {
  articleId?: string;
  onSaved:    (articleId: string) => void;
  onCancel:   () => void;
}

interface Category {
  id:       string;
  name:     string;
  children: Category[];
}

/** Publier demande aussi une catégorie ; envoyer en relecture, seulement un titre et un contenu (KD-80). */
function validateForm(form: EditorFormState, action: 'publish' | 'review' = 'publish'): EditorErrors {
  const errors: EditorErrors = {};
  if (isMissingTitle(form.title)) errors.title = action === 'publish' ? 'Le titre est requis pour publier.' : 'Le titre est requis pour envoyer en relecture.';
  if (action === 'publish' && !form.categoryId) errors.categoryId = 'Sélectionnez une catégorie.';
  if (isEmptyHtml(form.content))  errors.content = 'Le contenu ne peut pas être vide.';
  return errors;
}

/** Ce que l'éditeur enregistre ; `expectedStatus` : rien n'est écrit si l'article a été publié entre-temps. */
const patchOf = (form: EditorFormState) => ({
  title:          form.title,
  content:        { html: form.content },
  categoryId:     form.categoryId || undefined,
  visibility:     form.visibility,
  expectedStatus: form.status,
});

function flattenCategories(cats: Category[], depth = 0): { id: string; name: string; depth: number }[] {
  return cats.flatMap(c => [
    { id: c.id, name: c.name, depth },
    ...flattenCategories(c.children, depth + 1),
  ]);
}

export function ArticleEditor({ articleId, onSaved, onCancel }: ArticleEditorProps) {
  const role    = useAuthStore(selectUserRole);
  // Qualité des articles : rôle et module (vérifié aussi par le back).
  const qualityModule = hasModule(useAuthStore(s => s.session?.organization), 'article_quality');
  // « Public » ne sert qu'au chatbot (l'API publique ne lit pas la visibilité) : sans le module,
  // le choix est masqué et la valeur enregistrée est renvoyée telle quelle.
  const chatbotModule = hasModule(useAuthStore(s => s.session?.organization), 'chatbot');
  const canSeeQuality = qualityModule && (role === 'admin' || role === 'manager');
  const canArchive    = role === 'admin' || role === 'manager';
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [isArchiving,    setIsArchiving]    = useState(false);
  const [currentArticleId, setCurrentArticleId] = useState<string | undefined>(articleId);
  // Un nouvel article déjà enregistré (image ajoutée, publication interrompue par l'alerte) est modifié, jamais recréé.
  const isEdit  = !!currentArticleId;
  /** Brouillon « [Correction] » : ni « Publier » ni « Envoyer en relecture ». */
  const [correction, setCorrection] = useState(false);
  const titleId = useId();

  const [form, setForm] = useState<EditorFormState>({
    title: '', categoryId: '', content: '', status: 'draft', visibility: 'internal', tags: [],
  });
  // Snapshot des tags présents en DB après le dernier save réussi.
  // Sert à n'envoyer PUT /tags que si la liste a vraiment changé.
  const lastSavedTagsRef = useRef<string[]>([]);
  const [categories,   setCategories]   = useState<Category[]>([]);
  const [errors,       setErrors]       = useState<EditorErrors>({});
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSending, setIsSending] = useState(false);
  /** Un enregistrement automatique ne part pas pendant une publication ou un envoi. */
  const busy = isPublishing || isSavingDraft || isSending;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const toast = useToast();
  const ensureArticleExists = useCallback(async (): Promise<string | null> => {
  if (currentArticleId) return currentArticleId;
  try {
    const article = await apiClient.post<any>('/articles', {
      title:   form.title || 'Sans titre',
      content: { html: form.content },
      categoryId: form.categoryId || undefined,
    });
    setCurrentArticleId(article.id);
    return article.id;
  } catch (err) {
    toast.error(err instanceof ApiError ? err.message : 'Impossible de créer l\'article. Réessayez dans un instant.');
    return null;
  }
}, [currentArticleId, form, toast]);
  const versions = articleId ? useArticleVersions(articleId) : null;

  // Charger les catégories
  useEffect(() => {
    apiClient.get<Category[]>('/categories')
      .then(setCategories)
      .catch(err => toast.error(err instanceof ApiError ? err.message : 'Impossible de charger les catégories. Rechargez la page.'));
  }, [toast]);

  // Charger l'article existant en mode édition
  useEffect(() => {
    if (!articleId) return;
    apiClient.get<any>(`/articles/${articleId}`)
      .then(article => {
        const tags = Array.isArray(article.tags) ? article.tags : [];
        setCorrection(readMcpDraft(article.mcpDraft)?.isCorrection === true);
        lastSavedTagsRef.current = tags;
        setForm({
          title:      article.title ?? '',
          categoryId: article.category_id ?? '',
          content:    typeof article.content === 'string' ? article.content : (article.content?.html ?? article.content?.text ?? ''),
          status:     article.status,
          visibility: article.visibility === 'public' ? 'public' : 'internal',
          tags,
        });
      })
      .catch(err => toast.error(err instanceof ApiError ? err.message : 'Impossible de charger l\'article. Rechargez la page.'));
  }, [articleId, toast]);

  /** Persiste les tags si — et seulement si — ils ont changé depuis le dernier save. */
  const syncTagsIfChanged = useCallback(async (id: string, tags: string[]): Promise<void> => {
    const sortedNext = [...tags].map(t => t.trim()).filter(Boolean).sort();
    const sortedPrev = [...lastSavedTagsRef.current].sort();
    if (sortedNext.length === sortedPrev.length && sortedNext.every((t, i) => t === sortedPrev[i])) return;
    try {
      const res = await tagsApi.setForArticle(id, tags);
      lastSavedTagsRef.current = res.tags;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Enregistrement des tags impossible. Réessayez dans un instant.');
    }
  }, [toast]);

  /** KD-75 : modifié, un article validé repasse « En relecture » ; le back le dit, l'éditeur suit. */
  const patchArticle = useCallback(async (id: string, data: EditorFormState): Promise<{ status?: ArticleStatus; backInReview: boolean }> => {
    const saved = await apiClient.patch<{ status?: ArticleStatus } | undefined>(`/articles/${id}`, patchOf(data));
    const backInReview = data.status === 'validated' && saved?.status === 'in_review';
    if (backInReview) setForm(f => ({ ...f, status: 'in_review' }));
    return { status: saved?.status, backInReview };
  }, []);

  // Autosave — uniquement en mode édition
  const { saveStatus, lastSavedAt, saveNow } = useAutoSave({
    data:    form,
    enabled: isEdit && !busy,
    saveFn:  async (data) => {
      if (!currentArticleId) return;
      try {
        if ((await patchArticle(currentArticleId, data)).backInReview) toast.info(KIND.article.backInReview);
      } catch (err) {
        // Publié par quelqu'un d'autre pendant qu'on écrit : rien n'est parti en ligne, et on le dit.
        if (err instanceof ApiError && err.code === ALREADY_PUBLISHED && !busyRef.current) toast.error(`${err.message} Vos modifications ne sont pas enregistrées.`);
        throw err;
      }
      await syncTagsIfChanged(currentArticleId, data.tags);
    },
  });

  // Cmd+S
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        saveNow();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [saveNow]);

  const updateField = useCallback(<K extends keyof EditorFormState>(
    field: K, value: EditorFormState[K],
  ) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if ((errors as any)[field]) {
      setErrors(prev => { const n = { ...prev }; delete (n as any)[field]; return n; });
    }
  }, [errors]);

  /** Enregistre l'article et rend son identifiant ; un nouvel article est créé en brouillon (KD-80). */
  const save = useCallback(async (): Promise<{ id: string; backInReview: boolean }> => {
    let id = currentArticleId;
    let backInReview = false;
    if (id) {
      backInReview = (await patchArticle(id, form)).backInReview;
    } else {
      const { expectedStatus: _, ...body } = patchOf(form);
      id = (await apiClient.post<{ id: string }>('/articles', { ...body, title: form.title || 'Sans titre' })).id;
      setCurrentArticleId(id);
    }
    await syncTagsIfChanged(id, form.tags);
    return { id, backInReview };
  }, [currentArticleId, form, patchArticle, syncTagsIfChanged]);

  const handleSaveDraft = useCallback(async () => {
    setIsSavingDraft(true);
    try {
      const { id, backInReview } = await save();
      toast.success(backInReview ? KIND.article.backInReview : form.status === 'in_review' || form.status === 'validated' ? 'Article enregistré.' : 'Brouillon enregistré.');
      onSaved(id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Enregistrement du brouillon impossible. Réessayez dans un instant.');
    } finally {
      setIsSavingDraft(false);
    }
  }, [form.status, onSaved, save, toast]);

  // L'alerte « à compléter », « Annuler » et les refus du back sont ceux de la page de lecture (KD-74).
  const { publish, alertDialog } = usePublish({
    onPublished: article => {
      if (!isUnpublished(form.status)) toast.success('Article publié.');
      onSaved(article.id);
    },
  });
  const { send } = useSendToReview();

  const handlePublish = useCallback(async () => {
    const errs = validateForm(form);
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setIsPublishing(true);
    try {
      const { id } = await save();
      await publish({ id, title: form.title, status: form.status }, { summary: 'Publication' });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Publication impossible. Réessayez dans un instant.');
    } finally {
      setIsPublishing(false);
    }
  }, [form, publish, save, toast]);

  const handleSendToReview = useCallback(async () => {
    const errs = validateForm(form, 'review');
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }
    setIsSending(true);
    try {
      const { id } = await save();
      if (await send(id)) onSaved(id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Envoi en relecture impossible. Réessayez dans un instant.');
    } finally {
      setIsSending(false);
    }
  }, [form, onSaved, save, send, toast]);

  // Archiver retire l'article des publiés et de la recherche ; désarchiver le remet en brouillon.
  const handleArchive = async () => {
    if (!currentArticleId) return;
    setIsArchiving(true);
    try {
      const updated = await archiveApi.archive(currentArticleId);
      setForm(f => ({ ...f, status: updated.status }));
      setConfirmArchive(false);
      toast.success('Article archivé.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Archivage impossible. Réessayez dans un instant.');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleUnarchive = async () => {
    if (!currentArticleId) return;
    setIsArchiving(true);
    try {
      const updated = await archiveApi.unarchive(currentArticleId);
      setForm(f => ({ ...f, status: updated.status }));
      toast.success(`Article désarchivé : il est de nouveau « ${STATE_LABEL[updated.status]} ».`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Désarchivage impossible. Réessayez dans un instant.');
    } finally {
      setIsArchiving(false);
    }
  };

  const flatCats = flattenCategories(categories);

  return (
    <div className="article-editor">
      {alertDialog}
      {confirmArchive && (
        <ConfirmDialog
          title="Archiver cet article ?"
          description={`« ${form.title} » ne sera plus visible des conseillers${chatbotModule ? ' ni du chatbot' : ''}. Vous pourrez le désarchiver.`}
          confirmLabel="Archiver l'article"
          loading={isArchiving}
          onConfirm={handleArchive}
          onCancel={() => setConfirmArchive(false)}
        />
      )}
      <div className="article-editor__topbar">
        <button type="button" className="article-editor__back icon-label" onClick={onCancel}>
          <ArrowLeft size={16} />Annuler
        </button>
        <div className="article-editor__topbar-center">
          <SaveIndicator status={saveStatus} lastSavedAt={lastSavedAt} />
        </div>
        {isEdit && versions && (
          <Button variant="ghost" size="sm" onClick={versions.toggle}>
            Historique
          </Button>
        )}
        <div className="article-editor__topbar-actions">
          {isEdit && canArchive && form.status !== 'archived' && (
            <Button variant="ghost" size="sm" onClick={() => setConfirmArchive(true)}>
              Archiver
            </Button>
          )}
          {isEdit && canArchive && form.status === 'archived' && (
            <Button variant="ghost" size="sm" onClick={handleUnarchive} loading={isArchiving}>
              Désarchiver
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={handleSaveDraft} loading={isSavingDraft}>
            {form.status === 'in_review' || form.status === 'validated' ? 'Enregistrer' : 'Enregistrer le brouillon'}
          </Button>
          {form.status === 'draft' && !correction && (
            <Button variant="secondary" size="sm" onClick={handleSendToReview} loading={isSending} disabled={busy && !isSending}>
              Envoyer en relecture
            </Button>
          )}
          {!correction && (
            <Button variant="primary" size="sm" loading={isPublishing} disabled={busy && !isPublishing} onClick={handlePublish}>
              {form.status === 'published' ? 'Publier les modifications' : 'Publier l\'article'}
            </Button>
          )}
        </div>
      </div>

      <div className="article-editor__body">
        {isEdit && currentArticleId && (
          <ArticleQualityPanel articleId={currentArticleId} visible={canSeeQuality} />
        )}
        <div className="article-editor__meta">
          <div className="field">
            <label htmlFor="cat-select" className="field-label">
              Catégorie <span className="field-required" aria-hidden="true">*</span>
            </label>
            <select
              id="cat-select"
              className={`field-input ${errors.categoryId ? 'field-input--error' : ''}`}
              aria-invalid={!!errors.categoryId}
              aria-describedby={errors.categoryId ? 'cat-select-error' : undefined}
              value={form.categoryId}
              onChange={e => updateField('categoryId', e.target.value)}
            >
              <option value="">Sélectionner une catégorie…</option>
              {flatCats.map(cat => (
                <option key={cat.id} value={cat.id}>
                  {'  '.repeat(cat.depth)}{cat.name}
                </option>
              ))}
            </select>
            {errors.categoryId && <p id="cat-select-error" className="field-error">{errors.categoryId}</p>}
          </div>
          <div className="field">
            <label htmlFor="article-tags" className="field-label">Tags</label>
            <TagsInput
              id="article-tags"
              value={form.tags}
              onChange={tags => updateField('tags', tags)}
            />
            <p className="field-hint">10 tags au maximum. Appuyez sur Entrée ou tapez une virgule après chaque tag.</p>
          </div>
          {chatbotModule && <div className="field">
            <label htmlFor="visibility-select" className="field-label">Visibilité</label>
            <select
              id="visibility-select"
              className="field-input"
              value={form.visibility}
              onChange={e => updateField('visibility', e.target.value as 'internal' | 'public')}
            >
              <option value="internal">Interne — réservé aux conseillers</option>
              <option value="public">Public — utilisable par le chatbot de votre site</option>
            </select>
            <p className="field-hint">
              Le chatbot de votre site, s'il est activé, peut s'appuyer sur les articles publics.
            </p>
          </div>}
        </div>

        <input
          id={titleId}
          type="text"
          className={`article-editor__title-input ${errors.title ? 'article-editor__title-input--error' : ''}`}
          placeholder="Titre de l'article…"
          value={form.title}
          onChange={e => updateField('title', e.target.value)}
          aria-label="Titre de l'article"
        />
        {errors.title && <p className="field-error article-editor__title-error">{errors.title}</p>}

        <RichTextEditor
          value={form.content}
          onChange={v => updateField('content', v)}
          placeholder="Commencez à rédiger…"
          labelledBy={titleId}
          articleId={currentArticleId}
          onBeforeImageUpload={ensureArticleExists}
        />
        {errors.content && <p className="field-error">{errors.content}</p>}
      </div>
      {isEdit && versions?.open && (
  <VersionsPanel
    versions={versions.versions}
    loading={versions.loading}
    onClose={versions.toggle}
    onRestore={async (version) => {
      const content = await versions.restore(version);
      if (content) updateField('content', content.html ?? '');
    }}
  />
)}
    </div>
  );
}
