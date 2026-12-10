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
 * « Importer depuis Zendesk » (KD-20 lot 2, US 7, KD-27) : sous-domaine, adresse de l'agent, jeton
 * d'API, puis « Se connecter » montre l'aperçu (catégories, sections, articles publiés, langue) ;
 * « Importer » lance l'import. Le jeton n'est gardé que dans ce formulaire, jamais réaffiché, et
 * oublié dès que l'import part.
 */
export function ZendeskImport({ projectId, replacing, onStarted, onConfirmReplace }: ZendeskImportProps) {
  const base = useId();
  const [subdomain, setSubdomain] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<ZendeskPreview | null>(null);
  const [busy, setBusy] = useState<'connect' | 'import' | null>(null);
  const [error, setError] = useState('');

  const filled = subdomain.trim() !== '' && email.trim() !== '' && token.trim() !== '';
  const creds = () => ({ subdomain: subdomain.trim(), email: email.trim(), token: token.trim() });

  const connect = async (locale?: string) => {
    if (!filled) { setError('Renseignez le sous-domaine, l\'adresse e-mail de l\'agent et le jeton d\'API.'); return; }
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
      // Le jeton n'a plus rien à faire ici : il est gardé chiffré par KnowDesk jusqu'à la fin de l'import.
      setToken('');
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
        <Input id={`${base}-email`} label="Adresse e-mail de l'agent" type="email" value={email} onChange={edit(setEmail)}
          helperText="L'agent à qui appartient le jeton." autoComplete="off" />
        <Input id={`${base}-token`} label="Jeton d'API" type="password" value={token} onChange={edit(setToken)} autoComplete="new-password"
          helperText="Gardé chiffré le temps de l'import, puis effacé. Il n'est jamais réaffiché." />
        <details className="zd__help">
          <summary>Comment créer un jeton d'API ?</summary>
          <ol>
            <li>Dans Zendesk, ouvrez le Centre d'administration, puis « Applications et intégrations » › « API » › « Jetons d'API ».</li>
            <li>Si l'accès par jeton est désactivé, activez-le dans les paramètres de l'API Zendesk.</li>
            <li>Cliquez sur « Ajouter un jeton d'API », donnez-lui un nom (par exemple « Import KnowDesk »), copiez-le et collez-le ici.</li>
          </ol>
          <p className="obp-muted">
            Zendesk donne au jeton les droits de l'agent qui le crée : choisissez un agent qui voit le centre d'aide. KnowDesk ne fait
            que lire. Une fois l'import terminé, vous pouvez supprimer le jeton dans Zendesk.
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
