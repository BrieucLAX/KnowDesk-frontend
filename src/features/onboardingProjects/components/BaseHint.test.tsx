import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../api/onboardingApi', () => ({
  onboardingApi: {
    getNotice: vi.fn(), acceptNotice: vi.fn(), listDocuments: vi.fn(), deleteDocument: vi.fn(), uploadDocuments: vi.fn(),
    updateDocument: vi.fn(), listDocumentTypes: vi.fn(), reclassifyDocument: vi.fn(),
  },
}));

import { onboardingApi } from '../api/onboardingApi';
import { DocumentsTab } from './DocumentsTab';
import { BASE_HINT_TEXT } from '../lib/documents';
import type { DocumentTypeDef, OnboardingDocument, OnboardingProject } from '../types';
// Réponses réelles du back local (KnowDesk, tests/integration/onboarding-base-hint.test.ts).
import DOCUMENTS from '../fixtures/base-hint/documents-bandeau.json';
import TYPES from '../fixtures/base-hint/document-types-parcours2.json';
import CLOSED from '../fixtures/base-hint/document-bandeau-ferme.json';

/*
 * KD-32 (parcours 2) : une FAQ déposée dans « Créer ma base » est rangée dans « Communications aux
 * clients », avec le bandeau qui propose le parcours 3 ; « Garder ce parcours » le ferme ; le type
 * « Base ou FAQ existante » n'est pas proposé.
 */
const MB = 1024 * 1024;
const project: OnboardingProject = {
  id: 'p1', name: 'Créer ma base', createdAt: '', updatedAt: '', documentsCount: 2, totalBytes: MB, cadrageVersion: null,
  limits: { maxFileBytes: 50 * MB, maxDocumentsPerProject: 50, maxProjectBytes: 300 * MB, maxFilesPerUpload: 10 },
  journey: 'documents',
};
const accepted = { version: 'v', text: 'Texte', sha256: 'h', acceptedAt: '2026-09-27T08:00:00Z' };
const docs = DOCUMENTS.data as unknown as OnboardingDocument[];
const faq = docs.find(d => d.filename === 'FAQ abonnés.pdf')!;

describe('KD-32 : une base déposée au parcours 2', () => {
  beforeEach(() => {
    vi.mocked(onboardingApi.getNotice).mockResolvedValue(accepted);
    vi.mocked(onboardingApi.listDocumentTypes).mockResolvedValue(TYPES.data as unknown as DocumentTypeDef[]);
    vi.mocked(onboardingApi.listDocuments).mockResolvedValue(docs.map(d => ({ ...d })));
    vi.mocked(onboardingApi.updateDocument).mockReset();
  });

  it('le bandeau propose de passer au parcours 3 ; « Changer de parcours » rouvre le choix', async () => {
    const onChangeJourney = vi.fn();
    render(<DocumentsTab project={project} onChanged={() => {}} onChangeJourney={onChangeJourney} />);
    const item = await screen.findByRole('listitem', { name: /FAQ abonnés/ });
    expect(within(item).getByText(BASE_HINT_TEXT)).toBeInTheDocument();
    // Le document est rangé dans « Communications aux clients ».
    expect((within(item).getByRole('combobox', { name: 'Type de document' }) as HTMLSelectElement).value).toBe('communications_clients');
    // Un seul bandeau : la grille tarifaire n'en a pas.
    expect(screen.getAllByText(BASE_HINT_TEXT)).toHaveLength(1);
    fireEvent.click(within(item).getByRole('button', { name: 'Changer de parcours' }));
    expect(onChangeJourney).toHaveBeenCalled();
  });

  it('rester dans le parcours 2 : le bandeau se ferme, le document reste dans « Communications aux clients »', async () => {
    vi.mocked(onboardingApi.updateDocument).mockResolvedValue(CLOSED.data as unknown as OnboardingDocument);
    render(<DocumentsTab project={project} onChanged={() => {}} onChangeJourney={() => {}} />);
    const item = await screen.findByRole('listitem', { name: /FAQ abonnés/ });
    fireEvent.click(within(item).getByRole('button', { name: /Garder ce parcours/ }));
    await waitFor(() => expect(onboardingApi.updateDocument).toHaveBeenCalledWith('p1', faq.id, { baseHint: 'ferme' }));
    await waitFor(() => expect(screen.queryByText(BASE_HINT_TEXT)).toBeNull());
    // Le focus revient à la ligne du document, pas au corps de la page.
    expect(document.activeElement).toBe(screen.getByRole('listitem', { name: /FAQ abonnés/ }));
    expect((within(screen.getByRole('listitem', { name: /FAQ abonnés/ })).getByRole('combobox', { name: 'Type de document' }) as HTMLSelectElement).value)
      .toBe('communications_clients');
  });

  it('type retiré : « Base ou FAQ existante » n\'est pas dans le menu « Type de document »', async () => {
    render(<DocumentsTab project={project} onChanged={() => {}} onChangeJourney={() => {}} />);
    const item = await screen.findByRole('listitem', { name: /FAQ abonnés/ });
    await waitFor(() => expect(onboardingApi.listDocumentTypes).toHaveBeenCalled());
    const options = within(within(item).getByRole('combobox', { name: 'Type de document' })).getAllByRole('option').map(o => o.textContent);
    expect(options).toHaveLength(7);
    expect(options).toContain('Communications internes');
    expect(options).not.toContain('Base ou FAQ existante');
  });

  it('parcours 3 non proposé à l\'organisation : aucun bandeau', async () => {
    render(<DocumentsTab project={project} onChanged={() => {}} />);
    await screen.findByRole('listitem', { name: /FAQ abonnés/ });
    expect(screen.queryByText(BASE_HINT_TEXT)).toBeNull();
  });
});
