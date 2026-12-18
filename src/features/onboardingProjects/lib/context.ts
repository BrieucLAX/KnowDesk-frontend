/*
 * Fiche de cadrage du parcours cible (lot 2b « Contexte métier », US 2.1 et 2.2, maquette
 * Main.dc.html ; contrat commun du lot 2b, §2). La fiche est un brouillon enregistré au fil de
 * l'eau par le back : chaque écriture rend la fiche entière. Rien n'est calculé ici que le back
 * décide (statuts, origine, lancement) : seulement ce qui s'affiche.
 */

export type ContextSectionKey = 'entreprise' | 'offres' | 'publics' | 'documents' | 'changements';
export type ContextSectionStatus = 'a_valider' | 'valide' | 'facultatif';
/** null : KnowDesk n'a rien préparé (aucune mention). */
export type ContextOrigin = 'knowdesk' | 'utilisateur' | null;
export type PrefillStatus = 'en_attente' | 'en_cours' | 'termine' | 'echec' | 'sans_objet';
export type DocumentRule = 'plus_recent' | 'demander';

export interface ContextSource {
  documentId: string | null;
  filename:   string;
  page:       number | null;
  quote:      string;
}

interface SectionBase {
  status:         ContextSectionStatus;
  origin:         ContextOrigin;
  modifiedByUser: boolean;
}

export interface ContextOffer {
  id:             string;
  name:           string;
  range:          string | null;
  audienceIds:    string[];
  origin:         'knowdesk' | 'utilisateur';
  modifiedByUser: boolean;
  sources:        ContextSource[];
}

export interface ContextAudience {
  id:             string;
  name:           string;
  origin:         'knowdesk' | 'utilisateur';
  modifiedByUser: boolean;
  sources:        ContextSource[];
}

export interface ContextDocumentType {
  key:            string;
  name:           string;
  rank:           number;
  rule:           DocumentRule;
  documentsCount: number;
}

export interface ContextTextSection extends SectionBase { content: string; sources: ContextSource[] }

export interface ContextSheet {
  prefill:        { status: PrefillStatus };
  documentsCount: number;
  validatedCount: number;
  totalCount:     number;
  sections: {
    entreprise:  ContextTextSection;
    offres:      SectionBase & { items: ContextOffer[] };
    publics:     SectionBase & { items: ContextAudience[] };
    documents:   SectionBase & { types: ContextDocumentType[] };
    changements: ContextTextSection;
  };
  launch: { allowed: boolean; code: string | null; message: string | null; section: ContextSectionKey | null };
}

export interface OfferInput { name: string; range?: string | null; audienceIds?: string[] }

/** Ordre et libellés des rubriques (US 2.1). */
export const CONTEXT_SECTIONS: ReadonlyArray<{ key: ContextSectionKey; title: string; hint: string }> = [
  { key: 'entreprise',  title: 'Votre entreprise',             hint: 'Qui vous êtes, où vous intervenez' },
  { key: 'offres',      title: 'Vos offres',                   hint: 'Les offres, produits ou services que vous proposez' },
  { key: 'publics',     title: 'Vos publics',                  hint: 'Les publics auxquels vous vous adressez' },
  { key: 'documents',   title: 'Vos documents de référence',   hint: 'Le type de document qui fait foi quand deux documents ne disent pas la même chose' },
  { key: 'changements', title: 'Changements à venir',          hint: 'Une hausse de tarif, une nouvelle offre ou une offre qui s\'arrête prochainement' },
];

/** Aide imposée sous « Vos offres » (US 2.1), mot pour mot. */
export const OFFERS_HELP = 'Listez les offres, produits ou services que vos conseillers présentent aux clients. L\'analyse saura ainsi que deux informations différentes, un prix ou un délai par exemple, ne se contredisent pas quand elles portent sur deux offres, deux options ou deux publics différents.';

/** Les trois aides imposées de US 2.2, mot pour mot. */
export const RANKING_HELP_TOP    = 'Un type placé plus haut l\'emporte, même si son document est plus ancien.';
export const RANKING_HELP_BOTTOM = 'Un type en bas de la liste reste utile : son contenu est repris tant qu\'aucun document mieux classé ne dit le contraire.';
export const RANKING_HELP_UNDATED = 'Pour un document sans date, nous vous poserons la question à l\'étape Questions.';
/** KD-1 lot 2 : l'exception des e-mails internes, à la fin de l'aide de l'ordre, mot pour mot. */
/**
 * KD-1 (lot 2 et finitions) : l'exception des e-mails internes, telle que le pipeline l'applique : une
 * annonce claire l'emporte sur les types placés après « Communications internes », et sur ceux placés
 * avant s'il est plus récent ; sans annonce claire, l'e-mail ne remplace rien sans demander.
 */
