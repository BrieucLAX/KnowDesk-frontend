import { Mark, Node, mergeAttributes, type Extensions } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { Link } from '@tiptap/extension-link';
import { Placeholder } from '@tiptap/extension-placeholder';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';

/*
 * Relecture des articles (lot 5a, US 5.3 et 5.4). Le texte d'un article porte deux éléments que
 * l'éditeur doit garder tels quels à l'enregistrement : la partie réservée aux conseillers
 * (`<div data-type="conseillers">…</div>`, un encadré comme `Callout`) et les phrases encore à
 * vérifier (`<mark data-phrase-id="…">…</mark>`). Sans ces extensions, ProseMirror déroulerait
 * l'encadré (son texte passerait côté clients) et perdrait les marques (les phrases passeraient
 * « corrigées »). `Review.test.ts` échoue si un aller-retour les perd.
 */

/** La partie réservée aux conseillers : un bloc qui contient d'autres blocs, sérialisé à l'identique. */
export const AdvisorsPart = Node.create({
  name: 'advisorsPart',
  group: 'block',
  content: 'block+',
  defining: true,
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="conseillers"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'conseillers' }), 0];
  },
});

/** Une phrase à vérifier : la marque et son identifiant, sans autre attribut. */
export const ReviewPhrase = Mark.create({
  name: 'reviewPhrase',
  inclusive: false,
  excludes: '',
  // Avant `Highlight`, qui lit aussi `<mark>` dans l'éditeur complet.
  priority: 1100,

  addAttributes() {
    return {
      phraseId: {
        default: null,
        parseHTML: el => el.getAttribute('data-phrase-id'),
        renderHTML: attrs => (attrs.phraseId ? { 'data-phrase-id': attrs.phraseId as string } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'mark[data-phrase-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', HTMLAttributes, 0];
  },
});

/**
 * Les extensions de l'éditeur de la relecture : ce que le back garde (paragraphes, gras, italique,
 * listes, liens, intertitres, tableaux simples), l'encadré conseillers et les phrases à vérifier.
 * La barre ne propose que gras, italique, liste et lien (décision du porteur).
 */
export function reviewEditorExtensions(placeholder?: string): Extensions {
  return [
    StarterKit.configure({
      codeBlock: false,
      link:      false,
      heading:   { levels: [2, 3] },
      // Pas de paragraphe vide ajouté après l'encadré : le texte rendu reste celui d'origine.
      trailingNode: false,
    }),
    Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null, class: null } }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    AdvisorsPart,
    ReviewPhrase,
    Placeholder.configure({ placeholder: placeholder ?? '' }),
  ];
}
