import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.hoisted(() => { (import.meta.env as Record<string, string>).VITE_GOOGLE_CLIENT_ID = 'client-de-test'; });
const post = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/lib/apiClient', () => ({ ApiError: class extends Error {}, apiClient: { post } }));

const scripts = () => [...document.querySelectorAll<HTMLScriptElement>('script[src*="google"]')];

describe('« Continuer avec Google » (KD-33) : rien ne part chez Google sans ce choix', () => {
  beforeEach(() => { vi.resetModules(); post.mockReset(); });
  afterEach(() => { scripts().forEach(s => s.remove()); delete (window as { google?: unknown }).google; });
  const show = async () => {
    const { OAuthButtons } = await import('./OAuthButtons');
    render(<OAuthButtons mode="login" onSuccess={vi.fn()} />);
    return screen.getByRole('button', { name: 'Continuer avec Google' });
  };

  it('aucun script à l\'affichage ; un seul au clic, puis la demande de connexion', async () => {
    const button = await show();
    expect(scripts()).toHaveLength(0);
    fireEvent.click(button); fireEvent.click(button);
    expect(scripts().map(s => s.src)).toEqual(['https://accounts.google.com/gsi/client']);

    const initialize = vi.fn(); const prompt = vi.fn();
    (window as { google?: unknown }).google = { accounts: { id: { initialize, prompt } } };
    scripts()[0].onload!(new Event('load'));
    await waitFor(() => expect(prompt).toHaveBeenCalled());
    expect(initialize.mock.calls[0][0].client_id).toBe('client-de-test');

    post.mockResolvedValue({ user: {}, organization: {} });
    initialize.mock.calls[0][0].callback({ credential: 'jeton' });
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/oauth', expect.objectContaining({ provider: 'google', idToken: 'jeton' })));
  });

  it('Google injoignable : message, et un nouvel essai est possible', async () => {
    const button = await show();
    fireEvent.click(button);
    scripts()[0].onerror!(new Event('error'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Google ne répond pas. Vérifiez votre connexion, puis réessayez.');
    fireEvent.click(button);
    expect(scripts()).toHaveLength(1);
  });
});
