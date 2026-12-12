/** Paquet de l'extension et sa version : `public/extension/`, copiés depuis KnowDesk-extension à chaque nouvelle version. */
const FOLDER = '/extension';

export const downloadUrl = (version: string) => `${FOLDER}/knowdesk-extension-${version}.zip`;

/** La version à télécharger ; l'extension installée lit le même fichier pour annoncer une mise à jour. */
export async function fetchVersion(): Promise<string> {
  const res = await fetch(`${FOLDER}/version.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`version.json : ${res.status}`);
  const { version } = await res.json() as { version?: unknown };
  if (typeof version !== 'string' || !/^\d+(\.\d+)+$/.test(version)) throw new Error('version.json illisible');
  return version;
}

interface BrowserGuide {
  address:       string;
  developerMode: string;
  loadLabel:     string;
  reloadLabel:   string;
}

/** Libellés lus le 2026-12-12 sur la page elle-même, en français (Chromium 1259 de Playwright). */
const CHROME: BrowserGuide = {
  address:       'chrome://extensions',
  developerMode: '« Mode développeur », en haut à droite',
  loadLabel:     'Charger l\'extension non empaquetée',
  reloadLabel:   'Actualiser',
};

/**
 * Libellés de l'aide de Microsoft en français, relevés le 2026-12-12 (learn.microsoft.com, « Charger une
 * version test d'une extension »). Elle ne dit pas où est « Mode développeur » : nous non plus.
 */
const EDGE: BrowserGuide = {
  address:       'edge://extensions',
  developerMode: '« Mode développeur »',
  loadLabel:     'Charger décompressé',
  reloadLabel:   'Recharger',
};

/** Edge se nomme « Edg/… » ; Chrome et les navigateurs qui en dérivent ouvrent chrome://extensions. */
export const browserOf = (userAgent: string): BrowserGuide => (/\bEdg\//.test(userAgent) ? EDGE : CHROME);
