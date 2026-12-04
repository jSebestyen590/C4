import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ausfuehren = promisify(execFile);

export type Umgebung = 'dev' | 'prod';

/**
 * Reads the Lambda configuration of the API (`c4-<env>-api`) and puts its variables into `process.env`,
 * so `loadConfig()` works without a `.env` file. Uses `AWS_PROFILE` (default `C4`).
 */
export async function umgebungLaden(env: Umgebung): Promise<void> {
  const profil = process.env.AWS_PROFILE ?? 'C4';
  const region = process.env.AWS_REGION ?? 'eu-central-1';
  process.env.AWS_PROFILE = profil;
  process.env.AWS_REGION = region;
  const { stdout } = await ausfuehren(
    'aws',
    [
      'lambda',
      'get-function-configuration',
      '--function-name',
      `c4-${env}-api`,
      '--query',
      'Environment.Variables',
      '--output',
      'json',
      '--region',
      region,
    ],
    { env: { ...process.env, AWS_PROFILE: profil }, encoding: 'utf8' },
  );
  const variablen = JSON.parse(stdout) as Record<string, string>;
  for (const [k, v] of Object.entries(variablen)) {
    if (k !== 'AWS_PROFILE' && k !== 'AWS_REGION') process.env[k] = v;
  }
}
