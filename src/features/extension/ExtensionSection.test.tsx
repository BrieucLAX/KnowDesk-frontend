import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../shared/lib/apiClient', async importOriginal => ({
  ...(await importOriginal<typeof import('../../shared/lib/apiClient')>()),
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { apiClient } from '../../shared/lib/apiClient';
import { useAuthStore } from '../../store/authStore';
import type { AuthSession } from '../auth/types';
import { AccountPage } from '../account/components/AccountPage';
import { ExtensionSection } from './ExtensionSection';
import { downloadUrl } from './lib/extension';

// Les types Node sont absents du projet (voir `src/test/readSources.ts`).
interface Bytes { indexOf(text: string): number; readUInt16LE(at: number): number; readUInt32LE(at: number): number; subarray(from: number, to: number): Bytes; toString(encoding: string): string }
const FS = 'node:fs', ZLIB = 'node:zlib';
const fs = (await import(/* @vite-ignore */ FS)) as unknown as { readFileSync(path: string): Bytes; readdirSync(path: string): string[] };
const zlib = (await import(/* @vite-ignore */ ZLIB)) as unknown as { inflateRawSync(data: Bytes): Bytes };

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const serve = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }));
const steps = () => document.querySelector('.extension__steps') as HTMLElement;
const notes = () => document.querySelector('.extension__notes') as HTMLElement;

beforeEach(() => {
  vi.stubGlobal('fetch', serve('{ "version": "0.2.1" }'));
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(CHROME);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('ExtensionSection : « Extension navigateur »', () => {
  it('version disponible et fichier à télécharger', async () => {
    render(<ExtensionSection />);
    const link = await screen.findByRole('link', { name: 'Télécharger l\'extension' });
    expect(link).toHaveAttribute('href', '/extension/knowdesk-extension-0.2.1.zip');
    expect(link).toHaveAttribute('download');
    expect(screen.getByText('Version 0.2.1')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/extension/version.json', { cache: 'no-store' });
  });

  it('Chrome : son adresse et ses libellés', () => {
    render(<ExtensionSection />);
    expect(steps()).toHaveTextContent('Ouvrez chrome://extensions dans un nouvel onglet et activez « Mode développeur », en haut à droite.');
    expect(steps()).toHaveTextContent('Cliquez sur « Charger l\'extension non empaquetée » et choisissez le dossier.');
    expect(notes()).toHaveTextContent('puis cliquez sur « Actualiser » sur la carte KnowDesk.');
  });

  it('Edge : son adresse et ses libellés', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`${CHROME} Edg/146.0.0.0`);
    render(<ExtensionSection />);
    expect(steps()).toHaveTextContent('Ouvrez edge://extensions dans un nouvel onglet et activez « Mode développeur ».');
    expect(steps()).toHaveTextContent('Cliquez sur « Charger décompressé » et choisissez le dossier.');
    expect(notes()).toHaveTextContent('puis cliquez sur « Recharger » sur la carte KnowDesk.');
    expect(document.body).not.toHaveTextContent('chrome://');
  });

  it('« Copier l\'adresse »', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<ExtensionSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Copier l\'adresse' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('chrome://extensions'));
    expect(await screen.findByRole('button', { name: 'Adresse copiée' })).toBeInTheDocument();
  });

  it.each([
    ['réseau coupé', vi.fn(async () => { throw new TypeError('Failed to fetch'); })],
    ['fichier absent', serve('', 404)],
    ['page web à la place du fichier', serve('<!DOCTYPE html>')],
    ['numéro illisible', serve('{ "version": "../autre" }')],
  ])('version illisible (%s) : message, aucun lien, puis « Réessayer »', async (_, failing) => {
    vi.stubGlobal('fetch', failing);
    render(<ExtensionSection />);
    expect(await screen.findByRole('alert')).toHaveTextContent('La version disponible n\'a pas pu être chargée.');
    expect(screen.queryByRole('link')).toBeNull();
    vi.stubGlobal('fetch', serve('{ "version": "0.2.1" }'));
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'Télécharger l\'extension' })).toBeInTheDocument();
  });
});

describe('Mon compte : la rubrique suit le module knowledge', () => {
  const sessionWith = (role: 'advisor' | 'admin', enabledModules: string[]): AuthSession => ({
    user:         { id: 'u1', email: 'camille.martin@fixtures.local', role, onboardingDone: true, emailVerified: true },
    organization: { id: 'o1', name: 'Maison Test', slug: 'maison-test', plan: 'free', enabledModules },
  });
  const show = async (role: 'advisor' | 'admin', modules: string[]) => {
    vi.mocked(apiClient.get).mockResolvedValue({ id: 'u1', email: 'camille.martin@fixtures.local', firstName: 'Camille', lastName: 'Martin' } as never);
    useAuthStore.setState({ session: sessionWith(role, modules), isLoaded: true, onboardingDone: true, sessionEndedReason: null, impersonating: null });
    render(<AccountPage />);
    await screen.findByRole('heading', { level: 2, name: 'Profil' });
  };

  it.each(['advisor', 'admin'] as const)('avec knowledge, rôle %s : la rubrique et le fichier', async role => {
    await show(role, ['knowledge']);
    expect(screen.getByRole('heading', { level: 2, name: 'Extension navigateur' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Télécharger l\'extension' })).toBeInTheDocument();
  });

  it('sans knowledge : ni la rubrique, ni la lecture de la version', async () => {
    await show('admin', ['onboarding', 'settings']);
    expect(screen.queryByRole('heading', { name: 'Extension navigateur' })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

/** Un fichier du zip : en-tête local, puis données compressées (deflate). */
function readZipped(zip: Bytes, name: string): string {
  // Répertoire central : le nom y est précédé de 46 octets d'en-tête.
  const text = zip.toString('latin1');
  const entry = text.indexOf(name, text.indexOf('PK\x01\x02')) - 46;
  const size = zip.readUInt32LE(entry + 20), local = zip.readUInt32LE(entry + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  return zlib.inflateRawSync(zip.subarray(start, start + size)).toString('utf8');
}

describe('public/extension : le paquet servi', () => {
  const { version } = JSON.parse(fs.readFileSync('public/extension/version.json').toString('utf8')) as { version: string };

  it('un seul zip, celui de version.json', () => {
    expect(fs.readdirSync('public/extension').sort()).toEqual([`knowdesk-extension-${version}.zip`, 'version.json']);
    expect(downloadUrl(version)).toBe(`/extension/knowdesk-extension-${version}.zip`);
  });

  it('paquet à télécharger : même version, identifiant fixe, aucun accès à localhost', () => {
    const zip = fs.readFileSync(`public/extension/knowdesk-extension-${version}.zip`);
    const manifest = JSON.parse(readZipped(zip, 'manifest.json'));
    expect(manifest.version).toBe(version);
    // Changer de clé changerait l'identifiant : le back refuserait toutes les extensions (`EXTENSION_IDS`).
    expect(manifest.key).toMatch(/^MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA1HKUUVNsSLsOLnSiAWAQHklzni48OFd7/);
    expect(manifest.host_permissions).toEqual(['https://*.knowdesk.fr/*']);
    expect(readZipped(zip, 'src/config.js')).toContain('manualUpdate: true');
  });
});
