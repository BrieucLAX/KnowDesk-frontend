import { describe, it, expect } from 'vitest';
import {
  buildFailureMessage, buildStepStates, buildSummary, EMPTY_LABEL, groupBlocks, readConstruction, REMOVED_LABEL, removedLabel, removedLabelAround,
  SUPPORTED_BUILD_SCHEMAS, TO_VERIFY_LABEL, UNCOVERED_KINDS, unplacedAnswersTitle, verifyLegend,
} from './build';
import VERSIONS from './contract-versions.json';
import type { Decision } from './decisions';
import type { ReadingCard } from './reading';
import AUDIT_ELYRA from '../components/clarify/fixtures/audit-0.16.0-elyra-v2-lecture-4.response.json';
import BUILD_ELYRA from '../components/base/fixtures/construction-0.1.0-elyra.response.json';
import BUILD_ELYRA_03 from '../components/base/fixtures/construction-0.3.0-elyra-2026-11-22.response.json';

/**
 * Construction 0.1.0 (plan-construire-v1, lot C). La fixture est écrite d'après le schéma publié
 * par le pipeline, sur les documents et les cartes réels de la lecture 4 d'Elyra (aucun pipeline ne
 * rédige encore) ; ce test la valide contre le schéma consigné du back voisin, ou, à défaut, contre
 * celui du pipeline voisin.
 */
const SCHEMAS = {
  ...import.meta.glob<unknown>('../../../../../KnowDesk-pipeline/schemas/construction-*.schema.json', { eager: true, import: 'default' }),
  ...import.meta.glob<unknown>('../../../../../KnowDesk/src/modules/onboarding/schemas/construction-*.schema.json', { eager: true, import: 'default' }),
};
/** La copie consignée du back voisin d'une version, ou à défaut le schéma du pipeline voisin. */
const schemaOf = (version: string) => {
  const of = Object.entries(SCHEMAS).filter(([path]) => path.endsWith(`construction-${version}.schema.json`));
  return of.find(([path]) => path.includes('/KnowDesk/'))?.[1] ?? of[0]?.[1];
};
const SCHEMA = schemaOf('0.1.0');
const SCHEMA_02 = schemaOf('0.2.0');
const SCHEMA_03 = schemaOf('0.3.0');
const SCHEMA_04 = schemaOf('0.4.0');

type Schema = {
  $ref?: string; type?: string | string[]; properties?: Record<string, Schema>; required?: string[];
  additionalProperties?: boolean; enum?: unknown[]; const?: unknown; anyOf?: Schema[]; oneOf?: Schema[];
  items?: Schema; minItems?: number; maxItems?: number; minLength?: number; maxLength?: number; pattern?: string; minimum?: number;
  $defs?: Record<string, Schema>;
};

/**
 * Un validateur réduit aux mots du schéma publié (aucune dépendance ajoutée) : `$ref`, `type`,
 * `properties`, `required`, `additionalProperties`, `enum`, `const`, `anyOf`, `oneOf`, `items`,
 * bornes de longueur et de nombre, `pattern`. Rend la liste des écarts, chemin compris.
 */
function validate(root: Schema, node: Schema, value: unknown, path = '$'): string[] {
  if (node.$ref) return validate(root, root.$defs![node.$ref.replace('#/$defs/', '')], value, path);
  if (node.anyOf) return node.anyOf.some(n => validate(root, n, value, path).length === 0) ? [] : [`${path} : aucun choix de anyOf`];
  if (node.oneOf) {
    const ok = node.oneOf.filter(n => validate(root, n, value, path).length === 0).length;
    return ok === 1 ? [] : [`${path} : ${ok} choix de oneOf au lieu d'un`];
  }
  const errors: string[] = [];
  const types = node.type === undefined ? [] : Array.isArray(node.type) ? node.type : [node.type];
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  if (types.length > 0 && !types.some(t => t === kind || (t === 'number' && kind === 'integer'))) return [`${path} : ${kind} au lieu de ${types.join('|')}`];
  if (node.const !== undefined && value !== node.const) errors.push(`${path} : ${String(value)} ≠ ${String(node.const)}`);
  if (node.enum && !node.enum.includes(value)) errors.push(`${path} : ${String(value)} hors de la liste`);
  if (typeof value === 'string') {
    if (node.minLength !== undefined && value.length < node.minLength) errors.push(`${path} : trop court`);
    if (node.maxLength !== undefined && value.length > node.maxLength) errors.push(`${path} : trop long`);
    if (node.pattern && !new RegExp(node.pattern).test(value)) errors.push(`${path} : motif`);
  }
  if (typeof value === 'number' && node.minimum !== undefined && value < node.minimum) errors.push(`${path} : sous le minimum`);
  if (Array.isArray(value)) {
    if (node.minItems !== undefined && value.length < node.minItems) errors.push(`${path} : trop peu d'éléments`);
    if (node.maxItems !== undefined && value.length > node.maxItems) errors.push(`${path} : trop d'éléments`);
    if (node.items) value.forEach((v, i) => errors.push(...validate(root, node.items!, v, `${path}[${i}]`)));
  }
  if (kind === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of node.required ?? []) if (!(key in obj)) errors.push(`${path}.${key} : manquant`);
    for (const [key, v] of Object.entries(obj)) {
      const prop = node.properties?.[key];
      if (prop) errors.push(...validate(root, prop, v, `${path}.${key}`));
      else if (node.additionalProperties === false) errors.push(`${path}.${key} : champ inconnu`);
    }
  }
  return errors;
}

