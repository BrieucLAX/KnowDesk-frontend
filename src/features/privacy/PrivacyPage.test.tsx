import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { PrivacyPage } from './PrivacyPage';

describe('Politique de confidentialité', () => {
  const text = () => render(<PrivacyPage />).container.textContent!.replace(/\s+/g, ' ');

  it('ne cite aucune fonction masquée', () => {
    expect(text()).not.toMatch(/processus guidé|chatbot|widget|Santé de la base|écran Analyse|Brand monitoring|\bformation|popup/i);
  });

  it('dit ce que l\'extension garde, combien de temps et pour qui', () => {
    const t = text();
    for (const part of ['Chrome et Edge', 'Recherches sans résultat ou sans clic', 'sont masqués avant l\'enregistrement', 'conservées 90 jours et visibles des administrateurs et des responsables', 'Consultations d\'articles', 'refresh_token', 'envoyés à Mistral AI', 'société en cours de création', 'son sous-traitant au sens du RGPD', 'clauses contractuelles types', 'gardés chiffrés pendant l\'import, puis effacés',
      '30 jours après la validation ou la publication de votre base, et au plus tard 90 jours après la dernière analyse', 'effacé dès la fin de l\'import',
      'Railway, Cloudflare, Vercel, Resend, Sentry, Google et Microsoft sont des sociétés américaines', 'stockés dans l\'Union européenne (Allemagne)',
      'rien tant que vous ne cliquez pas', 'le numéro de la dernière version, sans vous identifier', 'Nous enregistrons seulement l\'identifiant et l\'adresse e-mail', 'hébergées dans l\'Union européenne']) expect(t).toContain(part);
  });

  it('un seul contact, et une base légale par finalité', () => {
    const t = text();
    expect([...new Set(t.match(/[\w.]+@knowdesk\.fr/g))]).toEqual(['brieuc@knowdesk.fr']);
    expect(t.match(/: (exécution du contrat|intérêt légitime|obligation légale)\./g)).toHaveLength(5);
  });
});
