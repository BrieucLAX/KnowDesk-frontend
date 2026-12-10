import React, { useId, useState } from 'react';
import { Button } from '../../../../shared/components/ui/Button';
import { Input } from '../../../../shared/components/ui/Input';
import { Select } from '../../../../shared/components/ui/Select';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { onboardingApi } from '../../api/onboardingApi';
import { localeLabel, zendeskCountsLine, type BaseImportState, type ZendeskPreview } from '../../lib/baseImport';

interface ZendeskImportProps {
  projectId: string;
  /** Une base est déjà importée : l'importer depuis Zendesk la remplace (confirmé par la page). */
  replacing: boolean;
  /** L'import est parti : l'état rendu par le back (récupération en cours). */
  onStarted: (state: BaseImportState) => void;
  onConfirmReplace: (run: () => void) => void;
}

/**
 * « Importer depuis Zendesk » (KD-20 lot 2, US 7, KD-27) : sous-domaine, identifiant et clé secrète
 * d'un client OAuth que l'administrateur Zendesk crée pour l'occasion (décision du porteur du
 * 10/12 : Zendesk ne délivre plus de jeton d'API), puis « Se connecter » montre l'aperçu
 * (catégories, sections, articles publiés, langue) ; « Importer » lance l'import. La clé secrète
 * n'est gardée que dans ce formulaire, jamais réaffichée, et oubliée dès que l'import part.
 */
export function ZendeskImport({ projectId, replacing, onStarted, onConfirmReplace }: ZendeskImportProps) {
  const base = useId();
  const [subdomain, setSubdomain] = useState('');
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [preview, setPreview] = useState<ZendeskPreview | null>(null);
  const [busy, setBusy] = useState<'connect' | 'import' | null>(null);
  const [error, setError] = useState('');

  const filled = subdomain.trim() !== '' && clientId.trim() !== '' && secret.trim() !== '';
  const creds = () => ({ subdomain: subdomain.trim(), clientId: clientId.trim(), clientSecret: secret.trim() });

  const connect = async (locale?: string) => {
    if (!filled) { setError('Renseignez le sous-domaine, l\'identifiant et la clé secrète du client OAuth.'); return; }
    setBusy('connect');
    setError('');
    try {
      setPreview(await onboardingApi.previewZendesk(projectId, { ...creds(), ...(locale ? { locale } : {}) }));
    } catch (err) {
      setPreview(null);
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const start = async () => {
    if (!preview) return;
    setBusy('import');
    setError('');
    try {
      const state = await onboardingApi.startZendesk(projectId, { ...creds(), locale: preview.locale });
      // La clé secrète n'a plus rien à faire ici : KnowDesk la garde chiffrée jusqu'à la fin de l'import.
      setSecret('');
      setPreview(null);
      onStarted(state);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { set(e.target.value); setPreview(null); setError(''); };
  const empty = preview !== null && preview.counts.articles === 0;

  return (
    <section className="zd" aria-labelledby={`${base}-title`}>
      <h2 id={`${base}-title`} className="zd__title">Importer depuis Zendesk</h2>
      <p className="obp-muted">
        KnowDesk lit votre centre d'aide Zendesk Guide, sans rien y modifier, et reprend ses articles publiés. L'import est fait une
        seule fois : aucune synchronisation ensuite.
      </p>
      <form className="zd__form" onSubmit={e => { e.preventDefault(); void connect(); }}>
        <Input id={`${base}-sub`} label="Sous-domaine Zendesk" placeholder="monentreprise" value={subdomain} onChange={edit(setSubdomain)}
          helperText="La partie avant « .zendesk.com » dans l'adresse de votre Zendesk." autoComplete="off" />
        <Input id={`${base}-client`} label="Identifiant du client OAuth" value={clientId} onChange={edit(setClientId)}
          helperText="Le champ « Identifiant » du client OAuth, dans Zendesk." autoComplete="off" />
        <Input id={`${base}-secret`} label="Clé secrète" type="password" value={secret} onChange={edit(setSecret)} autoComplete="new-password"
          helperText="Gardée chiffrée le temps de l'import, puis effacée. Elle n'est jamais réaffichée." />
        <details className="zd__help">
          <summary>Comment créer le client OAuth dans Zendesk ?</summary>
          <p className="obp-muted">À faire par un administrateur de Zendesk, connecté avec son propre compte : KnowDesk lira le centre d'aide en son nom.</p>
          <ol>
            <li>Ouvrez le Centre d'administration (l'icône en forme d'engrenage), puis « Applications et intégrations » › « API » › « Clients OAuth ».</li>
            <li>Cliquez sur « Ajouter un client OAuth ».</li>
            <li>« Nom » : par exemple « KnowDesk — import ». « Identifiant » se remplit tout seul : copiez-le dans le champ ci-dessus.</li>
            <li>« Type de client » : choisissez « Confidentiel ».</li>
            <li>« URL de redirection » : rien à mettre ; si Zendesk en exige une, indiquez https://app.knowdesk.fr.</li>
            <li>Autorisations (portées) : cochez seulement « Lecture » du Help Center (hc:read). KnowDesk ne modifie rien.</li>
            <li>Cliquez sur « Enregistrer » : la « Clé secrète » s'affiche en entier une seule fois. Copiez-la tout de suite dans le champ ci-dessus.</li>
          </ol>
          <p className="obp-muted">
            Le centre d'aide (Guide) doit être activé dans votre Zendesk. Une fois l'import terminé, vous pouvez supprimer ce client OAuth
            dans Zendesk : KnowDesk n'en a plus besoin.
          </p>
        </details>
        <div className="zd__row">
          <Button type="submit" variant="secondary" size="md" loading={busy === 'connect'} disabled={busy !== null}>Se connecter</Button>
        </div>
      </form>

      {error && <p className="obp-alert" role="alert">{error}</p>}

      {preview && (
        <div className="zd__preview" aria-live="polite">
          <p className="zd__counts"><strong>{zendeskCountsLine(preview.counts)}</strong> publiés dans « {preview.subdomain}.zendesk.com »</p>
          {preview.counts.drafts > 0 && (
            <p className="obp-muted">
              {preview.counts.drafts > 1 ? `${preview.counts.drafts} brouillons ne seront pas importés` : '1 brouillon ne sera pas importé'}, ni les articles archivés.
            </p>
          )}
          {preview.locales.length > 1 && (
            <div className="field">
              <label htmlFor={`${base}-locale`} className="field-label">Langue à importer</label>
              <Select id={`${base}-locale`} size="lg" value={preview.locale} disabled={busy !== null}
                onChange={e => { void connect(e.target.value); }}>
                {preview.locales.map(l => <option key={l} value={l}>{localeLabel(l)}</option>)}
              </Select>
            </div>
          )}
          {empty && <p className="obp-alert" role="status">Aucun article publié dans cette langue : rien à importer.</p>}
          <div className="zd__row">
            <Button variant="primary" size="md" loading={busy === 'import'} disabled={busy !== null || empty}
              onClick={() => (replacing ? onConfirmReplace(() => { void start(); }) : void start())}>
              Importer {preview.counts.articles > 1 ? `les ${preview.counts.articles} articles` : 'l\'article'}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
