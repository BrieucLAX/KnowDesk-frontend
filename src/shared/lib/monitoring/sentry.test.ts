import { describe, it, expect } from 'vitest';
import { stripQueryStrings } from './sentry';

describe('Sentry : ni texte cherché, ni jeton', () => {
  it('retire la partie « ?… » des adresses, partout dans l\'événement', () => {
    const event = stripQueryStrings({
      transaction: '/accept-invitation?token=secret',
      request: { url: 'https://app.knowdesk.fr/?reset_token=secret', query_string: 'reset_token=secret' },
      breadcrumbs: [
        { category: 'fetch', data: { method: 'GET', url: 'https://api.knowdesk.fr/api/v1/search?q=secret', status_code: 500 } },
        { category: 'navigation', data: { from: '/?reset_token=secret', to: '/knowledge' } },
        { message: 'Ça marche ?' },
      ],
      contexts: { trace: { data: { 'url.full': 'https://api.knowdesk.fr/api/v1/search?q=secret', 'url.query': 'q=secret' } } },
      spans: [{ description: 'GET https://api.knowdesk.fr/api/v1/search?q=secret' }],
    });
    expect(JSON.stringify(event)).not.toContain('secret');
    expect(event.request.url).toBe('https://app.knowdesk.fr/');
    expect(event.breadcrumbs[0].data).toEqual({ method: 'GET', url: 'https://api.knowdesk.fr/api/v1/search', status_code: 500 });
    expect(event.breadcrumbs[1].data).toEqual({ from: '/', to: '/knowledge' });
    expect(event.breadcrumbs[2].message).toBe('Ça marche ?');
  });
});
