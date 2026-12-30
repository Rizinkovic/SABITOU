import { fail } from '../../core/errors.js';

export type Language = 'en' | 'fr';
export type Mail =
  | { kind: 'sign_in' | 'change_email'; link: string }
  | { kind: 'email_changed'; newEmail: string };

export type Mailer = (to: string, language: Language, mail: Mail) => Promise<void>;

const COPY = {
  en: {
    sign_in: ['Your Sabitou sign-in link', 'Open this link on your phone to sign in. It works once and expires in 15 minutes.'],
    change_email: ['Confirm your new email', 'Open this link to use this address for your Sabitou account. It expires in 15 minutes.'],
    email_changed: ['Your Sabitou email was changed', 'Your account now uses the address below. If this was not you, contact rsongrichard@gmail.com.'],
  },
  fr: {
    sign_in: ['Ton lien de connexion Sabitou', 'Ouvre ce lien sur ton téléphone pour te connecter. Il fonctionne une seule fois et expire dans 15 minutes.'],
    change_email: ['Confirme ta nouvelle adresse', 'Ouvre ce lien pour utiliser cette adresse avec ton compte Sabitou. Il expire dans 15 minutes.'],
    email_changed: ['L’adresse de ton compte Sabitou a changé', 'Ton compte utilise maintenant l’adresse ci-dessous. Si ce n’est pas toi, écris à rsongrichard@gmail.com.'],
  },
} as const;

/** Sends through Resend's HTTP API. */
export function resendMailer(apiKey: string | undefined, from: string | undefined): Mailer {
  return async (to, language, mail) => {
    if (!apiKey || !from) fail('SERVICE_UNAVAILABLE');
    const [subject, body] = COPY[language][mail.kind];
    const detail = mail.kind === 'email_changed' ? mail.newEmail : mail.link;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text: `${body}\n\n${detail}\n` }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) fail('SERVICE_UNAVAILABLE');
  };
}
