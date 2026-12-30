import { analyzeCommits } from '@semantic-release/commit-analyzer';
import config from '../release.config.cjs';

export function classify(commits) {
  const [, options] = config.plugins.find(([name]) => name === '@semantic-release/commit-analyzer');
  return analyzeCommits(options, { cwd: process.cwd(), commits, logger: { log() {} } });
}
