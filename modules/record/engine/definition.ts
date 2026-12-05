// The parts of a pinned programme version a check-in uses (08 §4; BR-10): its title, the check-in component, that
// component's form and the content audiences. A published version never changes (LL-22), so each is parsed once
// per isolate. A definition without them is a data fault.
import { type Audience, Audience as AudienceSchema, CheckinComponent, CONTENT_CEILING, Form } from '@pms/contracts/config';
import { AppError } from '@pms/platform/errors';

export interface DefinitionParts {
  readonly programmeVersionId: string;
  readonly programmeTitle: string;
  readonly componentsJson: string | null;
  readonly formsJson: string | null;
  readonly audiencesJson: string | null;
}

export interface CheckinDefinition {
  readonly programmeTitle: string;
  readonly component: ReturnType<typeof CheckinComponent.parse>;
  readonly form: Form;
  /** `visibility.checkinContent`, or 06 §7.1's ceiling when the programme narrows nothing (CFG-120). */
  readonly audiences: readonly Audience[];
}

const cache = new Map<string, CheckinDefinition>();

function fault(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

function array(json: string | null): unknown[] {
  const v: unknown = json === null ? [] : JSON.parse(json);
  return Array.isArray(v) ? v : [];
}

export function checkinDefinition(parts: DefinitionParts, componentKey: string): CheckinDefinition {
  const key = `${parts.programmeVersionId}|${componentKey}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const raw = array(parts.componentsJson).find((c) => (c as { key?: unknown }).key === componentKey);
  const component = CheckinComponent.safeParse(raw);
  if (!component.success) throw fault('record_definition_component');
  const form = Form.safeParse(array(parts.formsJson).find((f) => (f as { key?: unknown }).key === component.data.form));
  if (!form.success) throw fault('record_definition_form');
  const audiences = parts.audiencesJson === null ? CONTENT_CEILING.checkinContent : AudienceSchema.array().safeParse(JSON.parse(parts.audiencesJson)).data;
  if (audiences === undefined) throw fault('record_definition_audiences');
  const def: CheckinDefinition = { programmeTitle: parts.programmeTitle, component: component.data, form: form.data, audiences };
  cache.set(key, def);
  return def;
}
