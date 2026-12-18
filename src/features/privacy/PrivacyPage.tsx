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
          Dernière mise à jour : 18 décembre 2026
        </p>
      </header>

      <section className="privacy-page__section">
        <h2>1. Qui sommes-nous</h2>
        <p>
          KnowDesk est un service SaaS de base de connaissance pour équipes
          service client, édité par KnowDesk (société en cours de création),
          représentée par Brieuc Langlois. L'application est accessible sur <strong>app.knowdesk.fr</strong> ainsi que via
          l'extension « KnowDesk Search » pour les navigateurs Chrome et Edge.
        </p>
        <p>
          Pour toute question concernant cette politique, contactez-nous à
          {' '}<a href="mailto:brieuc@knowdesk.fr">brieuc@knowdesk.fr</a>.
        </p>
        <p>
          <strong>Notre rôle.</strong> Pour les contenus et les données des
          utilisateurs d'une organisation cliente, KnowDesk agit pour le compte
          de cette organisation : elle est responsable du traitement, et
          KnowDesk est son sous-traitant au sens du RGPD. Pour les comptes, la
          sécurité et la facturation, KnowDesk est responsable du traitement.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>2. Données collectées via l'application web</h2>
        <p>Lors de votre utilisation d'<strong>app.knowdesk.fr</strong>, nous collectons :</p>
        <ul>
          <li><strong>Données de compte</strong> : e-mail, prénom, nom, organisation, rôle.</li>
          <li><strong>Contenu que vous créez</strong> : articles, FAQ, catégories, tags.</li>
          <li>
            <strong>Connexion avec Google ou Microsoft</strong>, si vous la
            choisissez : Google ou Microsoft nous transmet un identifiant propre à
            votre compte, votre adresse e-mail et, selon le compte, votre nom et
            votre photo. Nous enregistrons seulement l'identifiant et l'adresse
            e-mail, pour reconnaître votre compte KnowDesk. Nous ne recevons ni
            votre mot de passe, ni l'accès à vos e-mails, contacts ou fichiers.
          </li>
          <li><strong>Données d'usage</strong> : articles consultés, votes positifs ou négatifs sur les FAQ et sur les réponses de l'IA (sans le texte de la question), ouvertures de l'application. Le texte de vos recherches n'est jamais enregistré avec votre compte : voir « Recherches » ci-dessous.</li>
          <li><strong>Données techniques</strong> : adresse IP, navigateur et système d'exploitation. L'adresse IP sert à la limitation du nombre de requêtes et à la sécurité ; elle est enregistrée, avec le navigateur, dans le journal d'audit des actions sensibles, conservé 365 jours.</li>
        </ul>
        <p>
          <strong>Recherches (application web, extension et réponse de l'IA).</strong>{' '}
          Pour aider votre organisation à compléter sa base, KnowDesk compte les
          recherches faites dans l'application web et dans l'extension, et les
          questions posées à la réponse de l'IA. Ce sont des compteurs qui ne sont
          rattachés à aucune personne : pour chaque jour, chaque source et chaque recherche, le nombre de
          recherches, le nombre de recherches sans résultat (pour la réponse de
          l'IA : sans réponse sûre) et le nombre de recherches sans article
          ouvert. Ni votre compte, ni votre nom, ni l'heure, ni votre adresse IP
          ne sont enregistrés avec ces compteurs : ils ne sont rattachés à aucun
          compte. Avant l'enregistrement, la recherche est mise en
          minuscules, et les adresses e-mail, numéros de téléphone, IBAN, numéros
          de carte bancaire et de sécurité sociale qu'elle contient sont masqués ;
          les noms et les adresses postales ne le sont pas : évitez d'en taper.
          Une recherche n'est comptée qu'une fois terminée, jamais lettre par
          lettre. Ces compteurs sont conservés 90 jours, puis effacés
          automatiquement. Seuls les administrateurs et les responsables de votre
          organisation les consultent, dans l'application ou depuis un assistant
          IA qu'ils ont eux-mêmes relié à KnowDesk (les recherches listées sont
          alors transmises à cet assistant) ; une recherche n'y apparaît qu'à
          partir de 2 occurrences sur la période choisie. Ils servent à repérer
          les sujets que votre base ne couvre pas ou qui sont difficiles à
          trouver.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>3. Données collectées via l'extension « KnowDesk Search »</h2>
        <p>
          L'extension affiche votre base de connaissance dans le panneau
          latéral du navigateur : recherche, réponse de l'IA, lecture des
          articles. Elle utilise la session ouverte sur app.knowdesk.fr. À son
          ouverture, elle demande aussi à app.knowdesk.fr le numéro de la
          dernière version, sans vous identifier.
        </p>
        <p>Ce que nous enregistrons :</p>
        <ul>
          <li>
            <strong>Recherches</strong> : comptées sans lien avec votre compte,
            comme dans l'application web (section 2, « Recherches »). Le texte de
            vos recherches n'est jamais enregistré avec votre compte.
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
          <li>
            <strong>Votre signalement en cours d'écriture</strong>, gardé jusqu'à
            son envoi, son annulation, votre déconnexion ou la fermeture du
            navigateur.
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
        <h2>4. Documents déposés pour créer ou mettre à jour une base</h2>
        <p>
          Vous pouvez déposer des documents dans un projet, dont des e-mails
          (.eml, .msg), ou importer une base existante : fichiers Markdown,
          export Notion, centre d'aide Zendesk ou Zoho Desk.
        </p>
        <p>Ce que nous gardons, et où :</p>
        <ul>
          <li>
            <strong>Vos fichiers</strong> (documents déposés, fichier de la base
            importée) : dans un espace de stockage privé chez Cloudflare R2, sans
            adresse publique.
          </li>
          <li>
            <strong>E-mails déposés</strong> : le fichier de l'e-mail, avec ce
            qu'il contient : l'expéditeur, les destinataires et leurs adresses,
            les signatures et les messages cités ou transférés, qui sont des
            données de personnes qui n'utilisent pas forcément KnowDesk. Un
            e-mail Outlook (.msg) est gardé au format .eml, sans le contenu de ses
            pièces jointes ; chaque pièce jointe d'un format accepté est gardée
            comme un document à part.
          </li>
          <li>
            <strong>Ce que nous en tirons</strong> (texte importé, analyse,
            questions, vos réponses, plan, articles rédigés) : dans notre base de
            données, chez Railway.
          </li>
          <li>
            <strong>Images d'une base importée et pièces jointes Zendesk</strong> :
            chez Cloudflare R2, dans l'espace qui sert aussi les images des
            articles. Chacune a une adresse web aléatoire, qui s'ouvre sans
            connexion pour qui la connaît.
          </li>
          <li>
            <strong>Accès Zendesk et Zoho Desk</strong> : l'identifiant et la clé
            secrète Zendesk, ou l'autorisation Zoho, sont gardés chiffrés pendant
            l'import, puis effacés dès qu'il se termine, réussi ou non ;
            l'autorisation Zoho est aussi révoquée auprès de Zoho. Nous gardons le
            nom ou l'adresse de votre centre d'aide et le bilan de l'import.
            L'aperçu avant l'import n'enregistre rien.
          </li>
        </ul>
        <p>
          Pour l'analyse, le texte de vos documents, et leurs images quand il
          faut les lire, sont envoyés à Mistral AI. Les fichiers temporaires de
          l'analyse sont effacés à sa fin. Pour un e-mail, KnowDesk retire avant
          l'envoi l'expéditeur, les destinataires et les signatures qu'il
          reconnaît. Une signature qu'il ne reconnaît pas, un prénom ou un nom
          écrit dans le corps d'un message, ainsi que les adresses et numéros
          cités dans le corps, restent dans le texte envoyé.
        </p>
        <p>Combien de temps :</p>
        <ul>
          <li>
            <strong>Documents déposés (e-mails et pièces jointes compris) et fichier d'une base importée</strong> :
            effacés automatiquement 30 jours après la validation ou la
            publication de votre base, et au plus tard 90 jours après la dernière
            analyse du projet. Ce qu'aucune analyse n'a lu est effacé 90 jours
            après son dépôt. Après une période de test, ces fichiers sont effacés au
            plus tard 30 jours après sa fin. Si un traitement est en cours,
            l'effacement attend qu'il se termine.
          </li>
          <li>
            <strong>Images d'une base importée et pièces jointes Zendesk</strong> :
            effacées 30 jours après la publication de votre base. Celles
            qu'utilisent vos articles y ont été copiées et restent avec eux. Tant
            que la base n'est pas publiée, elles font partie du projet et sont
            gardées avec lui.
          </li>
          <li>
            <strong>Ce que vous construisez à partir de vos documents</strong>
            {' '}(analyse, réponses, plan, articles rédigés, base de
            connaissance) : conservé tant que votre compte est actif, ou jusqu'à
            votre demande de suppression.
          </li>
          <li>
            <strong>Fichier déposé avec « Importer un document »</strong>, dans
            la base de connaissance : effacé dès la fin de l'import, réussi ou
            non. Pendant l'import, il est dans le même espace que les images.
          </li>
        </ul>
        <p>Comment les effacer :</p>
        <ul>
          <li>
            <strong>Vous-même</strong> : retirez un document tant qu'aucune
            analyse ne l'a utilisé ; importez une autre base à la place de la
            précédente, tant que son plan n'est pas validé et qu'elle n'a pas
            été analysée ; ou changez de
            parcours : après votre confirmation, tout ce que le projet a importé
            est effacé.
          </li>
          <li>
            <strong>Sur demande</strong> à brieuc@knowdesk.fr : nous supprimons un
            projet, ou tous ceux de votre organisation, avec leurs fichiers,
            leurs images et tout ce que nous en avons tiré. Pour toute
            l'organisation, nous supprimons aussi ce que KnowDesk a créé dans
            votre base à partir de vos documents : articles, catégories, FAQ,
            synonymes et tags. Ce que vous y avez ajouté vous-même est gardé.
            Nous conservons une trace de la suppression, sans aucun contenu.
          </li>
        </ul>
      </section>

      <section className="privacy-page__section">
        <h2>5. Signalements</h2>
        <p>
          Depuis l'application web ou l'extension, vous pouvez signaler un
          problème dans un article. Depuis l'extension, vous pouvez aussi
          signaler une question restée sans réponse.
        </p>
        <p>Ce que nous gardons :</p>
        <ul>
          <li>
            <strong>Problème dans un article</strong> : l'article et la version
            lue, le type de problème et votre commentaire.
          </li>
          <li>
            <strong>Réponse manquante</strong> : la question du client et votre
            recherche.
          </li>
          <li>
            <strong>Dans les deux cas</strong> : votre nom, les dates, la personne
            qui prend le signalement en charge, sa réponse et l'article corrigé.
          </li>
        </ul>
        <p>
          Les adresses e-mail et les numéros de téléphone que vous écrivez dans un
          signalement sont masqués avant l'enregistrement. Les noms ne le sont
          pas.
        </p>
        <p>
          <strong>Qui les voit</strong> : les administrateurs et les responsables
          de votre organisation. Ils sont prévenus dans l'application web et, s'il
          y a eu des signalements la veille, par un e-mail à 8 h. Cet e-mail donne
          leur nombre et un lien, jamais leur contenu.
        </p>
        <p>
          <strong>Ce que vous voyez</strong> : vos propres signalements, dans
          l'extension, et jamais ceux de vos collègues si vous n'êtes ni
          administrateur ni responsable. Vous y lisez leur statut, le prénom de
          la personne qui s'en occupe, sa réponse et l'article corrigé.
        </p>
        <p>
          <strong>Quand l'un d'eux est traité ou clôturé</strong>, vous recevez
          une notification dans l'extension : un nombre sur la cloche. Elle
          garde le statut, sa date et le moment où vous l'avez lue, jamais le
          texte de la réponse. Vous ne recevez ni e-mail, ni notification du navigateur.
        </p>
        <p>
          <strong>Combien de temps</strong> : signalements et notifications, tant
          que votre organisation est cliente de KnowDesk.
        </p>
        <p>
          <strong>Pièces jointes des demandes</strong> : une personne qui met à
          jour les articles peut joindre un fichier PDF ou Word à une demande
          qu'elle crée. Nous gardons ce fichier, avec son nom et sa taille, dans un
          espace de stockage privé chez Cloudflare R2, dans l'Union européenne ;
          seuls les membres de votre organisation qui traitent les demandes le
          téléchargent, par un lien valable 5 minutes. Il est effacé
          automatiquement 90 jours après la clôture de la demande, qui reste,
          sans le fichier.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>6. Réponses de l'IA</h2>
        <p>
          Si votre organisation utilise les réponses de l'IA, le texte de votre
          recherche et des extraits de votre base sont envoyés à Mistral AI pour
          rédiger la réponse, depuis l'application web comme depuis l'extension.
        </p>
        <p>
          <strong>Résumé des articles (« L'essentiel »)</strong> : à chaque
          publication d'un article, son texte, partie réservée aux conseillers
          comprise, est envoyé à Mistral AI pour rédiger son résumé de 3 phrases
          au plus. Rien d'autre n'est envoyé : ni le titre, ni le nom de votre
          organisation, ni aucune donnée sur les personnes. Le résumé est gardé
          avec l'article, tant que l'article existe ; administrateurs et
          responsables peuvent le modifier ou le retirer.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>7. Finalités et bases légales</h2>
        <ul>
          <li><strong>Fournir le service</strong> (connexion, création, consultation, recherche, IA, analyse des documents déposés) : exécution du contrat.</li>
          <li><strong>Envoyer les e-mails du service</strong> (invitation, vérification de l'adresse e-mail, réinitialisation du mot de passe, fin d'une analyse, commentaires de relecture, nombre de signalements de la veille) : exécution du contrat.</li>
          <li><strong>Améliorer la base de votre organisation</strong> (compter, sans les rattacher à un compte, les recherches qui n'aboutissent pas, repérer les articles consultés, traiter les signalements) : intérêt légitime.</li>
          <li><strong>Assurer la sécurité</strong> (limitation du nombre de requêtes, journal d'audit des actions sensibles, suivi des erreurs) : intérêt légitime.</li>
          <li><strong>Facturer</strong>, si une facturation s'applique : obligation légale.</li>
        </ul>
        <p>
          Ces données ne sont ni vendues, ni utilisées pour de la publicité.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>8. Sous-traitants</h2>
        <p>Pour fournir le service, KnowDesk s'appuie sur :</p>
        <ul>
          <li><strong>Railway</strong> (hébergement de l'application, de la base PostgreSQL et de Redis) — région Union européenne.</li>
          <li><strong>Cloudflare R2</strong> (stockage des fichiers) — juridiction Union européenne.</li>
          <li><strong>Mistral AI</strong> (réponses de l'IA, résumé des articles publiés, contrôle de la qualité des articles, lecture des documents importés) — traitement dans l'Union européenne.</li>
          <li><strong>Meilisearch</strong> (indexation de la recherche), auto-hébergé sur Railway avec l'application.</li>
          <li><strong>Vercel</strong> (hébergement de l'interface web).</li>
          <li><strong>Resend</strong> (envoi d'e-mails transactionnels).</li>
          <li><strong>Sentry</strong> (suivi des erreurs) — données personnelles masquées avant envoi (e-mails, IBAN, cartes, téléphones).</li>
          <li><strong>Google</strong> et <strong>Microsoft</strong> (connexion avec un compte Google ou Microsoft) — seulement si vous choisissez ce mode de connexion.</li>
        </ul>
        <p>
          <strong>Transferts hors de l'Union européenne.</strong> Railway,
          Cloudflare, Vercel, Resend, Sentry, Google et Microsoft sont des
          sociétés américaines.
          Voici ce qu'elles reçoivent :
        </p>
        <ul>
          <li><strong>Railway</strong> : l'ensemble des données du service, hors fichiers. Elles sont hébergées dans l'Union européenne.</li>
          <li><strong>Cloudflare</strong> : les fichiers et les images. Ils sont hébergés dans l'Union européenne.</li>
          <li><strong>Vercel</strong> : l'adresse IP, le navigateur et l'adresse des pages demandées, dans ses journaux techniques. Le contenu de votre base et vos recherches n'y passent pas : l'interface les échange directement avec api.knowdesk.fr.</li>
          <li><strong>Resend</strong> : l'adresse e-mail du destinataire et le contenu de l'e-mail. Il peut citer le nom de votre organisation ou d'un projet et le titre d'un article, jamais le texte d'un document ou d'un article.</li>
          <li><strong>Sentry</strong> : des rapports d'erreur techniques (message d'erreur, partie du programme, page ou service concerné, navigateur). Les cookies, le contenu des requêtes et le texte des recherches en sont retirés. Les rapports d'erreur du serveur sont stockés dans l'Union européenne (Allemagne).</li>
          <li><strong>Google</strong> et <strong>Microsoft</strong> : rien tant que vous ne cliquez pas sur « Continuer avec Google » ou « Continuer avec Microsoft ». Si vous cliquez, votre navigateur contacte la société choisie : elle reçoit votre adresse IP, votre navigateur et le fait que vous vous connectez à KnowDesk.</li>
        </ul>
        <p>
          Ces transferts sont encadrés par les clauses contractuelles types de la
          Commission européenne prévues par le contrat de chaque prestataire.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>9. Vos droits (RGPD)</h2>
        <p>Vous pouvez à tout moment :</p>
        <ul>
          <li>Accéder à vos données (page « Mon compte »).</li>
          <li>Modifier vos données (page « Mon compte »).</li>
          <li>Demander la suppression de votre compte et des données associées, par e-mail à brieuc@knowdesk.fr.</li>
          <li>Exporter vos données dans un format réutilisable (sur demande à brieuc@knowdesk.fr).</li>
          <li>Les compteurs de recherches ne sont rattachés à aucun compte : ils ne peuvent être ni consultés ni effacés au nom d'une personne, et disparaissent au bout de 90 jours.</li>
          <li>Désinstaller l'extension à tout moment : plus rien n'est alors enregistré depuis l'extension, et les données déjà enregistrées sont effacées au bout de 90 jours, sauf vos signalements (section 5).</li>
        </ul>
        <p>
          Pour toute réclamation, vous pouvez également saisir la CNIL.
        </p>
      </section>

      <section className="privacy-page__section">
        <h2>10. Conservation des données</h2>
        <ul>
          <li><strong>Compte utilisateur</strong> : conservé tant que le compte est actif.</li>
          <li><strong>Données d'usage</strong> (consultations, votes, événements de l'application web et de l'extension) : 90 jours, suppression automatique.</li>
          <li><strong>Compteurs des recherches</strong> : 90 jours, suppression automatique.</li>
          <li><strong>Documents déposés et bases importées</strong> : voir la section 4.</li>
          <li><strong>Signalements</strong> : tant que votre organisation est cliente.</li>
          <li><strong>Pièces jointes des demandes</strong> : 90 jours après la clôture de la demande, suppression automatique.</li>
          <li><strong>Journal d'audit</strong> (dont l'adresse IP et le navigateur) : 365 jours, suppression automatique.</li>
          <li><strong>Session</strong> : 30 jours après votre dernière utilisation, ou jusqu'à votre déconnexion.</li>
        </ul>
      </section>

      <section className="privacy-page__section">
        <h2>11. Modifications de cette politique</h2>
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
