import { useEffect, useRef, useState } from 'react';
import { Paperclip, X } from 'lucide-react';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { Modal } from '../../../shared/components/ui/Modal';
import { Select } from '../../../shared/components/ui/Select';
import { ApiError } from '../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../shared/lib/apiErrors';
import { requestsApi } from '../api/requestsApi';
import {
  ARTICLE_HELP, ATTACHMENT_ACCEPT, DESCRIPTION_MAX, FIELD_OF_CODE, FILE_HELP, fileAccepted, fileSize, FORM_ERRORS, NEW_REQUEST_TYPES,
  ORIGIN_LABEL, TYPE_LABEL, assigneeLabel,
} from '../lib/texts';
import type { ArticleOption, Assignee, CreateForm, RequestItem, RequestType } from '../types';

type Field = 'type' | 'article' | 'description' | 'file' | 'assignee' | 'origin';
const UNASSIGNED = '';
const SELF = 'self';

interface NewRequestDialogProps {
  meId:      string | undefined;
  onClose:   () => void;
  onCreated: (item: RequestItem) => void;
}

/**
 * KD-62 : « Nouvelle demande » (maquette 5b), dans une fenêtre au-dessus de la file : l'onglet et les
 * filtres restent. Les contrôles sont faits ici puis par le back (type réel du fichier compris) ; un
 * refus s'affiche sous le champ concerné et rien n'est créé.
 */
