// Public interface of the workflow module (08 §2.1). Other code imports only this file.
export {
  type AssignmentEventInput,
  assignmentEvent,
  assignmentReleased,
  assignmentStarted,
  assignmentSubmitted,
} from './dal/assignment.ts';
export { type TaskRoute, type TaskRoutesDeps, taskRoutes } from './routes.ts';
export { myTasks, type TaskContext } from './tasks.ts';
