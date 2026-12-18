import { useCallback, useEffect, useId, useState } from 'react';
import { Alert } from '../../../../shared/components/ui/Alert';
import { Button } from '../../../../shared/components/ui/Button';
import { Select } from '../../../../shared/components/ui/Select';
import { ApiError } from '../../../../shared/lib/apiClient';
import { getErrorMessage } from '../../../../shared/lib/apiErrors';
import { onboardingApi } from '../../api/onboardingApi';
import { localeLabel, type BaseImportState } from '../../lib/baseImport';
import {
  chosenCounts, QUOTA_WARNING, quotaShort, rememberZohoProject, zohoCountsLine, zohoDetailLine, zohoWarning,
  type ZohoImport as ZohoConnection, type ZohoPreview,
} from '../../lib/zoho';

interface ZohoImportProps {
  projectId:  string;
  /** La connexion du projet (rendue par `GET …/base`), null : aucune. */
  connection: ZohoConnection | null;
  /** Une base est déjà importée : l'importer depuis Zoho la remplace (confirmé par la page). */
  replacing:  boolean;
  /** L'import est parti, ou la connexion est fermée : l'état rendu par le back. */
  onState:    (state: BaseImportState) => void;
  onConfirmReplace: (run: () => void) => void;
  /** La connexion a été fermée par le back (accès retiré chez Zoho, connexion expirée) : relire l'état. */
  onReload:   () => void;
  /** Pour les tests : le départ vers Zoho. */
  navigate?:  (url: string) => void;
}

/**
 * « Importer depuis Zoho Desk » (KD-82, lot 3) : « Se connecter avec Zoho » envoie chez Zoho, qui
 * demande l'accord de la personne puis revient sur la page de retour (`ZohoReturnPage`). Une fois
 * connecté : l'organisation (s'il y en a plusieurs), les catégories (toutes par défaut), la langue
 * (seulement si la base en a plusieurs), les nombres et les avertissements, puis « Importer ».
 */
