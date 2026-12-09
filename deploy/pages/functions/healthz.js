// Passes the request to pms-web through the service binding, unchanged (see ../wrangler.template.toml).
export const onRequest = ({ request, env }) => env.API.fetch(request);
