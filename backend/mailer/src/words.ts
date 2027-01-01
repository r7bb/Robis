/**
 * Every word an email says, in each language Robis mails in (C9).
 *
 * English is the source; Spanish must have every key English has, which
 * the type below enforces. `{name}` is filled in by `fill`; a pair ending
 * in `.one` and `.other` is chosen by the language's own plural rules. A
 * value may hold line breaks: the plain-text body is wrapped by hand, and
 * each language wraps its own.
 *
 * The languages match `LOCALES` in `shared/contracts/src/locales.ts`
 * (tests/mail-locale.test.ts holds the two together); this package does
 * not depend on that one, so the list is kept here too.
 */

export const MAIL_LOCALES = ['en', 'es'] as const;
export type MailLocale = (typeof MAIL_LOCALES)[number];

const en = {
  'duration.minutes.one': '{count} minute',
  'duration.minutes.other': '{count} minutes',
  'duration.hours.one': '{count} hour',
  'duration.hours.other': '{count} hours',
  'duration.days.one': '{count} day',
  'duration.days.other': '{count} days',

  'browser.unknown': 'An unknown browser',
  'browser.on': '{browser} on {system}',
  'browser.someOn': 'A browser on {system}',
  'when.utc': '{day} at {time} UTC',

  'mail.wasYou': 'If that was you, there is nothing to do.',
  'mail.expiresIn': 'The link works once and expires in {duration}.',
  'mail.onceThenReset': 'The link works once, for {duration}. Then reset your password{after}.',

  'newDevice.subject': 'New sign-in to your Robis account',
  'newDevice.intro':
    'Someone signed in to your Robis account from a browser it had not used before:',
  'newDevice.notYou': 'If it was not, open this link to sign out of Robis everywhere:',
  'newDevice.after':
    'The link works once, for {duration}. Then reset your\npassword, as whoever signed in knows it.',

  'change.passwordChanged.subject': 'Your Robis password was changed',
  'change.passwordChanged.said': 'The password for your Robis account was changed',
  'change.passwordReset.subject': 'Your Robis password was reset',
  'change.passwordReset.said': 'The password for your Robis account was reset from an email link',
  'change.twoFactorOn.subject': 'Two-factor sign-in was turned on',
  'change.twoFactorOn.said': 'Two-factor sign-in was turned on for your Robis account',
  'change.twoFactorOff.subject': 'Two-factor sign-in was turned off',
  'change.twoFactorOff.said': 'Two-factor sign-in was turned off for your Robis account',
  'change.twoFactorOff.after': ', and turn two-factor sign-in back on',
  'change.recoveryCodes.subject': 'New recovery codes for your Robis account',
  'change.recoveryCodes.said':
    'New two-factor recovery codes were made for your Robis account, and the old ones stopped working',
  'change.passkeyAdded.subject': 'A passkey was added to your Robis account',
  'change.passkeyAdded.said': 'A passkey was added to your Robis account',
  'change.passkeyAdded.named': 'A passkey called "{name}" was added to your Robis account',
  'change.tokenCreated.subject': 'An API token was made for your Robis account',
  'change.tokenCreated.said': 'An API token was made for your Robis account',
  'change.tokenCreated.named': 'An API token called "{name}" was made for your Robis account',
  'change.signInLinked.subject': 'A new way to sign in to Robis was linked',
  'change.signInLinked.said': 'Another sign-in was linked to your Robis account',
  'change.signInLinked.named': 'Signing in with {name} was linked to your Robis account',
  'change.signInUnlinked.subject': 'A way to sign in to Robis was unlinked',
  'change.signInUnlinked.said': 'Another sign-in was unlinked from your Robis account',
  'change.signInUnlinked.named': 'Signing in with {name} was unlinked from your Robis account',
  'change.when': '{said}, on {when}.',
  'change.notYou':
    'If it was not, open this link to sign out of Robis everywhere, revoke every\nAPI token, remove every passkey and unlink every other sign-in:',

  'emailLink.subject': 'Confirm your new Robis email address',
  'emailLink.intro': 'Someone asked to make this the email address of their Robis account.',
  'emailLink.open':
    'If it was you, open this link to confirm it. From then on you sign in\nwith this address:',
  'emailLink.notYou':
    'If it was not you, ignore this message: nothing changes unless the link\nis opened.',

  'emailTaken.subject': 'Your Robis email address',
  'emailTaken.intro':
    'Someone asked to move a Robis account to this email address. This address\nalready belongs to a Robis account, so nothing changed.',
  'emailTaken.signIn': 'If it was you, sign in to the account this address already has:',
  'emailTaken.notYou': 'If it was not, there is nothing to do.',

  'emailWarning.subject': 'Your Robis email address is being changed',
  'emailWarning.intro':
    'On {when} someone asked to change the email address of your\nRobis account to {address}. It changes when the link sent there is\nopened; until then you still sign in with this address.',
  'emailWarning.notYou':
    'If it was not, open this link to stop it (or put this address back, if it has\nalready changed), sign out of Robis everywhere, revoke every API token and\nremove every passkey:',

  'tokenExpiry.subject': 'A Robis API token of yours stops working soon',
  'tokenExpiry.intro': 'Your Robis API token "{name}" stops working on {day} (UTC).',
  'tokenExpiry.replace':
    'If a script still uses it, make a new token on your account page and put\nit in place of the old one before then:',
  'tokenExpiry.nothing': 'If nothing uses it any more, there is nothing to do: it stops by itself.',

  'reset.subject': 'Reset your Robis password',
  'reset.intro': 'Someone asked to reset the password for this Robis account.',
  'reset.open': 'Open this link to choose a new one:',
  'reset.notYou':
    'If you did not ask for this, ignore this message. Your password has not\nchanged and nobody has been signed in.',

  'verify.subject': 'Verify your Robis email address',
  'verify.intro': 'Welcome to Robis. Confirm this address so we know it reaches you:',
  'verify.why':
    'Your account already works without this. Confirming the address lets\nyou join the workspaces you are invited to.',

  'invitation.subject': 'You have been invited to a workspace on Robis',
  'invitation.someone': 'Someone',
  'invitation.intro': '{who} invited this address to join the workspace "{workspace}" on Robis.',
  'invitation.open': 'Sign in, or create an account with this address, to accept or decline:',
  'invitation.ignore':
    'Nothing happens unless you accept. If you were not expecting this, you\ncan ignore it.',

  'signup.subject': 'Finish signing up for Robis',
  'signup.intro': 'Someone asked to create a Robis account with this address.',
  'signup.open': 'Open this link to choose your name, username and password:',
  'signup.notYou': 'If this was not you, ignore this message; no account has been made.',

  'signupExisting.subject': 'You already have a Robis account',
  'signupExisting.intro':
    'Someone asked to create a Robis account with this address, but it\nalready has one, so nothing new was made.',
  'signupExisting.signIn': 'Sign in here:',
  'signupExisting.reset': 'Forgotten the password? Reset it here:',
  'signupExisting.notYou': 'If this was not you, you can ignore this message.',

  'line.someone': 'Someone',
  'line.anIssue': 'an issue',
  'line.assignment': '{actor} gave you {issue}{said}',
  'line.comment': '{actor} commented on {issue}{said}',
  'line.meeting.moved': '{actor} moved {title}',
  'line.meeting.changed': '{actor} changed {title}',
  'line.meeting.canceled': '{actor} called off {title}',
  'line.meeting.poll': '{actor} asked when you are free for {title}',
  'line.meeting.scheduled': '{actor} found a time for {title}',
  'line.meeting.resolutionOpen': '{actor} proposed the written resolution {title}',
  'line.meeting.papersSent': '{actor} sent the papers for {title}: {count} to read',
  'line.meeting.papersSentNoCount': '{actor} sent the papers for {title}',
  'line.meeting.paperDue': 'Your paper for {title} is due tomorrow{said}',
  'line.meeting.paperAdded': '{actor} added a paper for {title}{said}',
  'line.meeting.paperChanged': '{actor} says a paper changed for {title}{said}',
  'line.resolution.closing': 'Written resolution closes within a day: {title}',
  'line.resolution.passed': 'Written resolution passed: {title}',
  'line.resolution.failed': 'Written resolution failed: {title}',
  'line.resolution.lapsed': 'Written resolution lapsed: {title}',
  'line.aMeeting': 'a meeting',
  'line.meetingSoon': '{title} was about to start',
  'line.aMeetingStart': 'A meeting',
  'line.spaceReply': '{actor} replied in {title}{said}',
  'line.aThread': 'a thread',
  'line.spaceAnswer': '{actor} marked your reply as the answer to {title}',
  'line.aQuestion': 'a question',
  'line.spaceDuplicate': '{actor} marked {title} as asked before{first}',
  'line.yourQuestion': 'your question',
  'line.firstAsked': ', first asked in {title}',
  'line.ask': '{actor} asked you in {title}{said}',
  'line.chat': 'chat',
  'line.storyReply': '{actor} replied to your story',
  'line.directMessage': '{actor} sent you a message',
  'line.noAnswer': 'No one has answered your message in {room} yet',
  'line.aDirectConversation': 'a direct conversation',
  'line.cycleEnding': '{title} ends tomorrow{said}',
  'line.aCycle': 'A cycle',
  'line.issueDue': '{issue} is due tomorrow{said}',
  'line.issueTarget': '{issue} is past its target{said}',
  'line.issueBlocked': '{actor} made {issue} wait on another issue{said}',
  'line.boardIssue': '{actor} added {issue} to {title}{said}',
  'line.aWatchedBoard': 'a board you watch',
  'line.documentComment': '{actor} commented on {title}{said}',
  'line.aFollowedDocument': 'a document you follow',
  'line.confirmAsked': '{actor} asked you to confirm you have read {title}',
  'line.confirmReminder': '{actor} reminded you to confirm you have read {title}',
  'line.aDocument': 'a document',
  'line.riskOwner': '{actor} made you the owner of the risk {title}',
  'line.aRisk': 'a risk',
  'line.surveyOpen': '{actor} asked you to answer the survey {title}',
  'line.surveyReminder': '{actor} reminded you to answer the survey {title}',
  'line.aSurvey': 'a survey',
  'line.delegationToYou': '{actor} delegated authority to you: {title}',
  'line.aDelegation': 'a delegation',
  'line.issueUnblocked': '{actor} finished what was blocking {issue}{said}',
  'line.releaseDue': '{title} is due tomorrow{said}',
  'line.aRelease': 'A release',
  'line.triageAccepted': '{actor} accepted {issue} onto the board{said}',
  'line.triageDuplicate': '{actor} marked {issue} a copy of {other}{said}',
  'line.anotherIssue': 'another issue',
  'line.triageDeclined': '{actor} declined {issue}{said}',
  'line.triageArrival': '{issue} arrived in triage, and it is your week to decide{said}',
  'line.proposal': '{actor} proposes a change to {issue}, waiting for your yes{said}',
  'line.reviewChase': '{actor} asks about {issue}{said}',
  'line.approvalAsked': '{actor} moved {issue} to Done, and it waits for your approval{said}',
  'line.updateDraft': '{actor} drafted the weekly update for {title}{said}',
  'line.aBoard': 'a board',
  'line.decisionRevisit': 'It is the day to look again at {title}',
  'line.decisionSuperseded': '{actor} superseded {title}, a decision you follow',
  'line.decisionReversed': '{actor} reversed {title}, a decision you follow',
  'line.aDecision': 'a decision',
  'line.checkinOpen': 'A team check in is open: say what you did and how the team went',
  'line.charterChosen': '{actor} made {title} the team charter, and asks you to agree to it',
  'line.charterChanged':
    'Your team charter changed: {title}. Read it again, and agree if you still do',
  'line.theCharter': 'a document',
  'line.reimbursementWaiting':
    'A reimbursement request waits for you as {seat}{said}. No money moves through Robis',
  'line.reimbursementApproved': '{actor} approved your reimbursement request{said}',
  'line.reimbursementToPay': '{actor} approved a reimbursement for you to pay as {seat}{said}',
  'line.reimbursementSentBack': '{actor} sent your reimbursement request back{said}',
  'line.reimbursementPaid': '{actor} recorded your reimbursement as paid{said}',
  'line.aSeat': 'an approver',
  'line.signupMovedUp': 'You moved up from the waitlist and have a place on {shift}{said}',
  'line.aShift': 'a shift',
  'line.signupTomorrow': 'Tomorrow: {shift} at {title}{detail}',
  'line.signupTimes': '{from} to {to}',
  'line.aSignupSheet': 'a sign-up sheet',
  'line.mention': '{actor} mentioned you on {place}{said}',

  'footer.mentions': 'You get this because mentions by email is on.',
  'footer.digest': 'You get this because this summary by email is on.',
  'footer.weekly': 'You get this because the weekly summary by email is on.',
  'footer.stop': 'Stop these emails: {link}',
  'footer.choose': 'Choose what you hear about: {link}',
  'footer.password': 'Robis never asks for your password by email.',

  'mention.subject': '{actor} mentioned you{on}',
  'mention.on': ' on {place}',
  'mention.head': '{actor} mentioned you{on}{title}:',
  'mention.open': 'Open it: {link}',

  'digest.subject': 'Your Robis summary: {count}',
  'digest.updates.one': '{count} update',
  'digest.updates.other': '{count} updates',
  'digest.since': 'Since your last summary:',

  'weekly.subject': 'Your week in Robis',
  'weekly.subjectWith': 'Your week in Robis: {parts}',
  'weekly.finished.one': '{count} finished',
  'weekly.finished.other': '{count} finished',
  'weekly.due.one': '{count} due',
  'weekly.due.other': '{count} due',
  'weekly.triageTurn': 'your turn on triage',
  'weekly.from': 'Your week in Robis, from {day}.',
  'weekly.overdueSince': ' (overdue since {day})',
  'weekly.dueToday': ' (due today)',
  'weekly.dueOn': ' (due {day})',
  'weekly.more': '  ...and {count} more: {link}',
  'weekly.nothingWaiting': 'nothing waiting',
  'weekly.waiting': '{count} waiting',
  'weekly.logged': '  You logged {logged} here.',
  'weekly.finishedHeading': 'Finished in the last week',
  'weekly.dueHeading': 'Due in the coming week, or overdue',
  'weekly.triageHeading': '  Your week on triage:',
} satisfies Record<string, string>;

