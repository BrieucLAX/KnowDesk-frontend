import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { PrivacyPage } from './PrivacyPage';

describe('Politique de confidentialité', () => {
  const text = () => render(<PrivacyPage />).container.textContent!.replace(/\s+/g, ' ');

  it('ne cite aucune fonction masquée', () => {
    expect(text()).not.toMatch(/processus guidé|chatbot|widget|Santé de la base|écran Analyse|Brand monitoring|formation|popup/i);
  });

  it('dit ce que l\'extension garde, combien de temps et pour qui', () => {
    const t = text();
    for (const part of ['Chrome et Edge', 'Recherches sans résultat ou sans clic', 'sont masqués avant l\'enregistrement', 'conservées 90 jours et visibles des administrateurs et des responsables', 'Consultations d\'articles', 'refresh_token', 'envoyés à Mistral AI']) expect(t).toContain(part);
  });
});
