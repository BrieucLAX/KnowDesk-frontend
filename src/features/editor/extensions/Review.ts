import { Mark, Node, mergeAttributes, type Extensions } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { Link } from '@tiptap/extension-link';
import { Image } from '@tiptap/extension-image';
import { Callout } from './Callout';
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

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    advisorsPart: {
      /**
       * Lot 5b (reliquat du 5a) : bouton « Réservé aux conseillers » de la barre de relecture. Hors de
       * l'encadré : met les blocs sélectionnés dedans ; dans l'encadré : les en sort. Le refus
       * ADVISORS_PART_MISSING du back reste ainsi toujours résoluble dans l'éditeur.
       */
      toggleAdvisorsPart: () => ReturnType;
    };
  }
}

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

  addCommands() {
    return {
      // Sortir : l'encadré est remplacé par son contenu (`lift` ne traverse pas un nœud `isolating`).
      toggleAdvisorsPart: () => ({ state, tr, dispatch, commands }) => {
        const { $from } = state.selection;
        for (let depth = $from.depth; depth > 0; depth--) {
          const node = $from.node(depth);
          if (node.type.name !== this.name) continue;
          if (dispatch) {
            const pos = $from.before(depth);
            tr.replaceWith(pos, pos + node.nodeSize, node.content);
          }
          return true;
        }
        return commands.wrapIn(this.name);
      },
    };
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
 * La barre propose gras, italique, liste, lien (décision du porteur) et, depuis le lot 5b,
 * « Réservé aux conseillers » (insère ou retire l'encadré).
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
    // KD-20 : les images d'une base importée restent dans le texte quand on le modifie ; aucun
    // bouton pour en ajouter (le back ne garde que celles déjà dans l'article).
    Image.configure({ inline: false, HTMLAttributes: { class: null } }),
    // KD-20 : l'encadré d'une base importée (encadré Notion) reste un encadré quand on modifie le
    // texte ; aucun bouton pour en ajouter (le back ne le garde que pour une base importée).
    Callout,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    AdvisorsPart,
    ReviewPhrase,
    Placeholder.configure({ placeholder: placeholder ?? '' }),
  ];
}
