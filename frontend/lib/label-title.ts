/** A label as it reads in full: its name, and what it is for when that is written. */
export function labelTitle(name: string, description?: string | null): string {
  return description ? `${name}: ${description}` : name;
}