export function NewRequestDialog({ meId, onClose, onCreated }: NewRequestDialogProps) {
  const [form, setForm] = useState<CreateForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [type, setType] = useState<RequestType | ''>('');
  const [article, setArticle] = useState<ArticleOption | null>(null);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<ArticleOption[] | null>(null);
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [assignee, setAssignee] = useState(UNASSIGNED);
  const [assignees, setAssignees] = useState<Assignee[] | null>(null);
  const [origin, setOrigin] = useState<'qualite' | 'formation' | ''>('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    requestsApi.createForm().then(f => {
      setForm(f);
      if (f.canAssign) requestsApi.assignees().then(setAssignees, () => setAssignees([]));
    }, err => setFormError(getErrorMessage(err)));
  }, []);

  // « Article concerné » : recherche par titre, après une courte pause de frappe.
  useEffect(() => {
    if (article || query.trim().length < 2) { setOptions(null); return; }
    let live = true;
    const t = window.setTimeout(() => {
      requestsApi.articleOptions(query.trim()).then(list => { if (live) setOptions(list); }, () => { if (live) setOptions([]); });
    }, 250);
    return () => { live = false; window.clearTimeout(t); };
  }, [query, article]);

  const clear = (field: Field) => setErrors(e => ({ ...e, [field]: undefined }));
  const needsOrigin = form !== null && form.origin === null;

  const pickFile = (f: File | null) => {
    if (!f) return;
    if (!fileAccepted(f)) {
      setErrors(e => ({ ...e, file: FORM_ERRORS.file }));
      setFile(null);
    } else {
      clear('file');
      setFile(f);
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const save = async () => {
    if (saving || !form) return;
    const gaps: Partial<Record<Field, string>> = {
      ...(!type && { type: FORM_ERRORS.type }),
      ...(!description.trim() && { description: FORM_ERRORS.description }),
      ...(needsOrigin && !origin && { origin: FORM_ERRORS.origin }),
      ...(errors.file && { file: errors.file }),
    };
    setErrors(gaps);
    if (Object.keys(gaps).length) return;
    const data = new FormData();
    data.append('type', type);
    data.append('description', description.trim());
    if (article) data.append('articleId', article.id);
    if (form.canAssign && assignee) data.append('assigneeId', assignee === SELF ? meId ?? '' : assignee);
    if (needsOrigin) data.append('origin', origin);
    if (file) data.append('attachment', file, file.name);
    setError(null);
    setSaving(true);
    try {
      onCreated(await requestsApi.create(data));
    } catch (err) {
      const field = err instanceof ApiError && err.code ? FIELD_OF_CODE[err.code] : undefined;
      if (field) setErrors({ [field]: getErrorMessage(err) });
      else setError(getErrorMessage(err));
      setSaving(false);
    }
  };

  const describedBy = (field: Field, help?: string) => (errors[field] ? `new-request-${field}-error` : help);
  const fieldError = (field: Field) => errors[field] && (
    <p id={`new-request-${field}-error`} className="field-error" role="alert">{errors[field]}</p>
  );

  return (
    <Modal
      title="Nouvelle demande" size="lg" onClose={onClose} closeOnBackdrop={false}
      asForm onSubmit={() => { void save(); }}
      footer={(
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Annuler</Button>
          <Button type="submit" variant="primary" loading={saving} disabled={!form}>Créer la demande</Button>
        </>
      )}
    >
      <div className="new-request">
        {formError && <Alert tone="danger"><p>{formError}</p></Alert>}

        <div className="field">
          <label htmlFor="new-request-type" className="field-label">Type · obligatoire</label>
          <Select
            id="new-request-type" size="lg" block value={type} aria-invalid={!!errors.type} aria-describedby={describedBy('type')}
            onChange={e => { setType(e.target.value as RequestType | ''); clear('type'); }}
          >
            <option value="">Choisir un type</option>
            {NEW_REQUEST_TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </Select>
          {fieldError('type')}
        </div>

        <div className="field">
          <label htmlFor="new-request-article" className="field-label">Article concerné · facultatif</label>
          {article ? (
            <div className="new-request__chosen">
              <span>
                <span className="new-request__chosen-title">{article.title}</span>
                {article.category && <span className="new-request__chosen-meta">{article.category}</span>}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setArticle(null); setQuery(''); clear('article'); }} aria-label={`Retirer l'article ${article.title}`}>
                <X size={16} aria-hidden="true" />Retirer
              </Button>
            </div>
          ) : (
            <>
              <input
                id="new-request-article" className="field-input" type="search" autoComplete="off" placeholder="Rechercher par titre"
                role="combobox" aria-expanded={options !== null} aria-controls="new-request-article-options" aria-autocomplete="list"
                aria-describedby={describedBy('article', 'new-request-article-help')}
                value={query} onChange={e => { setQuery(e.target.value); clear('article'); }}
              />
              {options !== null && (
                <ul id="new-request-article-options" className="new-request__options" role="listbox" aria-label="Articles publiés">
                  {options.length === 0 && <li className="new-request__options-empty" role="presentation">Aucun article publié ne correspond.</li>}
                  {options.map(o => (
                    <li key={o.id} role="option" aria-selected={false}>
                      <button type="button" className="new-request__option" onClick={() => { setArticle(o); setOptions(null); }}>
                        <span className="new-request__chosen-title">{o.title}</span>
                        {o.category && <span className="new-request__chosen-meta">{o.category}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {errors.article ? fieldError('article') : <p id="new-request-article-help" className="field-helper">{ARTICLE_HELP}</p>}
        </div>

        <div className="field">
          <label htmlFor="new-request-description" className="field-label">Description · obligatoire</label>
          <textarea
            id="new-request-description" className={`field-input${errors.description ? ' field-input--error' : ''}`} rows={5} maxLength={DESCRIPTION_MAX}
            aria-invalid={!!errors.description} aria-describedby={describedBy('description', 'new-request-description-help')}
            value={description} onChange={e => { setDescription(e.target.value); clear('description'); }}
          />
          {errors.description ? fieldError('description') : (
            <p id="new-request-description-help" className="field-helper">
              {description.length.toLocaleString('fr-FR')} / {DESCRIPTION_MAX.toLocaleString('fr-FR')} caractères. Les adresses e-mail et les numéros de téléphone sont masqués.
            </p>
          )}
        </div>

        <div className="field">
          <span className="field-label" id="new-request-file-label">Pièce jointe · facultative</span>
          {file ? (
            <div className="new-request__chosen">
              <span className="icon-label"><Paperclip size={16} aria-hidden="true" />{file.name} · {fileSize(file.size)}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)} aria-label={`Retirer le fichier ${file.name}`}>
                <X size={16} aria-hidden="true" />Retirer
              </Button>
            </div>
          ) : (
            <div>
              <input
                ref={fileInput} id="new-request-file" type="file" accept={ATTACHMENT_ACCEPT} className="new-request__file-input"
                aria-labelledby="new-request-file-label" aria-describedby={describedBy('file', 'new-request-file-help')}
                onChange={e => pickFile(e.target.files?.[0] ?? null)}
              />
              <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                <Paperclip size={16} aria-hidden="true" />Joindre un fichier
              </Button>
            </div>
          )}
          {errors.file ? fieldError('file') : <p id="new-request-file-help" className="field-helper">{FILE_HELP}</p>}
        </div>

        {form?.canAssign && (
          <div className="field">
            <label htmlFor="new-request-assignee" className="field-label">Attribuer à · facultatif</label>
            <Select
              id="new-request-assignee" size="lg" block value={assignee} aria-invalid={!!errors.assignee} aria-describedby={describedBy('assignee')}
              onChange={e => { setAssignee(e.target.value); clear('assignee'); }}
            >
              <option value={UNASSIGNED}>Laisser non attribuée</option>
              <option value={SELF}>Moi-même</option>
              {(assignees ?? []).filter(a => a.id !== meId).map(a => <option key={a.id} value={a.id}>{assigneeLabel(a)}</option>)}
            </Select>
            {fieldError('assignee')}
          </div>
        )}

        {form && (needsOrigin ? (
          <fieldset className="new-request__origins" aria-describedby={describedBy('origin')}>
            <legend className="field-label">Origine · obligatoire</legend>
            {(['qualite', 'formation'] as const).map(o => (
              <label key={o} className="new-request__origin">
                <input type="radio" name="new-request-origin" value={o} checked={origin === o} onChange={() => { setOrigin(o); clear('origin'); }} />
                {ORIGIN_LABEL[o]}
              </label>
            ))}
            {fieldError('origin')}
          </fieldset>
        ) : (
          <p className="new-request__origin-fixed">Origine : <strong>{ORIGIN_LABEL[form.origin!]}</strong> (votre équipe)</p>
        ))}

        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
