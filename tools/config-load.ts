// Reads the reviewed definitions in config/, converts YAML to JSON and runs validation layers 1–3 (08 §4.10).
// The rules live in @pms/contracts; this file only parses, locates each issue's line, hashes and writes.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { isNode, LineCounter, parseDocument } from 'yaml';
import {
  DEFAULT_VALIDATION_CONTEXT,
  formatPath,
  issue,
  validateConfigSet,
  type ConfigFile,
  type ConfigIssue,
  type ConfigPath,
  type ConfigSetResult,
  type DefinitionKind,
  type ValidationContext,
} from '@pms/contracts';

/** Each definition folder and the kind of file it holds (08 §2.1). */
export const DEFINITION_FOLDERS: Readonly<Record<string, DefinitionKind>> = {
  'config/programmes': 'programme',
  'config/company-rating': 'company_rating_definition',
};

export interface SourceFile {
  path: string; // repository-relative, '/'-separated
  text: string;
}

export interface LocatedIssue extends ConfigIssue {
  line?: number;
  col?: number;
}

export interface CheckResult {
  sets: ConfigSetResult;
  issues: LocatedIssue[];
}

/** Every .yaml or .yml file under config/, sorted, as repository-relative paths. */
export function readSources(repoRoot: string): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir).sort()) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.ya?ml$/.test(entry)) files.push({ path: relative(repoRoot, full).split(sep).join('/'), text: readFileSync(full, 'utf8') });
    }
  };
  walk(join(repoRoot, 'config'));
  return files;
}

interface ParsedSource {
  json?: unknown;
  issues: LocatedIssue[];
  locate: (path: ConfigPath) => { line: number; col: number } | undefined;
}

/** YAML 1.2 with unique keys; parse errors are CFG_YAML, at their line. */
export function parseSource(source: SourceFile): ParsedSource {
  const lineCounter = new LineCounter();
  const doc = parseDocument(source.text, { lineCounter, prettyErrors: true, uniqueKeys: true });
  const issues: LocatedIssue[] = [...doc.errors, ...doc.warnings].map((e) => ({
    ...issue('CFG_YAML', [], e.message.split('\n')[0] ?? e.message),
    file: source.path,
    ...(e.linePos ? { line: e.linePos[0].line, col: e.linePos[0].col } : {}),
  }));
  const locate = (path: ConfigPath) => {
    // The deepest node that exists on the path: a missing key points at its parent.
    for (let n = path.length; n >= 0; n--) {
      const node: unknown = doc.getIn(path.slice(0, n), true);
      if (isNode(node) && node.range) return lineCounter.linePos(node.range[0]);
    }
    return undefined;
  };
  return issues.length > 0 ? { issues, locate } : { json: doc.toJS(), issues, locate };
}

/** Layers 1–3 over a set of sources, each issue located at its line where the path exists in the file. */
export function checkSources(sources: readonly SourceFile[], ctx: ValidationContext = DEFAULT_VALIDATION_CONTEXT): CheckResult {
  const issues: LocatedIssue[] = [];
  const files: ConfigFile[] = [];
  const located = new Map<string, ParsedSource>();
  for (const source of sources) {
    const folder = source.path.split('/').slice(0, -1).join('/');
    const expectedKind = DEFINITION_FOLDERS[folder];
    if (!expectedKind) {
      issues.push({ ...issue('CFG_KIND', [], `${folder} is not a definition folder (${Object.keys(DEFINITION_FOLDERS).join(', ')})`), file: source.path });
      continue;
    }
    const parsed = parseSource(source);
    located.set(source.path, parsed);
    issues.push(...parsed.issues);
    if (parsed.json !== undefined) files.push({ path: source.path, expectedKind, json: parsed.json });
  }
  const sets = validateConfigSet(files, ctx);
  for (const i of sets.issues) {
    const position = i.file === undefined ? undefined : located.get(i.file)?.locate(i.path);
    issues.push(position ? { ...i, line: position.line, col: position.col } : i);
  }
  return { sets, issues };
}

/** 'config/x.yaml:12:7 CFG_REF_FORM components[0].form: …' */
export function formatIssue(i: LocatedIssue): string {
  const where = i.file === undefined ? 'config' : `${i.file}${i.line === undefined ? '' : `:${i.line}:${i.col ?? 1}`}`;
  return `${where} ${i.code} (layer ${i.layer}) ${formatPath(i.path)}: ${i.message}`;
}

/** JSON with object keys sorted, so the hash depends only on content (API-044 is idempotent on it, 08 §4.10). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export interface BuiltDefinition<T> {
  path: string;
  sha256: string;
  definition: T;
}

/** The JSON bundles written to dist/config/ (08 §4.10): parsed definitions with defaults applied, each hashed. */
export function buildOutputs(sets: ConfigSetResult) {
  const built = <T>(entry: { path: string; definition: T }): BuiltDefinition<T> => ({
    path: entry.path,
    sha256: sha256(canonicalJson(entry.definition)),
    definition: entry.definition,
  });
  return {
    'programmes.json': { programmes: sets.programmes.map(built) },
    'company-rating.json': { ratingDefinition: sets.ratingDefinitions.map(built)[0] ?? null },
  };
}