export type WordKey = keyof typeof en;

const es: Record<WordKey, string> = {
  'duration.minutes.one': '{count} minuto',
  'duration.minutes.other': '{count} minutos',
  'duration.hours.one': '{count} hora',
  'duration.hours.other': '{count} horas',
  'duration.days.one': '{count} día',
  'duration.days.other': '{count} días',

  'browser.unknown': 'Un navegador desconocido',
  'browser.on': '{browser} en {system}',
  'browser.someOn': 'Un navegador en {system}',
  'when.utc': '{day} a las {time} UTC',

  'mail.wasYou': 'Si fuiste tú, no tienes que hacer nada.',
  'mail.expiresIn': 'El enlace funciona una vez y caduca en {duration}.',
  'mail.onceThenReset':
    'El enlace funciona una vez, durante {duration}. Después restablece tu contraseña{after}.',

  'newDevice.subject': 'Nuevo inicio de sesión en tu cuenta de Robis',
  'newDevice.intro':
    'Alguien inició sesión en tu cuenta de Robis desde un navegador que tu cuenta no había usado antes:',
  'newDevice.notYou':
    'Si no fuiste tú, abre este enlace para cerrar la sesión de Robis en todas partes:',
  'newDevice.after':
    'El enlace funciona una vez, durante {duration}. Después restablece tu\ncontraseña, porque quien inició sesión la conoce.',

  'change.passwordChanged.subject': 'Se cambió tu contraseña de Robis',
  'change.passwordChanged.said': 'La contraseña de tu cuenta de Robis se cambió',
  'change.passwordReset.subject': 'Se restableció tu contraseña de Robis',
  'change.passwordReset.said':
    'La contraseña de tu cuenta de Robis se restableció desde un enlace enviado por correo',
  'change.twoFactorOn.subject': 'Se activó la verificación en dos pasos',
  'change.twoFactorOn.said': 'La verificación en dos pasos se activó en tu cuenta de Robis',
  'change.twoFactorOff.subject': 'Se desactivó la verificación en dos pasos',
  'change.twoFactorOff.said': 'La verificación en dos pasos se desactivó en tu cuenta de Robis',
  'change.twoFactorOff.after': ', y vuelve a activar la verificación en dos pasos',
  'change.recoveryCodes.subject': 'Nuevos códigos de recuperación para tu cuenta de Robis',
  'change.recoveryCodes.said':
    'Se crearon nuevos códigos de recuperación de la verificación en dos pasos para tu cuenta de Robis, y los anteriores dejaron de funcionar',
  'change.passkeyAdded.subject': 'Se añadió una llave de acceso a tu cuenta de Robis',
  'change.passkeyAdded.said': 'Se añadió una llave de acceso a tu cuenta de Robis',
  'change.passkeyAdded.named':
    'Se añadió a tu cuenta de Robis una llave de acceso llamada “{name}”',
  'change.tokenCreated.subject': 'Se creó un token de API para tu cuenta de Robis',
  'change.tokenCreated.said': 'Se creó un token de API para tu cuenta de Robis',
  'change.tokenCreated.named': 'Se creó para tu cuenta de Robis un token de API llamado “{name}”',
  'change.signInLinked.subject': 'Se vinculó una nueva forma de iniciar sesión en Robis',
  'change.signInLinked.said': 'Se vinculó otro inicio de sesión a tu cuenta de Robis',
  'change.signInLinked.named': 'Se vinculó a tu cuenta de Robis el inicio de sesión con {name}',
  'change.signInUnlinked.subject': 'Se desvinculó una forma de iniciar sesión en Robis',
  'change.signInUnlinked.said': 'Se desvinculó otro inicio de sesión de tu cuenta de Robis',
  'change.signInUnlinked.named':
    'Se desvinculó de tu cuenta de Robis el inicio de sesión con {name}',
  'change.when': '{said}, el {when}.',
  'change.notYou':
    'Si no fuiste tú, abre este enlace para cerrar la sesión de Robis en todas partes,\nrevocar todos los tokens de API, quitar todas las llaves de acceso y desvincular\ncualquier otro inicio de sesión:',

  'emailLink.subject': 'Confirma tu nueva dirección de correo de Robis',
  'emailLink.intro': 'Alguien pidió que esta sea la dirección de correo de su cuenta de Robis.',
  'emailLink.open':
    'Si fuiste tú, abre este enlace para confirmarla. Desde entonces inicias sesión\ncon esta dirección:',
  'emailLink.notYou':
    'Si no fuiste tú, ignora este mensaje: nada cambia a menos que se abra\nel enlace.',

  'emailTaken.subject': 'Tu dirección de correo de Robis',
  'emailTaken.intro':
    'Alguien pidió cambiar una cuenta de Robis a esta dirección de correo. Esta dirección\nya pertenece a una cuenta de Robis, así que nada cambió.',
  'emailTaken.signIn': 'Si fuiste tú, inicia sesión en la cuenta que ya tiene esta dirección:',
  'emailTaken.notYou': 'Si no fuiste tú, no tienes que hacer nada.',

  'emailWarning.subject': 'Se está cambiando tu dirección de correo de Robis',
  'emailWarning.intro':
    'El {when} alguien pidió cambiar\nla dirección de correo de tu cuenta de Robis a {address}.\nCambia cuando se abra el enlace enviado allí; hasta entonces sigues\niniciando sesión con esta dirección.',
  'emailWarning.notYou':
    'Si no fuiste tú, abre este enlace para detenerlo (o recuperar esta dirección, si ya\ncambió), cerrar la sesión de Robis en todas partes, revocar todos los tokens de API y\nquitar todas las llaves de acceso:',

  'tokenExpiry.subject': 'Un token de API tuyo de Robis deja de funcionar pronto',
  'tokenExpiry.intro': 'Tu token de API de Robis “{name}” deja de funcionar el {day} (UTC).',
  'tokenExpiry.replace':
    'Si algún script aún lo usa, crea un token nuevo en la página de tu cuenta y ponlo\nen lugar del anterior antes de esa fecha:',
  'tokenExpiry.nothing':
    'Si ya nada lo usa, no tienes que hacer nada: deja de funcionar por sí solo.',

  'reset.subject': 'Restablece tu contraseña de Robis',
  'reset.intro': 'Alguien pidió restablecer la contraseña de esta cuenta de Robis.',
  'reset.open': 'Abre este enlace para elegir una nueva:',
  'reset.notYou':
    'Si no lo pediste, ignora este mensaje. Tu contraseña no ha\ncambiado y nadie ha iniciado sesión.',

  'verify.subject': 'Verifica tu dirección de correo de Robis',
  'verify.intro':
    'Te damos la bienvenida a Robis. Confirma esta dirección para saber que te llega:',
  'verify.why':
    'Tu cuenta ya funciona sin esto. Confirmar la dirección te permite\nunirte a los espacios de trabajo a los que te invitan.',

  'invitation.subject': 'Te han invitado a un espacio de trabajo en Robis',
  'invitation.someone': 'Alguien',
  'invitation.intro':
    '{who} invitó a esta dirección a unirse al espacio de trabajo “{workspace}” en Robis.',
  'invitation.open':
    'Inicia sesión, o crea una cuenta con esta dirección, para aceptar o rechazar:',
  'invitation.ignore':
    'No pasa nada a menos que aceptes. Si no lo esperabas, puedes\nignorar este mensaje.',

  'signup.subject': 'Termina de registrarte en Robis',
  'signup.intro': 'Alguien pidió crear una cuenta de Robis con esta dirección.',
  'signup.open': 'Abre este enlace para elegir tu nombre, nombre de usuario y contraseña:',
  'signup.notYou': 'Si no fuiste tú, ignora este mensaje; no se ha creado ninguna cuenta.',

  'signupExisting.subject': 'Ya tienes una cuenta de Robis',
  'signupExisting.intro':
    'Alguien pidió crear una cuenta de Robis con esta dirección, pero ya\ntiene una, así que no se creó nada nuevo.',
  'signupExisting.signIn': 'Inicia sesión aquí:',
  'signupExisting.reset': '¿Olvidaste la contraseña? Restablécela aquí:',
  'signupExisting.notYou': 'Si no fuiste tú, puedes ignorar este mensaje.',

  'line.someone': 'Alguien',
  'line.anIssue': 'una tarea',
  'line.assignment': '{actor} te asignó {issue}{said}',
  'line.comment': '{actor} comentó en {issue}{said}',
  'line.meeting.moved': '{actor} movió {title}',
  'line.meeting.changed': '{actor} cambió {title}',
  'line.meeting.canceled': '{actor} canceló {title}',
  'line.meeting.poll': '{actor} preguntó cuándo puedes para {title}',
  'line.meeting.scheduled': '{actor} encontró una hora para {title}',
  'line.meeting.resolutionOpen': '{actor} propuso la resolución escrita {title}',
  'line.meeting.papersSent': '{actor} envió la documentación de {title}: {count} por leer',
  'line.meeting.papersSentNoCount': '{actor} envió la documentación de {title}',
  'line.meeting.paperDue': 'Tu documento para {title} vence mañana{said}',
  'line.meeting.paperAdded': '{actor} añadió un documento para {title}{said}',
  'line.meeting.paperChanged': '{actor} avisa de que cambió un documento de {title}{said}',
  'line.resolution.closing': 'La resolución escrita cierra en menos de un día: {title}',
  'line.resolution.passed': 'Resolución escrita aprobada: {title}',
  'line.resolution.failed': 'Resolución escrita rechazada: {title}',
  'line.resolution.lapsed': 'Resolución escrita caducada: {title}',
  'line.aMeeting': 'una reunión',
  'line.meetingSoon': '{title} estaba a punto de empezar',
  'line.aMeetingStart': 'Una reunión',
  'line.spaceReply': '{actor} respondió en {title}{said}',
  'line.aThread': 'un hilo',
  'line.spaceAnswer': '{actor} marcó tu respuesta como la solución a {title}',
  'line.aQuestion': 'una pregunta',
  'line.spaceDuplicate': '{actor} marcó {title} como ya preguntada{first}',
  'line.yourQuestion': 'tu pregunta',
  'line.firstAsked': ', que se preguntó primero en {title}',
  'line.ask': '{actor} te preguntó en {title}{said}',
  'line.chat': 'el chat',
  'line.storyReply': '{actor} respondió a tu historia',
  'line.directMessage': '{actor} te envió un mensaje',
  'line.noAnswer': 'Nadie ha respondido aún a tu mensaje en {room}',
  'line.aDirectConversation': 'una conversación directa',
  'line.cycleEnding': '{title} termina mañana{said}',
  'line.aCycle': 'Un ciclo',
  'line.issueDue': '{issue} vence mañana{said}',
  'line.issueTarget': '{issue} está fuera de plazo{said}',
  'line.issueBlocked': '{actor} puso {issue} a esperar a otra tarea{said}',
  'line.boardIssue': '{actor} añadió {issue} a {title}{said}',
  'line.aWatchedBoard': 'un tablero que sigues',
  'line.documentComment': '{actor} comentó en {title}{said}',
  'line.aFollowedDocument': 'un documento que sigues',
  'line.confirmAsked': '{actor} te pidió confirmar que has leído {title}',
  'line.confirmReminder': '{actor} te recordó confirmar que has leído {title}',
  'line.aDocument': 'un documento',
  'line.riskOwner': '{actor} te hizo responsable del riesgo {title}',
  'line.aRisk': 'un riesgo',
  'line.surveyOpen': '{actor} te pidió responder la encuesta {title}',
  'line.surveyReminder': '{actor} te recordó responder la encuesta {title}',
  'line.aSurvey': 'una encuesta',
  'line.delegationToYou': '{actor} te delegó autoridad: {title}',
  'line.aDelegation': 'una delegación',
  'line.issueUnblocked': '{actor} terminó lo que frenaba {issue}{said}',
  'line.releaseDue': '{title} vence mañana{said}',
  'line.aRelease': 'Una versión',
  'line.triageAccepted': '{actor} aceptó {issue} en el tablero{said}',
  'line.triageDuplicate': '{actor} marcó {issue} como copia de {other}{said}',
  'line.anotherIssue': 'otra tarea',
  'line.triageDeclined': '{actor} rechazó {issue}{said}',
  'line.triageArrival': '{issue} llegó a triaje, y esta semana decides tú{said}',
  'line.proposal': '{actor} propone un cambio en {issue}, a la espera de tu visto bueno{said}',
  'line.reviewChase': '{actor} pregunta por {issue}{said}',
  'line.approvalAsked': '{actor} movió {issue} a Hecho, y espera tu aprobación{said}',
  'line.updateDraft': '{actor} redactó la actualización semanal de {title}{said}',
  'line.aBoard': 'un tablero',
  'line.decisionRevisit': 'Hoy toca volver a mirar {title}',
  'line.decisionSuperseded': '{actor} sustituyó {title}, una decisión que sigues',
  'line.decisionReversed': '{actor} revirtió {title}, una decisión que sigues',
  'line.aDecision': 'una decisión',
  'line.checkinOpen':
    'Hay una puesta en común del equipo abierta: cuenta qué hiciste y cómo le fue al equipo',
  'line.charterChosen':
    '{actor} convirtió {title} en la carta del equipo y te pide que des tu acuerdo',
  'line.charterChanged':
    'La carta de tu equipo cambió: {title}. Vuelve a leerla y, si sigues de acuerdo, dilo',
  'line.theCharter': 'un documento',
  'line.reimbursementWaiting':
    'Una solicitud de reembolso te espera como {seat}{said}. Robis no mueve dinero',
  'line.reimbursementApproved': '{actor} aprobó tu solicitud de reembolso{said}',
  'line.reimbursementToPay': '{actor} aprobó un reembolso que te toca pagar como {seat}{said}',
  'line.reimbursementSentBack': '{actor} te devolvió la solicitud de reembolso{said}',
  'line.reimbursementPaid': '{actor} registró tu reembolso como pagado{said}',
  'line.aSeat': 'responsable de aprobar',
  'line.signupMovedUp': 'Saliste de la lista de espera y tienes un puesto en {shift}{said}',
  'line.aShift': 'un turno',
  'line.signupTomorrow': 'Mañana: {shift} en {title}{detail}',
  'line.signupTimes': 'de {from} a {to}',
  'line.aSignupSheet': 'una hoja de turnos',
  'line.mention': '{actor} te mencionó en {place}{said}',

  'footer.mentions': 'Recibes esto porque tienes activadas las menciones por correo.',
  'footer.digest': 'Recibes esto porque tienes activado este resumen por correo.',
  'footer.weekly': 'Recibes esto porque tienes activado el resumen semanal por correo.',
  'footer.stop': 'Dejar de recibir estos correos: {link}',
  'footer.choose': 'Elegir de qué te avisamos: {link}',
  'footer.password': 'Robis nunca te pide la contraseña por correo.',

  'mention.subject': '{actor} te mencionó{on}',
  'mention.on': ' en {place}',
  'mention.head': '{actor} te mencionó{on}{title}:',
  'mention.open': 'Ábrelo: {link}',

  'digest.subject': 'Tu resumen de Robis: {count}',
  'digest.updates.one': '{count} novedad',
  'digest.updates.other': '{count} novedades',
  'digest.since': 'Desde tu último resumen:',

  'weekly.subject': 'Tu semana en Robis',
  'weekly.subjectWith': 'Tu semana en Robis: {parts}',
  'weekly.finished.one': '{count} terminada',
  'weekly.finished.other': '{count} terminadas',
  'weekly.due.one': '{count} pendiente',
  'weekly.due.other': '{count} pendientes',
  'weekly.triageTurn': 'te toca el triaje',
  'weekly.from': 'Tu semana en Robis, desde el {day}.',
  'weekly.overdueSince': ' (vencida desde el {day})',
  'weekly.dueToday': ' (vence hoy)',
  'weekly.dueOn': ' (vence el {day})',
  'weekly.more': '  ...y {count} más: {link}',
  'weekly.nothingWaiting': 'nada en espera',
  'weekly.waiting': '{count} en espera',
  'weekly.logged': '  Registraste {logged} aquí.',
  'weekly.finishedHeading': 'Terminadas en la última semana',
  'weekly.dueHeading': 'Vencen la semana que viene, o ya vencidas',
  'weekly.triageHeading': '  Tu semana de triaje:',
};

