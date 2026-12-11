import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../api/onboardingApi', () => ({
  onboardingApi: { getBaseImport: vi.fn(), getNotice: vi.fn(), uploadBase: vi.fn(), previewZendesk: vi.fn(), startZendesk: vi.fn() },
}));

import { onboardingApi } from '../../api/onboardingApi';
import { ApiError } from '../../../../shared/lib/apiClient';
import { BaseImportStep } from './BaseImportStep';
import type { BaseImportState, ZendeskPreview } from '../../lib/baseImport';
import PREVIEW from '../../fixtures/zendesk/zendesk-apercu.json';
import PREVIEW_EN from '../../fixtures/zendesk/zendesk-apercu-en.json';
import REFUSED from '../../fixtures/zendesk/zendesk-refus.json';
import FORBIDDEN from '../../fixtures/zendesk/zendesk-refus-droits.json';
import STARTED from '../../fixtures/zendesk/zendesk-demarre.json';
import FAILED from '../../fixtures/zendesk/zendesk-echec.json';
import PREPARATION_FAILED from '../../fixtures/zendesk/zendesk-preparation-echec.json';
import IMPORTED from '../../fixtures/zendesk/zendesk-importee.json';

/**
 * KD-27 (KD-20, lot 2) : « Importer depuis Zendesk » à l'étape « Base existante », sur les réponses
 * réelles du back local (fixtures/zendesk/*.json, faux centre d'aide « Ondine Eau »).
 */
const api = vi.mocked(onboardingApi);
const clone = <T,>(v: unknown): T => JSON.parse(JSON.stringify(v)) as T;
const NOTICE = { version: 'v', text: 'Texte', sha256: 'h', acceptedAt: '2026-12-10T08:00:00Z' };

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.getNotice.mockResolvedValue(NOTICE);
  api.getBaseImport.mockResolvedValue({ import: null, planId: null, zendesk: null } as BaseImportState);
});

async function openZendesk() {
  render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
  fireEvent.click(await screen.findByRole('radio', { name: 'Importer depuis Zendesk' }));
  fireEvent.change(screen.getByLabelText('Sous-domaine Zendesk'), { target: { value: 'ondine' } });
  fireEvent.change(screen.getByLabelText('Identifiant du client OAuth'), { target: { value: 'knowdesk_import' } });
  fireEvent.change(screen.getByLabelText('Clé secrète'), { target: { value: 'cle-secrete-0123456789' } });
}

