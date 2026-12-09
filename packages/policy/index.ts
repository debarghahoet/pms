// Policy module (06 §5, D50; 08 §6). WI-LL-08 brought the principal; WI-LL-09 the check-in rows, their facts and the
// session's capabilities.
export type {
  AccessMode,
  ActionItemFacts,
  Audience,
  Basis,
  CheckinAssignmentFacts,
  CheckinFacts,
  CheckinRecordFacts,
  Decision,
  Level,
  Obligation,
  Principal,
  PrincipalRole,
  Rel,
  RelationshipFacts,
  Role,
  RoleScope,
  View,
} from './types.ts';
export { LEVELS } from './types.ts';
export { type Cell, contentCeiling, MATRIX, type Permit, type Row } from './matrix.ts';
export { type FactsQuery, inForce, primaryLine, relationshipFacts, relationshipQuery } from './facts.ts';
export { CHECKIN_ACTIONS, CHECKIN_ENDPOINT_POLICY, type CheckinAction, decide, decideCheckin } from './decide.ts';
export { capabilitiesFor, type CapabilityFacts, capabilityFacts, capabilityQuery } from './capabilities.ts';
