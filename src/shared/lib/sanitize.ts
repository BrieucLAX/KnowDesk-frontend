import DOMPurify, { type Config } from 'dompurify';

/**
 * Profil "rich content" pour le contenu d'un article (généré par l'éditeur Tiptap
 * côté contributeur). On autorise les balises de mise en forme courantes plus le
 * tag <mark> utilisé par les highlights de recherche. Tout le reste — y compris
 * scripts, iframes, attributs `on...` — est strippé.
 */
const RICH_CONFIG: Config = {
  // L'extension navigateur a la même liste, vérifiée contre une copie consignée de ce fichier
  // (KnowDesk-extension, `src/core/sanitize.js`) : changer les deux ensemble.
  ALLOWED_TAGS: [
    'a', 'b', 'i', 'u', 's', 'em', 'strong', 'mark', 'sup', 'sub',
    'p', 'br', 'span', 'div', 'hr',
    'h1', 'h2', 'h3', 'h4',
    'ul', 'ol', 'li',
    'blockquote', 'code', 'pre',
    'img',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  /**
   * `data-type` et `data-callout` permettent à TipTap d'identifier les nodes
   * customs (Callout, TaskList, etc.). `style` autorisé uniquement pour les
   * highlights de couleur (background-color sur span.highlight). DOMPurify
   * normalise et neutralise les expressions dangereuses (url(), expression()).
   */
  ALLOWED_ATTR: [
    'href', 'target', 'rel', 'src', 'alt', 'title', 'class',
    'data-type', 'data-callout', 'data-checked', 'data-language',
    'colspan', 'rowspan',
    'style',
  ],
  /**
   * Adresses admises : web, e-mail, téléphone, et un autre article de la base : `/articles/{id}`
   * (écrit à la publication d'un projet) ou `knowdesk://article/{id}` (écrit par l'éditeur). Aucune
   * autre adresse relative.
   */
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|knowdesk:\/\/article\/|\/articles\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:[?#]|$))/i,
  /**
   * DOMPurify applique `ALLOWED_URI_REGEXP` à tout attribut, même à un nombre : sans cette ligne,
   * `colspan` et `rowspan`, pourtant admis, disparaissaient et les colonnes se décalaient.
   */
  ADD_URI_SAFE_ATTR: ['colspan', 'rowspan'],
};

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const ARTICLE_LINK = new RegExp(`^(?:/articles/|knowdesk://article/)(${UUID})/?(?:[?#].*)?$`, 'i');

/** L'article visé par un lien de la base (relatif, de l'éditeur, ou l'adresse complète de l'app) ; null sinon. */
export function linkedArticleId(href: string | null | undefined, origin = window.location.origin): string | null {
  const link = (href ?? '').trim();
  const path = link.startsWith(`${origin}/`) ? link.slice(origin.length) : link;
  return ARTICLE_LINK.exec(path)?.[1].toLowerCase() ?? null;
}

const HIGHLIGHT_CONFIG: Config = {
  ALLOWED_TAGS: ['mark'],
  ALLOWED_ATTR: [],
};

/**
 * Sanitize un contenu d'article HTML (inputs contributeur). Un lien de l'éditeur vers un article
 * (`knowdesk://article/{id}`) sort en `/articles/{id}` : le navigateur sait l'ouvrir partout.
 */
export function sanitizeArticleHtml(html: string): string {
  const clean = DOMPurify.sanitize(html, RICH_CONFIG) as unknown as string;
  return clean.replace(new RegExp(`href="knowdesk://article/(${UUID})`, 'gi'), 'href="/articles/$1');
}

/**
 * Sanitize un fragment qui ne devrait contenir que des balises <mark> de
 * highlight (titles + excerpts du backend search). Garde la défense en
 * profondeur même si le backend est fiable.
 */
export function sanitizeHighlight(html: string): string {
  return DOMPurify.sanitize(html, HIGHLIGHT_CONFIG) as unknown as string;
}