export const RANKING_HELP_EMAIL = 'Exception pour les e-mails internes : un e-mail qui annonce clairement un changement l\'emporte sur les types placés après lui, et sur ceux placés avant lui s\'il est plus récent. Un e-mail qui n\'annonce pas clairement un changement ne remplace rien sans vous le demander.';

export const RULE_LABEL: Record<DocumentRule, string> = {
  plus_recent: 'Le plus récent fait foi',
  demander:    'Me demander à chaque fois',
};

export const STATUS_LABEL: Record<ContextSectionStatus, string> = {
  a_valider:  'À valider',
  valide:     'Validé',
  facultatif: 'Facultatif',
};

/** La note de la barre d'action (US 2.1, maquette). */
export const ANALYSIS_NOTE = 'L\'analyse prend jusqu\'à une heure. Nous vous prévenons par e-mail.';

/** Délai de relecture de la fiche pendant son pré-remplissage. */
export const PREFILL_POLL_MS = 3000;

export const isPrefilling = (sheet: Pick<ContextSheet, 'prefill'> | null) =>
  sheet !== null && (sheet.prefill.status === 'en_attente' || sheet.prefill.status === 'en_cours');

/**
 * La mention KnowDesk d'une rubrique (règle transverse 7) : null quand KnowDesk n'a rien préparé.
 * « Vos documents de référence » dit « Ordre proposé par KnowDesk ».
 */
export function sectionMention(key: ContextSectionKey, s: Pick<SectionBase, 'origin' | 'modifiedByUser'>): string | null {
  if (s.origin !== 'knowdesk') return null;
  const base = key === 'documents' ? 'Ordre proposé par KnowDesk' : 'Préparé par KnowDesk';
  return s.modifiedByUser ? `${base} · modifié par vous` : base;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Phrase d'introduction de l'étape (maquette) : le nombre de documents lus. */
export function contextLead(documentsCount: number): string {
  if (documentsCount === 0) return 'Décrivez votre contexte métier : il guide l\'analyse de vos documents.';
  return `Nous avons préparé un brouillon à partir de vos ${plural(documentsCount, 'document', 'documents')}. Vérifiez-le et complétez ce qui manque.`;
}

export function progressLabel(sheet: Pick<ContextSheet, 'validatedCount' | 'totalCount'>): string {
  return `${sheet.validatedCount} ${sheet.validatedCount > 1 ? 'rubriques' : 'rubrique'} sur ${sheet.totalCount} ${sheet.validatedCount > 1 ? 'validées' : 'validée'}`;
}

/** Sous-titre de « Vos offres » : repérées et ajoutées (maquette). */
export function offersSummary(offers: readonly ContextOffer[]): string {
  const found = offers.filter(o => o.origin === 'knowdesk').length;
  const added = offers.length - found;
  if (offers.length === 0) return 'Aucune offre pour l\'instant';
  const parts = [];
  if (found > 0) parts.push(`${plural(found, 'offre repérée', 'offres repérées')} dans vos documents`);
  if (added > 0) parts.push(found > 0 ? `${added} ${added > 1 ? 'ajoutées' : 'ajoutée'} par vous` : `${plural(added, 'offre ajoutée', 'offres ajoutées')} par vous`);
  return parts.join(', ');
}

/** « Particuliers, professionnels » : les noms des publics. */
export function audiencesSummary(audiences: readonly ContextAudience[]): string {
  if (audiences.length === 0) return 'Aucun public pour l\'instant';
  return audiences.map(a => a.name).join(', ');
}

/** L'étiquette d'une offre : nom · gamme · public(s). */
export function offerParts(offer: ContextOffer, audiences: readonly ContextAudience[]): string[] {
  const names = offer.audienceIds.map(id => audiences.find(a => a.id === id)?.name).filter((n): n is string => !!n);
  return [offer.range?.trim() || null, names.length ? names.join(', ') : null].filter((p): p is string => p !== null);
}

export function documentsCountLabel(n: number): string {
  return n === 0 ? 'Aucun document' : plural(n, 'document', 'documents');
}

/** La source d'un extrait, en clair : « Nom du fichier, page 2 ». */
export function sourceLabel(s: ContextSource): string {
  return s.page ? `${s.filename}, page ${s.page}` : s.filename;
}
