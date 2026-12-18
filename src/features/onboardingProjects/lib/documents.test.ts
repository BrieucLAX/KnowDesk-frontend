import { describe, it, expect } from 'vitest';
import {
  actionNote, attachedToLine, attentionSentence, dateLine, DEFAULT_DOCUMENT_TYPES, documentsView, formatDocumentDate,
  skippedAttachments, sortedTypes, summaryParts,
} from './documents';
import type { ImportSummary } from '../types';
import { makeDocument } from '../components/documentsTestUtils';

describe('types de document (contrat lot 2a, section 1)', () => {
  it('KD-1 lot 1 : les 8 clés et libellés, « Communications internes » au rang 5, règle « plus récent »', () => {
    expect(DEFAULT_DOCUMENT_TYPES.map(t => [t.key, t.name, t.rank])).toEqual([
      ['conditions_contrats', 'Conditions générales et contrats', 1],
      ['tarifs', 'Tarifs', 2],
      ['descriptions_offres', 'Descriptions d\'offres', 3],
      ['procedures_internes', 'Procédures internes', 4],
      ['communications_internes', 'Communications internes', 5],
      ['supports_formation', 'Supports de formation', 6],
      ['communications_clients', 'Communications aux clients', 7],
      ['base_faq', 'Base ou FAQ existante', 8],
    ]);
    expect(DEFAULT_DOCUMENT_TYPES.every(t => t.internalRule === 'plus_recent')).toBe(true);
  });

  it('trie la liste reçue par rang ; vide ou inconnue → liste figée', () => {
    const reversed = [...DEFAULT_DOCUMENT_TYPES].reverse();
    expect(sortedTypes(reversed).map(t => t.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(sortedTypes([])).toEqual(DEFAULT_DOCUMENT_TYPES);
    expect(sortedTypes(null)).toEqual(DEFAULT_DOCUMENT_TYPES);
  });
});

describe('dates (US 1.3, contrat section 6)', () => {
  it('« 1er » pour le premier du mois, mois abrégés', () => {
    expect(formatDocumentDate('2026-09-01')).toBe('1er sept. 2026');
    expect(formatDocumentDate('2026-01-15')).toBe('15 janv. 2026');
    expect(formatDocumentDate('2025-08-01')).toBe('1er août 2025');
    expect(formatDocumentDate('n\'importe quoi')).toBe('n\'importe quoi');
  });

  it('origine : titre, corps et page, utilisateur sans origine, aucune', () => {
    expect(dateLine({ date: '2026-09-01', dateOrigin: 'titre', datePage: null }))
      .toEqual({ date: '1er sept. 2026', origin: 'trouvée dans le titre', action: 'Modifier' });
    expect(dateLine({ date: '2026-09-01', dateOrigin: 'corps', datePage: 1 }).origin).toBe('trouvée dans le document, page 1');
    expect(dateLine({ date: '2026-09-01', dateOrigin: 'utilisateur', datePage: null }).origin).toBeNull();
    expect(dateLine({ date: null, dateOrigin: 'aucune', datePage: null }))
      .toEqual({ date: null, origin: null, action: 'Ajouter une date (facultatif)' });
    expect(dateLine({ date: null, dateOrigin: 'utilisateur', datePage: null }).date).toBeNull();
  });

  it('KD-1 lot 1 : date d\'envoi d\'un e-mail → « 3 mars 2027 · date d\'envoi de l\'e-mail », modifiable', () => {
    expect(dateLine({ date: '2027-03-03', dateOrigin: 'envoi', datePage: null }))
      .toEqual({ date: '3 mars 2027', origin: 'date d\'envoi de l\'e-mail', action: 'Modifier' });
  });
});

describe('pièces jointes (KD-1 lot 1)', () => {
  it('« Pièce jointe de : <objet> » ; la mention reste quand l\'e-mail est retiré ; rien pour un autre document', () => {
    expect(attachedToLine({ attachedTo: { documentId: 'e1', subject: 'Nouvelle grille tarifaire 2027' } }))
      .toBe('Pièce jointe de : Nouvelle grille tarifaire 2027');
    expect(attachedToLine({ attachedTo: { documentId: null, subject: 'E-mail sans objet' } })).toBe('Pièce jointe de : E-mail sans objet');
    expect(attachedToLine({ attachedTo: null })).toBeNull();
    expect(attachedToLine({})).toBeNull();
  });
});

describe('vue de la liste', () => {
  const docs = [
    makeDocument({ id: 'p', filename: 'p.pdf', classificationStatus: 'en_attente', documentType: null }),
    makeDocument({ id: 'e', filename: 'e.pdf', classificationStatus: 'echec', documentType: null, toVerify: true }),
    makeDocument({ id: 'f', filename: 'f.pdf', documentType: 'supports_formation', date: '2026-01-01', dateOrigin: 'titre' }),
    makeDocument({ id: 'c', filename: 'c.pdf', documentType: 'conditions_contrats', toVerify: true }),
    makeDocument({ id: 'u', filename: 'u.pdf', state: 'illisible', documentType: null }),
  ];

  it('en cours, sans type, groupes au rang, illisibles à part ; compteurs', () => {
    const v = documentsView(docs, DEFAULT_DOCUMENT_TYPES);
    expect(v.pending.map(d => d.id)).toEqual(['p']);
    expect(v.untyped.map(d => d.id)).toEqual(['e']);
    expect(v.groups.map(g => g.key)).toEqual(['conditions_contrats', 'supports_formation']);
    expect(v.unreadable.map(d => d.id)).toEqual(['u']);
    expect(v.readable).toHaveLength(4);
    expect(v.toVerify).toBe(2);
    expect(v.withoutDate).toBe(2);
    expect(actionNote(v)).toBe('Classement en cours · 3 sur 4');
    expect(actionNote(documentsView(docs.slice(1), DEFAULT_DOCUMENT_TYPES))).toBe('3 documents classés · 2 à vérifier');
    expect(actionNote(documentsView([], DEFAULT_DOCUMENT_TYPES))).toBeNull();
  });
});

describe('phrases', () => {
  it('encadré de la maquette', () => {
    expect(attentionSentence(1, 1)).toBe('1 document est difficile à classer et 1 document n\'a pas de date. Vérifiez aussi les dates trouvées : elles servent à savoir quel document est le plus récent.');
    expect(attentionSentence(0, 3)).toMatch(/^3 documents n'ont pas de date\./);
    expect(attentionSentence(0, 0)).toBeNull();
  });

  it('synthèse d\'import', () => {
    const parts = summaryParts({
      received: 38, created: 33,
      duplicates: Array.from({ length: 5 }, () => ({ filename: 'x', reason: 'nom' as const, duplicateOf: 'x' })),
      unreadable: [{ id: 'u1', filename: 'u.pdf' }], unsupported: [],
    });
    expect(parts).toEqual([{ text: '5 doublons écartés' }, { text: '1 document illisible', linkTo: 'u1' }]);
    expect(summaryParts({ received: 1, created: 0, duplicates: [{ filename: 'a', reason: 'contenu', duplicateOf: 'b' }], unreadable: [], unsupported: [] }))
      .toEqual([{ text: '1 doublon écarté' }]);
    expect(summaryParts(null)).toEqual([]);
  });

  const empty: ImportSummary = { received: 1, created: 1, duplicates: [], unreadable: [], unsupported: [] };

  it('KD-1 lot 1 : « N pièces jointes importées », accordé ; rien à 0 ou absent', () => {
    expect(summaryParts({ ...empty, attachments: 2 })).toEqual([{ text: '2 pièces jointes importées' }]);
    expect(summaryParts({ ...empty, attachments: 1 })).toEqual([{ text: '1 pièce jointe importée' }]);
    expect(summaryParts({ ...empty, attachments: 0 })).toEqual([]);
    expect(summaryParts(empty)).toEqual([]);
  });

  it('KD-1 lot 1 : une pièce jointe non importée est nommée avec son e-mail et sa raison, une phrase par raison', () => {
    const at = (filename: string, reason?: 'format' | 'nombre' | 'taille' | 'imbrication' | 'vide') =>
      ({ filename, attachedTo: 'Nouvelle grille tarifaire 2027', ...(reason && { reason }) });
    const summary: ImportSummary = {
      ...empty,
      unsupported: [
        { filename: 'notes.csv' },
        at('tarifs.exe', 'format'), at('annexe-21.pdf', 'nombre'), at('video.mp4', 'taille'), at('transfert.eml', 'imbrication'),
        at('vide.pdf', 'vide'),
        at('sans-raison.bin'),
      ],
    };
    // Les membres d'archive ignorés gardent leur partie ; les pièces jointes n'y sont pas comptées.
    expect(summaryParts(summary)).toEqual([{ text: '1 fichier ignoré (format non accepté) : « notes.csv »' }]);
    expect(skippedAttachments(summary)).toEqual([
      'Pièce jointe non importée : « tarifs.exe » (e-mail « Nouvelle grille tarifaire 2027 ») · format non accepté',
      'Pièce jointe non importée : « annexe-21.pdf » (e-mail « Nouvelle grille tarifaire 2027 ») · trop de pièces jointes dans cet e-mail (20 au plus)',
      'Pièce jointe non importée : « video.mp4 » (e-mail « Nouvelle grille tarifaire 2027 ») · pièce jointe trop lourde (50 Mo au plus)',
      'Pièce jointe non importée : « transfert.eml » (e-mail « Nouvelle grille tarifaire 2027 ») · e-mail ou archive joint à un e-mail joint, non ouvert',
      'Pièce jointe non importée : « vide.pdf » (e-mail « Nouvelle grille tarifaire 2027 ») · pièce jointe vide',
      'Pièce jointe non importée : « sans-raison.bin » (e-mail « Nouvelle grille tarifaire 2027 ») · format non accepté',
    ]);
    expect(skippedAttachments({ ...empty, unsupported: [{ filename: 'notes.csv' }] })).toEqual([]);
    expect(skippedAttachments(null)).toEqual([]);
  });

  it('KD-1 lot 1 : une pièce jointe illisible est comptée avec les documents illisibles (lien vers elle)', () => {
    expect(summaryParts({ ...empty, attachments: 1, unreadable: [{ id: 'pj', filename: 'scan.pdf', attachedTo: 'Relevé de compteur' }] }))
      .toEqual([{ text: '1 document illisible', linkTo: 'pj' }, { text: '1 pièce jointe importée' }]);
  });
});