const RAW = BUILD_ELYRA.construction as unknown;

describe('Construction 0.1.0 : la fixture d\'Elyra suit le contrat', () => {
  it('chaque rédaction acceptée par le back s\'affiche', () => {
    expect([...SUPPORTED_BUILD_SCHEMAS]).toEqual(VERSIONS.builds.accepted);
    expect(BUILD_ELYRA.schemaVersion).toBe('0.1.0');
  });

  it.skipIf(SCHEMA === undefined)('valide contre le schéma publié', () => {
    const schema = SCHEMA as Schema;
    expect(validate(schema, schema, RAW)).toEqual([]);
  });

  it.skipIf(SCHEMA === undefined)('le validateur refuse ce que le schéma refuse', () => {
    const schema = SCHEMA as Schema;
    const broken = JSON.parse(JSON.stringify(RAW)) as { articles: Array<{ removed?: Array<{ reason: string }> }>; uncovered: Array<{ kind: string }> };
    broken.articles[0].removed![0].reason = 'pas convaincant';
    broken.uncovered[0].kind = 'autre';
    expect(validate(schema, schema, broken).length).toBe(2);
  });

  it.skipIf(SCHEMA === undefined)('les listes fermées de l\'écran sont celles du schéma', () => {
    const defs = (SCHEMA as Schema).$defs!;
    const values = (n: Schema | undefined): unknown[] => [
      ...(n?.enum ?? []), ...(n?.anyOf ?? []).flatMap(values),
    ];
    // La 0.3.0 élargie (2026-11-25) ajoute la ligne reprise des sources : voir plus bas ; la 0.4.0, la phrase mise à jour par une réponse.
    expect(values(defs.ToVerify.properties!.reason).sort()).toEqual(Object.keys(TO_VERIFY_LABEL).filter(r => r !== 'restored_from_sources' && r !== 'updated_by_answer').sort());
    // La 0.3.0 ajoute la redite (`duplicate`), lue à part : voir plus bas.
    expect(values(defs.RemovedBlock.properties!.reason).sort()).toEqual(Object.keys(REMOVED_LABEL).filter(r => r !== 'duplicate').sort());
    expect(values(defs.BuiltArticle.properties!.empty_reason).filter(v => v !== null).sort()).toEqual(Object.keys(EMPTY_LABEL).sort());
    expect(values(defs.UncoveredPoint.properties!.kind).sort()).toEqual([...UNCOVERED_KINDS].sort());
  });
});

