export function getMigrationMode(args = []) {
  if (!Array.isArray(args)) {
    throw new TypeError("Migration arguments must be an array.");
  }

  const unknown = args.filter((argument) => argument !== "--apply" && argument !== "--dry-run");
  if (unknown.length > 0) {
    throw new Error(`Unsupported migration argument: ${unknown[0]}`);
  }
  if (args.includes("--apply") && args.includes("--dry-run")) {
    throw new Error("Choose either --apply or --dry-run, not both.");
  }

  return args.includes("--apply") ? "apply" : "dry-run";
}
