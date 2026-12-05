// The programmes (08 §A2 "Programmes"; WI-LL-07): the four reviewed definitions in config/ and the company rating
// definition, each published as version 1 with its recurring components live (T-050's first invitation scope).
// The structural placeholders take the seed's names (departments, designations), so the population rules match the
// seeded people; display placeholders (labels, anchors, SOP text) stay as written. Validation is layers 1–3 (§4.10),
// the same check config:check runs, and a failure stops the seed.
import {
  type CompanyRatingDefinition,
  type ConfigFile,
  type DefinitionKind,
  type ProgrammeDefinition as Programme,
  validateConfigSet,
} from '@pms/contracts/config';
import { parse } from 'yaml';
import { GO_LIVE_ON, type Org, programmeId } from './org.ts';
import { emailOf, type ProgrammeKey } from './roster.ts';
import { seedId } from './ids.ts';
import { sha256Hex } from './people-files.ts';
import { ist, parseIsoDate } from './time.ts';
import type { SeedWriter } from './writer.ts';

/** A definition file as text, at its repository path (config/programmes/…, config/company-rating/…). */
export interface ConfigSource {
  readonly path: string;
  readonly text: string;
}

/** The seed's value for each structural placeholder (§13.3: role labels, no real names). */
export const PLACEHOLDERS: Readonly<Record<string, string>> = {
  '<Tech department name>': 'Tech',
  '<Product department name>': 'Product',
  '<Marketing department name>': 'Marketing',
  '<Support Automation designations>': 'Support Automation Specialist',
  '<pod manager designation>': 'Pod Manager',
  '<media buyer designations>': 'Media Buyer',
  '<ad creator designations>': 'Ad Creator',
};

/** The components live at go-live: the recurring loops (§A2), not G4's 360 and company rating *(proposal)*. */
export const LIVE_COMPONENTS: Readonly<Record<ProgrammeKey, readonly string[]>> = {
  'tech-growth-checkins': ['monthly_checkin'],
  'product-quarterly-review': ['self_review', 'manager_review', 'one_on_one', 'product_checkins'],
  'perf-marketing-weekly': ['kpi_scorecard'],
  'monthly-checkins': ['monthly_checkin'],
};

const FOLDERS: Readonly<Record<string, DefinitionKind>> = {
  'config/programmes/': 'programme',
  'config/company-rating/': 'company_rating_definition',
};

/** JSON with object keys sorted: tools/config-load.ts's canonicalJson, so the hash depends only on content. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export interface Definitions {
  readonly programmes: ReadonlyMap<ProgrammeKey, Programme>;
  readonly rating: CompanyRatingDefinition;
}

/** Substitutes, parses and validates the sources; any issue throws, listing every one. */
export function readDefinitions(sources: readonly ConfigSource[]): Definitions {
  const files: ConfigFile[] = [];
  for (const s of [...sources].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const folder = Object.keys(FOLDERS).find((f) => s.path.startsWith(f));
    if (!folder || !/\.ya?ml$/.test(s.path)) continue;
    let text = s.text;
    for (const [placeholder, value] of Object.entries(PLACEHOLDERS)) text = text.replaceAll(placeholder, value);
    files.push({ path: s.path, expectedKind: FOLDERS[folder] ?? 'programme', json: parse(text, { uniqueKeys: true }) as unknown });
  }
  const result = validateConfigSet(files);
  if (result.issues.length > 0) {
    throw new Error(`seed: the definitions fail validation:\n${result.issues.map((i) => `${i.file ?? ''} ${i.code} ${i.message}`).join('\n')}`);
  }
  const programmes = new Map(result.programmes.map((p) => [p.definition.programme as ProgrammeKey, p.definition]));
  for (const key of Object.keys(LIVE_COMPONENTS) as ProgrammeKey[]) if (!programmes.has(key)) throw new Error(`seed: no definition for ${key}`);
  const rating = result.ratingDefinitions[0]?.definition;
  if (!rating) throw new Error('seed: no company rating definition');
  return { programmes, rating };
}

export const programmeVersionId = (key: ProgrammeKey) => seedId('programme_version', key, 1);

/** Writes the programmes, their first versions and settings, the rating definition, and the pods' profiles and
 * reviewer overrides. Published by HR Admin A from a change HR Admin B authored (D64: the author doesn't publish). */
