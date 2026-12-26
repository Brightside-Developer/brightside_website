/**
 * Sends each sign-up from the team form to the Brightside server.
 *
 * Setup, once, while signed in to Google as the form's owner:
 *   1. Open the form for editing > the three dots > Apps Script. Paste this file over what is there.
 *   2. Project Settings > Script properties. Add:
 *        SERVER          https://www.brightsidefinance.org
 *        FORM_SECRET     SIGNUP_FORM_SECRET from /etc/brightside/secrets.env
 *        COMPETITION_ID  the competition's id (server/README.md shows how to find it)
 *   3. Run "setup" and allow access. Sign-ups made before this are sent too.
 *
 * Renaming or replacing a question stops this from finding it. Then run "setup" again, after changing QUESTIONS to match.
 * If the server cannot be reached, sign-ups wait in the form and are sent again every 10 minutes.
 * Google emails the script's owner about failed runs.
 */

const PERSON = { name: 'Full Name', age: 'Age', email: 'email', state: 'State', guardian: 'Legal Guardian' };
const QUESTIONS = { team: 'Team name' };
[1, 2].forEach(n => Object.keys(PERSON).forEach(k => { QUESTIONS[k + n] = 'Teammate #' + n + ' ' + PERSON[k]; }));

function setup() {
  const props = PropertiesService.getScriptProperties();
  ['SERVER', 'FORM_SECRET', 'COMPETITION_ID'].forEach(k => { if (!props.getProperty(k)) throw new Error('Add the script property ' + k + ' first'); });

  const form = FormApp.getActiveForm();
  const same = text => text.trim().toLowerCase();
  const ids = {};
  Object.keys(QUESTIONS).forEach(k => {
    const found = form.getItems().filter(item => same(item.getTitle()) === same(QUESTIONS[k]));
    if (found.length !== 1) throw new Error('The form needs exactly one question called "' + QUESTIONS[k] + '", but has ' + found.length);
    ids[k] = found[0].getId();
  });

  props.setProperty('ITEM_IDS', JSON.stringify(ids));
  if (!props.getProperty('SENT_UNTIL')) props.setProperty('SENT_UNTIL', '0');
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendNew').forForm(form).onFormSubmit().create();
  ScriptApp.newTrigger('sendNew').timeBased().everyMinutes(10).create();
  Logger.log('Connected. Sign-ups so far: ' + form.getResponses().length);
  sendNew();
}

/** Sends every sign-up the server does not have yet, oldest first. Sending one twice is harmless. */
function sendNew() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // another run is sending; it or the next one picks this up
  try {
    const props = PropertiesService.getScriptProperties();
    const form = FormApp.getActiveForm();
    const ids = JSON.parse(props.getProperty('ITEM_IDS'));
    const since = Number(props.getProperty('SENT_UNTIL'));
    // A minute of overlap, in case two arrive at the same moment.
    form.getResponses(new Date(Math.max(0, since - 60000))).sort((a, b) => a.getTimestamp() - b.getTimestamp()).forEach(response => {
      const status = send(props, toSignup(response, ids, props.getProperty('COMPETITION_ID')));
      // Someone is under 13, so Google's copy goes too. A linked spreadsheet keeps its copy: delete that row by hand.
      if (status === 'too_young') form.deleteResponse(response.getId());
      props.setProperty('SENT_UNTIL', String(response.getTimestamp().getTime()));
    });
  } finally {
    lock.releaseLock();
  }
}

function toSignup(response, ids, competitionId) {
  const answers = {};
  response.getItemResponses().forEach(r => { answers[r.getItem().getId()] = r.getResponse(); });
  const answer = k => String(answers[ids[k]] || '').trim();
  const person = n => ({ name: answer('name' + n), email: answer('email' + n), age: answer('age' + n), state: answer('state' + n), guardian_ok: answer('guardian' + n) === 'Yes' });
  // The second person is optional. If only some of their answers are there, an admin gets to see it.
  const second = ['name2', 'email2', 'age2', 'state2'].some(k => answer(k) !== '');
  return { competition_id: competitionId, response_id: response.getId(), team: answer('team'), members: second ? [person(1), person(2)] : [person(1)] };
}

function send(props, signup) {
  const body = JSON.stringify(signup);
  const time = String(Date.now());
  const signature = Utilities.computeHmacSha256Signature(time + '.' + body, props.getProperty('FORM_SECRET'), Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  const answer = UrlFetchApp.fetch(props.getProperty('SERVER') + '/api/signups', {
    method: 'post', contentType: 'application/json', payload: body, headers: { 'X-Time': time, 'X-Signature': signature }, muteHttpExceptions: true, followRedirects: false,
  });
  if (answer.getResponseCode() !== 200) throw new Error('The server answered ' + answer.getResponseCode() + '. This sign-up will be sent again.');
  return JSON.parse(answer.getContentText()).status;
}
