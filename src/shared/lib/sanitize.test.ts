import { describe, it, expect } from 'vitest';
import { linkedArticleId, sanitizeArticleHtml } from './sanitize';

const ID = '0a4c5a52-0000-4000-8000-000000000001';
const dom = (html: string) => { const d = document.createElement('div'); d.innerHTML = sanitizeArticleHtml(html); return d; };

describe('sanitizeArticleHtml : liens entre articles (KD-33)', () => {
  it('garde le lien écrit à la publication, et rend lisible celui de l\'éditeur', () => {
    const hrefs = [...dom(`<a href="/articles/${ID}">a</a><a href="/articles/${ID}#etape">b</a><a href="knowdesk://article/${ID}">c</a><a href="https://exemple.fr/x">d</a>`).querySelectorAll('a')].map(a => a.getAttribute('href'));
    expect(hrefs).toEqual([`/articles/${ID}`, `/articles/${ID}#etape`, `/articles/${ID}`, 'https://exemple.fr/x']);
  });

  it('retire toute autre adresse relative ou dangereuse', () => {
    for (const href of ['/settings', '/articles/new', `/articles/${ID}/edit`, `//pirate.fr/articles/${ID}`, `x/articles/${ID}`, 'javascript:alert(1)', 'data:text/html,x']) {
      expect(dom(`<a href="${href}">x</a>`).querySelector('a')!.hasAttribute('href'), href).toBe(false);
    }
  });

  it('linkedArticleId : lien de la base seulement', () => {
    const origin = 'https://app.knowdesk.fr';
    for (const href of [`/articles/${ID}`, `/articles/${ID}?x=1`, `knowdesk://article/${ID}`, `${origin}/articles/${ID}`]) expect(linkedArticleId(href, origin), href).toBe(ID);
    for (const href of [null, '', '/articles/new', `https://exemple.fr/articles/${ID}`, `${origin}.pirate.fr/articles/${ID}`, `/articles/${ID}/edit`]) expect(linkedArticleId(href, origin), String(href)).toBeNull();
  });
});

describe('sanitizeArticleHtml : tableaux et contenu', () => {
  it('garde les cellules fusionnées', () => {
    const cells = dom('<table><tbody><tr><th rowspan="2">a</th><th colspan="3">b</th></tr></tbody></table>').querySelectorAll('th');
    expect([cells[0].getAttribute('rowspan'), cells[1].getAttribute('colspan')]).toEqual(['2', '3']);
  });

  it('garde les encadrés et les images, retire ce qui s\'exécute', () => {
    const el = dom('<div data-type="conseillers"><p>c</p></div><div data-type="callout" data-callout="warning"><p>w</p></div><img src="https://r2/a.png" onerror="x()"><script>x</script><iframe src="https://x"></iframe>');
    expect(el.querySelector('[data-type="conseillers"]')?.textContent).toBe('c');
    expect(el.querySelector('[data-callout="warning"]')).not.toBeNull();
    expect(el.querySelector('img')?.outerHTML).toBe('<img src="https://r2/a.png">');
    expect(el.querySelector('script, iframe')).toBeNull();
  });
});