describe('readConstruction', () => {
  const c = readConstruction(RAW)!;

  it('lit les catégories et leurs articles, dans l\'ordre', () => {
    expect(c.chapters.map(ch => ch.title)).toEqual(['Offres et prix', 'Souscription et résiliation', 'Service client']);
    expect(c.chapters[0].articles.map(a => a.title)).toEqual(['Prix d\'Elyra Fixe 2 ans', 'Offre Gaz Indexé', 'Le parrainage', 'Tarifs 2025']);
    expect(c.articleCount).toBe(6);
    expect(c.writtenCount).toBe(5);
  });

  it('chaque bloc des documents garde ses sources ; le texte de l\'expert n\'en a aucune', () => {
    const parrainage = c.chapters[0].articles[2];
    expect(parrainage.blocks[0].sources.map(s => s.documentId)).toEqual([
      'doc_cr_comite_offres_2026_09_22_docx_c63de454', 'doc_argumentaire_commercial_tpe_artisans_docx_7a98ac63',
    ]);
    expect(parrainage.blocks[0].toVerify).toEqual([
      { reason: 'joined_passages', passages: ['La remise s\'applique si le filleul souscrit Elyra Pro Sérénité.'] },
    ]);
    expect(parrainage.blocks[1]).toMatchObject({ fromExpert: true, sources: [], expert: { enteredOn: '2026-11-13' } });
  });

  it('compte les phrases à vérifier et les textes de l\'expert, jamais de points non couverts (C-Q11)', () => {
    expect(buildSummary(c)).toBe('6 articles · 2 phrases à vérifier · 1 texte saisi par l\'expert');
  });

  it('retours de l\'experte (18/11) : la légende ne dit que les deux passages reliés, sauf sur une rédaction plus ancienne', () => {
    // La fixture porte encore « sentence_below_quotes » : une rédaction d'avant le 18/11 garde sa légende.
    expect(c.toVerifyReasons).toEqual(['sentence_below_quotes', 'joined_passages']);
    expect(verifyLegend(c)).toBe('vos documents ne la confirment pas mot pour mot, ou elle relie deux passages différents de vos documents.');
    const raw = JSON.parse(JSON.stringify(RAW)) as { articles: Array<{ blocks?: Array<{ to_verify?: Array<{ reason: string }> }> }> };
    for (const a of raw.articles) for (const b of a.blocks ?? []) b.to_verify = (b.to_verify ?? []).filter(m => m.reason === 'joined_passages');
    const now = readConstruction(raw)!;
    expect(now.toVerifyReasons).toEqual(['joined_passages']);
    expect(now.toVerifyCount).toBe(1);
    expect(verifyLegend(now)).toBe('elle relie deux passages différents de vos documents.');
    expect(verifyLegend({ toVerifyReasons: [] })).toBe('elle relie deux passages différents de vos documents.');
  });

  it('C-Q11 : seules les réponses de l\'expert qu\'aucun article ne porte sont gardées, une fois par carte', () => {
    expect(c.unplacedAnswers).toEqual([{ cardId: 'card_1b9961bd7843699b' }]);
    const raw = JSON.parse(JSON.stringify(RAW)) as { uncovered: Array<Record<string, unknown>> };
    raw.uncovered.push({ ...raw.uncovered[0], id: 'unc_double' });
    expect(readConstruction(raw)!.unplacedAnswers).toHaveLength(1);
    expect(JSON.stringify(c)).not.toContain('Le délai de prise en compte');
    expect(unplacedAnswersTitle(1)).toBe('1 de vos réponses ne figure dans aucun article');
    expect(unplacedAnswersTitle(3)).toBe('3 de vos réponses ne figurent dans aucun article');
  });

  it('un contenu illisible donne null ; une raison inconnue est ignorée, jamais affichée', () => {
    expect(readConstruction(null)).toBeNull();
    expect(readConstruction({ chapters: [] })).toBeNull();
    const raw = JSON.parse(JSON.stringify(RAW)) as { uncovered: Array<{ kind: string }> };
    raw.uncovered[0].kind = 'nouvelle_raison';
    expect(readConstruction(raw)!.unplacedAnswers).toHaveLength(0);
  });

  it('la raison d\'un retrait nomme la carte qui l\'a décidé', () => {
    expect(removedLabel({ reason: 'discarded_source', cardId: 'c1' }, () => 'Montant du parrainage'))
      .toBe('passage écarté par votre réponse à la carte « Montant du parrainage ».');
    expect(removedLabel({ reason: 'value_without_source', cardId: null }, () => '')).toBe('valeur qu\'aucune source citée ne donne.');
  });

  it('décision A (16/11) : une valeur non retenue, quel que soit le document, nomme la carte, coupée pour un lien', () => {
    expect(removedLabel({ reason: 'discarded_value', cardId: 'c1' }, () => 'TRV gaz'))
      .toBe('valeur non retenue par votre réponse à la carte « TRV gaz ».');
    expect(removedLabelAround({ reason: 'discarded_value', cardId: 'c1' }))
      .toEqual({ before: 'valeur non retenue par votre réponse à la carte « ', after: ' ».' });
    expect(removedLabelAround({ reason: 'discarded_value', cardId: null })).toBeNull();
    expect(removedLabelAround({ reason: 'value_without_source', cardId: null })).toBeNull();
  });
});

