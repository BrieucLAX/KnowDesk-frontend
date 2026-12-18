import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { PrivacyPage } from './PrivacyPage';
import { ATTACHMENT_RETENTION_DAYS } from '../requests/lib/texts';

describe('Politique de confidentialité', () => {
  const text = () => render(<PrivacyPage />).container.textContent!.replace(/\s+/g, ' ');

  it('ne cite aucune fonction masquée', () => {
    expect(text()).not.toMatch(/processus guidé|chatbot|widget|Santé de la base|écran Analyse|Brand monitoring|\bformation|popup/i);
  });

  it('dit ce que l\'extension garde, combien de temps et pour qui', () => {
    const t = text();
    for (const part of ['Chrome et Edge', 'Consultations d\'articles', 'refresh_token', 'envoyés à Mistral AI', 'société en cours de création', 'son sous-traitant au sens du RGPD', 'clauses contractuelles types', 'gardés chiffrés pendant l\'import, puis effacés',
      '30 jours après la validation ou la publication de votre base, et au plus tard 90 jours après la dernière analyse', 'effacé dès la fin de l\'import',
      'Railway, Cloudflare, Vercel, Resend, Sentry, Google et Microsoft sont des sociétés américaines', 'stockés dans l\'Union européenne (Allemagne)',
      'rien tant que vous ne cliquez pas', 'le numéro de la dernière version, sans vous identifier', 'Nous enregistrons seulement l\'identifiant et l\'adresse e-mail', 'hébergées dans l\'Union européenne']) expect(t).toContain(part);
  });

  it('recherches (KD-47) : compteurs rattachés à aucune personne, sans promesse d\'anonymat, sources, 90 jours, qui les lit, finalité', () => {
    const t = text();
    for (const part of ['Recherches (application web, extension et réponse de l\'IA).', 'Ce sont des compteurs qui ne sont rattachés à aucune personne', 'ils ne sont rattachés à aucun compte', 'compter, sans les rattacher à un compte, les recherches qui n\'aboutissent pas',
      'Ni votre compte, ni votre nom, ni l\'heure, ni votre adresse IP ne sont enregistrés avec ces compteurs',
      'les adresses e-mail, numéros de téléphone, IBAN, numéros de carte bancaire et de sécurité sociale qu\'elle contient sont masqués',
      'Ces compteurs sont conservés 90 jours, puis effacés automatiquement', 'Seuls les administrateurs et les responsables de votre organisation les consultent',
      'à partir de 2 occurrences', 'repérer les sujets que votre base ne couvre pas', 'Compteurs des recherches : 90 jours',
      'Le texte de vos recherches n\'est jamais enregistré avec votre compte']) expect(t).toContain(part);
    expect(t).not.toMatch(/recherches effectuées \(avec leur texte\)|Recherches sans résultat ou sans clic|search_queries|anonym|qui a cherché quoi/i);
  });

  it('signalements : ce qui est gardé, qui les voit, combien de temps, et l\'e-mail quotidien', () => {
    const t = text();
    for (const part of ['l\'article et la version lue, le type de problème et votre commentaire.', 'la question du client et votre recherche.',
      'Les adresses e-mail et les numéros de téléphone que vous écrivez dans un signalement sont masqués avant l\'enregistrement',
      'les administrateurs et les responsables de votre organisation', 'leur nombre et un lien, jamais leur contenu', 'que votre organisation est cliente de KnowDesk',
      'Votre signalement en cours d\'écriture', 'sauf vos signalements (section 5)']) expect(t).toContain(part);
  });

  it('signalements : l\'auteur voit les siens et il est prévenu dans l\'extension (KD-39, KD-40)', () => {
    const t = text();
    for (const part of ['vos propres signalements, dans l\'extension, et jamais ceux de vos collègues', 'le prénom de la personne qui s\'en occupe, sa réponse et l\'article corrigé',
      'Quand l\'un d\'eux est traité ou clôturé, vous recevez une notification dans l\'extension', 'jamais le texte de la réponse', 'ni e-mail, ni notification du navigateur',
      'signalements et notifications, tant que votre organisation est cliente']) expect(t).toContain(part);
  });

  it('pièces jointes des demandes (KD-62) : ce qui est gardé, où, qui les lit, effacées 90 jours après la clôture', () => {
    const t = text();
    for (const part of ['joindre un fichier PDF ou Word à une demande qu\'elle crée', 'avec son nom et sa taille, dans un espace de stockage privé chez Cloudflare R2, dans l\'Union européenne',
      'seuls les membres de votre organisation qui traitent les demandes le téléchargent, par un lien valable 5 minutes',
      'Il est effacé automatiquement 90 jours après la clôture de la demande, qui reste, sans le fichier.',
      'Pièces jointes des demandes : 90 jours après la clôture de la demande, suppression automatique.', 'Dernière mise à jour : 18 décembre 2026']) expect(t).toContain(part);
    // Même durée que le back (`REQUEST_ATTACHMENT_RETENTION_DAYS`), recopiée dans `ATTACHMENT_RETENTION_DAYS`.
    expect(t.match(/(\d+) jours après la clôture/g)).toEqual([`${ATTACHMENT_RETENTION_DAYS} jours après la clôture`, `${ATTACHMENT_RETENTION_DAYS} jours après la clôture`]);
  });

  it('« L\'essentiel » : le texte des articles publiés part chez Mistral AI pour leur résumé (KD-49)', () => {
    const t = text();
    for (const part of ['son texte, partie réservée aux conseillers comprise, est envoyé à Mistral AI pour rédiger son résumé de 3 phrases au plus',
      'ni le titre, ni le nom de votre organisation', 'résumé des articles publiés']) expect(t).toContain(part);
  });

  it('e-mails déposés et accès Zoho Desk (KD-1, KD-82) : ce qui est gardé, ce qui part chez Mistral AI, combien de temps', () => {
    const t = text();
    for (const part of [
      'Vous pouvez déposer des documents dans un projet, dont des e-mails (.eml, .msg), ou importer une base existante : fichiers Markdown, export Notion, centre d\'aide Zendesk ou Zoho Desk.',
      'E-mails déposés : le fichier de l\'e-mail, avec ce qu\'il contient : l\'expéditeur, les destinataires et leurs adresses, les signatures et les messages cités ou transférés, qui sont des données de personnes qui n\'utilisent pas forcément KnowDesk. Un e-mail Outlook (.msg) est gardé au format .eml, sans le contenu de ses pièces jointes ; chaque pièce jointe d\'un format accepté est gardée comme un document à part.',
      'Accès Zendesk et Zoho Desk : l\'identifiant et la clé secrète Zendesk, ou l\'autorisation Zoho, sont gardés chiffrés pendant l\'import, puis effacés dès qu\'il se termine, réussi ou non ; l\'autorisation Zoho est aussi révoquée auprès de Zoho. Nous gardons le nom ou l\'adresse de votre centre d\'aide et le bilan de l\'import. L\'aperçu avant l\'import n\'enregistre rien.',
      'Les fichiers temporaires de l\'analyse sont effacés à sa fin. Pour un e-mail, KnowDesk retire avant l\'envoi l\'expéditeur, les destinataires et les signatures qu\'il reconnaît. Une signature qu\'il ne reconnaît pas, un prénom ou un nom écrit dans le corps d\'un message, ainsi que les adresses et numéros cités dans le corps, restent dans le texte envoyé.',
      'Documents déposés (e-mails et pièces jointes compris) et fichier d\'une base importée : effacés automatiquement 30 jours après la validation',
    ]) expect(t).toContain(part);
    expect(t).not.toContain('Identifiants Zendesk');
    // « E-mails déposés » suit « Vos fichiers ».
    const items = [...render(<PrivacyPage />).container.querySelectorAll('li > strong')].map(s => s.textContent);
    expect(items.indexOf('E-mails déposés')).toBe(items.indexOf('Vos fichiers') + 1);
  });

  it('sections numérotées de 1 à 11, renvois à jour', () => {
    const titles = [...render(<PrivacyPage />).container.querySelectorAll('h2')].map(h => h.textContent!);
    expect(titles.map(h => Number(h.split('.')[0]))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect([titles[3], titles[4]]).toEqual(['4. Documents déposés pour créer ou mettre à jour une base', '5. Signalements']);
  });

  it('un seul contact, et une base légale par finalité', () => {
    const t = text();
    expect([...new Set(t.match(/[\w.]+@knowdesk\.fr/g))]).toEqual(['brieuc@knowdesk.fr']);
    expect(t.match(/: (exécution du contrat|intérêt légitime|obligation légale)\./g)).toHaveLength(5);
  });
});
