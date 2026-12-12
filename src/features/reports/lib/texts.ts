import type { ArticleProblem, ReportStatus, ReportType } from '../types';

/**
 * Textes et limites du formulaire, les mêmes que dans l'extension (`src/core/reportForm.js` de
 * KnowDesk-extension) : changer les deux ensemble.
 */
export const PROBLEMS: ReadonlyArray<{ id: ArticleProblem; label: string }> = [
  { id: 'info_fausse',    label: 'Une info est fausse' },
  { id: 'info_manquante', label: 'Il manque une info' },
  { id: 'difficile',      label: 'C\'est difficile à comprendre' },
];

export const COMMENT_MAX = 1000;
export const MESSAGE_MAX = 500;

export const REPORT_TEXT = {
  noType:   'Choisissez le type de problème.',
  notSent:  'Le signalement n\'est pas parti. Réessayez.',
  gone:     'Cet article n\'est plus disponible.',
  named:    'Votre nom est joint au signalement',
  sent:     'Signalement envoyé',
} as const;

export const TYPE_LABEL: Record<ReportType, string> = {
  info_fausse:       'Une info est fausse',
  info_manquante:    'Il manque une info',
  difficile:         'C\'est difficile à comprendre',
  reponse_manquante: 'Réponse manquante',
};

export const STATUS_LABEL: Record<ReportStatus, string> = {
  envoye: 'Envoyé', pris_en_charge: 'Pris en charge', traite: 'Traité', cloture: 'Clôturé',
};

export const isOpen = (status: ReportStatus) => status === 'envoye' || status === 'pris_en_charge';

/** « Appliquer aussi aux N autres signalements ouverts sur cet article ». */
export const othersLabel = (n: number) => (n === 1
  ? 'Appliquer aussi à l\'autre signalement ouvert sur cet article'
  : `Appliquer aussi aux ${n} autres signalements ouverts sur cet article`);