describe('KD-27 : importer depuis Zendesk', () => {
  it('connexion valide : l\'aperçu, la langue, puis l\'import ; la clé secrète n\'est jamais réaffichée', async () => {
    api.previewZendesk.mockResolvedValueOnce(clone<ZendeskPreview>(PREVIEW)).mockResolvedValueOnce(clone<ZendeskPreview>(PREVIEW_EN))
      .mockResolvedValueOnce(clone<ZendeskPreview>(PREVIEW));
    api.startZendesk.mockResolvedValue(clone<BaseImportState>(STARTED));
    await openZendesk();
    expect(screen.getByLabelText('Clé secrète')).toHaveAttribute('type', 'password');
    expect(screen.getByText('Comment créer le client OAuth dans Zendesk ?')).toBeInTheDocument();
    expect(screen.getByText(/« Type de client » : choisissez « Confidentiel »/)).toBeInTheDocument();
    expect(screen.getByText(/cochez seulement « Lecture » du Help Center \(hc:read\)/)).toBeInTheDocument();
    expect(screen.queryByText(/jeton d'API/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/e-mail/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByText('3 catégories · 8 sections · 31 articles')).toBeInTheDocument();
    expect(screen.getByText(/3 brouillons ne seront pas importés, ni les articles archivés\./)).toBeInTheDocument();
    expect(api.previewZendesk).toHaveBeenCalledWith('p1', { subdomain: 'ondine', clientId: 'knowdesk_import', clientSecret: 'cle-secrete-0123456789' });
    // Deux langues : le choix refait l'aperçu.
    fireEvent.change(screen.getByLabelText('Langue à importer'), { target: { value: 'en-us' } });
    expect(await screen.findByText('3 catégories · 8 sections · 5 articles')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Langue à importer'), { target: { value: 'fr' } });
    expect(await screen.findByText('3 catégories · 8 sections · 31 articles')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Importer les 31 articles' }));
    await waitFor(() => expect(api.startZendesk).toHaveBeenCalledWith('p1',
      { subdomain: 'ondine', clientId: 'knowdesk_import', clientSecret: 'cle-secrete-0123456789', locale: 'fr' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Import depuis « ondine.zendesk.com » en cours');
    expect(screen.queryByDisplayValue('cle-secrete-0123456789')).not.toBeInTheDocument();
  });

  it('clé secrète refusée : le message du back, rien n\'est importé', async () => {
    api.previewZendesk.mockRejectedValue(new ApiError(REFUSED.error.code, REFUSED.error.message, 422));
    await openZendesk();
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Zendesk a refusé la connexion : vérifiez l\'identifiant et la clé secrète du client OAuth.');
    expect(screen.queryByRole('button', { name: /Importer les/ })).not.toBeInTheDocument();
    expect(api.startZendesk).not.toHaveBeenCalled();
  });

  it('client sans le droit de lire le centre d\'aide : le message dit quelle autorisation donner', async () => {
    api.previewZendesk.mockRejectedValue(new ApiError(FORBIDDEN.error.code, FORBIDDEN.error.message, 422));
    await openZendesk();
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('« Lecture du Help Center » (hc:read)');
  });

  it('import en échec : le message de la récupération, une nouvelle tentative possible', async () => {
    api.getBaseImport.mockResolvedValue(clone<BaseImportState>(FAILED));
    render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('L\'import depuis Zendesk n\'a pas abouti. Zendesk a refusé la connexion : vérifiez l\'identifiant et la clé secrète du client OAuth.');
    fireEvent.click(screen.getByRole('radio', { name: 'Importer depuis Zendesk' }));
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeInTheDocument();
  });

  it('test réel du 10/12 : préparation en échec après la lecture : message propre à Zendesk, jamais « fichier », le formulaire pour relancer', async () => {
    api.getBaseImport.mockResolvedValue(clone<BaseImportState>(PREPARATION_FAILED));
    render(<BaseImportStep projectId="p1" onContinue={() => {}} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('L\'import depuis Zendesk n\'a pas abouti. Les articles ont bien été lus dans Zendesk');
    expect(alert).toHaveTextContent('Relancez l\'import en ressaisissant la clé secrète du client OAuth');
    expect(alert.textContent).not.toMatch(/fichier/i);
    expect(screen.queryByText(/Déposez de nouveau votre fichier/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Importer depuis Zendesk' }));
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeInTheDocument();
  });

  it('import terminé : « 31 articles importés », l\'introduction de la page de questions listée, la suite vers le plan', async () => {
    api.getBaseImport.mockResolvedValue(clone<BaseImportState>(IMPORTED));
    const onContinue = vi.fn();
    render(<BaseImportStep projectId="p1" onContinue={onContinue} />);
    expect(await screen.findByText(/31 articles importés · 2 images · 0 fichier ignoré/)).toBeInTheDocument();
    const line = screen.getByText(/1 page non reprise/).closest('p')!;
    fireEvent.click(within(line).getByRole('button', { name: 'Voir la liste' }));
    expect(screen.getByRole('list', { name: 'Pages non reprises' })).toHaveTextContent('Questions fréquentes');
    fireEvent.click(screen.getByRole('button', { name: /Continuer vers le plan/ }));
    expect(onContinue).toHaveBeenCalled();
  });

  it('retours du 11/12, point 9 : l\'import réussi, le formulaire Zendesk vide ne reste pas sous la synthèse', async () => {
    api.previewZendesk.mockResolvedValue(clone<ZendeskPreview>(PREVIEW));
    api.startZendesk.mockResolvedValue(clone<BaseImportState>(STARTED));
    // Pendant l'import, l'état se relit ; il finit réussi.
    api.getBaseImport.mockResolvedValueOnce({ import: null, planId: null, zendesk: null } as BaseImportState)
      .mockResolvedValue(clone<BaseImportState>(IMPORTED));
    await openZendesk();
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Importer les 31 articles' }));
    expect(await screen.findByText(/31 articles importés/, undefined, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Sous-domaine Zendesk')).toBeNull());
    expect(screen.queryByLabelText('Clé secrète')).toBeNull();
    // « Importer depuis Zendesk » reste proposé, sans formulaire tant qu'on ne le choisit pas.
    expect(screen.getByRole('radio', { name: 'Importer depuis Zendesk' })).toHaveAttribute('aria-checked', 'false');
  }, 10000);
});
