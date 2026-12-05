// Public interface of the record module (08 §2.1). Other code imports only this file.
export { type CheckinRoute, type CheckinRoutesDeps, checkinRoutes } from './routes.ts';
export {
  acknowledgeRecord,
  amendRecord,
  type CheckinContext,
  discardDraft,
  ITEM_STATUS_ACTION,
  markItemDone,
  type RecordActor,
  readRecord,
  readVersion,
  saveDraft,
  startCheckin,
  submitRecord,
  type Written,
} from './service.ts';
