export function classifyChanges(files) {
  const nodeTooling = files.some((path) => ['.nvmrc', 'package.json', 'yarn.lock', 'website/package.json'].includes(path));
  return {
    dart: files.some((path) => /^dart_cli\/(lib|bin)\//.test(path)),
    gui: files.some((path) => /^gui\//.test(path) || /^dart_cli\/lib\//.test(path)),
    visual: files.some((path) => (/^gui\/lib\/src\/(features|core\/widgets|theme|app)\//.test(path) || /^gui\/test\/(visual|goldens)\//.test(path))),
    docs: nodeTooling || files.some((path) => path.startsWith('website/') || path === 'README.md'),
    websiteTests: nodeTooling || files.some((path) =>
      path.startsWith('website/src/') || path.startsWith('website/test/') ||
      path === 'website/tsconfig.json' || path === 'website/vitest.config.mts'),
    tooling: files.some((path) => /^(scripts\/|\.github\/|\.husky\/|package.json$)/.test(path)),
    native: files.some((path) => /^gui\/(macos|windows|linux)\//.test(path)),
    live: files.some((path) => /^dart_cli\/lib\/src\/providers\/(github|gitlab|bitbucket)\.dart$/.test(path)),
  };
}
