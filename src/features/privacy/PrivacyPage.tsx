import './privacy.css';

/**
 * Politique de confidentialité publique de KnowDesk.
 *
 * Accessible sans authentification via `/privacy`. Le Chrome Web Store et Edge Add-ons comparent la
 * fiche de l'extension à ce texte : il dit ce que l'extension garde. Il ne cite que les fonctions
 * servies aux clients ; une fonction masquée (`DISABLED_MODULES` du back) y revient avec sa
 * réactivation.
 */
export function PrivacyPage() {
  return (
    <div className="privacy-page">
      <header className="privacy-page__header">
        <h1 className="privacy-page__title">Politique de confidentialité</h1>
        <p className="privacy-page__subtitle">
          Dernière mise à jour : 12 décembre 2026
        </p>
      </header>

      <section className="privacy-page__section">
        <h2>1. Qui sommes-nous</h2>
        <p>
          KnowDesk est un service SaaS de base de connaissance pour équipes
          service client, édité par Brieuc Langlois. L'application est
          accessible sur <strong>app.knowdesk.fr</strong> ainsi que via
          l'extension « KnowDesk Search » pour les navigateurs Chrome et Edge.
        </p>
        <p>
          Pour toute question concernant cette politique, contactez-nous à
          {' '}<a href="mailto:contact@knowdesk.fr">contact@knowdesk.fr</a>.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>2. Données collectées via l'application web</h2>
        <p>Lors de votre utilisation d'<strong>app.knowdesk.fr</strong>, nous collectons :</p>
        <ul>
          <li><strong>Données de compte</strong> : e-mail, prénom, nom, organisation, rôle.</li>
          <li><strong>Contenu que vous créez</strong> : articles, FAQ, catégories, tags.</li>
          <li><strong>Données d'usage</strong> : recherches effectuées (avec leur texte), articles consultés, votes positifs ou négatifs sur les FAQ, ouvertures de l'application.</li>
          <li><strong>Données techniques</strong> : adresse IP, navigateur et système d'exploitation. L'adresse IP sert à la limitation du nombre de requêtes et à la sécurité ; elle est enregistrée, avec le navigateur, dans le journal d'audit des actions sensibles, conservé 365 jours.</li>
        </ul>
      </section>

      <section className="privacy-page__section">
        <h2>3. Données collectées via l'extension « KnowDesk Search »</h2>
        <p>
          L'extension affiche votre base de connaissance dans le panneau
          latéral du navigateur : recherche, réponse de l'IA, lecture des
          articles. Elle utilise la session ouverte sur app.knowdesk.fr.
        </p>
        <p>Ce que nous enregistrons :</p>
        <ul>
          <li>
            <strong>Recherches sans résultat ou sans clic</strong> : leur texte,
            le nombre de résultats, la date et votre compte. Les adresses
            e-mail et les numéros de téléphone sont masqués avant
            l'enregistrement. Ces recherches sont conservées 90 jours et
            visibles des administrateurs et des responsables de votre
            organisation. Elles servent à compléter la base. Le texte des autres
            recherches faites dans l'extension n'est pas enregistré.
          </li>
          <li>
            <strong>Consultations d'articles et de FAQ</strong> : le contenu
            ouvert, la version lue pour un article, la date et votre compte,
            pendant 90 jours.
          </li>
          <li>
            <strong>Événements d'usage</strong> : ouverture du panneau,
            recherche (sa longueur et le nombre de résultats, sans le texte),
            réponse de l'IA, clic sur un résultat, pendant 90 jours.
          </li>
        </ul>
        <p>Ce que l'extension utilise sur votre ordinateur :</p>
        <ul>
          <li>
            <strong>Cookies de session</strong> (<code>access_token</code> et{' '}
            <code>refresh_token</code>) du domaine <code>.knowdesk.fr</code> :
            le navigateur les envoie à api.knowdesk.fr pour vous reconnaître et
            prolonger votre session. L'extension ne les copie pas et ne les
            transmet à personne d'autre.
          </li>
          <li>
            <strong>Votre recherche en cours</strong> et ses résultats, gardés
            jusqu'à la fermeture du navigateur ou à votre déconnexion.
          </li>
        </ul>
        <p>
          L'extension <strong>ne collecte aucune donnée</strong> sur les sites
          que vous visitez : elle ne lit ni le contenu des pages, ni votre
          historique, ni vos onglets. Elle n'a accès qu'aux adresses et aux
          cookies de <code>knowdesk.fr</code>.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>4. Réponses de l'IA</h2>
        <p>
          Si votre organisation utilise les réponses de l'IA, le texte de votre
          recherche et des extraits de votre base sont envoyés à Mistral AI pour
          rédiger la réponse, depuis l'application web comme depuis l'extension.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>5. Finalités du traitement</h2>
        <ul>
          <li>Fourniture du service de base de connaissance (création, consultation, recherche, IA).</li>
          <li>Amélioration de la base de votre organisation : repérer les recherches qui n'aboutissent pas et les articles consultés.</li>
          <li>Sécurité (limitation du nombre de requêtes, journal d'audit des actions sensibles).</li>
          <li>Communication transactionnelle (invitation, vérification de l'adresse e-mail, réinitialisation du mot de passe, commentaires de relecture).</li>
        </ul>
        <p>
          Ces données ne sont ni vendues, ni utilisées pour de la publicité.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>6. Sous-traitants</h2>
        <p>Pour fournir le service, KnowDesk s'appuie sur :</p>
        <ul>
          <li><strong>Railway</strong> (hébergement de l'application, de la base PostgreSQL et de Redis) — région Union européenne.</li>
          <li><strong>Cloudflare R2</strong> (stockage des fichiers) — juridiction Union européenne.</li>
          <li><strong>Mistral AI</strong> (réponses de l'IA, contrôle de la qualité des articles, lecture des documents importés) — traitement dans l'Union européenne.</li>
          <li><strong>Meilisearch</strong> (indexation de la recherche), auto-hébergé sur Railway avec l'application.</li>
          <li><strong>Vercel</strong> (hébergement de l'interface web).</li>
          <li><strong>Resend</strong> (envoi d'e-mails transactionnels).</li>
          <li><strong>Sentry</strong> (suivi des erreurs) — données personnelles masquées avant envoi (e-mails, IBAN, cartes, téléphones).</li>
        </ul>
      </section>

      <section className="privacy-page__section">
        <h2>7. Vos droits (RGPD)</h2>
        <p>Vous pouvez à tout moment :</p>
        <ul>
          <li>Accéder à vos données (page « Mon compte »).</li>
          <li>Modifier vos données (page « Mon compte »).</li>
          <li>Demander la suppression de votre compte et des données associées, par e-mail à contact@knowdesk.fr.</li>
          <li>Exporter vos données dans un format réutilisable (sur demande à contact@knowdesk.fr).</li>
          <li>Désinstaller l'extension à tout moment : plus rien n'est alors enregistré depuis l'extension, et les données déjà enregistrées sont effacées au bout de 90 jours.</li>
        </ul>
        <p>
          Pour toute réclamation, vous pouvez également saisir la CNIL.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>8. Conservation des données</h2>
        <ul>
          <li><strong>Compte utilisateur</strong> : conservé tant que le compte est actif.</li>
          <li><strong>Données d'usage</strong> (recherches, consultations, événements de l'application web et de l'extension) : 90 jours, suppression automatique.</li>
          <li><strong>Journal d'audit</strong> (dont l'adresse IP et le navigateur) : 365 jours, suppression automatique.</li>
          <li><strong>Session</strong> : 30 jours après votre dernière utilisation, ou jusqu'à votre déconnexion.</li>
        </ul>
      </section>

      <section className="privacy-page__section">
        <h2>9. Modifications de cette politique</h2>
        <p>
          KnowDesk peut être amené à modifier cette politique. La date de
          dernière mise à jour est affichée en haut de la page. Les
          changements significatifs seront notifiés aux administrateurs des
          organisations par e-mail.
        </p>
      </section>
    </div>
  );
}
