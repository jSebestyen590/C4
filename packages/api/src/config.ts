export interface Config {
  region: string;
  userPoolId: string;
  clientId: string;
  dsqlEndpoint: string;
  profilbildBucket: string;
  /** Finanzarchiv bucket (Object Lock) for Beleg files and exports; unset = the Belege upload is off. */
  finanzarchivBucket?: string;
  /** Public origin of the web app for links in the calendar feed; unset = no links. */
  appUrl?: string;
  /** Secrets Manager secret `c4-<env>-secrets` (sections `partymail`, `sumup`); unset = both off. */
  secretsArn?: string;
  /** Deployment environment (`C4_ENV`: dev | prod); unset = local. Only `prod` sends Rechnungs-Mails to real addresses. */
  umgebung?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const need = (key: string): string => {
    const value = env[key];
    if (!value) throw new Error(`Missing environment variable ${key}`);
    return value;
  };
  return {
    region: env.AWS_REGION ?? env.AWS_DEFAULT_REGION ?? 'eu-central-1',
    userPoolId: need('USER_POOL_ID'),
    clientId: need('CLIENT_ID'),
    dsqlEndpoint: need('DSQL_ENDPOINT'),
    profilbildBucket: need('PROFILBILD_BUCKET'),
    ...(env.FINANZARCHIV_BUCKET && { finanzarchivBucket: env.FINANZARCHIV_BUCKET }),
    ...(env.C4_ENV && { umgebung: env.C4_ENV }),
    ...(env.SECRETS_ARN && { secretsArn: env.SECRETS_ARN }),
    ...(env.PUBLIC_URL && { appUrl: env.PUBLIC_URL.replace(/\/+$/, '') }),
  };
}
