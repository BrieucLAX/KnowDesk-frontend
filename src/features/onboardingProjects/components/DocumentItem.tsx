import React, { useState } from 'react';
import { CalendarDays, RotateCcw, Trash2 } from 'lucide-react';
import { Alert } from '../../../shared/components/ui/Alert';
import { Button } from '../../../shared/components/ui/Button';
import { Select } from '../../../shared/components/ui/Select';
import { Badge } from '../../../shared/components/ui/StatusBadge';
import { attachedToLine, BASE_HINT_TEXT, dateLine, displayName, isPending, USAGE_LABEL } from '../lib/documents';
import type { DocumentPatch, DocumentTypeDef, DocumentTypeKey, DocumentUsage, OnboardingDocument } from '../types';

interface DocumentItemProps {
  document: OnboardingDocument;
  types:    readonly DocumentTypeDef[];
  /** Envoie la correction ; rejette en cas d'échec (le message est déjà affiché). */
  onUpdate: (patch: DocumentPatch) => Promise<void>;
  onRemove: () => void;
  /** Relance le classement d'un document en échec ; rejette en cas d'échec (le message est déjà affiché). */
  onReclassify?: () => Promise<void>;
  /**
   * KD-32 : « Changer de parcours » depuis le bandeau d'un document qui ressemble à une base
   * (parcours 2) ; absent : aucun bandeau (parcours 3 non proposé à l'organisation).
   */
  onChangeJourney?: () => void;
}

const removeTitle = (d: OnboardingDocument) => d.locked ? 'Utilisé par une analyse : il ne peut plus être retiré.' : undefined;

/** Bouton « Retirer » (corbeille ; confirmation par l'écran). */
export function RemoveButton({ document: d, onRemove }: Pick<DocumentItemProps, 'document' | 'onRemove'>) {
  return (
    <Button
      variant="ghost" size="sm" disabled={d.locked} title={removeTitle(d)}
      aria-label={`Retirer ${d.filename}`} onClick={onRemove}
    >
      <Trash2 size={16} aria-hidden="true" />Retirer
    </Button>
  );
}

/**
 * Un document lu (US 1.2, 1.3) : titre lisible et nom du fichier, « Pièce jointe de : … » (KD-1 lot 1), badge « À vérifier » et
 * « Confirmer le type », ligne de date et sélecteur sur place, menus Usage et Type de document.
 * Pendant son classement, seuls le nom et « Classement en cours… » s'affichent.
 */