export async function writeProgrammes(w: SeedWriter, org: Org, defs: Definitions): Promise<void> {
  const LIVE = parseIsoDate(GO_LIVE_ON);
  const publisher = org.id('people.hr.admin.a');
  const author = emailOf('people.hr.admin.b');
  const created = ist(LIVE + 2, 11, 0);
  const published = ist(LIVE + 3, 10, 0);
  const effective = GO_LIVE_ON;

  for (const [key, def] of defs.programmes) {
    const id = programmeId(key);
    const versionId = programmeVersionId(key);
    const json = canonicalJson(def);
    w.insert('programme', { id, key, kind: 'team', state: 'live', created_at: created, updated_at: created });
    w.insert('programme_version', {
      id: versionId,
      programme_id: id,
      seq: 1,
      kind: 'full',
      schema_version: def.schemaVersion,
      definition_json: json,
      sha256: await sha256Hex(json),
      source_commit: 'seed',
      authored_by_email: author,
      validation_json: '[]',
      state: 'published',
      effective_from_on: effective,
      published_by_person_id: publisher,
      published_at: published,
      created_at: created,
    });
    w.link('programme', id, 'current_version_id', versionId, published);
    const known = new Set(def.components.map((c) => c.key));
    for (const c of LIVE_COMPONENTS[key]) if (!known.has(c)) throw new Error(`seed: ${key} has no component ${c}`);
    w.insert('programme_setting', {
      programme_id: id,
      key: 'live_components',
      seq: 1,
      value_json: JSON.stringify(LIVE_COMPONENTS[key]),
      reason_code: 'go_live',
      set_by_person_id: publisher,
      created_at: published,
    });
  }

  const ratingId = seedId('rating_definition', 'company');
  const ratingVersionId = seedId('rating_definition_version', 'company', 1);
  const ratingJson = canonicalJson(defs.rating);
  w.insert('rating_definition', { id: ratingId, key: 'company_rating', created_at: created, updated_at: created });
  w.insert('rating_definition_version', {
    id: ratingVersionId,
    rating_definition_id: ratingId,
    seq: 1,
    schema_version: defs.rating.schemaVersion,
    definition_json: ratingJson,
    sha256: await sha256Hex(ratingJson),
    source_commit: 'seed',
    authored_by_email: author,
    state: 'published',
    effective_from_on: effective,
    published_by_person_id: publisher,
    published_at: published,
    created_at: created,
  });
  w.link('rating_definition', ratingId, 'current_version_id', ratingVersionId, published);

  // The pods: each member's profile from their designation (CFG-173), and the pod managers' reviewer (M4, D7)
  const pods = defs.programmes.get('perf-marketing-weekly');
  const scorecard = pods?.components.find((c) => c.type === 'kpi_scorecard');
  if (scorecard?.type !== 'kpi_scorecard') throw new Error('seed: perf-marketing-weekly has no scorecard');
  for (const p of org.people) {
    const profile = p.spec.profile;
    if (!profile) continue;
    const declared = scorecard.profiles.find((x) => x.key === profile);
    if (!declared?.designationDefaults.includes(p.spec.designation)) throw new Error(`seed: ${p.spec.key}'s designation doesn't default to ${profile}`);
    const from = parseIsoDate(p.joinedOn) > LIVE ? p.joinedOn : GO_LIVE_ON;
    w.insert('scorecard_profile_assignment', {
      id: seedId('scorecard_profile_assignment', p.spec.key),
      programme_id: programmeId('perf-marketing-weekly'),
      subject_person_id: p.id,
      profile_key: profile,
      source: 'designation_default',
      valid_from: from,
      valid_to: p.exitedOn,
      created_at: published,
      updated_at: published,
    });
    if (profile === 'pod_manager') {
      w.insert('reviewer_override', {
        id: seedId('reviewer_override', p.spec.key),
        programme_id: programmeId('perf-marketing-weekly'),
        subject_person_id: p.id,
        reviewer_person_id: org.id('marketing.head'),
        valid_from: GO_LIVE_ON,
        reason_code: 'pod_manager_reviewer',
        set_by_person_id: publisher,
        created_at: published,
        updated_at: published,
      });
    }
  }
}