describe('Avancement et échecs', () => {
  it('les étapes suivent le pipeline, puis l\'enregistrement du back', () => {
    expect(buildStepStates({ status: 'running', stage: 'build' })).toEqual(['done', 'current', 'pending', 'pending']);
    expect(buildStepStates({ status: 'running', stage: 'parsing' })).toEqual(['current', 'pending', 'pending', 'pending']);
    expect(buildStepStates({ status: 'succeeded', stage: 'storing' })).toEqual(['done', 'done', 'done', 'done']);
  });

  it('un pipeline qui ne connaît pas la tâche : message clair, hors quota', () => {
    expect(buildFailureMessage('build_not_supported')).toBe(
      'La rédaction n\'est pas encore disponible : réessayez plus tard. Elle ne compte pas dans votre quota : vous pouvez la relancer.',
    );
    expect(buildFailureMessage('build_invalid')).toMatch(/problème de notre côté.*ne compte pas dans votre quota/);
    expect(buildFailureMessage(null)).toMatch(/^La rédaction a échoué\. Elle ne compte pas/);
  });
});

/**
 * Construction 0.2.0 (retours de l'experte, 2026-11-18, Q2 a) : dans un article commun, un bloc dont
 * toutes les sources sont propres à un public le dit (`audience`, absent sinon). La rédaction 0.1.0
 * d'Elyra, rendue en 0.2.0 : « Horaires du service client » commun, son premier bloc « Particuliers ».
 */
function elyra02(): Record<string, unknown> {
  const data = JSON.parse(JSON.stringify(RAW)) as {
    schema_version: string;
    articles: Array<{ subject_id: string; audience: string | null; blocks: Array<{ kind: string; origin: string; audience?: string }> }>;
  };
  data.schema_version = '0.2.0';
  const article = data.articles.find(a => a.blocks.some(b => b.origin === 'document' && b.kind !== 'intertitle'))!;
  article.audience = 'tous';
  article.blocks.find(b => b.origin === 'document' && b.kind !== 'intertitle')!.audience = 'particuliers';
  return data;
}

describe('Construction 0.2.0 : le public d\'un bloc d\'un article commun', () => {
  it.skipIf(SCHEMA_02 === undefined)('valide contre le schéma publié ; la 0.1.0 ne l\'admet pas', () => {
    expect(validate(SCHEMA_02 as Schema, SCHEMA_02 as Schema, elyra02())).toEqual([]);
    expect(validate(SCHEMA as Schema, SCHEMA as Schema, { ...elyra02(), schema_version: '0.1.0' })).not.toEqual([]);
  });

  it('lu sur le bloc, absent partout ailleurs ; une rédaction 0.1.0 n\'en porte aucun', () => {
    const blocks = readConstruction(elyra02())!.chapters.flatMap(c => c.articles).flatMap(a => a.blocks);
    expect(blocks.filter(b => b.audience !== null).map(b => b.audience)).toEqual(['particuliers']);
    const old = readConstruction(RAW)!.chapters.flatMap(c => c.articles).flatMap(a => a.blocks);
    expect(old.every(b => b.audience === null)).toBe(true);
  });
});

/**
 * Construction 0.3.0 (étape 5 des retours de l'experte, 2026-11-22, voie A) : les redites retirées
 * par le code. La fixture est la rédaction live d'Elyra du 22/11 (plan modifié), passée au retrait
 * des redites du pipeline, quatre de ses articles.
 */
const RAW_03 = BUILD_ELYRA_03.construction as unknown;
const articleOf = (raw: unknown, title: string) =>
  readConstruction(raw)!.chapters.flatMap(c => c.articles).find(a => a.title === title)!;

