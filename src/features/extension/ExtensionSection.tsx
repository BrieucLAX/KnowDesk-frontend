import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Button } from '../../shared/components/ui/Button';
import { Skeleton } from '../../shared/components/ui/Skeleton';
import { useToast } from '../../shared/lib/useToast';
import { browserOf, downloadUrl, fetchVersion } from './lib/extension';
import './ExtensionSection.css';

/**
 * « Extension navigateur » (Mon compte, KD-51), pour une organisation qui a le module `knowledge`
 * (`AccountPage`) : le paquet de `public/extension/` et son installation à la main, en attendant les
 * magasins de Chrome et d'Edge (KD-52).
 */
export function ExtensionSection() {
  const toast = useToast();
  const browser = browserOf(navigator.userAgent);
  const [version, setVersion] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setVersion(await fetchVersion());
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(browser.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('La copie a échoué. Sélectionnez l\'adresse, puis copiez-la.');
    }
  };

  return (
    <section className="account-section" aria-labelledby="extension-title">
      <div className="account-section__header">
        <h2 id="extension-title" className="account-section__title">Extension navigateur</h2>
        <p className="account-section__desc">
          Consultez votre base de connaissance dans un panneau latéral, sans quitter la page en cours. Pour Chrome et Edge.
        </p>
      </div>

      <div className="extension">
        {version && (
          <div className="extension__download">
            <a className="btn btn-primary btn-md" href={downloadUrl(version)} download>
              <span className="btn-icon"><Download size={16} /></span>Télécharger l'extension
            </a>
            <span className="extension__version">Version {version}</span>
          </div>
        )}
        {!version && !loadFailed && (
          <div aria-busy="true" aria-label="Chargement de la version disponible">
            <Skeleton className="extension__skeleton" />
          </div>
        )}
        {loadFailed && (
          <div className="extension__error" role="alert">
            <p>La version disponible n'a pas pu être chargée.</p>
            <Button variant="secondary" onClick={load}>Réessayer</Button>
          </div>
        )}

        <ol className="extension__steps">
          <li>Décompressez le fichier dans un dossier que vous garderez : ne le supprimez pas et ne le déplacez pas ensuite.</li>
          <li>
            Ouvrez <code className="extension__address">{browser.address}</code> dans un nouvel onglet et activez {browser.developerMode}.
            <div className="extension__copy">
              <Button variant="secondary" size="sm" onClick={copy} leftIcon={copied ? <Check size={16} /> : <Copy size={16} />}>
                {copied ? 'Adresse copiée' : 'Copier l\'adresse'}
              </Button>
            </div>
            <span className="extension__status" role="status">{copied ? 'Adresse copiée.' : ''}</span>
          </li>
          <li>Cliquez sur « {browser.loadLabel} » et choisissez le dossier.</li>
          <li>
            Épinglez l'icône KnowDesk (menu en forme de pièce de puzzle), puis cliquez dessus : le panneau s'ouvre. Si vous êtes connecté ici, vous l'êtes aussi dans l'extension.
          </li>
        </ol>

        <ul className="extension__notes">
          <li>Mettre à jour : téléchargez la nouvelle version, remplacez le contenu du dossier, puis cliquez sur « {browser.reloadLabel} » sur la carte KnowDesk.</li>
          <li>Si le navigateur propose de désactiver les extensions en mode développeur, choisissez de les garder.</li>
          <li>Si votre poste ne permet pas le mode développeur, contactez votre service informatique. Une version installable depuis le magasin de votre navigateur arrivera plus tard.</li>
        </ul>
      </div>
    </section>
  );
}
