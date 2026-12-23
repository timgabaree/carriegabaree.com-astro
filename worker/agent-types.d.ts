declare module '*/agent-tools.js' {
  export function toolsFor(catalog:unknown): Array<{
    name:string; description:string; inputSchema:Record<string,unknown>;
    execute:(args:Record<string,unknown>)=>Record<string,unknown>;
  }>;
}
