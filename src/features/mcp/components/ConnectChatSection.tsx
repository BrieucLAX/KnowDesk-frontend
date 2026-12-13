import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Unplug } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { ConfirmDialog } from '../../../shared/components/ui/ConfirmDialog';
import { Skeleton } from '../../../shared/components/ui/Skeleton';
import { useToast } from '../../../shared/lib/useToast';
import { mcpApi, type ConnectedApp } from '../api/mcpApi';
import { CONSENT_TEXT, MCP_URL, connectedAppRights, consentProblem, formatDay } from '../lib/consent';
import './ConnectChatSection.css';

/**
 * « Connecter à votre chat » (Mon compte), seulement pour une organisation qui a la fonction `mcp`
 * (`AccountPage`) : l'adresse du serveur MCP, le mode d'emploi de Claude et de Le Chat, et les
 * applications connectées de l'utilisateur, avec leur déconnexion (`/oauth/grants`).
 *
 * Libellés des chats relevés le 2026-12-02 dans leur aide officielle : Claude, article
 * « Premiers pas avec les connecteurs personnalisés » (support.claude.com, page française) ;
 * Le Chat, devenu Vibe, page « MCP connectors » (docs.mistral.ai, en anglais seulement).
 */
export function ConnectChatSection() {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [toDisconnect, setToDisconnect] = useState<ConnectedApp | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setApps(await mcpApi.listApps());
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('La copie a échoué. Sélectionnez l\'adresse, puis copiez-la.');
    }
  };

  const disconnect = async () => {
    if (!toDisconnect) return;
    setDisconnecting(true);
    try {
      await mcpApi.disconnect(toDisconnect.id);
      setApps(list => (list ?? []).filter(a => a.id !== toDisconnect.id));
      toast.success(`${toDisconnect.clientName} est déconnecté.`);
      setToDisconnect(null);
    } catch (err) {
      const problem = consentProblem(err);
      toast.error(problem === 'notFound'
        ? 'Cette application était déjà déconnectée.'
        : problem === 'network' ? CONSENT_TEXT.network : 'La déconnexion a échoué. Réessayez dans quelques instants.');
      if (problem === 'notFound') { setToDisconnect(null); void load(); }
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <section className="account-section" aria-labelledby="connect-chat-title">
      <div className="account-section__header">
        <h2 id="connect-chat-title" className="account-section__title">Connecter à votre chat</h2>
        <p className="account-section__desc">
          Interrogez votre base de connaissance depuis Claude ou Le Chat, avec votre propre compte. Votre chat lit les articles auxquels vous avez accès et, si votre rôle le permet, crée des brouillons que vous relisez et publiez vous-même dans KnowDesk. Il ne publie jamais.
        </p>
      </div>

      <div className="connect-chat">
        <div className="connect-chat__field">
          <label htmlFor="mcp-url" className="connect-chat__label">Adresse du connecteur</label>
          <div className="connect-chat__url-row">
            <input id="mcp-url" className="connect-chat__url" value={MCP_URL} readOnly onFocus={e => e.currentTarget.select()} />
            <Button variant="secondary" onClick={copy} leftIcon={copied ? <Check size={16} /> : <Copy size={16} />}>
              {copied ? 'Copiée' : 'Copier'}
            </Button>
          </div>
          <span className="connect-chat__status" role="status">{copied ? 'Adresse copiée.' : ''}</span>
        </div>

        <ol className="connect-chat__steps">
          <li>
            <strong>Claude</strong> : dans « Personnaliser &gt; Connecteurs », cliquez sur « + Ajouter », puis « Ajouter un connecteur personnalisé », et collez cette adresse. Sur un plan Team ou Enterprise, un propriétaire l'ajoute d'abord dans « Paramètres de l'organisation &gt; Connecteurs ».
          </li>
          <li>
            <strong>Le Chat</strong> (Mistral, désormais Vibe) : sur la page « Connectors », cliquez sur « + Add Connector », ouvrez l'onglet « Custom MCP Connector » et collez cette adresse dans « Server URL ».
          </li>
          <li>Votre chat ouvre ensuite KnowDesk : vérifiez la demande, puis cliquez sur « Autoriser ».</li>
        </ol>
      </div>

      <div className="connect-chat__apps">
        <h3 className="connect-chat__apps-title">Applications connectées</h3>
        {apps === null && !loadFailed && (
          <div aria-busy="true" aria-label="Chargement des applications connectées">
            <Skeleton className="connect-chat__skeleton" />
          </div>
        )}
        {loadFailed && (
          <div className="connect-chat__error">
            <p role="alert">La liste n'a pas pu être chargée. Vérifiez votre connexion, puis réessayez.</p>
            <Button variant="secondary" size="sm" onClick={() => { void load(); }}>Réessayer</Button>
          </div>
        )}
        {apps !== null && apps.length === 0 && <p className="connect-chat__empty">Aucune application connectée.</p>}
        {apps !== null && apps.length > 0 && (
          <ul className="connect-chat__list">
            {apps.map(app => (
              <li key={app.id} className="connect-chat__app">
                <div className="connect-chat__app-info">
                  <span className="connect-chat__app-name">{app.clientName}</span>
                  <span className="connect-chat__app-meta">
                    Connectée le {formatDay(app.createdAt)}
                    {app.lastUsedAt && <> · dernière utilisation le {formatDay(app.lastUsedAt)}</>}
                  </span>
                  <span className="connect-chat__app-meta">{connectedAppRights(app.scope)}</span>
                </div>
                <Button variant="secondary" size="sm" leftIcon={<Unplug size={16} />} onClick={() => setToDisconnect(app)}
                  aria-label={`Déconnecter ${app.clientName}`}>
                  Déconnecter
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {toDisconnect && (
        <ConfirmDialog
          title={`Déconnecter ${toDisconnect.clientName} ?`}
          description={`${toDisconnect.clientName} n'aura plus accès à votre base de connaissance. Pour le reconnecter, relancez la connexion depuis votre chat.`}
          confirmLabel="Déconnecter"
          loading={disconnecting}
          onConfirm={() => { void disconnect(); }}
          onCancel={() => setToDisconnect(null)}
        />
      )}
    </section>
  );
}
