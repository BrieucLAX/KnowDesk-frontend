/**
 * Plan de la base (lot 4 « Plan », US 4.1 à 4.5 ; contrat commun du lot 4, plan 0.3.0), côté front.
 *
 * Le back rend la planche entière (`GET …/plans/:planId/board`) et la rend de nouveau après chaque
 * écriture ; l'écran ne calcule rien de ce que le back décide (compteurs, synthèse par public,
 * origine, état de la recherche des sources, refus de la validation). Ici : le contrat lu et les
 * libellés en clair. Aucun public prédéfini : les publics sont ceux de la fiche (« Vos publics »).
 */

/** Le plan au format de cette étape (les plans 0.1.0 et 0.2.0 se lisent seulement, comme avant). */
export const BOARD_PLAN_SCHEMA = '0.3.0';

/** Intervalle de relecture tant que KnowDesk cherche des sources ou prépare des suggestions. */
export const BOARD_POLL_MS = 2000;

export type SourcesStatus = 'en_cours' | 'trouvees' | 'aucune' | 'echec';

export interface BoardPassage { excerpt: string; location: string }
export interface BoardDocument { documentId: string; documentPath: string; passages: BoardPassage[] }

export interface BoardArticle {
  id:             string;
  title:          string;
  /** Un public de la fiche ; null : tous les publics. */
  audience:       string | null;
  /** « Cet article répondra à ». */
  questions:      string[];
  covers:         string | null;
  origin:         'knowdesk' | 'utilisateur';
  originDetail:   string;
  modifiedByUser: boolean;
  /** Recherche des sources d'un article ajouté ; null pour un article de KnowDesk. */
  sourcesStatus:  SourcesStatus | null;
  passagesCount:  number;
  documentsCount: number;
  documents:      BoardDocument[];
  /** Réponses de l'étape 3 que porte cet article seul : la suppression prévient. */
  answersCount:   number;
  canSplit:       boolean;
  /** KD-20, plan d'une base importée : article ou FAQ, découpe, intertitres où séparer, texte vide, début du texte. */
  kind?:          'article' | 'faq';
  cutByKnowdesk?: boolean;
  headings?:      Array<{ index: number; title: string }>;
  empty?:         boolean;
  excerpt?:       string;
}

export interface BoardSuggestion {
  id:             string;
  title:          string;
  questions:      string[];
  audience:       string | null;
  passagesCount:  number;
  documentsCount: number;
  fromDiscarded:  boolean;
}

export interface BoardCategory {
  id:             string;
  name:           string;
  position:       number;
  origin:         'knowdesk' | 'utilisateur';
  /** Créée par l'utilisateur : badge « Nouvelle ». */
  isNew:          boolean;
  modifiedByUser: boolean;
  articleCount:   number;
  /** KD-20 (retours du 10/12) : les questions de FAQ de la catégorie, comptées à part. */
  faqCount?:      number;
  suggestions:    null | { status: 'en_cours' | 'pret' | 'echec'; items: BoardSuggestion[] };
  articles:       BoardArticle[];
}

export interface DiscardedPassage {
  id:           string;
  documentId:   string;
  documentPath: string;
  page:         number | null;
  location:     string;
  excerpt:      string;
}

export interface PlanBoard {
  planId:       string;
  generation:   number;
  /** KD-20 : le plan d'une base importée (« Plan repris de votre base · modifiable »). */
  imported?:    boolean;
  reviewStatus: 'propose' | 'valide';
  editable:     boolean;
  audiences:    string[];
  /** `total` : les articles ; `faqs` (base importée) : les questions de FAQ, à part. */
  summary:      { total: number; allAudiences: number; byAudience: Array<{ audience: string; count: number }>; faqs?: number };
  discarded:    { count: number; passages: DiscardedPassage[] };
  categories:   BoardCategory[];
  launch:       { allowed: boolean; message: string | null };
}

/** 409 du back : l'article porte des réponses de l'étape 3, la suppression demande confirmation. */
export const ARTICLE_HAS_ANSWERS = 'ARTICLE_HAS_ANSWERS';
export const TITLE_REQUIRED = 'Ajoutez un titre pour créer l\'article.';
export const ALL_AUDIENCES = 'Tous les publics';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export const articleCountLabel = (n: number) => plural(n, 'article', 'articles');

/** « 17 articles pour tous les publics · 11 pour Particuliers · 5 pour Professionnels » : un segment par public. */
export function summaryLabel(board: Pick<PlanBoard, 'summary'>): string {
  const head = `${articleCountLabel(board.summary.allAudiences)} pour tous les publics`;
  const faqs = board.summary.faqs ? [questionCountLabel(board.summary.faqs)] : [];
  return [head, ...board.summary.byAudience.map(s => `${s.count} pour ${s.audience}`), ...faqs].join(' · ');
}

export const questionCountLabel = (n: number) => plural(n, 'question', 'questions');

/** Le nombre d'une catégorie : ses articles, puis ses questions de FAQ s'il y en a (KD-20). */
export function categoryCountLabel(c: Pick<BoardCategory, 'articleCount' | 'faqCount'>): string {
  return c.faqCount ? `${articleCountLabel(c.articleCount)} · ${questionCountLabel(c.faqCount)}` : articleCountLabel(c.articleCount);
}