export function ZohoImport({ projectId, connection, replacing, onState, onConfirmReplace, onReload, navigate = url => window.location.assign(url) }: ZohoImportProps) {
  const base = useId();
  const [busy, setBusy] = useState<'connect' | 'preview' | 'import' | 'cancel' | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<ZohoPreview | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [locale, setLocale] = useState<string>('');
  const connected = connection?.status === 'connected';
  const zohoId = connected ? connection.id : null;

  const loadPreview = useCallback(async (org?: string) => {
    if (!zohoId) return;
    setBusy('preview');
    setError('');
    try {
      const data = await onboardingApi.previewZoho(projectId, { zohoId, ...(org ? { orgId: org } : {}) });
      setPreview(data);
      setOrgId(data.orgId);
      setChosen(new Set(data.rootCategories.map(r => r.id)));
      setLocale('');
    } catch (err) {
      setPreview(null);
      setError(getErrorMessage(err));
      if (err instanceof ApiError && ['ZOHO_AUTH', 'ZOHO_NOT_CONNECTED'].includes(err.code ?? '')) onReload();
    } finally {
      setBusy(null);
    }
  }, [projectId, zohoId, onReload]);

  useEffect(() => { if (zohoId) void loadPreview(); else setPreview(null); }, [zohoId, loadPreview]);

  const connect = async () => {
    setBusy('connect');
    setError('');
    try {
      const { authorizeUrl, state } = await onboardingApi.connectZoho(projectId);
      rememberZohoProject(state, projectId);
      navigate(authorizeUrl);
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!connection) return;
    setBusy('cancel');
    setError('');
    try {
      onState(await onboardingApi.cancelZoho(projectId, connection.id));
      setPreview(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const counts = preview ? chosenCounts(preview.rootCategories, chosen) : null;
  const total = preview ? preview.rootCategories.reduce((s, r) => s + r.articles, 0) : 0;

  const start = async () => {
    if (!zohoId || !orgId || !preview) return;
    setBusy('import');
    setError('');
    try {
      const all = chosen.size === preview.rootCategories.length;
      onState(await onboardingApi.startZoho(projectId, { zohoId, orgId, rootCategoryIds: all ? [] : [...chosen], locale: locale || null }));
      setPreview(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string) => setChosen(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const warning = counts ? zohoWarning(counts) : null;
  const detail = counts ? zohoDetailLine(counts) : null;
  const nothing = counts !== null && counts.articles === 0;

  return (
    <section className="zd" aria-labelledby={`${base}-title`}>
      <h2 id={`${base}-title`} className="zd__title">Importer depuis Zoho Desk</h2>
      {!connected ? (
        <>
          <p className="obp-muted">
            KnowDesk lit la base de connaissances de votre Zoho Desk, sans rien y modifier, et reprend tous ses articles. L'import est fait
            une seule fois : aucune synchronisation ensuite.
          </p>
          <p className="obp-muted">
            Vous allez être conduit chez Zoho pour autoriser KnowDesk à lire vos articles, puis ramené ici. Connectez-vous avec un compte
            Zoho Desk qui voit toute la base de connaissances. L'accès est retiré dès la fin de l'import.
          </p>
          <div className="zd__row">
            <Button variant="primary" size="md" loading={busy === 'connect'} disabled={busy !== null} onClick={() => { void connect(); }}>
              Se connecter avec Zoho
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="obp-muted">Vous êtes connecté à Zoho Desk. Choisissez ce que vous importez.</p>
          {busy === 'preview' && <p className="obp-muted" role="status">Lecture de votre base Zoho Desk…</p>}

          {preview && preview.organizations.length > 1 && (
            <div className="field">
              <label htmlFor={`${base}-org`} className="field-label">Organisation Zoho Desk</label>
              <Select id={`${base}-org`} size="lg" value={orgId ?? ''} disabled={busy !== null}
                onChange={e => { if (e.target.value) void loadPreview(e.target.value); }}>
                {orgId === null && <option value="">Choisissez une organisation</option>}
                {preview.organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </div>
          )}

          {preview && orgId && counts && (
            <div className="zd__preview" aria-live="polite">
              {preview.rootCategories.length > 1 && (
                <fieldset className="zo__roots">
                  <legend className="field-label">Catégories à importer</legend>
                  {preview.rootCategories.map(r => (
                    <label key={r.id} className="zo__root">
                      <input type="checkbox" checked={chosen.has(r.id)} disabled={busy !== null} onChange={() => toggle(r.id)} />
                      <span>{r.name}</span>
                      <span className="obp-muted">· {r.articles > 1 ? `${r.articles} articles` : `${r.articles} article`}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {preview.locales.length > 1 && (
                <div className="field">
                  <label htmlFor={`${base}-locale`} className="field-label">Langue à importer</label>
                  <Select id={`${base}-locale`} size="lg" value={locale} disabled={busy !== null} onChange={e => setLocale(e.target.value)}>
                    <option value="">Langue d'origine de chaque article</option>
                    {preview.locales.map(l => <option key={l} value={l}>{localeLabel(l)}</option>)}
                  </Select>
                  <p className="obp-muted">Une seule langue par article. Un article qui n'existe pas dans la langue choisie n'est pas importé.</p>
                </div>
              )}
              <p className="zd__counts"><strong>{zohoCountsLine(counts)}</strong></p>
              {detail && <p className="obp-muted">{detail}</p>}
              {warning && <Alert tone="warning">{warning}</Alert>}
              {quotaShort(preview.quota, counts.articles, total) && <Alert tone="warning">{QUOTA_WARNING}</Alert>}
              {nothing && <p className="obp-alert" role="status">Aucun article dans ces catégories : rien à importer.</p>}
              <div className="zd__row">
                <Button variant="primary" size="md" loading={busy === 'import'} disabled={busy !== null || nothing || chosen.size === 0}
                  onClick={() => (replacing ? onConfirmReplace(() => { void start(); }) : void start())}>
                  Importer {counts.articles > 1 ? `les ${counts.articles} articles` : 'l\'article'}
                </Button>
              </div>
            </div>
          )}

          <div className="zd__row">
            <button type="button" className="obp-link" disabled={busy !== null} onClick={() => { void cancel(); }}>
              Annuler la connexion à Zoho
            </button>
          </div>
        </>
      )}
      {error && <p className="obp-alert" role="alert">{error}</p>}
    </section>
  );
}
