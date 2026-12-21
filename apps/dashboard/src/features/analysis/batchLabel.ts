// Only split the documented code_YYYYMMDD convention. The original label
// stays intact for search, grouping and handoff matching.
export function batchLabel(name: string): { code: string; birth?: string } {
  const parts = /^([^_]+)_(\d{4})(\d{2})(\d{2})(\(.*\))?$/.exec(name.trim());
  if (!parts) return { code: name };
  const [, tag, y, m, d, suffix = ""] = parts;
  const birth = [y, m, d].join("-");
  const date = new Date(birth);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birth)
    return { code: name };
  return { code: tag + suffix, birth };
}

export function readableBatch(name: string) {
  const { code, birth } = batchLabel(name);
  return birth ? code + " · 出生 " + birth.replaceAll("-", "/") : name;
}