/** La seule ligne sur ce que KnowDesk a écarté (US 4.1). null : rien d'écarté. */
export function discardedLabel(count: number): string | null {
  if (count === 0) return null;
  return count > 1
    ? `${count} passages de vos documents ne sont repris dans aucun article`
    : '1 passage de vos documents n\'est repris dans aucun article';
}

/** L'en-tête de l'étape : « 33 articles répartis en 8 catégories. Renommez… ». */
export function boardLead(board: Pick<PlanBoard, 'summary' | 'categories' | 'imported'>): string {
  const n = board.categories.length;
  if (board.imported) {
    // KD-20 (retours du 10/12, point 4) : aucune rédaction dans le parcours 1.
    const counted = board.summary.faqs
      ? `${articleCountLabel(board.summary.total)} et ${questionCountLabel(board.summary.faqs)}`
      : articleCountLabel(board.summary.total);
    return `${counted} répartis en ${plural(n, 'catégorie', 'catégories')}, repris de votre base. `
      + 'Renommez, déplacez ou fusionnez-les si besoin, puis validez le plan pour passer à la vérification.';
  }
  return `${articleCountLabel(board.summary.total)} répartis en ${plural(n, 'catégorie', 'catégories')}. `
    + 'Renommez, déplacez, fusionnez ou ajoutez des articles jusqu\'à ce que le plan vous convienne, puis validez-le : '
    + 'nous rédigeons ensuite les articles.';
}

/** Le public affiché : le nom de la fiche, ou « Tous les publics ». */
export const audienceLabel = (audience: string | null) => audience ?? ALL_AUDIENCES;

export type SourcesTone = 'muted' | 'warning' | 'danger';

/**
 * La ligne des sources d'un article : nombre de documents pour un article de KnowDesk ; pour un
 * article ajouté, le résultat de la recherche (US 4.3).
 */
export function sourcesLine(a: Pick<BoardArticle, 'sourcesStatus' | 'passagesCount' | 'documentsCount' | 'origin'>): { text: string; tone: SourcesTone } {
  if (a.sourcesStatus === 'en_cours') return { text: 'Recherche des sources…', tone: 'muted' };
  if (a.sourcesStatus === 'aucune') {
    return { text: 'Aucune source trouvée · à rédiger par vous', tone: 'warning' };
  }
  if (a.sourcesStatus === 'echec') {
    return { text: 'La recherche des sources n\'a pas abouti · à rédiger par vous', tone: 'danger' };
  }
  if (a.sourcesStatus === 'trouvees') {
    return {
      text: `${plural(a.passagesCount, 'passage trouvé', 'passages trouvés')} dans ${plural(a.documentsCount, 'document', 'documents')}`,
      tone: 'muted',
    };
  }
  return { text: plural(a.documentsCount, 'document source', 'documents sources'), tone: 'muted' };
}

/** « 4 passages dans 2 documents » (une suggestion). */
export const suggestionMeta = (s: Pick<BoardSuggestion, 'passagesCount' | 'documentsCount'>) =>
  `${plural(s.passagesCount, 'passage', 'passages')} dans ${plural(s.documentsCount, 'document', 'documents')}`;

/** Vrai tant que KnowDesk cherche des sources ou prépare des suggestions : l'écran relit la planche. */
export const boardBusy = (board: PlanBoard | null) =>
  board !== null && board.categories.some(c =>
    c.suggestions?.status === 'en_cours' || c.articles.some(a => a.sourcesStatus === 'en_cours'));

// ── Passages écartés (retours du test du 29/11, point 5b) ────

/**
 * Le nom de fichier en titre, à défaut du titre du document : sans extension, « _ » et « - » en
 * espaces (comme `_stem` / `plain_title` du pipeline). « Grille_tarifaire-2026.xlsx » → « Grille tarifaire 2026 ».
 */
export function plainFileTitle(path: string): string {
  const name = path.split('/').pop() || path;
  const stem = name.replace(/\.[A-Za-z0-9]{1,5}$/, '') || name;
  return stem.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || name;
}

/**
 * Le titre lisible d'un document cité par la planche : la planche ne donne que son nom de fichier
 * (`documentPath`) ; le titre vient de la fiche du document (`GET …/documents`, `title`), retrouvée
 * par son nom de fichier, sinon le nom de fichier en clair.
 */
export function documentTitle(path: string, titles: ReadonlyMap<string, string>): string {
  return titles.get(path)?.trim() || plainFileTitle(path);
}

/** Les titres des documents du projet, par nom de fichier (seulement ceux qui en ont un). */
export function titlesByFilename(docs: ReadonlyArray<{ filename: string; title: string | null }>): Map<string, string> {
  return new Map(docs.filter(d => d.title?.trim()).map(d => [d.filename, d.title!.trim()]));
}

/**
 * Le texte d'un passage sans ses marques de titre markdown : « # » à « ###### » en tête de ligne,
 * soulignés « === » / « --- » d'un titre, gras « ** » / « __ ». Le texte lui-même n'est pas modifié.
 */
export function plainExcerpt(text: string): string {
  return text
    .split('\n')
    .filter(line => !/^\s*(=+|-{3,})\s*$/.test(line))
    .map(line => line.replace(/^(\s*)#{1,6}(\s+|$)/, '$1').replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1'))
    .join('\n')
    .trim();
}
