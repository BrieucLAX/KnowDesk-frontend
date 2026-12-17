import React, { useEffect, useState } from 'react';
import { Skeleton }      from '../../../shared/components/ui/Skeleton';
import { faqsApi }       from '../api/faqsApi';
import { ApiError }      from '../../../shared/lib/apiClient';
import { useToast }      from '../../../shared/lib/useToast';
import { formatRelative } from '../../../shared/lib/formatDate';
import type { FaqHistory, FaqHistoryActor, FaqStateEntry } from '../types';
import { changedLabel } from '../../articles/lib/states';
import { BadgeCheck, Check, Pencil, Plus, Send, Trash2, Undo2 } from 'lucide-react';

interface FaqHistoryPanelProps {
  faqId: string;
  /** Relu quand la FAQ change d'état ou de texte. */
  version: string;
}

function actorLabel(actor: FaqHistoryActor | null, fallback: string): string {
  if (!actor) return fallback;
  if (actor.firstName && actor.lastName) return `${actor.firstName} ${actor.lastName}`;
  if (actor.firstName) return actor.firstName;
  if (actor.email) return actor.email;
  return fallback;
}

function actionLabel(action: 'faq.updated' | 'faq.deleted'): { icon: React.ReactNode; text: string } {
  switch (action) {
    case 'faq.updated': return { icon: <Pencil size={16} />, text: 'a modifié la FAQ' };
    case 'faq.deleted': return { icon: <Trash2 size={16} />, text: 'a supprimé la FAQ' };
  }
}

interface Line { key: string; at: string; icon: React.ReactNode; who: string | null; text: string }

/** Un changement d'état, dit comme pour un article : « Sophie Martin a publié la FAQ sans validation ». */
export function stateLine(e: FaqStateEntry): { icon: React.ReactNode; text: string } {
  switch (e.type) {
    case 'created':        return { icon: <Plus size={16} />,   text: 'a créé la FAQ' };
    case 'sent_to_review': return { icon: <Send size={16} />,   text: 'a envoyé la FAQ en relecture' };
    case 'validated':      return { icon: <BadgeCheck size={16} />, text: 'a validé la FAQ' };
    case 'returned_to_review': {
      const what = changedLabel(e.changed);
      return {
        icon: <Undo2 size={16} />,
        text: e.reason === 'modification' ? `a remis la FAQ en relecture en la modifiant après sa validation${what ? ` (${what})` : ''}` : 'a remis la FAQ en relecture',
      };
    }
    case 'published':      return { icon: <Check size={16} />,  text: e.withoutValidation ? 'a publié la FAQ sans validation' : 'a publié la FAQ' };
    case 'unpublished':    return { icon: <Undo2 size={16} />,  text: e.reason === 'annulation' ? 'a annulé la publication' : 'a repassé la FAQ en brouillon' };
    case 'deleted':        return { icon: <Trash2 size={16} />, text: 'a supprimé la FAQ' };
    case 'verified':       return { icon: <Check size={16} />,  text: 'a vérifié la FAQ, pendant l\'onboarding' };
  }
}

/** États et modifications, du plus récent au plus ancien ; la création d'une FAQ d'avant le journal est en bas. */
export function historyLines(h: FaqHistory): Line[] {
  const states = h.states ?? [];
  // Une suppression est dans les deux journaux : l'état la dit.
  const edits = h.entries.filter(e => e.action === 'faq.updated' || !states.some(s => s.type === 'deleted'));
  const lines: Line[] = [
    ...states.map(s => ({ key: s.id, at: s.at, who: s.by.charAt(0).toUpperCase() + s.by.slice(1), ...stateLine(s) })),
    ...edits.map(e => ({ key: e.id, at: e.createdAt, who: actorLabel(e.actor, 'Quelqu\'un'), ...actionLabel(e.action) })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (!states.some(s => s.type === 'created')) {
    lines.push({ key: 'creation', at: h.creation.createdAt, icon: <Plus size={16} />, who: null, text: 'FAQ créée' });
  }
  return lines;
}

/**
 * Historique d'une FAQ : ses états (qui, quoi, quand ; KD-73) et ses modifications. Pliable (details/summary natifs).
 * Visible uniquement en mode édition (faqId présent).
 *
 * Limites assumées :
 * - Une FAQ créée avant le journal des états n'a pas d'auteur de création : on
 *   la synthétise depuis la date de création de la FAQ.
 * - On ne stocke pas le diff des modifications — juste « Marie a modifié
 *   la FAQ il y a 3 jours ». Pour le diff, il faudrait un système de
 *   versioning à la articles.
 */
export function FaqHistoryPanel({ faqId, version }: FaqHistoryPanelProps) {
  const [history, setHistory] = useState<FaqHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [opened,  setOpened]  = useState(false);
  const toast = useToast();

  useEffect(() => { setHistory(null); }, [version]);

  // Lazy-load : on charge seulement quand le panneau est ouvert pour la 1re fois
  useEffect(() => {
    if (!opened || history) return;
    let alive = true;
    setLoading(true);
    faqsApi.getHistory(faqId)
      .then(data => { if (alive) setHistory(data); })
      .catch(err => {
        if (alive) toast.error(err instanceof ApiError ? err.message : 'Impossible de charger l\'historique. Réessayez dans un instant.');
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  // `loading` n'est pas une dépendance : le changer ici annulerait la lecture qu'on vient de lancer.
  }, [opened, faqId, history, toast]);

  return (
    <details className="faq-history" onToggle={(e) => setOpened((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="faq-history__summary">
        Historique
      </summary>

      <div className="faq-history__body">
        {loading && (
          <div className="faq-history__loading">
            <Skeleton className="sk-p" />
            <Skeleton className="sk-p" />
          </div>
        )}

        {history && (
          <ul className="faq-history__list" role="list">
            {historyLines(history).map(l => (
              <li key={l.key} className={`faq-history__entry ${l.who === null ? 'faq-history__entry--creation' : ''}`}>
                <span className="faq-history__icon" aria-hidden="true">{l.icon}</span>
                <span className="faq-history__text">
                  {l.who !== null && <><strong>{l.who}</strong>{' '}</>}{l.text} — <time dateTime={l.at}>{formatRelative(l.at)}</time>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
