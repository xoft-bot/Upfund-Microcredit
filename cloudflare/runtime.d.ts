declare module 'cloudflare:node' {
  interface NodeHttpHandler {
    fetch?: (request: Request, env?: unknown, ctx?: unknown) => Promise<Response>;
  }

  export function httpServerHandler(server: object): NodeHttpHandler;
}

declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
