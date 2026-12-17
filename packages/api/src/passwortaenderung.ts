import {
  ChangePasswordCommand,
  CognitoIdentityProviderClient,
  InvalidPasswordException,
  LimitExceededException,
  NotAuthorizedException,
  TooManyRequestsException,
} from '@aws-sdk/client-cognito-identity-provider';
import { NeuAnmeldungNoetig } from './emailaenderung';

export class AktuellesPasswortFalsch extends Error {}
export class PasswortZuSchwach extends Error {}
export class ZuvieleVersuche extends Error {}

/**
 * Sets or changes the caller's own password. The call authenticates with the user's access token,
 * so it needs no IAM permissions. A member who signs in passwordless has no password yet and
 * omits `aktuellesPasswort`.
 */
export interface Passwortaenderung {
  aendern(accessToken: string, aktuellesPasswort: string | undefined, neues: string): Promise<void>;
}

export function createCognitoPasswortaenderung(region: string): Passwortaenderung {
  const client = new CognitoIdentityProviderClient({ region });
  return {
    async aendern(accessToken, aktuellesPasswort, neues) {
      try {
        await client.send(
          new ChangePasswordCommand({
            AccessToken: accessToken,
            // Cognito rejects an empty string, so leave it out when there is none.
            ...(aktuellesPasswort ? { PreviousPassword: aktuellesPasswort } : {}),
            ProposedPassword: neues,
          }),
        );
      } catch (err) {
        console.warn('ChangePassword failed', (err as Error).name, (err as Error).message);
        if (err instanceof NotAuthorizedException) {
          // Cognito uses this error for a wrong old password and for a bad token alike.
          if (/incorrect username or password/i.test(err.message))
            throw new AktuellesPasswortFalsch();
          throw new NeuAnmeldungNoetig();
        }
        if (err instanceof InvalidPasswordException) throw new PasswortZuSchwach();
        if (err instanceof LimitExceededException || err instanceof TooManyRequestsException)
          throw new ZuvieleVersuche();
        throw err;
      }
    },
  };
}