describe('Construction 0.3.0 : les redites retirées', () => {
  it.skipIf(SCHEMA_03 === undefined)('0.3.0 élargie : chaque raison « À vérifier » a son libellé, ligne reprise comprise', () => {
    const defs = (SCHEMA_03 as Schema).$defs!;
    const values = (n: Schema | undefined): unknown[] => [...(n?.enum ?? []), ...(n?.anyOf ?? []).flatMap(values)];
    // `updated_by_answer` vient avec la 0.4.0 (test suivant).
    expect(values(defs.ToVerify03.properties!.reason).sort()).toEqual(Object.keys(TO_VERIFY_LABEL).filter(r => r !== 'updated_by_answer').sort());
  });

  it.skipIf(SCHEMA_04 === undefined)('0.4.0 (lot 5a) : chaque raison « À vérifier » a son libellé, phrase mise à jour par une réponse comprise', () => {
    const defs = (SCHEMA_04 as Schema).$defs!;
    const values = (n: Schema | undefined): unknown[] => [...(n?.enum ?? []), ...(n?.anyOf ?? []).flatMap(values)];
    const reasons = values(defs.ToVerify04.properties!.reason) as string[];
    expect(reasons).toContain('updated_by_answer');
    for (const r of reasons) expect(Object.keys(TO_VERIFY_LABEL)).toContain(r);
  });

  it.skipIf(SCHEMA_03 === undefined)('valide contre le schéma publié ; la raison de la redite est connue de l\'écran', () => {
    expect(validate(SCHEMA_03 as Schema, SCHEMA_03 as Schema, RAW_03)).toEqual([]);
    const defs = (SCHEMA_03 as Schema).$defs!;
    const values = (n: Schema | undefined): unknown[] => [...(n?.enum ?? []), ...(n?.anyOf ?? []).flatMap(values)];
    expect(values(defs.RemovedBlock03.properties!.reason).sort()).toEqual(Object.keys(REMOVED_LABEL).sort());
  });

  it('une redite est lue à part, avec ce qui la dit déjà (la ligne du tableau) ; jamais parmi les retraits', () => {
    const gamme = articleOf(RAW_03, 'Gamme Professionnels 2026');
    expect(gamme.duplicates.map(d => [d.text, d.keptBy, d.inTable])).toEqual([
      ['L\'offre Elyra Pro Flex est engagée pour 1 an.', 'Elyra Pro Flex | Électricité | Indexé spot + marge | 1 an', true],
      ['L\'offre Elyra Pro Gaz Fixe est engagée pour 2 ans.', 'Elyra Pro Gaz Fixe | Gaz | Fixe HT | 2 ans', true],
    ]);
    expect(gamme.removed.some(r => r.reason === 'duplicate')).toBe(false);
    expect(gamme.duplicates.every(d => d.passages.length > 0)).toBe(true);
    // Une rédaction plus ancienne n'en a aucune.
    expect(readConstruction(RAW)!.chapters.flatMap(c => c.articles).every(a => a.duplicates.length === 0)).toBe(true);
  });
});

describe('Paragraphes : les passages qui se suivent dans une même partie', () => {
  it('Elyra Fixe 2 ans : un paragraphe par partie ; le tableau et la phrase à vérifier à part ; aucun mot changé', () => {
    const a = articleOf(RAW_03, 'Elyra Fixe 2 ans');
    const groups = groupBlocks(a.blocks);
    expect(groups.map(g => (g.kind === 'paragraph' ? `paragraphe de ${g.blocks.length}` : g.block.kind + (g.block.toVerify.length ? ' à vérifier' : '')))).toEqual([
      'intertitle', 'paragraphe de 5', 'intertitle', 'table', 'text à vérifier', 'intertitle', 'paragraphe de 2', 'intertitle', 'paragraphe de 4',
    ]);
    const words = (t: string) => t.replace(/\s+/g, ' ').trim();
    const shown = groups.flatMap(g => (g.kind === 'paragraph' ? g.blocks : [g.block])).map(b => b.id);
    expect(shown).toEqual(a.blocks.map(b => b.id));
    expect(groups.filter(g => g.kind === 'paragraph').flatMap(g => (g.kind === 'paragraph' ? g.blocks.map(b => words(b.text)) : [])))
      .toEqual(a.blocks.filter(b => b.kind === 'text' && b.toVerify.length === 0).map(b => words(b.text)));
  });

  it('une mention de public différente, le texte de l\'expert ou une liste coupent le paragraphe', () => {
    const base = { kind: 'text' as const, fromExpert: false, items: [], header: [], rows: [], sources: [], expert: null, toVerify: [] };
    const groups = groupBlocks([
      { ...base, id: 'a', text: 'Un.', audience: null },
      { ...base, id: 'b', text: 'Deux.', audience: null },
      { ...base, id: 'c', text: 'Trois.', audience: 'particuliers' },
      { ...base, id: 'd', text: 'Quatre.', audience: 'particuliers' },
      { ...base, id: 'e', text: 'Saisi.', audience: null, fromExpert: true },
      { ...base, id: 'f', text: 'Cinq.', audience: null },
      { ...base, id: 'g', kind: 'list', text: '', items: ['x'], audience: null },
      { ...base, id: 'h', text: 'Six.', audience: null },
    ]);
    expect(groups.map(g => (g.kind === 'paragraph' ? g.blocks.map(b => b.id).join('') : `[${g.block.id}]`))).toEqual(['ab', 'cd', '[e]', 'f', '[g]', 'h']);
  });

  it('une rédaction 0.1.0 se regroupe aussi, sans perte', () => {
    for (const a of readConstruction(RAW)!.chapters.flatMap(c => c.articles)) {
      const shown = groupBlocks(a.blocks).flatMap(g => (g.kind === 'paragraph' ? g.blocks : [g.block])).map(b => b.id);
      expect(shown).toEqual(a.blocks.map(b => b.id));
    }
  });
});
