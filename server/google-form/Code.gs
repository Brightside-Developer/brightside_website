/**
 * The team sign-up form. Makes the form, and sends each sign-up to the Brightside server.
 *
 * Setup, once, while signed in to Google as the account that should own the form:
 *   1. script.google.com > New project. Paste this file.
 *   2. Project Settings > Script properties. Add:
 *        SERVER          https://www.brightsidefinance.org
 *        FORM_SECRET     SIGNUP_FORM_SECRET from /etc/brightside/secrets.env
 *        COMPETITION_ID  the competition's id (server/README.md shows how to find it)
 *   3. Run "setup" and allow access. The log shows the form's address.
 *
 * If the server cannot be reached, sign-ups wait in the form and are sent again every 10 minutes.
 * Google emails the script's owner about failed runs.
 */

const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
const GAVE_PERMISSION = 'Yes, a parent or guardian gave permission';
const IS_ADULT = 'Not needed: this person is an adult';

function setup() {
  const props = PropertiesService.getScriptProperties();
  ['SERVER', 'FORM_SECRET', 'COMPETITION_ID'].forEach(k => { if (!props.getProperty(k)) throw new Error('Add the script property ' + k + ' first'); });
  if (props.getProperty('FORM_ID')) throw new Error('Already set up: ' + FormApp.openById(props.getProperty('FORM_ID')).getPublishedUrl());

  const form = FormApp.create('Brightside Stock Market Competition: team sign-up');
  form.setDescription('One person fills this out for the whole team. Everyone on the team must be 13 to 21 years old and live in the United States. After you sign up, each person gets an email with a link to set their password.\n\nOfficial rules: ' + props.getProperty('SERVER') + '/competition-rules')
    .setAllowResponseEdits(false).setCollectEmail(false)
    .setConfirmationMessage('Thank you! Each person on the team will get an email with their next step. If it does not arrive within a day, check the spam folder, then contact us.');

  const ids = { team: form.addTextItem().setTitle('Team name').setHelpText('40 characters or fewer, and right for all ages.').setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextLengthLessThanOrEqualTo(40).build()).getId() };
  ids.people = [addPerson(form, 'Person 1')];
  const second = form.addMultipleChoiceItem().setTitle('Is there a second person on your team?').setRequired(true);
  const page2 = form.addPageBreakItem().setTitle('Person 2');
  ids.people.push(addPerson(form, 'Person 2'));
  const last = form.addPageBreakItem().setTitle('Rules');
  form.addCheckboxItem().setTitle('Agreement').setChoiceValues(['Everyone on the team has read the official rules and agrees to them']).setRequired(true);
  second.setChoices([second.createChoice('Yes', page2), second.createChoice('No, I am a team of one', last)]);
  ids.second = second.getId();

  props.setProperties({ FORM_ID: form.getId(), ITEM_IDS: JSON.stringify(ids), SENT_UNTIL: String(Date.now()) });
  ScriptApp.newTrigger('sendNew').forForm(form).onFormSubmit().create();
  ScriptApp.newTrigger('sendNew').timeBased().everyMinutes(10).create();
  Logger.log('Form for teams: ' + form.getPublishedUrl());
  Logger.log('Edit the form:  ' + form.getEditUrl());
}

function addPerson(form, who) {
  const email = FormApp.createTextValidation().requireTextIsEmail().build();
  return {
    name: form.addTextItem().setTitle(who + ': full name').setRequired(true).getId(),
    email: form.addTextItem().setTitle(who + ': email').setHelpText('We send the password link here, so check it twice.').setValidation(email).setRequired(true).getId(),
    dob: form.addDateItem().setTitle(who + ': date of birth').setRequired(true).getId(),
    state: form.addListItem().setTitle(who + ': state').setChoiceValues(STATES).setRequired(true).getId(),
    guardian: form.addMultipleChoiceItem().setTitle(who + ': parent or guardian permission')
      .setHelpText('Needed for anyone under 18 (under 19 in Alabama and Nebraska, under 21 in Mississippi).').setChoiceValues([GAVE_PERMISSION, IS_ADULT]).setRequired(true).getId(),
  };
}

/** Sends every sign-up the server does not have yet, oldest first. Sending one twice is harmless. */
function sendNew() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // another run is sending; it or the next one picks this up
  try {
    const props = PropertiesService.getScriptProperties();
    const form = FormApp.openById(props.getProperty('FORM_ID'));
    const ids = JSON.parse(props.getProperty('ITEM_IDS'));
    const since = Number(props.getProperty('SENT_UNTIL'));
    // A minute of overlap, in case two arrive at the same moment.
    form.getResponses(new Date(since - 60000)).sort((a, b) => a.getTimestamp() - b.getTimestamp()).forEach(response => {
      const status = send(props, toSignup(response, ids, props.getProperty('COMPETITION_ID')));
      // Someone is under 13, so Google's copy goes too.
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
  const person = p => ({ name: answers[p.name], email: answers[p.email], dob: answers[p.dob], state: answers[p.state], guardian_ok: answers[p.guardian] === GAVE_PERMISSION });
  const people = answers[ids.second] === 'Yes' ? ids.people : ids.people.slice(0, 1);
  return { competition_id: competitionId, response_id: response.getId(), team: answers[ids.team], members: people.map(person) };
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
