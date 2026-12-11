import React, { useMemo } from 'react';
import { InternalCard } from '../../../../shared/components/ui/Origin';
import { ADVISORS_TITLE, type ReviewPhrase } from '../../lib/review';

/*
 * Le texte d'un article de la relecture (HTML nettoyé par le back), rendu en éléments React,
 * jamais par `dangerouslySetInnerHTML` : seules les balises de la liste blanche du back sont
 * reprises (les autres gardent leur texte), un lien seulement en http(s) ou mailto.
 * - `<div data-type="conseillers">` : la partie réservée aux conseillers, dans `InternalCard`
 *   (« Réservé aux conseillers ») ; son contenu ne s'affiche jamais hors de la carte.
 * - `<mark data-phrase-id>` d'une phrase encore à vérifier : surlignée ; sa bulle (motif, actions,
 *   sources) se place sous le bloc qui la contient (`renderPhrase`).
 */

const TAGS: Readonly<Record<string, string>> = {
  p: 'p', br: 'br', strong: 'strong', b: 'strong', em: 'em', i: 'em', ul: 'ul', ol: 'ol', li: 'li',
  // Le titre de l'article est un h2 : les intertitres du texte descendent d'un rang.
  h2: 'h3', h3: 'h4',
  table: 'table', thead: 'thead', tbody: 'tbody', tr: 'tr', th: 'th', td: 'td',
};
const SAFE_HREF = /^(https?:|mailto:)/i;
const isAdvisors = (el: Element) => el.tagName.toLowerCase() === 'div' && el.getAttribute('data-type') === 'conseillers';
const isCallout = (el: Element) => el.tagName.toLowerCase() === 'div' && el.getAttribute('data-type') === 'callout';
const CALLOUTS = new Set(['info', 'success', 'warning', 'danger']);
/** KD-20 : un lien vers une autre page d'une base importée (`#kd-page-<clé>`). */
const PAGE_HREF = /^#kd-page-([A-Za-z0-9_]{1,64})$/;

interface ArticleTextProps {
  html:         string;
  phrases:      readonly ReviewPhrase[];
  /** La bulle d'une phrase à vérifier, sous son bloc ; null pour rien. */
  renderPhrase: (phrase: ReviewPhrase) => React.ReactNode;
  /** KD-20 : un lien vers une autre page de la base importée (sa clé) ; sans lui, le lien reste un texte stylé. */
  onPageLink?:  (pageKey: string) => void;
  /**
   * KD-20 lot 3b : les marques d'un changement (`<mark data-change>`), surlignées comme le texte
   * retiré (`old`) ou ajouté (`new`) ; sans lui, leur texte seul.
   */
  changeTone?:  'old' | 'new';
}

export function ArticleText({ html, phrases, renderPhrase, onPageLink, changeTone }: ArticleTextProps) {
  const nodes = useMemo(() => Array.from(new DOMParser().parseFromString(html, 'text/html').body.childNodes), [html]);
  const pending = new Map(phrases.filter(p => p.status === 'a_verifier').map(p => [p.id, p]));

  const inline = (node: ChildNode, key: React.Key): React.ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map((c, i) => inline(c, i));
    if (isAdvisors(el)) {
      return <InternalCard key={key} className="rv-advisors" title={ADVISORS_TITLE}>{blocks(Array.from(el.childNodes))}</InternalCard>;
    }
    if (tag === 'mark' && el.hasAttribute('data-change')) {
      return changeTone
        ? <mark key={key} className={`rv-change rv-change--${changeTone}`} data-change={el.getAttribute('data-change') ?? ''}>{children}</mark>
        : <React.Fragment key={key}>{children}</React.Fragment>;
    }
    if (tag === 'mark') {
      const phrase = pending.get(el.getAttribute('data-phrase-id') ?? '');
      if (!phrase) return <React.Fragment key={key}>{children}</React.Fragment>;
      return <mark key={key} className="rv-verify" data-phrase-id={phrase.id}>{children}</mark>;
    }
    if (tag === 'img') {
      // KD-20 : une image d'une base importée, gardée par KnowDesk (adresse https seulement).
      const src = el.getAttribute('src') ?? '';
      return /^https:\/\//i.test(src) ? <img key={key} src={src} alt={el.getAttribute('alt') ?? ''} className="rv-img" /> : null;
    }
    if (isCallout(el)) {
      // KD-20 : l'encadré d'un article (un encadré Notion importé), comme dans l'article publié.
      const variant = el.getAttribute('data-callout') ?? 'info';
      return <div key={key} className="rv-callout" data-callout={CALLOUTS.has(variant) ? variant : 'info'}>{blocks(Array.from(el.childNodes))}</div>;
    }
    if (tag === 'a' && PAGE_HREF.test(el.getAttribute('href') ?? '')) {
      const pageKey = PAGE_HREF.exec(el.getAttribute('href') ?? '')![1];
      return onPageLink
        ? <a key={key} href={`#kd-page-${pageKey}`} className="rv-text-link" onClick={e => { e.preventDefault(); onPageLink(pageKey); }}>{children}</a>
        : <span key={key} className="rv-text-link">{children}</span>;
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (!SAFE_HREF.test(href)) return <React.Fragment key={key}>{children}</React.Fragment>;
      return <a key={key} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
    }
    const Tag = TAGS[tag];
    if (!Tag) return <React.Fragment key={key}>{children}</React.Fragment>;
    if (Tag === 'br') return <br key={key} />;
    const span = (name: string) => {
      const n = Number(el.getAttribute(name));
      return Number.isInteger(n) && n > 1 ? n : undefined;
    };
    const props = Tag === 'td' || Tag === 'th' ? { colSpan: span('colspan'), rowSpan: span('rowspan') } : {};
    return React.createElement(Tag, { key, ...props }, ...children);
  };

  /** Chaque bloc, puis la bulle des phrases à vérifier qu'il contient (hors de la partie conseillers, qui a les siennes). */
  function blocks(list: ChildNode[]): React.ReactNode[] {
    return list.flatMap((node, i) => {
      const out: React.ReactNode[] = [inline(node, `b${i}`)];
      if (node.nodeType === Node.ELEMENT_NODE && !isAdvisors(node as Element)) {
        const el = node as Element;
        const marks = [...(el.matches('mark[data-phrase-id]') ? [el] : []), ...Array.from(el.querySelectorAll('mark[data-phrase-id]'))];
        for (const m of marks) {
          const phrase = pending.get(m.getAttribute('data-phrase-id') ?? '');
          if (phrase) out.push(<React.Fragment key={`v${phrase.id}`}>{renderPhrase(phrase)}</React.Fragment>);
        }
      }
      return out;
    });
  }

  return <div className="rv-text">{blocks(nodes)}</div>;
}

/** Les phrases encore à vérifier que le texte ne marque pas (passage non placé) : listées à part. */
export function unplacedPhrases(html: string, phrases: readonly ReviewPhrase[]): ReviewPhrase[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const marked = new Set(Array.from(doc.querySelectorAll('mark[data-phrase-id]')).map(m => m.getAttribute('data-phrase-id')));
  return phrases.filter(p => p.status === 'a_verifier' && !marked.has(p.id));
}
