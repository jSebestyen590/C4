import {
  CognitoIdentityProviderClient,
  ListWebAuthnCredentialsCommand,
  NotAuthorizedException,
} from '@aws-sdk/client-cognito-identity-provider';
import { NeuAnmeldungNoetig } from './emailaenderung';

/**
 * Passkeys of the caller. The call authenticates with the user's access token, so it needs no IAM
 * permissions (scope `aws.cognito.signin.user.admin`).
 */
export interface Passkeys {
  anzahl(accessToken: string): Promise<number>;
}

export function createCognitoPasskeys(region: string): Passkeys {
  const client = new CognitoIdentityProviderClient({ region });
  return {
    async anzahl(accessToken) {
      try {
        // The first page is enough: the web app only needs to know "none" or "some".
        const res = await client.send(
          new ListWebAuthnCredentialsCommand({ AccessToken: accessToken }),
        );
        return res.Credentials?.length ?? 0;
      } catch (err) {
        console.warn('ListWebAuthnCredentials failed', (err as Error).name, (err as Error).message);
        if (err instanceof NotAuthorizedException) throw new NeuAnmeldungNoetig();
        throw err;
      }
    },
  };
}
