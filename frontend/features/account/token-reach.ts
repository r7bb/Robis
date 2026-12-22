/**
 * What a token's line says about where it reaches: "every workspace", or
 * "Engineering, Design"; one it names that is not among yours is counted,
 * not named. Null while your workspaces are not known, so nothing is
 * miscounted as gone.
 */
export function reachLine(
  workspaceIds: readonly string[] | null,
  names: ReadonlyMap<string, string> | null,
): string | null {
  if (!workspaceIds) return 'every workspace';
  if (!names) return null;
  const known = workspaceIds.flatMap((id) => {
    const name = names.get(id);
    return name ? [name] : [];
  });
  // Not among yours: one only just left, before the list was read again.
  const gone = workspaceIds.length - known.length;
  return [...known, ...(gone ? [`${gone} you are not in`] : [])].join(', ');
}
