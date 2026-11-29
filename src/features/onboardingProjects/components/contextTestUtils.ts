import type { ContextSheet } from '../lib/context';

const src = (quote: string, page: number | null = 1) => ({ documentId: 'd1', filename: 'presentation.pdf', page, quote });

/** Une fiche pré-remplie par KnowDesk, telle que le back la rend (contrat du lot 2b, §2). */
export function sheet(extra: Partial<ContextSheet> = {}, sections: Partial<ContextSheet['sections']> = {}): ContextSheet {
  const base: ContextSheet['sections'] = {
    entreprise: {
      status: 'a_valider', origin: 'knowdesk', modifiedByUser: false,
      content: 'Fournisseur de services, présent dans toute la France.', sources: [src('Nous intervenons dans toute la France.', 2)],
    },
    offres: {
      status: 'a_valider', origin: 'knowdesk', modifiedByUser: false,
      items: [
        { id: 'o1', name: 'Offre Essentielle', range: 'Gamme A', audienceIds: ['a1'], origin: 'knowdesk', modifiedByUser: false, sources: [src('L\'offre Essentielle est réservée aux particuliers.')] },
        { id: 'o2', name: 'Offre Pro', range: null, audienceIds: ['a2'], origin: 'knowdesk', modifiedByUser: false, sources: [] },
      ],
    },
    publics: {
      status: 'a_valider', origin: 'knowdesk', modifiedByUser: false,
      items: [
        { id: 'a1', name: 'Particuliers', origin: 'knowdesk', modifiedByUser: false, sources: [] },
        { id: 'a2', name: 'Professionnels', origin: 'knowdesk', modifiedByUser: false, sources: [] },
      ],
    },
    documents: {
      status: 'a_valider', origin: 'knowdesk', modifiedByUser: false,
      types: [
        { key: 'conditions_contrats', name: 'Conditions générales et contrats', rank: 1, rule: 'plus_recent', documentsCount: 2 },
        { key: 'tarifs', name: 'Tarifs', rank: 2, rule: 'plus_recent', documentsCount: 1 },
        { key: 'supports_formation', name: 'Supports de formation', rank: 3, rule: 'plus_recent', documentsCount: 0 },
      ],
    },
    changements: { status: 'facultatif', origin: null, modifiedByUser: false, content: '', sources: [] },
  };
  const merged = { ...base, ...sections };
  const validatedCount = Object.values(merged).filter(s => s.status === 'valide').length;
  const first = (['entreprise', 'offres', 'publics', 'documents'] as const).find(k => merged[k].status !== 'valide') ?? null;
  return {
    prefill: { status: 'termine' }, documentsCount: 3, validatedCount, totalCount: 5, sections: merged,
    launch: first
      ? { allowed: false, code: 'CONTEXT_NOT_VALIDATED', message: 'Une rubrique est à valider.', section: first }
      : { allowed: true, code: null, message: null, section: null },
    ...extra,
  };
}

/** Toutes les rubriques obligatoires validées. */
export function validatedSheet(): ContextSheet {
  const s = sheet();
  return sheet({}, {
    entreprise: { ...s.sections.entreprise, status: 'valide' },
    offres:     { ...s.sections.offres, status: 'valide' },
    publics:    { ...s.sections.publics, status: 'valide' },
    documents:  { ...s.sections.documents, status: 'valide' },
  });
}