export function DocumentItem({ document: d, types, onUpdate, onRemove, onReclassify, onChangeJourney }: DocumentItemProps) {
  const [editingDate, setEditingDate] = useState(false);
  const [draftDate,   setDraftDate]   = useState('');
  const [busy,        setBusy]        = useState(false);
  const name = displayName(d);
  const pending = isPending(d);

  const send = async (patch: DocumentPatch, after?: () => void) => {
    setBusy(true);
    try {
      await onUpdate(patch);
      after?.();
    } catch { /* l'écran a affiché l'erreur ; la valeur d'origine reste */ } finally {
      setBusy(false);
    }
  };

  const openDate = () => { setDraftDate(d.date ?? ''); setEditingDate(true); };
  const saveDate = () => {
    const value = draftDate || null;
    if (value === d.date) { setEditingDate(false); return; }
    void send({ date: value }, () => setEditingDate(false));
  };

  const line = dateLine(d);
  const attached = attachedToLine(d);

  return (
    <li className="obp-doc-item" id={`obp-doc-${d.id}`} aria-label={name} tabIndex={-1}>
      <div className="obp-doc-item__main">
        <span className="obp-doc-item__title">
          {name}
          {!pending && d.toVerify && (
            <>
              <Badge tone="warning">À vérifier</Badge>
              {d.documentType && (
                <button
                  type="button" className="obp-link-button" disabled={busy}
                  aria-label={`Confirmer le type de ${name}`}
                  onClick={() => void send({ documentType: d.documentType as DocumentTypeKey })}
                >
                  Confirmer le type
                </button>
              )}
            </>
          )}
        </span>
        {d.title?.trim() && <span className="obp-doc-item__file">{d.filename}</span>}
        {/* KD-1 lot 1 : une pièce jointe dit son e-mail, même retiré. */}
        {attached && <span className="obp-doc-item__file">{attached}</span>}
        {d.locked && <span className="obp-doc-item__file">Utilisé par une analyse</span>}

        {pending ? (
          <span className="obp-doc-item__pending">Classement en cours…</span>
        ) : editingDate ? (
          <span className="obp-doc-item__date-edit">
            <label className="obp-doc-item__date-label">
              Date du document
              <input
                type="date" className="obp-date-input" value={draftDate}
                onChange={e => setDraftDate(e.target.value)} disabled={busy}
              />
            </label>
            <Button variant="primary" size="sm" loading={busy} onClick={saveDate}>Enregistrer</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEditingDate(false)}>Annuler</Button>
          </span>
        ) : (
          <span className="obp-doc-item__date">
            <CalendarDays size={14} aria-hidden="true" className="obp-doc-item__date-icon" />
            {line.date
              ? <span className="obp-doc-item__date-value">{line.date}</span>
              : <span className="obp-doc-item__no-date">Aucune date trouvée</span>}
            {line.origin && <span className="obp-doc-item__date-origin">{` · ${line.origin}`}</span>}
            {line.date ? ' · ' : ' '}
            <button
              type="button" className="obp-link-button" onClick={openDate}
              aria-label={line.action === 'Modifier' ? `Modifier la date de ${name}` : `Ajouter une date à ${name} (facultatif)`}
            >
              {line.action}
            </button>
          </span>
        )}
      </div>

      <div className="obp-doc-item__controls">
        {!pending && (
          <>
            <label className="obp-doc-item__control">
              Usage
              <Select
                value={d.usage ?? ''} disabled={busy}
                onChange={e => void send({ usage: e.target.value as DocumentUsage })}
              >
                {!d.usage && <option value="" disabled>Choisir</option>}
                {(Object.keys(USAGE_LABEL) as DocumentUsage[]).map(u => <option key={u} value={u}>{USAGE_LABEL[u]}</option>)}
              </Select>
            </label>
            <label className="obp-doc-item__control">
              Type de document
              <Select
                value={d.documentType ?? ''} disabled={busy}
                onChange={e => void send({ documentType: e.target.value as DocumentTypeKey })}
              >
                {!d.documentType && <option value="" disabled>Choisir un type</option>}
                {types.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
              </Select>
            </label>
          </>
        )}
        {d.classificationStatus === 'echec' && onReclassify && (
          <Button
            variant="secondary" size="sm" loading={busy}
            aria-label={`Relancer le classement de ${name}`}
            onClick={() => { setBusy(true); onReclassify().catch(() => {}).finally(() => setBusy(false)); }}
          >
            <RotateCcw size={16} aria-hidden="true" />Relancer le classement
          </Button>
        )}
        <RemoveButton document={d} onRemove={onRemove} />
      </div>

      {/* KD-32 : un document qui ressemble à une base, au parcours 2 : orienté vers le parcours 3. */}
      {d.baseHint === 'propose' && onChangeJourney && (
        <Alert tone="info" role="note" className="obp-doc-item__base-hint">
          <p className="obp-doc-item__base-hint-text">{BASE_HINT_TEXT}</p>
          <span className="obp-doc-item__base-hint-actions">
            <Button variant="secondary" size="sm" disabled={busy} onClick={onChangeJourney}>Changer de parcours</Button>
            <Button variant="ghost" size="sm" loading={busy} aria-label={`Garder ce parcours pour ${name}`}
              onClick={e => {
                // Le bandeau disparaît avec ce bouton : le focus revient à la ligne du document.
                const row = e.currentTarget.closest('li');
                void send({ baseHint: 'ferme' }, () => row?.focus());
              }}>Garder ce parcours</Button>
          </span>
        </Alert>
      )}
    </li>
  );
}
