/**
 * What a person pastes into their own coding agent to reach this
 * workspace's MCP server: the address, a token, and a few common shapes of
 * configuration. Plain JSON and a shell line, no client named: any MCP
 * client that takes one of these shapes works. Pure, so it is tested
 * without a browser.
 */

/** Stands in for a token until the person pastes their own. */
export const TOKEN_PLACEHOLDER = 'YOUR_ROBIS_AGENT_TOKEN';

/** The MCP server for one workspace, on this site. */
export function mcpUrl(origin: string, workspaceId: string): string {
  return `${origin.replace(/\/+$/, '')}/mcp/${workspaceId}`;
}

export type SnippetKind = 'http' | 'bridge' | 'check';

export type Snippet = { kind: SnippetKind; text: string };

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

/**
 * The shapes offered: a remote server entry for clients that speak HTTP
 * themselves; one that starts a small local bridge for clients that only
 * start commands; and a single request to check the token works.
 */
export function connectSnippets(url: string, token: string | null): Snippet[] {
  const secret = token ?? TOKEN_PLACEHOLDER;
  return [
    {
      kind: 'http',
      text: pretty({
        mcpServers: {
          robis: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } },
        },
      }),
    },
    {
      kind: 'bridge',
      text: pretty({
        mcpServers: {
          robis: {
            command: 'npx',
            // The bridge reads the token from its environment, written as the shell would.
            // biome-ignore lint/suspicious/noTemplateCurlyInString: a literal ${...} the bridge expands
            args: ['-y', 'mcp-remote', url, '--header', 'Authorization: Bearer ${ROBIS_TOKEN}'],
            env: { ROBIS_TOKEN: secret },
          },
        },
      }),
    },
    {
      kind: 'check',
      text: [
        `curl -s -X POST '${url}' \\`,
        `  -H 'Authorization: Bearer ${secret}' \\`,
        `  -H 'Content-Type: application/json' \\`,
        `  -H 'Accept: application/json, text/event-stream' \\`,
        `  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
      ].join('\n'),
    },
  ];
}
