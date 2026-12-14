/**
 * A role as people read it: "Member", not the stored "MEMBER". Shown in
 * role pickers and badges, where the capitals read as shouting.
 */
export function roleLabel(role: string): string {
  const words = role.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
