import { app, type Bindings } from './app';

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Bindings>;