/** Each language's words, for the test that holds them to the house rules. */
export const MAIL_WORDS: Readonly<Record<MailLocale, Readonly<Record<WordKey, string>>>> = {
  en,
  es,
};

/** A language kept on an account, as mail reads it: one Robis mails in, else English. */
export function mailLocaleOf(stored: string | null | undefined): MailLocale {
  return (MAIL_LOCALES as readonly (string | null | undefined)[]).includes(stored)
    ? (stored as MailLocale)
    : 'en';
}

/** The tag dates are written with: English as the mails always wrote them, Spanish as Spain does. */
export function dateTag(locale: MailLocale): string {
  return locale === 'es' ? 'es-ES' : 'en-GB';
}

type Values = Readonly<Record<string, string | number>>;

/** `{name}` in a template, filled in; one left unfilled stays as written. Values are never read again. */
export function fill(template: string, values: Values = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
}

/** The bases of the `.one` and `.other` pairs. */
type PluralBase = {
  [K in WordKey]: K extends `${infer Base}.one` ? Base : never;
}[WordKey];

/** The words for a language: `t` for a key, `plural` for a pair by `{count}`. */
export function wordsFor(locale: MailLocale) {
  const table = MAIL_WORDS[locale];
  const rules = new Intl.PluralRules(locale);
  return {
    t: (key: WordKey, values?: Values) => fill(table[key], values),
    plural: (base: PluralBase, count: number, values: Values = {}) => {
      const form = rules.select(count) === 'one' ? 'one' : 'other';
      return fill(table[`${base}.${form}` as WordKey], { ...values, count });
    },
  };
}

export type Words = ReturnType<typeof wordsFor>;
